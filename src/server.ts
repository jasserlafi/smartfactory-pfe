import 'dotenv/config';
import express             from 'express';
import { createServer }    from 'http';
import { Server }          from 'socket.io';
import { createServer as createViteServer } from 'vite';
import path                from 'path';
import { fileURLToPath }   from 'url';

import { initPostgres }     from './config/database.js';
import { initMqtt }         from './config/mqtt.js';
import { initSocket }       from './socket/index.js';
import { populateSampleData } from './services/seedService.js';
import { restoreOnlineStatus } from './models/Worker.js';

import machineRoutes    from './routes/machines.js';
import alertRoutes      from './routes/alerts.js';
import workerRoutes     from './routes/workers.js';
import operationRoutes  from './routes/operations.js';
import iotRoutes        from './routes/iot.js';
import aiRoutes         from './routes/ai.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

async function startServer(): Promise<void> {
  // ── Infrastructure setup ────────────────────────────────────────────────────
  await initPostgres();
  initMqtt();
  await populateSampleData();
  await restoreOnlineStatus();

  // ── Express ─────────────────────────────────────────────────────────────────
  const app        = express();
  const httpServer = createServer(app);

  app.use(express.json());

  // ── Socket.IO ───────────────────────────────────────────────────────────────
  const allowedOrigin = process.env.APP_URL || 'http://localhost:3000';
  const io = new Server(httpServer, {
    cors: { origin: allowedOrigin, methods: ['GET', 'POST'] },
  });
  initSocket(io);

  // ── Routes ───────────────────────────────────────────────────────────────────
  app.get('/api/health', (_req, res) =>
    res.json({ status: 'ok' })
  );

  app.use('/api/machines',   machineRoutes);
  app.use('/api/alerts',     alertRoutes);
  app.use('/api/workers',    workerRoutes);
  app.use('/api/operations', operationRoutes);
  app.use('/api/iot',        iotRoutes);
  app.use('/api/ai',         aiRoutes);

  // ── Static / Vite ────────────────────────────────────────────────────────────
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: { server: httpServer } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) =>
      res.sendFile(path.join(distPath, 'index.html'))
    );
  }

  // ── Listen ───────────────────────────────────────────────────────────────────
  const PORT = Number(process.env.PORT || 3000);
  httpServer.listen(PORT, '0.0.0.0', () =>
    console.log(`Server running on http://localhost:${PORT}`)
  );
}

startServer();
