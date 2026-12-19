import { v1 } from '@axon/contracts'
import { ConflictError, NotFoundError } from '@axon/core'
import { appendAudit, tenantWhere, type TenantScope, type Prisma } from '@axon/db'
import { requireWorkspace, type ActorRef, type ServiceContext } from './context.js'

type Db = ServiceContext['prisma']

/** The list and review endpoints expose the same dates and persisted rules without per-row queries. */
export function serializeKnowledgeDocument(
  row: Prisma.KnowledgeDocumentGetPayload<{
    include: { _count: { select: { chunks: true } }; constraints: true }
  }>,
) {
  return v1.knowledge.knowledgeDocument.parse({
    ...row,
    effectiveFrom: row.effectiveFrom?.toISOString() ?? null,
    effectiveTo: row.effectiveTo?.toISOString() ?? null,
    chunkCount: row._count.chunks,
    constraints: Object.fromEntries(row.constraints.map((rule) => [rule.key, rule.value])),
  })
}

/** Document review includes the exact persisted constraints, not values regenerated from prose. */
export async function knowledgeDocument(db: Db, scope: TenantScope, id: string) {
  const row = await db.knowledgeDocument.findFirst({
    where: { ...tenantWhere(scope), id },
    include: { _count: { select: { chunks: true } }, constraints: true },
  })
  if (!row) throw new NotFoundError('KnowledgeDocument', id)
  return serializeKnowledgeDocument(row)
}

/** Any overlapping source with a different value blocks publication and direct constraint reads. */
export async function assertCompatible(db: Db, scope: TenantScope, id: string) {
  const doc = await knowledgeDocument(db, scope, id)
  if (!doc.metadata.jurisdiction || !doc.metadata.productLine)
    throw new ConflictError('Policy metadata is required for authority.')
  const others = await db.knowledgeDocument.findMany({
    where: {
      ...tenantWhere(scope),
      id: { not: id },
      status: 'PUBLISHED',
      ...(doc.effectiveTo ? { effectiveFrom: { lt: new Date(doc.effectiveTo) } } : {}),
      OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date(doc.effectiveFrom!) } }],
      AND: [
        { metadata: { path: ['jurisdiction'], equals: doc.metadata.jurisdiction } },
        { metadata: { path: ['productLine'], equals: doc.metadata.productLine } },
      ],
    },
    include: { constraints: true },
  })
  for (const other of others) {
    for (const rule of other.constraints) {
      const value = doc.constraints[rule.key as keyof v1.knowledge.PolicyConstraints]
      if (value !== undefined && value !== rule.value) {
        throw new ConflictError('Overlapping published policies contain conflicting constraints.', {
          rule: 'knowledge.constraint_conflict',
          key: rule.key,
          documentIds: [id, other.id],
        })
      }
    }
  }
}

/** Serialize lifecycle decisions per workspace so simultaneous publications cannot bypass conflict checks. */
export async function transitionKnowledge(
  context: ServiceContext,
  scope: TenantScope,
  id: string,
  input: v1.knowledge.TransitionDocument,
  actor: ActorRef,
) {
  const workspaceId = requireWorkspace(scope)
  const data = v1.knowledge.transitionDocument.parse(input)
  return context.atomic(async (db) => {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`knowledge-lifecycle:${workspaceId}`}, 0))`
    const before = await knowledgeDocument(db, scope, id)
    const target = data.action === 'publish' ? 'PUBLISHED' : 'ARCHIVED'
    if (before.status === target) return before
    if (data.action === 'publish') {
      if (
        before.status !== 'DRAFT' ||
        !before.effectiveFrom ||
        !before.metadata.jurisdiction ||
        !before.metadata.productLine
      )
        throw new ConflictError('Only effective-dated drafts can be published.')
      if (data.supersedesId) {
        const previous = await knowledgeDocument(db, scope, data.supersedesId)
        const date = new Date(before.effectiveFrom)
        if (
          previous.status !== 'PUBLISHED' ||
          !previous.effectiveFrom ||
          date <= new Date(previous.effectiveFrom) ||
          (previous.effectiveTo && date >= new Date(previous.effectiveTo)) ||
          previous.metadata.docType !== before.metadata.docType ||
          previous.metadata.jurisdiction !== before.metadata.jurisdiction ||
          previous.metadata.productLine !== before.metadata.productLine
        )
          throw new ConflictError(
            'Supersession requires a matching published predecessor active at the new start date.',
          )
        await db.knowledgeDocument.update({
          where: { id: previous.id, ...tenantWhere(scope) },
          data: { effectiveTo: date },
        })
        await appendAudit(db, {
          ...scope,
          workspaceId,
          actorType: actor.type,
          actorId: actor.id,
          action: 'knowledge.document_superseded',
          targetType: 'knowledge_document',
          targetId: previous.id,
          before: { effectiveTo: previous.effectiveTo },
          after: { effectiveTo: before.effectiveFrom, successorId: id },
        })
      }
      await assertCompatible(db, scope, id)
    }
    await db.knowledgeDocument.update({
      where: { id, ...tenantWhere(scope) },
      data: { status: target },
    })
    await appendAudit(db, {
      ...scope,
      workspaceId,
      actorType: actor.type,
      actorId: actor.id,
      action: `knowledge.document_${data.action === 'publish' ? 'published' : 'archived'}`,
      targetType: 'knowledge_document',
      targetId: id,
      before: { status: before.status },
      after: { status: target },
    })
    return knowledgeDocument(db, scope, id)
  })
}
