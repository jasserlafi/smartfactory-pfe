-- PostgreSQL schema for SmartFactory backend

CREATE TABLE IF NOT EXISTS machines (
  id VARCHAR PRIMARY KEY,
  name TEXT,
  type TEXT,
  location TEXT,
  status TEXT NOT NULL,
  parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
  thresholds JSONB,
  last_worker_id TEXT,
  last_operation_code INTEGER,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS operations (
  id SERIAL PRIMARY KEY,
  worker_id TEXT NOT NULL,
  machine_id VARCHAR,
  operation_code INTEGER NOT NULL,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS alerts (
  id SERIAL PRIMARY KEY,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  sender TEXT,
  machine_id VARCHAR,
  machine_name TEXT,
  parameter TEXT,
  value NUMERIC,
  threshold NUMERIC,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status TEXT NOT NULL DEFAULT 'NEW',
  is_read BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS users (
  uid VARCHAR PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  qualification TEXT,
  role TEXT,
  email TEXT,
  last_active TIMESTAMPTZ,
  is_online BOOLEAN DEFAULT false
);
