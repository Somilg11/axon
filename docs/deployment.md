# Deploy Axon’s read-only support bot

## Quick path: one host with Docker

`infra/production` runs the whole pilot behind Caddy, which obtains the certificates.
Point both DNS names at the host, then from the repository root:

```sh
cp infra/production/env.example infra/production/.env   # fill in every value
docker compose -f infra/production/docker-compose.yml up -d --build --wait
```

This applies migrations before the API starts, gives the database application role
its own password, and publishes only the portal and `POST /v1/chat`. To create the
first workspace, set `AXON_SIGNUP_ENABLED=true`, run `up -d` again, sign up, then set
it back to `false` and repeat. Continue with [Gate the rollout](#3-gate-the-rollout).

It is a single host: a restart is a short outage, and **backups are yours to schedule**.
Dump the database with `docker compose -f infra/production/docker-compose.yml exec -T
postgres pg_dump -U axon -Fc axon`, and store `MASTER_ENCRYPTION_KEY` separately.

The rest of this page describes the same topology without Docker.

## What production refuses

With `NODE_ENV=production` the API:

- will not start with the secrets or database password published in this repository,
  or without the local retrieval models;
- rejects signup unless `AXON_SIGNUP_ENABLED=true` (set the web service to match);
- answers 404 on `/metrics` unless `METRICS_TOKEN` is set and sent as a bearer token;
- believes `X-Forwarded-For` only from peers in `TRUST_PROXY`, which defaults to
  `loopback`. Set it to your proxy and web service addresses if they are on other
  hosts, or all portal users will share one login limit.

The smallest release runs **Next.js and Fastify as two Node services**, with PostgreSQL + pgvector, Redis, and the local retrieval models. The web service holds the authenticated workspace UI. Your application’s backend sends authenticated requests to Fastify’s `POST /v1/chat`. This is a read-only pilot, not a payment or refund processor. The Playground tests the same bot without exposing its integration key.

## 1. Provision and build

Use the repository root on a Node 22+ host with the version of pnpm in `package.json`. Build with development dependencies installed; keep the workspace dependencies available when starting the services. Do not deploy the development Docker Compose stack as-is.

```sh
pnpm install --frozen-lockfile
pnpm db:generate
pnpm --filter @axon/knowledge models:prepare
pnpm build
```

Provision a **fresh PostgreSQL database with pgvector** and a private Redis instance. Run `pnpm --filter @axon/db exec prisma migrate deploy` as a one-shot release task with the migration owner's `DIRECT_DATABASE_URL` and the corresponding application `DATABASE_URL` injected. The migration role must be able to install the required extensions and provision the `axon_app` role. Pre-provision that role with a strong random credential or rotate the migration's development default **before exposing the service**. The API must connect as `axon_app`, never as the migration owner or any role that bypasses RLS. Back up an existing database before applying migrations. Do not seed demo data on a hosted database.

## 2. Run behind HTTPS

Example topology: one host, two HTTPS names, with the raw listener ports bound to loopback. Set env values in your service manager, not in a committed file. Replace example hostnames and all credential placeholders.

| Process | Runtime environment |
| --- | --- |
| API | `NODE_ENV=production`, `API_HOST=127.0.0.1`, `API_PORT=4000`, `DATABASE_URL` (app role), `REDIS_URL`, `MASTER_ENCRYPTION_KEY` (32 random bytes, base64), `SESSION_SECRET` (random, at least 32 characters), `AXON_KNOWLEDGE_MODEL_PATH` (absolute path to the prepared models), `CORS_ORIGINS=https://axon.example.com`, `OTEL_ENABLED=false` unless a collector is configured. |
| Web | `AXON_API_URL=http://127.0.0.1:4000`, `AXON_WEB_ORIGIN=https://axon.example.com`, `AXON_PUBLIC_API_URL=https://api.axon.example.com`. No database, Redis, or provider credentials. |

```sh
# Separate supervised processes, both started from the repo root:
pnpm --filter @axon/api start
pnpm --filter @axon/web start --hostname 127.0.0.1
```

- Proxy the portal hostname to Next.js. Keep session and workspace responses private and uncached. Preserve the incoming Host and HTTPS scheme.
- On the API hostname, expose only `POST /v1/chat` to authorized integrations; return a not-found response on other public paths. Keep Fastify's private listener unreachable from the public Internet. If the host separates proxy and app onto different machines, enforce private networking and firewall rules instead of binding to loopback. At the public API edge, overwrite client forwarding headers before forwarding; do not let clients choose the IP used for throttling.
- Keep signup closed for the **initial invite-only pilot**; it has no email verification or abuse workflow. Set request size and rate limits at the edge as well. Keep `/health/ready` and `/metrics` internal; use readiness to take an unhealthy instance out of rotation and `/health/live` for restart checks. Do not buffer the portal's authenticated run event stream.
- Leave `AXON_LOCAL_DEMO` and `AXON_BOT_MODE` unset for the first release. The grounded bot works with published policies and local retrieval without paying for tokens. Gemini/Groq/OpenAI modes are limited synthetic pilots, not verified live support for customer data. No model-provider keys are needed for this launch.

## 3. Gate the rollout

1. On the host, check `curl --fail http://127.0.0.1:4000/health/ready`. Check the HTTPS portal from a fresh browser: opening a workspace without signing in must redirect to login.
2. Create an isolated synthetic business. Publish a short support FAQ, create a bot, open the Playground and ask one covered question and one unsupported question. Expect a cited answer and a handoff, respectively.
3. From a separate server, use that bot's Integration example and private key against the HTTPS API. Replay the same request ID and confirm it counts once. Confirm accepted traffic appears in Usage; revoke the temporary key and verify further calls with it are rejected.
4. Verify the edge blocks access to internal routes and preserves HTTPS session cookies, and that a fresh account cannot see the synthetic business. Check logs for failures, not for secrets. If any gate fails, leave traffic restricted and roll back the app release; do not destructively reverse migrations without a backup and migration-specific plan.

No billing, customer write actions, provider quality assurances, unattended recovery for interrupted investigations, or public signup operation are part of this release. Before a wider rollout, add email verification/recovery, deploy monitoring and alerts, test restores and capacity, and validate the real traffic and data requirements.
