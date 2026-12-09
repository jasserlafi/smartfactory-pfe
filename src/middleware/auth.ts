import { Request, Response, NextFunction } from 'express';
import { firebaseApiKey } from '../config/database.js';

// ── Firebase JWT auth (no firebase-admin SDK needed) ───────────────────────────

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization header' });
    return;
  }
  const idToken = authHeader.slice(7);
  try {
    const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseApiKey}`;
    const r = await fetch(url, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ idToken }),
    });
    if (!r.ok) throw new Error('Token rejected');
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized — invalid or expired token' });
  }
}

// ── IoT API key ────────────────────────────────────────────────────────────────

export function requireApiKey(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const configured       = process.env.IOT_API_KEY;
  const apiKeyRequired   = process.env.IOT_API_KEY_REQUIRED !== 'false';
  const authHeader       = req.headers['authorization'];
  const incoming =
    (req.headers['x-api-key'] as string | undefined) ??
    (req.query['api_key']     as string | undefined) ??
    (authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined);

  if (apiKeyRequired && configured && incoming !== configured) {
    res.status(401).json({ error: 'Unauthorized — Invalid API Key' });
    return;
  }
  next();
}
