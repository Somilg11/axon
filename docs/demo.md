# Portfolio demo

AXON lets a business publish customer support knowledge, test a support bot,
connect a server and review answers and handoffs. All order tools remain read-only.
Hosted models are optional. The local example uses synthetic customer identities.

## Start locally

Use Node 22+, pnpm 11+ and Docker. Keep existing environment values and data.
Verify DATABASE_URL, DIRECT_DATABASE_URL and REDIS_URL point to local development
services before migrations or fixtures. Never reset volumes to start the demo.

From the repository root, install dependencies if needed, then run:

```bash
pnpm db:generate
pnpm --filter @axon/db migrate:deploy
# Only if models/manifest.json and the ONNX weights are absent
pnpm --filter @axon/knowledge models:prepare
# Terminal 1
AXON_BOT_MODE=local AXON_LOCAL_DEMO=1 API_HOST=127.0.0.1 pnpm --filter @axon/api dev
# Terminal 2
pnpm --filter @axon/web exec next dev --hostname 127.0.0.1 --port 3000
```

The default infrastructure compose file is `infra/docker/docker-compose.yml`.
Use `pnpm infra:up` if its local services are stopped. Seed only a fresh demo database
with `pnpm db:seed`. A new business works without the Acme fixtures.

## Try a new business

