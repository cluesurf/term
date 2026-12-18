import * as childProcess from 'node:child_process'
import { createRequire } from 'node:module'
import * as path from 'node:path'

export interface EsbuildModule {
  build(options: Record<string, unknown>): Promise<unknown>
  context(options: Record<string, unknown>): Promise<{ watch(): Promise<void> }>
}

export function loadEsbuild(packageDirectory: string): EsbuildModule {
  const packageRequire = createRequire(path.join(packageDirectory, 'package.json'))
  return packageRequire('esbuild') as EsbuildModule
}

export function sharedBundleOptions(): Record<string, unknown> {
  return {
    bundle: true,
    minify: true,
    platform: 'node',
    logLevel: 'info',
    define: { 'import.meta.url': '__bundleUrl' },
    banner: {
      js: "const __bundleUrl = require('node:url').pathToFileURL(__filename).href;",
    },
  }
}

export function extensionBundleOptions(
  shared: Record<string, unknown>,
  packageDirectory: string,
  termDirectory: string,
): Record<string, unknown> {
  return {
    ...shared,
    entryPoints: [path.join(packageDirectory, 'host', 'port', 'code', 'extension.ts')],
    outfile: path.join(packageDirectory, 'make', 'extension.js'),
    format: 'cjs',
    tsconfig: path.join(termDirectory, 'tsconfig.json'),
    external: ['vscode'],
    nodePaths: [path.join(packageDirectory, 'node_modules')],
  }
}

export function serverBundleOptions(
  shared: Record<string, unknown>,
  packageDirectory: string,
  termDirectory: string,
): Record<string, unknown> {
  return {
    ...shared,
    stdin: {
      contents: "import { serveStdio } from './host/port/code/pump.ts'\nserveStdio()\n",
      resolveDir: packageDirectory,
      sourcefile: 'host/port/code/server-entry.ts',
      loader: 'ts',
    },
    outfile: path.join(packageDirectory, 'make', 'server.js'),
    format: 'cjs',
    tsconfig: path.join(termDirectory, 'tsconfig.json'),
    external: ['esbuild'],
  }
}

export async function buildBothBundles(
  esbuild: EsbuildModule,
  extensionOptions: Record<string, unknown>,
  serverOptions: Record<string, unknown>,
): Promise<unknown[]> {
  const settled = await Promise.allSettled([
    esbuild.build(extensionOptions),
    esbuild.build(serverOptions),
  ])
  const failed = settled.find((item) => item.status === 'rejected')
  if (failed && failed.status === 'rejected') {
    throw failed.reason
  }
  return settled.map((item) => (item.status === 'fulfilled' ? item.value : undefined))
}

export async function watchBothBundles(
  esbuild: EsbuildModule,
  extensionOptions: Record<string, unknown>,
  serverOptions: Record<string, unknown>,
): Promise<void> {
  for (const configuration of [extensionOptions, serverOptions]) {
    const context = await esbuild.context(configuration)
    await context.watch()
  }
}

export function resolvePathFrom(base: string, given: string): string {
  return path.resolve(base, given)
}

export function runPortBuild(termDirectory: string, launchFile: string): number {
  return (
    childProcess.spawnSync(process.execPath, [launchFile, 'port-build', '--units'], {
      cwd: termDirectory,
      stdio: 'inherit',
    }).status ?? 1
  )
}
