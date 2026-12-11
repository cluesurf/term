export interface GreetOptions {
  target: string
  times: number
  loud: boolean
}

export function parseGreetArguments(argumentsList: readonly string[]): GreetOptions {
  let target = ''
  let times = 1
  let loud = false
  for (let index = 0; index < argumentsList.length; index += 1) {
    const token = argumentsList[index]
    if (token === '--loud') {
      loud = true
    } else if (token === '--times' && index + 1 < argumentsList.length) {
      times = Number(argumentsList[++index])
    } else if (!target) {
      target = token
    }
  }
  return { target, times, loud }
}

export function runGreet(options: GreetOptions): string {
  const baseLine = `hello, ${options.target}`
  const line = options.loud ? baseLine.toUpperCase() : baseLine
  return Array.from({ length: options.times }, () => line).join('\n')
}
