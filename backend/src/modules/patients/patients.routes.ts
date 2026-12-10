import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { extractPrescriptionFromImage } from '../../core/ai/geminiClient.js';
import { db, uploadVaultFile } from '../../core/db/firebaseClient.js';
import { DEFAULT_TENANT_ID } from '../../core/db/seedService.js';
import {
  blockSaasSupportClinicalAccess,
  getDoctorIsolationFilter,
  requireRoles,
} from '../../core/middleware/rbacGuard.js';
import { sendNotification } from '../../core/notifications/notificationService.js';
import {
  normalizeAbhaDigits,
  optionalAbhaAddressSchema,
  optionalAbhaNumberSchema,
} from '../../core/security/abdmValidator.js';
import {
  createBlindIndex,
  decryptField,
  encryptField,
  hashWithPepper,
  verifyWithPepper,
} from '../../core/security/cryptoService.js';

export const patientsRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const registerPatientSchema = z.object({
  phone: z.string().min(8).max(24),
  name: z.string().min(2).max(100),
  ageGender: z.string().min(2).max(16),
  relation: z.string().min(2).max(30),
  bloodGroup: z.string().min(1).max(6).default('O+'),
  allergy: z.string().max(120).optional(),
  abhaId: z.string().max(40).optional(),
  abhaNumber: optionalAbhaNumberSchema,
  abhaAddress: optionalAbhaAddressSchema,
});

const updateAbdmSchema = z
  .object({
    abhaNumber: optionalAbhaNumberSchema,
    abhaAddress: optionalAbhaAddressSchema,
  })
  .refine((d) => Boolean(d.abhaNumber || d.abhaAddress), {
    message: 'Provide at least a valid 14-digit ABHA Number or ABHA Address.',
  });

const verifyOtpSchema = z.object({
  otp: z.string().min(4).max(10),
});

function hydratePatientPublic(raw: Record<string, unknown>, maskClinical: boolean) {
  const name = raw.nameEncrypted ? decryptField(String(raw.nameEncrypted)) : String(raw.name || '');
  const phone = raw.phoneEncrypted ? decryptField(String(raw.phoneEncrypted)) : String(raw.phone || '');
  const allergy =
    !maskClinical && raw.allergyEncrypted ? decryptField(String(raw.allergyEncrypted)) : undefined;
  const clinicalNotes =
    !maskClinical && raw.clinicalNotesEncrypted
      ? decryptField(String(raw.clinicalNotesEncrypted))
      : undefined;
  const abhaNumber =
    !maskClinical && raw.abhaNumberEncrypted
      ? decryptField(String(raw.abhaNumberEncrypted))
      : undefined;
  const abhaAddress = !maskClinical && raw.abhaAddress ? String(raw.abhaAddress) : undefined;
  const abdmVerified = Boolean(raw.abhaNumberEncrypted || raw.abhaAddress);

  return {
    id: String(raw.id || raw.uhid),
    uhid: String(raw.uhid),
    name,
    shortName: String(raw.shortName || name.split(' ')[0] || name),
    ageGender: String(raw.ageGender || ''),
    relation: String(raw.relation || 'Self'),
    bloodGroup: String(raw.bloodGroup || 'O+'),
    phone,
    abhaNumber,
    abhaAddress,
    abdmVerified,
    allergy,
    wardBed: raw.wardBed ? String(raw.wardBed) : undefined,
    vitals: (raw.vitals as Record<string, string>) || {
      bp: '120/80',
      temp: '98.6°F',
      spo2: '99%',
      weight: '65kg',
    },
    assignedDoctorId: raw.assignedDoctorId ? String(raw.assignedDoctorId) : undefined,
    assignedDoctorName: raw.assignedDoctorName ? String(raw.assignedDoctorName) : undefined,
    clinicalNotes,
    otpVerified: Boolean(raw.otpVerified),
    consents: Array.isArray(raw.consents) ? raw.consents : [],
    timeline: maskClinical ? [] : Array.isArray(raw.timeline) ? raw.timeline : [],
    coldArchiveCount: Array.isArray(raw.coldArchive) ? raw.coldArchive.length : 0,
    coldArchive:
      !maskClinical && Boolean(raw.otpVerified) && Array.isArray(raw.coldArchive)
        ? raw.coldArchive
        : [],
  };
}

