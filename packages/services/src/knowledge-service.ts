import { createHash } from 'node:crypto'
import { v1 } from '@axon/contracts'
import {
  ConfigurationError,
  ConflictError,
  NotFoundError,
  ValidationError,
  newId,
  redact,
} from '@axon/core'
import { Prisma, appendAudit, tenantWhere, type TenantScope } from '@axon/db'
import {
  LocalKnowledgeModels,
  chunkMarkdown,
  extractConstraints,
  reciprocalRankFusion,
  validateVectors,
  type KnowledgeModels,
} from '@axon/knowledge'
import {
  assertCompatible,
  knowledgeDocument,
  serializeKnowledgeDocument,
  transitionKnowledge,
} from './knowledge-lifecycle.js'
import { requireWorkspace, type ActorRef, type ServiceContext } from './context.js'

type Candidate = {
  id: string
  documentId: string
  heading: string
  content: string
  title: string
  sourceRef: string | null
}
// Provisional cross-encoder threshold. Live corpus reports are required before production calibration.
export const KNOWLEDGE_MIN_RELEVANCE = 0.02

/** Knowledge authority comes from published, effective-dated documents, never from a generated answer (§6). */
export class KnowledgeService {
  constructor(
    private readonly context: ServiceContext,
    private readonly models: KnowledgeModels = new LocalKnowledgeModels(),
  ) {}

  /** Run model work before opening a database transaction so cold inference never holds a pooled connection. */
  async prepare(input: v1.knowledge.IngestDocument) {
    const data = v1.knowledge.ingestDocument.parse(input)
    const extracted = extractConstraints(data.content)
    const chunks = chunkMarkdown(extracted.content)
    const embeddings: number[][] = []
    for (let offset = 0; offset < chunks.length; offset += 16) {
      const batch = chunks.slice(offset, offset + 16)
      embeddings.push(
        ...validateVectors(await this.models.embed(batch.map((c) => c.content)), batch.length),
      )
    }
    const safeData = { ...data, title: redact(data.title), content: redact(data.content) }
    const checksum = createHash('sha256')
      .update(JSON.stringify({ ...safeData, embeddingModel: this.models.embeddingModel }))
      .digest('hex')
    return { data: safeData, chunks, embeddings, checksum, constraints: extracted.constraints }
  }

