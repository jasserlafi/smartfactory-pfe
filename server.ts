import express, { Request, Response, NextFunction } from "express";
import { createServer } from "http";
import { Server } from "socket.io";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import { initializeApp } from 'firebase/app';
import { getFirestore, collection, addDoc, getDocs, query, limit, doc, updateDoc, serverTimestamp, getDoc, setDoc, orderBy, deleteDoc } from 'firebase/firestore';
import fs from 'fs';
import dotenv from 'dotenv';
import mqtt, { MqttClient, IClientOptions } from 'mqtt';
import { Pool } from 'pg';
import { randomUUID } from 'crypto';


dotenv.config();

// ─── MQTT Setup ────────────────────────────────────────────────────────────────
const MQTT_URL              = process.env.MQTT_URL              || 'mqtt://localhost:1883';
const MQTT_BASE_TOPIC       = process.env.MQTT_TOPIC            || 'smartfactory/telemetry';
const MQTT_USERNAME         = process.env.MQTT_USERNAME;
const MQTT_PASSWORD         = process.env.MQTT_PASSWORD;
const MQTT_CA_PATH          = process.env.MQTT_CA_PATH;
const MQTT_CERT_PATH        = process.env.MQTT_CERT_PATH;
const MQTT_KEY_PATH         = process.env.MQTT_KEY_PATH;
const MQTT_REJECT_UNAUTHORIZED = process.env.MQTT_REJECT_UNAUTHORIZED !== 'false';
const MQTT_PUBLISH_ENABLED  = process.env.MQTT_PUBLISH_ENABLED === 'true';
const MQTT_QOS              = Number(process.env.MQTT_QOS || '0') as 0 | 1 | 2;

let mqttClient: MqttClient | null = null;
const onlineWorkers = new Set<string>();
const memoryMachinesCache = new Map<string, any>();
const memoryWorkersCache = new Map<string, any>();

if (MQTT_PUBLISH_ENABLED) {
  try {
    const mqttOptions: IClientOptions = { rejectUnauthorized: MQTT_REJECT_UNAUTHORIZED };
    if (MQTT_USERNAME)  mqttOptions.username = MQTT_USERNAME;
    if (MQTT_PASSWORD)  mqttOptions.password = MQTT_PASSWORD;
    if (MQTT_CA_PATH   && fs.existsSync(MQTT_CA_PATH))   mqttOptions.ca   = fs.readFileSync(MQTT_CA_PATH);
    if (MQTT_CERT_PATH && fs.existsSync(MQTT_CERT_PATH)) mqttOptions.cert = fs.readFileSync(MQTT_CERT_PATH);
    if (MQTT_KEY_PATH  && fs.existsSync(MQTT_KEY_PATH))  mqttOptions.key  = fs.readFileSync(MQTT_KEY_PATH);

    mqttClient = mqtt.connect(MQTT_URL, mqttOptions);
    mqttClient.on('connect', () => console.log(`MQTT connected to ${MQTT_URL}`));
    mqttClient.on('error', (err) => console.error('MQTT error', err));
  } catch (err) {
    console.warn('Failed to initialize MQTT client:', err);
  }
} else {
  console.log('MQTT publishing disabled via MQTT_PUBLISH_ENABLED env flag');
}

function publishMqtt(topic: string, payload: unknown, qosOverride?: 0 | 1 | 2): void {
  if (!MQTT_PUBLISH_ENABLED || !mqttClient?.connected) return;
  try {
    const message = typeof payload === 'string' ? payload : JSON.stringify(payload);
    mqttClient.publish(topic, message, { qos: qosOverride ?? MQTT_QOS }, (err) => {
      if (err) console.error('MQTT publish error', err);
    });
  } catch (err) {
    console.error('MQTT publish exception', err);
  }
}

// ─── Firebase Setup ────────────────────────────────────────────────────────────
const __filename    = fileURLToPath(import.meta.url);
const __dirname     = path.dirname(__filename);
const firebaseConfig: Record<string, string> = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf8')
);
const firebaseApp = initializeApp(firebaseConfig);
const db          = getFirestore(firebaseApp, firebaseConfig['firestoreDatabaseId']);
const FIRESTORE_WRITES_ENABLED = process.env.FIRESTORE_WRITES_ENABLED !== 'false';
let firestoreWritesAvailable = FIRESTORE_WRITES_ENABLED;

function firebaseMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isFirestorePermissionDenied(error: unknown): boolean {
  const anyError = error as { code?: string; message?: string };
  return anyError?.code === 'permission-denied'
    || anyError?.message?.toLowerCase().includes('permission_denied')
    || anyError?.message?.toLowerCase().includes('missing or insufficient permissions')
    || false;
}

async function safeFirestoreWrite(label: string, operation: () => Promise<unknown>): Promise<boolean> {
  if (!firestoreWritesAvailable) return false;
  try {
    await operation();
    return true;
  } catch (error) {
    if (isFirestorePermissionDenied(error)) {
      firestoreWritesAvailable = false;
      console.warn(`${label} skipped: Firestore writes are not permitted for this Firebase project.`);
      return false;
    }
    console.warn(`${label} failed:`, firebaseMessage(error));
    return false;
  }
}

