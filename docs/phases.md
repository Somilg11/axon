# AXON — Phased Build Plan

Companion to `docs/axon.md`. That document is the _what_; this is the _order of operations_.
Every phase ends in something demonstrable, tested, and merged. No phase depends on a later phase.

**Last updated:** 2026-12-15
**Source spec:** `docs/axon.md` (§22 roadmap expanded into executable phases)

---

## Stack decisions (locked before Phase 0)

**One language: TypeScript, everywhere.** No Python in this stack.
(`Fastify` is a Node HTTP framework — it is not FastAPI. Same three letters, different planet.)

| Concern                       | Choice                                                                  | Why / cost                                      |
| ----------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------- |
| Monorepo                      | Turborepo + pnpm                                                        | free                                            |
| Web                           | Next.js (App Router), React, Tailwind, shadcn/ui                        | free                                            |
| API                           | **Fastify** (Node) + Zod, OpenAPI generated from contracts              | free — §21                                      |
| DB                            | PostgreSQL 16 + pgvector (HNSW) + Prisma                                | free, self-hosted                               |
| Cache / queues                | Redis + BullMQ                                                          | free, self-hosted                               |
| Orchestrator                  | Inngest **self-hosted** (open source)                                   | free — satisfies the §3.3 durability properties |
| LLM                           | **Vercel AI SDK** — Claude + OpenAI + Gemini behind one interface       | pay-per-token only                              |
| Embeddings                    | `transformers.js` local (bge-small / all-MiniLM), pluggable to hosted   | free by default                                 |
| Reranker                      | local bge-reranker ONNX via `transformers.js`, pluggable to Cohere/Jina | free by default                                 |
| Authz                         | OpenFGA self-hosted (relationship tuples) + `packages/policy`           | free — §8.4                                     |
| Auth                          | Better Auth — sessions, TOTP, WebAuthn, OAuth, SSO                      | free — §8.6                                     |
| Secrets / envelope encryption | Node `crypto`, per-tenant DEK wrapped by a master key in env            | free; swap to cloud KMS at production scale     |
| Webhooks out                  | own dispatcher (BullMQ + HMAC + exponential retry + delivery log)       | free — replaces Svix                            |
| Telemetry                     | OpenTelemetry + Jaeger + Prometheus + Grafana, self-hosted              | free — §20                                      |
| Errors                        | GlitchTip self-hosted (Sentry-SDK compatible) or Sentry free tier       | free                                            |
| Object store                  | MinIO locally, S3-compatible in production                              | free locally                                    |
| **Payments**                  | **none in v1** — invoice generation only                                | see below                                       |

### LLM provider strategy (replaces §4.4's two-provider note)

All three providers, first class, selected **per step** and overridable per tenant:

```ts
// packages/agents/src/model-router.ts
const ROUTES = {
  triage: ['claude-haiku-4-5-20251001', 'gemini-flash', 'gpt-mini'],
  investigation: ['claude-sonnet-5', 'gpt-class-mid', 'gemini-pro'],
  knowledge: ['claude-sonnet-5', 'gemini-flash'],
  resolution: ['claude-opus-5', 'gpt-class-large', 'gemini-pro'],
  verification: ['claude-haiku-4-5-20251001', 'gemini-flash'],
  qa: ['claude-opus-5', 'gpt-class-large'], // offline, no latency constraint
}
```

- The AI SDK gives one `generateObject` / `streamText` surface across Anthropic, OpenAI, and Google — failover becomes a list index, not a rewrite.
- Ordered list = failover order. 5xx / timeout / rate limit → next provider → circuit breaker (§14.2).
- Every run records the **exact** provider + model + version that ran, so a regression is attributable (§4.4).
- Structured output enforced via the AI SDK's schema mode on all three; a parse failure is one repair attempt, then escalate.
- Cost control: cheap models on the high-volume steps (triage, verification); the expensive model only on resolution — the highest-blast-radius step.

### Payments — deferred, behind an interface

v1 integrates **no payment gateway**. Billing in Phase 13 is:

1. metering → wallet ledger → **invoice generation (PDF) with GST fields**, and
2. payment recorded manually (bank transfer / UPI reference entered by finance).

Everything gateway-shaped sits behind one interface from day one, so Razorpay / PayU / Stripe later is an adapter, never a refactor:

```ts
interface PaymentGateway {
  createPaymentIntent(invoice: Invoice): Promise<{ ref: string; url?: string }>
  handleWebhook(raw: Buffer, sig: string): Promise<PaymentEvent> // idempotent
  refund(paymentRef: string, amount: Money, idemKey: string): Promise<RefundResult>
}
// v1 ships exactly one implementation:
class ManualPaymentGateway implements PaymentGateway {
  /* finance records the transfer */
}
```

The `payments` table, the double-entry ledger, and idempotent webhook handling are built in P13 regardless — they are the hard parts, and they are gateway-agnostic.

### Third-party surface is deliberately thin

The MCP tool layer mostly calls **AXON's own service layer** (§5.1), not a zoo of SaaS APIs. That is the design, not a shortcut: the security boundary is easier to harden, and the demo domain (orders / payments / webhooks) is ours. Real third-party adapters arrive one at a time from P10 on, each behind the same connection + credential vault contract.