/**
 * GET /api/v1/patients/family-lookup?phone=...
 * Blind-index lookup returning all family member profiles & individual UHIDs linked to one phone or UHID.
 */
patientsRouter.get('/family-lookup', async (req, res) => {
  const queryRaw = String(req.query.phone || req.query.q || '').trim();
  const maskClinical = req.auth?.role === 'SAAS_SUPPORT';
  const doctorIsolation = getDoctorIsolationFilter(req);

  if (!queryRaw) {
    let allPatients = await db.listCollection<Record<string, unknown>>('global_patients');
    if (doctorIsolation.doctorId) {
      allPatients = allPatients.filter(
        (p) => !p.assignedDoctorId || p.assignedDoctorId === doctorIsolation.doctorId
      );
    }
    const members = allPatients
      .map((m) => hydratePatientPublic(m, maskClinical))
      .sort((a, b) => a.uhid.localeCompare(b.uhid))
      .slice(0, 50);
    res.json({ query: '', blindIndexPrefix: '', count: members.length, members });
    return;
  }

  const blindIdx = createBlindIndex(queryRaw);

  let matched = await db.listCollection<Record<string, unknown>>('global_patients', {
    field: 'phoneBlindIndex',
    value: blindIdx,
  });

  if (matched.length === 0) {
    matched = await db.listCollection<Record<string, unknown>>('global_patients', {
      field: 'uhidBlindIndex',
      value: blindIdx,
    });
  }

  // ABHA 14-digit Number blind-index lookup (no plaintext PII stored or queried)
  if (matched.length === 0) {
    const abhaDigits = normalizeAbhaDigits(queryRaw);
    if (abhaDigits.length === 14) {
      matched = await db.listCollection<Record<string, unknown>>('global_patients', {
        field: 'abhaBlindIndex',
        value: createBlindIndex(abhaDigits),
      });
    }
  }

  // Allow name / UHID / ABHA address substring lookup if no exact blind index match
  if (matched.length === 0 && queryRaw.length >= 2) {
    const allPatients = await db.listCollection<Record<string, unknown>>('global_patients');
    const qLower = queryRaw.toLowerCase();
    matched = allPatients.filter((p) => {
      const n = p.nameEncrypted ? decryptField(String(p.nameEncrypted)).toLowerCase() : '';
      const abhaAddr = String(p.abhaAddress || '').toLowerCase();
      return (
        n.includes(qLower) ||
        String(p.uhid || '').toLowerCase().includes(qLower) ||
        (abhaAddr && abhaAddr.includes(qLower))
      );
    });
  }

  // Enforce Strict Doctor Isolation when role is DOCTOR
  if (doctorIsolation.doctorId) {
    matched = matched.filter(
      (p) => !p.assignedDoctorId || p.assignedDoctorId === doctorIsolation.doctorId
    );
  }

  const members = matched
    .map((m) => hydratePatientPublic(m, maskClinical))
    .sort((a, b) => a.uhid.localeCompare(b.uhid));

  res.json({
    query: queryRaw,
    blindIndexPrefix: blindIdx.slice(0, 12),
    count: members.length,
    members,
  });
});

/**
 * POST /api/v1/patients/register
 * Atomic UHID + QR payload generator linking individual patient to family phone and active tenant.
 */
