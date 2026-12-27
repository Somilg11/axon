'use client'

import { useCallback, useEffect, useState } from 'react'
import { beginLoad, visibleState, type DataState } from '@/lib/data-state'
import { useSession } from './session'

/** Workspace changes discard stale responses so one workspace never flashes another's data. */
export function useData<T>(path: string | null) {
  const { request, workspaceId, responses } = useSession()
  const key = `${workspaceId}:${path}`
  const [result, setResult] = useState<DataState<T>>({})
  // Both keep the exact workspace and path, so a cached answer can only be for this request.
  const cached = path === null ? undefined : (responses.get(key) as T | undefined)
  const [revision, setRevision] = useState(0)
  const reload = useCallback(() => setRevision((n) => n + 1), [])
  useEffect(() => {
    if (path === null) return
    let active = true
    setResult((previous) => beginLoad(previous, key, responses.get(key) as T | undefined))
    request<T>(path)
      .then((data) => {
        if (!active) return
        responses.set(key, data)
        setResult({ key, data, pending: false })
      })
      .catch((error: unknown) => {
        if (active)
          setResult((previous) => ({
            ...previous,
            key,
            pending: false,
            error: error instanceof Error ? error.message : 'Request failed.',
          }))
      })
    return () => {
      active = false
    }
  }, [path, request, responses, revision, key])
  return {
    ...(result.key === key ? visibleState(result, key) : { data: cached }),
    pending: result.key !== key || result.pending === true,
    reload,
  }
}

export interface Page<T> {
  data: T[]
  pageInfo: { hasMore: boolean; nextCursor: string | null }
}
