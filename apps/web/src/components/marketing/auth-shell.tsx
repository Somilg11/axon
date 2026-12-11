import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PixelWave } from './pixel-wave'
import styles from './landing.module.css'

/** The reference's centered auth layout, with axon's purple palette and functional forms. */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className={`${styles.authRoot} min-h-dvh text-white`}>
      <div className={`${styles.landing} relative min-h-dvh`}>
        <PixelWave className={styles.authPixels} />
        <header className="relative z-10 flex h-20 items-center px-5 sm:px-8">
          <Button
            asChild
            variant="ghost"
            className="text-zinc-400 hover:bg-white/5 hover:text-white"
          >
            <Link href="/">
              <ArrowLeft size={15} />
              axon
            </Link>
          </Button>
        </header>
        <div className={styles.authCenter}>
          <div className={styles.authCardFrame}>
            <PixelWave className={styles.authCardPixels} variant="frame" />
            <div className={styles.authCardBody}>{children}</div>
          </div>
          <footer className="mt-12 text-center text-xs text-zinc-600">
            Made by Somil<span className="mx-3">·</span>
            <Link href="/" className="transition-colors hover:text-purple-300">
              Back to axon
            </Link>
          </footer>
        </div>
      </div>
    </main>
  )
}
