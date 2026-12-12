export interface DirectedEdge {
  source: number
  target: number
}

export function isAcyclicGraph(nodeCount: number, edges: readonly DirectedEdge[]): boolean {
  if (nodeCount <= 0) {
    return true
  }
  const indegree = new Array<number>(nodeCount).fill(0)
  for (const edge of edges) {
    indegree[edge.target] += 1
  }
  const queue: number[] = []
  for (let node = 0; node < nodeCount; node += 1) {
    if (indegree[node] === 0) {
      queue.push(node)
    }
  }
  let visited = 0
  let head = 0
  while (head < queue.length) {
    const current = queue[head]
    head += 1
    visited += 1
    for (const edge of edges) {
      if (edge.source === current) {
        indegree[edge.target] -= 1
        if (indegree[edge.target] === 0) {
          queue.push(edge.target)
        }
      }
    }
  }
  return visited === nodeCount
}
