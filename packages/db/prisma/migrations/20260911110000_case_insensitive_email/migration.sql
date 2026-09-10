-- Email addresses are case-insensitive in practice.
--
-- Login normalises its input to lower case; the column did not. Any account
-- created with a capital letter in its address could authenticate never — the
-- lookup simply found no row, and the failure was reported as "invalid
-- credentials", which is exactly the error that hides the cause.
--
-- citext makes the comparison case-insensitive in the database, so normalising
-- is no longer something every call site has to remember.
CREATE EXTENSION IF NOT EXISTS citext;
ALTER TABLE "users" ALTER COLUMN "email" TYPE citext;
