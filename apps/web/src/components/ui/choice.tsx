'use client'

import styles from '../portal/workspace.module.css'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select'

/** All console dropdowns share the accessible shadcn Select behavior, including keyboard navigation. */
export function Choice({
  workspace = false,
  label,
  value,
  onChange,
  options,
  className,
  disabled = false,
}: {
  workspace?: boolean
  label: string
  value: string
  onChange(value: string): void
  options: ReadonlyArray<{ value: string; label: string }>
  className?: string
  disabled?: boolean
}) {
  return (
    <Select
      value={value || '__all__'}
      onValueChange={(next) => onChange(next === '__all__' ? '' : next)}
      disabled={disabled}
    >
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent position="popper" className={workspace ? styles.popup : undefined}>
        {options.map((option) => (
          <SelectItem key={option.value || '__all__'} value={option.value || '__all__'}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
