import { z } from 'zod'

/** Author-supplied policy values are parsed once at ingestion, never inferred from a search result. */
export const policyConstraints = z
  .object({
    max_auto_refund_inr: z.number().int().min(0).max(10_000_000).optional(),
    refund_window_days: z.number().int().min(0).max(3650).optional(),
  })
  .strict()

const metadata = z
  .object({
    docType: z.enum(['policy', 'procedure', 'article']).default('article'),
    jurisdiction: z.string().trim().min(1).max(64),
    productLine: z.string().trim().min(1).max(128),
  })
  .strict()

export const ingestDocument = z
  .object({
    title: z.string().trim().min(1).max(300),
    sourceRef: z.string().trim().min(1).max(500),
    content: z.string().trim().min(1).max(200_000),
    effectiveFrom: z.string().datetime(),
    effectiveTo: z.string().datetime().nullable().default(null),
    metadata,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.effectiveTo && Date.parse(value.effectiveTo) <= Date.parse(value.effectiveFrom)) {
      ctx.addIssue({ code: 'custom', path: ['effectiveTo'], message: 'Must follow effectiveFrom.' })
    }
  })

export const searchKnowledge = z
  .object({
    query: z.string().trim().min(1).max(1000),
    asOf: z.string().datetime(),
    jurisdiction: z.string().trim().min(1).max(64),
    productLine: z.string().trim().min(1).max(128),
    limit: z.number().int().min(1).max(10).default(5),
  })
  .strict()

export const knowledgeDocument = z.object({
  id: z.string(),
  title: z.string(),
  sourceRef: z.string().nullable(),
  effectiveFrom: z.string().datetime().nullable(),
  effectiveTo: z.string().datetime().nullable(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']),
  chunkCount: z.number().int(),
  constraints: policyConstraints,
  metadata: metadata.partial(),
})

/** Publishing is an explicit review action; supersession closes only the named predecessor. */
export const transitionDocument = z.discriminatedUnion('action', [
  z.object({ action: z.literal('publish'), supersedesId: z.string().min(1).optional() }).strict(),
  z.object({ action: z.literal('archive') }).strict(),
])

export const knowledgeHit = z.object({
  id: z.string(),
  documentId: z.string(),
  title: z.string(),
  sourceRef: z.string().nullable(),
  heading: z.string(),
  content: z.string(),
  score: z.number().min(0).max(1),
  constraints: policyConstraints,
})

export const knowledgeSearchResult = z.object({
  grounded: z.boolean(),
  reason: z.enum(['retrieved', 'insufficient_evidence']),
  hits: z.array(knowledgeHit),
})

export type IngestDocument = z.infer<typeof ingestDocument>
export type SearchKnowledge = z.infer<typeof searchKnowledge>
export type KnowledgeHit = z.infer<typeof knowledgeHit>
export type PolicyConstraints = z.infer<typeof policyConstraints>
export type KnowledgeDocument = z.infer<typeof knowledgeDocument>
export type KnowledgeSearchResult = z.infer<typeof knowledgeSearchResult>
export type TransitionDocument = z.infer<typeof transitionDocument>
