/** Flat stitches for marks and small charts. One path per tone keeps the markup short. */
export function StitchPlot({
  cols,
  rows,
  tones,
  className,
}: {
  cols: number
  rows: number
  tones: { color: string; cells: readonly (readonly [col: number, row: number])[] }[]
  className?: string | undefined
}) {
  return (
    <svg viewBox={`0 0 ${cols * 10} ${rows * 10}`} aria-hidden="true" className={className}>
      {tones.map((tone, i) => (
        <path
          key={i}
          d={tone.cells
            .map(([c, r]) => `M${c * 10 + 2.6} ${r * 10 + 2.6}l4.8 4.8m0-4.8l-4.8 4.8`)
            .join('')}
          stroke={tone.color}
          strokeWidth={2.6}
          strokeLinecap="round"
          fill="none"
        />
      ))}
    </svg>
  )
}

/** A row of one to three stitches: section corners and step counters. */
export function Marks({
  count = 1,
  className,
}: {
  count?: number
  className?: string | undefined
}) {
  const cells = Array.from({ length: count }, (_, i) => [i, 0] as const)
  return (
    <StitchPlot
      cols={count}
      rows={1}
      tones={[{ color: 'currentColor', cells }]}
      className={className}
    />
  )
}
