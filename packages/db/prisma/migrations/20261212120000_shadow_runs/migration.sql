-- CreateTable
CREATE TABLE "runs" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "autonomyLevel" INTEGER NOT NULL DEFAULT 0,
    "category" TEXT,
    "rootCause" TEXT,
    "confidence" DOUBLE PRECISION,
    "injectionSuspected" BOOLEAN NOT NULL DEFAULT false,
    "promptVersion" TEXT,
    "summary" TEXT,
    "tokenCount" INTEGER NOT NULL DEFAULT 0,
    "costCredits" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "run_steps" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'STARTED',
    "inputHash" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "output" JSONB NOT NULL DEFAULT '{}',
    "promptVersion" TEXT,
    "provider" TEXT,
    "model" TEXT,
    "modelVersion" TEXT,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "costCredits" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "run_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "evidence" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "stepId" TEXT NOT NULL,
    "tool" TEXT NOT NULL,
    "args" JSONB NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "evidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "runs_organizationId_workspaceId_createdAt_idx" ON "runs"("organizationId", "workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "runs_organizationId_conversationId_idx" ON "runs"("organizationId", "conversationId");

-- CreateIndex
CREATE INDEX "run_steps_organizationId_runId_idx" ON "run_steps"("organizationId", "runId");

-- CreateIndex
CREATE UNIQUE INDEX "run_steps_runId_sequence_key" ON "run_steps"("runId", "sequence");

-- CreateIndex
CREATE INDEX "evidence_organizationId_runId_idx" ON "evidence"("organizationId", "runId");

-- AddForeignKey
ALTER TABLE "runs" ADD CONSTRAINT "runs_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "run_steps" ADD CONSTRAINT "run_steps_runId_fkey" FOREIGN KEY ("runId") REFERENCES "runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_runId_fkey" FOREIGN KEY ("runId") REFERENCES "runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "run_steps"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "runs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "runs" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "runs"
  USING ("organizationId" = current_setting('app.organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.organization_id', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "runs" TO axon_app;

ALTER TABLE "run_steps" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "run_steps" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "run_steps"
  USING ("organizationId" = current_setting('app.organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.organization_id', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "run_steps" TO axon_app;

ALTER TABLE "evidence" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "evidence" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "evidence"
  USING ("organizationId" = current_setting('app.organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.organization_id', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "evidence" TO axon_app;

ALTER TABLE "runs" ADD CONSTRAINT "runs_shadow_only" CHECK ("autonomyLevel" = 0);
ALTER TABLE "runs" ADD CONSTRAINT "runs_mode_valid" CHECK ("mode" IN ('demo', 'triage', 'investigation'));
ALTER TABLE "runs" ADD CONSTRAINT "runs_status_valid" CHECK ("status" IN ('RUNNING', 'SHADOW_COMPLETE', 'ESCALATED', 'FAILED'));
ALTER TABLE "run_steps" ADD CONSTRAINT "step_status_valid" CHECK ("status" IN ('STARTED', 'SUCCEEDED', 'FAILED'));
ALTER TABLE "run_steps" ADD CONSTRAINT "step_sequence_positive" CHECK ("sequence" > 0);
