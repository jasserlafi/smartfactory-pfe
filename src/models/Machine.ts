import {
  collection, doc, getDocs, updateDoc, setDoc,
  serverTimestamp, getDoc, query, limit,
} from 'firebase/firestore';
import {
  db, pgPool, postgresAvailable,
  safeFirestoreWrite, safeFirestoreList,
} from '../config/database.js';

export interface MachineParameters {
  temperature:        number;
  pressure:           number;
  speed:              number;
  vibration:          number;
  piecesProduced?:    number;
  piecesProducedTotal?: number;
  [key: string]:      unknown;
}

export interface MachineThresholds {
  maxTemperature: number;
  maxPressure:    number;
  maxSpeed:       number;
  maxVibration:   number;
  [key: string]:  number;
}

export interface Machine {
  id:                  string;
  name:                string;
  type:                string;
  location:            string;
  status:              'NORMAL' | 'STOPPED' | 'MAINTENANCE' | 'ERROR';
  parameters:          MachineParameters;
  thresholds?:         MachineThresholds;
  workerId?:           string;
  workerName?:         string;
  lastWorkerId?:       string;
  lastOperationCode?:  number;
  updatedAt?:          unknown;
}

export interface MachineUpsertValues {
  name?:           string;
  type?:           string;
  location?:       string;
  status?:         string;
  parameters?:     Record<string, unknown>;
  last_worker_id?: string;
  updated_at?:     Date;
}

// ── Read ───────────────────────────────────────────────────────────────────────

export async function getAllMachines(): Promise<Machine[]> {
  if (postgresAvailable) {
    try {
      const res = await pgPool.query('SELECT * FROM machines ORDER BY updated_at DESC');
      return res.rows as Machine[];
    } catch (err) {
      console.error('PG getAllMachines failed, falling back to Firestore:', err);
    }
  }
  return safeFirestoreList<Machine>('Firestore getAllMachines', () =>
    getDocs(collection(db, 'machines'))
  );
}

export async function getMachineById(machineId: string): Promise<Machine | null> {
  try {
    const snap = await getDoc(doc(db, 'machines', machineId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<Machine, 'id'>) };
  } catch {
    return null;
  }
}

export async function machinesExist(): Promise<boolean> {
  try {
    const snap = await getDocs(query(collection(db, 'machines'), limit(1)));
    return !snap.empty;
  } catch {
    return false;
  }
}

// ── Write ──────────────────────────────────────────────────────────────────────

export async function upsertMachine(
  machineId: string,
  values: MachineUpsertValues
): Promise<void> {
  if (!postgresAvailable) return;
  await pgPool.query(
    `INSERT INTO machines (id, name, type, location, status, parameters, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (id) DO UPDATE SET
       name       = COALESCE(EXCLUDED.name,       machines.name),
       type       = COALESCE(EXCLUDED.type,       machines.type),
       location   = COALESCE(EXCLUDED.location,   machines.location),
       status     = COALESCE(EXCLUDED.status,     machines.status),
       parameters = COALESCE(EXCLUDED.parameters, machines.parameters),
       updated_at = COALESCE(EXCLUDED.updated_at, machines.updated_at)`,
    [
      machineId,
      values.name       ?? null,
      values.type       ?? null,
      values.location   ?? null,
      values.status     ?? 'NORMAL',
      values.parameters ?? {},
      values.updated_at ?? new Date(),
    ]
  );
}

export async function updateMachineStatus(
  machineId: string,
  newStatus: string
): Promise<void> {
  if (postgresAvailable) {
    try {
      await pgPool.query(
        'UPDATE machines SET status = $1, updated_at = NOW() WHERE id = $2',
        [newStatus, machineId]
      );
    } catch (err) {
      console.warn('PG updateMachineStatus failed:', err);
    }
  }
  await safeFirestoreWrite('Firestore updateMachineStatus', () =>
    updateDoc(doc(db, 'machines', machineId), { status: newStatus, updatedAt: serverTimestamp() })
  );
}

