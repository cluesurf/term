import { lastIndexOf, split, startsWith, substring, toLowerCase, trim, trimStart } from "../../../../base/code/text"
import { hashGetOrDefault, hashKeys } from "../../../../base/code/hash"
import { listContains } from "../../../../base/code/list"

import { __termInt, __termReadPast } from "../../../../runtime"

export const assetTypes: Map<string, string> = new Map([
  ["css", "text/css; charset=utf-8"],
  ["js", "text/javascript; charset=utf-8"],
  ["mjs", "text/javascript; charset=utf-8"],
  ["json", "application/json; charset=utf-8"],
  ["svg", "image/svg+xml"],
  ["png", "image/png"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["gif", "image/gif"],
  ["webp", "image/webp"],
  ["ico", "image/x-icon"],
  ["woff", "font/woff"],
  ["woff2", "font/woff2"],
  ["ttf", "font/ttf"],
  ["otf", "font/otf"],
  ["txt", "text/plain; charset=utf-8"],
  ["xml", "application/xml; charset=utf-8"],
  ["avif", "image/avif"],
  ["bmp", "image/bmp"],
  ["eot", "application/vnd.ms-fontobject"],
  ["mp3", "audio/mpeg"],
  ["wav", "audio/wav"],
  ["ogg", "audio/ogg"],
  ["mp4", "video/mp4"],
  ["webm", "video/webm"],
  ["mov", "video/quicktime"],
  ["pdf", "application/pdf"],
  ["wasm", "application/wasm"],
])

export const binaryExtensions: string[] = [
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "ico",
  "avif",
  "bmp",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "eot",
  "mp3",
  "wav",
  "ogg",
  "mp4",
  "webm",
  "mov",
  "pdf",
  "wasm",
]

export function answerPathExtension(path: string): string {
  const dot: number = lastIndexOf(path, ".")
  if (dot < 0) {
    return ""
  }
  return toLowerCase(substring(path, __termInt(dot + 1), 9007199254740991))
}

export function answerIsTreeCode(type: string): boolean {
  const parts: string[] = split(toLowerCase(type), ";")
  return trim((0 < parts.length ? parts[0]! : __termReadPast(
    parts,
    0,
  ))) === "application/tree+code"
}

export function answerIsHtml(body: string): boolean {
  const head: string = toLowerCase(substring(trimStart(body), 0, 14))
  return startsWith(head, "<!doctype") || startsWith(head, "<html")
}

export function answerHasType(headers: Map<string, string>): boolean {
  for (const key of hashKeys(headers)) {
    if (toLowerCase(key) === "content-type") {
      return true
    }
  }
  return false
}

export function answerGivenType(headers: Map<string, string>): string {
  for (const key of hashKeys(headers)) {
    if (toLowerCase(key) === "content-type") {
      return hashGetOrDefault(headers, key, "")
    }
  }
  return ""
}

export function assetType(extension: string): string {
  return hashGetOrDefault(assetTypes, extension, "")
}

export function assetIsBinary(extension: string): boolean {
  return listContains(binaryExtensions, extension)
}

export function answerIsRedirect(status: number): boolean {
  return status >= 300 && status < 400
}
