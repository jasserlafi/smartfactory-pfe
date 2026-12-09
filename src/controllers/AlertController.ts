import { Request, Response } from 'express';
import { getAllAlerts, insertAlert, AlertInsert } from '../models/Alert.js';
import { randomUUID } from 'crypto';
import { getIo }      from '../socket/index.js';

// GET /api/alerts
export async function listAlerts(_req: Request, res: Response): Promise<void> {
  try {
    res.json(await getAllAlerts());
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
}

// Called by Socket.IO handler — not an HTTP endpoint
export async function broadcastAlert(alert: AlertInsert): Promise<void> {
  const outgoing = {
    ...alert,
    id:        randomUUID(),
    timestamp: new Date().toISOString(),
  };
  getIo().emit('new-alert', outgoing);
  await insertAlert({ ...alert, status: 'NEW' }).catch(err =>
    console.error('Failed to persist alert:', err)
  );
}
