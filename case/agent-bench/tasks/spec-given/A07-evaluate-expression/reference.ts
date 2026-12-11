export type Expression =
  | { kind: 'literal'; value: number }
  | { kind: 'negate'; inner: Expression }
  | { kind: 'addition'; left: Expression; right: Expression }
  | { kind: 'product'; left: Expression; right: Expression }

export function evaluateExpression(node: Expression): number {
  switch (node.kind) {
    case 'literal':
      return node.value
    case 'negate':
      return -evaluateExpression(node.inner)
    case 'addition':
      return evaluateExpression(node.left) + evaluateExpression(node.right)
    case 'product':
      return evaluateExpression(node.left) * evaluateExpression(node.right)
  }
}
