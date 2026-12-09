import { Request, Response } from 'express';
import { randomUUID }         from 'crypto';
import {
  getAllMachines,
  updateMachineStatus,
  updateMachineThresholds,
  upsertMachine,
  analyzeTelemetry,
} from '../models/Machine.js';
import { insertAlert }         from '../models/Alert.js';
import { checkWorkerOnline, getWorkerName } from '../models/Worker.js';
import { memoryMachinesCache } from '../services/machineCache.js';
import { publishMqtt, MQTT_BASE_TOPIC } from '../config/mqtt.js';
import { getIo }               from '../socket/index.js';

const VALID_STATUSES = new Set(['NORMAL', 'STOPPED', 'MAINTENANCE', 'ERROR']);

// GET /api/machines
export async function listMachines(_req: Request, res: Response): Promise<void> {
  try {
    res.json(await getAllMachines());
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
}

// POST /api/admin/control   { machineId, action }
export async function controlMachine(req: Request, res: Response): Promise<void> {
  const { machineId, action } = req.body as { machineId: string; action: 'STOP' | 'RESET' | 'MAINTENANCE' };
  try {
    const newStatus =
      action === 'STOP'        ? 'STOPPED'     :
      action === 'RESET'       ? 'NORMAL'      :
      action === 'MAINTENANCE' ? 'MAINTENANCE' : 'NORMAL';

    await updateMachineStatus(machineId, newStatus);

    const cached = memoryMachinesCache.get(machineId);
    if (cached) memoryMachinesCache.set(machineId, { ...cached, status: newStatus });

    getIo().emit('telemetry-update', {
      machineId,
      status:     newStatus,
      parameters: cached?.parameters ?? {},
      workerId:   cached?.workerId,
      workerName: cached?.workerName,
    });

    res.json({ success: true, status: newStatus });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
}

// POST /api/admin/thresholds   { machineId, maxTemperature?, maxSpeed? }
export async function setThresholds(req: Request, res: Response): Promise<void> {
  const { machineId, maxTemperature, maxSpeed } = req.body;
  try {
    await updateMachineThresholds(machineId, maxTemperature, maxSpeed);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
}

// POST /api/iot/data
export async function receiveTelemetry(req: Request, res: Response): Promise<void> {
  let { machineId, parameters, status, workerId, workerName } = req.body as {
    machineId:   string;
    parameters:  Record<string, unknown>;
    status?:     string;
    workerId?:   string;
    workerName?: string;
  };

  if (!machineId || typeof machineId !== 'string') {
    res.status(400).json({ error: 'machineId is required and must be a string' });
    return;
  }

  // ── Status normalisation ──────────────────────────────────────────────────
  const cached  = memoryMachinesCache.get(machineId);
  let safeStatus = VALID_STATUSES.has(status ?? '')
    ? status!
    : (cached?.status ?? 'NORMAL');

  // Admin-controlled stopped/maintenance machines cannot be overridden by simulators
  if (
    status === 'NORMAL' &&
    cached &&
    (cached.status === 'STOPPED' || cached.status === 'MAINTENANCE')
  ) {
    safeStatus = cached.status;
  }

  // ── Operator enforcement ──────────────────────────────────────────────────
  if (safeStatus === 'NORMAL' || safeStatus === 'ERROR') {
    if (!workerId) {
      console.log(`[ENFORCE] ${machineId} → STOPPED: no worker assigned.`);
      safeStatus = 'STOPPED';
    } else {
      const online = await checkWorkerOnline(workerId);
      if (!online) {
        console.log(`[ENFORCE] ${machineId} → STOPPED: worker ${workerId} offline.`);
        safeStatus = 'STOPPED';
      }
    }
  }

  // Resolve worker name if missing
  if (workerId && !workerName) {
    workerName = (await getWorkerName(workerId)) ?? undefined;
  }

  if ((safeStatus === 'NORMAL' || safeStatus === 'ERROR') && !workerName) {
    console.log(`[ENFORCE] ${machineId} → STOPPED: worker name missing.`);
    safeStatus = 'STOPPED';
  }

  // Zero-out parameters when stopped
  if (safeStatus === 'STOPPED') {
    parameters  = { ...parameters, temperature: 25, pressure: 0, speed: 0, vibration: 0, piecesProduced: 0 };
    workerId    = undefined;
    workerName  = undefined;
  }

  try {
    // ── Persist ──────────────────────────────────────────────────────────────
    await upsertMachine(machineId, {
      status:    safeStatus,
      parameters,
      updated_at: new Date(),
      ...(workerId && { last_worker_id: workerId }),
    });

    // Update in-memory cache
    memoryMachinesCache.set(machineId, {
      ...(cached ?? { id: machineId }),
      parameters,
      status:     safeStatus,
      updatedAt:  new Date().toISOString(),
      workerId,
      workerName,
    });

    // ── MQTT ─────────────────────────────────────────────────────────────────
    publishMqtt(`${MQTT_BASE_TOPIC}/${machineId}`, {
      machineId, parameters, status: safeStatus, ts: new Date().toISOString(),
    });

    // ── Alert on ERROR or forced stop ─────────────────────────────────────────
    const wasForced = status === 'NORMAL' && safeStatus === 'STOPPED';
    if (safeStatus === 'ERROR' || wasForced) {
      const problemDesc = safeStatus === 'ERROR'
        ? await analyzeTelemetry(machineId, parameters)
        : 'FORCED STOP: No active operator detected';

      const alertPayload = {
        id:        randomUUID(),
        type:      safeStatus === 'ERROR' ? 'CRITICAL' : 'WARNING',
        message:   `ALERTE: Machine ${machineId}: ${problemDesc}`,
        timestamp: new Date().toISOString(),
        sender:    'SERVER ENFORCEMENT',
      };

      getIo().emit('new-alert', alertPayload);
      await insertAlert({
        type:        alertPayload.type,
        message:     alertPayload.message,
        sender:      alertPayload.sender,
        machineId,
        machineName: machineId,
        status:      'NEW',
      }).catch(err => console.warn('insertAlert failed (non-fatal):', err));

      publishMqtt(`${MQTT_BASE_TOPIC}/${machineId}/alert`, alertPayload);
    }

    // ── Socket broadcast ──────────────────────────────────────────────────────
    getIo().emit('telemetry-update', { machineId, status: safeStatus, parameters, workerId, workerName });

    res.json({ status: 'success', message: `Machine ${machineId} accepted as ${safeStatus}` });
  } catch (err) {
    console.error('Unexpected error in receiveTelemetry:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}
