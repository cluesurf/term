// IEEE 754 float64 word-level bit extraction and reconstruction over the browser.
const floatBits = (() => {
  const floatBuffer = new Float64Array(1)
  const wordBuffer = new Uint32Array(floatBuffer.buffer)
  return {
    highWord: (value: number): number => {
      floatBuffer[0] = value
      return wordBuffer[1]!
    },

    lowWord: (value: number): number => {
      floatBuffer[0] = value
      return wordBuffer[0]!
    },

    fromWords: (high: number, low: number): number => {
      wordBuffer[1] = high
      wordBuffer[0] = low
      return floatBuffer[0]!
    },
  }
})()
