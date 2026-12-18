CREATE TABLE support_bots (
 id TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "workspaceId" TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE ON UPDATE CASCADE,
 name TEXT NOT NULL, instruction TEXT NOT NULL, "documentId" TEXT NOT NULL,
 "tokenHash" TEXT UNIQUE, prefix TEXT, "revokedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 UNIQUE(id,"organizationId","workspaceId")
);
CREATE TABLE bot_turns (
 id TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "workspaceId" TEXT NOT NULL,
 "botId" TEXT NOT NULL, "sessionHash" TEXT NOT NULL, "requestId" TEXT NOT NULL,
 fingerprint TEXT NOT NULL, question TEXT NOT NULL, result JSONB NOT NULL, "latencyMs" INTEGER NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 UNIQUE("botId","sessionHash","requestId"),
 FOREIGN KEY ("botId","organizationId","workspaceId") REFERENCES support_bots(id,"organizationId","workspaceId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "support_bots_organizationId_workspaceId_idx" ON support_bots("organizationId","workspaceId");
CREATE INDEX "bot_turns_organizationId_workspaceId_botId_createdAt_idx" ON bot_turns("organizationId","workspaceId","botId","createdAt");

ALTER TABLE support_bots ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_bots FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON support_bots
 USING ("organizationId"=current_setting('app.organization_id',true))
 WITH CHECK ("organizationId"=current_setting('app.organization_id',true));
GRANT SELECT,INSERT,UPDATE ON support_bots TO axon_app;

ALTER TABLE bot_turns ENABLE ROW LEVEL SECURITY;
ALTER TABLE bot_turns FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON bot_turns
 USING ("organizationId"=current_setting('app.organization_id',true))
 WITH CHECK ("organizationId"=current_setting('app.organization_id',true));
GRANT SELECT,INSERT,UPDATE ON bot_turns TO axon_app;
CREATE POLICY bot_auth ON support_bots FOR SELECT USING ("tokenHash"=current_setting('app.api_key_hash',true));
