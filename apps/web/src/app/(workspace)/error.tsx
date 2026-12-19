'use client'

import { DataError } from '@/components/portal/states'
export default function WorkspaceError({
  reset,
}: {
  error: Error & { digest?: string }
  reset(): void
}) {
  return (
    <main className="p-6">
      <DataError
        message="This workspace view could not render. Your saved data is unchanged."
        retry={reset}
      />
    </main>
  )
}