export async function updateMachineThresholds(
  machineId: string,
  maxTemperature?: number,
  maxSpeed?: number
): Promise<void> {
  const fsUpdates: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (maxTemperature !== undefined) fsUpdates['thresholds.maxTemperature'] = maxTemperature;
  if (maxSpeed       !== undefined) fsUpdates['thresholds.maxSpeed']       = maxSpeed;

  await safeFirestoreWrite('Firestore updateMachineThresholds', () =>
    updateDoc(doc(db, 'machines', machineId), fsUpdates)
  );

  if (postgresAvailable) {
    const pgUpdates: string[] = [];
    const pgValues: unknown[] = [];
    let idx = 1;

    if (maxTemperature !== undefined) {
      pgUpdates.push(`thresholds = jsonb_set(COALESCE(thresholds, '{}'::jsonb), '{maxTemperature}', $${idx})`);
      pgValues.push(maxTemperature);
      idx++;
    }
    if (maxSpeed !== undefined) {
      pgUpdates.push(`thresholds = jsonb_set(COALESCE(thresholds, '{}'::jsonb), '{maxSpeed}', $${idx})`);
      pgValues.push(maxSpeed);
      idx++;
    }
    if (pgUpdates.length > 0) {
      pgValues.push(machineId);
      try {
        await pgPool.query(
          `UPDATE machines SET ${pgUpdates.join(', ')}, updated_at = NOW() WHERE id = $${idx}`,
          pgValues
        );
      } catch (err) {
        console.warn('PG updateMachineThresholds failed:', err);
      }
    }
  }
}

export async function seedMachines(machines: Machine[]): Promise<void> {
  for (const { id, ...data } of machines) {
    await safeFirestoreWrite(`Seed machine ${id}`, () =>
      setDoc(doc(db, 'machines', id), { ...data, updatedAt: serverTimestamp() })
    );
    await upsertMachine(id, { ...data, updated_at: new Date() });
  }
}

// ── Telemetry analysis ─────────────────────────────────────────────────────────

export async function analyzeTelemetry(
  machineId: string,
  parameters: Record<string, unknown>
): Promise<string> {
  try {
    const snap      = await getDoc(doc(db, 'machines', machineId));
    const thresholds: Record<string, number> = snap?.exists()
      ? (snap.data() as { thresholds?: Record<string, number> }).thresholds ?? {}
      : {};
    const p      = parameters || {};
    const issues: string[] = [];

    const temp = (p['temperature'] ?? p['temp'] ?? p['temperature_c']) as number | undefined;
    const maxTemp = (thresholds['maxTemperature'] ?? thresholds['max_temp']) as number | undefined;
    if (typeof temp === 'number' && typeof maxTemp === 'number' && temp > maxTemp)
      issues.push(`temperature too high (${temp} > ${maxTemp})`);

    const cons = (p['consumption'] ?? p['consommation'] ?? p['energy']) as number | undefined;
    const maxCons = (thresholds['maxConsumption'] ?? thresholds['maxConsumptionAmps']) as number | undefined;
    if (typeof cons === 'number' && typeof maxCons === 'number' && cons > maxCons)
      issues.push(`high consumption (${cons} > ${maxCons})`);

    const pressure = (p['pressure'] ?? p['pression']) as number | undefined;
    const maxPressure = (thresholds['maxPressure'] ?? thresholds['max_pressure']) as number | undefined;
    if (typeof pressure === 'number' && typeof maxPressure === 'number' && pressure > maxPressure)
      issues.push(`pressure too high (${pressure} > ${maxPressure})`);

    const vib    = p['vibration'] as number | undefined;
    const maxVib = (thresholds['maxVibration'] ?? thresholds['max_vibration']) as number | undefined;
    if (typeof vib === 'number' && typeof maxVib === 'number' && vib > maxVib)
      issues.push(`vibration too high (${vib} > ${maxVib})`);

    const failed  = (p['failedPieces'] ?? p['failed_pieces'] ?? p['rejected']) as number | undefined;
    const maxFail = (thresholds['maxFailedPieces'] ?? thresholds['maxFailed']) as number | undefined;
    if (typeof failed === 'number') {
      if (typeof maxFail === 'number' && maxFail > 0 && failed > maxFail)
        issues.push(`failed pieces (${failed} > ${maxFail})`);
      else if (failed > 0)
        issues.push(`failed pieces detected (${failed})`);
    }

    return issues.length ? issues.join('; ') : 'Unknown or unspecified sensor error';
  } catch (err) {
    console.warn('analyzeTelemetry error:', err);
    return 'Error analyzing telemetry';
  }
}