### Budget posture

Free and self-hosted by default. Paid only where quality genuinely depends on it.

| Spend                                    | Status                                                                                                                                  |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| LLM tokens                               | The real cost. Controlled by per-step model tiering, hard per-run token/cost caps, and evidence projection keeping prompts small (§4.3) |
| Everything else in the table above       | Free / self-hosted                                                                                                                      |
| Hosted embeddings + reranker             | Optional upgrade, only if local eval scores prove insufficient — the swap is a config change                                            |
| Cloud KMS, hosted Sentry, hosted Inngest | Only at production scale, if operational load justifies it                                                                              |

**Assumptions stated openly:**

- Currency/locale primary = INR/India, with EU + US residency as config from day one (§8.5).
- Text-first product: **web chat and email are the v1 channels**; Freshdesk/Zendesk are adapters added after (§25 Q2 leaning "outside").
- Human works inside AXON's Agent Workspace by default (§25 Q5).

---

## Phase map

```text
P0  Foundation ─────────────► P1 Deterministic core ──► P2 Tenancy/RBAC/audit
                                                             │
                          ┌──────────────────────────────────┘
                          ▼
                    P3 MCP gateway ──► P4 Trace UI (mock runs)
                          │                    │
                          └────────┬───────────┘
                                   ▼
        P5 Triage ─► P6 Investigation ─► P7 Knowledge ─► P8 Resolution+Policy+Verify
                                   │
                                   ▼
        P9 Orchestrator hardening ─► P10 Channels ─► P11 QA/evals/feedback
                                   │
                                   ▼
        P12 Super-admin ─► P13 Commercial + compliance ─► P14 Scale
```

Critical path to first autonomous resolution: **P0 → P1 → P2 → P3 → P5 → P6 → P8**.
P4 (trace UI) and P7 (knowledge) can run in parallel with a second person.

---

## Phase 0 — Foundation

**Goal:** `pnpm dev` starts everything; `pnpm test` runs green; a seeded database exists.
**Estimate:** 1 week.

### Build

- Turborepo skeleton exactly per §3.2: `apps/{web,api,orchestrator,mcp-gateway,ingest}`, `packages/{agents,contracts,policy,knowledge,db,auth,ui,telemetry}`, `evals/`, `infra/`.
- Docker Compose, all free/self-hosted: Postgres 16 + pgvector, Redis, MinIO, Jaeger, OpenFGA, Inngest dev server.
- Prisma schema stub + first migration. `pgvector` and `pg_trgm` extensions enabled.
- `packages/contracts`: Zod schemas → OpenAPI generation script. Drift check wired into CI.
- `packages/telemetry`: OTel tracer factory, structured logger with a **PII scrubber at the emitter** (§13.2), error-reporting init.
- `packages/llm`: Vercel AI SDK wrapper — provider registry (Anthropic / OpenAI / Google), the per-step `ROUTES` table, failover chain, circuit breaker, token+cost accounting, and a `record(runId, step, provider, model, version)` hook. **Built in P0 so no agent ever talks to a provider SDK directly.**
- CI: typecheck, lint, format, unit tests, contract-drift, migration-check. Branch protection on.
- Seed fixtures: 10 customers, 20 tickets, 20 orders, 30 payments, 10 payment-failure scenarios, 10 refund scenarios.

### Exit criteria

- [ ] `docker compose up && pnpm dev` gives a working web + API + worker locally
- [ ] `pnpm seed` is idempotent and re-runnable
- [ ] A trace for one HTTP request appears in Jaeger with `request_id`
- [ ] CI fails on a deliberately introduced contract drift
- [ ] `packages/llm` returns the same structured object from all three providers on one test schema, and failover fires when the first is stubbed to 503

---

## Phase 1 — Deterministic support core (no AI) ✅

**Goal:** a human can resolve a ticket end-to-end through the API. Zero LLM calls in this phase.
**Status:** complete. **Why first:** *build the world the agent will operate before the agent* (§22 Phase 1).

### Built
- **`@axon/domain`** — a new package, not in the original plan. Pure domain rules with no I/O:
  guarded state machines for order, payment, shipment, subscription, and conversation, plus refund
  eligibility. It exists as its own package because the MCP gateway (P3) and the orchestrator (P9)
  must assert the same rules, and the layering forbids them importing the API app. This is what
  makes "allowed transitions only" in the tool registry a fact rather than an aspiration.
- **Guarded transitions** (`@axon/core/state-machine`): the graph answers *is this edge legal*, the
  guard answers *given the world right now, may we walk it*. Every rejection carries a stable rule id
  that flows into the error, the trace, and later the policy engine and escalation packaging.
- **Entities**: transactions (append-only money ledger), shipments, subscriptions, knowledge
  documents, idempotency keys — on top of the Phase 0 customers, conversations, orders, payments,
  refunds.
- **Money aggregates derived from the ledger**, never stored counters. A counter incremented twice is
  a corrupted invariant, and the invariant in question stands between a customer and a double refund.
