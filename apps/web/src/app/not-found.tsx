import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { NightSky } from '@/components/marketing/auth-shell'
import styles from '@/components/marketing/auth.module.css'

export default function NotFound() {
  return (
    <NightSky>
      <div className="max-w-md text-center">
        <h1 className="text-5xl font-semibold tracking-[-0.05em]">Page not found</h1>
        <p className="mb-8 mt-5 text-base leading-7 text-zinc-300">
          This page doesn’t exist, or it has moved.
        </p>
        <Button asChild className={`${styles.submit} h-11 px-6`}>
          <Link href="/">
            <ArrowLeft />
            Back to Axon
          </Link>
        </Button>
      </div>
    </NightSky>
  )
}
