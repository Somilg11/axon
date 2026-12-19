export type TourRect = { left: number; top: number; width: number; height: number }
/** Prefer free space around the feature, then use a clamped compact bottom card. */
export function tourPosition(
  rect: TourRect | null,
  viewport: { width: number; height: number },
  size: { width: number; height: number },
) {
  const gap = 16
  const width = Math.min(size.width, viewport.width - gap * 2),
    height = Math.min(size.height, viewport.height - gap * 2)
  const clampX = (x: number) => Math.max(gap, Math.min(x, viewport.width - width - gap))
  const clampY = (y: number) => Math.max(gap, Math.min(y, viewport.height - height - gap))
  if (rect) {
    const right = rect.left + rect.width,
      bottom = rect.top + rect.height
    if (viewport.width - right >= width + gap * 2)
      return { left: right + gap, top: clampY(rect.top), width, mode: 'right' }
    if (rect.left >= width + gap * 2)
      return { left: rect.left - width - gap, top: clampY(rect.top), width, mode: 'left' }
    if (viewport.height - bottom >= height + gap * 2)
      return { left: clampX(rect.left), top: bottom + gap, width, mode: 'below' }
    if (rect.top >= height + gap * 2)
      return { left: clampX(rect.left), top: rect.top - height - gap, width, mode: 'above' }
  }
  return {
    left: clampX((viewport.width - width) / 2),
    top: clampY(viewport.height - height - gap),
    width,
    mode: 'bottom',
  }
}