patientsRouter.post(
  '/register',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'RECEPTIONIST', 'NURSE', 'DOCTOR'),
  async (req, res) => {
    const parsed = registerPatientSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Invalid patient registration payload';
      res.status(400).json({ error: firstIssue, details: parsed.error.flatten() });
      return;
    }

    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const allPatients = await db.listCollection('global_patients');
    const seq = String(101 + allPatients.length).padStart(6, '0');
    const uhid = `MED-2026-${seq}`;

    const otpDigits = String(crypto.randomInt(100000, 999999));
    const consentOtpHash = await hashWithPepper(otpDigits);
    const effectiveAbha = parsed.data.abhaNumber || parsed.data.abhaId;
    const normalizedAbha = effectiveAbha ? normalizeAbhaDigits(effectiveAbha) : '';
    const abhaHash = normalizedAbha ? await hashWithPepper(normalizedAbha) : undefined;
    const abhaNumberEncrypted = parsed.data.abhaNumber
      ? encryptField(parsed.data.abhaNumber)
      : undefined;
    const abhaBlindIndex =
      normalizedAbha.length === 14 ? createBlindIndex(normalizedAbha) : undefined;

    const tenantDoc = await db.getDoc<Record<string, unknown>>('tenants', tenantId);
    const hospitalDisplayName = String(tenantDoc?.hospitalName || 'MedOS Hospital');

    const record: Record<string, unknown> = {
      id: `fam-${Date.now()}`,
      uhid,
      uhidBlindIndex: createBlindIndex(uhid),
      phoneBlindIndex: createBlindIndex(parsed.data.phone),
      phoneEncrypted: encryptField(parsed.data.phone),
      nameEncrypted: encryptField(parsed.data.name),
      shortName: parsed.data.name.split(' ')[0] || parsed.data.name,
      ageGender: parsed.data.ageGender,
      relation: parsed.data.relation,
      bloodGroup: parsed.data.bloodGroup,
      allergyEncrypted: parsed.data.allergy ? encryptField(parsed.data.allergy) : undefined,
      abhaHash,
      abhaNumberEncrypted,
      abhaBlindIndex,
      abhaAddress: parsed.data.abhaAddress,
      tenantIds: [tenantId],
      consentedTenantIds: [tenantId],
      assignedDoctorId: req.auth?.doctorId || 'doc-rajesh',
      assignedDoctorName: req.auth?.doctorName || 'Attending Doctor',
      vitals: { bp: '—', temp: '—', spo2: '—', weight: '—' },
      consentOtpHash,
      otpVerified: false,
      consents: [
        { id: `c-${tenantId}`, hospital: hospitalDisplayName, scope: 'Full Family Vault', active: true },
      ],
      timeline: [
        {
          id: `tl-${Date.now()}`,
          tenantId,
          dateLabel: `Registered Today · ${hospitalDisplayName}`,
          hospital: hospitalDisplayName,
          title: `Patient UHID Registered (${uhid})`,
          category: 'Rx',
        },
      ],
      coldArchive: [],
      qrPayload: JSON.stringify({ uhid, tenantId, hub: 'MedOS-UHID-v1' }),
      createdAt: new Date().toISOString(),
    };

    await db.setDoc('global_patients', uhid, record);

    res.status(201).json({
      member: hydratePatientPublic(record, false),
      qrPayload: record.qrPayload,
    });
  }
);

/**
 * PATCH /api/v1/patients/:uhid/abdm
 * Link or update a patient's 14-digit ABHA Number (encrypted + HMAC blind index) & ABHA Address.
 */
patientsRouter.patch(
  '/:uhid/abdm',
  blockSaasSupportClinicalAccess,
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'RECEPTIONIST', 'NURSE', 'DOCTOR', 'PATIENT'),
  async (req, res) => {
    const uhid = req.params.uhid.replace(/[^a-zA-Z0-9_-]/g, '');
    const parsed = updateAbdmSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Invalid ABDM / ABHA identifier';
      res.status(400).json({ error: firstIssue, details: parsed.error.flatten() });
      return;
    }

    const patient = await db.getDoc<Record<string, unknown>>('global_patients', uhid);
    if (!patient) {
      res.status(404).json({ error: 'Patient UHID not found' });
      return;
    }

    const patch: Record<string, unknown> = {
      abdmUpdatedAt: new Date().toISOString(),
    };
    if (parsed.data.abhaNumber) {
      const digits = normalizeAbhaDigits(parsed.data.abhaNumber);
      patch.abhaNumberEncrypted = encryptField(parsed.data.abhaNumber);
      patch.abhaBlindIndex = createBlindIndex(digits);
      patch.abhaHash = await hashWithPepper(digits);
    }
    if (parsed.data.abhaAddress) {
      patch.abhaAddress = parsed.data.abhaAddress;
    }

    await db.updateDoc('global_patients', uhid, patch);
    const updated = await db.getDoc<Record<string, unknown>>('global_patients', uhid);
    res.json({
      patient: updated ? hydratePatientPublic(updated, false) : null,
      abdmVerified: true,
    });
  }
);

