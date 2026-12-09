import { Request, Response } from 'express';
import { getAllOperations }   from '../models/Operation.js';

// GET /api/operations
export async function listOperations(_req: Request, res: Response): Promise<void> {
  try {
    res.json(await getAllOperations());
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
}
