/** Keep the private service address server-side. The browser uses the authenticated Next proxy. */
export function apiBase() {
  return (
    process.env.AXON_API_URL ??
    process.env.NEXT_PUBLIC_API_URL ??
    'http://localhost:4000'
  ).replace(/\/+$/, '')
}

/** Mirrors the API's rule so the UI never offers a form the API will reject. Set both services alike. */
export function signupOpen(
  value = process.env.AXON_SIGNUP_ENABLED,
  production = process.env.NODE_ENV === 'production',
) {
  return value ? ['true', '1', 'yes'].includes(value) : !production
}

/**
 * The customer's address, for the API's per-client throttling. Without it every
 * portal user shares this server's address and one login quota. The rightmost
 * entry is the one our own edge proxy wrote; anything left of it is caller-supplied.
 */
export function forwardedClient(headers: Headers): Record<string, string> {
  const address = headers.get('x-forwarded-for')?.split(',').at(-1)?.trim()
  return address && /^[0-9a-f.:]{2,45}$/i.test(address) ? { 'x-forwarded-for': address } : {}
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
