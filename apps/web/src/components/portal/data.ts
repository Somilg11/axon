'use client'

import { useEffect, useState } from 'react'
import { useSession } from './session'

/** Workspace changes discard stale responses so one workspace never flashes another's data. */
export function useData<T>(path: string) {
  const { request, workspaceId } = useSession()
  const key = `${workspaceId}:${path}`
  const [result, setResult] = useState<{ key?: string; data?: T; error?: string }>({})
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    let active = true
    setResult({ key })
    request<T>(path)
      .then((data) => {
        if (active) setResult({ key, data })
      })
      .catch((error: unknown) => {
        if (active)
          setResult({ key, error: error instanceof Error ? error.message : 'Request failed.' })
      })
    return () => {
      active = false
    }
  }, [path, request, revision, key])
  return { ...(result.key === key ? result : {}), reload: () => setRevision((n) => n + 1) }
}

export interface Page<T> {
  data: T[]
  pageInfo: { hasMore: boolean; nextCursor: string | null }
}
