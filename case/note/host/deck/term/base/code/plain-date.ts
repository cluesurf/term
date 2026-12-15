import { __termInt, __termIntStop } from "../../runtime"

export function quotient(a: number, b: number): number {
  const __n0 = Math.trunc(
    __termInt(a - __termInt(__termInt(__termInt(a % b) + b) % b)) / b
  ); if (
    !(__n0 <= 9007199254740991 && __n0 >= -9007199254740991)
  ) __termIntStop(__n0); return __n0
}

export interface PlainDate {
  year: number
  month: number
  day: number
}

export function plainDateToDayNumber(self: PlainDate): number {
  let adjust: number = 0
  if (self.month <= 2) {
    adjust = 1
  }
  const __n1 = self.year - adjust; if (
    !(__n1 <= 9007199254740991 && __n1 >= -9007199254740991)
  ) __termIntStop(__n1); const yearPrime: number = __n1
  const __n2 = self.month + 9; if (
    !(__n2 <= 9007199254740991 && __n2 >= -9007199254740991)
  ) __termIntStop(__n2); let monthTerm: number = __n2
  if (self.month > 2) {
    const __n3 = self.month - 3; if (
      !(__n3 <= 9007199254740991 && __n3 >= -9007199254740991)
    ) __termIntStop(__n3); monthTerm = __n3
  }
  const era: number = quotient(yearPrime, 400)
  const __n4 = yearPrime - __termInt(era * 400); if (
    !(__n4 <= 9007199254740991 && __n4 >= -9007199254740991)
  ) __termIntStop(__n4); const yearOfEra: number = __n4
  const __n5 = __termInt(quotient(
    __termInt(__termInt(monthTerm * 153) + 2),
    5,
  ) + self.day) - 1; if (
    !(__n5 <= 9007199254740991 && __n5 >= -9007199254740991)
  ) __termIntStop(__n5); const dayOfYear: number = __n5
  const __n6 = __termInt(
    __termInt(__termInt(yearOfEra * 365) + quotient(yearOfEra, 4)) - quotient(yearOfEra, 100)
  ) + dayOfYear; if (
    !(__n6 <= 9007199254740991 && __n6 >= -9007199254740991)
  ) __termIntStop(__n6); const dayOfEra: number = __n6
  const __n7 = __termInt(__termInt(era * 146097) + dayOfEra) - 719468; if (
    !(__n7 <= 9007199254740991 && __n7 >= -9007199254740991)
  ) __termIntStop(__n7); return __n7
}

export function plainDateDayOfWeek(self: PlainDate): number {
  const raw: number = __termInt(plainDateToDayNumber(self) + 4) % 7
  if (raw < 0) {
    return raw + 7
  } else {
    return raw
  }
}

export function plainDateAddDays(self: PlainDate, count: number): PlainDate {
  return fromDayNumber(__termInt(plainDateToDayNumber(self) + count))
}

export function fromParts(year: number, month: number, day: number): PlainDate {
  return { year: year, month: month, day: day }
}

export function fromDayNumber(number: number): PlainDate {
  const __n8 = number + 719468; if (
    !(__n8 <= 9007199254740991 && __n8 >= -9007199254740991)
  ) __termIntStop(__n8); const z: number = __n8
  const era: number = quotient(z, 146097)
  const __n9 = z - __termInt(era * 146097); if (
    !(__n9 <= 9007199254740991 && __n9 >= -9007199254740991)
  ) __termIntStop(__n9); const dayOfEra: number = __n9
  const yearOfEra: number = quotient(
    __termInt(
      __termInt(
        __termInt(dayOfEra - quotient(dayOfEra, 1460)) + quotient(dayOfEra, 36524)
      ) - quotient(dayOfEra, 146096)
    ),
    365,
  )
  const __n10 = yearOfEra + __termInt(era * 400); if (
    !(__n10 <= 9007199254740991 && __n10 >= -9007199254740991)
  ) __termIntStop(__n10); const baseYear: number = __n10
  const __n11 = dayOfEra - __termInt(
    __termInt(__termInt(yearOfEra * 365) + quotient(yearOfEra, 4)) - quotient(yearOfEra, 100)
  ); if (
    !(__n11 <= 9007199254740991 && __n11 >= -9007199254740991)
  ) __termIntStop(__n11); const dayOfYear: number = __n11
  const monthPrime: number = quotient(__termInt(__termInt(dayOfYear * 5) + 2), 153)
  const __n12 = __termInt(dayOfYear - quotient(
    __termInt(__termInt(monthPrime * 153) + 2),
    5,
  )) + 1; if (
    !(__n12 <= 9007199254740991 && __n12 >= -9007199254740991)
  ) __termIntStop(__n12); const day: number = __n12
  const __n13 = monthPrime - 9; if (
    !(__n13 <= 9007199254740991 && __n13 >= -9007199254740991)
  ) __termIntStop(__n13); let month: number = __n13
  if (monthPrime < 10) {
    const __n14 = monthPrime + 3; if (
      !(__n14 <= 9007199254740991 && __n14 >= -9007199254740991)
    ) __termIntStop(__n14); month = __n14
  }
  let yearFix: number = 0
  if (month <= 2) {
    yearFix = 1
  }
  return { year: __termInt(baseYear + yearFix), month: month, day: day }
}

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && year % 100 !== 0 || year % 400 === 0
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    if (isLeapYear(year)) {
      return 29
    } else {
      return 28
    }
  } else {
    if (month === 4 || month === 6 || (month === 9 || month === 11)) {
      return 30
    } else {
      return 31
    }
  }
}
