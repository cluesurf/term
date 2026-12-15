export function fromText(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

export function toText(value: Uint8Array): string {
  return new TextDecoder().decode(value)
}

export function encode(value: Uint8Array, base: number): string {
  if (base === 64) {
    return Buffer.from(value).toString('base64')
  } else {
    return Buffer.from(value).toString('hex')
  }
}

export function decode(text: string, base: number): Uint8Array {
  if (base === 64) {
    return new Uint8Array(Buffer.from(text, 'base64'))
  } else {
    return new Uint8Array(Buffer.from(text, 'hex'))
  }
}

export function toHex(value: Uint8Array): string {
  return Buffer.from(value).toString('hex')
}

export function fromHex(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, 'hex'))
}

export function toBase64(value: Uint8Array): string {
  return Buffer.from(value).toString('base64')
}

export function fromBase64(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text, 'base64'))
}

export function length(value: Uint8Array): number {
  return (value).length
}

export function count(value: Uint8Array): number {
  return (value).length
}

export function concat(left: Uint8Array, right: Uint8Array): Uint8Array {
  return ((bytesL: Uint8Array, bytesR: Uint8Array): Uint8Array => {
    const out = new Uint8Array(bytesL.length + bytesR.length)
    out.set(bytesL, 0)
    out.set(bytesR, bytesL.length)
    return out
  })(left, right)
}

export function slice(value: Uint8Array, start: number, end: number): Uint8Array {
  return (value).slice(start, end)
}
