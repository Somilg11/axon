/**
 * `Idempotency-Key` handling for creating and charging requests (§21).
 *
 * The failure this prevents is specific and expensive: a client times out, does
 * not know whether the refund went through, and retries. Without this plugin
 * the customer is refunded twice.
 *
 * Three properties, each earning its complexity:
 *
 * 1. **The row is written BEFORE the work runs** (`IN_FLIGHT`). A concurrent
 *    duplicate loses the race on the unique index and is told to retry rather
 *    than executing a second refund in parallel. Recording the key only after
 *    success protects against sequential retries — which is not the case that
 *    hurts.
 *
 * 2. **The request body is hashed.** The same key with a different body is a
 *    caller bug: either a reused key or a retry that mutated its payload.
 *    Replaying the first response would silently discard the second request, so
 *    it is rejected loudly instead.
 *
 * 3. **Only successful responses are retained.** A 4xx or 5xx releases the key,
 *    because a client that got a 500 must be able to genuinely retry. Locking a
 *    key on failure turns a transient error into a permanent one.
 */
import { createHash } from 'node:crypto'
import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import fp from 'fastify-plugin'
import { AppError, ConflictError, ErrorCode, ValidationError, newId } from '@axon/core'
import { DAY } from '@axon/core'

const HEADER = 'idempotency-key'
const REPLAY_HEADER = 'idempotency-replayed'
const RETENTION_MS = 7 * DAY

declare module 'fastify' {
  interface FastifyContextConfig {
    /** Set on routes that create or charge. Off by default. */
    idempotent?: boolean
  }
  interface FastifyRequest {
    idempotencyRecordId?: string
  }
}

/**
 * Stable hash of what the caller asked for. Key order in JSON is not
 * significant, so the body is canonicalised first — otherwise a client whose
 * serializer reorders fields between attempts is wrongly told its key was
 * reused.
 */
function hashRequest(request: FastifyRequest): string {
  return createHash('sha256')
    .update(request.method)
    .update(request.url)
    .update(canonicalize(request.body ?? null))
    .digest('hex')
}

function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`)
  return `{${entries.join(',')}}`
}

const idempotencyPlugin: FastifyPluginAsync = async (app) => {
  const { prisma } = app.axon

  app.addHook('preHandler', async (request, reply) => {
    if (!request.routeOptions?.config?.idempotent) return

    const raw = request.headers[HEADER]
    const key = Array.isArray(raw) ? raw[0] : raw

    if (!key) {
      throw new ValidationError(`${HEADER} header is required on this endpoint.`, undefined, {
        header: HEADER,
      })
    }
    if (key.length < 8 || key.length > 255) {
      throw new ValidationError(`${HEADER} must be between 8 and 255 characters.`)
    }

    const endpoint = `${request.method} ${request.routeOptions.url}`
    const requestHash = hashRequest(request)
    const { organizationId, workspaceId } = request.tenant

    try {
      const record = await prisma.idempotencyKey.create({
        data: {
          id: newId('idm'),
          organizationId,
          workspaceId: workspaceId!,
          key,
          endpoint,
          requestHash,
          status: 'IN_FLIGHT',
          expiresAt: new Date(Date.now() + RETENTION_MS),
        },
      })
      request.idempotencyRecordId = record.id
      return
    } catch (error) {
      // Unique violation on (workspaceId, endpoint, key) — this key was seen
      // before. Everything below decides which kind of "before" it was.
      if (!isUniqueViolation(error)) throw error
    }

    const existing = await prisma.idempotencyKey.findUnique({
      where: { workspaceId_endpoint_key: { workspaceId: workspaceId!, endpoint, key } },
    })

    if (!existing) {
      // The row vanished between the failed insert and this read — a sweeper
      // ran, or a concurrent failure released it. Tell the caller to retry
      // rather than guessing.
      throw new ConflictError('Idempotency key is in an indeterminate state; retry.', { key })
    }

    if (existing.requestHash !== requestHash) {
      throw new AppError({
        code: ErrorCode.IDEMPOTENCY_KEY_REUSED,
        status: 409,
        message: `${HEADER} was already used for a different request body.`,
        context: { key, endpoint },
        publicContext: { key },
        retryable: false,
      })
    }

    if (existing.status === 'IN_FLIGHT') {
      throw new AppError({
        code: ErrorCode.CONFLICT,
        status: 409,
        message: 'An identical request is already in flight.',
        context: { key, endpoint },
        publicContext: { retryAfter: 1 },
        retryable: true,
      })
    }

    // Completed: replay the original response verbatim. The caller cannot tell
    // the difference except for the replay header, and no side effect runs.
    void reply
      .status(existing.responseStatus ?? 200)
      .header(REPLAY_HEADER, 'true')
      .send(existing.responseBody)
  })

  app.addHook('onSend', async (request, reply, payload) => {
    const recordId = request.idempotencyRecordId
    if (!recordId) return payload

    if (reply.statusCode >= 200 && reply.statusCode < 300) {
      await prisma.idempotencyKey.update({
        where: { id: recordId },
        data: {
          status: 'COMPLETED',
          responseStatus: reply.statusCode,
          responseBody: typeof payload === 'string' ? JSON.parse(payload) : undefined,
          completedAt: new Date(),
        },
      })
    } else {
      // Release the key so a genuine retry is possible. A 500 that permanently
      // burns the caller's key converts a transient failure into a dead end.
      await prisma.idempotencyKey.delete({ where: { id: recordId } }).catch(() => undefined)
    }

    return payload
  })
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string })?.code === 'P2002'
}

export default fp(idempotencyPlugin, { name: 'idempotency', dependencies: ['tenant-context'] })