1. Open [Create account](http://localhost:3000/signup). Use synthetic details.
2. Replay **Take a tour** from Overview, or open **Knowledge**, then **Add policy**. Give the draft a title, a unique source reference,
   and an effective date at or before today. Keep the default IN/store search context.
3. Paste the example below in the policy sheet. Save, open **Review source** and publish the reviewed draft.
4. Open **Bots**, choose **New bot**, name it and choose your published version. Use **Configure** for its settings sheet.
5. Open the bot card. Its sidebar has dedicated **Integration**, **Usage** and **Playground** routes, with **Back to dashboard**. In **Playground**, send **Pickup?**. Expect the exact pickup text with a source
   citation. Ask **Is parking free?**. Expect human review.
6. In **Integration**, confirm your password and issue a server key. Copy it once.
   In another terminal use the hidden prompt, then paste the key and press Enter:

```bash
(cd apps/api && read -rs AXON_INTEGRATION_KEY && export AXON_INTEGRATION_KEY && node --import tsx scripts/diner.ts)
```

```markdown
# Delivery
Delivery takes 30 to 45 minutes. Weather can delay delivery.

# Pickup
Pickup is available at the front desk.
```

Open [Customer example](http://127.0.0.1:3100), ask the same questions, then review
**Usage** in AXON. Integration and Playground traffic have separate attribution.
Stop the customer server with Ctrl+C and revoke its key after testing. Browser code
never receives that key. The sample backend supplies its fixed authenticated diner.

For the seeded Acme owner only, **Where is my order ORD-2005?** exercises the narrow
demo adapter through the tool gateway. New businesses have no synthetic order mapping
and correctly hand off. A real business adapter must resolve the authenticated
customer, authorize each requested order and verify the returned ownership.

## Repeatable check

With the API running, execute:

```bash
pnpm --filter @axon/api demo:smoke
```

This HTTP smoke creates an isolated synthetic business, publishes its own FAQ,
creates a bot, issues a key, checks a cited answer, retries the same UUID without
double counting, checks a handoff and verifies usage. It revokes its key and signs
out in a finally block. The synthetic business and records remain for inspection.
It does not call a model or modify customer orders/payments.

## Running the build elsewhere

Use the [private deployment runbook](deployment.md) for production packaging,
runtime environment, HTTPS, and release checks. Use the [integration guide](integration.md)
for the public chat contract and backend retry behavior.

## Limits

Answers use one complete, short, uniquely matching Markdown section from the selected
published document. Retrieval uses local embeddings and reranking, followed by
conservative English lexical checks and exact excerpt validation. Ambiguity,
missing evidence, long sections and unsupported questions hand off. Multi-turn
context, arbitrary file imports, real helpdesk routing and customer-system writes
are outside this demo. The customer app displays handoff text without creating a
real support ticket.

Provider keys stay on the server. Public/free mode sends only a constant synthetic
example and never real customer data. No live Gemini/Groq check is claimed until
the operator confirms the account tier and eligible model. OpenAI is explicit BYO
only and remains off in this demo. Usage estimates are provider costs, with unknown
values shown as unavailable. There is no checkout, subscription charging or invoice.

## Operator workspace

Overview uses persisted bot turns, with today, 7 or 30 UTC calendar days including today.
The daily line chart has hover/focus values and a readable exact-value table. Answered and handed-off messages partition
accepted traffic. Errors can overlap either outcome, and rate-limited requests
remain outside accepted totals. Playground tests, Integration messages and legacy
unknown-source history have separate labels. Missing token usage and price cards
remain unavailable. Per-bot Usage remains available from each Overview table row.

Overview’s replayable **Take a tour** spotlights real features with Back, Next, Skip,
Escape, Replay and Finish controls. Signup starts it once through a consumed URL flag.
Empty workspaces show real create actions, without inventing a bot or issuing a key.
Legacy `/get-started` links open the tour. Bot identity and section live in the URL,
including `/bots/{id}/integration`, `/usage` and `/playground`. Legacy bot query links redirect.
An active key is shown separately from accepted Integration traffic. Bot creation uses a dialog, longer settings
and policy review use sheets, and Playground stays on the page. The sidebar stays
mounted during navigation, with quiet content-pane skeletons and reduced-motion
support. Public landing content and Axon’s primary purple token are unchanged.


## Private profile and activity

Open the header’s **Account menu** (three dots) and choose **Profile**, including
from a bot’s Integration, Usage or Playground page. `/profile` requires sign-in.
Identity comes only from the signed-in account. The statistics and calendar are
explicitly **workspace** activity, not personal contributions or lifetime totals.
They cover 365 UTC calendar days including today, using accepted persisted bot
messages. Playground tests and local extractive replies count; rate-limited
requests do not. Days with activity is a count, not a streak. No token or cost
values are inferred from these counts.

The in-tree calendar uses Axon’s purple and circular relative-intensity dots,
with a Less/More legend. Hover, focus or tap for the exact date and count. Arrow
keys move days/weeks; Home/End move along the weekday row; Ctrl+Home/End reach
the first/last date. Escape dismisses the tooltip. Its rail scrolls horizontally
without widening the page, starting at the latest week. An empty workspace
shows zeros and an explicit no-activity message. The interaction reference was
[GitHub Map](https://akoder.xyz/components/github-map); no vendor code or new
dependency was copied.

`GET /v1/auth/profile` returns only the authenticated user’s id, name and email.
`GET /v1/bots/activity?days=365` uses the existing operator permission and tenant
gates and returns bounded daily counts only, with no customer/message records.
No schema or usage-ledger changes are required. The account menu’s Sign out uses
the existing session-ending action.

## Optional payment investigation demo

On an already seeded, synthetic Acme database with the local models installed,
index the seeded policy once, then start the API in local demo mode:

```sh
(cd apps/api && AXON_LOCAL_DEMO=1 node --env-file=../../.env --import tsx scripts/index-demo.ts)
AXON_BOT_MODE=local AXON_LOCAL_DEMO=1 API_HOST=127.0.0.1 pnpm --filter @axon/api dev
```

Sign in as the synthetic owner shown on the local login page. From **Conversations**,
compare the captured-payment/failed-webhook case with the case that has missing
delivery evidence. The run view shows verified facts, any available policy excerpt,
and what a human should check next. The demo fixture is not a hosted model or
an autonomous repair. Outside the fixture scope, general shadow investigations
may need separate provider configuration. Do not use real orders in this demo.

### Optional hosted-provider experiments

Leave `AXON_BOT_MODE` empty for local extractive answers. If you have verified
the account plan and want to experiment, `AXON_BOT_MODE=public` enables the
fixed synthetic delivery example only. It tries Gemini using
`AXON_BOT_GEMINI_KEY` (or `GEMINI_API_KEY` / `GOOGLE_GENERATIVE_AI_API_KEY`),
with Groq eligible for transient failures or quota using `AXON_BOT_GROQ_KEY`
(or `GROQ_API_KEY`). `AXON_BOT_MODE=openai` with `AXON_BOT_OPENAI_KEY` is
explicit BYO and can incur charges; it is not a free fallback. Override model IDs
with `AXON_BOT_GEMINI_MODEL`, `AXON_BOT_GROQ_MODEL` or `AXON_BOT_OPENAI_MODEL`.
These experiments do not send real customer data or make any claims about live
provider performance. Keep provider secrets on the API server.
