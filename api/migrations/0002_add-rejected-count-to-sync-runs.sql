-- Up Migration
ALTER TABLE sync_runs
  ADD COLUMN rejected_count integer NOT NULL DEFAULT 0;

-- Down Migration
ALTER TABLE sync_runs
  DROP COLUMN rejected_count;
