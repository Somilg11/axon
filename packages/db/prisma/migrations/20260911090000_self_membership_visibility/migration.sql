-- Self-visibility for memberships.
--
-- Login has a chicken-and-egg problem: the tenant is DERIVED from a user's
-- memberships, so the memberships have to be readable before any tenant scope
-- exists. Under the previous policy they were not, and every login failed.
--
-- The wrong fixes, and why:
--   · Exempt `memberships` from RLS — it is tenant data; that is a hole.
--   · Give the API the owner connection for login — the owner bypasses RLS
--     entirely, so one code path would sit outside the whole model.
--
-- The right fix is to write down the rule that actually applies: a person may
-- always see their own memberships. `app.user_id` is set for exactly that
-- window, and it widens visibility to rows naming that user and nothing else.
DROP POLICY IF EXISTS tenant_isolation ON memberships;
CREATE POLICY tenant_isolation ON memberships
  USING (
    "organizationId" = current_setting('app.organization_id', true)
    OR "userId" = current_setting('app.user_id', true)
  )
  WITH CHECK (
    -- Writes still require the tenant scope. Being able to READ your own
    -- membership must not imply being able to CREATE one.
    "organizationId" = current_setting('app.organization_id', true)
  );
