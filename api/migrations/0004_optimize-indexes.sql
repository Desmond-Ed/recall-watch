-- Up Migration
CREATE INDEX recalls_lower_classification_idx ON recalls (lower(classification));
CREATE INDEX recalls_lower_status_idx ON recalls (lower(status));
CREATE INDEX recalls_report_date_recall_number_idx ON recalls (report_date DESC NULLS LAST, recall_number ASC);

DROP INDEX IF EXISTS recalls_report_date_idx;
DROP INDEX IF EXISTS recalls_classification_idx;
DROP INDEX IF EXISTS watchlist_client_id_idx;

-- Down Migration
CREATE INDEX recalls_report_date_idx ON recalls (report_date DESC);
CREATE INDEX recalls_classification_idx ON recalls (classification);
CREATE INDEX watchlist_client_id_idx ON watchlist (client_id);

DROP INDEX IF EXISTS recalls_report_date_recall_number_idx;
DROP INDEX IF EXISTS recalls_lower_status_idx;
DROP INDEX IF EXISTS recalls_lower_classification_idx;
