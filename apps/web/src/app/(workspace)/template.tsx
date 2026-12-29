import styles from '@/components/portal/workspace.module.css'

/** Remounts per section, so each navigation eases in while the sidebar stays put. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className={styles.content}>{children}</div>
}
