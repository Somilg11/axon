import type { NextConfig } from 'next'

const config: NextConfig = {
  reactStrictMode: true,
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
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ]
  },
}

export default config
