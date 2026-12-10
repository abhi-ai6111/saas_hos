import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { extractPrescriptionFromImage } from '../../core/ai/geminiClient.js';
import { db, uploadVaultFile } from '../../core/db/firebaseClient.js';
import { DEFAULT_TENANT_ID } from '../../core/db/seedService.js';
import {
  assertDoctorOwnership,
  blockSaasSupportClinicalAccess,
  getDoctorIsolationFilter,
  requireRoles,
} from '../../core/middleware/rbacGuard.js';
import { createBlindIndex, decryptField, encryptField } from '../../core/security/cryptoService.js';

export const emrRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const consultationSchema = z.object({
  uhid: z.string().min(3),
  patientName: z.string().min(2),
  phone: z.string().default(''),
  diagnosis: z.string().max(400).default('Clinical Consultation'),
  medicines: z.array(
    z.object({
      name: z.string().min(1),
      instructions: z.string().default('After Food · 5D'),
      dose: z.string().default('1-0-1'),
      confidence: z.number().default(100),
      unitStripPrice: z.number().default(180),
    })
  ),
  labOrders: z.array(z.string()).default([]),
});

/**
 * GET /api/v1/emr/patients
 * Enforces Strict Doctor Isolation: Doctors only see their own assigned OPD & IPD patients.
 */
