import { db } from './firebaseClient.js';

export const DEFAULT_TENANT_ID = 'citycare';

/**
 * Idempotently initializes the base hospital workspace configuration
 * (tenant profile, physical ward beds, queue state, and role permission matrix)
 * with zero dummy patients, bills, orders, or expenses.
 */
export async function seedInitialDataIfEmpty(): Promise<void> {
  const existingTenant = await db.getDoc('tenants', DEFAULT_TENANT_ID);
  if (existingTenant) return;

  // 1. Base Hospital Workspace Configuration
  await db.setDoc('tenants', DEFAULT_TENANT_ID, {
    id: DEFAULT_TENANT_ID,
    entityType: 'Multispecialty Hospital (All Modules)',
    hospitalName: 'MedOS Hospital',
    subdomain: 'hospital.medos.in',
    gstin: '',
    drugLicense: '',
    hfrFacilityId: '',
    primaryColor: '#0F766E',
    planTier: 'hospital',
    monthlyFee: 14999,
    printerFormat: '80mm Thermal POS',
    whatsappAlerts: true,
    strictDoctorIsolation: true,
    supportAccessGranted: false,
    features: {
      familyUhid: true,
      queueAlerts: true,
      aiPaperOcr: true,
      ipdTpaBilling: true,
    },
    createdAt: new Date().toISOString(),
  });

  // 2. Clean OPD Rolling Queue State (starts at 0 until first patient token is issued)
  await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/opd_meta`, 'queue_state', {
    runningToken: 0,
    avgMinutesPerPatient: 8,
    completedCount: 0,
    doctorId: '',
    doctorName: '',
    updatedAt: new Date().toISOString(),
  });

  // 3. Physical IPD Ward Beds (All start Available — no dummy admissions)
  const wardBeds = [
    { id: 'ICU-01', bedId: 'ICU-01', wardType: 'ICU', status: 'Available' },
    { id: 'ICU-02', bedId: 'ICU-02', wardType: 'ICU', status: 'Available' },
    { id: 'PVT-101', bedId: 'PVT-101', wardType: 'Private', status: 'Available' },
    { id: 'PVT-102', bedId: 'PVT-102', wardType: 'Private', status: 'Available' },
    { id: 'GEN-201', bedId: 'GEN-201', wardType: 'General', status: 'Available' },
    { id: 'GEN-202', bedId: 'GEN-202', wardType: 'General', status: 'Available' },
  ];
  for (const bed of wardBeds) {
    await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/ipd_beds`, bed.bedId, bed);
  }

  // 4. Default Role Permission Matrix
  const rbacRows = [
    { id: 'rbac-1', moduleName: 'OPD & Family Lookup', view: true, create: true, edit: true, export: true },
    { id: 'rbac-2', moduleName: 'Doctor EMR & Prescriptions', view: true, create: true, edit: false, export: false },
    { id: 'rbac-3', moduleName: 'Pharmacy POS & Inventory', view: true, create: true, edit: true, export: false },
    { id: 'rbac-4', moduleName: 'IPD Ward & Discharge', view: true, create: true, edit: true, export: false },
    { id: 'rbac-5', moduleName: 'Hospital Expenses & P&L', view: false, create: false, edit: false, export: false },
  ];
  for (const row of rbacRows) {
    await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/rbac_roles`, row.id, row);
  }
}
