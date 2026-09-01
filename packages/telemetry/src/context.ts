/**
 * Ambient request/run context via AsyncLocalStorage.
 *
 * Every log line, span, metric, and audit row needs `request_id`, `org_id`,
 * `workspace_id`, and (inside the runtime) `run_id`. Threading those through
 * every function signature is noise that eventually gets dropped somewhere;
 * ambient context makes it structurally impossible to forget.
 *
 * Reading is always safe — an empty context is valid outside a request.
 */
import { AsyncLocalStorage } from 'node:async_hooks'

export interface AxonContext {
  requestId?: string
  organizationId?: string
  workspaceId?: string
  userId?: string
  runId?: string
  stepId?: string
  agent?: string
  /** Actor for the audit trail: a user, an API key, or an agent principal. */
  actorType?: 'user' | 'api_key' | 'agent' | 'system'
  actorId?: string
}

const storage = new AsyncLocalStorage<AxonContext>()

export function runWithContext<T>(context: AxonContext, fn: () => T): T {
  return storage.run({ ...getContext(), ...context }, fn)
}

export function getContext(): AxonContext {
  return storage.getStore() ?? {}
}

/** Merges into the CURRENT store in place — used when ids are learned mid-request. */
export function setContext(patch: Partial<AxonContext>): void {
  const store = storage.getStore()
  if (store) Object.assign(store, patch)
}
