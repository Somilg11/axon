-- Null preserves unknown origin and usage on pre-metering history.
ALTER TABLE bot_turns ADD COLUMN source TEXT CHECK (source IN ('Integration','Playground')),
 ADD COLUMN attempts JSONB CHECK (jsonb_typeof(attempts)='array'),
 ADD COLUMN limited BOOLEAN NOT NULL DEFAULT false;