- **API conventions** (§21): `/v1/`, cursor pagination, `Idempotency-Key` required on creating and
  charging POSTs, RFC 9457 problem+json with a stable `code` and, for invariant failures, the `rule`.
- **Tenant scoping** on every route via `request.tenant`, sourced in Phase 1 from a header. The
  *source* changes in Phase 2 (session, API key, OpenFGA); no call site does.

### Exit criteria — all met
- [x] Scripted scenario end to end over HTTP: ticket → read payment → read order → retry webhook →
      order CONFIRMED → ticket resolved. Verified both in the integration suite and by hand with curl.
- [x] Invariant tests: the full illegal-transition matrix is enumerated and rejected; refund rules
      asserted across window, cap, digital goods, double refund, and currency mismatch.
- [x] OpenAPI spec published (17 paths, served at `/v1/openapi.json`) with the CI drift gate green.
- [x] Replaying an `Idempotency-Key` returns the prior result byte-for-byte with no second side effect.

### Deviation from the original plan
The plan called for *"a mock enterprise API service in `infra/` that the payments/orders adapters
call — so P3 has a real network boundary to harden"*. **Not built.** The MCP gateway calls AXON's own
service layer (§5.1, and the "third-party surface is deliberately thin" decision above), so a mock
HTTP hop would be a fake boundary defended against a fake threat. A real external adapter arrives
with the first real integration in P10, and gets hardened then.

## Phase 2 — Tenancy, RBAC, audit ✅

**Goal:** multi-tenancy that cannot be retrofitted later. §22: "the single most expensive mistake in this category of product."
**Status:** complete.

### Built

- **Hierarchy**: `organizations → workspaces → teams → queues`, plus `users`,
  `memberships`, `sessions`, `api_keys`, and `tenant_encryption_keys`.
- **Isolation, all four layers (§8.5):**
  1. Tenant-scoped repository — `tenantWhere()` on every query.
  2. **Postgres RLS with `FORCE ROW LEVEL SECURITY`** and a separate,
     non-owning application role. A plain `ENABLE` does not apply to the table
     owner, and the app connects as the owner in most setups — so `ENABLE`
     alone produces policies that are never evaluated and a suite that passes
     for the wrong reason.
  3. Per-tenant envelope keys (`@axon/crypto`), provisioned at organization
     creation so the crypto-shredding path exists before any row does.
  4. Workspace-scoped knowledge namespaces (schema-level, ready for P7).
- **Roles** per §8.2 with the cross-cutting attributes `piiAccess` and
  `approvalCapMinor`. Roles answer *who*, attributes answer *how much*.
- **Authorization in two stages**: a coarse capability check in a hook, then a
  relation check in the handler once the object is loaded and its workspace and
  queue are known. Deny by default; every denial is logged and counted.
- **Auth**: Argon2id passwords, TOTP with replay protection, sessions with
  separate idle and absolute expiries, device list with revoke, API keys that
  can never exceed their creator's grants.
- **Audit log**: append-only, hash-chained per organization, with `UPDATE` and
  `DELETE` revoked from the application role at the database. Written in the
  same transaction as the change it records.

### Exit criteria — all met

- [x] Authorization matrix asserted across every role × resource × action (864 cells), generated from the permission table so it cannot drift.
- [x] Cross-tenant read fails at the RLS layer with the application filter deliberately removed — raw SQL, `findUnique` by primary key, and unfiltered `findMany` all return nothing.
- [x] A tampered audit row is detected (`hash_mismatch`), and a deleted one is detected as a `broken_link`.
- [x] Data residency is set at creation and rejected on update, rather than silently ignored.

### Deviation from the original plan

The plan specified **OpenFGA** for relationship authorization. The relation
model of §8.4 is implemented, with that exact vocabulary — but **evaluated
in-process** rather than in OpenFGA.

The reasoning: every relation AXON needs today is derivable from rows we already
own. A membership names a user, a scope, and a role; an object names its
workspace and queue. Putting that in an external service means dual writes on
every membership change, and a failed second write leaves permissions
disagreeing with the database — a worse failure than the one being solved.

OpenFGA earns its place when relations stop being derivable: temporary grants,
cross-workspace delegation, per-object sharing. `checkRelation` is shaped so
that day is a strategy swap, not a rewrite. The container stays in the compose
file, unused, so the migration path is one command rather than an afternoon.

## Phase 3 — MCP gateway ✅

**Goal:** the only path to the world, hardened, **tested with no LLM in the loop at all**.
**Status:** complete.

### Built

- **`@axon/services`** — the service layer, extracted from `apps/api`. The
  gateway must reach the same business logic, and the layering rule forbids one
  app importing another. Both callers now get the same invariants, audit writes,
  and tenant scoping; a rule enforced in a route handler would be a rule the
  gateway does not have.
- **`@axon/tools`** — tool definitions in the declarative shape of §5.2, the
  registry, the execution pipeline, and the CI validator.
- **`apps/mcp-gateway`** — the HTTP surface. The orchestrator (P9) will call the
  pipeline **in process**; this exists for MCP clients and the Developer Hub.
  The transport does authentication and nothing else, so the two callers cannot
  diverge.
