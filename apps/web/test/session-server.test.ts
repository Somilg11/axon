import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const jar = vi.hoisted(() => ({ token: undefined as string | undefined }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => (jar.token ? { value: jar.token } : undefined) }),
}))
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`)
  },
}))

import { requireSession } from '../src/lib/session-server'

const me = {
  userId: 'usr_1',
  mfaVerified: true,
  memberships: [{ role: 'ORG_OWNER', piiAccess: true, organizationId: 'org_1' }],
}
function api(user: Response, workspaces: Response | Error) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/auth/me')) return user
      if (workspaces instanceof Error) throw workspaces
      return workspaces
    }),
  )
}

describe('requireSession', () => {
  beforeEach(() => {
    jar.token = 'token'
  })
  afterEach(() => vi.unstubAllGlobals())

  it('sends the browser only the fields the workspace uses', async () => {
    api(Response.json(me), Response.json({ data: [{ id: 'w1', name: 'Demo', region: 'IN' }] }))
    expect(await requireSession()).toEqual({
      user: { userId: 'usr_1', memberships: [{ role: 'ORG_OWNER', piiAccess: true }] },
      workspaces: [{ id: 'w1', name: 'Demo' }],
    })
  })
  it('redirects without a cookie and never calls the API', async () => {
    jar.token = undefined
    api(Response.json(me), Response.json({ data: [] }))
    await expect(requireSession()).rejects.toThrow('redirect:/login')
    expect(fetch).not.toHaveBeenCalled()
  })
  it('redirects when the API rejects the session', async () => {
    api(new Response(null, { status: 401 }), new Response(null, { status: 401 }))
    await expect(requireSession()).rejects.toThrow('redirect:/login')
  })
  it('throws to the error page when the session service is down', async () => {
    api(new Response(null, { status: 500 }), Response.json({ data: [] }))
    await expect(requireSession()).rejects.toThrow(/temporarily unavailable/)
  })
  it('keeps the session when only the workspace list fails', async () => {
    api(Response.json(me), new TypeError('fetch failed'))
    expect((await requireSession()).workspaces).toBeNull()
  })
})
