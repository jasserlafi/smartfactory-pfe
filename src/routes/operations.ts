import { Router } from 'express';
import { requireAuth }    from '../middleware/auth.js';
import { listOperations } from '../controllers/OperationController.js';

const router = Router();

router.get('/', requireAuth, listOperations);

export default router;
