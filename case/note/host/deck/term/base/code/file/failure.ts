import { exceptionCode, exceptionTime } from "../exception"

import { TermException, __termRaised, __termReadPast } from "../../../runtime"

export function libuvFileText(codeName: string): string {
  if (codeName === "EPERM") {
    return "operation not permitted"
  }
  if (codeName === "ENOENT") {
    return "no such file or directory"
  }
  if (codeName === "EIO") {
    return "i/o error"
  }
  if (codeName === "EACCES") {
    return "permission denied"
  }
  if (codeName === "EEXIST") {
    return "file already exists"
  }
  if (codeName === "ENOTDIR") {
    return "not a directory"
  }
  if (codeName === "EISDIR") {
    return "illegal operation on a directory"
  }
  if (codeName === "ENOSPC") {
    return "no space left on device"
  }
  if (codeName === "EROFS") {
    return "read-only file system"
  }
  if (codeName === "EMLINK") {
    return "too many links"
  }
  if (codeName === "ENAMETOOLONG") {
    return "name too long"
  }
  if (codeName === "ELOOP") {
    return "too many symbolic links encountered"
  }
  if (codeName === "ENOTEMPTY") {
    return "directory not empty"
  }
  return ""
}

export function stepNamesPath(step: string): boolean {
  if (step === "open") {
    return true
  }
  if (step === "watch") {
    return true
  }
  if (step === "scandir") {
    return true
  }
  if (step === "lstat") {
    return true
  }
  if (step === "unlink") {
    return true
  }
  if (step === "rmdir") {
    return true
  }
  return step === "mkdir"
}

export function wordFileFailure(
  codeName: string,
  step: string,
  path: string,
  hostText: string,
): string {
  const said: string = libuvFileText(codeName)
  if (said === "") {
    return hostText
  }
  if (stepNamesPath(step)) {
    return `${codeName}: ${said}, ${step} '${path}'`
  }
  return `${codeName}: ${said}, ${step}`
}

export function raiseFileFailure(refusal: string[], path: string): void {
  if ((0 < refusal.length ? refusal[0]! : __termReadPast(refusal, 0)) === "") {} else {
    const worded: string = wordFileFailure(
      (0 < refusal.length ? refusal[0]! : __termReadPast(refusal, 0)),
      (1 < refusal.length ? refusal[1]! : __termReadPast(refusal, 1)),
      path,
      (2 < refusal.length ? refusal[2]! : __termReadPast(refusal, 2)),
    )
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: `${worded}`,
        code: "",
        time: Date.now(),
        link: {},
      }),
      "raise-file-failure @term/base/code/file/failure.tree:220",
    )
  }
}

export function wordCopyFailure(
  codeName: string,
  from: string,
  to: string,
  hostText: string,
): string {
  const said: string = libuvFileText(codeName)
  if (said === "") {
    return hostText
  }
  return `${codeName}: ${said}, copyfile '${from}' -> '${to}'`
}

export function raiseCopyFailure(refusal: string[], from: string, to: string): void {
  if ((0 < refusal.length ? refusal[0]! : __termReadPast(refusal, 0)) === "") {} else {
    const worded: string = wordCopyFailure(
      (0 < refusal.length ? refusal[0]! : __termReadPast(refusal, 0)),
      from,
      to,
      (2 < refusal.length ? refusal[2]! : __termReadPast(refusal, 2)),
    )
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: `${worded}`,
        code: "",
        time: Date.now(),
        link: {},
      }),
      "raise-copy-failure @term/base/code/file/failure.tree:261",
    )
  }
}

export function raiseReadFailure(refusal: string[], path: string): void {
  if ((0 < refusal.length ? refusal[0]! : __termReadPast(refusal, 0)) === "ENOENT") {
    throw __termRaised(
      new TermException(
        {
          host: "@term/base",
          form: "absence",
          code: exceptionCode(),
          time: exceptionTime(),
          note: "Not found",
          link: { thing: path },
          base: undefined as any,
          site: undefined as any,
          flow: [],
        },
        "@term/base/code/exception.tree#absence",
      ),
      "raise-read-failure @term/base/code/file/failure.tree:274",
    )
  }
  raiseFileFailure(refusal, path)
}
