export function probeProcess(id: number): boolean {
  return ((__bind_id) =>
    ((id) => {
      try {
        process.kill(id, 0)
        return true
      } catch (problem) { return problem?.code === "EPERM" }
    })(__bind_id)
  )(id)
}
