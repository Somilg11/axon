/**
 * Money as integer minor units. Never a float.
 *
 * `0.1 + 0.2 !== 0.3` is a curiosity in a blog post and a defect in a refund.
 * Every amount in AXON is an integer count of the currency's minor unit
 * (paise for INR, cents for USD) plus an explicit currency code.
 */
export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP'

const MINOR_UNIT_EXPONENT: Record<CurrencyCode, number> = { INR: 2, USD: 2, EUR: 2, GBP: 2 }

export interface Money {
  /** Integer minor units. ₹4,999.00 → 499900. */
  readonly amount: number
  readonly currency: CurrencyCode
}

export function money(amount: number, currency: CurrencyCode = 'INR'): Money {
  if (!Number.isInteger(amount)) {
    throw new TypeError(`Money must be integer minor units, received ${amount}`)
  }
  return { amount, currency }
}

/** From a major-unit decimal (a UI input, a CSV cell). Rounds half away from zero. */
export function fromMajor(major: number, currency: CurrencyCode = 'INR'): Money {
  const factor = 10 ** MINOR_UNIT_EXPONENT[currency]
  return money(Math.round(major * factor), currency)
}

export function toMajor(value: Money): number {
  return value.amount / 10 ** MINOR_UNIT_EXPONENT[value.currency]
}

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new TypeError(`Currency mismatch: ${a.currency} vs ${b.currency}`)
  }
}

export function add(a: Money, b: Money): Money {
  assertSameCurrency(a, b)
  return money(a.amount + b.amount, a.currency)
}

export function subtract(a: Money, b: Money): Money {
  assertSameCurrency(a, b)
  return money(a.amount - b.amount, a.currency)
}

export function compare(a: Money, b: Money): -1 | 0 | 1 {
  assertSameCurrency(a, b)
  return a.amount < b.amount ? -1 : a.amount > b.amount ? 1 : 0
}

export const isZero = (v: Money) => v.amount === 0
export const isNegative = (v: Money) => v.amount < 0
export const gt = (a: Money, b: Money) => compare(a, b) === 1
export const gte = (a: Money, b: Money) => compare(a, b) >= 0

export function format(value: Money, locale = 'en-IN'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: value.currency,
    minimumFractionDigits: MINOR_UNIT_EXPONENT[value.currency],
  }).format(toMajor(value))
}
