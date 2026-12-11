import { cookies } from 'next/headers'
import { type NextRequest, NextResponse } from 'next/server'

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'

/** Keep the bearer credential in an HttpOnly cookie, never browser storage. */
export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin)
    return new NextResponse('Invalid origin', { status: 403 })
  const input = await request.json()
  const signup = input.intent === 'signup'
  delete input.intent
  const response = await fetch(`${API}/v1/auth/${signup ? 'register' : 'login'}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
    cache: 'no-store',
  })
  const data = await response.json()
  if (!response.ok || !data.token) return NextResponse.json(data, { status: response.status })
  const result = NextResponse.json({ status: data.status })
  result.cookies.set('axon_session', data.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
  })
  return result
}

export async function DELETE(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin)
    return new NextResponse('Invalid origin', { status: 403 })
  const token = (await cookies()).get('axon_session')?.value
  if (token)
    await fetch(`${API}/v1/auth/logout`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
    }).catch(() => undefined)
  const response = new NextResponse(null, { status: 204 })
  response.cookies.delete('axon_session')
  return response
}
