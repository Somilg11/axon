import type { v1 } from '@axon/contracts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'

export function KnowledgeSources({
  documents,
  loading,
}: {
  documents?: v1.knowledge.KnowledgeDocument[]
  loading: boolean
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Source versions</CardTitle>
      </CardHeader>
      <CardContent>
        {loading && (
          <p role="status" className="text-muted-foreground text-sm">
            Loading sources…
          </p>
        )}
        {documents?.length === 0 && (
          <p className="text-muted-foreground text-sm">No sources published in this workspace.</p>
        )}
        <ul className="space-y-3">
          {documents?.map((doc) => (
            <li key={doc.id} className="rounded-lg border p-3 text-sm">
              <p className="font-medium">
                {doc.title} <Badge variant="outline">{doc.status}</Badge>
              </p>
              <p className="text-muted-foreground mt-1 break-all text-xs">
                {doc.sourceRef} · {doc.chunkCount} passages
              </p>
              <p className="text-muted-foreground mt-1 text-xs">
                {doc.effectiveFrom?.slice(0, 10) ?? 'No start date'} until{' '}
                {doc.effectiveTo?.slice(0, 10) ?? 'further notice'}
              </p>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
