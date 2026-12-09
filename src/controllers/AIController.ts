import { Request, Response } from 'express';
import { buildFactoryContext, runAIAnalysis } from '../services/aiService.js';

// POST /api/ai/analyze   { prompt, history?, context? }
export async function analyzeWithAI(req: Request, res: Response): Promise<void> {
  const { prompt, context: clientContext } = req.body as {
    prompt:    string;
    history?:  unknown[];
    context?:  Record<string, unknown>;
  };

  if (!prompt) {
    res.status(400).json({ error: 'Prompt is required' });
    return;
  }

  try {
    const context = clientContext ?? await buildFactoryContext();
    const text    = await runAIAnalysis(prompt, context);
    res.json({ text });
  } catch (err: unknown) {
    console.error('[AIController] error:', err);
    res.status(500).json({ error: (err as Error).message ?? 'AI analysis failed' });
  }
}
