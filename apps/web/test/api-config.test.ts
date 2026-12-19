import { describe, expect, it } from 'vitest'
import { isPortalOrigin, publicChatEndpoint } from '../src/lib/api-config'

describe('portal deployment configuration', () => {
  it('accepts only the external portal origin behind a TLS proxy', () => {
    const internal = 'http://localhost:3000'
    const external = 'https://axon.example.com'
    expect(isPortalOrigin(external, internal, external)).toBe(true)
    expect(isPortalOrigin(internal, internal, external)).toBe(false)
    expect(isPortalOrigin(external + '.evil.test', internal, external)).toBe(false)
    expect(isPortalOrigin(null, internal, external)).toBe(false)
  })
  it('puts a hosted HTTPS URL in the integration example', () => {
    expect(publicChatEndpoint('https://api.example.com/')).toBe('https://api.example.com/v1/chat')
    expect(() => publicChatEndpoint('http://api.example.com')).toThrow()
    expect(() => publicChatEndpoint('https://user:secret@api.example.com')).toThrow()
  })
})

it('redirects anonymous browser requests without changing the public origin', async () => {
  const { NextRequest } = await import('next/server')
  const { middleware } = await import('../src/middleware')
  const request = new NextRequest('http://localhost:3000/dashboard', {
    headers: { host: 'axon.example.com', 'x-forwarded-proto': 'https' },
  })
  const response = middleware(request)
  expect(response.status).toBe(307)
  expect(response.headers.get('location')).toBe('https://axon.example.com/login')
})
