-- Authenticating with an API key, before any tenant scope exists.
--
-- The third instance of the same shape: memberships, then organizations, now
-- api_keys. Anything consulted to ESTABLISH the tenant cannot require the
-- tenant to already be established.
--
-- The rule that actually applies: presenting a key proves you hold it, so you
-- may read that one row. `app.api_key_hash` is set for the lookup and nothing
-- else, and it widens visibility to rows matching that exact hash — never to
-- the workspace's other keys, which stay scoped as before.
--
-- Reads only. Creating, rotating, and revoking keys still require the tenant
-- scope, so holding a key never confers the ability to mint another.
DROP POLICY IF EXISTS tenant_isolation ON api_keys;
CREATE POLICY tenant_isolation ON api_keys
  USING (
    "organizationId" = current_setting('app.organization_id', true)
    OR "tokenHash" = current_setting('app.api_key_hash', true)
  )
  WITH CHECK ("organizationId" = current_setting('app.organization_id', true));
