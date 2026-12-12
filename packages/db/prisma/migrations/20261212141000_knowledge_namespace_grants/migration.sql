-- Phase 2 default privileges grant new tables to axon_app. Revoke those grants on
-- namespace partitions so every application query must go through the RLS parent.
CREATE OR REPLACE FUNCTION axon_ensure_knowledge_namespace(org TEXT, ws TEXT) RETURNS VOID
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
    EXECUTE format('REVOKE ALL ON %I FROM axon_app, PUBLIC', partition_name);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', partition_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', partition_name);
    EXECUTE format('CREATE INDEX ON %I USING hnsw (embedding vector_cosine_ops)', partition_name);
    EXECUTE format('CREATE INDEX ON %I USING gin (search)', partition_name);
  END IF;
END;
$$;

DO $$
DECLARE partition_name TEXT;
BEGIN
  FOR partition_name IN
    SELECT c.relname FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
      WHERE i.inhparent = 'public.kb_chunks'::regclass
  LOOP
    EXECUTE format('REVOKE ALL ON %I FROM axon_app, PUBLIC', partition_name);
  END LOOP;
END;
$$;
