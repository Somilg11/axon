-- ═══════════════════════════════════════════════════════════════════════════
-- Row-Level Security — isolation layer 2 (docs/axon.md §8.5)
--
-- The application already filters every query by organizationId through
-- `tenantWhere()`. This is the backstop for the day someone forgets, or writes
-- raw SQL, or a join widens further than intended. Neither layer is meant to be
-- load-bearing alone — that is the entire point of defence in depth.
--
-- Two details make the difference between real isolation and theatre:
--
--   1. FORCE ROW LEVEL SECURITY. A plain ENABLE does not apply to the table
--      OWNER, and the application connects as the owner in most setups — so
--      ENABLE alone produces policies that are never evaluated and a test suite
--      that passes for the wrong reason.
--
--   2. A separate, non-owning role for the application. Migrations and seeds
--      legitimately need to see everything; request handling must not. One role
--      cannot be both, so there are two.
--
-- The session variable is set per transaction with SET LOCAL, so it cannot leak
-- across pooled connections: LOCAL is reverted at COMMIT or ROLLBACK.
-- `current_setting(..., true)` returns NULL when unset, and NULL = anything is
-- never true — so a connection that forgets to set the tenant sees nothing.
-- Deny by default, enforced by the database.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── The application role ───────────────────────────────────────────────────
-- Created here rather than in an initdb script because CI provisions Postgres
-- as a service container with no volume to mount scripts into.
--
-- The development password is intentionally trivial and is NOT a secret: this
-- role is reachable only from inside the compose network. Production provisions
-- the role out of band and passes its credentials via DATABASE_URL; the CREATE
-- below is skipped because the role already exists.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'axon_app') THEN
    CREATE ROLE axon_app LOGIN PASSWORD 'axon_app';
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO axon_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO axon_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO axon_app;
-- Tables created by future migrations are granted automatically.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO axon_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO axon_app;

-- ── Policies ───────────────────────────────────────────────────────────────
-- Every tenant-scoped table gets the same shape: rows are visible and writable
-- only when their organizationId matches the current transaction's setting.
DO $$
DECLARE
  target text;
  tenant_tables text[] := ARRAY[
    'workspaces', 'teams', 'queues', 'memberships', 'api_keys',
    'customers', 'conversations', 'messages',
    'orders', 'payments', 'webhook_deliveries', 'refunds', 'transactions',
    'shipments', 'subscriptions', 'knowledge_documents', 'idempotency_keys'
  ];
BEGIN
  FOREACH target IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', target);
    -- Applies the policy to the table owner as well. Without this the owner
    -- silently bypasses every policy below.
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', target);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', target);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I
         USING ("organizationId" = current_setting(''app.organization_id'', true))
         WITH CHECK ("organizationId" = current_setting(''app.organization_id'', true))',
      target
    );
  END LOOP;
END
$$;

-- `organizations` keys on its own id rather than an organizationId column.
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON organizations;
CREATE POLICY tenant_isolation ON organizations
  USING (id = current_setting('app.organization_id', true))
  WITH CHECK (id = current_setting('app.organization_id', true));

-- Same for the tenant's wrapped data key.
ALTER TABLE tenant_encryption_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_encryption_keys FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON tenant_encryption_keys;
CREATE POLICY tenant_isolation ON tenant_encryption_keys
  USING ("organizationId" = current_setting('app.organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.organization_id', true));

-- ── Deliberately NOT tenant-scoped ─────────────────────────────────────────
--
-- `users`    — one human may belong to several organizations. Scoping the row
--              itself would mean duplicating the person per tenant, and a
--              password reset in one would leave the other reachable. Tenancy
--              lives on `memberships`, which IS scoped.
-- `sessions` — belongs to a user, and a session is what establishes the tenant
--              in the first place. Scoping it by tenant is circular.
--
-- `audit_logs` is scoped, but the policy allows NULL organizationId so that
-- platform-level events (a super-admin action, a system job) can be written and
-- read by the platform without inventing a fake tenant for them.
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON audit_logs;
CREATE POLICY tenant_isolation ON audit_logs
  USING (
    "organizationId" IS NULL
    OR "organizationId" = current_setting('app.organization_id', true)
  )
  WITH CHECK (
    "organizationId" IS NULL
    OR "organizationId" = current_setting('app.organization_id', true)
  );

-- The audit log is append-only, and the database enforces it rather than
-- trusting the application. A missing audit row is a SEV1 (§14.1); a MUTATED
-- one is worse, because the hash chain would detect it only on the next
-- verification pass.
-- Scoped to this table only. A blanket default-privilege revoke would strip
-- UPDATE and DELETE from every table a future migration creates, which is a
-- very confusing failure three phases from now.
REVOKE UPDATE, DELETE ON audit_logs FROM axon_app;
