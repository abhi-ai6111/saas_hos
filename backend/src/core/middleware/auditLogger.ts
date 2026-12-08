import type { NextFunction, Request, Response } from 'express';
import { db } from '../db/firebaseClient.js';
import { sha256Digest } from '../security/cryptoService.js';

let lastChainHash = 'GENESIS_MEDOS_AUDIT_CHAIN';

export interface AuditLogEntry {
  id: string;
  tenantId: string;
  actorUid: string;
  actorRole: string;
  method: string;
  path: string;
  action: string;
  statusCode: number;
  timestamp: string;
  previousHash: string;
  entryHash: string;
}

export async function writeAuditEvent(params: {
  tenantId: string;
  actorUid: string;
  actorRole: string;
  method: string;
  path: string;
  action: string;
  statusCode: number;
}): Promise<AuditLogEntry> {
  const id = `audit-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const timestamp = new Date().toISOString();
  const payload = JSON.stringify({
    id,
    ...params,
    timestamp,
    previousHash: lastChainHash,
  });
  const entryHash = sha256Digest(payload);
  const entry: AuditLogEntry = {
    id,
    ...params,
    timestamp,
    previousHash: lastChainHash,
    entryHash,
  };
  lastChainHash = entryHash;

  await db.setDoc(`tenants/${params.tenantId}/audit_logs`, id, entry as unknown as Record<string, unknown>);
  return entry;
}

/**
 * Immutable Audit Middleware: automatically writes every state-changing CRUD request
 * (POST, PUT, PATCH, DELETE) to tenants/{tenantId}/audit_logs after completion.
 */
export function immutableAuditMiddleware(req: Request, res: Response, next: NextFunction): void {
  const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
  if (!isMutation) {
    next();
    return;
  }

  res.on('finish', () => {
    const tenantId = req.auth?.tenantId || req.params.id || 'citycare';
    const actorUid = req.auth?.uid || 'anonymous';
    const actorRole = req.auth?.role || 'UNKNOWN';
    const action = `${req.method.toUpperCase()} ${req.baseUrl}${req.path}`;
    void writeAuditEvent({
      tenantId,
      actorUid,
      actorRole,
      method: req.method.toUpperCase(),
      path: req.originalUrl,
      action,
      statusCode: res.statusCode,
    }).catch((err) => {
      console.error('[MedOS Audit] Failed to write immutable audit log:', err);
    });
  });

  next();
}
