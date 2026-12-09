import {
  collection, doc, getDocs, updateDoc, setDoc, getDoc, serverTimestamp,
} from 'firebase/firestore';
import {
  db, pgPool, postgresAvailable,
  safeFirestoreWrite, safeFirestoreList,
} from '../config/database.js';

export interface UserProfile {
  uid:           string;
  code:          string;
  name:          string;
  qualification: 'Q1' | 'Q2' | 'Q3';
  role:          'admin' | 'user' | 'supervisor' | 'worker' | string;
  email:         string;
  lastActive?:   unknown;
  isOnline?:     boolean;
}

// ── In-memory online set (single source of truth for enforcement) ───────────────
export const onlineWorkers = new Set<string>();

// ── In-memory cache (fallback when both DBs unavailable) ──────────────────────
export const memoryWorkersCache = new Map<string, UserProfile>();

// ── Read ───────────────────────────────────────────────────────────────────────

export async function getAllWorkers(): Promise<Partial<UserProfile>[]> {
  if (postgresAvailable) {
    try {
      const res = await pgPool.query(
        'SELECT uid, name, qualification, role, is_online FROM users'
      );
      return res.rows;
    } catch (err) {
      console.error('PG getAllWorkers failed, falling back to cache/Firestore:', err);
    }
  }
  if (memoryWorkersCache.size > 0) return Array.from(memoryWorkersCache.values());
  return safeFirestoreList<UserProfile>('Firestore getAllWorkers', () =>
    getDocs(collection(db, 'users'))
  );
}

export async function checkWorkerOnline(workerId: string): Promise<boolean> {
  if (onlineWorkers.has(workerId)) return true;
  if (postgresAvailable) {
    try {
      const res = await pgPool.query('SELECT is_online FROM users WHERE uid = $1', [workerId]);
      if (res.rows.length > 0) return !!res.rows[0].is_online;
    } catch (err) {
      console.warn('PG checkWorkerOnline failed, falling back to Firestore:', err);
    }
  }
  try {
    const snap = await getDoc(doc(db, 'users', workerId));
    return snap.exists() ? !!(snap.data() as UserProfile).isOnline : false;
  } catch {
    return false;
  }
}

export async function getWorkerName(workerId: string): Promise<string | null> {
  if (postgresAvailable) {
    try {
      const res = await pgPool.query('SELECT name FROM users WHERE uid = $1', [workerId]);
      if (res.rows.length > 0) return res.rows[0].name as string;
    } catch { /* fall through */ }
  }
  return memoryWorkersCache.get(workerId)?.name ?? null;
}

// ── Write ──────────────────────────────────────────────────────────────────────

export async function upsertWorkerStatus(
  workerUid: string,
  isOnline: boolean,
  name?: string,
  qualification?: string,
  team?: string
): Promise<void> {
  if (postgresAvailable) {
    await pgPool.query(
      `INSERT INTO users (uid, code, name, qualification, is_online, last_active)
       VALUES ($1, $1, $2, $3, $4, NOW())
       ON CONFLICT (uid) DO UPDATE SET
         is_online   = EXCLUDED.is_online,
         last_active = NOW()`,
      [workerUid, name ?? 'Unknown', qualification ?? 'Q1', isOnline]
    );
  }

  await safeFirestoreWrite('Firestore worker status update', () =>
    updateDoc(doc(db, 'users', workerUid), {
      isOnline,
      lastActive: serverTimestamp(),
      ...(name          && { name }),
      ...(qualification && { qualification }),
      ...(team          && { team }),
    })
  );

  // Update in-memory cache
  const existing = memoryWorkersCache.get(workerUid) ?? ({} as UserProfile);
  memoryWorkersCache.set(workerUid, {
    ...existing,
    uid:           workerUid,
    code:          workerUid,
    isOnline,
    name:          name          ?? existing.name          ?? 'Unknown',
    qualification: (qualification ?? existing.qualification ?? 'Q1') as UserProfile['qualification'],
    role:          existing.role ?? 'worker',
    email:         existing.email ?? '',
    lastActive:    new Date().toISOString(),
  });

  if (isOnline) onlineWorkers.add(workerUid);
  else          onlineWorkers.delete(workerUid);
}

export async function seedWorkers(workers: UserProfile[]): Promise<void> {
  for (const worker of workers) {
    await safeFirestoreWrite(`Seed worker ${worker.uid}`, () =>
      setDoc(doc(db, 'users', worker.uid), {
        ...worker,
        lastActive: serverTimestamp(),
        isOnline:   true,
      })
    );
    if (postgresAvailable) {
      await pgPool.query(
        `INSERT INTO users (uid, code, name, qualification, role, email, last_active, is_online)
         VALUES ($1, $2, $3, $4, $5, $6, NOW(), true)
         ON CONFLICT (uid) DO UPDATE SET
           code = EXCLUDED.code, name = EXCLUDED.name,
           qualification = EXCLUDED.qualification, role = EXCLUDED.role,
           email = EXCLUDED.email, last_active = NOW(), is_online = true`,
        [worker.uid, worker.code, worker.name, worker.qualification, worker.role, worker.email]
      );
    }
    onlineWorkers.add(worker.uid);
  }
}

export async function restoreOnlineStatus(): Promise<void> {
  console.log('Restoring worker online status…');
  if (postgresAvailable) {
    try {
      const res = await pgPool.query('SELECT uid FROM users WHERE is_online = true');
      res.rows.forEach((r: { uid: string }) => onlineWorkers.add(r.uid));
    } catch (err) {
      console.warn('PG restoreOnlineStatus failed:', err);
    }
  }
  try {
    const snap = await getDocs(collection(db, 'users'));
    snap.docs.forEach(d => {
      if ((d.data() as UserProfile).isOnline) onlineWorkers.add(d.id);
    });
  } catch (err) {
    console.warn('Firestore restoreOnlineStatus failed:', err);
  }
  // Always add sample workers in development
  ['OUV001', 'OUV002', 'OUV003', 'OUV004'].forEach(uid => onlineWorkers.add(uid));
  console.log(`${onlineWorkers.size} workers restored to online state.`);
}
