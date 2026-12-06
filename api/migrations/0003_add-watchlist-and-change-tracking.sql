-- Up Migration
ALTER TABLE recalls
  ADD COLUMN first_seen_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX recalls_first_seen_at_idx ON recalls (first_seen_at DESC);

CREATE TABLE recall_changes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recall_number text NOT NULL REFERENCES recalls (recall_number) ON DELETE CASCADE,
  changed_at timestamptz NOT NULL DEFAULT now(),
  status_before text,
  status_after text,
  classification_before text,
  classification_after text,
  termination_date_before date,
  termination_date_after date,
  CONSTRAINT recall_changes_has_a_change CHECK (
    status_before IS DISTINCT FROM status_after
    OR classification_before IS DISTINCT FROM classification_after
    OR termination_date_before IS DISTINCT FROM termination_date_after
  )
);

CREATE INDEX recall_changes_changed_at_idx ON recall_changes (changed_at DESC);
CREATE INDEX recall_changes_recall_number_idx ON recall_changes (recall_number, changed_at DESC);

CREATE TABLE watchlist (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  client_id text NOT NULL,
  drug_term text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (client_id, drug_term)
);

CREATE INDEX watchlist_client_id_idx ON watchlist (client_id);

-- Down Migration
DROP TABLE watchlist;
DROP TABLE recall_changes;
DROP INDEX recalls_first_seen_at_idx;
ALTER TABLE recalls DROP COLUMN first_seen_at;
