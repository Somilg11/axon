import { cookies } from 'next/headers'
import { type NextRequest, NextResponse } from 'next/server'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'
type Context = { params: Promise<{ path: string[] }> }

/** Same-origin transport for the public API, including authenticated SSE. Authorization remains in Fastify. */
async function proxy(request: NextRequest, context: Context) {
  if (request.method !== 'GET' && request.headers.get('origin') !== request.nextUrl.origin)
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
  })
  for (const name of ['x-axon-workspace', 'last-event-id', 'content-type', 'idempotency-key']) {
    const value = request.headers.get(name)
    if (value) headers.set(name, value)
  }
  const search = new URLSearchParams(request.nextUrl.search)
  const workspace = search.get('workspace')
  if (workspace) headers.set('x-axon-workspace', workspace)
  search.delete('workspace')
  const response = await fetch(`${API}/v1/${path}?${search}`, {
    method: request.method,
    headers,
    cache: 'no-store',
    signal: request.signal,
    ...(request.method === 'POST' ? { body: await request.text() } : {}),
  })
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
