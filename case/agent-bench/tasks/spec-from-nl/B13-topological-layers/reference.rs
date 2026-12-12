pub struct DirectedEdge {
    pub source: usize,
    pub target: usize,
}

pub fn is_acyclic_graph(node_count: usize, edges: &[DirectedEdge]) -> bool {
    if node_count == 0 {
        return true;
    }
    let mut indegree = vec![0usize; node_count];
    for edge in edges {
        indegree[edge.target] += 1;
    }
    let mut queue: Vec<usize> = (0..node_count).filter(|&node| indegree[node] == 0).collect();
    let mut visited = 0;
    let mut head = 0;
    while head < queue.len() {
        let current = queue[head];
        head += 1;
        visited += 1;
        for edge in edges {
            if edge.source == current {
                indegree[edge.target] -= 1;
                if indegree[edge.target] == 0 {
                    queue.push(edge.target);
                }
            }
        }
    }
    visited == node_count
}
