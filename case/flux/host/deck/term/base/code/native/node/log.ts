declare const console: any

export function writeInfo(message: string): void {
  console.info(message)
}

export function writeWarn(message: string): void {
  console.warn(message)
}

export function writeError(message: string): void {
  console.error(message)
}

export function writeDebug(message: string): void {
  console.debug(message)
}
