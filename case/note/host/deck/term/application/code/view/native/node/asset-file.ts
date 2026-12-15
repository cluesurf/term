import * as __dock_nodeFs from "node:fs"
const nodeFs: any = __dock_nodeFs
import * as __dock_nodePath from "node:path"
const nodePath: any = __dock_nodePath
import { __termCaught, __termInt, __TermStop } from "../../../../../runtime"

export interface AssetFile {
  found: boolean
  body: string
}

export function missingAsset(): AssetFile {
  return { found: false, body: "" }
}

export function extensionOf(value: string): string {
  const dot: number = (value).lastIndexOf(".")
  if (dot >= 0) {
    return (value).slice(__termInt(dot + 1)).toLowerCase()
  }
  return ""
}

export function readAsset(urlPath: string): AssetFile {
  const safe: string = (nodePath.normalize((urlPath).replace(/^\/+base\/+/, ""))).replace(
    /^(\.\.([/\\]|$))+/,
    "",
  )
  if (safe === "" || safe === ".") {
    return missingAsset()
  }
  const file: any = nodePath.join(process.cwd(), "build", safe)
  const extension: string = extensionOf(safe)
  let answer: AssetFile = missingAsset()
  try {
    if (nodeFs.existsSync(file) && ((nodeFs.statSync(file)).isFile())) {
      if ([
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
      ].includes(extension)) {
        answer = { found: true, body: (nodeFs.readFileSync(file)).toString("base64") }
      } else {
        answer = { found: true, body: nodeFs.readFileSync(file, "utf8") }
      }
    }
  } catch (problem: any) { if (problem?.name === "__TermStop") throw problem; problem = __termCaught(problem);
    answer = missingAsset()
  }
  return answer
}
