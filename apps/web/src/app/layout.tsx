import type { Metadata, Viewport } from 'next'
import '@/styles/globals.css'

export const metadata: Metadata = {
  title: { default: 'axon', template: '%s · axon' },
  description:
    'Autonomous Experience & Resolution Network — AI agents that resolve customer issues, not just respond to them.',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#08090a' },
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
