'use client'
import { useId } from 'react'
import { Glide } from '@/components/ui/glide'
import styles from './kit.module.css'

/** Native radios keep arrow keys, form semantics and screen reader support. */
export function SegmentedControl<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: T
  onChange: (value: T) => void
  options: ReadonlyArray<{ value: T; label: string }>
}) {
  const name = useId()
  return (
    <fieldset className={styles.segments}>
      <legend className="sr-only">{label}</legend>
      <Glide selector="[data-active]" />
      {options.map((option) => (
        <label key={option.value} data-active={option.value === value || undefined}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </fieldset>
  )
}

export const PERIODS = [
  { value: '1', label: 'Today' },
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
] as const
export type Period = (typeof PERIODS)[number]['value']
