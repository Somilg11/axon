-- Knowledge traces are read-only L0 runs with operator-supplied policy context.
ALTER TABLE runs DROP CONSTRAINT runs_mode_valid;
ALTER TABLE runs ADD CONSTRAINT runs_mode_valid
  CHECK (mode IN ('demo', 'triage', 'investigation', 'knowledge'));
