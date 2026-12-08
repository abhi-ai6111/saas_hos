import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import {
  buildAllowedOrigins,
  createMedosApiRouter,
  ensureBackendReady,
} from './backend/src/app.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  await ensureBackendReady();

  const app = express();
  const allowedOrigins = buildAllowedOrigins();

  app.use(
    '/api',
    cors((req, callback) => {
      const originHeader = req.headers.origin;
      const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
      if (!origin) {
        callback(null, { origin: true, credentials: true });
        return;
      }

      const rawHost = req.headers['x-forwarded-host'] || req.headers.host || '';
      const hostValue = Array.isArray(rawHost) ? rawHost[0] : rawHost;
      const forwardedHost = hostValue.split(',')[0].trim();
      let isSameHost = false;
      if (forwardedHost) {
        try {
          isSameHost = new URL(origin).host === forwardedHost;
        } catch {
          isSameHost = false;
        }
      }

      if (allowedOrigins.includes(origin) || isSameHost) {
        callback(null, {
          origin: true,
          credentials: true,
          allowedHeaders: [
            'Content-Type',
            'Authorization',
            'x-medos-role',
            'x-medos-tenant',
            'x-medos-doctor-id',
          ],
        });
        return;
      }

      callback(new Error(`Origin ${origin} not permitted by MedOS CORS policy`));
    })
  );

  // Mount the MedOS Modular Monolith API at /api/v1
  app.use('/api/v1', createMedosApiRouter());

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[MedOS Full-Stack] App & API running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[MedOS Full-Stack] Startup error:', err);
  process.exit(1);
});
