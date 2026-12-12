import { afterEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '../src/app/api/session/route'

function request(
  body: string = JSON.stringify({ email: 'test@example.com', password: 'test-password' }),
) {
  return new NextRequest('http://localhost:3000/api/session', {
    method: 'POST',
    headers: { origin: 'http://localhost:3000', 'content-type': 'application/json' },
    body,
  })
}

afterEach(() => vi.unstubAllGlobals())

describe('session proxy', () => {
  it.each(['null', '[]', '{invalid'])('rejects malformed login input: %s', async (body) => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect((await POST(request(body))).status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
  })
  it('returns a readable 502 when the API sends an invalid response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Bad gateway', { status: 502 })))
    const response = await POST(request())
    expect(response.status).toBe(502)
    expect((await response.json()).detail).toMatch(/invalid response/i)
  })
  it('rejects successful responses that do not establish a session', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ status: 'authenticated' })))
    expect((await POST(request())).status).toBe(502)
  })
  it('preserves organization selection without requiring a session token', async () => {
    const data = {
      status: 'select_organization',
      organizations: [{ id: 'org_test', name: 'Test' }],
    }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(data, { status: 300 })))
    const response = await POST(request())
    expect(response.status).toBe(300)
    expect(await response.json()).toEqual(data)
  })
  it('returns a readable 503 when the API refuses the connection', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    const response = await POST(request())
    expect(response.status).toBe(503)
    expect((await response.json()).detail).toMatch(/sign-in service is unavailable/i)
    expect(response.headers.get('set-cookie')).toBeNull()
  })
  it('preserves invalid-credential responses from the API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(Response.json({ detail: 'Invalid credentials.' }, { status: 401 })),
    )
    const response = await POST(request())
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({ detail: 'Invalid credentials.' })
  })
  it('sets the HttpOnly session cookie without returning the bearer token', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(Response.json({ status: 'authenticated', token: 'test-bearer-token' })),
    )
    const response = await POST(request())
    expect(await response.json()).toEqual({ status: 'authenticated' })
    expect(response.headers.get('set-cookie')).toContain('HttpOnly')
    expect(response.headers.get('set-cookie')).toContain('SameSite=strict')
  })
})
