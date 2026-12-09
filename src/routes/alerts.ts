import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { listAlerts }  from '../controllers/AlertController.js';

const router = Router();

router.get('/', requireAuth, listAlerts);

export default router;
