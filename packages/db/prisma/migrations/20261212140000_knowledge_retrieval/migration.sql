CREATE UNIQUE INDEX "knowledge_documents_id_organizationId_workspaceId_key"
  ON "knowledge_documents"("id", "organizationId", "workspaceId");

CREATE TABLE "kb_chunks" (
  "id" TEXT NOT NULL, "organizationId" TEXT NOT NULL, "workspaceId" TEXT NOT NULL,
  "documentId" TEXT NOT NULL, "ordinal" INTEGER NOT NULL, "heading" TEXT NOT NULL,
  "content" TEXT NOT NULL, "tokens" INTEGER NOT NULL CHECK ("tokens" > 0),
  "jurisdiction" TEXT NOT NULL, "productLine" TEXT NOT NULL, "embeddingModel" TEXT NOT NULL,
  "embedding" vector(384) NOT NULL,
  "search" tsvector GENERATED ALWAYS AS (to_tsvector('simple', "heading" || ' ' || "content")) STORED,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("workspaceId", "id"),
  UNIQUE ("workspaceId", "documentId", "ordinal"),
  FOREIGN KEY ("documentId", "organizationId", "workspaceId")
    REFERENCES "knowledge_documents"("id", "organizationId", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE
) PARTITION BY LIST ("workspaceId");
CREATE INDEX "kb_chunks_organizationId_idx" ON "kb_chunks"("organizationId");

CREATE TABLE "kb_constraints" (
  "id" TEXT PRIMARY KEY, "organizationId" TEXT NOT NULL, "workspaceId" TEXT NOT NULL,
  "documentId" TEXT NOT NULL, "key" TEXT NOT NULL CHECK ("key" IN ('max_auto_refund_inr', 'refund_window_days')),
  "value" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  UNIQUE ("documentId", "key"),
  FOREIGN KEY ("documentId", "organizationId", "workspaceId")
    REFERENCES "knowledge_documents"("id", "organizationId", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "kb_constraints_organizationId_idx" ON "kb_constraints"("organizationId");
CREATE INDEX "kb_constraints_workspaceId_idx" ON "kb_constraints"("workspaceId");

ALTER TABLE "kb_chunks" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "kb_chunks" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "kb_chunks"
  USING ("organizationId" = current_setting('app.organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.organization_id', true));
ALTER TABLE "kb_constraints" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "kb_constraints" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "kb_constraints"
  USING ("organizationId" = current_setting('app.organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.organization_id', true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "kb_chunks", "kb_constraints" TO axon_app;

-- Tenant callers cannot run arbitrary DDL. This narrow function provisions only a verified workspace namespace.
CREATE FUNCTION axon_ensure_knowledge_namespace(org TEXT, ws TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE partition_name TEXT := 'kb_ws_' || md5(ws);
BEGIN
  IF org IS DISTINCT FROM current_setting('app.organization_id', true)
    OR NOT EXISTS (SELECT 1 FROM workspaces WHERE id = ws AND "organizationId" = org) THEN
    RAISE EXCEPTION 'Knowledge namespace access denied' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('kb:' || ws, 0));
  IF to_regclass('public.' || partition_name) IS NULL THEN
    EXECUTE format('CREATE TABLE %I PARTITION OF kb_chunks FOR VALUES IN (%L)', partition_name, ws);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', partition_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', partition_name);
    EXECUTE format('CREATE INDEX ON %I USING hnsw (embedding vector_cosine_ops)', partition_name);
    EXECUTE format('CREATE INDEX ON %I USING gin (search)', partition_name);
    -- No direct grants on partitions: all application access goes through the RLS-protected parent.
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION axon_ensure_knowledge_namespace(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION axon_ensure_knowledge_namespace(TEXT, TEXT) TO axon_app;
