// JSON over the host JSON. The parsed value is the opaque dynamic value (any); the accessors navigate it directly.
const defineJsonField = (
  target: Record<string, any>,
  key: string,
  field: any,
): void => {
  if (key === '__proto__') {
    return
  }
  if (
    Object.getPrototypeOf(target) !== null &&
    (key === 'constructor' || key === 'prototype')
  ) {
    return
  }
  Object.defineProperty(target, key, {
    value: field,
    writable: true,
    enumerable: true,
    configurable: true,
  })
}

const jsonReplacer = (_key: string, value: any): any => {
  if (typeof value === 'bigint') {
    const asNumber = Number(value)
    return Number.isSafeInteger(asNumber) ? asNumber : value.toString()
  }
  if (value instanceof Map) {
    const plain: Record<string, any> = Object.create(null)
    for (const [k, v] of value.entries()) {
      defineJsonField(plain, String(k), v)
    }
    return plain
  }
  if (value instanceof Set) {
    return Array.from(value.values())
  }
  return value
}

const toSnakeKey = (key: string): string =>
  key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/-/g, '_').toLowerCase()

const toKebabKey = (key: string): string =>
  key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/_/g, '-').toLowerCase()

const toPascalKey = (key: string): string =>
  toKebabKey(key)
    .split('-')
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ''))
    .join('')

const convertKeyPolicy = (key: string, keyCase: string): string => {
  if (keyCase === 'camel') return key
  if (keyCase === 'kebab') return toKebabKey(key)
  if (keyCase === 'pascal') return toPascalKey(key)
  return toSnakeKey(key)
}

const mapKeysForPolicy = (value: any, keyCase: string): any => {
  if (value === null || value === undefined || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((item) => mapKeysForPolicy(item, keyCase))
  if (value instanceof Map) {
    const plain: Record<string, any> = Object.create(null)
    for (const [k, v] of value.entries()) {
      defineJsonField(plain, String(k), mapKeysForPolicy(v, keyCase))
    }
    return plain
  }
  if (value instanceof Set) {
    return Array.from(value.values(), (item) => mapKeysForPolicy(item, keyCase))
  }
  const out: Record<string, any> = Object.create(null)
  for (const key of Object.keys(value)) {
    defineJsonField(out, convertKeyPolicy(key, keyCase), mapKeysForPolicy(value[key], keyCase))
  }
  return out
}

const json = {
  parse: (text: string): any => JSON.parse(text),
  stringify: (value: any): string => JSON.stringify(value, jsonReplacer),
  encodeWithCase: (value: any, keyCase = 'snake'): string =>
    JSON.stringify(mapKeysForPolicy(value, keyCase), jsonReplacer),
  getField: (value: any, key: string): any =>
    value != null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.prototype.hasOwnProperty.call(value, key)
      ? value[key]
      : null,
  getItem: (value: any, index: number): any =>
    Array.isArray(value) && index >= 0 && index < value.length
      ? value[index]
      : null,
  asNumber: (value: any): number =>
    typeof value === 'number' ? value : 0,
  asText: (value: any): string =>
    typeof value === 'string' ? value : '',
  asBoolean: (value: any): boolean =>
    typeof value === 'boolean' ? value : false,
  isNull: (value: any): boolean =>
    value === null || value === undefined,
  makeObject: (): any => Object.create(null),
  setField: (value: any, key: string, field: any): any => {
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      defineJsonField(value, key, field)
    }
    return value
  },
  makeArray: (): any => [],
  pushItem: (value: any, item: any): any => {
    value.push(item)
    return value
  },
  fromText: (value: string): any => value,
  fromNumber: (value: number): any => value,
  fromBoolean: (value: boolean): any => value,
  makeNull: (): any => null,
  // the shape questions a reader of foreign JSON asks: what is this value, and what does it hold
  isArray: (value: any): boolean => Array.isArray(value),
  isObject: (value: any): boolean =>
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value),
  isText: (value: any): boolean => typeof value === 'string',
  isBoolean: (value: any): boolean => typeof value === 'boolean',
  arraySize: (value: any): number =>
    Array.isArray(value) ? value.length : 0,
  arrayItem: (value: any, index: number): any =>
    Array.isArray(value) && index >= 0 && index < value.length
      ? value[index]
      : null,
  objectKeys: (value: any): string[] =>
    value !== null && typeof value === 'object' && !Array.isArray(value)
      ? Object.keys(value)
      : [],
}
