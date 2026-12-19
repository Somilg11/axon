-- Self-visibility for organizations.
--
-- The same chicken-and-egg as memberships, one level up: to offer a user the
-- list of tenants they may sign into, their names have to be readable before
-- any tenant has been chosen.
--
-- The rule written down: you can see an organization you are a member of.
-- The membership subquery resolves under the self-scope policy added in the
-- previous migration, and `memberships` does not reference `organizations` in
-- its own policy, so there is no recursion.
DROP POLICY IF EXISTS tenant_isolation ON organizations;
CREATE POLICY tenant_isolation ON organizations
  USING (
    id = current_setting('app.organization_id', true)
    OR EXISTS (
      SELECT 1 FROM memberships m
      WHERE m."organizationId" = organizations.id
        AND m."userId" = current_setting('app.user_id', true)
    )
  )
  WITH CHECK (id = current_setting('app.organization_id', true));
