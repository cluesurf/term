import { openRoot, runApp } from "../deck/term/application/code/dom/native/toolkit/dom"
import { makeTodo } from "./model"
import { renderTodoScreen } from "./screen"
import type { View } from "../deck/term/application/code/dom/native/node/view"
import type { Todo } from "./model"

const __termVariantUrgent = Object.freeze({ form: "urgent" as const })

const __termVariantOpen = Object.freeze({ form: "open" as const })

const __termVariantHigh = Object.freeze({ form: "high" as const })

export function boot(): void {
  const root: View = openRoot("Todo", 420, 680)
  const initial: Todo[] = ([] as Todo[])
  const tagsOne: string[] = ([] as string[])
  tagsOne.push("release")
  initial.push(makeTodo(
    1,
    "Verify release proofs",
    "Run term prove across all modules",
    "Core",
    __termVariantUrgent,
    __termVariantOpen,
    "2026-12-10",
    tagsOne,
    "2026-12-06T00:00:00Z",
    "2026-12-06T00:00:00Z",
  ))
  const tagsTwo: string[] = ([] as string[])
  tagsTwo.push("ui")
  initial.push(makeTodo(
    2,
    "Review REST endpoints",
    "Check SSR and JSON payloads",
    "Web",
    __termVariantHigh,
    __termVariantOpen,
    "",
    tagsTwo,
    "2026-12-06T00:00:00Z",
    "2026-12-06T00:00:00Z",
  ))
  renderTodoScreen(root, initial)
  runApp()
}
