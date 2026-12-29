import Link from 'next/link'
import { Astronaut, AstronautHelmet } from '@/components/ui/astronaut'
import { StitchCanvas } from './stitch/stitch-canvas'
import styles from './auth.module.css'

/** Backdrop shared by every signed-out page other than the landing page. */
export function NightSky({
  low = false,
  children,
}: {
  /** Keeps the stitched ground clear of text that has no card behind it. */
  low?: boolean
  children: React.ReactNode
}) {
  return (
    <main className={styles.root} data-low={low || undefined} data-public>
      <StitchCanvas pattern="valley" className={styles.valley} />
      <header className={styles.header}>
        <Link href="/" className={styles.logo} aria-label="Axon home">
          <AstronautHelmet size={32} />
          Axon
        </Link>
      </header>
      <div className={styles.center}>{children}</div>
    </main>
  )
}

/** 404 and crash pages: a stitched headline, one sentence and a way out. */
export function PublicMessage({
  word,
  title,
  children,
}: {
  word?: string
  title: string
  children: React.ReactNode
}) {
  return (
    <NightSky low>
      <Astronaut play className={styles.greeter} />
      {word && <StitchCanvas word={word} cell={14} className={styles.word} />}
      <div className={styles.message}>
        <h1>{title}</h1>
        {children}
      </div>
    </NightSky>
  )
}

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <NightSky>
      <Astronaut play className={styles.greeter} />
      <div className={styles.card}>{children}</div>
    </NightSky>
  )
}
