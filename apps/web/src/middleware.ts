import { NextResponse, type NextRequest } from 'next/server'

/** Reject missing credentials before streaming a protected page. Layouts validate the actual session. */
export function middleware(request: NextRequest) {
  if (!request.cookies.get('axon_session')?.value) {
    const login = new URL('/login', request.url)
    // Self-hosted Next can rewrite request.url to its internal listen address.
    // The reverse proxy must preserve Host and overwrite X-Forwarded-Proto.
    const publicHost = request.headers.get('host')
    if (publicHost && /^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::\d+)?$/i.test(publicHost)) {
      login.port = ''
      login.host = publicHost
    }
    if (request.headers.get('x-forwarded-proto') === 'https') login.protocol = 'https:'
    return NextResponse.redirect(login)
  }
  return NextResponse.next()
}

export const config = {
  matcher: [
    '/bots/:path*',
    '/profile/:path*',
    '/get-started/:path*',
    '/knowledge/:path*',
    '/dashboard/:path*',
    '/conversations/:path*',
    '/runs/:path*',
    '/approvals/:path*',
  ],
}