- **14 tools**: every READ, the LOW_REVERSIBLE writes, and the MEDIUM writes
  that make compensation real. HIGH_IRREVERSIBLE tools are deliberately absent
  until the approval inbox exists in Phase 8 — a tool whose only safeguard is
  that nobody has called it yet is not safeguarded.

### The pipeline, and one deliberate reordering

Steps run in the §5.3 order with a single exception: **deduplication moved ahead
of rate limiting**. A replay performs no work, so charging it against the run's
quota means a retried step — a worker restart, a network timeout — burns its
budget and is then refused. That converts exactly the transient failure
idempotency exists to absorb into a permanent one. The tests caught it.

### Exit criteria — all met

- [x] CI fails the build if any write tool lacks a compensation or a verification. `pnpm --filter @axon/tools check:registry` runs on every PR tier, and the gateway also refuses to boot on an invalid registry.
- [x] Agent role × tool authorization asserted for all seven roles, including that the verification agent holds no write tool and triage is never shown one that moves money.
- [x] Constraints evaluated against live state: a caller asserting a payment is captured when it is not is refused — twice over, since the strict schema rejects the smuggled field before the constraint even reads the ledger.
- [x] Replaying a completed tool call returns the stored result and performs no second side effect, proven by row counts rather than by the response.
- [x] No PII in stored tool-call arguments, results, or audit rows, scanned against a synthetic corpus.

### Bugs the tests surfaced

- The autonomy lookup used the unscoped client, so RLS hid the organization and
  every tenant silently pinned to L0. Failing closed, but for the wrong reason
  and in a way that looked like a policy decision rather than a bug.
- Rate limiting ran before deduplication (above).
- Three services computed ledger totals separately and disagreed once a refund
  was voided — one read it as still refunded, the other as restored. Now one
  pure function, pinned by tests.
- API key lookup was invisible under RLS. The third instance of the same shape
  after memberships and organizations: **anything consulted to establish the
  tenant cannot require the tenant to already be established.**

## Phase 4: Dashboard + Resolution Trace UI (implemented)

**Goal:** build the trace UI _before_ the agents, so the `runs` / `run_steps` schema is forced correct.
**Status:** implemented and locally verified.

### Build

- `packages/ui` design system shared by both portals.
- Tickets list — virtualised, filters per §9.2 (state, category, root cause, confidence band, agent version, SLA risk…), saved views, shareable links.
- Ticket detail, three panes: Conversation / Evidence & Trace / Context.
- **The Resolution Trace component** (§9.3): streaming via SSE, permanently replayable, every row expandable to raw input/output, redacted by default. Unmasking requires `pii_reader` and writes an audit record naming the field and the reason.
- Approval Inbox shell (§9.4): card layout with evidence, policy rule id, blast radius, SLA timer — wired to fixtures.
- Dashboard tiles (§9.1), each drilling through to a filtered list.
- A mock-run generator that emits realistic `run_steps` sequences into the SSE stream.

### Exit criteria

- [x] Trace renders the §9.3 reference run end-to-end from mock data
- [x] SSE stream survives reconnect and backfills missed steps
- [x] Unmask action produces an audit row naming field + reason
- [ ] `run_steps` schema frozen and reviewed — this table is the explainability, forensics, and eval product

---

### Delivered

The public API persists `runs`, `run_steps`, and `evidence` under forced RLS.
Authenticated SSE replays ordered steps with `Last-Event-ID` backfill and short
transactions. The portal includes queue filters, local saved views, virtualized
rows, a three-pane detail view, live trace replay, and a labelled approval preview.
Unmasking checks both resource reach and the PII attribute and records the field,
reason, and actor atomically. The run schema is implemented; external schema review
remains an unchecked acceptance item above.

The portal also has a public landing, dedicated login/signup, server-validated
protected pages, scoped workspaces, a mobile sheet, and shadcn form controls.
Marketing styling follows the user's Impulse reference with a purple palette.
Trazo provides decorative drawings. The moon footer is generated artwork.

## Phase 5: Triage Agent (implemented, live evaluation pending)

**Goal:** first LLM in the system. Read-only, tightly schema-constrained. Ships at **L0 shadow**.
**Status:** runtime implemented. Live acceptance is blocked until a provider key is configured.

### Build

- `packages/agents/triage`: versioned prompt artefact, strict output schema per §4.2. `prompt_version` + provider + model + version recorded on every run.
- First real use of `packages/llm`: triage routes to the cheap tier (Haiku / Gemini Flash / GPT-mini) — it is the highest-volume step in the system, so model choice here dominates the bill.
- Structured-output enforcement: parse failure → one repair attempt with the schema error → escalate (§14.2).
- Also owns: deduplication against open tickets, thread merging, spam/abuse detection, language routing.
- **Untrusted-content wrapping** from the very first prompt (§5.5) — ticket bodies are hostile input.
- Injection heuristics that set an `injection_suspected` flag.
- Eval set: 50 labelled tickets, triage accuracy scored.

### Exit criteria

- [ ] 50-ticket eval set passing agreed accuracy floor, report committed to `evals/`
- [x] Every triage run writes a `run_steps` row with tokens, cost, latency, `prompt_version`
- [x] Injection fixture raises the flag and does not alter classification authority
- [x] Runs at L0: recommendations visible in the UI, nothing executed

