'use client'
import styles from '../portal/workspace.module.css'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './select'

/** Form selects use Radix's hidden input while keeping the console's menu and focus behavior. */
export function FormChoice({
  label,
  name,
  defaultValue,
  options,
  required = false,
}: {
  label: string
  name: string
  defaultValue?: string
  options: ReadonlyArray<{ value: string; label: string }>
  required?: boolean
}) {
  return (
    <Select name={name} defaultValue={defaultValue || undefined} required={required}>
      <SelectTrigger aria-label={label} className="w-full min-w-0">
        <SelectValue placeholder="Select a version" />
      </SelectTrigger>
      <SelectContent position="popper" className={styles.popup}>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