async function safeFirestoreList<T>(
  label: string,
  operation: () => Promise<{ docs: Array<{ id: string; data: () => T }> }>
): Promise<Array<T & { id: string }>> {
  try {
    const snap = await operation();
    return snap.docs.map(d => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as Array<T & { id: string }>;
  } catch (error) {
    console.warn(`${label} failed; returning an empty list:`, firebaseMessage(error));
    return [];
  }
}

// ─── Gemini AI Setup (Removed in favor of Ollama) ───────────────
// const aiModel = null;

// ─── PostgreSQL Setup ──────────────────────────────────────────────────────────
// FIX: Single configuration strategy — DATABASE_URL takes priority, individual
// env vars used only when DATABASE_URL is absent. Previously both were supplied
// simultaneously which caused silent conflicts.
const POSTGRES_ENABLED = process.env.POSTGRES_ENABLED !== 'false';
const pgPool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL })
  : new Pool({
      host:     process.env.PGHOST     || 'localhost',
      port:     Number(process.env.PGPORT || 5432),
      user:     process.env.PGUSER     || 'postgres',
      password: process.env.PGPASSWORD || '',
      database: process.env.PGDATABASE || 'smartfactory',
    });

let postgresAvailable = false;

async function initPostgres(): Promise<void> {
  if (!POSTGRES_ENABLED) {
    console.log('PostgreSQL disabled via POSTGRES_ENABLED=false.');
    return;
  }
  try {
    await pgPool.query('SELECT 1');
    postgresAvailable = true;

    await pgPool.query(`CREATE TABLE IF NOT EXISTS machines (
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
    );`);

    await pgPool.query(`CREATE TABLE IF NOT EXISTS operations (
      id             SERIAL PRIMARY KEY,
      worker_id      TEXT NOT NULL,
      machine_id     VARCHAR,
      operation_code INTEGER NOT NULL,
      timestamp      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      FOREIGN KEY (machine_id) REFERENCES machines(id) ON DELETE SET NULL
    );`);

    await pgPool.query(`CREATE TABLE IF NOT EXISTS alerts (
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
    );`);

    await pgPool.query(`CREATE TABLE IF NOT EXISTS users (
      uid           VARCHAR PRIMARY KEY,
      code          TEXT NOT NULL,
      name          TEXT NOT NULL,
      qualification TEXT,
      role          TEXT,
      email         TEXT,
      last_active   TIMESTAMPTZ,
      is_online     BOOLEAN DEFAULT false
    );`);

    console.log('PostgreSQL initialised successfully.');
  } catch (error) {
    postgresAvailable = false;
    console.warn('PostgreSQL unavailable, running with Firebase only:', (error as Error).message);
  }
}

// ─── Machine Management Logic ──────────────────────────────────────────────────
async function performMachineControl(machineId: string, action: 'STOP' | 'RESET' | 'MAINTENANCE') {
  let newStatus: any = action === 'STOP' ? 'STOPPED' : (action === 'RESET' ? 'NORMAL' : 'MAINTENANCE');
  
  // Update PostgreSQL
  if (postgresAvailable) {
    try { await pgPool.query('UPDATE machines SET status = $1, updated_at = NOW() WHERE id = $2', [newStatus, machineId]); } catch (e) {}
  }
  await safeFirestoreWrite('Machine control Firestore update', () =>
    updateDoc(doc(db, 'machines', machineId), { status: newStatus, updatedAt: serverTimestamp() })
  );
  
  const cached = memoryMachinesCache.get(machineId);
  if (cached) {
    memoryMachinesCache.set(machineId, { ...cached, status: newStatus });
  }

  // Broadcast the status change immediately
  if (globalIo) {
    globalIo.emit('telemetry-update', {
      machineId,
      status: newStatus,
      parameters: cached?.parameters || {},
      workerId: cached?.workerId,
      workerName: cached?.workerName
    });
  }
  
  return newStatus;
}

async function performThresholdUpdate(machineId: string, maxTemperature?: number, maxSpeed?: number) {
  const updates: any = {};
  if (maxTemperature !== undefined) updates['thresholds.maxTemperature'] = maxTemperature;
  if (maxSpeed !== undefined) updates['thresholds.maxSpeed'] = maxSpeed;
  updates.updatedAt = serverTimestamp();
  
  await safeFirestoreWrite('Threshold Firestore update', () =>
    updateDoc(doc(db, 'machines', machineId), updates)
  );

  // Update PostgreSQL
  if (postgresAvailable) {
    const pgUpdates: string[] = [];
    const pgValues: any[] = [];
    let valIdx = 1;
    
    if (maxTemperature !== undefined) {
      pgUpdates.push(`thresholds = jsonb_set(COALESCE(thresholds, '{}'::jsonb), '{maxTemperature}', $${valIdx})`);
      pgValues.push(maxTemperature);
      valIdx++;
    }
    if (maxSpeed !== undefined) {
      pgUpdates.push(`thresholds = jsonb_set(COALESCE(thresholds, '{}'::jsonb), '{maxSpeed}', $${valIdx})`);
      pgValues.push(maxSpeed);
      valIdx++;
    }

    if (pgUpdates.length > 0) {
      pgValues.push(machineId);
      try { await pgPool.query(`UPDATE machines SET ${pgUpdates.join(', ')}, updated_at = NOW() WHERE id = $${valIdx}`, pgValues); } catch (e) {}
    }
  }
}

