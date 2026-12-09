// `pnpm term:install-bench`: what installing a Term package costs, measured on real packages through the real
// publish and install ports, over loopback HTTP to a minimal in-process OCI Distribution registry.
// The numbers the guide quotes (note/project/term/guides/draft/packages/install.md, "How it is built") come from here.
//
// For each package (the standard library, deck/base/code, and the largest, deck/platform/code), a copy is published as
// 1.0.0, then:
//
//   cold      a project installs it into an empty machine store
//   warm      a second project installs the same version from that store
//   upgrade   one line of one file changes, 1.0.2 is published, and the first project's store installs it
//   tarball   the same folder as one gzipped tarball, which is what a tarball registry (npm's) sends for EVERY version
//
// Reports and writes nothing outside tmp/. Timings are the best of three, on a warm disk cache.

import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { TERM_ROOT } from './root'

// run from the Term root (the alias cds there), the way every other term task is. `import.meta` is not
// available: the root task folder runs as CommonJS, which is also why everything below is inside `main`
const TERM = TERM_ROOT

const sha256 = (bytes: Buffer): string => `sha256:${createHash('sha256').update(bytes).digest('hex')}`

async function readBody(request: http.IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = []

  for await (const part of request) {
    parts.push(part as Buffer)
  }

  return Buffer.concat(parts)
}

