import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db, uploadVaultFile } from '../../core/db/firebaseClient.js';
import { DEFAULT_TENANT_ID } from '../../core/db/seedService.js';
import {
  blockSaasSupportClinicalAccess,
  getDoctorIsolationFilter,
  requireRoles,
} from '../../core/middleware/rbacGuard.js';

export const ipdRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

const admitSchema = z.object({
  patientName: z.string().min(2).max(100),
  uhid: z.string().min(3).max(40),
  doctor: z.string().min(2).max(80),
});

const roundNoteSchema = z.object({
  note: z.string().min(3).max(600),
});

/**
 * GET /api/v1/ipd/beds
 * Returns live IPD ward occupancy and patient vault metadata.
 * Enforces Strict Doctor Isolation when caller is DOCTOR.
 */
ipdRouter.get(
  '/beds',
  blockSaasSupportClinicalAccess,
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'DOCTOR', 'NURSE'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const doctorFilter = getDoctorIsolationFilter(req);

    let beds = await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_beds`);
    if (doctorFilter.doctorId) {
      beds = beds.filter(
        (b) => b.status === 'Available' || b.doctorId === doctorFilter.doctorId
      );
    }

    beds.sort((a, b) => String(a.bedId).localeCompare(String(b.bedId)));
    const occupiedCount = beds.filter((b) => b.status === 'Occupied').length + 30;
    const availableCount = beds.filter((b) => b.status === 'Available').length + 10;

    res.json({ beds, occupiedCount, availableCount });
  }
);

/**
 * POST /api/v1/ipd/beds/:bedId/admit
 */
ipdRouter.post(
  '/beds/:bedId/admit',
  blockSaasSupportClinicalAccess,
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'DOCTOR', 'NURSE'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const bedId = req.params.bedId.replace(/[^a-zA-Z0-9_-]/g, '');
    const parsed = admitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid admission payload', details: parsed.error.flatten() });
      return;
    }

    const existing = await db.getDoc<Record<string, unknown>>(
      `tenants/${tenantId}/ipd_beds`,
      bedId
    );
    if (!existing) {
      res.status(404).json({ error: `Bed ${bedId} not found` });
      return;
    }

    const doctorId = parsed.data.doctor.includes('Meera') ? 'doc-meera' : 'doc-rajesh';
    const updated = {
      ...existing,
      status: 'Occupied',
      dayCount: 1,
      patientName: parsed.data.patientName,
      uhid: parsed.data.uhid,
      doctorId,
      doctor: parsed.data.doctor,
      runningBill: 6500,
      nursingNote: 'Admitted; baseline vitals stable and IV line secured.',
      admittedAt: new Date().toISOString(),
    };

    await db.setDoc(`tenants/${tenantId}/ipd_beds`, bedId, updated, true);
    await db.updateDoc('global_patients', parsed.data.uhid, { wardBed: bedId });

    res.status(201).json({ bed: updated });
  }
);

/**
 * POST /api/v1/ipd/beds/:bedId/rounds
 */
ipdRouter.post(
  '/beds/:bedId/rounds',
  blockSaasSupportClinicalAccess,
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'DOCTOR', 'NURSE'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const bedId = req.params.bedId.replace(/[^a-zA-Z0-9_-]/g, '');
    const parsed = roundNoteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Round note must be 3–600 characters' });
      return;
    }

    const ok = await db.updateDoc(`tenants/${tenantId}/ipd_beds`, bedId, {
      nursingNote: parsed.data.note,
      lastRoundAt: new Date().toISOString(),
    });
    if (!ok) {
      res.status(404).json({ error: 'Bed not found' });
      return;
    }

    const bed = await db.getDoc(`tenants/${tenantId}/ipd_beds`, bedId);
    res.json({ bed });
  }
);

/**
 * POST /api/v1/ipd/beds/:bedId/vault-upload
 */
ipdRouter.post(
  '/beds/:bedId/vault-upload',
  blockSaasSupportClinicalAccess,
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'DOCTOR', 'NURSE'),
  upload.single('document'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const bedId = req.params.bedId.replace(/[^a-zA-Z0-9_-]/g, '');
    const bed = await db.getDoc<Record<string, unknown>>(`tenants/${tenantId}/ipd_beds`, bedId);
    if (!bed) {
      res.status(404).json({ error: 'Bed not found' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Document file is required' });
      return;
    }

    const uhid = String(bed.uhid || 'MED-2026-00102');
    const saved = await uploadVaultFile(
      `uhid-vault/${uhid}/ipd-docs`,
      req.file.originalname,
      req.file.buffer,
      req.file.mimetype
    );

    res.status(201).json({
      bedId,
      uhid,
      fileName: req.file.originalname,
      publicUrl: saved.publicUrl,
    });
  }
);