// ─── DB Operations ─────────────────────────────────────────────────────────────

interface MachineValues {
  name?:       string;
  type?:       string;
  location?:   string;
  status?:     string;
  parameters?: Record<string, unknown>;
  updated_at?: Date;
}

// FIX: upsertMachine now persists name, type and location so the PG table is
// fully populated — previously those columns were always left NULL.
async function upsertMachine(machineId: string, values: MachineValues): Promise<void> {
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
    [machineId, values.name || null, values.type || null, values.location || null,
     values.status || 'NORMAL', values.parameters || {}, values.updated_at || new Date()]
  );
}

interface AlertInsert {
  type: string; message: string; sender: string;
  machineId?: string; machineName?: string; parameter?: string;
  value?: number; threshold?: number; status?: string;
}

async function insertAlert(alert: AlertInsert): Promise<void> {
  if (!postgresAvailable) return;
  await pgPool.query(
    `INSERT INTO alerts (type, message, sender, machine_id, machine_name, parameter, value, threshold, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [alert.type, alert.message, alert.sender,
     alert.machineId || null, alert.machineName || null,
     alert.parameter || null, alert.value ?? null, alert.threshold ?? null,
     alert.status || 'NEW']
  );
}

async function insertOperation(workerId: string, machineId: string, operationCode: number): Promise<void> {
  if (!postgresAvailable) return;
  await pgPool.query(
    `INSERT INTO operations (worker_id, machine_id, operation_code) VALUES ($1, $2, $3)`,
    [workerId, machineId, operationCode]
  );
}

// ─── Telemetry Analysis ─────────────────────────────────────────────────────────

async function analyzeTelemetry(machineId: string, parameters: Record<string, unknown>): Promise<string> {
  try {
    const snap = await getDoc(doc(db, 'machines', machineId));
    const thresholds: Record<string, number> = snap?.exists()
      ? (snap.data() as { thresholds?: Record<string, number> }).thresholds || {}
      : {};
    const p = parameters || {};
    const probs: string[] = [];

    const temp = (p['temperature'] ?? p['temp'] ?? p['temperature_c']) as number | undefined;
    if (typeof temp === 'number') {
      const max = (thresholds['maxTemperature'] ?? thresholds['max_temp'] ?? thresholds['temperatureMax']) as number | undefined;
      if (typeof max === 'number' && temp > max) probs.push(`temperature too high (${temp} > ${max})`);
    }

    // FIX: corrected 'consomation' typo — both spellings accepted for backwards compat
    const cons = (p['consumption'] ?? p['consommation'] ?? p['consomation'] ?? p['energy']) as number | undefined;
    if (typeof cons === 'number') {
      const max = (thresholds['maxConsumption'] ?? thresholds['maxConsumptionAmps'] ?? thresholds['max_consommation']) as number | undefined;
      if (typeof max === 'number' && cons > max) probs.push(`high consumption (${cons} > ${max})`);
    }

    const pressure = (p['pressure'] ?? p['pression']) as number | undefined;
    if (typeof pressure === 'number') {
      const max = (thresholds['maxPressure'] ?? thresholds['max_pressure']) as number | undefined;
      if (typeof max === 'number' && pressure > max) probs.push(`pressure too high (${pressure} > ${max})`);
    }

    const failed = (p['failedPieces'] ?? p['failed_pieces'] ?? p['rejected'] ?? p['defects'] ?? p['failed']) as number | undefined;
    if (typeof failed === 'number') {
      const max = (thresholds['maxFailedPieces'] ?? thresholds['maxFailed'] ?? thresholds['acceptableRejects']) as number | undefined;
      if (typeof max === 'number' && max > 0) {
        if (failed > max) probs.push(`failed pieces (${failed} > ${max})`);
      } else if (failed > 0) {
        probs.push(`failed pieces detected (${failed})`);
      }
    }

    const vib = p['vibration'] as number | undefined;
    if (typeof vib === 'number') {
      const max = (thresholds['maxVibration'] ?? thresholds['max_vibration']) as number | undefined;
      if (typeof max === 'number' && vib > max) probs.push(`vibration too high (${vib} > ${max})`);
    }

    return probs.length ? probs.join('; ') : 'Unknown or unspecified sensor error';
  } catch (err) {
    console.warn('analyzeTelemetry failed:', err);
    return 'Error analyzing telemetry';
  }
}

async function checkWorkerOnline(workerId: string): Promise<boolean> {
  if (onlineWorkers.has(workerId)) return true;
  if (postgresAvailable) {
    try {
      const res = await pgPool.query('SELECT is_online FROM users WHERE uid = $1', [workerId]);
      if (res.rows.length > 0) return !!res.rows[0].is_online;
    } catch (err) {
      console.warn('PG checkWorkerOnline failed, falling back to Firestore:', (err as Error).message);
    }
  }
  try {
    const snap = await getDoc(doc(db, 'users', workerId));
    return snap.exists() ? !!(snap.data() as { isOnline?: boolean }).isOnline : false;
  } catch (err) {
    console.warn('Firestore checkWorkerOnline failed:', (err as Error).message);
    return false;
  }
}

// ─── Sample Data ───────────────────────────────────────────────────────────────
// FIX: Single source of seeding (removed duplicate seedMachines() from App.tsx).
// Uses stable document IDs so re-runs are idempotent.
async function populateSampleData(): Promise<void> {
  if (!firestoreWritesAvailable && !postgresAvailable) {
    console.log('Sample data seeding skipped because persistence writes are disabled.');
    return;
  }
  try {
    const snap = await getDocs(query(collection(db, 'machines'), limit(1)));
    if (!snap.empty) { console.log('📊 Sample data already exists, skipping.'); return; }
    console.log('🚀 Populating sample data…');

    const machines = [
      { id: 'MACH001', name: 'Presse Hydraulique A1',    type: 'Presse Hydraulique',    location: 'Atelier Nord, Ligne 1',       status: 'STOPPED',     parameters: { temperature: 25.0, pressure: 0, speed: 0, vibration: 0 }, thresholds: { maxTemperature: 100, maxPressure: 10, maxSpeed: 5000, maxVibration: 100 } },
      { id: 'MACH002', name: 'Robot de Soudage R1',      type: 'Robot de Soudage',      location: 'Atelier Sud, Ligne 2',        status: 'STOPPED',     parameters: { temperature: 25.0, pressure: 0, speed: 0, vibration: 0 }, thresholds: { maxTemperature: 120, maxPressure: 5,  maxSpeed: 2000, maxVibration: 50  } },
      { id: 'MACH003', name: "Centre d'Usinage C1",      type: "Centre d'Usinage",      location: 'Atelier Est, Ligne 3',        status: 'STOPPED',     parameters: { temperature: 25.0, pressure: 0, speed: 0, vibration: 0 }, thresholds: { maxTemperature: 80,  maxPressure: 3,  maxSpeed: 8000, maxVibration: 30  } },
      { id: 'MACH004', name: 'Convoyeur Automatique CV1', type: 'Système de Convoyage',  location: 'Zone de Transit',             status: 'STOPPED',     parameters: { temperature: 25.0, pressure: 0, speed: 0, vibration: 0 }, thresholds: { maxTemperature: 60,  maxPressure: 2,  maxSpeed: 1000, maxVibration: 20  } },
      { id: 'MACH005', name: 'Four de Traitement T1',    type: 'Four Industriel',        location: 'Atelier Ouest, Zone Chaleur', status: 'STOPPED',     parameters: { temperature: 25.0, pressure: 0, speed: 0, vibration: 0 }, thresholds: { maxTemperature: 200, maxPressure: 3,  maxSpeed: 100,  maxVibration: 15  } },
    ];

    const workers = [
      { uid: 'OUV001', code: 'OUV001', name: 'Jean Dupont',     qualification: 'Q3', role: 'OPERATOR',  email: 'jean@factory.com' },
      { uid: 'OUV002', code: 'OUV002', name: 'Marie Martin',    qualification: 'Q2', role: 'OPERATOR',  email: 'marie@factory.com' },
      { uid: 'OUV003', code: 'OUV003', name: 'Pierre Durand',   qualification: 'Q1', role: 'TECHNICIAN', email: 'pierre@factory.com' },
      { uid: 'OUV004', code: 'OUV004', name: 'Sophie Leroy',    qualification: 'Q3', role: 'MANAGER',    email: 'sophie@factory.com' },
    ];

    for (let i = 0; i < machines.length; i++) {
      const { id, ...data } = machines[i];
      const assignedWorker = workers[i % workers.length]; // Cycle through workers
      
      const machineData = { 
        ...data, 
        workerId: assignedWorker.uid, 
        workerName: assignedWorker.name,
        updatedAt: serverTimestamp() 
      };

      memoryMachinesCache.set(id, { id, ...machineData });

      await safeFirestoreWrite(`Sample machine ${id} Firestore seed`, () =>
        setDoc(doc(db, 'machines', id), machineData)
      );
      await upsertMachine(id, { ...machineData, updated_at: new Date() });
    }

    for (const worker of workers) {
      await safeFirestoreWrite(`Sample worker ${worker.uid} Firestore seed`, () =>
        setDoc(doc(db, 'users', worker.uid), { ...worker, lastActive: serverTimestamp(), isOnline: true })
      );
      if (postgresAvailable) {
        await pgPool.query(
          `INSERT INTO users (uid, code, name, qualification, role, email, last_active, is_online)
           VALUES ($1, $2, $3, $4, $5, $6, NOW(), true)
           ON CONFLICT (uid) DO UPDATE SET
             code = EXCLUDED.code, name = EXCLUDED.name, qualification = EXCLUDED.qualification,
             role = EXCLUDED.role, email = EXCLUDED.email, last_active = NOW(), is_online = true`,
          [worker.uid, worker.code, worker.name, worker.qualification, worker.role, worker.email]
        );
      }
      // NEW: Ensure local state matches seeded/existing data
      onlineWorkers.add(worker.uid);
    }

    console.log('🎉 Sample data (machines & workers) populated successfully!');
  } catch (error) {
    console.warn('Sample data seeding skipped:', firebaseMessage(error));
  }
}

// NEW: Helper to restore onlineWorkers state from DB on startup
async function restoreOnlineStatus(): Promise<void> {
  console.log('🔄 Restoring worker online status...');
  if (postgresAvailable) {
    try {
      const res = await pgPool.query('SELECT uid FROM users WHERE is_online = true');
      res.rows.forEach(r => onlineWorkers.add(r.uid));
    } catch (err) {
      console.warn('PG restoreOnlineStatus failed:', err);
    }
  }
  try {
    const snap = await getDocs(query(collection(db, 'users')));
    snap.docs.forEach(d => {
      if ((d.data() as { isOnline?: boolean }).isOnline) {
        onlineWorkers.add(d.id);
      }
    });
  } catch (err) {
    console.warn('Firestore restoreOnlineStatus failed:', err);
  }
  // ALWAYS add sample workers to the online set in development
  // to ensure simulation works even if Firestore writes/persistence is disabled.
  const sampleWorkerUids = ['OUV001', 'OUV002', 'OUV003', 'OUV004'];
  sampleWorkerUids.forEach(uid => onlineWorkers.add(uid));

  console.log(`✅ ${onlineWorkers.size} workers restored to online state (including sample workers).`);
}

// Helper to restore machines in-memory cache from Firestore on startup
async function restoreMachinesCache(): Promise<void> {
  console.log('🔄 Restoring machines in-memory cache...');
  try {
    const list = await safeFirestoreList<any>('Firestore restoreMachinesCache', () => getDocs(collection(db, 'machines')));
    for (const m of list) {
      memoryMachinesCache.set(m.id, m);
    }
    console.log(`✅ ${memoryMachinesCache.size} machines restored to cache.`);
  } catch (err) {
    console.warn('Firestore restoreMachinesCache failed:', err);
  }
}

// ─── Middleware ────────────────────────────────────────────────────────────────

// FIX: All /api/* read routes now require a valid Firebase ID token.
// Uses the Firebase Auth REST API — no firebase-admin SDK required.
async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization header' });
    return;
  }
  const idToken = authHeader.slice(7);
  try {
    const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseConfig['apiKey']}`;
    const r   = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    if (!r.ok) throw new Error('Token rejected');
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized — invalid or expired token' });
  }
}

