// Over-the-air page updates for a cask (native-dom-0016): the publishing half. A cask app's page (its TypeScript bundle
// and the files beside it) can change without a store release, as long as the native half it talks to is the one it
// was built against, which is exactly what the runtime version says (runtime-version.ts).
//
// The SHAPE is Expo's (docs/pages/technical-specs/expo-updates-1.mdx in expo/expo, read 2026-10-02), so the
// reasoning carries: a manifest names one launch asset and the other assets by content hash, the manifest's exact
// bytes are signed under a key whose public half is inside the app, and an asset is trusted because its hash is in the
// signed manifest. See note/project/term/app/research/13-expo-lessons.md, rank 1. The signature is Ed25519 (ruling
// 2026-11-29 on item term-self-host-001-1830), the one work/self/page-update.tree signs with @term/base and every cask
// runtime verifies with @term/base's own Ed25519 runtime.
//
// THE TRANSPORT IS STATIC, which is where this departs from Expo. Expo's client asks a server, which picks the newest
// update by header. Here the publisher writes files and anything that serves files serves updates, R2 included, with
// no compute and nothing to keep running:
//
//   <out>/<platform>/<runtime-version>/<channel>.json       the manifest, the newest for that channel
//   <out>/<platform>/<runtime-version>/<channel>.json.sig   `sig=":<base64>:", keyid="root", alg="ed25519"`
//   <out>/assets/<sha256 hex>                               every asset, immutable, shared by every update
//
// A client fetches the manifest for its own platform, runtime version and channel, so it can never be offered an
// update built against another native half: the path itself is the compatibility check, and the signed
// `runtimeVersion` field is checked again on the device.
//
// The signing key never leaves this machine: `~/.base/@term/code/update/<identifier>`, the 32-byte private seed and
// the 32-byte public key in hex, written 0600 and never overwritten. Its public half goes into the app at build time
// as `update-key.ed25519`, the 32 raw bytes every runtime reads.
import {
  createHash,
  createPrivateKey,
  generateKeyPairSync,
  randomUUID,
  sign,
} from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import { userHome } from '@term/call/code/home'

export type UpdateAsset = {
  // the file's path inside the page directory, which is where the client puts it
  key: string
  // base64url sha256 of the bytes, Expo's encoding
  hash: string
  contentType: string
  fileExtension: string
  // where it is fetched, relative to the update root
  url: string
}

export type UpdateManifest = {
  // a UUIDv4: when it was made says nothing, and `createdAt` is the field that does
  id: string
  createdAt: string
  runtimeVersion: string
  launchAsset: UpdateAsset
  assets: UpdateAsset[]
  metadata: { channel: string; platform: string }
  extra: Record<string, never>
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}

// the 16 bytes an Ed25519 PKCS#8 private key starts with, before its 32-byte seed
const ED25519_PKCS8_PREFIX = Buffer.from(
  '302e020100300506032b657004220420',
  'hex',
)

// where the private key for an app lives
export function updateKeyPath(identifier: string): string {
  return userHome('update', identifier)
}

// the app's update key: read when it exists, made once when it does not. Never overwritten, because every installed
// copy of the app trusts only this key, and a new one would orphan them all. The file holds the 32-byte private seed
// and the 32-byte public key, in hex, as work/self/page-update.tree writes it
export function updateKey(
  identifier: string,
  keyFile?: string,
): { privateKey: Buffer; publicKey: Buffer; made: boolean } {
  const file = keyFile ?? updateKeyPath(identifier)

  if (existsSync(file)) {
    const stored = Buffer.from(readFileSync(file, 'utf8').trim(), 'hex')

    return {
      privateKey: stored.subarray(0, 32),
      publicKey: stored.subarray(32, 64),
      made: false,
    }
  }

  const pair = generateKeyPairSync('ed25519')
  const privateDer = pair.privateKey.export({ type: 'pkcs8', format: 'der' })
  const publicDer = pair.publicKey.export({ type: 'spki', format: 'der' })
  const privateKey = privateDer.subarray(privateDer.length - 32)
  const publicKey = publicDer.subarray(publicDer.length - 32)

  mkdirSync(path.dirname(file), { recursive: true })
  // `wx`: made here or not at all, so an existing key is never written over
  writeFileSync(
    file,
    Buffer.concat([privateKey, publicKey]).toString('hex'),
    { mode: 0o600, flag: 'wx' },
  )
  chmodSync(file, 0o600)

  return { privateKey, publicKey, made: true }
}

