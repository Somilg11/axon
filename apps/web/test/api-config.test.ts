import { describe, expect, it } from 'vitest'
import {
  forwardedClient,
  isPortalOrigin,
  publicChatEndpoint,
  signupOpen,
} from '../src/lib/api-config'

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

it('closes signup in production unless enabled, matching the API', () => {
  expect(signupOpen(undefined, true)).toBe(false)
  expect(signupOpen('', true)).toBe(false)
  expect(signupOpen('false', false)).toBe(false)
  expect(signupOpen('true', true)).toBe(true)
  expect(signupOpen(undefined, false)).toBe(true)
})

it('forwards only the address written by the nearest proxy', () => {
  const forwarded = (value?: string) =>
    forwardedClient(new Headers(value ? { 'x-forwarded-for': value } : {}))
  expect(forwarded('1.1.1.1, 203.0.113.7')).toEqual({ 'x-forwarded-for': '203.0.113.7' })
  expect(forwarded('2001:db8::1')).toEqual({ 'x-forwarded-for': '2001:db8::1' })
  expect(forwarded('not an address')).toEqual({})
  expect(forwarded()).toEqual({})
})
