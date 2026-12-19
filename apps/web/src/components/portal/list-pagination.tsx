'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSession } from './session'
import { useData, type Page } from './data'

export const LIST_PAGE_SIZE = 15

export function useListPage<T>(endpoint: '/tickets' | '/runs', filters: string, ready: boolean) {
  const { workspaceId } = useSession()
  const scope = JSON.stringify([workspaceId, endpoint, filters])
  const [position, setPosition] = useState<{ scope: string; previous: string[] }>({
    scope,
    previous: [],
  })
  if (position.scope !== scope) setPosition({ scope, previous: [] })
  const previous = position.scope === scope ? position.previous : []
  const cursor = previous.at(-1)
  const query = new URLSearchParams(filters)
  query.set('limit', String(LIST_PAGE_SIZE))
  query.delete('cursor')
  if (cursor) query.set('cursor', cursor)
  const result = useData<Page<T>>(ready ? `${endpoint}?${query}` : null)
  const nextCursor = result.data?.pageInfo.hasMore ? result.data.pageInfo.nextCursor : null
  return {
    ...result,
    page: previous.length + 1,
    scope,
    reset: () => setPosition({ scope, previous: [] }),
    previous: previous.length
      ? () => setPosition({ scope, previous: previous.slice(0, -1) })
      : undefined,
    next:
      !result.pending && nextCursor && nextCursor !== cursor
        ? () => setPosition({ scope, previous: [...previous, nextCursor] })
        : undefined,
  }
}

export function ListPagination({
  page,
  previous,
  next,
}: {
  page: number
  previous?: () => void
  next?: () => void
}) {
  return (
    <nav
      aria-label="Pagination"
      className="border-border flex min-h-12 items-center justify-between gap-2 border-t px-3"
    >
      <Button type="button" variant="outline" size="sm" disabled={!previous} onClick={previous}>
        <ChevronLeft /> Previous
      </Button>
      <span className="text-muted-foreground text-xs tabular-nums" aria-live="polite">
        Page {page}
      </span>
      <Button type="button" variant="outline" size="sm" disabled={!next} onClick={next}>
        Next <ChevronRight />
      </Button>
    </nav>
  )
}
