import { describe, expect, it } from 'vitest'
import { CircuitBreaker } from '../src/circuit-breaker.js'
import { CircuitOpenError } from '../src/errors.js'
import { TestClock } from '../src/time.js'

const fail = () => Promise.reject(new Error('boom'))
const succeed = () => Promise.resolve('ok')

describe('CircuitBreaker', () => {
  it('opens after the failure threshold and fails fast', async () => {
    const clock = new TestClock(0)
    const breaker = new CircuitBreaker({ name: 'test', failureThreshold: 2, clock })

    await expect(breaker.execute(fail)).rejects.toThrow('boom')
    await expect(breaker.execute(fail)).rejects.toThrow('boom')
    expect(breaker.currentState).toBe('OPEN')
    await expect(breaker.execute(succeed)).rejects.toBeInstanceOf(CircuitOpenError)
  })

  it('half-opens after the reset timeout and closes on probe success', async () => {
    const clock = new TestClock(0)
    const breaker = new CircuitBreaker({
      name: 'test',
      failureThreshold: 1,
      successThreshold: 1,
      resetTimeoutMs: 1000,
      clock,
    })

    await expect(breaker.execute(fail)).rejects.toThrow()
    expect(breaker.currentState).toBe('OPEN')

    clock.advance(1000)
    expect(breaker.currentState).toBe('HALF_OPEN')
    await expect(breaker.execute(succeed)).resolves.toBe('ok')
    expect(breaker.currentState).toBe('CLOSED')
  })

  it('drops failures outside the rolling window', async () => {
    const clock = new TestClock(0)
    const breaker = new CircuitBreaker({
      name: 'test',
      failureThreshold: 2,
      rollingWindowMs: 1000,
      clock,
    })
    await expect(breaker.execute(fail)).rejects.toThrow()
    clock.advance(2000)
    await expect(breaker.execute(fail)).rejects.toThrow()
    expect(breaker.currentState).toBe('CLOSED')
  })
})
