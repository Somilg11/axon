'use client'

import { useEffect } from 'react'
import { useRetry } from '@/lib/use-retry'
import { DataError } from './states'

/** One broken section never takes the sidebar and header down with it. */
export function SectionError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const retry = useRetry(reset)
  useEffect(() => {
    console.error('Section error:', error)
  }, [error])
  const reference = error.digest ? ` Reference: ${error.digest}` : ''
  return (
    <div className="workspace-page">
      <DataError
        message={`This view could not be shown. Your saved data is unchanged.${reference}`}
        retry={retry}
      />
    </div>
  )
}
