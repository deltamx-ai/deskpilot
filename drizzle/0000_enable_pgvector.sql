-- Enable pgvector for future embedding columns and indexes.
-- This is intentionally a migration, not a manual container step.
CREATE EXTENSION IF NOT EXISTS vector;
