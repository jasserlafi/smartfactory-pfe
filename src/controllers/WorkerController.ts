import { Request, Response } from 'express';
import { getAllWorkers, upsertWorkerStatus, memoryWorkersCache } from '../models/Worker.js';
import { getIo } from '../socket/index.js';

// GET /api/workers
export async function listWorkers(_req: Request, res: Response): Promise<void> {
  try {
    res.json(await getAllWorkers());
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
}

// POST /api/iot/worker-status
export async function updateWorkerStatus(req: Request, res: Response): Promise<void> {
  const { workerUid, isOnline, name, qualification, team } = req.body as {
    workerUid:     string;
    isOnline:      boolean;
    name?:         string;
    qualification?: string;
    team?:         string;
  };

  if (!workerUid || typeof workerUid !== 'string') {
    res.status(400).json({ error: 'workerUid is required' });
    return;
  }

  try {
    await upsertWorkerStatus(workerUid, isOnline, name, qualification, team);

    const cached = memoryWorkersCache.get(workerUid);
    getIo().emit('worker-status', {
      uid:           workerUid,
      isOnline,
      name:          cached?.name          ?? name          ?? 'Unknown',
      qualification: cached?.qualification ?? qualification ?? 'Q1',
      team:          team ?? '',
    });

    res.json({ status: 'success' });
  } catch (err) {
    console.error('Unexpected error in updateWorkerStatus:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}
