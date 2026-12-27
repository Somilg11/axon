import type { SVGProps } from 'react'
import { ANTENNA_PATH, MOON_PATH, STAR_PATH } from './star-shape'

/** One-colour logo. The eyes are cut out, so it works on any background and at 16px. */
export function AxonMark({ size = 20, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="currentColor"
      aria-hidden="true"
      {...props}
    >
      <path
        fillRule="evenodd"
        d={`${STAR_PATH}M46 55a6 6 0 0 0-6 6v11a6 6 0 0 0 12 0v-11a6 6 0 0 0-6-6ZM74 55a6 6 0 0 0-6 6v11a6 6 0 0 0 12 0v-11a6 6 0 0 0-6-6Z`}
      />
      <path
        d={ANTENNA_PATH}
        fill="none"
        stroke="currentColor"
        strokeWidth={6}
        strokeLinecap="round"
      />
      <path d={MOON_PATH} stroke="currentColor" strokeWidth={3} strokeLinejoin="round" />
    </svg>
  )
}
