import { cookies } from 'next/headers'
import { type NextRequest, NextResponse } from 'next/server'

import { apiBase, forwardedClient, isPortalOrigin } from '@/lib/api-config'
type Context = { params: Promise<{ path: string[] }> }

/** Same-origin transport for the public API, including authenticated SSE. Authorization remains in Fastify. */
async function proxy(request: NextRequest, context: Context) {
  if (
    request.method !== 'GET' &&
    !isPortalOrigin(request.headers.get('origin'), request.nextUrl.origin)
  )
    return new NextResponse('Invalid origin', { status: 403 })
  const path = (await context.params).path.map(encodeURIComponent).join('/')
  const allowed =
    /^(auth\/(me|mfa|profile)|workspaces|dashboard|agent-capabilities|tickets|bots\/(?:usage|overview|activity)|bots(?:\/[a-f0-9-]{36}(?:\/(?:key|report|test|analytics))?)?|knowledge(?:\/search|\/[a-z]+_[A-Z0-9]{26}(?:\/transitions)?)?|runs(?:\/run_[0-9A-HJKMNP-TV-Z]{26}(?:\/events)?)?|conversations\/cnv_[0-9A-HJKMNP-TV-Z]{26}(?:\/unmask)?)$/
  if (!allowed.test(path)) return new NextResponse(null, { status: 404 })
  const token = (await cookies()).get('axon_session')?.value
  if (!token) return NextResponse.json({ detail: 'Sign in to your workspace.' }, { status: 401 })
  const headers = new Headers({
    authorization: `Bearer ${token}`,
    accept: request.headers.get('accept') ?? 'application/json',
    ...forwardedClient(request.headers),
  })
  for (const name of ['x-axon-workspace', 'last-event-id', 'content-type', 'idempotency-key']) {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  }
  const search = new URLSearchParams(request.nextUrl.search)
  const workspace = search.get('workspace')
  if (workspace) headers.set('x-axon-workspace', workspace)
  search.delete('workspace')
  const stream = path.endsWith('/events')
  const response = await fetch(`${apiBase()}/v1/${path}?${search}`, {
    method: request.method,
    headers,
    cache: 'no-store',
    signal: stream
      ? request.signal
      : AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
    redirect: 'error',
    ...(request.method === 'POST' ? { body: await request.text() } : {}),
  }).catch(() => null)
  if (!response)
    return NextResponse.json(
      { detail: 'The workspace service is temporarily unavailable. Please try again.' },
      {
        status: 503,
        headers: { 'cache-control': 'no-store', 'retry-after': '5' },
      },
    )
  return new NextResponse(response.body, {
    status: response.status,
    headers: {
      'content-type': response.headers.get('content-type') ?? 'application/json',
      'cache-control': 'no-store',
      'x-accel-buffering': 'no',
    },
  })
}
export const GET = proxy
export const POST = proxy
