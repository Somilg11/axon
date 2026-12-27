'use client'
import { useLayoutEffect, useRef } from 'react'
import { cn } from '@/lib/utils'
import styles from './glide.module.css'

/**
 * Highlight that slides to whichever sibling matches `selector`. The parent must be positioned.
 * It reads the DOM instead of props, so Radix tabs, radios and links all share it.
 */
export function Glide({ selector, className }: { selector: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const mark = ref.current
    const box = mark?.parentElement
    if (!mark || !box) return
    const place = () => {
      const target = box.querySelector<HTMLElement>(selector)
      // Nothing active, or the whole group is hidden at this screen size.
      if (!target?.offsetWidth) {
        mark.style.opacity = '0'
        mark.removeAttribute('data-ready')
        return
      }
      mark.style.opacity = '1'
      mark.style.width = `${target.offsetWidth}px`
      mark.style.height = `${target.offsetHeight}px`
      mark.style.transform = `translate(${target.offsetLeft}px, ${target.offsetTop}px)`
      // Reading a size commits the first position before transitions exist, so it cannot fly in.
      void mark.offsetWidth
      mark.setAttribute('data-ready', '')
    }
    place()
    const changes = new MutationObserver(place)
    changes.observe(box, {
      subtree: true,
      childList: true,
      attributeFilter: ['data-state', 'data-active', 'aria-current', 'aria-pressed'],
    })
    const resize = new ResizeObserver(place)
    resize.observe(box)
    return () => {
      changes.disconnect()
      resize.disconnect()
    }
  }, [selector])
  return <span ref={ref} aria-hidden="true" className={cn(styles.glide, className)} />
}
