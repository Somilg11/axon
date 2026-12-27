'use client'
import { useState } from 'react'
import type { v1 } from '@axon/contracts'
import { BookOpen, CircleCheck, Headphones, TriangleAlert } from 'lucide-react'
import { markEvidence } from '@/lib/evidence'
import styles from './cited-answer.module.css'

/** An answer wired to its source, or the handoff that replaced it. */
export function CitedAnswer({ result }: { result: v1.bots.Result }) {
  const [open, setOpen] = useState<string | null>(null)
  const answered = result.outcome === 'answered'
  const source = result.citations.find((citation) => citation.chunk === open)
  return (
    <article className={styles.root} data-outcome={result.failure ? 'failure' : result.outcome}>
      <header>
        <b>
          {result.failure ? (
            <TriangleAlert size={13} aria-hidden />
          ) : answered ? (
            <CircleCheck size={13} aria-hidden />
          ) : (
            <Headphones size={13} aria-hidden />
          )}
          {answered ? 'Answered' : 'Human review'}
        </b>
        <span>{result.reason}</span>
      </header>
      <p className={styles.answer}>{result.answer}</p>
      {result.citations.length > 0 && (
        <div className={styles.sources}>
          {result.citations.map((citation, i) => (
            <button
              key={citation.chunk}
              type="button"
              aria-expanded={open === citation.chunk}
              onClick={() => setOpen(open === citation.chunk ? null : citation.chunk)}
            >
              <em>{i + 1}</em>
              <span>{citation.title}</span>
              <BookOpen size={13} aria-hidden />
            </button>
          ))}
        </div>
      )}
      {source && (
        <blockquote className={styles.passage}>
          {markEvidence(source.excerpt, result.answer).map((part, i) =>
            part.used ? <mark key={i}>{part.text}</mark> : part.text,
          )}
          <small>
            Version {source.version} · Passage {source.chunk}
          </small>
        </blockquote>
      )}
      <footer>
        {result.lookup} · {result.provider}
      </footer>
    </article>
  )
}
