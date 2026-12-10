import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db, uploadVaultFile } from '../../core/db/firebaseClient.js';
import { DEFAULT_TENANT_ID } from '../../core/db/seedService.js';
import {
  assertDoctorOwnership,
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
  dailyRate: z.coerce.number().positive().optional(),
  admissionReason: z.string().max(300).optional(),
});

const roundNoteSchema = z.object({
  note: z.string().min(3).max(600),
});

/**
 * GET /api/v1/ipd/beds
 * Returns live IPD ward occupancy and patient vault documents.
 */
ipdRouter.get(
  '/beds',
  blockSaasSupportClinicalAccess,
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const doctorFilter = getDoctorIsolationFilter(req);

    let beds = await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_beds`);
    if (doctorFilter.doctorId) {
      beds = beds.filter(
        (b) =>
          b.status === 'Available' ||
          !b.doctorId ||
          b.doctorId === doctorFilter.doctorId
      );
    }

    beds.sort((a, b) => String(a.bedId).localeCompare(String(b.bedId)));
    const occupiedCount = beds.filter((b) => b.status === 'Occupied').length;
    const availableCount = beds.filter((b) => b.status === 'Available').length;

    res.json({ beds, occupiedCount, availableCount });
  }
);

/**
 * POST /api/v1/ipd/beds/:bedId/admit
 * Admits a patient to an available bed and creates the initial IPD room charge line item.
 */
ipdRouter.post(
  '/beds/:bedId/admit',
  blockSaasSupportClinicalAccess,
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const bedId = req.params.bedId.replace(/[^a-zA-Z0-9_-]/g, '');
    const parsed = admitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter patient name, UHID, and attending doctor to admit.' });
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
    if (existing.status === 'Occupied') {
      res.status(409).json({ error: `Bed ${bedId} is currently occupied.` });
      return;
    }

    const wardType = String(existing.wardType || 'General');
    const defaultRate = wardType === 'ICU' ? 6500 : wardType === 'Private' ? 3500 : 1500;
    const dailyRate = parsed.data.dailyRate || defaultRate;
    const admittedAt = new Date().toISOString();

    const updated = {
      ...existing,
      status: 'Occupied',
      dayCount: 1,
      patientName: parsed.data.patientName,
      uhid: parsed.data.uhid,
      doctorId: req.auth?.doctorId || 'doc-rajesh',
      doctor: parsed.data.doctor,
      admissionReason: parsed.data.admissionReason || '',
      dailyRate,
      runningBill: dailyRate,
      nursingNote: parsed.data.admissionReason
        ? `Admitted: ${parsed.data.admissionReason}`
        : 'Patient admitted; baseline assessment recorded.',
      vaultDocuments: [],
      admittedAt,
    };

    await db.setDoc(`tenants/${tenantId}/ipd_beds`, bedId, updated, true);
    await db.updateDoc('global_patients', parsed.data.uhid, {
      wardBed: bedId,
      assignedDoctorName: parsed.data.doctor,
    });

    // Create initial room rent line item in IPD billing
    const roomChargeId = `ipd-room-${parsed.data.uhid}-${Date.now()}`;
    await db.setDoc(`tenants/${tenantId}/ipd_bill_items`, roomChargeId, {
      id: roomChargeId,
      uhid: parsed.data.uhid,
      particulars: `${wardType} Room / Bed Rent`,
      details: `Bed ${bedId} · ${parsed.data.doctor}`,
      qtyLabel: '1 Day',
      rate: dailyRate,
      total: dailyRate,
      createdAt: admittedAt,
    });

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
      res.status(400).json({ error: 'Round note must be between 3 and 600 characters.' });
      return;
    }

    const existingBed = await db.getDoc<Record<string, unknown>>(
      `tenants/${tenantId}/ipd_beds`,
      bedId
    );
    if (!existingBed) {
      res.status(404).json({ error: 'Bed not found' });
      return;
    }
    if (!assertDoctorOwnership(req, res, existingBed.doctorId ? String(existingBed.doctorId) : null)) {
      return;
    }

    await db.updateDoc(`tenants/${tenantId}/ipd_beds`, bedId, {
      nursingNote: parsed.data.note,
      lastRoundAt: new Date().toISOString(),
    });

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
    if (!assertDoctorOwnership(req, res, bed.doctorId ? String(bed.doctorId) : null)) {
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Please choose a document to upload.' });
      return;
    }

    const uhid = String(bed.uhid || bedId);
    const saved = await uploadVaultFile(
      `uhid-vault/${uhid}/ipd-docs`,
      req.file.originalname,
      req.file.buffer,
      req.file.mimetype
    );

    const existingDocs = Array.isArray(bed.vaultDocuments)
      ? (bed.vaultDocuments as Array<Record<string, unknown>>)
      : [];
    const newDoc = {
      id: `doc-${Date.now()}`,
      fileName: req.file.originalname,
      publicUrl: saved.publicUrl,
      uploadedAt: new Date().toISOString(),
    };
    await db.updateDoc(`tenants/${tenantId}/ipd_beds`, bedId, {
      vaultDocuments: [newDoc, ...existingDocs],
    });

    res.status(201).json({
      bedId,
      uhid,
      fileName: req.file.originalname,
      publicUrl: saved.publicUrl,
    });
  }
);
