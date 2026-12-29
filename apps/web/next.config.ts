import { fileURLToPath } from 'node:url'
import type { NextConfig } from 'next'

const production = process.env.NODE_ENV === 'production'

/**
 * Next streams inline bootstrap scripts, so script-src keeps 'unsafe-inline';
 * removing it needs per-request nonces. The rest still blocks foreign scripts,
 * data exfiltration to other origins, framing, and form hijacking.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${production ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self'${production ? '' : ' ws:'}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

const config: NextConfig = {
  // The container image ships only traced files; a plain `next start` needs the full build.
  ...(process.env.AXON_STANDALONE === '1'
    ? {
        output: 'standalone' as const,
        outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
      }
    : {}),
  // Nothing uses the optimizer, and it has been a remote-code-execution target.
  images: { unoptimized: true },
  reactStrictMode: true,
  // Pages hold no data, only client components that ask the API. Reusing them makes tabs instant.
  experimental: { staleTimes: { dynamic: 300 } },
  // Builds must not replace manifests that a running development server is using.
  distDir: process.env.NODE_ENV === 'development' ? '.next-dev' : '.next',
  // Workspace packages ship TypeScript source rather than a build step, so Next
  // compiles them in place. One less build to keep in sync, and jumping to a
  // definition lands in real source instead of a .d.ts.
  transpilePackages: ['@axon/core', '@axon/contracts', '@axon/ui'],
  poweredByHeader: false,
  typedRoutes: true,
  webpack(config) {
    // Source packages use Node-compatible .js imports; resolve them to their TypeScript sources.
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      '.js': ['.ts', '.tsx', '.js'],
    }
    return config
  },
  async headers() {
    return [
      {
        // Font names carry no hash, so let browsers reuse them for a month and refresh quietly.
        source: '/fonts/:file*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=2592000, stale-while-revalidate=86400' },
        ],
      },
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: contentSecurityPolicy },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          ...(production ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }] : []),
        ],
      },
    ]
  },
}

export default config