async function startOciServer(): Promise<{ host: string; close(): Promise<void> }> {
  const blobs = new Map<string, Buffer>()
  const repoBlobs = new Map<string, Set<string>>()
  const tags = new Map<string, Map<string, string>>()
  const manifests = new Map<string, { bytes: Buffer; mediaType: string }>()
  const uploads = new Map<string, { repository: string; parts: Buffer[] }>()

  const markBlob = (repository: string, digest: string): void => {
    let set = repoBlobs.get(repository)

    if (!set) {
      set = new Set()
      repoBlobs.set(repository, set)
    }

    set.add(digest)
  }

  let port = 0
  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? '/', `http://127.0.0.1:${port}`)
      const method = request.method ?? 'GET'
      const pathname = url.pathname

      if (pathname === '/token') {
        const body = JSON.stringify({ token: 'bench-token' })
        response.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }).end(body)
        return
      }

      if (!request.headers.authorization?.startsWith('Bearer ')) {
        response
          .writeHead(401, {
            'WWW-Authenticate': `Bearer realm="http://127.0.0.1:${port}/token",service="bench"`,
            'Docker-Distribution-Api-Version': 'registry/2.0',
          })
          .end()
        return
      }

      if (pathname === '/v2/' || pathname === '/v2') {
        response.writeHead(200, { 'Docker-Distribution-Api-Version': 'registry/2.0' }).end('{}')
        return
      }

      const blobMatch = /^\/v2\/(.+)\/blobs\/(sha256:[a-f0-9]{64})$/.exec(pathname)

      if (blobMatch) {
        const repository = blobMatch[1]!
        const digest = blobMatch[2]!
        const stored = blobs.get(digest)

        if (!stored || !repoBlobs.get(repository)?.has(digest)) {
          response.writeHead(404).end()
          return
        }

        const headers = { 'Content-Length': stored.length, 'Docker-Content-Digest': digest }
        response.writeHead(200, headers).end(method === 'HEAD' ? undefined : stored)
        return
      }

      const uploadStart = /^\/v2\/(.+)\/blobs\/uploads\/?$/.exec(pathname)

      if (uploadStart && method === 'POST') {
        const repository = uploadStart[1]!
        const mount = url.searchParams.get('mount')
        const digest = url.searchParams.get('digest')

        if (mount && blobs.has(mount)) {
          markBlob(repository, mount)
          response.writeHead(201, { 'Docker-Content-Digest': mount }).end()
          return
        }

        if (digest) {
          const data = await readBody(request)
          blobs.set(digest, data)
          markBlob(repository, digest)
          response.writeHead(201, { 'Docker-Content-Digest': digest }).end()
          return
        }

        const id = randomUUID()
        uploads.set(id, { repository, parts: [] })
        response.writeHead(202, { Location: `/v2/${repository}/blobs/uploads/${id}` }).end()
        return
      }

      const uploadPart = /^\/v2\/(.+)\/blobs\/uploads\/([^/]+)$/.exec(pathname)

      if (uploadPart && (method === 'PATCH' || method === 'PUT')) {
        const repository = uploadPart[1]!
        const id = uploadPart[2]!
        const session = uploads.get(id)

        if (!session) {
          response.writeHead(404).end()
          return
        }

        const chunk = await readBody(request)

        if (chunk.length > 0) {
          session.parts.push(chunk)
        }

        if (method === 'PATCH') {
          response.writeHead(202, { Location: `/v2/${repository}/blobs/uploads/${id}` }).end()
          return
        }

        const data = Buffer.concat(session.parts)
        const digest = url.searchParams.get('digest') ?? sha256(data)
        uploads.delete(id)
        blobs.set(digest, data)
        markBlob(repository, digest)
        response.writeHead(201, { 'Docker-Content-Digest': digest }).end()
        return
      }

      const manifestMatch = /^\/v2\/(.+)\/manifests\/([^/]+)$/.exec(pathname)

      if (manifestMatch) {
        const repository = manifestMatch[1]!
        const reference = manifestMatch[2]!

        if (method === 'PUT') {
          const bytes = await readBody(request)
          const digest = sha256(bytes)
          const mediaType = String(request.headers['content-type'] ?? 'application/vnd.oci.image.manifest.v1+json')
          manifests.set(digest, { bytes, mediaType })

          if (!reference.startsWith('sha256:')) {
            let repoTags = tags.get(repository)

            if (!repoTags) {
              repoTags = new Map()
              tags.set(repository, repoTags)
            }

            repoTags.set(reference, digest)
          }

          response.writeHead(201, { 'Docker-Content-Digest': digest }).end()
          return
        }

        const digest = reference.startsWith('sha256:') ? reference : tags.get(repository)?.get(reference)
        const held = digest ? manifests.get(digest) : undefined

        if (!digest || !held) {
          response.writeHead(404).end()
          return
        }

        response
          .writeHead(200, {
            'Content-Type': held.mediaType,
            'Content-Length': held.bytes.length,
            'Docker-Content-Digest': digest,
          })
          .end(method === 'HEAD' ? undefined : held.bytes)
        return
      }

      response.writeHead(404).end()
    } catch (error) {
      response.writeHead(500).end(String(error))
    }
  })

  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', () => {
      port = (server.address() as AddressInfo).port
      resolve()
    })
  })

  return {
    host: `127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve, reject) => server.close(err => (err ? reject(err) : resolve()))),
  }
}

async function main(): Promise<void> {
  const { generateKeypair } = await import('@term/package/host/port/code/object/id-signing')
  const { installOciVersion, readOciVersion } = await import('@term/package/host/port/code/oci/version-installing')
  const { layoutTransport } = await import('@term/package/host/port/code/oci/image-layout')
  const { publishToOci } = await import('@term/package/host/port/code/oci/oci-publishing')
  const { parseOciRegistry, repositoryOf } = await import('@term/package/host/port/code/oci/oci-address')
  const { httpTransport } = await import('@term/package/host/port/code/oci/registry-transport')

  const PACKAGES = [
    { name: '@term/base', from: path.join(TERM, 'deck/base/code') },
    { name: '@term/platform', from: path.join(TERM, 'deck/platform/code') },
  ]

  function folderBytes(dir: string): { files: number; bytes: number } {
    let files = 0
    let bytes = 0

    for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
      if (entry.isFile()) {
        files += 1
        bytes += statSync(path.join(entry.parentPath, entry.name)).size
      }
    }

    return { files, bytes }
  }

  // the first .tree file over 2 KB, in name order, so every run edits the same one
  function fileToEdit(dir: string): string {
    const all = readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile() && (entry.name.endsWith('.term') || entry.name.endsWith('.tree')))
      .map(entry => path.join(entry.parentPath, entry.name))
      .sort()

    return all.find(file => statSync(file).size > 2048) ?? all[0]!
  }

  async function best<T>(times: number, run: (at: number) => Promise<T>): Promise<{ ms: number; value: T }> {
    let fastest = Infinity
    let value!: T

    for (let at = 0; at < times; at++) {
      const started = performance.now()
      value = await run(at)
      fastest = Math.min(fastest, performance.now() - started)
    }

    return { ms: fastest, value }
  }

  const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`

  const work = mkdtempSync(path.join(TERM, 'tmp', 'install-bench-'))
  // removed however the run ends: a throw, ctrl-c or SIGTERM as well as the end. Every failed run used to leave its whole
  // work folder (each package's cold-store-*, three cold installs, three warm ones) in tmp/ (term-cli-in-term-0177)
  const removeWork = (): void => rmSync(work, { recursive: true, force: true })

  process.on('exit', removeWork)

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => process.exit(130))
  }

  const server = await startOciServer()
  const transport = httpTransport(server.host, async () => ({ kind: 'basic', username: 'tester', password: 'secret' }))
  const registry = parseOciRegistry('oci://127.0.0.1/term')
  const keypair = generateKeypair()
  const rows: string[] = []

  for (const one of PACKAGES) {
    const slug = one.name.split('/')[1]!
    const source = path.join(work, slug, 'src')

    cpSync(one.from, path.join(source, 'code'), {
      recursive: true,
      filter: from => !/[\\/](host|node_modules|tmp|\.base)([\\/]|$)/.test(from),
    })
    writeFileSync(path.join(source, 'deck.term'), `deck ${one.name}\n  mark <1.0.0>\n`)

    const repository = repositoryOf(one.name, { ...registry, host: server.host })
    const publish = (version: string) =>
      publishToOci(source, one.name, version, [], transport, repository, '@term', 'term', keypair)
    const read = (version: string) =>
      readOciVersion(
        transport,
        repository.name,
        one.name,
        version,
        '@term',
        'term',
        server.host,
        path.join(work, 'trust'),
        { form: 'none' },
        { form: 'none' },
        { form: 'some', value: {} },
      )

    const first = await publish('1.0.0')
    const v1 = await read('1.0.0')

    // cold: a fresh store each time, so each of the three runs is a first install
    const cold = await best(3, at => {
      const store = path.join(work, slug, `cold-store-${at}`)

      return installOciVersion(transport, repository.name, v1, path.join(work, slug, `cold-${at}`), {
        form: 'some',
        value: layoutTransport(store),
      })
    })
    const store = path.join(work, slug, 'cold-store-0')
    const storeBytes = folderBytes(store).bytes
    // the package as installed: what was published, and the file set the tarball comparison is made of
    const checkout = path.join(work, slug, 'cold-0')
    const size = folderBytes(checkout)
    const tarball = path.join(work, slug, 'package.tgz')

    execFileSync('tar', ['-czf', tarball, '-C', checkout, '.'], { env: { ...process.env, COPYFILE_DISABLE: '1' } })

    const tarBytes = statSync(tarball).size
    const archiveBytes = Number((v1.manifest.archive as { size?: number })?.size ?? cold.value.bytes)

    // warm: another project, installing from the local layout cache
    const warm = await best(3, at =>
      installOciVersion(layoutTransport(store), repository.name, v1, path.join(work, slug, `warm-${at}`), {
        form: 'none',
      }),
    )

    // upgrade: one line appended to one file
    const edited = fileToEdit(path.join(source, 'code'))

    writeFileSync(edited, `${readFileSync(edited, 'utf8')}\n# changed by the install benchmark\n`)

    const second = await publish('1.0.2')
    const v2 = await read('1.0.2')
    const upgrade = await installOciVersion(transport, repository.name, v2, path.join(work, slug, 'upgraded'), {
      form: 'some',
      value: layoutTransport(store),
    })

    rows.push(
      [
        `${one.name}: ${size.files} files, ${kb(size.bytes)}`,
        `  published 1.0.0     ${first.blobs.total} blobs, ${kb(first.bytes.total)}`,
        `  tarball, gzip       ${kb(tarBytes)}, sent in full for every version by a tarball registry`,
        `  cold install        ${cold.ms.toFixed(0)} ms, ${kb(cold.value.bytes)} fetched, ${cold.value.files} files`,
        `  warm install        ${warm.ms.toFixed(0)} ms, ${kb(warm.value.bytes)} from store, ${warm.value.files} files`,
        `  archive layer       ${kb(archiveBytes)} (gzip)`,
        `  machine store       ${kb(storeBytes)}, once per machine`,
        `  project checkout    ${kb(size.bytes)}, once per project (files are written, not linked)`,
        `  edited              ${path.relative(source, edited)}, one line`,
        `  published 1.0.2     ${second.blobs.uploaded} of ${second.blobs.total} blobs uploaded, ${kb(second.bytes.uploaded)} of ${kb(second.bytes.total)}`,
        `  upgrade install     ${kb(upgrade.bytes)} fetched, ${upgrade.files} files`,
      ].join('\n'),
    )
  }

  await server.close()
  removeWork()

  console.log(`${rows.join('\n\n')}\n\nnode ${process.version}, ${process.platform}-${process.arch}, loopback HTTP`)
}

main().catch(error => {
  console.error(error)
  process.exit(1)
})
