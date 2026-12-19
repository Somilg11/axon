'use client'

import {
  Asterisk,
  SpeechBubble,
  CornerBrackets,
  OpenBook,
  Headphones,
  SixStar,
  Checkmark,
  CurlyArrow,
  QuestionMark,
  LoopArrowOrange,
} from 'trazo-stickers'

const drawings = {
  mark: Asterisk,
  conversation: SpeechBubble,
  investigate: OpenBook,
  trace: LoopArrowOrange,
  access: CornerBrackets,
  human: Headphones,
  spark: SixStar,
  check: Checkmark,
  arrow: CurlyArrow,
  question: QuestionMark,
}
export type DrawingName = keyof typeof drawings

/** Decorative wax-textured SVGs from Trazo. Product controls retain their accessible shadcn behavior. */
export function TrazoIcon({
  name,
  size = 48,
  color = '#bd9aef',
  rotate = 0,
  className,
}: {
  name: DrawingName
  size?: number
  color?: string
  rotate?: number
  className?: string
}) {
  const Drawing = drawings[name]
  return (
    <Drawing size={size} color={color} rotate={rotate} className={className} aria-hidden="true" />
  )
}
