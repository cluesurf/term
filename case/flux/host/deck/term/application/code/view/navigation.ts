import { makeSignal, readSignal, writeSignal } from "./reactive"
import { keepHistory, restoreHistory } from "./native/address"
import { goBack, pagePath, pushPath, replacePath, setTitle } from "../dom/native/node/page"
import { split, startsWith } from "../../../base/code/text"
import type { Signal } from "./reactive"

import { __termIntStop, __termReadPast, __termPop, __termShare } from "../../../runtime"

export interface NavigationState {
  paths: string[]
  current: Signal<string>
}

export const navigation: NavigationState = __termShare({
  paths: ([] as string[]),
  current: makeSignal("/"),
})

export function currentPath(): string {
  return readSignal(navigation.current)
}

export function routeSignal(): Signal<string> {
  return navigation.current
}

export function arrive(path: string): void {
  keepHistory(navigation.paths)
  writeSignal(navigation.current, path)
}

export function startNavigation(): void {
  const paths: string[] = navigation.paths
  while (paths.length > 0) {
    const gone: string = __termPop(paths)
  }
  const kept: string[] = restoreHistory()
  for (const path of kept) {
    paths.push(path)
  }
  if (paths.length === 0) {
    paths.push(pagePath())
  }
  const __n0 = paths.length - 1; if (
    !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
  ) __termIntStop(__n0); const top: number = __n0
  arrive((top >= 0 && top < paths.length ? paths[top]! : __termReadPast(paths, top)))
}

export function navigate(path: string): void {
  navigation.paths.push(path)
  pushPath(path)
  arrive(path)
}

export function navigateReplace(path: string): void {
  const paths: string[] = navigation.paths
  if (paths.length > 0) {
    const gone: string = __termPop(paths)
  }
  paths.push(path)
  replacePath(path)
  arrive(path)
}

export function navigateBack(): boolean {
  const paths: string[] = navigation.paths
  if (paths.length > 1) {
    const gone: string = __termPop(paths)
    goBack()
    const __n1 = paths.length - 1; if (
      !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
    ) __termIntStop(__n1); const top: number = __n1
    arrive((top >= 0 && top < paths.length ? paths[top]! : __termReadPast(paths, top)))
    return true
  }
  return false
}

export function followAddress(): void {
  const here: string = pagePath()
  const paths: string[] = navigation.paths
  let below: string = here
  if (paths.length > 1) {
    const __n2 = paths.length - 2; if (
      !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
    ) __termIntStop(__n2); const under: number = __n2
    below = (under >= 0 && under < paths.length ? paths[under]! : __termReadPast(paths, under))
  }
  if (paths.length > 1 && below === here) {
    const gone: string = __termPop(paths)
  } else {
    if (currentPath() !== here) {
      paths.push(here)
    } else {
      const same: number = 0
    }
  }
  arrive(here)
}

export function routeMatches(pattern: string, path: string): boolean {
  const wanted: string[] = split(pattern, "/")
  const given: string[] = split(path, "/")
  if (wanted.length !== given.length) {
    return false
  }
  let same: boolean = true
  const walkHead0: number = wanted.length
  let index: number = 0
  while (index < walkHead0) {
    const part: string = (index >= 0 && index < wanted.length ? wanted[index]! : __termReadPast(
      wanted,
      index,
    ))
    if (
      part !== (index >= 0 && index < given.length ? given[index]! : __termReadPast(
        given,
        index,
      ))
        && startsWith(part, ":") !== true
    ) {
      same = false
    }
    index = index + 1
  }
  return same
}

export function routeParam(pattern: string, path: string, name: string): string {
  const wanted: string[] = split(pattern, "/")
  const given: string[] = split(path, "/")
  let found: string = ""
  const walkHead1: number = wanted.length
  let index: number = 0
  if (index >= 0 && walkHead1 - 1 < wanted.length && walkHead1 - 1 < given.length) {
    while (index < walkHead1) {
      if (index < given.length && wanted[index]! === `:${name}`) {
        found = given[index]!
      }
      index = index + 1
    }
  } else {
    while (index < walkHead1) {
      if (
        index < given.length
          && (
            index >= 0 && index < wanted.length ? wanted[index]! : __termReadPast(wanted, index)
          ) === `:${name}`
      ) {
        found = (index >= 0 && index < given.length ? given[index]! : __termReadPast(
          given,
          index,
        ))
      }
      index = index + 1
    }
  }
  return found
}

export function setRouteTitle(title: string): void {
  setTitle(title)
}
