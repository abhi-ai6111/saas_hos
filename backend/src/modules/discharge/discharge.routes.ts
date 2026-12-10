import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../core/db/firebaseClient.js';
import { DEFAULT_TENANT_ID } from '../../core/db/seedService.js';
import {
  assertDoctorOwnership,
  blockSaasSupportClinicalAccess,
  getDoctorIsolationFilter,
  requireRoles,
} from '../../core/middleware/rbacGuard.js';
import { sendNotification } from '../../core/notifications/notificationService.js';
import { createBlindIndex, decryptField, encryptField } from '../../core/security/cryptoService.js';

export const dischargeRouter = Router();

const takeHomeMedSchema = z.object({
  name: z.string().min(1).max(120),
  dose: z.string().min(1).max(40),
  duration: z.string().min(1).max(40),
  instructions: z.string().max(120).default('After Food'),
});

const createDischargeSchema = z.object({
  bedId: z.string().min(2).max(30),
  uhid: z.string().min(3).max(40),
  patientName: z.string().min(2).max(100),
  attendingDoctor: z.string().min(2).max(100),
  dischargeType: z.enum([
    'Normal Recovery',
    'LAMA (Left Against Medical Advice)',
    'Referred to Higher Center',
    'Transfer',
    'Expired',
  ]),
  dischargeDate: z.string().min(4).max(40),
  conditionAtDischarge: z.enum(['Stable', 'Improved', 'Guarded', 'Critical']),
  vitals: z.object({
    bp: z.string().max(20).default(''),
    pulse: z.string().max(20).default(''),
    temp: z.string().max(20).default(''),
    spo2: z.string().max(20).default(''),
  }),
  finalDiagnosis: z.string().min(3, 'Final diagnosis is required').max(500),
  icdCode: z.string().max(30).optional(),
  chiefComplaints: z.string().max(500).optional(),
  hospitalCourse: z.string().min(5, 'Brief hospital course / treatment summary is required').max(2000),
  proceduresPerformed: z.string().max(600).optional(),
  takeHomeMeds: z.array(takeHomeMedSchema).default([]),
  dietAndActivity: z.string().max(600).optional(),
  emergencyWarnings: z.string().max(600).optional(),
  followUpDate: z.string().max(40).optional(),
  followUpDoctor: z.string().max(100).optional(),
  clearance: z.object({
    billSettled: z.boolean().default(false),
    pharmacyCleared: z.boolean().default(false),
    reportsHandedOver: z.boolean().default(false),
    cannulaRemoved: z.boolean().default(false),
    summarySigned: z.boolean().default(false),
  }),
  pushMedsToPharmacy: z.boolean().default(false),
});

function hydrateDischarge(raw: Record<string, unknown>) {
  return {
    id: String(raw.id),
    dischargeNumber: String(raw.dischargeNumber || raw.id),
    bedId: String(raw.bedId || ''),
    wardType: String(raw.wardType || ''),
    uhid: String(raw.uhid || ''),
    patientName: String(raw.patientName || ''),
    attendingDoctor: String(raw.attendingDoctor || ''),
    admittedAt: raw.admittedAt ? String(raw.admittedAt) : undefined,
    dischargeDate: String(raw.dischargeDate || ''),
    dischargeType: String(raw.dischargeType || 'Normal Recovery'),
    conditionAtDischarge: String(raw.conditionAtDischarge || 'Stable'),
    vitals: (raw.vitals as Record<string, string>) || { bp: '', pulse: '', temp: '', spo2: '' },
    finalDiagnosis: raw.finalDiagnosisEncrypted
      ? decryptField(String(raw.finalDiagnosisEncrypted))
      : String(raw.finalDiagnosis || ''),
    icdCode: raw.icdCode ? String(raw.icdCode) : '',
    chiefComplaints: raw.chiefComplaintsEncrypted
      ? decryptField(String(raw.chiefComplaintsEncrypted))
      : '',
    hospitalCourse: raw.hospitalCourseEncrypted
      ? decryptField(String(raw.hospitalCourseEncrypted))
      : '',
    proceduresPerformed: raw.proceduresPerformedEncrypted
      ? decryptField(String(raw.proceduresPerformedEncrypted))
      : '',
    takeHomeMeds: Array.isArray(raw.takeHomeMeds) ? raw.takeHomeMeds : [],
    dietAndActivity: raw.dietAndActivityEncrypted
      ? decryptField(String(raw.dietAndActivityEncrypted))
      : '',
    emergencyWarnings: raw.emergencyWarningsEncrypted
      ? decryptField(String(raw.emergencyWarningsEncrypted))
      : '',
    followUpDate: raw.followUpDate ? String(raw.followUpDate) : '',
    followUpDoctor: raw.followUpDoctor ? String(raw.followUpDoctor) : '',
    clearance: (raw.clearance as Record<string, boolean>) || {},
    finalBillAmount: Number(raw.finalBillAmount || 0),
    createdAt: String(raw.createdAt || ''),
  };
}

