/** Keep the private service address server-side. The browser uses the authenticated Next proxy. */
export function apiBase() {
  return (
    process.env.AXON_API_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    'http://localhost:4000'
  ).replace(/\/+$/, '')
}

/** A pinned external origin also works when Next runs behind a TLS-terminating proxy. */
export function isPortalOrigin(
  origin: string | null,
  inferred: string,
  configured = process.env.AXON_WEB_ORIGIN,
) {
  if (!origin) return false
  if (!configured) return origin === inferred
  try {
    const expected = new URL(configured)
    return ['http:', 'https:'].includes(expected.protocol) && origin === expected.origin
  } catch {
    return false
  }
}

export function publicChatEndpoint(configured = process.env.AXON_PUBLIC_API_URL) {
  if (!configured) return 'http://127.0.0.1:4000/v1/chat'
  const url = new URL(configured)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname.replace(/\/+$/, '') !== ''
  ) {
    throw new Error('AXON_PUBLIC_API_URL must be an HTTPS origin.')
  }
  return new URL('/v1/chat', url).href
}
