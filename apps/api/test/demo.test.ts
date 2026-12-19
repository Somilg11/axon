import { afterEach, expect, it, vi } from 'vitest'
import { demoAttempt, demoScope, attempts } from '../src/services/demo.js'
afterEach(() => vi.unstubAllEnvs())
it('restricts controlled responses to explicit local fixture tickets', () => {
  const id = [...attempts.keys()][0]!
  vi.stubEnv('DATABASE_URL', 'postgresql://localhost/axon')
  vi.stubEnv('AXON_LOCAL_DEMO', '0')
  expect(demoAttempt(demoScope, id)).toBeUndefined()
  vi.stubEnv('AXON_LOCAL_DEMO', '1')
  expect(demoAttempt(demoScope, id)).toBeDefined()
  expect(demoAttempt(demoScope, 'different')).toBeUndefined()
  expect(demoAttempt({ ...demoScope, workspaceId: 'other' }, id)).toBeUndefined()
  expect(demoAttempt({ ...demoScope, organizationId: 'other' }, id)).toBeUndefined()
  vi.stubEnv('DATABASE_URL', 'postgresql://example.invalid/axon')
  expect(demoAttempt(demoScope, id)).toBeUndefined()
  vi.stubEnv('DATABASE_URL', 'postgresql://localhost/axon')
  vi.stubEnv('NODE_ENV', 'production')
  expect(demoAttempt(demoScope, id)).toBeUndefined()
})
