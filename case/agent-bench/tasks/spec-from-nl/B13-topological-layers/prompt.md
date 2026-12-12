# B13: Directed Acyclic Graph Check

Define a record `directed-edge` (TypeScript: `DirectedEdge`, Rust: `DirectedEdge`) with integer fields `source` and `target` representing a directed edge `source -> target` between nodes numbered `0` through `node-count - 1`.

Implement `is-acyclic-graph` (TypeScript: `isAcyclicGraph`, Rust: `is_acyclic_graph`) taking `node-count` (`nodeCount` / `node_count`) and a list of `directed-edge` values, returning `true` if the directed graph has no cycles and `false` otherwise.

Requirements:
- A graph with `0` nodes or no edges is acyclic (`true`).
- A self-loop (`source == target`) is a cycle (`false`).
