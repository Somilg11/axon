-- Intentionally minimal.
--
-- Postgres extensions are declared in packages/db/prisma/schema.prisma and
-- created by Prisma migrations, so the migration history is the single record
-- of what the database contains. Creating them here as well makes every
-- `prisma migrate dev` report drift against a database it did not build.
--
-- The pgvector image ships the extension binaries; nothing needs installing.
SELECT 1;
