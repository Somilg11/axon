'use client'

/**
 * Last-resort boundary — catches failures in the root layout itself, where no
 * app styling or provider is available. Deliberately inline-styled and
 * dependency-free: if the root layout is broken, importing from it is not safe.
 */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#21153d',
          color: '#f7f1ff',
          fontFamily: 'system-ui, sans-serif',
          fontSize: 14,
        }}
      >
        <div style={{ maxWidth: 420, padding: 24, textAlign: 'center' }}>
          <h1 style={{ font: '400 44px/1 "Instrument Serif", Georgia, serif', margin: '0 0 14px' }}>
            Axon could not start
          </h1>
          <p style={{ color: '#c9bbe4', margin: '0 0 16px' }}>
            The page failed before it could load. Your saved data is unchanged.
          </p>
          {error.digest && (
            <p style={{ color: '#c9bbe4', fontFamily: 'monospace', fontSize: 12 }}>
              Reference: {error.digest}
            </p>
          )}
          <button
            onClick={() => window.location.reload()}
            style={{
              marginTop: 8,
              background: '#d3b5fc',
              color: '#20123f',
              border: 0,
              borderRadius: 6,
              padding: '12px 22px',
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
