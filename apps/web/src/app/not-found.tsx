import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PublicMessage } from '@/components/marketing/auth-shell'
import styles from '@/components/marketing/auth.module.css'

export const metadata: Metadata = { title: 'Page not found' }

export default function NotFound() {
  return (
    <PublicMessage word="404" title="Page not found">
      <p>This page doesn’t exist, or it has moved.</p>
      <div className={styles.actions}>
        <Button asChild className="h-11 px-6">
          <Link href="/">
            <ArrowLeft />
            Back to Axon
          </Link>
        </Button>
        <Button asChild variant="outline" className="h-11 px-6">
          <Link href="/dashboard">Open workspace</Link>
        </Button>
      </div>
    </PublicMessage>
  )
}
