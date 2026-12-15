export function nodeRefusal(problem: any): string[] {
  const out: string[] = ([] as string[])
  out.push(
    (typeof (problem)?.code === "string" && (problem).code !== "" ? String((problem).code) : "?")
  )
  out.push((typeof (problem)?.syscall === "string" ? String((problem).syscall) : ""))
  out.push(((problem) instanceof Error ? (problem).message : String(problem)))
  return out
}
