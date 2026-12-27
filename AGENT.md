# AGENT.md

Operating instructions for any AI agent (or new engineer) working in this repository.
Read this before writing code. It encodes decisions that are expensive to reverse.

**Canonical documents**

| File                   | What it is                                                             |
| ---------------------- | ---------------------------------------------------------------------- |
| `docs/direction.md`    | What the product is now, and what to build next. Read first.           |
| `docs/axon.md`         | The product and system specification. The _what_. Cite sections as §N. |
| `docs/phases.md`       | The build plan. The _order_. Every change belongs to a phase.          |
| `docs/architecture.md` | The _how_ — layering, boundaries, and the reasoning behind each.       |
| `AGENT.md`             | This file. Conventions and hard rules.                                 |

---

## 1. Current state

**Phases 0–3 are complete** (foundation, deterministic support core, tenancy /
RBAC / audit, MCP gateway). Phase 4 UI and trace persistence are implemented;
external schema review remains open. Phases 5 and 6 are implemented in L0 shadow
mode, with live model acceptance pending provider configuration. Phase 7 is in
progress: Markdown ingestion, workspace-local hybrid retrieval, typed policy
constraints, MCP search, draft review and publication, atomic policy supersession,
archive controls, conflicting-constraint rejection, retrieval preview, and L0
extractive knowledge traces are implemented. Remaining
Phase 7 work and validation limits are recorded in `docs/knowledge.md` and
`docs/phases.md`. Phase 8 has not started.

Do not build a later phase's feature early. The ordering is not bureaucratic: the
MCP gateway is testable with no LLM in the loop precisely because the world it
operates on already exists, and the trace UI forces the `run_steps` schema to be
right while it is still cheap to change.

---

## 2. Commands

```bash
pnpm infra:up          # Postgres+pgvector, Redis, MinIO, Jaeger, OpenFGA
pnpm db:generate       # Prisma client — run after any schema change
pnpm db:migrate        # create + apply a migration
pnpm db:seed           # idempotent fixtures
pnpm dev               # every app in watch mode
pnpm verify            # typecheck + lint + test + format:check  ← run before every commit
```

Local URLs: web `:3000` · api `:4000` · Jaeger `:16686` · MinIO console `:9001` · OpenFGA `:8080`.

---

## 3. Hard rules

These are not style preferences. Each one exists because violating it causes a
specific, known production failure.

1. **Never call an LLM provider SDK directly.** Everything goes through
   `@axon/llm`. It owns routing, failover, breakers, token accounting, and the
   record of which provider and model actually ran. A direct call is invisible
   to metering and to regression attribution.

2. **Money is an integer count of minor units.** `@axon/core`'s `Money`. Never a
   float, never a bare number. `0.1 + 0.2` is a curiosity in a blog post and a
   defect in a refund.

3. **Every tenant-scoped query carries `organizationId`.** Use `tenantWhere()`
   from `@axon/db`. Postgres RLS arrives in Phase 2 as a backstop — the
   application filter is never the only defence.

4. **Redact at the emitter, never downstream.** `redact()` runs before anything
   is logged, traced, audited, or sent to a provider. Scrubbing later is a race
   you eventually lose.

5. **Errors are `AppError` subclasses.** They serialize to RFC 9457
   problem+json with a stable `code`. Never throw a bare `Error` across a
   process boundary; never return a 500 with an internal message in the body.

6. **`Result<T, E>` for expected failure, `throw` for exceptional failure.** A
   policy denial is data that gets written to `run_steps` — not an exception
   that unwinds a run.

7. **Retry only what is idempotent.** `defaultIsRetryable` is closed by default.
   A blind retry on a non-idempotent write is how you refund a customer twice.

8. **No `any`.** Lint enforces it. `unknown` plus a narrowing check is the
   answer; a cast that silences the compiler also silences the bug.

9. **Prompts are versioned artefacts** in `packages/agents`, never string
   literals in a handler. Every run records `promptVersion`, provider, model,
   and version.

10. **The model proposes; the policy engine permits.** Authority is structural,
    not textual. No prompt phrasing may raise a cap, because caps are enforced
    in the gateway against live state, outside the model (§5.5).

11. **Domain rules live in `@axon/domain`, never in a route handler.** The API,
    the MCP gateway, and the orchestrator all mutate the same entities; a rule
    enforced in a handler is a rule the other two callers do not have. Every
    rejection carries a stable `rule` id — it is a product surface, not a
    string, and it reaches the trace, the approval card, and the eval set.