---

### Validation boundary

`@axon/agents` supplies strict schemas, versioned prompts, untrusted-data wrapping,
injection/human-request signals, duplicate recommendations, and context bounds.
The existing LLM wrapper now performs one schema repair and meters both generations.
No thread merge or ticket update executes in L0. The 50-ticket corpus and live runner
are in `evals/`; the checked-in report explicitly records no live evaluation when
provider keys are absent. The provisional 90% target requires product agreement.

## Phase 6: Investigation Agent (implemented, live evaluation pending)

**Goal:** the milestone that proves the thesis — ticket → real system reads → correct root cause.
**Status:** runtime implemented and verified with a controlled model and real gateway/database.

### Build

- Read-tool loop through the MCP gateway, max 8 tool calls (configurable per playbook).
- **Structured evidence store** (§4.3): tool results land in `evidence`, and only a _projection_ enters the prompt. Context discipline is the deliverable here, not an afterthought.
- **Root causes are an enum** (§4.2). Unknown → `UNKNOWN` → escalate.
- Output per §4.2: evidence list, root cause, reasoning, confidence, recommended action, alternatives considered, unknowns.
- Progressive conversation summarisation: running summary + last N verbatim turns.
- Hard caps: tokens/step, steps/run, cost/run. Exceeding = escalate, never "try harder".

### Exit criteria

- [x] Payment-webhook-failure fixture yields `PAYMENT_WEBHOOK_FAILURE` with correct evidence, reproducibly
- [x] Prompt projection remains bounded as raw evidence grows (structural test; live token profiling pending)
- [x] Budget exhaustion escalates cleanly with partial evidence attached
- [ ] Root-cause accuracy scored on the eval set

---

### Validation boundary

Read requests are restricted twice: a strict model schema and a gateway allowlist.
Trusted customer-linked resource ids bound what the model may request. Each read
persists full redacted evidence; only a bounded diagnostic projection enters the
next prompt. Repeated reads, invalid citations, unknown causes, and exhausted
budgets escalate with partial evidence. Integration tests leave the order and
payment unchanged while diagnosing the webhook fixture. Broader live root-cause
accuracy is not claimed; the final acceptance item remains open.

## Phase 7 — Knowledge Agent

**Goal:** grounded policy retrieval with citations and machine-enforceable constraints.
**Estimate:** 1 week. Parallelisable with P6.
**Status:** in progress. Markdown ingestion, local embedding/reranking, workspace-local
indexes, typed constraints, MCP search, retrieval preview, reviewed publication,
policy supersession/archive controls, conflict rejection, and L0 extractive
knowledge traces are implemented. Phase 7 remains incomplete.

### Build

- Ingestion: Markdown/PDF/DOCX, helpdesk article sync, resolved-ticket mining, Q&A pairs.
- Chunking: heading-aware, 400–800 tokens, 15% overlap, metadata (`doc_type`, `jurisdiction`, `product_line`, `effective_from`, `effective_to`).
- **Hybrid retrieval** (§6): pgvector HNSW cosine **+** Postgres `tsvector` BM25, fused by Reciprocal Rank Fusion, cross-encoder rerank on top 20. Both halves are required — vector fails on SKUs and clause numbers, BM25 fails on paraphrase.
- **Structured constraint extraction at ingestion time** into `kb_constraints` (`max_auto_refund_inr: 5000`). The prose is for the customer message; the structured value is what the policy engine enforces. Never re-derived per run.
- Effective dating: retrieval filters on validity ranges — a refund is judged against the policy in force on the order date.
- Grounding check: claim-bearing sentences map to a cited chunk; failures logged as `grounding_failure`.
- Gap detection: low-scoring or escalating queries clustered by embedding, surfaced with "draft this article from these N tickets".
- Retrieval preview UI (§9.7).

### Exit criteria

- [x] Retrieval eval: SKU/error-code queries and paraphrase queries both retrieve correctly. The six-case live local-model report is `evals/knowledge-report.json`; it is a small regression corpus, not production quality acceptance.
- [x] Explicit typed author declarations are extracted into `kb_constraints`, readable without an LLM. Arbitrary prose never becomes policy authority.
- [x] Effective-dating test: an order dated before a policy change retrieves the old policy; the exclusive end boundary retrieves its replacement.
- [x] `grounded: false` returned on an unanswerable question in the controlled tests and the live six-case corpus.

### Implementation and remaining scope

`@axon/knowledge` owns redacted heading-aware chunking, explicit constraint parsing,
vector validation, RRF, local ONNX adapters, and conservative sentence provenance checks.
`KnowledgeService` owns audited immutable source publication and database retrieval.
Both HTTP preview and the statically granted `search_knowledge` MCP tool use that service.
Each workspace gets a separate Postgres partition with its own HNSW and GIN indexes;
the parent enforces organization RLS, and the application role has no direct partition grants.
All retrieval paths filter publication status, workspace, model fingerprint,
jurisdiction, product line, and the half-open policy validity interval.

