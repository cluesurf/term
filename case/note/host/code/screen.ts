import { todoAppScreen } from "./view"
import type { View } from "../deck/term/application/code/dom/native/node/view"
import type { Todo } from "./model"

export function renderTodoScreen(root: View, initial: Todo[]): void {
  todoAppScreen(root, initial)
}
