import { createPrismaClient, withTenant, currentClient, tenantWhere } from '@axon/db'
import { newId } from '@axon/core'
import { chunkMarkdown, LocalKnowledgeModels, validateVectors } from '@axon/knowledge'
import { demoScope, policyId, localDemo } from '../src/services/demo.js'

if (!localDemo()) throw new Error('Requires explicit loopback demo configuration.')
const prisma = createPrismaClient({ databaseUrl: process.env.DATABASE_URL! })
try {
  const scoped = <T>(fn: () => Promise<T>) => withTenant(prisma, demoScope, fn)
  const doc = await scoped(() =>
    currentClient(prisma).knowledgeDocument.findFirstOrThrow({
      where: {
        ...tenantWhere(demoScope),
        id: policyId,
        status: 'PUBLISHED',
        sourceRef: 'payment-webhook-recovery.md',
      },
      include: { chunks: { select: { embeddingModel: true } } },
    }),
  )
  const metadata = { docType: 'policy', jurisdiction: 'IN', productLine: 'store' }
  if (JSON.stringify(doc.metadata) === '{}') {
    await scoped(() =>
      currentClient(prisma).knowledgeDocument.updateMany({
        where: {
          ...tenantWhere(demoScope),
          id: doc.id,
          metadata: { equals: {} },
          status: 'PUBLISHED',
        },
        data: { metadata },
      }),
    )
  } else if (
    !Object.entries(metadata).every(
      ([key, value]) => Reflect.get(Object(doc.metadata), key) === value,
    )
  )
    throw new Error('Unexpected seed metadata.')
  const models = new LocalKnowledgeModels()
  if (doc.chunks.length) {
    if (doc.chunks.some((c) => c.embeddingModel !== models.embeddingModel))
      throw new Error('Different model index already exists.')
  } else {
    const chunks = chunkMarkdown(doc.content)
    const vectors = validateVectors(await models.embed(chunks.map((c) => c.content)), chunks.length)
    await scoped(async () => {
      const db = currentClient(prisma)
      await db.$executeRaw`SELECT axon_ensure_knowledge_namespace(${demoScope.organizationId}, ${demoScope.workspaceId})`
      for (const [i, c] of chunks.entries()) {
        const vector = JSON.stringify(vectors[i])
        await db.$executeRaw`INSERT INTO kb_chunks
 (id,"organizationId","workspaceId","documentId",ordinal,heading,content,tokens,jurisdiction,"productLine","embeddingModel",embedding,"updatedAt")
 VALUES (${newId('req')},${demoScope.organizationId},${demoScope.workspaceId},${doc.id},${c.ordinal},${c.heading},${c.content},${c.tokens},'IN','store',${models.embeddingModel},${vector}::vector,NOW())`
      }
    })
  }
  console.log('Published Acme recovery index ready.')
} finally {
  await prisma.$disconnect()
}
