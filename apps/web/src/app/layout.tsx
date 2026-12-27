import type { Metadata, Viewport } from 'next'
import '@/styles/globals.css'

export const metadata: Metadata = {
  title: { default: 'Axon: support answers your app can cite', template: '%s · Axon' },
  description:
    'A support bot for your app. It answers from the policy you published, shows the source, and hands off when it cannot verify an answer.',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#080615' },
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Dark-first: the console is an all-day surface. `suppressHydrationWarning`
  // is for the theme class a future toggle will write before hydration.
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body className="min-h-dvh">{children}</body>
    </html>
  )
}
