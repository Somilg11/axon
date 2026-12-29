import type { Metadata, Viewport } from 'next'
import { THEME_SCRIPT } from '@/lib/theme'
import '@/styles/globals.css'

export const metadata: Metadata = {
  title: { default: 'Axon: support answers your app can cite', template: '%s · Axon' },
  description:
    'A support bot for your app. It answers from the policy you published, shows the source, and hands off when it cannot verify an answer.',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: '#21153d',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // The stored theme is applied before first paint, so the page never flashes the other one.
  // `suppressHydrationWarning` is for that class, which the server cannot know.
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link
          rel="preload"
          href="/fonts/archivo-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh">{children}</body>
    </html>
  )
}
