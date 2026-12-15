declare const console: any
declare const process: any

export function writeText(message: string): void {
  process.stdout.write(message)
}

export function writeOctets(data: Uint8Array): void {
  process.stdout.write(data)
}

export function writeLine(message: string): void {
  console.log(message)
}

export function writeError(message: string): void {
  console.error(message)
}
