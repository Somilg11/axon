-- CreateEnum
CREATE TYPE "ToolCallStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'DENIED', 'COMPENSATED');

-- CreateEnum
CREATE TYPE "PolicyDecision" AS ENUM ('ALLOW', 'DENY', 'REQUIRE_APPROVAL');

-- CreateTable
CREATE TABLE "tool_calls" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "runId" TEXT,
    "stepId" TEXT,
    "tool" TEXT NOT NULL,
    "toolVersion" INTEGER NOT NULL,
    "argsRedacted" JSONB NOT NULL DEFAULT '{}',
    "resultRedacted" JSONB,
    "idempotencyKey" TEXT,
    "policyDecision" "PolicyDecision" NOT NULL DEFAULT 'ALLOW',
    "ruleId" TEXT,
    "status" "ToolCallStatus" NOT NULL DEFAULT 'PENDING',
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "latencyMs" INTEGER,
    "compensatedBy" TEXT,
    "customerId" TEXT,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "agentRole" TEXT NOT NULL,
    "requestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "tool_calls_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tool_calls_runId_createdAt_idx" ON "tool_calls"("runId", "createdAt");

-- CreateIndex
CREATE INDEX "tool_calls_workspaceId_tool_createdAt_idx" ON "tool_calls"("workspaceId", "tool", "createdAt");

-- CreateIndex
CREATE INDEX "tool_calls_workspaceId_customerId_createdAt_idx" ON "tool_calls"("workspaceId", "customerId", "createdAt");

-- CreateIndex
CREATE INDEX "tool_calls_organizationId_idx" ON "tool_calls"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "tool_calls_workspaceId_idempotencyKey_key" ON "tool_calls"("workspaceId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "tool_calls" ADD CONSTRAINT "tool_calls_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Row-level security, on the same terms as every other tenant table. New tables
-- do NOT inherit policies, so a migration that adds one and forgets this leaves
-- a table readable across tenants — which is why the isolation test enumerates
-- the list rather than trusting the convention.
ALTER TABLE "tool_calls" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tool_calls" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON "tool_calls";
CREATE POLICY tenant_isolation ON "tool_calls"
  USING ("organizationId" = current_setting('app.organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.organization_id', true));
