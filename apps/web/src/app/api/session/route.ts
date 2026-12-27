import { cookies } from 'next/headers'
import { type NextRequest, NextResponse } from 'next/server'

import { apiBase, forwardedClient, isPortalOrigin } from '@/lib/api-config'

/** Keep the bearer credential in an HttpOnly cookie, never browser storage. */
export async function POST(request: NextRequest) {
  if (!isPortalOrigin(request.headers.get('origin'), request.nextUrl.origin))
    return new NextResponse('Invalid origin', { status: 403 })
  const input: unknown = await request.json().catch(() => null)
  if (!isRecord(input))
    return NextResponse.json({ detail: 'Expected a JSON object.' }, { status: 400 })
  const signup = input.intent === 'signup'
  delete input.intent
  const response = await fetch(`${apiBase()}/v1/auth/${signup ? 'register' : 'login'}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...forwardedClient(request.headers) },
    body: JSON.stringify(input),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
    redirect: 'error',
  }).catch(() => null)
  if (!response)
    return NextResponse.json(
      { detail: 'The sign-in service is unavailable. Please try again shortly.' },
      { status: 503, headers: { 'retry-after': '5' } },
    )
  const data: unknown = await response.json().catch(() => null)
  if (!isRecord(data)) return invalidResponse()
  if (!response.ok) return NextResponse.json(data, { status: response.status })
  if (typeof data.token !== 'string' || !data.token || typeof data.status !== 'string')
    return invalidResponse()
  const result = NextResponse.json({ status: data.status })
  result.cookies.set('axon_session', data.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
  })
  return result
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function invalidResponse() {
  return NextResponse.json(
    { detail: 'The sign-in service returned an invalid response. Please try again shortly.' },
    { status: 502 },
  )
}

export async function DELETE(request: NextRequest) {
  if (!isPortalOrigin(request.headers.get('origin'), request.nextUrl.origin))
    return new NextResponse('Invalid origin', { status: 403 })
  const token = (await cookies()).get('axon_session')?.value
  if (token)
    await fetch(`${apiBase()}/v1/auth/logout`, {
      method: 'POST',
      signal: AbortSignal.timeout(5_000),
      redirect: 'error',
      headers: { authorization: `Bearer ${token}`, ...forwardedClient(request.headers) },
    }).catch(() => undefined)
  const response = new NextResponse(null, { status: 204 })
  response.cookies.delete('axon_session')
  return response
}
