# Axon interview brief

## The 30-second explanation

I built Axon so a business can add a support bot without giving an AI agent
permission to modify customer accounts. A workspace owner publishes a policy,
configures a bot, and tests it in the Playground. Their backend makes one
authenticated request to Axon. If Axon can verify an answer against the active
policy, it returns the exact passage and its citation. Otherwise it hands the
question back to the business’s support team.

## Walk through one request

1. **Onboard:** Sign up into an isolated L0 workspace. Create a draft FAQ, index
   its Markdown sections locally, review it, and publish a version.
2. **Configure:** Create a bot that pins this version and choose a reply style.
   Playground goes through the same answer service but records the test source.
3. **Integrate:** The business backend authenticates the user. Its Axon key maps
   to one bot and workspace. It sends opaque customer/thread IDs, the question,
   and a request UUID. On retries it sends the same payload and UUID.
4. **Retrieve:** The API uses the pinned customer-safe policy, effective time
   and workspace scope. It combines lexical and vector candidates, reranks
   them locally, and checks that a complete passage actually answers the question.
5. **Respond or hand off:** Axon rechecks the publication and returns one
   cited passage. It hands off for ambiguous or missing evidence and never
   treats a provider response as authority to make changes.
6. **Observe:** Postgres stores the outcome and usage separately for Integration
   and Playground. The admin sees counts, why Axon handed off, and provider
   tokens when those values were reported.

**Demo script (two minutes):** Publish “Pickup is available at the front desk.”
Show “Pickup?” with its citation. Ask “Is parking available?” to show the
handoff. Make a server call and retry it with the same UUID. Show the single
accepted Integration turn in Usage. Do not claim the handoff created a ticket.

## The architecture choices that matter

| Choice | What to say | Trade-off |
| --- | --- | --- |
| Next.js portal + Fastify API | UI and external customer integration have different auth boundaries. The portal uses an HttpOnly session through a same-origin proxy; the public chat endpoint is server-to-server. | Two processes to host and observe. |
| Postgres + pgvector | Policies, source metadata, audit and usage are durable. SQL filters enforce scope before candidate selection. An application role subject to RLS backs up tenant-aware queries. | Model/extension provisioning, policy publication, backups and migrations need operational care. |
| Local ONNX embeddings and reranker | MiniLM models keep policy and query retrieval local. Citation validation and conservative refusal are separate from relevance scoring. | CPU, memory and cold-start costs; rules deliberately hand off on ambiguous wording. A high score is not a proof of entailment. |
| Per-bot scoped key and one active credential | The business uses a server-held key, not an operator password or tenant ID supplied by a customer. The key is shown once, stored as a digest, and can be revoked. | Rotating with one active key needs coordination; overlapping key rotation is a future improvement. |
| Persist-before-retry semantics | The database checks previously accepted results by bot, source, customer/thread namespace and request ID. Same logical request replays the result; changed text conflicts. | Per-bot transaction serialization makes behavior easier to reason about but throttles concurrency. A busy bot can return 429. |
| Meter what actually happened | Record attempts and reported input/output tokens when available. Local calls use no hosted tokens; missing fields are not treated as zero. | Usage estimates are not actual invoices; no payment flow is implemented. |

## Questions you’re likely to get

**Why not let a model write the whole answer?**

For support policy, a confidently wrong answer is worse than a handoff. I scoped
the MVP to evidence that the bot can quote and attribute. The model is not the
authority for business rules. The trade-off is lower coverage; I'd measure
coverage and unsupported-answer rate separately before expanding generation.

**What prevents cross-tenant leakage?**

The server gets the tenant and bot from trusted credentials and checks workspace
access. Database queries carry organization/workspace scope, and the app
connects with an RLS-constrained role. A public key can only call chat, not the
operator endpoints. I test with two tenants rather than relying on a UI filter.

**What if the app retried after a timeout?**

Reuse the same message UUID and payload. A stored response replays without
incrementing accepted traffic. Different text with that same key conflicts. A
lock protects concurrent processing; a 429 tells the client to wait and retry
with the same UUID. This isn't a claim that every distributed side effect is
exactly-once, and the bot has no customer write side effects.

**What does the Playground prove?**

It exercises saved bot settings, evidence matching, the response and usage
without exposing the integration key. A separate server smoke test proves the
key, API contract, replay and revocation path. Neither proves live hosted-model
quality or customer workload capacity.

**What is the difference between bots and shadow investigations?**

A bot replies to a customer app using published policy. The shadow investigation
surface helps a support operator inspect synthetic order/payment evidence and
suggest the next human action. They share workspace and safety boundaries, not
a promise that the public bot can access any business’s real orders.

**How would you add an actual order-status integration?**

I’d add one typed read-only connector for a fixed business endpoint. The merchant
authenticates the customer and binds the subject on its backend. The connector
authorizes the order before reading and verifies the returned ownership, applies
timeouts and redaction, and reports unavailable vs not found distinctly. I’d
evaluate tenant isolation and mistaken matches before enabling it.

**What would you add before a wider launch?**

Email verification and recovery, monitored backups and restore drills, retention
controls, per-tenant production quotas and capacity tests, key rotation without
downtime, and durable recovery for interrupted runs. Hosted model quality needs
labeled evaluation and an approved account setup. Billing and autonomous actions
would have separate launch gates, not just a UI toggle.

## Evidence you can cite honestly

- A local production-mode API smoke created an isolated business, published its
  FAQ, issued a bot key, returned a citation, replayed once without double counting,
  handed off an unsupported question, checked usage, and revoked the key.
- The project has an OpenAPI contract, Postgres-backed tenant tests, and a
  reproducible private deployment checklist. Do not invent throughput, latency
  percentiles, production customers or savings.
- The fixed Gemini/Groq/OpenAI pilot only receives a synthetic example. Local
  smoke tests do not demonstrate provider performance or hosted production readiness.

## Pointers for a code walkthrough

- Request schema and result: `packages/contracts/src/v1/bots.ts`
- Bot and key API: `apps/api/src/routes/v1/bots.ts`
- Chat orchestration, hold-offs and replay: `apps/api/src/services/bot-chat.ts`
- Knowledge lifecycle: `packages/services/src/knowledge-service.ts`
- Local inference: `packages/knowledge/src/local-models.ts`
- Usage: `apps/api/src/services/bot-usage.ts`
- Runnable smoke test: `apps/api/scripts/smoke-bot.ts`