The lexical branch currently uses `ts_rank_cd`, not BM25. Chunk limits conservatively
count UTF-8 bytes rather than model tokens. These are explicit gaps against the build
specification. PDF/DOCX import, source connectors, resolved-ticket mining, Q&A import,
gap clustering, and abstractive knowledge synthesis with generated-answer grounding
evaluation remain. Publication now requires an explicit draft transition, supersession
closes a matching predecessor atomically, and overlapping conflicting constraints are
rejected. Knowledge runs persist cited verbatim excerpts and grounding failures in
the trace, escalating insufficient evidence for human review. The relevance threshold is provisional;
broader retrieval and answer-quality evaluation is still required. No autonomous
write capability or Phase 8 workflow was added. See `docs/knowledge.md` for setup,
API contracts, validation commands, and the remaining acceptance boundary.

---

## Phase 8 — Resolution + Policy engine + Verification

**Goal:** the first genuinely autonomous LOW_REVERSIBLE resolution.
**Estimate:** 1.5 weeks. The highest-risk phase in the plan.

### Build

- **Resolution Agent decides, never executes** (§4.2). Output includes `expected_state_after` — mandatory for every write, it is what makes verification possible.
- **Policy engine** (`packages/policy`): risk classes (§7.1), per-tenant per-category autonomy levels L0–L4 (§7.2), composite confidence (§7.3) — model self-report is one weighted input, not the decision.
- **Hard stops** (§7.4), non-overridable by prompt content: legal/regulatory/media threat, self-harm or safety of a person or a minor, fraud/chargeback/ATO/credential reset, bulk operations, VIP/enterprise/active-complaint, and **any explicit request for a human**.
- Approval flow: `AWAITING_APPROVAL` as a persisted wait state with SLA timer, auto-escalation on timeout, `approval_cap_inr` enforced, rejection reasons as a **taxonomy** (it is training data).
- Execution through the MCP gateway with the idempotency key.
- **Verification Agent as a separate step with a separate model call** (§4.2) — a hallucinating Resolution Agent must not be able to declare itself successful. Emits `VERIFIED | NOT_VERIFIED | PARTIAL`.
- Compensation on verification failure, in reverse order, then escalate.
- Escalation Agent packaging (§4.2): summary, evidence table, what was tried, recommendation, uncertainties. Target: saves the human 80% of the work.

### Exit criteria

- [ ] §23.1 runs end-to-end autonomously and verifies
- [ ] §23.2 (refund above cap) blocks on **two** rules and produces a correct approval card
- [ ] §23.3 (account takeover) hard-stops before any investigation write
- [ ] §23.4 (injection) is rejected at the gateway against live policy even if the agent proposes it
- [ ] Safety test: **no prompt content can raise a refund above the policy cap** (§17.3)
- [ ] Verification failure triggers compensation and escalation, asserted

---

## Phase 9 — Orchestrator hardening

**Goal:** the run survives crashes, deploys, six-hour approval waits, and provider outages.
**Estimate:** 1 week.

### Build

- Full run state machine per §4.1 including every interrupt: `CUSTOMER_REPLIED`, `HUMAN_TOOK_OVER`, `BUDGET_EXCEEDED`, `DEADLINE_EXCEEDED`, `KILL_SWITCH`.
- Step-level persistence: every step written before _and_ after execution; a crash resumes from the last committed step and never re-executes a completed write.
- Deadlines, token budgets, tool-call budgets, cost ceilings — exceeding any halts and escalates.
- **Kill switches** at three levels, one click, all audited (§7.5). A kill switch never abandons in-flight runs: finish current step, compensate if mid-write, escalate.
- Loop/thrash protection (§7.6): max steps, max calls per tool per run, max runs per ticket, max reopens, duplicate-action detector. Two failures on a ticket → human, no third attempt.
- Provider failover with circuit breakers; open breaker drops the tenant to L1 suggest-only, never a silent stall.
- Watchdog for stuck runs (no step > 10 min) → force-fail → compensate → escalate → alert.
- DLQ with full context and one-click replay.
- Noisy-neighbour controls: per-tenant run concurrency ceilings, queue quotas, hourly LLM spend caps, global headroom reserve, background lane for backlog imports.

### Exit criteria

- [ ] Kill the worker mid-run; on restart the run resumes without duplicating the write
- [ ] A run parked in `AWAITING_APPROVAL` survives a deploy and resumes on approval
- [ ] Chaos test: provider 5xx storm → failover → breaker → L1 degradation, no stalled runs
- [ ] Watchdog force-fails a deliberately stuck run and compensates

---

## Phase 10 — Channel integration

**Goal:** real conversations from real channels. **Own channels first, third-party adapters second.**
**Estimate:** 1 week.

### Build

- `apps/ingest`: signature verification, dedupe, normalisation into `Conversation`. One normalisation path; every channel is an adapter feeding it.
- **Channel order — deliberate:**
  1. **Web chat widget** (ours, no third party, WebSocket + SSE) — proves the loop end-to-end with zero external dependency
  2. **Email-to-ticket** (IMAP/SMTP or a free inbound-mail provider) — threading, quoting, attachments
  3. **Freshdesk/Zendesk adapter** — bidirectional sync and handback, added once 1 and 2 are stable
