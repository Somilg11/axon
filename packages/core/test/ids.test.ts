import { describe, expect, it } from 'vitest'
import { ID_PREFIX, idTimestamp, isValidId, newRunId, ulid } from '../src/ids.js'

describe('ids', () => {
  it('produces prefixed, valid ids', () => {
    const id = newRunId()
    expect(id.startsWith('run_')).toBe(true)
    expect(isValidId(id, ID_PREFIX.run)).toBe(true)
    expect(isValidId(id, ID_PREFIX.payment)).toBe(false)
  })

  it('sorts lexicographically by creation time', () => {
    const earlier = ulid(1_700_000_000_000)
    const later = ulid(1_700_000_001_000)
    expect(earlier < later).toBe(true)
  })

  it('round-trips the embedded timestamp', () => {
    const at = 1_700_000_000_000
    expect(idTimestamp(`run_${ulid(at)}`)?.getTime()).toBe(at)
  })
})
