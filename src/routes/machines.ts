import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { listMachines, controlMachine, setThresholds } from '../controllers/MachineController.js';

const router = Router();

router.get ('/',                requireAuth, listMachines);
router.post('/admin/control',   requireAuth, controlMachine);
router.post('/admin/thresholds', requireAuth, setThresholds);

export default router;