  async publish(
    scope: TenantScope,
    prepared: Awaited<ReturnType<KnowledgeService['prepare']>>,
    actor: ActorRef,
  ) {
    const workspaceId = requireWorkspace(scope)
    const { data, checksum, chunks, embeddings, constraints } = prepared
    return this.context.atomic(async (db) => {
      const workspace = await db.workspace.findFirst({
        where: { id: workspaceId, organizationId: scope.organizationId },
      })
      if (!workspace) throw new NotFoundError('Workspace', workspaceId)
      await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`knowledge:${workspaceId}:${data.sourceRef}`}, 0))`
      const existing = await db.knowledgeDocument.findFirst({
        where: { ...tenantWhere(scope), sourceType: 'markdown', sourceRef: data.sourceRef },
      })
      if (existing) {
        if (existing.checksum !== checksum)
          throw new ConflictError(
            'Published source versions are immutable. Use a new versioned sourceRef.',
          )
        return this.document(scope, existing.id)
      }
      await db.$executeRaw`SELECT axon_ensure_knowledge_namespace(${scope.organizationId}, ${workspaceId})`
      const id = newId('req')
      await db.knowledgeDocument.create({
        data: {
          id,
          ...tenantWhere(scope),
          workspaceId,
          title: data.title,
          sourceType: 'markdown',
          sourceRef: data.sourceRef,
          content: data.content,
          checksum,
          status: 'DRAFT',
          metadata: data.metadata,
          effectiveFrom: new Date(data.effectiveFrom),
          effectiveTo: data.effectiveTo ? new Date(data.effectiveTo) : null,
        },
      })
      for (const [index, chunk] of chunks.entries()) {
        const embedding = JSON.stringify(embeddings[index])
        await db.$executeRaw`INSERT INTO kb_chunks
          (id, "organizationId", "workspaceId", "documentId", ordinal, heading, content, tokens,
           jurisdiction, "productLine", "embeddingModel", embedding, "updatedAt")
          VALUES (${newId('req')}, ${scope.organizationId}, ${workspaceId}, ${id}, ${chunk.ordinal},
            ${chunk.heading}, ${chunk.content}, ${chunk.tokens}, ${data.metadata.jurisdiction},
            ${data.metadata.productLine}, ${this.models.embeddingModel}, ${embedding}::vector, ${this.context.clock.now()})`
      }
      for (const [key, value] of Object.entries(constraints)) {
        await db.knowledgeConstraint.create({
          data: {
            id: newId('req'),
            organizationId: scope.organizationId,
            workspaceId,
            documentId: id,
            key,
            value,
          },
        })
      }
      await appendAudit(db, {
        organizationId: scope.organizationId,
        workspaceId,
        actorType: actor.type,
        actorId: actor.id,
        action: 'knowledge.document_indexed',
        targetType: 'knowledge_document',
        targetId: id,
        after: { checksum, chunkCount: chunks.length, constraints },
      })
      return this.document(scope, id)
    })
  }

  async list(scope: TenantScope) {
    requireWorkspace(scope)
    const rows = await this.context.prisma.knowledgeDocument.findMany({
      where: tenantWhere(scope),
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { _count: { select: { chunks: true } }, constraints: true },
    })
    return { data: rows.map(serializeKnowledgeDocument) }
  }

  private document(scope: TenantScope, id: string) {
    return knowledgeDocument(this.context.prisma, scope, id)
  }

  /** Review exposes the immutable redacted source alongside its extracted rules. */
  async review(scope: TenantScope, id: string) {
    requireWorkspace(scope)
    const document = await this.document(scope, id)
    const source = await this.context.prisma.knowledgeDocument.findFirst({
      where: { ...tenantWhere(scope), id },
    })
    if (!source) throw new NotFoundError('KnowledgeDocument', id)
    return { ...document, content: source.content }
  }

  /** Status changes are reviewed, tenant-scoped, and audited separately from ingestion. */
  transition(
    scope: TenantScope,
    id: string,
    input: v1.knowledge.TransitionDocument,
    actor: ActorRef,
  ) {
    return transitionKnowledge(this.context, scope, id, input, actor)
  }

  async embedQuery(input: v1.knowledge.SearchKnowledge) {
    const query = redact(v1.knowledge.searchKnowledge.parse(input).query)
    return {
      query,
      embedding: JSON.stringify(validateVectors(await this.models.embed([query]), 1)[0]),
    }
  }

  /** Both retrieval branches share every scope, date, status, and metadata predicate. */
  async candidates(
    scope: TenantScope,
    input: v1.knowledge.SearchKnowledge,
    embedded: { query: string; embedding: string },
    documentId?: string,
  ) {
    const workspaceId = requireWorkspace(scope)
    tenantWhere(scope)
    const date = new Date(input.asOf)
    if (!Number.isFinite(date.valueOf())) throw new ValidationError('asOf must be a valid date.')
    const from = Prisma.sql`FROM kb_chunks c JOIN knowledge_documents d
      ON d.id = c."documentId" AND d."organizationId" = c."organizationId" AND d."workspaceId" = c."workspaceId"
      WHERE c."organizationId" = ${scope.organizationId} AND c."workspaceId" = ${workspaceId}
      ${documentId ? Prisma.sql`AND d.id = ${documentId}` : Prisma.empty}
      AND c."embeddingModel" = ${this.models.embeddingModel}
      AND c.jurisdiction = ${input.jurisdiction} AND c."productLine" = ${input.productLine}
      AND d.status = 'PUBLISHED' AND d."effectiveFrom" <= ${date}
      AND (d."effectiveTo" IS NULL OR d."effectiveTo" > ${date})`
    const select = Prisma.sql`SELECT c.id, c."documentId", c.heading, c.content, d.title, d."sourceRef"`
    const vector = await this.context.prisma.$queryRaw<Candidate[]>(Prisma.sql`${select} ${from}
      ORDER BY c.embedding <=> ${embedded.embedding}::vector LIMIT 20`)
    // OR preserves exact SKU matches even when the natural-language question contains absent words.
    const terms = embedded.query.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? []
    const tsquery = [...new Set(terms)].map((term) => `'${term}'`).join(' | ')
    const lexical = tsquery
      ? await this.context.prisma.$queryRaw<Candidate[]>(Prisma.sql`${select} ${from}
      AND c.search @@ to_tsquery('simple', ${tsquery})
      ORDER BY ts_rank_cd(c.search, to_tsquery('simple', ${tsquery})) DESC, c.id LIMIT 20`)
      : []
    const ids = reciprocalRankFusion([vector.map((row) => row.id), lexical.map((row) => row.id)])
    const rows = new Map([...vector, ...lexical].map((row) => [row.id, row]))
    return ids.map((id) => rows.get(id)!)
  }

  async rank(query: string, candidates: Candidate[]) {
    if (!candidates.length) return []
    const scores = await this.models.rerank(
      query,
      candidates.map((row) => row.content),
    )
    if (
      scores.length !== candidates.length ||
      scores.some((score) => !Number.isFinite(score) || score < 0 || score > 1)
    ) {
      throw new ConfigurationError('Reranker returned invalid relevance scores.')
    }
    return candidates
      .map((row, index) => ({ ...row, score: scores[index]! }))
      .filter((row) => row.score >= KNOWLEDGE_MIN_RELEVANCE)
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
  }

  /** Recheck publication and validity after inference; a concurrent archive cannot leak stale authority. */
  async result(
    scope: TenantScope,
    input: v1.knowledge.SearchKnowledge,
    ranked: Array<Candidate & { score: number }>,
  ) {
    requireWorkspace(scope)
    const date = new Date(input.asOf)
    const docs = await this.context.prisma.knowledgeDocument.findMany({
      where: {
        ...tenantWhere(scope),
        id: { in: ranked.map((row) => row.documentId) },
        status: 'PUBLISHED',
        effectiveFrom: { lte: date },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: date } }],
      },
    })
    const allowed = new Set(docs.map((row) => row.id))
    const hits = await Promise.all(
      ranked
        .filter((row) => allowed.has(row.documentId))
        .slice(0, input.limit)
        .map(async (row) => ({
          ...row,
          constraints: await this.constraints(scope, row.documentId, input.asOf),
        })),
    )
    return v1.knowledge.knowledgeSearchResult.parse({
      grounded: hits.length > 0,
      reason: hits.length ? 'retrieved' : 'insufficient_evidence',
      hits,
    })
  }

  /** Phase 8 reads persisted values directly. An expired, draft, or foreign document never supplies authority. */
  async constraints(
    scope: TenantScope,
    documentId: string,
    asOf: string,
  ): Promise<v1.knowledge.PolicyConstraints> {
    requireWorkspace(scope)
    const date = new Date(asOf)
    if (!Number.isFinite(date.valueOf())) throw new ValidationError('asOf must be a valid date.')
    const doc = await this.context.prisma.knowledgeDocument.findFirst({
      where: {
        ...tenantWhere(scope),
        id: documentId,
        status: 'PUBLISHED',
        effectiveFrom: { lte: date },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: date } }],
      },
    })
    if (!doc) throw new NotFoundError('Effective knowledge document', documentId)
    await assertCompatible(this.context.prisma, scope, documentId)
    const values = await this.context.prisma.knowledgeConstraint.findMany({
      where: { ...tenantWhere(scope), documentId },
    })
    return v1.knowledge.policyConstraints.parse(
      Object.fromEntries(values.map((row) => [row.key, row.value])),
    )
  }
}
