import { Router } from 'express';
import multer from 'multer';
import { db, uploadVaultFile } from '../../core/db/firebaseClient.js';
import { DEFAULT_TENANT_ID } from '../../core/db/seedService.js';
import {
  blockSaasSupportClinicalAccess,
  getDoctorIsolationFilter,
  requireRoles,
} from '../../core/middleware/rbacGuard.js';

export const labRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

/**
 * GET /api/v1/lab/orders
 * Lab Tech has full read/write access to BOTH OPD and STAT IPD diagnostic orders.
 * Doctors see only orders assigned to them (Strict Doctor Isolation).
 */
labRouter.get(
  '/orders',
  blockSaasSupportClinicalAccess,
  requireRoles('LAB_TECH', 'HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'DOCTOR', 'NURSE'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const priority = String(req.query.priority || 'ALL');
    const doctorFilter = getDoctorIsolationFilter(req);

    let orders = await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/lab_orders`);

    if (doctorFilter.doctorId) {
      orders = orders.filter(
        (o) => !o.doctorId || o.doctorId === doctorFilter.doctorId
      );
    }

    if (priority === 'STAT IPD' || priority === 'OPD Routine') {
      orders = orders.filter((o) => o.priority === priority);
    }

    res.json({ orders });
  }
);

/**
 * POST /api/v1/lab/orders/:id/publish
 * Uploads PDF/DICOM/Image diagnostic report to Firebase Storage (or confined local uploads),
 * updates clinical values (WBC/CRP), and syncs the report into the patient's Global UHID Vault timeline.
 */
labRouter.post(
  '/orders/:id/publish',
  blockSaasSupportClinicalAccess,
  requireRoles('LAB_TECH', 'HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'DOCTOR'),
  upload.single('report'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const orderId = req.params.id;
    const existing = await db.getDoc<Record<string, unknown>>(
      `tenants/${tenantId}/lab_orders`,
      orderId
    );
    if (!existing) {
      res.status(404).json({ error: 'Diagnostic order not found' });
      return;
    }

    const uhid = String(existing.uhid || '');
    const wbc = String(req.body?.wbc ?? existing.wbc ?? '').trim();
    const crp = String(req.body?.crp ?? existing.crp ?? '').trim();

    let reportUrl = existing.reportUrl ? String(existing.reportUrl) : undefined;
    let reportFileName = existing.reportFileName ? String(existing.reportFileName) : undefined;

    if (req.file) {
      const saved = await uploadVaultFile(
        `uhid-vault/${uhid || 'unassigned'}/lab-reports`,
        req.file.originalname,
        req.file.buffer,
        req.file.mimetype
      );
      reportUrl = saved.publicUrl;
      reportFileName = req.file.originalname;
    }

    const updatedOrder = {
      ...existing,
      status: 'Published to UHID',
      wbc,
      crp,
      reportUrl,
      reportFileName,
      publishedAt: new Date().toISOString(),
    };
    await db.setDoc(`tenants/${tenantId}/lab_orders`, orderId, updatedOrder, true);

    const tenant = await db.getDoc<Record<string, unknown>>('tenants', tenantId);
    const hospitalName = String(tenant?.hospitalName || 'MedOS Hospital');

    // Sync directly to patient's Global UHID Vault timeline
    const patient = uhid ? await db.getDoc<Record<string, unknown>>('global_patients', uhid) : null;
    if (patient) {
      const timeline = Array.isArray(patient.timeline) ? [...(patient.timeline as unknown[])] : [];
      const resultParts = [wbc ? `WBC ${wbc}` : '', crp ? `CRP ${crp}` : ''].filter(Boolean);
      const resultSuffix = resultParts.length > 0 ? ` (${resultParts.join(' · ')})` : '';
      timeline.unshift({
        id: `tl-lab-${Date.now()}`,
        dateLabel: `Today · ${hospitalName} Diagnostics`,
        hospital: hospitalName,
        title: `${existing.tests}${resultSuffix}`,
        category: 'Lab PDFs',
        fileUrl: reportUrl,
      });
      await db.updateDoc('global_patients', uhid, { timeline });
    }

    res.json({ order: updatedOrder, syncedToGlobalVault: Boolean(patient) });
  }
);
