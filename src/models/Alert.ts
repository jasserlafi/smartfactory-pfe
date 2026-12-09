import { collection, getDocs, query, orderBy, limit } from 'firebase/firestore';
import {
  db, pgPool, postgresAvailable, safeFirestoreList,
} from '../config/database.js';

export interface Alert {
  id?:          string;
  type:         'CRITICAL' | 'WARNING' | 'INFO' | 'SECURITY' | 'QUALITY';
  message:      string;
  sender?:      string;
  machineId?:   string;
  machineName?: string;
  parameter?:   string;
  value?:       number;
  threshold?:   number;
  timestamp:    unknown;
  status?:      'NEW' | 'ACKNOWLEDGED' | 'RESOLVED';
  isRead?:      boolean;
}

export interface AlertInsert {
  type:         string;
  message:      string;
  sender?:      string;
  machineId?:   string;
  machineName?: string;
  parameter?:   string;
  value?:       number;
  threshold?:   number;
  status?:      string;
}

// ── Read ───────────────────────────────────────────────────────────────────────

export async function getAllAlerts(): Promise<Alert[]> {
  if (postgresAvailable) {
    try {
      const res = await pgPool.query('SELECT * FROM alerts ORDER BY timestamp DESC LIMIT 50');
      return res.rows as Alert[];
    } catch (err) {
      console.error('PG getAllAlerts failed, falling back to Firestore:', err);
    }
  }
  return safeFirestoreList<Alert>('Firestore getAllAlerts', () =>
    getDocs(query(collection(db, 'alerts'), orderBy('timestamp', 'desc'), limit(50)))
  );
}

export async function getRecentAlerts(n = 10): Promise<Alert[]> {
  if (postgresAvailable) {
    try {
      const res = await pgPool.query(
        'SELECT type, message, timestamp FROM alerts ORDER BY timestamp DESC LIMIT $1',
        [n]
      );
      return res.rows as Alert[];
    } catch (err) {
      console.error('PG getRecentAlerts failed:', err);
    }
  }
  return safeFirestoreList<Alert>('Firestore getRecentAlerts', () =>
    getDocs(query(collection(db, 'alerts'), orderBy('timestamp', 'desc'), limit(n)))
  );
}

// ── Write ──────────────────────────────────────────────────────────────────────

export async function insertAlert(alert: AlertInsert): Promise<void> {
  if (!postgresAvailable) return;
  await pgPool.query(
    `INSERT INTO alerts
       (type, message, sender, machine_id, machine_name, parameter, value, threshold, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      alert.type,
      alert.message,
      alert.sender       ?? null,
      alert.machineId    ?? null,
      alert.machineName  ?? null,
      alert.parameter    ?? null,
      alert.value        ?? null,
      alert.threshold    ?? null,
      alert.status       ?? 'NEW',
    ]
  );
}
