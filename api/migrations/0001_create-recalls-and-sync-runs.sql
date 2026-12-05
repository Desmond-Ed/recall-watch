-- Up Migration
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE recalls (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recall_number text NOT NULL UNIQUE,
  event_id text,
  status text,
  classification text,
  product_type text,
  recalling_firm text,
  product_description text,
  reason_for_recall text,
  distribution_pattern text,
  product_quantity text,
  code_info text,
  more_code_info text,
  initial_firm_notification text,
  voluntary_mandated text,
  city text,
  state text,
  country text,
  recall_initiation_date date,
  center_classification_date date,
  termination_date date,
  report_date date,
  brand_names text[] NOT NULL DEFAULT '{}',
  generic_names text[] NOT NULL DEFAULT '{}',
  search_text text NOT NULL DEFAULT '',
  openfda jsonb,
  raw jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX recalls_report_date_idx ON recalls (report_date DESC);
CREATE INDEX recalls_classification_idx ON recalls (classification);
CREATE INDEX recalls_search_text_trgm_idx ON recalls USING gin (search_text gin_trgm_ops);

CREATE TABLE sync_runs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL CHECK (status IN ('running', 'success', 'failed')),
  fetched_count integer NOT NULL DEFAULT 0,
  upserted_count integer NOT NULL DEFAULT 0,
  skipped_count integer NOT NULL DEFAULT 0,
  error_message text
);

-- Down Migration
DROP TABLE sync_runs;
DROP TABLE recalls;
DROP EXTENSION IF EXISTS pg_trgm;