/**
 * POST /api/v1/patients/:uhid/request-otp
 * Generates a fresh 6-digit OTP, stores Argon2id + pepper hash, and dispatches via WhatsApp/OTP service.
 */
patientsRouter.post('/:uhid/request-otp', blockSaasSupportClinicalAccess, async (req, res) => {
  const uhid = req.params.uhid.replace(/[^a-zA-Z0-9_-]/g, '');
  const patient = await db.getDoc<Record<string, unknown>>('global_patients', uhid);
  if (!patient) {
    res.status(404).json({ error: 'Patient UHID not found' });
    return;
  }

  const rawOtp = String(crypto.randomInt(100000, 999999));
  const formattedOtp = `${rawOtp.slice(0, 3)} ${rawOtp.slice(3)}`;
  const otpHash = await hashWithPepper(rawOtp);

  await db.updateDoc('global_patients', uhid, {
    consentOtpHash: otpHash,
    consentOtpIssuedAt: new Date().toISOString(),
  });

  const phone = patient.phoneEncrypted ? decryptField(String(patient.phoneEncrypted)) : '';
  const notif = await sendNotification({
    tenantId: req.auth?.tenantId || DEFAULT_TENANT_ID,
    channel: 'OTP_SMS',
    recipientPhone: phone || 'registered-mobile-unavailable',
    template: 'UHID_VAULT_CONSENT_OTP',
    message: `Your MedOS Doctor Access OTP for ${uhid} is ${formattedOtp}. Valid for 15 minutes.`,
    metadata: { uhid },
  });

  res.json({
    uhid,
    otpSent: true,
    provider: notif.provider,
    // Displayed in Patient Mobile Companion viewport in local dev mode
    devOtpPreview: process.env.NODE_ENV !== 'production' ? formattedOtp : undefined,
  });
});

/**
 * POST /api/v1/patients/:uhid/verify-otp
 * Verifies 6-digit OTP against Argon2id hash to unlock cross-hospital history & cold-archive records.
 */
patientsRouter.post('/:uhid/verify-otp', blockSaasSupportClinicalAccess, async (req, res) => {
  const uhid = req.params.uhid.replace(/[^a-zA-Z0-9_-]/g, '');
  const parsed = verifyOtpSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid 6-digit OTP is required' });
    return;
  }

  const patient = await db.getDoc<Record<string, unknown>>('global_patients', uhid);
  if (!patient || !patient.consentOtpHash) {
    res.status(404).json({ error: 'Patient UHID or active OTP not found' });
    return;
  }

  const cleanOtp = parsed.data.otp.replace(/\s+/g, '');
  const isValid = await verifyWithPepper(String(patient.consentOtpHash), cleanOtp);
  if (!isValid) {
    res.status(401).json({ error: 'Invalid 6-digit Doctor Access OTP' });
    return;
  }

  const requestingTenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
  const prevConsented = Array.isArray(patient.consentedTenantIds)
    ? (patient.consentedTenantIds as string[])
    : [];
  const nextConsented = Array.from(new Set([...prevConsented, requestingTenantId]));

  const tenantDoc = await db.getDoc<Record<string, unknown>>('tenants', requestingTenantId);
  const hospitalName = String(tenantDoc?.hospitalName || requestingTenantId);
  const prevConsents = Array.isArray(patient.consents)
    ? (patient.consents as Array<{ id: string; hospital: string; scope: string; active: boolean }>)
    : [];
  const hasConsentRow = prevConsents.some(
    (c) => c.id === `c-${requestingTenantId}` || c.hospital === hospitalName
  );
  const nextConsents = hasConsentRow
    ? prevConsents.map((c) =>
        c.id === `c-${requestingTenantId}` || c.hospital === hospitalName
          ? { ...c, active: true }
          : c
      )
    : [
        ...prevConsents,
        {
          id: `c-${requestingTenantId}`,
          hospital: hospitalName,
          scope: 'Cross-Hospital Vault (OTP Verified)',
          active: true,
        },
      ];

  await db.updateDoc('global_patients', uhid, {
    otpVerified: true,
    otpVerifiedAt: new Date().toISOString(),
    consentedTenantIds: nextConsented,
    consents: nextConsents,
  });

  const refreshed = await db.getDoc<Record<string, unknown>>('global_patients', uhid);
  res.json({
    verified: true,
    uhid,
    unlockedTenantId: requestingTenantId,
    coldArchive: (refreshed?.coldArchive as unknown[]) || [],
    timeline: (refreshed?.timeline as unknown[]) || [],
  });
});

