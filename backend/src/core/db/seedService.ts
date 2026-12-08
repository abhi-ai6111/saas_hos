import { db } from './firebaseClient.js';
import { createBlindIndex, encryptField, hashWithPepper } from '../security/cryptoService.js';

export const DEFAULT_TENANT_ID = 'citycare';

/**
 * Idempotently seeds realistic initial data for CityCare Multispecialty Hospital
 * using real AES-256-GCM encryption, HMAC-SHA256 blind indexes, and Argon2id hashes.
 */
export async function seedInitialDataIfEmpty(): Promise<void> {
  const existingTenant = await db.getDoc('tenants', DEFAULT_TENANT_ID);
  if (existingTenant) return;

  // 1. Default Tenant (White-Label + Plan + Modules)
  await db.setDoc('tenants', DEFAULT_TENANT_ID, {
    id: DEFAULT_TENANT_ID,
    entityType: 'Multispecialty Hospital (All 10 Modules)',
    hospitalName: 'CityCare Multispecialty Hospital',
    subdomain: 'citycare.medos.in',
    gstin: '29AABCC4821M1Z5',
    drugLicense: 'KA-BLR-2024-88412',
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

  // 2. SaaS Support Tickets
  const supportTickets = [
    {
      id: '#409',
      title: 'CityCare Logo & 80mm Printer',
      subtitle: 'Thermal POS header alignment',
      assigned: 'Ananya K.',
      scopeBadge: 'Config Only · PII Locked',
      createdAt: '2026-12-06T09:15:00.000Z',
    },
    {
      id: '#414',
      title: 'Apex Clinic -> Hospital Upgrade',
      subtitle: 'Enable IPD Ward & TPA Billing',
      assigned: 'Karthik M.',
      scopeBadge: 'Modules Only · P&L Locked',
      createdAt: '2026-12-07T08:30:00.000Z',
    },
  ];
  for (const ticket of supportTickets) {
    await db.setDoc('saas_support_tickets', ticket.id, ticket);
  }

  // 3. Global Family UHID Patients (Encrypted PII + Blind Index for +91 98765 43210)
  const defaultFamilyPhone = '+91 98765 43210';
  const familyPhoneBlindIndex = createBlindIndex(defaultFamilyPhone);
  const demoOtpHash = await hashWithPepper('482910');

  const familyPatients = [
    {
      id: 'fam-1',
      uhid: 'MED-2026-00101',
      uhidBlindIndex: createBlindIndex('MED-2026-00101'),
      phoneBlindIndex: familyPhoneBlindIndex,
      phoneEncrypted: encryptField(defaultFamilyPhone),
      nameEncrypted: encryptField('Ramesh Kumar'),
      shortName: 'Ramesh',
      ageGender: '45M',
      relation: 'Self',
      bloodGroup: 'B+',
      tenantIds: [DEFAULT_TENANT_ID, 'apollo-spectra'],
      assignedDoctorId: 'doc-rajesh',
      assignedDoctorName: 'Dr. Rajesh Sharma',
      vitals: { bp: '124/80', temp: '98.4°F', spo2: '99%', weight: '74kg' },
      clinicalNotesEncrypted: encryptField('Routine lipid follow-up; stable blood pressure.'),
      consentOtpHash: demoOtpHash,
      consentOtpPlainDemo: '482 910',
      otpVerified: true,
      consents: [
        { id: 'c1', hospital: 'CityCare Multispecialty', scope: 'Dr. Sharma · Full Vault', active: true },
        { id: 'c2', hospital: 'Apollo Spectra', scope: 'Lab Reports Only', active: true },
      ],
      timeline: [
        {
          id: 'tl-r1',
          dateLabel: 'Today · CityCare Multispecialty',
          hospital: 'CityCare Multispecialty',
          title: 'OPD Lipid Profile & Consult',
          category: 'Lab PDFs',
        },
      ],
      coldArchive: [
        { date: '14 Jul 2022', hospital: 'Manipal OPD', summary: 'Annual Preventive Check — Normal ECG' },
      ],
    },
    {
      id: 'fam-2',
      uhid: 'MED-2026-00102',
      uhidBlindIndex: createBlindIndex('MED-2026-00102'),
      phoneBlindIndex: familyPhoneBlindIndex,
      phoneEncrypted: encryptField(defaultFamilyPhone),
      nameEncrypted: encryptField('Lakshmi Devi'),
      shortName: 'Lakshmi',
      ageGender: '72F',
      relation: 'Mother',
      bloodGroup: 'O+',
      allergyEncrypted: encryptField('Penicillin'),
      wardBed: 'ICU-04',
      tenantIds: [DEFAULT_TENANT_ID, 'apollo-spectra'],
      assignedDoctorId: 'doc-rajesh',
      assignedDoctorName: 'Dr. Rajesh Sharma',
      vitals: { bp: '132/84', temp: '98.8°F', spo2: '98%', weight: '58kg' },
      clinicalNotesEncrypted: encryptField(
        'Community-acquired lower respiratory tract infection; responding well to IV Meropenem & nebulization.'
      ),
      consentOtpHash: demoOtpHash,
      consentOtpPlainDemo: '482 910',
      otpVerified: true,
      consents: [
        { id: 'c1', hospital: 'CityCare Multispecialty', scope: 'Dr. Sharma · Full Vault', active: true },
        { id: 'c2', hospital: 'Apollo Spectra', scope: 'Lab Reports Only', active: true },
      ],
      timeline: [
        {
          id: 'tl-1',
          dateLabel: 'Today · CityCare Multispecialty',
          hospital: 'CityCare Multispecialty',
          title: 'IPD Chest X-Ray & CRP Report',
          category: 'Lab PDFs',
        },
        {
          id: 'tl-2',
          dateLabel: '18 Nov · Apollo Spectra',
          hospital: 'Apollo Spectra',
          title: 'Pulmonology Consultation Rx',
          category: 'Rx',
        },
        {
          id: 'tl-3',
          dateLabel: '02 Oct · MedPlus Pharmacy',
          hospital: 'MedPlus Pharmacy',
          title: 'Azithral 500mg & Pan 40mg Bill',
          category: 'Pharmacy',
        },
      ],
      coldArchive: [
        { date: '14 Jul 2022', hospital: 'Manipal OPD', summary: 'HbA1c 6.4% · Endocrine Review' },
        { date: '09 Feb 2020', hospital: "St. Martha's Hospital", summary: 'Baseline 12-Lead ECG Normal' },
        { date: '21 Aug 2019', hospital: 'Apollo Clinic', summary: 'Spirometry Baseline Normal' },
      ],
    },
    {
      id: 'fam-3',
      uhid: 'MED-2026-00103',
      uhidBlindIndex: createBlindIndex('MED-2026-00103'),
      phoneBlindIndex: familyPhoneBlindIndex,
      phoneEncrypted: encryptField(defaultFamilyPhone),
      nameEncrypted: encryptField('Aarav Kumar'),
      shortName: 'Aarav',
      ageGender: '8M',
      relation: 'Son',
      bloodGroup: 'B+',
      tenantIds: [DEFAULT_TENANT_ID],
      assignedDoctorId: 'doc-meera',
      assignedDoctorName: 'Dr. Meera Iyer',
      vitals: { bp: '102/68', temp: '98.6°F', spo2: '99%', weight: '26kg' },
      clinicalNotesEncrypted: encryptField('Pediatric immunization up to date.'),
      consentOtpHash: demoOtpHash,
      consentOtpPlainDemo: '482 910',
      otpVerified: false,
      consents: [
        { id: 'c1', hospital: 'CityCare Multispecialty', scope: 'Pediatrics Vault', active: true },
      ],
      timeline: [
        {
          id: 'tl-a1',
          dateLabel: '12 Oct · CityCare Pediatrics',
          hospital: 'CityCare Multispecialty',
          title: 'Annual Pediatric Wellness Check',
          category: 'Rx',
        },
      ],
      coldArchive: [],
    },
  ];

  for (const p of familyPatients) {
    await db.setDoc('global_patients', p.uhid, p);
  }

  // 4. OPD Rolling Queue State & Tokens
  await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/opd_meta`, 'queue_state', {
    runningToken: 12,
    avgMinutesPerPatient: 8,
    completedCount: 11,
    doctorId: 'doc-rajesh',
    doctorName: 'Dr. Rajesh Sharma',
    updatedAt: new Date().toISOString(),
  });

  const initialTokens = [
    {
      id: 'tok-18',
      tokenNumber: 18,
      uhid: 'MED-2026-00102',
      patientName: 'Lakshmi Devi',
      ageGender: '72F',
      phone: defaultFamilyPhone,
      doctorId: 'doc-rajesh',
      doctor: 'Dr. Rajesh Sharma',
      estMinutes: 48,
      alertStatus: '1-Hr Alert Sent',
      alertSentAt: new Date().toISOString(),
      bp: '132/84',
      temp: '98.8°F',
      spo2: '98%',
      wt: '58kg',
    },
    {
      id: 'tok-19',
      tokenNumber: 19,
      uhid: 'MED-2026-00419',
      patientName: 'Suresh Babu',
      ageGender: '51M',
      phone: '+91 98450 11223',
      doctorId: 'doc-rajesh',
      doctor: 'Dr. Rajesh Sharma',
      estMinutes: 56,
      alertStatus: '1-Hr Alert Sent',
      alertSentAt: new Date().toISOString(),
    },
    {
      id: 'tok-22',
      tokenNumber: 22,
      uhid: 'MED-2026-004799',
      patientName: 'Kavita Menon',
      ageGender: '41F',
      phone: '+91 99001 44556',
      doctorId: 'doc-meera',
      doctor: 'Dr. Meera Iyer',
      estMinutes: 80,
      alertStatus: 'Alert Queued',
    },
  ];
  for (const tok of initialTokens) {
    await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/opd_queue`, tok.id, tok);
  }

  // 5. Appointments
  const appointments = [
    { id: 'apt-1', patientName: 'Ramesh Kumar', uhid: 'MED-2026-00101', time: '11:30 AM', channel: 'Online', checkedIn: false },
    { id: 'apt-2', patientName: 'Aarav Kumar', uhid: 'MED-2026-00103', time: '12:00 PM', channel: 'App', checkedIn: false },
    { id: 'apt-3', patientName: 'Meenakshi Rao', uhid: 'MED-2026-004501', time: '12:30 PM', channel: 'WhatsApp', checkedIn: true },
  ];
  for (const apt of appointments) {
    await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/appointments`, apt.id, apt);
  }

  // 6. Pharmacy FEFO Inventory & Active Orders (OPD + IPD)
  const pharmacyOrders = [
    {
      id: 'rx-1',
      orderType: 'OPD',
      uhid: 'MED-2026-00102',
      phoneBlindIndex: familyPhoneBlindIndex,
      patientName: 'Lakshmi Devi',
      doctor: 'Dr. Rajesh Sharma',
      name: 'Tab. Azithral 500mg',
      instructions: 'After Food · 5D',
      dose: '1-0-0',
      confidence: 99,
      schedule: 'Schedule H',
      batch: 'B26-091A',
      exp: '08/27',
      strips: 1,
      looseTabs: 5,
      gstPct: 12,
      unitStripPrice: 235,
      unitTabPrice: 23.5,
      dispensed: false,
    },
    {
      id: 'rx-2',
      orderType: 'OPD',
      uhid: 'MED-2026-00102',
      phoneBlindIndex: familyPhoneBlindIndex,
      patientName: 'Lakshmi Devi',
      doctor: 'Dr. Rajesh Sharma',
      name: 'Tab. Pan 40mg',
      instructions: 'Before Food · 7D',
      dose: '1-0-0',
      confidence: 97,
      schedule: 'Schedule H',
      batch: 'P40-112',
      exp: '11/27',
      strips: 1,
      looseTabs: 0,
      gstPct: 12,
      unitStripPrice: 254.46,
      unitTabPrice: 25.45,
      dispensed: false,
    },
    {
      id: 'rx-3',
      orderType: 'IPD',
      uhid: 'MED-2026-00102',
      phoneBlindIndex: familyPhoneBlindIndex,
      patientName: 'Lakshmi Devi (ICU-04)',
      doctor: 'Dr. Rajesh Sharma',
      name: 'Inj. Meropenem 1g IV',
      instructions: 'IV q8h · ICU Chart',
      dose: '1-1-1',
      confidence: 100,
      schedule: 'Schedule H1',
      batch: 'MR26-019',
      exp: '04/27',
      strips: 3,
      looseTabs: 0,
      gstPct: 12,
      unitStripPrice: 680,
      unitTabPrice: 680,
      dispensed: false,
    },
  ];
  for (const item of pharmacyOrders) {
    await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/pharmacy_orders`, item.id, item);
  }

  // 7. Lab & Radiology Diagnostic Orders (OPD + IPD)
  const diagOrders = [
    {
      id: 'diag-1',
      patientName: 'Lakshmi Devi',
      location: 'ICU-04',
      uhid: 'MED-2026-00102',
      doctorId: 'doc-rajesh',
      doctor: 'Dr. Rajesh Sharma',
      tests: 'CBC, CRP Quantitative, Chest X-Ray PA',
      priority: 'STAT IPD',
      status: 'STAT IPD',
      wbc: '11,400 /µL',
      crp: '24.5 mg/L',
      hasXray: true,
    },
    {
      id: 'diag-2',
      patientName: 'Ramesh Kumar',
      location: 'OPD #13',
      uhid: 'MED-2026-00101',
      doctorId: 'doc-rajesh',
      doctor: 'Dr. Rajesh Sharma',
      tests: 'Lipid Profile, HbA1c',
      priority: 'OPD Routine',
      status: 'Sample Collected',
      wbc: '7,200 /µL',
      crp: '2.1 mg/L',
      hasXray: false,
    },
  ];
  for (const d of diagOrders) {
    await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/lab_orders`, d.id, d);
  }

  // 8. IPD Ward Beds
  const wardBeds = [
    {
      id: 'ICU-04',
      bedId: 'ICU-04',
      wardType: 'ICU',
      status: 'Occupied',
      dayCount: 4,
      patientName: 'Lakshmi Devi',
      uhid: 'MED-2026-00102',
      doctorId: 'doc-rajesh',
      doctor: 'Dr. Rajesh Sharma',
      runningBill: 79250,
      nursingNote: 'Vitals stable on 2L/min O2 support. IV Meropenem 1g administered at 08:00 AM.',
    },
    {
      id: 'PVT-102',
      bedId: 'PVT-102',
      wardType: 'Private',
      status: 'Occupied',
      dayCount: 2,
      patientName: 'Kavita Menon',
      uhid: 'MED-2026-004799',
      doctorId: 'doc-meera',
      doctor: 'Dr. Meera Iyer',
      runningBill: 34800,
      nursingNote: 'Post-op Day 2 recovery satisfactory; oral fluids tolerated.',
    },
    { id: 'GEN-204', bedId: 'GEN-204', wardType: 'General', status: 'Available' },
    {
      id: 'ICU-05',
      bedId: 'ICU-05',
      wardType: 'ICU',
      status: 'Occupied',
      dayCount: 1,
      patientName: 'Arvind Nair',
      uhid: 'MED-2026-005011',
      doctorId: 'doc-rajesh',
      doctor: 'Dr. Rajesh Sharma',
      runningBill: 18400,
      nursingNote: 'Continuous cardiac telemetry monitoring active.',
    },
    { id: 'PVT-103', bedId: 'PVT-103', wardType: 'Private', status: 'Available' },
    {
      id: 'GEN-205',
      bedId: 'GEN-205',
      wardType: 'General',
      status: 'Occupied',
      dayCount: 3,
      patientName: 'Mahesh Verma',
      uhid: 'MED-2026-004882',
      doctorId: 'doc-meera',
      doctor: 'Dr. Meera Iyer',
      runningBill: 22900,
      nursingNote: 'Afebrile for 24 hrs; planned discharge tomorrow.',
    },
  ];
  for (const bed of wardBeds) {
    await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/ipd_beds`, bed.bedId, bed);
  }

  // 9. Billing: OPD Receipts, IPD Consolidated Line Items, TPA Claims
  const opdReceipts = [
    {
      id: 'OPD-2026-8818',
      patientName: 'Ramesh Kumar',
      ageGender: '45M',
      uhid: 'MED-2026-00101',
      doctor: 'Dr. Rajesh Sharma',
      paymentMode: 'UPI',
      status: 'UPI Paid',
      amount: 500,
    },
    {
      id: 'OPD-2026-8817',
      patientName: 'Suresh Babu',
      ageGender: '51M',
      uhid: 'MED-2026-00419',
      doctor: 'Dr. Rajesh Sharma',
      paymentMode: 'Card',
      status: 'Card Paid',
      amount: 750,
    },
    {
      id: 'OPD-2026-8816',
      patientName: 'Kavita Menon',
      ageGender: '41F',
      uhid: 'MED-2026-004799',
      doctor: 'Dr. Meera Iyer',
      paymentMode: 'Cash',
      status: 'Cash Paid',
      amount: 600,
    },
  ];
  for (const r of opdReceipts) {
    await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/opd_receipts`, r.id, r);
  }

  const ipdItems = [
    {
      id: 'ipd-1',
      uhid: 'MED-2026-00102',
      particulars: 'Room / ICU Rent',
      details: 'Bed ICU-04 · Ventilator & Nursing',
      qtyLabel: '4 Days',
      rate: 6500,
      total: 26000,
    },
    {
      id: 'ipd-2',
      uhid: 'MED-2026-00102',
      particulars: 'Doctor Rounds & ICU Consult',
      details: 'Dr. Rajesh Sharma + Critical Care',
      qtyLabel: '4 Visits',
      rate: 3000,
      total: 12000,
    },
    {
      id: 'ipd-3',
      uhid: 'MED-2026-00102',
      particulars: 'Pharmacy IPD Orders (Auto-Synced)',
      details: 'IV Meropenem, Nebulizers + GST',
      qtyLabel: '14 Items',
      rate: null,
      total: 14850,
    },
    {
      id: 'ipd-4',
      uhid: 'MED-2026-00102',
      particulars: 'Lab & Radiology Tests',
      details: 'CBC, CRP, ABG, Chest X-Ray PA',
      qtyLabel: '4 Tests',
      rate: null,
      total: 8400,
    },
    {
      id: 'ipd-5',
      uhid: 'MED-2026-00102',
      particulars: 'Procedures & Consumables',
      details: 'Central Line, Oxygen, PPE',
      qtyLabel: '1 Lot',
      rate: 18000,
      total: 18000,
    },
  ];
  for (const item of ipdItems) {
    await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/ipd_bill_items`, item.id, item);
  }

  const tpaClaims = [
    {
      id: 'SH-9921',
      claimId: 'SH-9921',
      patientName: 'Lakshmi Devi',
      bed: 'ICU-04',
      provider: 'Star Health & Allied',
      status: 'Approved',
      approvedAmount: 40000,
    },
    {
      id: 'HDFC-7412',
      claimId: 'HDFC-7412',
      patientName: 'Kavita Menon',
      bed: 'PVT-102',
      provider: 'HDFC ERGO Health',
      status: 'Pre-Auth Review',
      approvedAmount: 85000,
    },
    {
      id: 'ICICI-3109',
      claimId: 'ICICI-3109',
      patientName: 'Mahesh Verma',
      bed: 'GEN-201',
      provider: 'ICICI Lombard',
      status: 'Pre-Auth Review',
      approvedAmount: 62000,
    },
  ];
  for (const claim of tpaClaims) {
    await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/tpa_claims`, claim.claimId, claim);
  }

  // 10. Expenses (Hospital Admin Exclusive)
  const expenses = [
    { id: 'exp-1', date: '07 Dec', vendor: 'Cipla Distributors', category: 'Pharmacy Stock', amount: 142000 },
    { id: 'exp-2', date: '05 Dec', vendor: 'Roche Diagnostics', category: 'Lab Reagents', amount: 48500 },
    { id: 'exp-3', date: '02 Dec', vendor: 'Staff & Consultant Payroll', category: 'Salaries', amount: 465000 },
    { id: 'exp-4', date: '01 Dec', vendor: 'BESCOM & Facility Lease', category: 'Rent & Utilities', amount: 129500 },
  ];
  for (const exp of expenses) {
    await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/expenses`, exp.id, exp);
  }

  // 11. Custom RBAC Matrix & Migration Job State
  const rbacRows = [
    { id: 'rbac-1', moduleName: 'OPD & Family Lookup', view: true, create: true, edit: true, export: true },
    { id: 'rbac-2', moduleName: 'Doctor EMR & Prescriptions', view: true, create: true, edit: false, export: false },
    { id: 'rbac-3', moduleName: 'Pharmacy POS & FEFO', view: true, create: true, edit: true, export: false },
    { id: 'rbac-4', moduleName: 'Hospital Expenses & P&L', view: false, create: false, edit: false, export: false },
  ];
  for (const row of rbacRows) {
    await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/rbac_roles`, row.id, row);
  }

  await db.setDoc(`tenants/${DEFAULT_TENANT_ID}/migration_jobs`, 'active_job', {
    id: 'active_job',
    fileName: 'old_hospital_patients_120k.xlsx',
    totalRows: 120000,
    processedRows: 45000,
    duplicatePhonesMerged: 180,
    status: 'in_progress',
    mappings: [
      { sourceColumn: 'Pt_Mobile', targetField: 'Family Phone (+91 Key)', confidence: 99, rationale: '10-digit Indian mobile numbers' },
      { sourceColumn: 'Patient_Full_Name', targetField: 'Full Name (Individual UHID)', confidence: 98, rationale: 'Person full name strings' },
      { sourceColumn: 'Batch_Code', targetField: 'Pharmacy Batch # (FEFO)', confidence: 95, rationale: 'Alphanumeric pharmaceutical batch identifiers' },
    ],
  });
}
