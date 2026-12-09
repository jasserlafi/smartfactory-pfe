import { Router } from 'express';
import { requireAuth, requireApiKey } from '../middleware/auth.js';
import { listWorkers, updateWorkerStatus } from '../controllers/WorkerController.js';

const router = Router();

router.get ('/',      requireAuth,   listWorkers);
router.post('/status', requireApiKey, updateWorkerStatus);

export default router;
