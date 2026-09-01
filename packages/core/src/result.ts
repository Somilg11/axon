/**
 * Result<T, E> — explicit failure for expected, non-exceptional outcomes.
 *
 * Rule of thumb used across AXON:
 *  - `throw` for programmer error and truly exceptional infrastructure failure.
 *  - `Result` where failure is an ordinary outcome the caller must handle:
 *    policy denials, verification mismatches, provider failover, tool results.
 *
 * This keeps the agent runtime's control flow explicit — a policy denial is
 * data that gets written to `run_steps`, not an exception that unwinds a run.
 */

export type Ok<T> = { readonly ok: true; readonly value: T }
export type Err<E> = { readonly ok: false; readonly error: E }
export type Result<T, E = Error> = Ok<T> | Err<E>

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value })
export const err = <E>(error: E): Err<E> => ({ ok: false, error })

export const isOk = <T, E>(r: Result<T, E>): r is Ok<T> => r.ok
export const isErr = <T, E>(r: Result<T, E>): r is Err<E> => !r.ok

export function map<T, U, E>(r: Result<T, E>, fn: (value: T) => U): Result<U, E> {
  return r.ok ? ok(fn(r.value)) : r
}

export function mapErr<T, E, F>(r: Result<T, E>, fn: (error: E) => F): Result<T, F> {
  return r.ok ? r : err(fn(r.error))
}

export function unwrapOr<T, E>(r: Result<T, E>, fallback: T): T {
  return r.ok ? r.value : fallback
}

/** Escape hatch at a boundary where a failure genuinely is exceptional. */
export function unwrapOrThrow<T, E>(r: Result<T, E>): T {
  if (r.ok) return r.value
  throw r.error instanceof Error ? r.error : new Error(String(r.error))
}

/** Wrap a throwing async call into a Result. */
export async function attempt<T>(fn: () => Promise<T>): Promise<Result<T, unknown>> {
  try {
    return ok(await fn())
  } catch (error) {
    return err(error)
  }
}
