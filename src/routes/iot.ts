import { Router } from 'express';
import { requireApiKey }    from '../middleware/auth.js';
import { receiveTelemetry } from '../controllers/MachineController.js';
import { updateWorkerStatus } from '../controllers/WorkerController.js';

const router = Router();

router.post('/data',          requireApiKey, receiveTelemetry);
router.post('/worker-status', requireApiKey, updateWorkerStatus);

export default router;
