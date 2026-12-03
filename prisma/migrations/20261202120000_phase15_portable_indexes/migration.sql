-- Phase 15 — make the phase09 retrieval indexes part of the migration chain
-- (previously applied ad hoc via scripts/apply-phase09-indexes.ts, which broke
-- fresh-database migration) plus hot-path indexes for Phase 14 tables.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS knowledge_chunks_fts_idx ON knowledge_chunks USING gin (to_tsvector('english', content));
CREATE INDEX IF NOT EXISTS knowledge_chunks_trgm_idx ON knowledge_chunks USING gin (content gin_trgm_ops);

CREATE INDEX IF NOT EXISTS audit_logs_action_outcome_idx ON audit_logs (action, outcome);
CREATE INDEX IF NOT EXISTS audit_logs_outcome_created_idx ON audit_logs (outcome, "createdAt" DESC);
CREATE INDEX IF NOT EXISTS export_jobs_status_created_idx ON export_jobs (status, "createdAt" DESC);
CREATE INDEX IF NOT EXISTS security_events_user_created_idx ON security_events ("userEmail", "createdAt" DESC);
