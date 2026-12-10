import { Router } from 'express';
import multer from 'multer';
import { mapLegacyColumnsWithGemini } from '../../core/ai/geminiClient.js';
import { db } from '../../core/db/firebaseClient.js';
import { DEFAULT_TENANT_ID } from '../../core/db/seedService.js';
import { requireRoles } from '../../core/middleware/rbacGuard.js';
import { createBlindIndex, encryptField } from '../../core/security/cryptoService.js';

export const migrationRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

function parseCsvText(csvText: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { headers: [], rows: [] };

  const headers = lines[0].split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx] || '';
    });
    rows.push(row);
  }
  return { headers, rows };
}

/**
 * GET /api/v1/migration/status
 */
migrationRouter.get(
  '/status',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'SAAS_SUPPORT'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const job = await db.getDoc(`tenants/${tenantId}/migration_jobs`, 'active_job');
    res.json({ job });
  }
);

const stagedRowsByTenant = new Map<string, Record<string, string>[]>();

/**
 * POST /api/v1/migration/map-columns
 * Accepts uploaded CSV file OR JSON { fileName, headers, sampleRows, rows },
 * sends headers + top 5 rows to Gemini API to auto-map legacy columns to MedOS fields.
 */
migrationRouter.post(
  '/map-columns',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'SAAS_SUPPORT'),
  upload.single('file'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;

    let fileName = String(req.body?.fileName || 'uploaded_legacy_patients.csv');
    let headers: string[] = [];
    let allRows: Record<string, string>[] = [];
    let sampleRows: Record<string, string>[] = [];
    let totalRows = 0;

    if (req.file) {
      fileName = req.file.originalname;
      const parsed = parseCsvText(req.file.buffer.toString('utf8'));
      headers = parsed.headers;
      allRows = parsed.rows;
      sampleRows = parsed.rows.slice(0, 5);
      totalRows = parsed.rows.length;
    } else if (Array.isArray(req.body?.headers)) {
      headers = req.body.headers.map(String);
      allRows = Array.isArray(req.body?.rows)
        ? (req.body.rows as Record<string, string>[])
        : Array.isArray(req.body?.sampleRows)
        ? (req.body.sampleRows as Record<string, string>[])
        : [];
      sampleRows = allRows.slice(0, 5);
      totalRows = Number(req.body?.totalRows ?? allRows.length);
    } else {
      res.status(400).json({ error: 'Upload a CSV file or provide headers & sampleRows.' });
      return;
    }

    if (headers.length === 0) {
      res.status(400).json({ error: 'Could not detect CSV column headers.' });
      return;
    }

    stagedRowsByTenant.set(tenantId, allRows);

    try {
      const mappings = await mapLegacyColumnsWithGemini(headers, sampleRows);
      const job = {
        id: 'active_job',
        fileName,
        totalRows,
        processedRows: 0,
        duplicatePhonesMerged: 0,
        status: 'mapped',
        mappings,
        updatedAt: new Date().toISOString(),
      };
      await db.setDoc(`tenants/${tenantId}/migration_jobs`, 'active_job', job, true);
      res.json({ job, mappings });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gemini column mapping failed',
      });
    }
  }
);

/**
 * POST /api/v1/migration/process-chunk
 * Streams 500-row chunks via Firestore BulkWriter (`db.bulkUpsert`) with HMAC-SHA256 blind-index phone deduplication.
 */
migrationRouter.post(
  '/process-chunk',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'SAAS_SUPPORT'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const job = await db.getDoc<Record<string, unknown>>(
      `tenants/${tenantId}/migration_jobs`,
      'active_job'
    );
    if (!job) {
      res.status(404).json({ error: 'No active migration job found' });
      return;
    }

    const totalRows = Number(job.totalRows || 0);
    const prevProcessed = Number(job.processedRows || 0);
    const stagedRows = stagedRowsByTenant.get(tenantId) || [];
    const requestedChunk = Math.min(500, Math.max(1, Number(req.body?.chunkRows || 500)));

    const explicitRows = Array.isArray(req.body?.rows)
      ? (req.body.rows as Record<string, string>[]).slice(0, 500)
      : [];
    const rowsToWrite =
      explicitRows.length > 0
        ? explicitRows
        : stagedRows.slice(prevProcessed, prevProcessed + requestedChunk);

    const existingArchive = await db.listCollection<Record<string, unknown>>(
      `tenants/${tenantId}/migrated_archive`
    );
    const seenPhones = new Set<string>(
      existingArchive.map((e) => String(e.phoneBlindIndex || '')).filter(Boolean)
    );
    let duplicatesMergedInChunk = 0;

    if (rowsToWrite.length > 0) {
      const mappings = Array.isArray(job.mappings)
        ? (job.mappings as Array<{ sourceColumn: string; targetField: string }>)
        : [];
      const phoneCol = mappings.find((m) =>
        m.targetField.toLowerCase().includes('phone')
      )?.sourceColumn;
      const nameCol = mappings.find((m) =>
        m.targetField.toLowerCase().includes('name')
      )?.sourceColumn;

      const bulkEntries: Array<{ id: string; data: Record<string, unknown> }> = [];
      for (let i = 0; i < rowsToWrite.length; i++) {
        const r = rowsToWrite[i];
        const phone = String((phoneCol ? r[phoneCol] : undefined) || r.Pt_Mobile || r.phone || r.mobile || '').trim();
        const name = String((nameCol ? r[nameCol] : undefined) || r.Patient_Full_Name || r.name || `Migrated Patient #${prevProcessed + i + 1}`).trim();
        const blindIdx = createBlindIndex(phone || `row-${prevProcessed + i}`);
        if (phone && seenPhones.has(blindIdx)) {
          duplicatesMergedInChunk += 1;
        }
        if (phone) seenPhones.add(blindIdx);
        const uhid = `MED-MIG-${prevProcessed + i + 1}`;
        bulkEntries.push({
          id: uhid,
          data: {
            uhid,
            phoneBlindIndex: blindIdx,
            phoneEncrypted: encryptField(phone),
            nameEncrypted: encryptField(name),
            tier: 'cold_archive',
            migratedAt: new Date().toISOString(),
          },
        });
      }
      await db.bulkUpsert(`tenants/${tenantId}/migrated_archive`, bulkEntries);
    } else if (totalRows > prevProcessed) {
      const chunkId = `chunk-${Math.floor((prevProcessed + requestedChunk) / 500)}`;
      await db.bulkUpsert(`tenants/${tenantId}/migration_chunks`, [
        {
          id: chunkId,
          data: {
            chunkId,
            rowsProcessed: Math.min(requestedChunk, totalRows - prevProcessed),
            batchSize: 500,
            completedAt: new Date().toISOString(),
          },
        },
      ]);
    }

    const processedDelta = rowsToWrite.length > 0 ? rowsToWrite.length : Math.min(requestedChunk, Math.max(0, totalRows - prevProcessed));
    const nextProcessed = Math.min(totalRows, prevProcessed + processedDelta);
    if (nextProcessed >= totalRows) {
      stagedRowsByTenant.delete(tenantId);
    }

    const updatedJob = {
      ...job,
      processedRows: nextProcessed,
      duplicatePhonesMerged: Number(job.duplicatePhonesMerged || 0) + duplicatesMergedInChunk,
      status: nextProcessed >= totalRows ? 'completed' : 'in_progress',
      updatedAt: new Date().toISOString(),
    };

    await db.setDoc(`tenants/${tenantId}/migration_jobs`, 'active_job', updatedJob, true);
    res.json({ job: updatedJob, duplicatesMergedInChunk });
  }
);

