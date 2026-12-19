-- Idempotency is an ORGANIZATION concern, not a workspace one.
--
-- The Phase 1 scope came from a caller-supplied header, and a scope the caller
-- chooses is not a scope: two requests could claim the same key in different
-- "workspaces" and both execute. With authentication in place the organization
-- comes from the session, so it is the right key.
DROP INDEX IF EXISTS "idempotency_keys_workspaceId_endpoint_key_key";
ALTER TABLE "idempotency_keys" ALTER COLUMN "workspaceId" DROP NOT NULL;
CREATE UNIQUE INDEX "idempotency_keys_organizationId_endpoint_key_key"
  ON "idempotency_keys" ("organizationId", "endpoint", "key");
