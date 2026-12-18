// Browser X.509 certificate inspection runtime shim matching
// `@term/base/native/node/cryptography/certificate`.
// Decodes PEM blocks and parses ASN.1 DER X.509 TBSCertificate fields
// synchronously (subject, issuer, serial number, validity timestamps,
// BasicConstraints CA flag, SubjectAltName entries, raw DER, and
// issuer-chain matching). Reached only through `@term/base/cryptography/certificate`.
const certificate = (() => {
  type DerTlv = {
    tag: number
    value: Uint8Array
    nextOffset: number
  }

  type ParsedCertificate = {
    subject: string
    issuer: string
    serialNumber: string
    validFromMs: number
    validToMs: number
    validFromText: string
    validToText: string
    isCa: boolean
    sans: Array<string>
    rawDer: Uint8Array
  }

  const oidNames: Record<string, string> = {
    '2.5.4.3': 'CN',
    '2.5.4.6': 'C',
    '2.5.4.7': 'L',
    '2.5.4.8': 'ST',
    '2.5.4.10': 'O',
    '2.5.4.11': 'OU',
  }

  const textDecoder = new TextDecoder('utf-8')

  const readTlv = (bytes: Uint8Array, offset: number): DerTlv | null => {
    if (offset >= bytes.length) {
      return null
    }
    const tag = bytes[offset] ?? 0
    let cursor = offset + 1
    if (cursor >= bytes.length) {
      return null
    }
    const firstLength = bytes[cursor] ?? 0
    cursor += 1
    let length = 0
    if ((firstLength & 0x80) === 0) {
      length = firstLength
    } else {
      const count = firstLength & 0x7f
      if (count === 0 || count > 4 || cursor + count > bytes.length) {
        return null
      }
      for (let index = 0; index < count; index++) {
        length = (length << 8) | (bytes[cursor + index] ?? 0)
      }
      cursor += count
    }
    if (cursor + length > bytes.length) {
      return null
    }
    return {
      tag,
      value: bytes.subarray(cursor, cursor + length),
      nextOffset: cursor + length,
    }
  }

  const readChildren = (bytes: Uint8Array): Array<DerTlv> => {
    const items: Array<DerTlv> = []
    let cursor = 0
    while (cursor < bytes.length) {
      const node = readTlv(bytes, cursor)
      if (!node) {
        break
      }
      items.push(node)
      cursor = node.nextOffset
    }
    return items
  }

  const decodeOid = (bytes: Uint8Array): string => {
    if (bytes.length === 0) {
      return ''
    }
    const first = bytes[0] ?? 0
    const parts: Array<number> = [Math.floor(first / 40), first % 40]
    let current = 0
    for (let index = 1; index < bytes.length; index++) {
      const octet = bytes[index] ?? 0
      current = (current << 7) | (octet & 0x7f)
      if ((octet & 0x80) === 0) {
        parts.push(current)
        current = 0
      }
    }
    return parts.join('.')
  }

  const decodeDn = (bytes: Uint8Array): string => {
    const rdns: Array<string> = []
    for (const setNode of readChildren(bytes)) {
      for (const sequenceNode of readChildren(setNode.value)) {
        const pair = readChildren(sequenceNode.value)
        if (pair.length >= 2) {
          const oid = decodeOid(pair[0]!.value)
          const label = oidNames[oid] ?? oid
          const value = textDecoder.decode(pair[1]!.value)
          rdns.push(`${label}=${value}`)
        }
      }
    }
    return rdns.join('\n')
  }

  const decodeTime = (
    node: { tag: number; value: Uint8Array },
  ): { text: string; ms: number } => {
    const raw = textDecoder.decode(node.value)
    let iso = raw
    if (node.tag === 0x17 && raw.length >= 12) {
      const yy = Number.parseInt(raw.slice(0, 2), 10)
      const year = yy >= 50 ? 1900 + yy : 2000 + yy
      iso = `${year}-${raw.slice(2, 4)}-${raw.slice(4, 6)}T${raw.slice(6, 8)}:${raw.slice(8, 10)}:${raw.slice(10, 12)}Z`
    } else if (node.tag === 0x18 && raw.length >= 14) {
      iso = `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}T${raw.slice(8, 10)}:${raw.slice(10, 12)}:${raw.slice(12, 14)}Z`
    }
    const ms = Date.parse(iso)
    return { text: iso, ms: Number.isFinite(ms) ? ms : 0 }
  }

  const parsePem = (pemText: string): ParsedCertificate | null => {
    const trimmed = pemText.trim()
    const match =
      /-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/.exec(
        trimmed,
      )
    if (!match) {
      return null
    }
    const base64 = (match[1] ?? '').replace(/\s+/g, '')
    let binary = ''
    try {
      binary = atob(base64)
    } catch {
      return null
    }
    const rawDer = new Uint8Array(binary.length)
    for (let index = 0; index < binary.length; index++) {
      rawDer[index] = binary.charCodeAt(index)
    }
    const outer = readTlv(rawDer, 0)
    if (!outer || outer.tag !== 0x30) {
      return null
    }
    const certChildren = readChildren(outer.value)
    if (certChildren.length < 1 || certChildren[0]!.tag !== 0x30) {
      return null
    }
    const tbsChildren = readChildren(certChildren[0]!.value)
    let index = 0
    if (tbsChildren[0]?.tag === 0xa0) {
      index = 1
    }
    if (tbsChildren.length < index + 5) {
      return null
    }
    const serialBytes = tbsChildren[index]!.value
    let serialHex = ''
    for (let position = 0; position < serialBytes.length; position++) {
      serialHex += (serialBytes[position] ?? 0)
        .toString(16)
        .padStart(2, '0')
        .toUpperCase()
    }
    const issuer = decodeDn(tbsChildren[index + 2]!.value)
    const validityChildren = readChildren(tbsChildren[index + 3]!.value)
    const validFrom = validityChildren[0]
      ? decodeTime(validityChildren[0])
      : { text: '', ms: 0 }
    const validTo = validityChildren[1]
      ? decodeTime(validityChildren[1])
      : { text: '', ms: 0 }
    const subject = decodeDn(tbsChildren[index + 4]!.value)
    let isCa = false
    const sans: Array<string> = []
    for (let extIndex = index + 5; extIndex < tbsChildren.length; extIndex++) {
      const item = tbsChildren[extIndex]!
      if (item.tag === 0xa3) {
        const extensionSequence = readTlv(item.value, 0)
        if (extensionSequence && extensionSequence.tag === 0x30) {
          for (const extensionNode of readChildren(extensionSequence.value)) {
            const extensionParts = readChildren(extensionNode.value)
            if (extensionParts.length < 2) {
              continue
            }
            const extensionOid = decodeOid(extensionParts[0]!.value)
            const octetNode = extensionParts[extensionParts.length - 1]!
            if (extensionOid === '2.5.29.19') {
              const constraintsSequence = readTlv(octetNode.value, 0)
              if (constraintsSequence && constraintsSequence.tag === 0x30) {
                const constraintsItems = readChildren(constraintsSequence.value)
                if (
                  constraintsItems[0]?.tag === 0x01 &&
                  (constraintsItems[0].value[0] ?? 0) !== 0
                ) {
                  isCa = true
                }
              }
            } else if (extensionOid === '2.5.29.17') {
              const sanSequence = readTlv(octetNode.value, 0)
              if (sanSequence && sanSequence.tag === 0x30) {
                for (const nameNode of readChildren(sanSequence.value)) {
                  if (nameNode.tag === 0x82) {
                    sans.push(`DNS:${textDecoder.decode(nameNode.value)}`)
                  } else if (nameNode.tag === 0x81) {
                    sans.push(`email:${textDecoder.decode(nameNode.value)}`)
                  } else if (nameNode.tag === 0x87 && nameNode.value.length === 4) {
                    sans.push(
                      `IP Address:${nameNode.value[0]}.${nameNode.value[1]}.${nameNode.value[2]}.${nameNode.value[3]}`,
                    )
                  }
                }
              }
            }
          }
        }
      }
    }
    return {
      subject,
      issuer,
      serialNumber: serialHex,
      validFromMs: validFrom.ms,
      validToMs: validTo.ms,
      validFromText: validFrom.text,
      validToText: validTo.text,
      isCa,
      sans,
      rawDer,
    }
  }

  return {
    isValidPem: (pemText: string): boolean => parsePem(pemText) !== null,
    subject: (pemText: string): string => parsePem(pemText)?.subject ?? '',
    issuer: (pemText: string): string => parsePem(pemText)?.issuer ?? '',
    serialNumber: (pemText: string): string =>
      parsePem(pemText)?.serialNumber ?? '',
    validFromMilliseconds: (pemText: string): number =>
      parsePem(pemText)?.validFromMs ?? 0,
    validToMilliseconds: (pemText: string): number =>
      parsePem(pemText)?.validToMs ?? 0,
    validFromText: (pemText: string): string =>
      parsePem(pemText)?.validFromText ?? '',
    validToText: (pemText: string): string =>
      parsePem(pemText)?.validToText ?? '',
    isCertificateAuthority: (pemText: string): boolean =>
      Boolean(parsePem(pemText)?.isCa),
    subjectAlternativeNames: (pemText: string): Array<string> =>
      parsePem(pemText)?.sans ?? [],
    rawDer: (pemText: string): Uint8Array =>
      parsePem(pemText)?.rawDer ?? new Uint8Array(0),
    verifyIssuedBy: (subjectPem: string, issuerPem: string): boolean => {
      const subjectRecord = parsePem(subjectPem)
      const issuerRecord = parsePem(issuerPem)
      if (!subjectRecord || !issuerRecord) {
        return false
      }
      if (!subjectRecord.issuer || !issuerRecord.subject) {
        return false
      }
      return subjectRecord.issuer === issuerRecord.subject
    },
  }
})()
