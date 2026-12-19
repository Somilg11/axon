'use client'

/**
 * Last-resort boundary — catches failures in the root layout itself, where no
 * app styling or provider is available. Deliberately inline-styled and
 * dependency-free: if the root layout is broken, importing from it is not safe.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#08090a',
          color: '#f7f8f8',
          fontFamily: 'system-ui, sans-serif',
          fontSize: 14,
        }}
      >
        <div style={{ maxWidth: 420, padding: 24 }}>
          <h1 style={{ fontSize: 15, fontWeight: 500, margin: '0 0 8px' }}>Application error</h1>
          <p style={{ color: '#8a8f98', margin: '0 0 16px' }}>
            axon failed to start rendering. The error has been logged.
          </p>
          {error.digest && (
            <p style={{ color: '#8a8f98', fontFamily: 'monospace', fontSize: 12 }}>
              Reference: {error.digest}
            </p>
          )}
          <button
            onClick={reset}
            style={{
              marginTop: 8,
              background: '#5e6ad2',
              color: '#fff',
              border: 0,
              borderRadius: 6,
              padding: '6px 12px',
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  )
}
