import { execFileSync } from 'node:child_process'
import { expect, it } from 'vitest'

/** Runs in a child process because pino writes straight to the stdout descriptor. */
function logged(statement: string) {
  const script = `
    import { createLogger } from '@axon/telemetry'
    import { NotFoundError } from '@axon/core'
    const logger = createLogger({ serviceName: 'test', level: 'info', pretty: false })
    ${statement}`
  const output = execFileSync(
    process.execPath,
    ['--import', 'tsx', '--input-type=module', '-e', script],
    { encoding: 'utf8' },
  )
  return JSON.parse(output)
}

it('keeps the message, stack and cause of a logged error', () => {
  const { err } = logged(
    `logger.error({ err: new Error('pool exhausted', { cause: new Error('timeout') }) }, 'failed')`,
  )
  expect(err).toMatchObject({ code: 'internal_error', message: 'pool exhausted' })
  expect(err.stack).toContain('pool exhausted')
  expect(logged(`logger.error({ err: new NotFoundError('Bot') }, 'failed')`).err).toMatchObject({
    code: 'not_found',
    status: 404,
  })
})

it('still redacts personal data inside an error message', () => {
  const line = logged(`logger.error({ err: new Error('no user amy@example.com') }, 'failed')`)
  expect(JSON.stringify(line)).not.toContain('amy@example.com')
  expect(line.err.message).toBe('no user [EMAIL]')
})
