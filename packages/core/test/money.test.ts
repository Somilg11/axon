import { describe, expect, it } from 'vitest'
import { add, fromMajor, gt, money, subtract, toMajor } from '../src/money.js'

describe('money', () => {
  it('rejects non-integer minor units', () => {
    expect(() => money(10.5)).toThrow(TypeError)
  })

  it('survives the float trap', () => {
    const total = add(fromMajor(0.1), fromMajor(0.2))
    expect(toMajor(total)).toBe(0.3)
  })

  it('refuses cross-currency arithmetic', () => {
    expect(() => add(money(1, 'INR'), money(1, 'USD'))).toThrow(TypeError)
  })

  it('compares and subtracts', () => {
    expect(gt(fromMajor(4999), fromMajor(5000))).toBe(false)
    expect(toMajor(subtract(fromMajor(5000), fromMajor(4999)))).toBe(1)
  })
})
