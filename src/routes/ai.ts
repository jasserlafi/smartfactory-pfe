import { Router }     from 'express';
import { requireAuth } from '../middleware/auth.js';
import { analyzeWithAI } from '../controllers/AIController.js';

const router = Router();

router.post('/analyze', requireAuth, analyzeWithAI);

export default router;
