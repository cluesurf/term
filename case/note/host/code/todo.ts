import { flipStatus, isDone, isOpen, makeTodo, newTodo } from "./model"
import type { Todo } from "./model"

import { __termIntStop, __termReadPast } from "../deck/term/runtime"

export function appendTodo(items: Todo[], id: number, title: string): Todo[] {
  const next: Todo[] = ([] as Todo[])
  for (const item of items) {
    next.push(item)
  }
  next.push(newTodo(id, title, ""))
  return next
}

export function flipTodo(items: Todo[], id: number): Todo[] {
  const next: Todo[] = ([] as Todo[])
  for (const item of items) {
    if (item.id === id) {
      next.push(makeTodo(
        item.id,
        item.title,
        item.notes,
        item.project,
        item.priority,
        flipStatus(item.status),
        item.due,
        item.tags,
        item.createdAt,
        item.updatedAt,
      ))
    } else {
      next.push(item)
    }
  }
  return next
}

export function dropTodo(items: Todo[], id: number): Todo[] {
  const next: Todo[] = ([] as Todo[])
  for (const item of items) {
    if (item.id !== id) {
      next.push(item)
    }
  }
  return next
}

export function countOpen(items: Todo[]): number {
  let count: number = 0
  for (const item of items) {
    if (isOpen(item)) {
      const __n0 = count + 1; if (
        !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
      ) __termIntStop(__n0); count = __n0
    }
  }
  return count
}

export function countDone(items: Todo[]): number {
  let count: number = 0
  for (const item of items) {
    if (isDone(item)) {
      const __n1 = count + 1; if (
        !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
      ) __termIntStop(__n1); count = __n1
    }
  }
  return count
}

export function firstOpenTitle(items: Todo[]): string {
  if (items.length > 0) {
    let at: number = 0
    while (at < items.length) {
      const item: Todo = (at >= 0 && at < items.length ? items[at]! : __termReadPast(items, at))
      if (isOpen(item)) {
        return item.title
      }
      at = at + 1
    }
    return "none"
  }
  return "none"
}