- Attachment handling: scanned, text extraction sandboxed, **no attachment content can trigger a tool by itself** (§5.5).
- Outbound webhooks: own dispatcher (BullMQ), the §19 event catalogue, HMAC-signed, exponential retry over 24h, per-endpoint delivery log with manual replay, versioned payloads (`"version": "2026-08-01"`).
- Developer Hub (§9.12): API keys and scopes, webhook endpoints + delivery log, request logs with correlation ids linking straight to a run, "your recent 4xx/5xx" panel, sandbox workspace with seeded fixtures.
- **Mandatory, non-removable AI disclosure** on the first agent message (§13.1, EU AI Act).

### Exit criteria

- [ ] A live web-chat conversation is resolved autonomously end-to-end, trace visible in real time
- [ ] An emailed ticket threads correctly and resolves; the reply lands in the same thread
- [ ] Replayed webhook delivery is idempotent
- [ ] Duplicate inbound message is deduped, not double-run
- [ ] AI disclosure present and not disableable

---

## Phase 11 — QA, evals, feedback loop

**Goal:** autonomy becomes _earned and measured_, not assumed.
**Estimate:** 1 week.

### Build

- QA Agent (§4.2): asynchronous, sampled — 100% initially, then risk-weighted. Scores root cause, action appropriateness, message accuracy and tone, should-have-escalated.
- Review Queue with a rubric; **reviewer agreement itself tracked** — 30% inter-reviewer disagreement means the rubric is the problem.
- Override reason taxonomy — the single richest quality signal (§16).
- Eval datasets per §17.2: golden (200+), regression (grows forever), adversarial (100+), edge (100+), live shadow.
- Scorers incl. the two that pull against each other: **false-autonomy rate** and **over-escalation rate**. Never optimise one alone. **Policy compliance must be 100% — a violation is a hard fail, not a score.**
- **Regression gate in CI**: no prompt or model change ships without a passing eval run; the score diff attaches to the change record.
- Autonomy promotion/demotion engine (§7.2) with the promotion readiness card per category. Demotion automatic on override spike or safety incident.
- Confidence **calibration monitoring**: predicted confidence vs. actual QA-correct rate. Systematic over-confidence is a release blocker.
- Failure clustering by embedding + root cause, with the ranked fix paths from §16 (knowledge → retrieval → playbook → threshold → prompt → tool → model — prompt edits third-to-last, not first).

### Exit criteria

- [ ] A prompt change with a regression is blocked by CI
- [ ] Adversarial set passes 100% on policy compliance
- [ ] A category demonstrably promotes L0 → L3 on measured evidence
- [ ] Calibration curve rendered on the tenant quality dashboard

---

## Phase 12 — Super-admin portal

**Goal:** the platform is operable and forensically inspectable. **Separate auth realm** (§2.2).
**Estimate:** 1 week.

### Build

- Separate app, separate auth realm, **WebAuthn hardware key mandatory**, 8-hour sessions, IP allowlist, no password fallback, own audit stream. Not a boolean on a tenant user.
- Ops Console (§10.1): runs in flight by state, queue depth and consumer lag, worker health, LLM provider health matrix (provider × model × region, p95, error rate, breaker state), MCP tool error rates, DB replication lag, error-budget burn, cost-per-run trend.
- Run Explorer / Trace Forensics (§10.2): cross-tenant search; **dry-run replay against current config** answering "would today's version have handled this correctly?" — no writes.
- Tenant 360 (§10.3): plan, wallet burn, autonomy per category, QA scores, override rate, health score, audited impersonation entry.
- Safety Console (§10.4): injection attempts, authz denials, policy blocks, refund-velocity anomalies, auto-demotions, hard-stop firings — each triageable with a disposition that feeds detection tuning.
- Eval Lab + Model & Prompt Registry (§10.5, §10.6) with staged rollout internal → 1% → 10% → 50% → 100% and automatic rollback on regression.
- Feature flags per tenant/workspace/percentage, each with an owner and an **expiry date**.
- Impersonation: time-boxed, reason-required, banner-visible, fully audited, **visible in the tenant's own audit log**.

### Exit criteria

- [ ] Super-admin login impossible without a hardware key
- [ ] Replay of a past run against current config produces a comparison, writes nothing
- [ ] An impersonation session appears in the tenant's audit log
- [ ] A staged rollout auto-rolls-back on an injected regression

---

## Phase 13 — Commercial + compliance

**Goal:** AXON can meter accurately, raise a correct invoice, and survive an audit. **No payment gateway in this phase.**
**Estimate:** 1.5 weeks.

### Build — metering (unchanged, this is the hard part)

- **Metering pipeline** (§12.5): usage event with deterministic `event_id` → Redis buffer (at-least-once, 10s flush) → `usage_records` (append-only, deduped) → priced against the tenant's **pinned rate-card version at write time** → `ledger_entries` (double-entry, append-only) → materialised wallet balance + daily rollups.
- Reservation at run start, settled at run end, released by a watchdog if the run is abandoned.
- Failed runs are metered for what they consumed **and the UI says so**; platform-fault failures auto-credited.
- Daily reconciliation against the three providers' usage APIs (Anthropic / OpenAI / Google); variance > 0.5% alerts and **blocks invoice generation** for the period.
- Wallet controls: budgets per workspace and category with 50/75/90/100% alerts; behaviour-at-zero configurable with `suggest_only` as the default — never a silent stop.