12. **Money totals are derived from the `transactions` ledger, never stored.**
    A counter incremented twice is a corrupted invariant, and this particular
    invariant is what stands between a customer and a double refund.

13. **Creating and charging endpoints require `Idempotency-Key`.** The record is
    written _before_ the work runs, so a concurrent duplicate loses on the
    unique index rather than executing a second refund in parallel.

---

## 4. Layering

```
apps/web ──HTTP──► apps/api ──► service layer ──► @axon/db ──► Postgres
                                     ▲
apps/orchestrator ──► apps/mcp-gateway ──┘        (the only path to the world)
```

- **`apps/*` may import `packages/*`. `packages/*` never import `apps/*`.**
- `@axon/core` depends on nothing but `zod`. Keep it that way — everything
  depends on it, so a heavy dependency there is a heavy dependency everywhere.
- Agents never touch the database, never construct SQL, never call a partner API
  directly, and never receive raw credentials. The MCP Gateway is the only path
  to the world, which is why it is the only thing that needs hardening (§5.1).

Package ownership:

| Package           | Owns                                                              |
| ----------------- | ----------------------------------------------------------------- |
| `@axon/core`      | Errors, Result, ids, clock, money, redaction, retry, breaker, env |
| `@axon/telemetry` | Logger, OTel, metrics, ambient request/run context                |
| `@axon/contracts` | Zod schemas → OpenAPI → SDK. The API's source of truth            |
| `@axon/db`        | Prisma client, tenant scoping, health checks                      |
| `@axon/llm`       | Provider registry, routing, failover, pricing, usage              |
| `@axon/policy`    | Risk classes, autonomy levels, confidence _(Phase 8)_             |
| `@axon/knowledge` | Chunking, embedding, hybrid retrieval _(Phase 7)_                 |
| `@axon/agents`    | Prompts + output schemas, versioned _(Phase 5+)_                  |
| `@axon/auth`      | Sessions, RBAC evaluation _(Phase 2)_                             |

---

## 5. Code conventions

- **TypeScript everywhere.** No Python. `Fastify` is a Node framework — it is
  not FastAPI.
- ESM only. Relative imports carry the `.js` extension (TypeScript's ESM rule),
  workspace imports do not.
- `type` imports are inline: `import { type Foo, bar } from './x.js'`.
- Comments explain **why**, never what. A comment restating the code is a
  liability; a comment naming the failure a line prevents is documentation.
  Cite the spec section (`§5.3`) where a rule comes from the specification.
- Every exported symbol that encodes a decision gets a docblock stating the
  decision and the alternative rejected.
- Files stay under ~300 lines. Beyond that, the module is doing two things.

## 6. Testing

- Test the **behaviour and the boundary**, not the implementation.
- Never mock the framework. `app.inject()` boots a real Fastify app; only the
  edge dependencies are stubbed.
- Time is injected (`Clock` / `TestClock`). A test that sleeps is slow; a test
  that depends on wall-clock time is flaky.
- Every bug fix starts with the failing test that reproduces it. That test then
  lives in the regression set forever.
- From Phase 5 on: no prompt or model change ships without a passing eval run.

## 7. Git

Branches: `main` (production) ← `staging` ← `develop` ← `feature/*`.
**`develop` is the working branch** — cut feature branches from it, PR back into
it. See `docs/architecture.md` § 6 for the full model.

CI depth is decided by the PR's target branch: `develop` runs lint + typecheck,
`staging` adds build, `main` adds tests and the OpenAPI drift gate. Nothing runs
on push.

- Conventional Commits: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`, `perf:`, `ci:`.
- Scope by package: `feat(llm): add Gemini failover`.
- `pnpm verify` must pass before every commit.
- Never commit `.env`, credentials, or a real API key. `.env.example` documents
  the shape; the values in it are placeholders.

## 8. Adding something new

**A dependency** — justify it. Free and self-hosted is the default (see
`docs/phases.md` § Budget posture). A dependency in `@axon/core` needs a strong
reason; everything depends on it.

**A table** — every tenant-scoped table gets `organizationId` + `workspaceId`,
`createdAt`/`updatedAt`, and an index on the tenant column. From Phase 13, a
table holding data-subject data also needs a data-map entry or CI fails.

**An API route** — the Zod schema goes in `@axon/contracts` first, then the
handler. Regenerate the OpenAPI spec and commit it; CI fails on drift.

**A tool (Phase 3+)** — it declares schema, constraints, limits, idempotency,
verification, compensation, redaction, and audit. A write tool without a
compensation and a verification fails the CI registry check.