// write the public key into an app's resources, beside its runtime version: its 32 raw bytes, the form every runtime
// reads. `keyFile` overrides where the private key is read, which a test points at a temporary directory
export function stampUpdateKey({
  identifier,
  into,
  keyFile,
}: {
  identifier: string
  into: string
  keyFile?: string
}): void {
  const { publicKey } = updateKey(identifier, keyFile)

  mkdirSync(into, { recursive: true })
  writeFileSync(path.join(into, 'update-key.ed25519'), publicKey)
}

// every file under a directory, as paths relative to it, in a stable order
function filesUnder(root: string, at = ''): string[] {
  return readdirSync(path.join(root, at))
    .sort()
    .flatMap(name => {
      const relative = at ? `${at}/${name}` : name

      return statSync(path.join(root, relative)).isDirectory()
        ? filesUnder(root, relative)
        : [relative]
    })
}

function assetOf(page: string, key: string, out: string): UpdateAsset {
  const bytes = readFileSync(path.join(page, key))
  const hex = createHash('sha256').update(bytes).digest('hex')
  const stored = path.join(out, 'assets', hex)

  if (!existsSync(stored)) {
    mkdirSync(path.dirname(stored), { recursive: true })
    copyFileSync(path.join(page, key), stored)
  }

  const extension = path.extname(key)

  return {
    key,
    hash: Buffer.from(hex, 'hex').toString('base64url'),
    contentType: CONTENT_TYPES[extension] ?? 'application/octet-stream',
    fileExtension: extension,
    url: `assets/${hex}`,
  }
}

// the signature header value over a manifest's exact bytes, in the structured-field form Expo's client reads
export function signManifest(
  bytes: Buffer,
  privateKey: Buffer,
): string {
  const key = createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, privateKey]),
    format: 'der',
    type: 'pkcs8',
  })
  const signature = sign(null, bytes, key).toString('base64')

  return `sig=":${signature}:", keyid="root", alg="ed25519"`
}

// publish one update: the page directory's files as content-addressed assets, and a signed manifest naming them as
// the newest for this platform, runtime version and channel. `index.html` is the launch asset
export function publishUpdate({
  page,
  out,
  identifier,
  platform,
  runtimeVersion,
  channel,
  keyFile,
}: {
  page: string
  out: string
  identifier: string
  platform: string
  runtimeVersion: string
  channel: string
  keyFile?: string
}): { manifest: UpdateManifest; file: string } {
  const files = filesUnder(page)

  if (!files.includes('index.html')) {
    throw new Error(
      `no index.html in ${page}: a page update launches from it`,
    )
  }

  const assets = files.map(key => assetOf(page, key, out))
  const manifest: UpdateManifest = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    runtimeVersion,
    launchAsset: assets.find(asset => asset.key === 'index.html')!,
    assets: assets.filter(asset => asset.key !== 'index.html'),
    metadata: { channel, platform },
    extra: {},
  }

  const bytes = Buffer.from(JSON.stringify(manifest, null, 2))
  const dir = path.join(out, platform, runtimeVersion)
  mkdirSync(dir, { recursive: true })

  const file = path.join(dir, `${channel}.json`)
  writeFileSync(file, bytes)
  writeFileSync(
    `${file}.sig`,
    signManifest(bytes, updateKey(identifier, keyFile).privateKey),
  )

  return { manifest, file }
}
