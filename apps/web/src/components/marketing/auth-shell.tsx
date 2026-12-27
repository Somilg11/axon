import Link from 'next/link'
import { StarBot } from '@/components/ui/star-bot'
import { Plush } from './plush'
import styles from './auth.module.css'

/** Backdrop shared by every signed-out page other than the landing page. */
export function NightSky({ children }: { children: React.ReactNode }) {
  return (
    <main className={styles.root}>
      <img src="/moon.webp" alt="" width={2000} height={667} className={styles.moon} />
      <header className={styles.header}>
        <Link href="/" className={styles.logo} aria-label="Axon home">
          <StarBot size={34} />
          Axon
        </Link>
      </header>
      <div className={styles.center}>{children}</div>
    </main>
  )
}

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <NightSky>
      <div className={styles.stage}>
        <Plush tone="lilac" className={styles.greeter} />
        <div className={styles.card}>{children}</div>
      </div>
    </NightSky>
  )
}
