export function jsonIsObject(value: any): boolean {
  return !(value == null) && ((typeof value === ("object")) && !Array.isArray(value))
}

export function jsonSetField(value: any, key: string, field: any): any {
  ;((value)[key] = field)
  return value
}

export function jsonPushItem(value: any, item: any): any {
  ;(value).push(item)
  return value
}

export function jsonObjectKeys(value: any): string[] {
  if (jsonIsObject(value)) {
    return Object.keys(value)
  }
  return ([] as string[])
}

export function jsonIsText(value: any): boolean {
  return (typeof value === ("string"))
}

export function jsonIsBoolean(value: any): boolean {
  return (typeof value === ("boolean"))
}

export function jsonGetField(value: any, key: string): any {
  if (jsonIsObject(value) && (key in value)) {
    return value[key]
  }
  return null
}

export function jsonGetItem(value: any, index: number): any {
  if (Array.isArray(value) && (index >= 0 && index < value.length)) {
    return value[index]
  }
  return null
}

export function jsonArrayItem(value: any, index: number): any {
  return jsonGetItem(value, index)
}

export function jsonAsNumber(value: any): number {
  if ((typeof value === ("number"))) {
    return value
  }
  return 0
}

export function jsonAsText(value: any): string {
  if ((typeof value === ("string"))) {
    return value
  }
  return ""
}

export function jsonAsBoolean(value: any): boolean {
  if (jsonIsBoolean(value)) {
    return value
  }
  return false
}

export function jsonArraySize(value: any): number {
  if (Array.isArray(value)) {
    return value.length
  }
  return 0
}
