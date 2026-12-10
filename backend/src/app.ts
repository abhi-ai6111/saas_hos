import path from 'node:path';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response, Router } from 'express';
import { getLocalUploadsDir, getStorageMode, initializeDataLayer } from './core/db/firebaseClient.js';
import { seedInitialDataIfEmpty } from './core/db/seedService.js';
import { immutableAuditMiddleware } from './core/middleware/auditLogger.js';
import { authenticateRequest } from './core/middleware/rbacGuard.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { billingRouter } from './modules/billing/billing.routes.js';
import { dischargeRouter } from './modules/discharge/discharge.routes.js';
import { emrRouter } from './modules/emr/emr.routes.js';
import { expensesRouter } from './modules/expenses/expenses.routes.js';
import { exportRouter } from './modules/export/export.routes.js';
import { ipdRouter } from './modules/ipd/ipd.routes.js';
import { labRouter } from './modules/lab/lab.routes.js';
import { migrationRouter } from './modules/migration/migration.routes.js';
import { opdRouter } from './modules/opd/opd.routes.js';
import { patientsRouter } from './modules/patients/patients.routes.js';
import { pharmacyRouter } from './modules/pharmacy/pharmacy.routes.js';
import { syncRouter } from './modules/sync/sync.routes.js';
import { tenantsRouter } from './modules/tenants/tenants.routes.js';

let bootPromise: Promise<void> | null = null;

export function ensureBackendReady(): Promise<void> {
  if (!bootPromise) {
    bootPromise = (async () => {
      await initializeDataLayer();
      await seedInitialDataIfEmpty();
    })();
  }
  return bootPromise;
}

export function buildAllowedOrigins(): string[] {
  const defaults = ['http://localhost:3000', 'http://127.0.0.1:3000'];
  const envOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const appUrl = process.env.APP_URL?.trim();
  if (appUrl && appUrl !== 'MY_APP_URL') {
    envOrigins.push(appUrl);
  }
  return Array.from(new Set([...defaults, ...envOrigins]));
}

export function createMedosApiRouter(): Router {
  const api = Router();

  api.use(express.json({ limit: '12mb' }));
  api.use(express.urlencoded({ extended: true, limit: '12mb' }));

  // Ensure Firebase/Emulator data store and seed data are initialized before serving requests
  api.use(async (_req, _res, next) => {
    try {
      await ensureBackendReady();
      next();
    } catch (err) {
      next(err);
    }
  });

  // Healthcheck endpoint (no PII exposed)
  api.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'medos-modular-monolith',
      storageMode: getStorageMode(),
      timestamp: new Date().toISOString(),
    });
  });

  // Public Authentication Routes (Login / Patient Portal Sign-In / Session Check)
  api.use('/auth', authRouter);

  // Auth, Tenant Context, and Immutable Audit Logger for all protected API routes
  api.use(authenticateRequest);
  api.use(immutableAuditMiddleware);

  // Confined local uploads download route (authenticated + strict path boundary + RBAC check)
  api.get('/uploads/*', (req, res) => {
    const auth = req.auth;
    const rawRel = String((req.params as Record<string, string>)[0] || '');
    if (auth?.role === 'SAAS_SUPPORT') {
      res.status(403).json({ error: 'SaaS Support cannot download tenant clinical or financial documents' });
      return;
    }
    if (rawRel.includes('/expenses/') && auth?.role !== 'HOSPITAL_ADMIN') {
      res.status(403).json({ error: 'Expense receipts are restricted to Hospital Admin' });
      return;
    }
    const uploadsRoot = getLocalUploadsDir();
    const resolved = path.resolve(uploadsRoot, rawRel);
    if (!resolved.startsWith(uploadsRoot + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path' });
      return;
    }
    res.sendFile(resolved, (err) => {
      if (err && !res.headersSent) {
        res.status(404).json({ error: 'Uploaded file not found' });
      }
    });
  });

  // Modular Monolith Feature Routes
  api.use('/tenants', expensesRouter); // /tenants/:id/expenses/* (Hospital Admin Exclusive)
  api.use('/tenants', exportRouter); // /tenants/:tenantId/export (Hospital Admin Exclusive Zero Lock-In)
  api.use('/tenants', tenantsRouter);
  api.use('/patients', patientsRouter);
  api.use('/opd', opdRouter);
  api.use('/emr', emrRouter);
  api.use('/pharmacy', pharmacyRouter);
  api.use('/lab', labRouter);
  api.use('/ipd', ipdRouter);
  api.use('/discharge', dischargeRouter);
  api.use('/billing', billingRouter);
  api.use('/migration', migrationRouter);
  api.use('/sync', syncRouter); // /sync/batch (Idempotent Offline Sync Engine)

  // Explicit JSON 404 for unmatched API endpoints (prevent falling through to SPA HTML)
  api.use((req, res) => {
    res.status(404).json({ error: `API endpoint not found: ${req.method} ${req.originalUrl}` });
  });

  // Structured JSON error handler
  api.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Internal server error';
    console.error('[MedOS API Error]', message);
    res.status(500).json({ error: message });
  });

  return api;
}

export function createStandaloneBackendApp() {
  const app = express();
  const allowedOrigins = buildAllowedOrigins();

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} not permitted by MedOS CORS policy`));
      },
      credentials: true,
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'x-medos-role',
        'x-medos-tenant',
        'x-medos-doctor-id',
      ],
    })
  );

  app.use('/api/v1', createMedosApiRouter());
  return app;
}
