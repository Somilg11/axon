'use client'

import { useEffect } from 'react'
import { AlertTriangle, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * Route-level error boundary.
 *
 * Shows the DIGEST, not the stack. In production Next.js replaces the message
 * with an opaque digest that correlates to the server log — which is exactly
 * the contract the API uses with `requestId`: the user gets an identifier they
 * can quote, and the internals stay on our side of the boundary.
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('Route error:', error)
  }, [error])

  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <div className="surface w-full max-w-md p-6">
        <div className="text-destructive mb-3 flex items-center gap-2">
          <AlertTriangle className="size-4" />
          <h1 className="text-[13px] font-medium">Something went wrong</h1>
        </div>
        <p className="text-muted-foreground mb-4 text-[13px]">
          This view failed to render. The error has been logged.
        </p>
        {error.digest && (
          <p className="text-muted-foreground tabular mb-4 font-mono text-[11px]">
            Reference: {error.digest}
          </p>
        )}
        <Button size="sm" onClick={reset}>
          <RotateCw />
          Try again
        </Button>
      </div>
    </div>
  )
}
