import { NextResponse, type NextRequest } from 'next/server'

/** Reject missing credentials before streaming a protected page. Layouts validate the actual session. */
export function middleware(request: NextRequest) {
  if (!request.cookies.get('axon_session')?.value)
    return NextResponse.redirect(new URL('/login', request.url))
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
