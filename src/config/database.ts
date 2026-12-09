import { Pool } from 'pg';
import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  Firestore,
  collection,
  getDocs,
  query,
  doc,
  updateDoc,
  serverTimestamp,
} from 'firebase/firestore';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

// ── Firebase ──────────────────────────────────────────────────────────────────

const firebaseConfig: Record<string, string> = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../firebase-applet-config.json'), 'utf8')
);

const firebaseApp = initializeApp(firebaseConfig);
export const db: Firestore = getFirestore(firebaseApp, firebaseConfig['firestoreDatabaseId']);
export const firebaseApiKey = firebaseConfig['apiKey'];

export const FIRESTORE_WRITES_ENABLED = process.env.FIRESTORE_WRITES_ENABLED !== 'false';
let firestoreWritesAvailable = FIRESTORE_WRITES_ENABLED;

export function isFirestorePermissionDenied(error: unknown): boolean {
  const e = error as { code?: string; message?: string };
  return (
    e?.code === 'permission-denied' ||
    e?.message?.toLowerCase().includes('permission_denied') ||
    e?.message?.toLowerCase().includes('missing or insufficient permissions') ||
    false
  );
}

export async function safeFirestoreWrite(
  label: string,
  operation: () => Promise<unknown>
): Promise<boolean> {
  if (!firestoreWritesAvailable) return false;
  try {
    await operation();
    return true;
  } catch (error) {
    if (isFirestorePermissionDenied(error)) {
      firestoreWritesAvailable = false;
      console.warn(`${label} skipped: Firestore writes not permitted.`);
      return false;
    }
    console.warn(`${label} failed:`, (error as Error).message);
    return false;
  }
}

export async function safeFirestoreList<T>(
  label: string,
  operation: () => Promise<{ docs: Array<{ id: string; data: () => T }> }>
): Promise<Array<T & { id: string }>> {
  try {
    const snap = await operation();
    return snap.docs.map(d => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as Array<T & { id: string }>;
  } catch (error) {
    console.warn(`${label} failed; returning []:`, (error as Error).message);
    return [];
  }
}

// ── PostgreSQL ─────────────────────────────────────────────────────────────────

export const POSTGRES_ENABLED = process.env.POSTGRES_ENABLED !== 'false';

export const pgPool: Pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : new Pool({
      host:     process.env.PGHOST     || 'localhost',
      port:     Number(process.env.PGPORT || 5432),
      user:     process.env.PGUSER     || 'postgres',
      password: process.env.PGPASSWORD || '',
      database: process.env.PGDATABASE || 'smartfactory',
    });

export let postgresAvailable = false;

export async function initPostgres(): Promise<void> {
  if (!POSTGRES_ENABLED) {
    console.log('PostgreSQL disabled via POSTGRES_ENABLED=false.');
    return;
  }
  try {
    await pgPool.query('SELECT 1');
    postgresAvailable = true;

    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS machines (
        id                  VARCHAR PRIMARY KEY,
        name                TEXT,
        type                TEXT,
        location            TEXT,
        status              TEXT NOT NULL,
        parameters          JSONB NOT NULL DEFAULT '{}'::jsonb,
        thresholds          JSONB,
        last_worker_id      TEXT,
        last_operation_code INTEGER,
        updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS operations (
        id             SERIAL PRIMARY KEY,
        worker_id      TEXT NOT NULL,
        machine_id     VARCHAR,
        operation_code INTEGER NOT NULL,
        timestamp      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE SET NULL
      );
    `);
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS alerts (
        id           SERIAL PRIMARY KEY,
        type         TEXT NOT NULL,
        message      TEXT NOT NULL,
        sender       TEXT,
        machine_id   VARCHAR,
        machine_name TEXT,
        parameter    TEXT,
        value        NUMERIC,
        threshold    NUMERIC,
        timestamp    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        status       TEXT NOT NULL DEFAULT 'NEW',
        is_read      BOOLEAN NOT NULL DEFAULT false
      );
    `);
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS users (
        uid           VARCHAR PRIMARY KEY,
        code          TEXT NOT NULL,
        name          TEXT NOT NULL,
        qualification TEXT,
        role          TEXT,
        email         TEXT,
        last_active   TIMESTAMPTZ,
        is_online     BOOLEAN DEFAULT false
      );
    `);

    console.log('PostgreSQL initialised successfully.');
  } catch (error) {
    postgresAvailable = false;
    console.warn('PostgreSQL unavailable, running with Firebase only:', (error as Error).message);
  }
}