function requireApiKey(req: Request, res: Response, next: NextFunction): void {
  const configured = process.env.IOT_API_KEY;
  const apiKeyRequired = process.env.IOT_API_KEY_REQUIRED !== 'false';
  const auth     = req.headers['authorization'];
  const incoming = (req.headers['x-api-key'] as string | undefined)
    ?? (req.query['api_key'] as string | undefined)
    ?? (auth?.startsWith('Bearer ') ? auth.slice(7) : undefined);

  if (apiKeyRequired && configured && incoming !== configured) {
    res.status(401).json({ error: 'Unauthorized — Invalid API Key' });
    return;
  }
  next();
}

// ─── Server Bootstrap ──────────────────────────────────────────────────────────
let globalIo: Server;

async function startServer(): Promise<void> {
  await initPostgres();
  await populateSampleData();
  await restoreOnlineStatus();
  await restoreMachinesCache();

  const app = express();
  app.use(express.json());

  const httpServer = createServer(app);

  const allowedOrigin = process.env.APP_URL || 'http://localhost:3000';
  
  // Keep a global reference to io for machine control broadcasts
  globalIo = new Server(httpServer, {
    cors: { origin: allowedOrigin, methods: ['GET', 'POST'] },
  });
  const io = globalIo;

  const PORT = Number(process.env.PORT || 3000);

  // ── Socket.IO ──────────────────────────────────────────────────────────────
  io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    socket.on('send-alert', async (alert: AlertInsert) => {
      const outgoing = {
        ...alert,
        id:        randomUUID(), // FIX: crypto UUID instead of Math.random()
        timestamp: new Date().toISOString(),
      };
      io.emit('new-alert', outgoing);
      try { await insertAlert({ ...alert, status: 'NEW' }); }
      catch (err) { console.error('Failed to persist alert:', err); }
    });

    socket.on('disconnect', () => console.log('User disconnected:', socket.id));
  });

  // ── REST endpoints ─────────────────────────────────────────────────────────
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', postgres: postgresAvailable }));

  // FIX: Protected. FIX: Firestore fallback when PostgreSQL unavailable.
  app.get('/api/machines', requireAuth, async (_req, res) => {
    if (postgresAvailable) {
      try { return res.json((await pgPool.query('SELECT * FROM machines ORDER BY updated_at DESC')).rows); }
      catch (err) { console.error('PG /api/machines failed, falling back to cache/Firestore:', err); }
    }
    // Return from in-memory cache as fallback, falling back to Firestore if empty
    if (memoryMachinesCache.size > 0) {
      return res.json(Array.from(memoryMachinesCache.values()));
    }
    res.json(await safeFirestoreList('Firestore /api/machines', () => getDocs(collection(db, 'machines'))));
  });

  app.get('/api/alerts', requireAuth, async (_req, res) => {
    if (postgresAvailable) {
      try { return res.json((await pgPool.query('SELECT * FROM alerts ORDER BY timestamp DESC LIMIT 50')).rows); }
      catch (err) { console.error('PG /api/alerts failed, falling back to Firestore:', err); }
    }
    res.json(await safeFirestoreList('Firestore /api/alerts', () =>
      getDocs(query(collection(db, 'alerts'), orderBy('timestamp', 'desc'), limit(50)))
    ));
  });

  app.get('/api/workers', requireAuth, async (_req, res) => {
    if (postgresAvailable) {
      try { return res.json((await pgPool.query('SELECT uid, name, qualification, role, is_online FROM users')).rows); }
      catch (err) { console.error('PG /api/workers failed, falling back to cache/Firestore:', err); }
    }
    // Return from in-memory cache as fallback, falling back to Firestore if empty
    if (memoryWorkersCache.size > 0) {
      return res.json(Array.from(memoryWorkersCache.values()));
    }
    res.json(await safeFirestoreList('Firestore /api/workers', () => getDocs(collection(db, 'users'))));
  });

  app.get('/api/operations', requireAuth, async (_req, res) => {
    if (postgresAvailable) {
      try { return res.json((await pgPool.query('SELECT * FROM operations ORDER BY timestamp DESC LIMIT 50')).rows); }
      catch (err) { console.error('PG /api/operations failed, falling back to Firestore:', err); }
    }
    res.json(await safeFirestoreList('Firestore /api/operations', () =>
      getDocs(query(collection(db, 'operations'), orderBy('timestamp', 'desc'), limit(50)))
    ));
  });

  app.post('/api/admin/control', requireAuth, async (req, res) => {
    const { machineId, action } = req.body;
    try {
      const newStatus = await performMachineControl(machineId, action);
      res.json({ success: true, status: newStatus });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/admin/thresholds', requireAuth, async (req, res) => {
    const { machineId, maxTemperature, maxSpeed } = req.body;
    try {
      await performThresholdUpdate(machineId, maxTemperature, maxSpeed);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // ── Add Machine ─────────────────────────────────────────────────────────────
  app.post('/api/admin/machines', requireAuth, async (req, res) => {
    const { name, type, location, parameters, thresholds } = req.body;
    if (!name?.trim() || !type?.trim()) {
      return res.status(400).json({ error: 'Name and type are required' });
    }
    const machineId = `MACH${String(Date.now()).slice(-6)}`;
    const machineData = {
      id: machineId,
      name: name.trim(),
      type: type.trim(),
      location: location?.trim() || '',
      status: 'NORMAL' as const,
      parameters: parameters || { temperature: 25, pressure: 1, speed: 0, vibration: 0, piecesProduced: 0, failedPieces: 0, cycleTime: 0 },
      thresholds: thresholds || { maxTemperature: 100, maxPressure: 10, maxSpeed: 5000, maxVibration: 100 },
      updatedAt: new Date().toISOString(),
    };
    try {
      // Persist to PostgreSQL
      await upsertMachine(machineId, { name: machineData.name, type: machineData.type, location: machineData.location, status: machineData.status, parameters: machineData.parameters, updated_at: new Date() });
      // Persist to Firestore
      await safeFirestoreWrite('Add machine Firestore', () =>
        setDoc(doc(db, 'machines', machineId), { ...machineData, updatedAt: serverTimestamp() })
      );
      // Update in-memory cache
      memoryMachinesCache.set(machineId, machineData);
      // Broadcast to all connected clients
      io.emit('machine-added', machineData);
      return res.json({ success: true, machine: machineData });
    } catch (err) {
      console.error('Failed to add machine:', err);
      return res.status(500).json({ error: (err as Error).message });
    }
  });

  // ── Delete Machine ──────────────────────────────────────────────────────────
  app.delete('/api/admin/machines/:id', requireAuth, async (req, res) => {
    const machineId = req.params.id;
    if (!machineId) {
      return res.status(400).json({ error: 'Machine ID is required' });
    }
    try {
      // Delete from PostgreSQL
      if (postgresAvailable) {
        try { await pgPool.query('DELETE FROM machines WHERE id = $1', [machineId]); }
        catch (e) { console.warn('PG delete machine failed (non-fatal):', (e as Error).message); }
      }
      // Delete from Firestore
      await safeFirestoreWrite('Delete machine Firestore', () =>
        deleteDoc(doc(db, 'machines', machineId))
      );
      // Remove from in-memory cache
      memoryMachinesCache.delete(machineId);
      // Broadcast to all connected clients
      io.emit('machine-deleted', { machineId });
      return res.json({ success: true, machineId });
    } catch (err) {
      console.error('Failed to delete machine:', err);
      return res.status(500).json({ error: (err as Error).message });
    }
  });

  app.post('/api/ai/analyze', requireAuth, async (req, res) => {
    const { prompt, history, context: clientContext } = req.body;
    if (!prompt) return res.status(400).json({ error: 'Prompt is required' });

    try {
      console.log('[AI] Starting analysis with Ollama. Context provided:', !!clientContext);
      let context: any = clientContext || { timestamp: new Date().toISOString() };

      if (!clientContext) {
        if (postgresAvailable) {
          console.log('[AI] Fetching context from PostgreSQL');
          try {
            const [machines, alerts, workers] = await Promise.all([
              pgPool.query('SELECT id, name, status, parameters, location FROM machines'),
              pgPool.query('SELECT type, message, timestamp FROM alerts ORDER BY timestamp DESC LIMIT 10'),
              pgPool.query('SELECT name, is_online, role FROM users')
            ]);
            context.machines = machines.rows;
            context.recentAlerts = alerts.rows;
            context.workers = workers.rows;
          } catch (err) {
            console.warn('[AI] PG fetch failed, falling back to Firestore:', err);
            postgresAvailable = false;
          }
        }

        if (!postgresAvailable || !context.machines) {
          console.log('[AI] Fetching context from Firestore');
          const [machines, recentAlerts, workers] = await Promise.all([
            safeFirestoreList('Firestore AI machines context', () => getDocs(collection(db, 'machines'))),
            safeFirestoreList('Firestore AI alerts context', () =>
              getDocs(query(collection(db, 'alerts'), orderBy('timestamp', 'desc'), limit(10)))
            ),
            safeFirestoreList('Firestore AI workers context', () => getDocs(collection(db, 'users')))
          ]);
          context.machines = machines;
          context.recentAlerts = recentAlerts;
          context.workers = workers;
        }
      }

      console.log(`[AI] Starting local deterministic analysis for: "${prompt}"`);
      
      const { answerQuestion } = await import('./src/lib/qa-agent');
      
      const answer = await answerQuestion(prompt, context);

      console.log('[AI] QA Result:', answer);
      res.json({ text: answer });
    } catch (err: any) {
      console.error('[AI ANALYST ERROR]:', err);
      res.status(500).json({ error: err.message || 'Failed to analyze data with QA Agent' });
    }
  });

    // IoT ingestion — protected by API key, not user auth
  app.post('/api/iot/data', requireApiKey, async (req, res) => {
    let { machineId, parameters, status, workerId } = req.body as {
      machineId: string; parameters: Record<string, unknown>; status?: string; workerId?: string;
    };

    if (!machineId || typeof machineId !== 'string') {
      return res.status(400).json({ error: 'machineId is required and must be a string' });
    }

    // FIX: Validate status against allowed enum values. Preserve existing if omitted.
    const validStatuses = ['NORMAL', 'STOPPED', 'MAINTENANCE', 'ERROR'];
    const cachedMachine = memoryMachinesCache.get(machineId);
    let safeStatus = validStatuses.includes(status ?? '') ? status! : (cachedMachine ? cachedMachine.status : 'NORMAL');
    
    // If the machine is currently STOPPED or MAINTENANCE via admin control, 
    // we ignore NORMAL telemetry status from simulators to prevent override.
    if (status === 'NORMAL' && cachedMachine && (cachedMachine.status === 'STOPPED' || cachedMachine.status === 'MAINTENANCE')) {
      safeStatus = cachedMachine.status;
    }

    // ─── Enforcement: Machine must have an online operator to be active ────────
    if (safeStatus === 'NORMAL' || safeStatus === 'ERROR') {
      if (!workerId) {
        console.log(`[ENFORCEMENT] Machine ${machineId} forced to STOPPED: No worker assigned.`);
        safeStatus = 'STOPPED';
      } else {
        const isOnline = await checkWorkerOnline(workerId);
        if (!isOnline) {
          console.log(`[ENFORCEMENT] Machine ${machineId} forced to STOPPED: Worker ${workerId} is offline.`);
          safeStatus = 'STOPPED';
        }
      }
    }

    // Ensure we have a worker name for the UI if possible
    let workerName = req.body.workerName;
    if (workerId && !workerName && postgresAvailable) {
      try {
        const result = await pgPool.query('SELECT name FROM users WHERE uid = $1', [workerId]);
        if (result.rows.length > 0) {
          workerName = result.rows[0].name;
        }
      } catch (err) { /* ignore */ }
    }

    // FINAL ENFORCEMENT: If we still don't have a worker name, force STOPPED
    // This prevents "NORMAL" machines with "No operator assigned" in the UI
    if ((safeStatus === 'NORMAL' || safeStatus === 'ERROR') && !workerName) {
      console.log(`[ENFORCEMENT] Machine ${machineId} forced to STOPPED: Worker name missing.`);
      safeStatus = 'STOPPED';
    }

    // If forced to STOPPED, zero out operational parameters and clear worker info
    if (safeStatus === 'STOPPED') {
      parameters = {
        ...parameters,
        temperature: 25.0,
        pressure: 0,
        speed: 0,
        vibration: 0,
        piecesProduced: 0,
        failedPieces: 0,
        cycleTime: 0
      };
      // Ensure worker info is cleared when machine is stopped
      workerId = undefined;
      workerName = undefined;
    }

    try {
      try { 
        await upsertMachine(machineId, { 
          status: safeStatus, 
          parameters: parameters || {}, 
          updated_at: new Date(),
          // Persist worker info
          ...(workerId && { last_worker_id: workerId })
        }); 
      }
      catch (err) { console.warn('upsertMachine failed (non-fatal):', (err as Error).message); }

      await safeFirestoreWrite('Telemetry Firestore machine update', () =>
        updateDoc(doc(db, 'machines', machineId), {
          ...(parameters && { parameters }),
          status: safeStatus,
          updatedAt: serverTimestamp(),
          // Persist worker info for UI
          ...(workerId && { workerId: workerId }),
          ...(workerName && { workerName: workerName })
        })
      );

      // Update in-memory cache
      const cached = memoryMachinesCache.get(machineId) || { id: machineId };
      memoryMachinesCache.set(machineId, {
        ...cached,
        ...(parameters && { parameters }),
        status: safeStatus,
        updatedAt: new Date().toISOString(),
        workerId: workerId,
        workerName: workerName
      });

      publishMqtt(`${MQTT_BASE_TOPIC}/${machineId}`, { machineId, parameters: parameters || {}, status: safeStatus, ts: new Date().toISOString() });

      if (safeStatus === 'ERROR' || (status === 'NORMAL' && safeStatus === 'STOPPED')) {
        const problemDesc = safeStatus === 'ERROR' 
          ? await analyzeTelemetry(machineId, parameters || {})
          : 'FORCED STOP: No active operator detected';
          
        const alertPayload = {
          id:        randomUUID(),
          type:      safeStatus === 'ERROR' ? 'CRITICAL' : 'WARNING',
          message:   `ALERTE: Machine ${machineId}: ${problemDesc}`,
          timestamp: new Date().toISOString(),
          sender:    'SERVER ENFORCEMENT',
        };
        io.emit('new-alert', alertPayload);
        try { await insertAlert({ type: alertPayload.type, message: alertPayload.message, sender: alertPayload.sender, machineId, machineName: machineId, status: 'NEW' }); }
        catch (err) { console.warn('insertAlert failed (non-fatal):', (err as Error).message); }
        publishMqtt(`${MQTT_BASE_TOPIC}/${machineId}/alert`, alertPayload);
      }

      io.emit('telemetry-update', {
        machineId,
        status: safeStatus,
        parameters,
        workerId: workerId,
        workerName: workerName
      });

      return res.json({ status: 'success', message: `Machine ${machineId} accepted as ${safeStatus}` });
    } catch (error) {
      console.error('Unexpected error in /api/iot/data:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  app.post('/api/iot/worker-status', requireApiKey, async (req, res) => {
    const { workerUid, isOnline, name, qualification, team } = req.body;
    if (!workerUid || typeof workerUid !== 'string') {
      return res.status(400).json({ error: 'workerUid is required' });
    }

    try {
      if (postgresAvailable) {
        await pgPool.query(
          `INSERT INTO users (uid, code, name, qualification, team, is_online, last_active)
           VALUES ($1, $1, $2, $3, $4, $5, NOW())
           ON CONFLICT (uid) DO UPDATE SET 
             is_online = EXCLUDED.is_online, 
             last_active = NOW()`,
          [workerUid, name || 'Unknown', qualification || 'Q1', team || 'EQ-A', isOnline]
        );
      }

      await safeFirestoreWrite('Worker Firestore status update', () =>
        updateDoc(doc(db, 'users', workerUid), {
          isOnline,
          lastActive: serverTimestamp(),
          // Update details if provided
          ...(name && { name }),
          ...(qualification && { qualification }),
          ...(team && { team })
        })
      );

      // Update in-memory cache
      memoryWorkersCache.set(workerUid, {
        uid: workerUid,
        isOnline,
        name: name || (memoryWorkersCache.get(workerUid)?.name || 'Unknown'),
        qualification: qualification || (memoryWorkersCache.get(workerUid)?.qualification || 'Q1'),
        team: team || (memoryWorkersCache.get(workerUid)?.team || 'EQ-A'),
        lastActive: new Date().toISOString()
      });

      if (isOnline) {
        onlineWorkers.add(workerUid);
      } else {
        onlineWorkers.delete(workerUid);
      }

      io.emit('worker-status', { 
        uid: workerUid, 
        isOnline, 
        name: memoryWorkersCache.get(workerUid).name, 
        qualification: memoryWorkersCache.get(workerUid).qualification, 
        team: memoryWorkersCache.get(workerUid).team 
      });
      return res.json({ status: 'success' });
    } catch (error) {
      console.error('Unexpected error in /api/iot/worker-status:', error);
      return res.status(500).json({ error: 'Internal server error' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
  }

  httpServer.listen(PORT, '0.0.0.0', () => console.log(`Server running on http://localhost:${PORT}`));
}

startServer();
