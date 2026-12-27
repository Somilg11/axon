import styles from '@/components/portal/workspace.module.css'

/** Integration, Usage and Playground ease in below the persistent bot heading. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className={styles.content}>{children}</div>
}
