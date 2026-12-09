import { collection, getDocs, query, orderBy, limit } from 'firebase/firestore';
import { db, pgPool, postgresAvailable, safeFirestoreList } from '../config/database.js';

export interface OperationLog {
  id?:            number;
  workerId:       string;
  machineId:      string;
  operationCode:  number;
  timestamp?:     unknown;
}

export async function getAllOperations(): Promise<OperationLog[]> {
  if (postgresAvailable) {
    try {
      const res = await pgPool.query('SELECT * FROM operations ORDER BY timestamp DESC LIMIT 50');
      return res.rows as OperationLog[];
    } catch (err) {
      console.error('PG getAllOperations failed, falling back to Firestore:', err);
    }
  }
  return safeFirestoreList<OperationLog>('Firestore getAllOperations', () =>
    getDocs(query(collection(db, 'operations'), orderBy('timestamp', 'desc'), limit(50)))
  );
}

export async function insertOperation(
  workerId: string,
  machineId: string,
  operationCode: number
): Promise<void> {
  if (!postgresAvailable) return;
  await pgPool.query(
    'INSERT INTO operations (worker_id, machine_id, operation_code) VALUES ($1, $2, $3)',
    [workerId, machineId, operationCode]
  );
}