/**
 * GET /api/v1/discharge/overview
 * Returns currently admitted IPD patients eligible for discharge and all completed discharge summaries.
 */
dischargeRouter.get(
  '/overview',
  blockSaasSupportClinicalAccess,
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'DOCTOR', 'NURSE', 'RECEPTIONIST'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const doctorFilter = getDoctorIsolationFilter(req);

    const [beds, settlements, dischargesRaw, patients] = await Promise.all([
      db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_beds`),
      db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_settlements`),
      db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/discharges`),
      db.listCollection<Record<string, unknown>>('global_patients'),
    ]);

    const settlementByUhid = new Map(settlements.map((s) => [String(s.uhid), s]));
    const patientByUhid = new Map(patients.map((p) => [String(p.uhid), p]));

    let occupiedBeds = beds.filter((b) => b.status === 'Occupied');
    if (doctorFilter.doctorId) {
      occupiedBeds = occupiedBeds.filter(
        (b) => !b.doctorId || b.doctorId === doctorFilter.doctorId
      );
    }

    const admittedPatients = occupiedBeds.map((bed) => {
      const uhid = String(bed.uhid || '');
      const patient = patientByUhid.get(uhid);
      const settlement = settlementByUhid.get(uhid);
      return {
        bedId: String(bed.bedId),
        wardType: String(bed.wardType || 'General'),
        uhid,
        patientName: String(bed.patientName || ''),
        ageGender: patient ? String(patient.ageGender || '') : '',
        phone: patient?.phoneEncrypted ? decryptField(String(patient.phoneEncrypted)) : '',
        allergy: patient?.allergyEncrypted ? decryptField(String(patient.allergyEncrypted)) : undefined,
        attendingDoctor: String(bed.doctor || ''),
        dayCount: Number(bed.dayCount || 1),
        admittedAt: bed.admittedAt ? String(bed.admittedAt) : undefined,
        admissionReason: bed.admissionReason ? String(bed.admissionReason) : '',
        nursingNote: bed.nursingNote ? String(bed.nursingNote) : '',
        runningBill: Number(bed.runningBill || 0),
        billSettled: Boolean(settlement),
      };
    });

    const completedDischarges = dischargesRaw
      .map(hydrateDischarge)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    res.json({ admittedPatients, completedDischarges });
  }
);

/**
 * POST /api/v1/discharge
 * Completes a patient's discharge: persists encrypted Discharge Summary, frees the IPD bed,
 * updates the patient's health timeline, and optionally pushes take-home meds to Pharmacy.
 */
dischargeRouter.post(
  '/',
  blockSaasSupportClinicalAccess,
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'DOCTOR', 'NURSE'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const parsed = createDischargeSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Please complete all required discharge fields.';
      res.status(400).json({ error: firstIssue, details: parsed.error.flatten() });
      return;
    }

    const data = parsed.data;
    const bed = await db.getDoc<Record<string, unknown>>(`tenants/${tenantId}/ipd_beds`, data.bedId);
    if (!bed || bed.status !== 'Occupied') {
      res.status(404).json({ error: `No active admission found in bed ${data.bedId}.` });
      return;
    }
    if (!assertDoctorOwnership(req, res, bed.doctorId ? String(bed.doctorId) : null)) {
      return;
    }

    const tenantDoc = await db.getDoc<Record<string, unknown>>('tenants', tenantId);
    const hospitalName = String(tenantDoc?.hospitalName || 'MedOS Hospital');

    const id = `dis-${Date.now()}`;
    const dischargeNumber = `DS-${new Date().getFullYear()}-${Date.now().toString().slice(-5)}`;
    const nowIso = new Date().toISOString();

    const record: Record<string, unknown> = {
      id,
      dischargeNumber,
      bedId: data.bedId,
      wardType: String(bed.wardType || 'General'),
      uhid: data.uhid,
      patientName: data.patientName,
      attendingDoctor: data.attendingDoctor,
      admittedAt: bed.admittedAt || nowIso,
      dischargeDate: data.dischargeDate,
      dischargeType: data.dischargeType,
      conditionAtDischarge: data.conditionAtDischarge,
      vitals: data.vitals,
      finalDiagnosisEncrypted: encryptField(data.finalDiagnosis),
      icdCode: data.icdCode || '',
      chiefComplaintsEncrypted: data.chiefComplaints ? encryptField(data.chiefComplaints) : undefined,
      hospitalCourseEncrypted: encryptField(data.hospitalCourse),
      proceduresPerformedEncrypted: data.proceduresPerformed
        ? encryptField(data.proceduresPerformed)
        : undefined,
      takeHomeMeds: data.takeHomeMeds,
      dietAndActivityEncrypted: data.dietAndActivity ? encryptField(data.dietAndActivity) : undefined,
      emergencyWarningsEncrypted: data.emergencyWarnings
        ? encryptField(data.emergencyWarnings)
        : undefined,
      followUpDate: data.followUpDate || '',
      followUpDoctor: data.followUpDoctor || data.attendingDoctor,
      clearance: data.clearance,
      finalBillAmount: Number(bed.runningBill || 0),
      dischargedBy: req.auth?.email,
      createdAt: nowIso,
    };

    await db.setDoc(`tenants/${tenantId}/discharges`, id, record);

    // Release IPD bed back to Available
    await db.setDoc(`tenants/${tenantId}/ipd_beds`, data.bedId, {
      id: data.bedId,
      bedId: data.bedId,
      wardType: String(bed.wardType || 'General'),
      status: 'Available',
    });

    // Update patient's global record & health timeline
    const patient = await db.getDoc<Record<string, unknown>>('global_patients', data.uhid);
    if (patient) {
      const timeline = Array.isArray(patient.timeline) ? [...(patient.timeline as unknown[])] : [];
      timeline.unshift({
        id: `tl-dis-${Date.now()}`,
        dateLabel: `Discharged · ${hospitalName}`,
        hospital: hospitalName,
        title: `Discharge Summary (${dischargeNumber}) — ${data.finalDiagnosis}`,
        summary: `${data.dischargeType} · Condition: ${data.conditionAtDischarge}`,
        category: 'Rx',
      });
      await db.updateDoc('global_patients', data.uhid, {
        wardBed: null,
        timeline,
      });

      const phone = patient.phoneEncrypted ? decryptField(String(patient.phoneEncrypted)) : '';
      if (phone) {
        await sendNotification({
          tenantId,
          channel: 'WHATSAPP',
          recipientPhone: phone,
          template: 'IPD_DISCHARGE_SUMMARY',
          message: `Discharge Summary ${dischargeNumber} is ready for ${data.patientName} (${data.uhid}). Follow-up: ${data.followUpDate || 'As advised'}.`,
          metadata: { dischargeNumber, uhid: data.uhid },
        });
      }

      // Optionally push take-home medications to Pharmacy OPD queue
      if (data.pushMedsToPharmacy && data.takeHomeMeds.length > 0) {
        for (let i = 0; i < data.takeHomeMeds.length; i++) {
          const med = data.takeHomeMeds[i];
          const rxId = `rx-dis-${Date.now()}-${i}`;
          await db.setDoc(`tenants/${tenantId}/pharmacy_orders`, rxId, {
            id: rxId,
            orderType: 'OPD',
            uhid: data.uhid,
            phoneBlindIndex: phone ? createBlindIndex(phone) : '',
            patientName: data.patientName,
            doctor: data.attendingDoctor,
            name: med.name,
            instructions: `${med.instructions} · ${med.duration}`,
            dose: med.dose,
            confidence: 100,
            schedule: 'Schedule H',
            batch: `DIS26-${100 + i}`,
            exp: '12/27',
            strips: 1,
            looseTabs: 0,
            gstPct: 12,
            unitStripPrice: 120,
            unitTabPrice: 12,
            stockUnits: 100,
            dispensed: false,
            createdAt: nowIso,
          });
        }
      }
    }

    res.status(201).json({
      discharge: hydrateDischarge(record),
      bedReleased: data.bedId,
    });
  }
);