emrRouter.get(
  '/patients',
  blockSaasSupportClinicalAccess,
  requireRoles('DOCTOR', 'HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'NURSE'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const doctorFilter = getDoctorIsolationFilter(req);
    let patients = await db.listCollection<Record<string, unknown>>('global_patients');

    // Scope EMR patients to those linked to the active hospital tenant
    patients = patients.filter((p) => {
      const tenants = Array.isArray(p.tenantIds) ? (p.tenantIds as string[]) : [];
      return tenants.length === 0 || tenants.includes(tenantId);
    });

    if (doctorFilter.doctorId) {
      patients = patients.filter((p) => p.assignedDoctorId === doctorFilter.doctorId);
    }

    const staffList = await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/staff`);
    const activeDoctorStaff = staffList.find(
      (s) =>
        String(s.role || '').toLowerCase().includes('doctor') &&
        Boolean(s.hprDoctorId)
    );

    const hydrated = patients.map((p) => {
      const fullTimeline = Array.isArray(p.timeline)
        ? (p.timeline as Array<Record<string, unknown>>)
        : [];
      const consentedTenants = Array.isArray(p.consentedTenantIds)
        ? (p.consentedTenantIds as string[])
        : [];
      const hasExternalConsent = consentedTenants.includes(tenantId);

      const localTimeline = fullTimeline.filter(
        (item) => !item.tenantId || String(item.tenantId) === tenantId
      );
      const externalTimeline = fullTimeline.filter(
        (item) => Boolean(item.tenantId) && String(item.tenantId) !== tenantId
      );
      const crossHospitalLocked = externalTimeline.length > 0 && !hasExternalConsent;

      const rawNotes = p.clinicalNotesEncrypted
        ? decryptField(String(p.clinicalNotesEncrypted))
        : '';
      const notesOwnedByOtherTenant =
        Boolean(p.clinicalNotesTenantId) && String(p.clinicalNotesTenantId) !== tenantId;
      const visibleNotes =
        notesOwnedByOtherTenant && !hasExternalConsent ? '' : rawNotes;

      return {
        id: String(p.id || p.uhid),
        uhid: String(p.uhid),
        name: p.nameEncrypted ? decryptField(String(p.nameEncrypted)) : String(p.name || ''),
        phone: p.phoneEncrypted ? decryptField(String(p.phoneEncrypted)) : String(p.phone || ''),
        ageGender: String(p.ageGender || ''),
        relation: String(p.relation || ''),
        bloodGroup: String(p.bloodGroup || ''),
        abhaNumber: p.abhaNumberEncrypted ? decryptField(String(p.abhaNumberEncrypted)) : undefined,
        abhaAddress: p.abhaAddress ? String(p.abhaAddress) : undefined,
        abdmVerified: Boolean(p.abhaNumberEncrypted || p.abhaAddress),
        allergy: p.allergyEncrypted ? decryptField(String(p.allergyEncrypted)) : undefined,
        vitals: p.vitals,
        assignedDoctorId: p.assignedDoctorId,
        assignedDoctorName: p.assignedDoctorName,
        clinicalNotes: visibleNotes,
        crossHospitalLocked,
        externalRecordsCount: externalTimeline.length,
        timeline: crossHospitalLocked ? localTimeline : fullTimeline,
      };
    });

    res.json({
      strictDoctorIsolation: Boolean(doctorFilter.doctorId),
      doctorId: doctorFilter.doctorId || null,
      doctorHprId: activeDoctorStaff?.hprDoctorId ? String(activeDoctorStaff.hprDoctorId) : null,
      patients: hydrated,
    });
  }
);

/**
 * POST /api/v1/emr/ocr-prescription
 * Accepts a handwritten prescription photo (multipart file OR base64 payload),
 * calls Gemini Vision API (gemini-4-hydrogen) to extract structured medicines,
 * saves the encrypted consultation, and pushes orders to Pharmacy & Lab queues.
 */
emrRouter.post(
  '/ocr-prescription',
  blockSaasSupportClinicalAccess,
  requireRoles('DOCTOR', 'HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN'),
  upload.single('image'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const uhid = String(req.body?.uhid || '').replace(/[^a-zA-Z0-9_-]/g, '');
    const patientName = String(req.body?.patientName || '').trim();
    const phone = String(req.body?.phone || '').trim();
    if (!uhid || !patientName) {
      res.status(400).json({ error: 'Select a patient before scanning a prescription.' });
      return;
    }

    const patientCheck = await db.getDoc<Record<string, unknown>>('global_patients', uhid);
    if (
      patientCheck &&
      !assertDoctorOwnership(
        req,
        res,
        patientCheck.assignedDoctorId ? String(patientCheck.assignedDoctorId) : null
      )
    ) {
      return;
    }

    let base64Image = '';
    let mimeType = 'image/jpeg';
    let uploadedUrl: string | undefined;

    if (req.file) {
      base64Image = req.file.buffer.toString('base64');
      mimeType = req.file.mimetype || 'image/jpeg';
      const saved = await uploadVaultFile(
        `tenants/${tenantId}/rx-scans/${uhid}`,
        req.file.originalname,
        req.file.buffer,
        mimeType
      );
      uploadedUrl = saved.publicUrl;
    } else if (typeof req.body?.imageBase64 === 'string' && req.body.imageBase64.length > 30) {
      base64Image = req.body.imageBase64.replace(/^data:image\/\w+;base64,/, '');
      mimeType = String(req.body?.mimeType || 'image/jpeg');
    } else {
      res.status(400).json({ error: 'Upload a handwritten prescription image file (field: image) or imageBase64.' });
      return;
    }

    try {
      const extracted = await extractPrescriptionFromImage(base64Image, mimeType);
      const consultationId = `emr-${Date.now()}`;

      await db.setDoc(`tenants/${tenantId}/consultations`, consultationId, {
        id: consultationId,
        uhid,
        doctorId: req.auth?.doctorId || 'doc-rajesh',
        doctorName: req.auth?.doctorName || 'Dr. Rajesh Sharma',
        diagnosisEncrypted: encryptField(extracted.diagnosisSummary),
        medicines: extracted.medicines,
        labOrders: extracted.labOrders,
        rxImageUrl: uploadedUrl,
        source: 'GEMINI_VISION_OCR',
        createdAt: new Date().toISOString(),
      });

      // Push extracted medicines directly to Pharmacy POS Queue
      const createdPharmacyItems: Record<string, unknown>[] = [];
      for (let i = 0; i < extracted.medicines.length; i++) {
        const med = extracted.medicines[i];
        const rxId = `rx-ocr-${Date.now()}-${i}`;
        const item = {
          id: rxId,
          orderType: 'OPD',
          uhid,
          phoneBlindIndex: createBlindIndex(phone),
          patientName,
          doctor: req.auth?.doctorName || 'Dr. Rajesh Sharma',
          name: `${med.name} ${med.dosage}`.trim(),
          instructions: `${med.instructions} · ${med.duration}`.trim(),
          dose: med.frequency,
          confidence: Math.round(med.confidence || 96),
          schedule: 'Schedule H',
          batch: `OCR26-${100 + i}`,
          exp: '09/27',
          strips: 1,
          looseTabs: 0,
          gstPct: 12,
          unitStripPrice: 195,
          unitTabPrice: 19.5,
          dispensed: false,
        };
        await db.setDoc(`tenants/${tenantId}/pharmacy_orders`, rxId, item);
        createdPharmacyItems.push(item);
      }

      // Push extracted lab orders to Lab & Radiology Queue if detected
      if (extracted.labOrders.length > 0) {
        const labId = `diag-ocr-${Date.now()}`;
        await db.setDoc(`tenants/${tenantId}/lab_orders`, labId, {
          id: labId,
          patientName,
          location: 'OPD OCR Push',
          uhid,
          doctorId: req.auth?.doctorId || 'doc-rajesh',
          doctor: req.auth?.doctorName || 'Dr. Rajesh Sharma',
          tests: extracted.labOrders.join(', '),
          priority: 'OPD Routine',
          status: 'Sample Collected',
        });
      }

      res.status(201).json({
        consultationId,
        rxImageUrl: uploadedUrl,
        diagnosisSummary: extracted.diagnosisSummary,
        medicines: createdPharmacyItems,
        labOrders: extracted.labOrders,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gemini Vision OCR extraction failed',
      });
    }
  }
);

/**
 * POST /api/v1/emr/consultations
 * Saves Digital Quick Rx & Lab Orders (AES-256-GCM encrypted diagnosis) and pushes orders to Pharmacy & Lab queues.
 */
emrRouter.post(
  '/consultations',
  blockSaasSupportClinicalAccess,
  requireRoles('DOCTOR', 'HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const parsed = consultationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid consultation payload', details: parsed.error.flatten() });
      return;
    }

    const existingPatientCheck = await db.getDoc<Record<string, unknown>>(
      'global_patients',
      parsed.data.uhid
    );
    if (
      existingPatientCheck &&
      !assertDoctorOwnership(
        req,
        res,
        existingPatientCheck.assignedDoctorId ? String(existingPatientCheck.assignedDoctorId) : null
      )
    ) {
      return;
    }

    const consultationId = `emr-${Date.now()}`;
    await db.setDoc(`tenants/${tenantId}/consultations`, consultationId, {
      id: consultationId,
      uhid: parsed.data.uhid,
      doctorId: req.auth?.doctorId || 'doc-rajesh',
      doctorName: req.auth?.doctorName || 'Dr. Rajesh Sharma',
      diagnosisEncrypted: encryptField(parsed.data.diagnosis),
      medicines: parsed.data.medicines,
      labOrders: parsed.data.labOrders,
      createdAt: new Date().toISOString(),
    });

    const pushedMeds: Record<string, unknown>[] = [];
    for (let i = 0; i < parsed.data.medicines.length; i++) {
      const med = parsed.data.medicines[i];
      const rxId = `rx-emr-${Date.now()}-${i}`;
      const item = {
        id: rxId,
        orderType: 'OPD',
        uhid: parsed.data.uhid,
        phoneBlindIndex: createBlindIndex(parsed.data.phone),
        patientName: parsed.data.patientName,
        doctor: req.auth?.doctorName || 'Dr. Rajesh Sharma',
        name: med.name,
        instructions: med.instructions,
        dose: med.dose,
        confidence: med.confidence,
        schedule: 'Schedule H',
        batch: `F26-${410 + i}`,
        exp: '10/27',
        strips: 1,
        looseTabs: 0,
        gstPct: 12,
        unitStripPrice: med.unitStripPrice,
        unitTabPrice: Math.round((med.unitStripPrice / 10) * 100) / 100,
        dispensed: false,
      };
      await db.setDoc(`tenants/${tenantId}/pharmacy_orders`, rxId, item);
      pushedMeds.push(item);
    }

    let createdLabOrder: Record<string, unknown> | null = null;
    if (parsed.data.labOrders.length > 0) {
      const labId = `diag-emr-${Date.now()}`;
      createdLabOrder = {
        id: labId,
        patientName: parsed.data.patientName,
        location: 'OPD Push',
        uhid: parsed.data.uhid,
        doctorId: req.auth?.doctorId || 'doc-rajesh',
        doctor: req.auth?.doctorName || 'Dr. Rajesh Sharma',
        tests: parsed.data.labOrders.join(', '),
        priority: 'OPD Routine',
        status: 'Sample Collected',
        createdAt: new Date().toISOString(),
      };
      await db.setDoc(`tenants/${tenantId}/lab_orders`, labId, createdLabOrder);
    }

    // Also append consultation summary to patient's Unified Health Timeline & advance queue token
    const existingPatient = await db.getDoc<Record<string, unknown>>('global_patients', parsed.data.uhid);
    if (existingPatient) {
      const tenant = await db.getDoc<Record<string, unknown>>('tenants', tenantId);
      const hospitalName = String(tenant?.hospitalName || 'MedOS Hospital');
      const timeline = Array.isArray(existingPatient.timeline)
        ? [...(existingPatient.timeline as unknown[])]
        : [];
      const vitalsObj = existingPatient.vitals as Record<string, string> | undefined;
      const vitalsNote =
        vitalsObj?.bp && vitalsObj.bp !== '—'
          ? ` · Vitals BP ${vitalsObj.bp}, SpO2 ${vitalsObj.spo2 || '—'}`
          : '';
      timeline.unshift({
        id: `tl-rx-${Date.now()}`,
        tenantId,
        dateLabel: `Today · ${hospitalName}`,
        hospital: hospitalName,
        title: `Consultation: ${parsed.data.diagnosis}${vitalsNote}${
          parsed.data.medicines.length > 0
            ? ` (${parsed.data.medicines.map((m) => m.name).join(', ')})`
            : ''
        }`,
        category: 'Rx',
      });
      await db.updateDoc('global_patients', parsed.data.uhid, {
        clinicalNotesEncrypted: encryptField(parsed.data.diagnosis),
        clinicalNotesTenantId: tenantId,
        timeline,
      });
    }

    // Advance OPD running token cleanly on consultation save
    const queueMeta =
      (await db.getDoc<Record<string, unknown>>(`tenants/${tenantId}/opd_meta`, 'queue_state')) || {
        runningToken: 0,
        avgMinutesPerPatient: 8,
        completedCount: 0,
      };
    const nextRunning = Number(queueMeta.runningToken || 0) + 1;
    await db.setDoc(
      `tenants/${tenantId}/opd_meta`,
      'queue_state',
      {
        ...queueMeta,
        runningToken: nextRunning,
        completedCount: Number(queueMeta.completedCount || 0) + 1,
        updatedAt: new Date().toISOString(),
      },
      true
    );

    res.status(201).json({
      consultationId,
      pushedMedsCount: pushedMeds.length,
      labOrder: createdLabOrder,
      runningToken: nextRunning,
    });
  }
);
