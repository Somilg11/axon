import type { HealthResponse } from '@axon/contracts'

/**
 * Server-side API client.
 *
 * The portal is a client of the PUBLIC API, not of a private one (§21) — the
 * single best forcing function for API quality. Failures return a discriminated
 * result rather than throwing, so a page can render a degraded state instead of
 * falling through to an error boundary: an unreachable API should still leave
 * a usable shell on screen.
 */
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string; status?: number }

async function request<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5_000)

  try {
    const response = await fetch(`${API_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { accept: 'application/json', ...init?.headers },
      cache: 'no-store',
    })

    if (!response.ok) {
      // Errors are RFC 9457 problem+json; `detail` is safe to surface.
      const problem = (await response.json().catch(() => null)) as { detail?: string } | null
      return { ok: false, error: problem?.detail ?? response.statusText, status: response.status }
    }

    return { ok: true, data: (await response.json()) as T }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Request failed',
    }
  } finally {
    clearTimeout(timeout)
  }
}

export const api = {
  health: () => request<HealthResponse>('/health/ready'),
}