/**
 * GET /api/v1/patients/:uhid/vault
 * Fetches unified patient health timeline, consents, and cold-archive records.
 */
patientsRouter.get('/:uhid/vault', blockSaasSupportClinicalAccess, async (req, res) => {
  const uhid = req.params.uhid.replace(/[^a-zA-Z0-9_-]/g, '');
  const patient = await db.getDoc<Record<string, unknown>>('global_patients', uhid);
  if (!patient) {
    res.status(404).json({ error: 'Patient UHID not found' });
    return;
  }

  res.json({
    patient: hydratePatientPublic(patient, false),
  });
});

/**
 * POST /api/v1/patients/:uhid/consents/:consentId/toggle
 * Revoke or restore external hospital access to a family member's Global UHID Vault.
 */
patientsRouter.post('/:uhid/consents/:consentId/toggle', blockSaasSupportClinicalAccess, async (req, res) => {
  const uhid = req.params.uhid.replace(/[^a-zA-Z0-9_-]/g, '');
  const consentId = req.params.consentId;
  const patient = await db.getDoc<Record<string, unknown>>('global_patients', uhid);
  if (!patient) {
    res.status(404).json({ error: 'Patient UHID not found' });
    return;
  }

  const consents = Array.isArray(patient.consents)
    ? (patient.consents as Array<{ id: string; hospital: string; scope: string; active: boolean }>)
    : [];

  const updated = consents.map((c) => (c.id === consentId ? { ...c, active: !c.active } : c));
  await db.updateDoc('global_patients', uhid, { consents: updated });

  res.json({ uhid, consents: updated });
});

/**
 * POST /api/v1/patients/:uhid/upload-paper-record
 * Uploads old paper prescription/report photo to Storage, runs Gemini Vision OCR when an image is provided,
 * and appends a structured record to the patient's Unified Health Timeline.
 */
patientsRouter.post(
  '/:uhid/upload-paper-record',
  blockSaasSupportClinicalAccess,
  upload.single('file'),
  async (req, res) => {
    const uhid = req.params.uhid.replace(/[^a-zA-Z0-9_-]/g, '');
    const patient = await db.getDoc<Record<string, unknown>>('global_patients', uhid);
    if (!patient) {
      res.status(404).json({ error: 'Patient UHID not found' });
      return;
    }

    let publicUrl: string | undefined;
    let extractedTitle = String(req.body?.title || 'Old Paper Prescription / Lab Scan');
    let ocrSummary: string | undefined;

    if (req.file) {
      const uploaded = await uploadVaultFile(
        `uhid-vault/${uhid}`,
        req.file.originalname,
        req.file.buffer,
        req.file.mimetype
      );
      publicUrl = uploaded.publicUrl;

      if (req.file.mimetype.startsWith('image/')) {
        try {
          const ocr = await extractPrescriptionFromImage(
            req.file.buffer.toString('base64'),
            req.file.mimetype
          );
          if (ocr.diagnosisSummary) {
            extractedTitle = `${ocr.diagnosisSummary} (${ocr.medicines.length} Meds OCR)`;
            ocrSummary = ocr.medicines.map((m) => `${m.name} ${m.frequency}`).join(', ');
          }
        } catch (err) {
          res.status(502).json({
            error: err instanceof Error ? err.message : 'Gemini Vision OCR failed for uploaded paper record',
          });
          return;
        }
      }
    }

    const timeline = Array.isArray(patient.timeline) ? [...(patient.timeline as unknown[])] : [];
    const newEntry = {
      id: `tl-${Date.now()}`,
      dateLabel: 'Digitized via AI OCR · Just Now',
      hospital: 'External Paper Vault',
      title: extractedTitle,
      summary: ocrSummary,
      category: 'Rx',
      fileUrl: publicUrl,
    };
    timeline.unshift(newEntry);

    await db.updateDoc('global_patients', uhid, { timeline });
    res.status(201).json({ entry: newEntry, timeline });
  }
);
