// Exit code to apply when the Node.js process ends by itself (`process.exitCode`).
// Reached only through the public process/ending API.
const endCode = {
  keep: (code: number): void => {
    process.exitCode = code
  },
}
