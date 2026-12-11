export function caesarShift(message: string, shift: number): string {
  const offset = ((shift % 26) + 26) % 26
  const codes: number[] = []
  for (let index = 0; index < message.length; index += 1) {
    const unit = message.charCodeAt(index)
    if (unit >= 97 && unit <= 122) {
      codes.push(97 + ((unit - 97 + offset) % 26))
    } else {
      codes.push(unit)
    }
  }
  return String.fromCharCode(...codes)
}
