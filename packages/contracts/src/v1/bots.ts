import { z } from 'zod'
const ref = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/)
export const setup = z
  .object({
    name: z.string().trim().min(1).max(60),
    instruction: z.enum(['Keep it brief', 'Use a friendly greeting']),
    documentId: ref,
  })
  .strict()
export const bot = setup.extend({ id: ref, prefix: z.string().nullable(), revoked: z.boolean() })
export const message = z
  .object({
    question: z.string().trim().min(1).max(500),
    requestId: z.string().uuid(),
    session: ref,
  })
  .strict()
export const chat = message.extend({ customer: ref })
export const result = z
  .object({
    outcome: z.enum(['answered', 'handoff']),
    answer: z.string().min(1).max(1100),
    reason: z.string().max(180),
    lookup: z.string().max(120),
    provider: z.string().max(120),
    failure: z.boolean(),
    quota: z.boolean(),
    citations: z
      .array(
        z
          .object({
            title: z.string().max(300),
            version: ref,
            chunk: ref,
            excerpt: z.string().max(800),
          })
          .strict(),
      )
      .max(1),
  })
  .strict()
export const keyAction = z
  .object({ action: z.enum(['rotate', 'revoke']), password: z.string().min(1).max(1024) })
  .strict()
export const keyResult = z.object({ key: z.string().nullable() })
export const days = z.object({ days: z.coerce.number().int().min(1).max(90).default(7) }).strict()
export const reportQuery = days
  .extend({ window: z.enum(['rolling', 'utc']).default('rolling') })
  .strict()
export const attempt = z.object({
  provider: z.string(),
  model: z.string(),
  status: z.string(),
  fallback: z.boolean(),
  input: z.number().nullable(),
  output: z.number().nullable(),
  total: z.number().nullable(),
  usd: z.number().nullable(),
  rateCard: z.string().nullable(),
})
export const totals = z.object({
  messages: z.number(),
  answered: z.number(),
  handoffs: z.number(),
  failures: z.number(),
  limited: z.number(),
  quota: z.number(),
  attempts: z.number().nullable(),
  fallbacks: z.number(),
  input: z.number().nullable(),
  output: z.number().nullable(),
  total: z.number().nullable(),
  usd: z.number().nullable(),
})
export const usage = z.object({
  all: totals,
  groups: z.array(totals.extend({ botId: z.string(), name: z.string(), source: z.string() })),
})
export type Usage = z.infer<typeof usage>
export const report = z.object({
  messages: z.number(),
  answered: z.number(),
  handoffs: z.number(),
  failures: z.number(),
  quota: z.number(),
  median: z.number().nullable(),
  recent: z.array(
    z.object({
      id: z.string(),
      session: z.string(),
      source: z.string(),
      attempts: z.array(attempt).nullable(),
      at: z.string(),
      question: z.string(),
      result,
    }),
  ),
})
export type Bot = z.infer<typeof bot>
export type Message = z.infer<typeof chat>
export type Result = z.infer<typeof result>
export type Report = z.infer<typeof report>

export const overviewQuery = z
  .object({ days: z.coerce.number().int().min(1).max(30).default(7) })
  .strict()
export const overview = z.object({
  from: z.string().datetime(),
  through: z.string().datetime(),
  timezone: z.literal('UTC'),
  usage,
  daily: z
    .array(
      z.object({
        day: z.string(),
        messages: z.number(),
        answered: z.number(),
        handoffs: z.number(),
        errors: z.number(),
        integration: z.number(),
        playground: z.number(),
        legacy: z.number(),
      }),
    )
    .max(30),
  progress: z.object({
    policies: z.number(),
    bots: z.number(),
    activeKeys: z.number(),
    testAnswers: z.number(),
    testHandoffs: z.number(),
    integration: z.number(),
  }),
})
export type Overview = z.infer<typeof overview>

export const activityQuery = z
  .object({ days: z.coerce.number().int().min(1).max(365).default(365) })
  .strict()
export const activity = z.object({
  from: z.string().datetime(),
  through: z.string().datetime(),
  timezone: z.literal('UTC'),
  daily: z
    .array(
      z.object({
        day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        messages: z.number().int().nonnegative(),
        answered: z.number().int().nonnegative(),
        handoffs: z.number().int().nonnegative(),
      }),
    )
    .max(365),
})
export type Activity = z.infer<typeof activity>

export const analyticsQuery = overviewQuery
export const analytics = z.object({
  botId: z.string().uuid(),
  from: z.string().datetime(),
  through: z.string().datetime(),
  timezone: z.literal('UTC'),
  daily: activity.shape.daily.element
    .extend({ errors: z.number().int().nonnegative() })
    .array()
    .max(30),
  usage,
  median: z.number().nullable(),
})
export type Analytics = z.infer<typeof analytics>
