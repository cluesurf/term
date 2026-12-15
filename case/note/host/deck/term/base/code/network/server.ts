import { serverServe, serverStart, serverStop, streamClose, streamGone, streamOpen, streamWrite } from "../native/node/network/server"
import { split } from "../text"
import { sleep10 } from "../clock"
import type { Request } from "./server/request"
import type { EventStream, Response } from "./server/response"

import { TermException, __termRaised, __termCaught, __TermStop } from "../../../runtime"

export interface Server {
  dock: any
  host: string
  port: number
}

export async function start(
  port: number,
  host: string = "0.0.0.0",
  handler: (a0: Request) => Response,
  secure: boolean = false,
  certificate: string = "",
  key: string = "",
): Promise<Server> {
  return await serverStart(port, host, handler, secure, certificate, key)
}

export async function stop(server: Server): Promise<void> {
  await serverStop(server)
}

export function serve(
  port: number,
  host: string = "0.0.0.0",
  handler: (a0: Request) => Response,
  secure: boolean = false,
  certificate: string = "",
  key: string = "",
): void {
  serverServe(port, host, handler, secure, certificate, key)
}

export function openStream(request: Request): EventStream {
  let id: number = 0
  try {
    id = streamOpen()
    streamWrite(id, ": open\n\n")
  } catch (problem: any) {
    if (problem?.name === "__TermStop") throw problem
    problem = __termCaught(problem)
  }
  return { id: id }
}

export function sendEvent(stream: EventStream, name: string, data: string): void {
  let frame: string = ""
  if (name !== "") {
    frame = `event: ${name}
`
  }
  for (const line of split(data, "\n")) {
    frame = `${frame}data: ${line}
`
  }
  frame = `${frame}
`
  const written: boolean = streamWrite(stream.id, frame)
  if (!written) {
    throw __termRaised(
      new TermException({
        host: "",
        form: "failure",
        note: `the event stream ${stream.id} is over: its peer left, or it was ended`,
        code: "",
        time: Date.now(),
        link: {},
      }),
      "send-event @term/base/code/network/server.tree:182",
    )
  }
}

export function endStream(stream: EventStream): void {
  streamClose(stream.id)
}

export async function streamEnded(stream: EventStream): Promise<void> {
  while (!streamGone(stream.id)) {
    await sleep10(20)
  }
}
