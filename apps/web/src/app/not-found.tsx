import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { ArrowLeft } from 'lucide-react'
import { TrazoIcon } from '@/components/marketing/trazo-icon'
import { PixelWave } from '@/components/marketing/pixel-wave'
import styles from '@/components/marketing/landing.module.css'

export default function NotFound() {
  return (
    <main className={`${styles.authRoot} min-h-dvh text-white`}>
      <div
        className={`${styles.landing} relative flex min-h-dvh items-center justify-center px-6 py-24`}
      >
        <PixelWave className={styles.pixelBanner} />
        <div className="relative max-w-md text-center">
          <TrazoIcon name="question" size={75} rotate={-8} className="mx-auto mb-8" />
          <p className="font-mono text-xs tracking-[0.2em] text-purple-300">404 / NOT FOUND</p>
          <h1 className="mt-5 text-4xl font-semibold tracking-tight sm:text-5xl">
            A little off course.
          </h1>
          <p className="mt-5 text-sm leading-7 text-zinc-400">
            This page doesn&apos;t exist, or it has moved.
            <br />
            Let&apos;s get you back to familiar ground.
          </p>
          <Button asChild className={`${styles.primaryButton} mt-8`}>
            <Link href="/">
              <ArrowLeft />
              Back to axon
            </Link>
          </Button>
          <p className="mt-16 text-xs text-zinc-600">Made by Somil</p>
        </div>
      </div>
    </main>
  )
}
