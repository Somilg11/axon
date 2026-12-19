export type DataState<T> = { key?: string; data?: T; error?: string; pending?: boolean }
/** Retain visible data only for an identical workspace and request, never for a different scope or date filter. */
export function beginLoad<T>(previous: DataState<T>, key: string): DataState<T> {
  return previous.key === key
    ? { ...previous, error: undefined, pending: true }
    : { key, pending: true }
}