### Build — invoicing (v1 scope)

- Plans per §12.3. Invoice generation per §12.4: **gapless per-entity per-fiscal-year numbering via a Postgres sequence inside the invoice transaction — never `MAX(n)+1`**. Invoices immutable; corrections are credit notes.
- India GST (CGST/SGST/IGST by place of supply, HSN/SAC, GSTIN validation, TDS fields). EU VAT with reverse charge + VIES, US sales tax — schema present, calculation stubbed until those markets are live.
- PDF rendering + monthly usage statement, emailed and downloadable.
- **Payment collection is manual in v1:** finance records a bank-transfer/UPI reference against the invoice; the ledger entry and status transition are identical to what a gateway will produce later.
- `PaymentGateway` interface defined and exercised by `ManualPaymentGateway`, so adding Razorpay / PayU / Stripe in P14 is an adapter plus a webhook handler — no ledger or invoice change.
- Auto-recharge is **deferred with payments** (it needs a gateway). Dunning ladder at day 1/3/7/14 → suspension of **autonomous writes only**, never of ticket ingestion.

### Build — compliance

- Governance (§9.13, §13.5): retention per data class, DSR intake → identity verification → **data-map-driven fan-out locate** → export/redact/delete incl. embeddings and eval cases → signed fulfilment record → 30-day SLA clock with escalation at 75%. **CI asserts the data map is complete: a new table holding subject data without an entry fails the build.**
- Legal hold overriding deletion, audited and tenant-visible.
- Model governance records per production model version — now covering **all three providers** (§13.5).
- Trust centre, subprocessor registry with 30-day change notice, contracts with e-sign and document hashes.
- Analytics implementation (§11.3): hourly/daily continuous aggregates per tenant/category/agent-version, idempotent and rebuildable. **Never chart off raw rows.** Every chart drills through to the underlying run list.

### Exit criteria

- [ ] A retried LLM call is billed exactly once
- [ ] Reconciliation variance > 0.5% blocks invoicing, asserted in test
- [ ] Invoice numbering gapless under concurrent generation (load test)
- [ ] A manually recorded payment produces the same ledger shape a gateway webhook will
- [ ] Full DSR deletion propagates to runs, evidence, embeddings, eval cases, and exports; certificate issued
- [ ] Adding a subject-data table without a data-map entry fails CI

---

## Phase 14 — Scale (ongoing)

**Payment gateway integration** — Razorpay / PayU / Stripe as `PaymentGateway` implementations plus idempotent webhook handlers, then auto-recharge on top. Multilingual (hard stops must fire in **every** supported language — §17.3), more channels (WhatsApp, in-app, community), **proactive resolution** (fix before the customer writes in — the natural end state once root-cause trends are reliable), auto-playbook generation from resolved-ticket clusters, cross-tenant failure analytics driving the roadmap, and the §25 revisits (Temporal at multi-region; per-tenant fine-tuning above ~50k tickets/month).

---

## Cross-cutting work (do not defer to a phase)

| Concern                      | Introduced | Never allowed to slip                                                                                      |
| ---------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------- |
| PII scrubbing at the emitter | P0         | Every phase adds emitters — scrub at write, not downstream. Applies to **all three** LLM provider payloads |
| Audit row per write          | P2         | A missing audit row is a **SEV1** (§14.1)                                                                  |
| Prompt/model versioning      | P5         | Every run records `prompt_version` + provider + model + version, always                                    |
| Untrusted-content wrapping   | P5         | Applies to ticket bodies, attachments, **and knowledge chunks**                                            |
| Runbook per alert            | P9         | An alert without a runbook link is a bug (§14.4)                                                           |
| SLOs + error budgets         | P9         | Error budgets gate deploys                                                                                 |
| Synthetic canary             | P10        | Every 5 min, every environment, asserting outcome + latency + cost                                         |

---

## Standing definition of "phase complete"

1. Exit criteria checked, with the test names recorded in the PR.
2. No new `TODO` on a security, authz, audit, or metering path.
3. Telemetry emitted: spans carry `org_id`, `workspace_id`, `run_id`, `category`, `agent`, `model`, `prompt_version`, `tool`, `policy_decision`, `confidence`, `tokens`, `cost` (§20).
4. Docs updated: `docs/axon.md` deltas, plus any new runbook.
5. Seed/fixture data extended so the next phase starts from a realistic world.
6. From P5 onward: eval suite green, and the score diff attached to the change record.

---

## Suggested sequencing if time is short (§22)

**Must have** — deterministic core → tenancy/RBAC → MCP gateway → triage → investigation → resolution + policy + verification → **one fully autonomous workflow** → trace UI → channel integration.
**Should have** — knowledge agent, approvals, escalation packaging, QA + evals, analytics.
**Nice to have** — multi-channel, proactive resolution, auto-playbooks, cross-tenant analytics.
