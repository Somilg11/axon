-- OpenFGA keeps its own tables (store, tuple, goose_db_version). Sharing a
-- schema with Prisma means every `prisma migrate` sees them as drift and wants
-- to reset the database. Separate database, same instance: no drift, one
-- container to run.
CREATE DATABASE openfga;
