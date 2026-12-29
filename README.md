<div align="center">

# Axon

**Customer support answers your app can cite.**

Publish your policies, test a bot, and connect it to your product from your backend.

[Try the demo](docs/demo.md) · [Connect your app](docs/integration.md) · [Deploy privately](docs/deployment.md) · [Direction](docs/direction.md)

</div>

Axon is a self-hosted support bot platform for product teams. When a customer asks
a question in your app, your server sends it to Axon. The bot returns an answer
grounded in an approved policy, or asks your team to take over when it cannot
verify the answer. Your app stays in charge of authentication and human routing.

## Product walkthrough

Screenshots use synthetic data from a local Axon workspace.

![Axon landing page with a sample question box above a cross-stitched violet valley](docs/screenshots/landing.webp)

**Publish a policy → create a bot → test it → connect your backend → review traffic.**

1. **Publish knowledge.** Create a Markdown FAQ, review it, and publish a version.
   A bot uses one selected policy version, not the workspace’s entire knowledge base.
2. **Create and test a bot.** Pick that version, configure the reply style, and try
   both a supported and an unsupported question in the Playground. Tests use the
   saved settings without an integration key.
3. **Connect your app.** Issue a one-time server key and follow the in-app guide.
   Your backend authenticates the customer, supplies the thread and message IDs,
   and calls `POST /v1/chat`. The Node.js and cURL examples never include the key.
4. **Render the outcome.** Show the answer and source excerpt, or route a handoff
   through your own support team. Retry with the same request ID to avoid duplicate
   accepted messages. Axon does not open a helpdesk ticket or change an order.
5. **Review activity.** Overview and per-bot Usage separate Playground tests from
   integration traffic and show outcomes, latency, and provider usage when available.

### Playground

Ask what your customers would ask before connecting anything. Every answer is saved
with its outcome, next to integration traffic. Below, a delivery question gets the
published policy with its source, and an unknown order goes to human review. Both are
synthetic examples.

![Saved conversations showing a cited delivery answer and a human-review handoff](docs/screenshots/playground.webp)

### Integration

Issue or revoke a bot-scoped key, copy a server-side request, and verify that accepted
traffic appears in Usage.

![Bot Integration page with key controls, endpoint, and Node.js and cURL examples](docs/screenshots/integration.webp)

### Workspace overview

See message volume, answers, handoffs and errors over time. A replayable guide
points new operators to each control. The workspace has a light and a dark theme.

![Workspace overview with outcome metrics, the answered and handed-off split, and daily activity](docs/screenshots/overview.webp)

![The same overview in the dark theme](docs/screenshots/overview-dark.webp)

<details>
<summary>More screens: bots, knowledge, usage, conversations, run history and profile</summary>

**Bots.** Open a bot to reach its own Integration, Usage and Playground pages.
![Bot list with two synthetic support bots linked to a published policy](docs/screenshots/bots.webp)

**Knowledge.** Review, publish and archive versioned customer-facing policies.
![Knowledge workspace listing published synthetic policies](docs/screenshots/knowledge.webp)

**Usage.** Inspect daily outcomes, integration versus test traffic, and request history.
Unknown token totals or costs are shown as unavailable, not estimated as zero.
![Bot usage with outcomes and test traffic](docs/screenshots/usage.webp)

**Conversations.** Search, filter, save views and page through the support queue.
![Conversations queue with filter and pagination controls](docs/screenshots/conversations.webp)

**Run history.** Open a shadow run to inspect its evidence and recommendation.
Shadow mode does not carry out customer actions.
![Run history list and navigation controls](docs/screenshots/run-history.webp)

**Profile.** View workspace activity over time in a calendar heatmap.
![Signed-in profile and workspace activity heatmap](docs/screenshots/profile.webp)

</details>

## Run locally

Requires Node.js 22+, the pnpm version pinned in `package.json`, and Docker.
Use local database and Redis URLs. This setup does not need a paid API key.

```sh
pnpm install --frozen-lockfile
test -f .env || cp .env.example .env
pnpm infra:up
pnpm db:generate
pnpm --filter @axon/db migrate:deploy
pnpm --filter @axon/knowledge models:prepare
```

Start the two services in separate terminals:

```sh
# Terminal 1
AXON_BOT_MODE=local API_HOST=127.0.0.1 pnpm --filter @axon/api dev

# Terminal 2
pnpm --filter @axon/web exec next dev --hostname 127.0.0.1 --port 3000
```

1. [Create a local account](http://localhost:3000/signup) with synthetic details.
2. In **Knowledge**, create and publish a short customer-facing FAQ.
3. In **Bots**, create a bot linked to that version. Ask a question in **Playground**.
4. Use **Integration** to issue a key, then follow the [backend integration guide](docs/integration.md).

[The guided demo](docs/demo.md) includes a runnable customer app and sample policy.
The fresh-account flow does not require database fixtures. Never seed a hosted database.

## Deploy

`infra/production` runs a private pilot on one host with Docker and automatic HTTPS.
Use the [deployment runbook](docs/deployment.md) for that, or to run both services yourself, configure Postgres/pgvector and Redis, and check a private pilot.
Keep credentials server-side and use the restricted database role for requests.

The current release is **read-only**. Local retrieval works without hosted inference.
Gemini, Groq, and OpenAI are optional synthetic pilots, not unrestricted customer-data
providers. Open signup, commercial billing, real order/helpdesk adapters, and
automated actions are outside the private pilot.

## Develop and verify

Axon uses Next.js, Fastify, TypeScript, PostgreSQL/pgvector, Redis, and local ONNX
models. The bot path separates knowledge retrieval, evidence verification, and
the customer-facing reply. Read the [architecture](docs/architecture.md),
[knowledge lifecycle](docs/knowledge.md), and [OpenAPI contract](packages/contracts/generated/openapi.json).

```sh
pnpm verify
pnpm build
pnpm --filter @axon/contracts check:drift
# With the API running on local, synthetic infrastructure:
pnpm --filter @axon/api demo:smoke
```

Run integration tests against a disposable database with both the migration-owner
and restricted application connections configured. Do not point tests at production.

## License

Proprietary. All rights reserved. Decorative SVGs use
[Trazo](https://trazo.akoder.xyz/) under the MIT license; see
[the included attribution](apps/web/public/credits/Trazo-LICENSE.txt). Geist Mono,
Archivo and Instrument Serif use the SIL Open Font License
([Geist Mono](apps/web/public/credits/Geist-Mono-OFL.txt),
[Archivo](apps/web/public/credits/Archivo-OFL.txt),
[Instrument Serif](apps/web/public/credits/Instrument-Serif-OFL.txt)).
