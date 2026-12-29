'use client'

import { startTransition } from 'react'
import { useRouter } from 'next/navigation'

/** `reset` alone replays the failed server output, so ask the server again as well. */
export function useRetry(reset: () => void) {
  const router = useRouter()
  return () =>
    startTransition(() => {
      router.refresh()
      reset()
    })
}
