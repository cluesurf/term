mod reference;
use reference::{is_acyclic_graph, DirectedEdge};

fn main() {
    let dag = vec![
        DirectedEdge { source: 0, target: 1 },
        DirectedEdge { source: 0, target: 2 },
        DirectedEdge { source: 1, target: 3 },
        DirectedEdge { source: 2, target: 3 },
    ];
    let cyclic = vec![
        DirectedEdge { source: 0, target: 1 },
        DirectedEdge { source: 1, target: 2 },
        DirectedEdge { source: 2, target: 0 },
    ];
    assert!(is_acyclic_graph(4, &dag));
    assert!(!is_acyclic_graph(3, &cyclic));
    assert!(!is_acyclic_graph(1, &[DirectedEdge { source: 0, target: 0 }]));
    assert!(is_acyclic_graph(0, &[]));
    println!("PASS");
}
