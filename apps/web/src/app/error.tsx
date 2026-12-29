'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PublicMessage } from '@/components/marketing/auth-shell'
import styles from '@/components/marketing/auth.module.css'
import { useRetry } from '@/lib/use-retry'

/**
 * Route-level error boundary.
 *
 * Shows the digest, not the stack. In production Next.js replaces the message with an
 * opaque digest that matches the server log, so people get a reference they can quote
 * and the internals stay on our side.
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const retry = useRetry(reset)
  useEffect(() => {
    console.error('Route error:', error)
  }, [error])

  return (
    <PublicMessage title="Something went wrong">
      <p>This page could not load. Your saved data is unchanged.</p>
      {error.digest && <p>Reference: {error.digest}</p>}
      <div className={styles.actions}>
        <Button className="h-11 px-6" onClick={retry}>
          <RotateCw />
          Try again
        </Button>
        <Button asChild variant="outline" className="h-11 px-6">
          <Link href="/">Back to Axon</Link>
        </Button>
      </div>
    </PublicMessage>
  )
}
