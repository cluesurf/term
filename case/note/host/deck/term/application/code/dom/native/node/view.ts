import type { Maybe } from "../../../../../base/code/maybe"

export interface View {
  handle: PageElement
}

export interface PageElement {
  tag: string
  text: string
  value: string
  attributes: any[]
  styles: any[]
  classes: any[]
  children: any[]
  listeners: any[]
  parent: Maybe<View>
}
