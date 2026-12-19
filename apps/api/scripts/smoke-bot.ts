import { randomUUID, randomBytes } from 'node:crypto'
import { v1 } from '@axon/contracts'
import { z } from 'zod'

// Local synthetic account only. Credentials stay in memory and the key is revoked in finally.
const base = 'http://127.0.0.1:4000/v1'
const password = randomBytes(24).toString('base64url')
let token = '',
  workspace = '',
  bot = ''
async function call(path: string, body?: unknown, auth = token, scoped = true) {
  const response = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(60000),
    headers: {
      'content-type': 'application/json',
      ...(auth ? { authorization: 'Bearer ' + auth } : {}),
      ...(scoped && workspace ? { 'x-axon-workspace': workspace } : {}),
      ...(path.startsWith('/knowledge') ? { 'idempotency-key': randomUUID() } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  if (!response.ok) throw new Error(path + ' returned HTTP ' + response.status)
  return response.json() as Promise<unknown>
}
const account = z.object({ token: z.string() })
const id = z.object({ id: z.string() })
try {
  token = account.parse(
    await call(
      '/auth/register',
      {
        name: 'Synthetic smoke owner',
        email: 'smoke-' + randomUUID() + '@axon.test',
        password,
        organizationName: 'Synthetic portfolio smoke',
        dataRegion: 'IN',
      },
      '',
      false,
    ),
  ).token
  workspace = z.object({ data: z.array(id) }).parse(await call('/workspaces')).data[0]!.id
  console.log('Registered an isolated synthetic business.')
  const policy = id.parse(
    await call('/knowledge', {
      title: 'Synthetic pickup FAQ',
      sourceRef: 'smoke-' + randomUUID(),
      content:
        '# Delivery\nDelivery takes 30 to 45 minutes.\n\n# Pickup\nPickup is available at the front desk.',
      effectiveFrom: new Date(Date.now() - 86400000).toISOString(),
      metadata: { docType: 'policy', jurisdiction: 'IN', productLine: 'store' },
    }),
  )
  await call('/knowledge/' + policy.id + '/transitions', { action: 'publish' })
  bot = id.parse(
    await call('/bots', {
      name: 'Synthetic smoke bot',
      instruction: 'Keep it brief',
      documentId: policy.id,
    }),
  ).id
  const key = v1.bots.keyResult.parse(
    await call('/bots/' + bot + '/key', { action: 'rotate', password }),
  ).key
  if (!key) throw new Error('Key was not issued.')
  const question = {
    question: 'Pickup?',
    customer: 'synthetic-diner',
    session: 'smoke',
    requestId: randomUUID(),
  }
  const answer = v1.bots.result.parse(await call('/chat', question, key, false))
  if (
    answer.outcome !== 'answered' ||
    answer.citations[0]?.version !== policy.id ||
    answer.answer !== 'Pickup is available at the front desk.'
  )
    throw new Error('Grounded answer failed.')
  const replay = v1.bots.result.parse(await call('/chat', question, key, false))
  if (JSON.stringify(answer) !== JSON.stringify(replay)) throw new Error('Replay failed.')
  const handoff = v1.bots.result.parse(
    await call(
      '/chat',
      { ...question, question: 'Is parking available?', requestId: randomUUID() },
      key,
      false,
    ),
  )
  if (handoff.outcome !== 'handoff') throw new Error('Unsupported question did not hand off.')
  const report = v1.bots.report.parse(await call('/bots/' + bot + '/report?days=1'))
  if (report.messages !== 2 || report.answered !== 1 || report.handoffs !== 1)
    throw new Error('Usage totals failed.')
  console.log(
    'Published own FAQ; answered with a real citation; replay counted once; unsupported question handed off; usage matched.',
  )
} finally {
  if (bot) await call('/bots/' + bot + '/key', { action: 'revoke', password })
  if (token)
    await fetch(base + '/auth/logout', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token },
    })
  console.log('Smoke integration key revoked and session signed out.')
}
