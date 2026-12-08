import type {
  AppointmentItem,
  DiagnosticOrder,
  ExpenseRecord,
  FamilyMember,
  IpdLineItem,
  ModuleId,
  OpdReceipt,
  QueueToken,
  RbacPermissionRow,
  RoleConfig,
  RoleKey,
  RxMedicine,
  SupportTicket,
  TpaClaim,
  WardBed,
  WhiteLabelConfig,
} from '../types/medos';

export const DESIGN_IMAGES = {
  hospitalLogo:
    'https://lh3.googleusercontent.com/aida/ALJJyrBb8cRJ-NxBGpcKXQInbwxYgAGd7WFzc3NdPN8sjLosGsZ_5SRSOIunYOimp-YQsNfcIEzDTNF5g4-NpnTv0BSwo8-vG0vWZHxwO2Ok_918eHin0BEE8bu3JJA_aJCTOUhFdajxSvcDc9tED0SpzeOmGmTmEMorxUm3YrLlR9D9j4UlMha0oGpNFpSi9Qz8QYxc0xcfZd_X6VPpx8NUd6OHTxYkfQxGWbQaYt7tqpz02BT09Ex5s3I',
  handwrittenRx:
    'https://lh3.googleusercontent.com/aida/ALJJyrAQ4BcU2TxjWoNOKPeekUqGw15Wpz0BaGkDvYZRQSbJ2Jhkj9zBBk2TXtxLWD6-gJAUnahdx8MOhigOpFmm9Up5U3nwFzJEogH9HrwmtboE9a6Whg-6aw5dKz-AfBA1npRpJaLqpJMAF5eL5F_jUJ75V7k4d57YJnrinyruKK_vlT4POzHtbJ5uFaOC7gWIAwBeKhckEilEa_A72VshyhWMVLcut_39SUuYUfgJa9VscXhtcSpb_NltVX1HxJE',
  chestXray:
    'https://lh3.googleusercontent.com/aida/ALJJyrB8MBEAMkOkrvpRTF6z_q9hTt16kNGx-cHKEwyI27M_IUBj0Znb9eid2Q65J5RclaHYWgTHGEDthpXHyv0Z2nhRqnLLTitaBEyq2TaVBazrk3-CII-aGyPOghJZp-HoMRZBQFAJyk8Ywz4SEsNBllWx0t7-dwCGfrx0er2JmMzmKRaYFXdXpB6X0hq6T1VC-40RITz7ShSjBc48Z2x5PIQatXU0Ta65rbW-0c_LCGEb9p49BU-EydvDLv8',
};

export const ROLE_CONFIGS: Record<RoleKey, RoleConfig> = {
  hospital_admin: {
    key: 'hospital_admin',
    label: 'Hospital Admin',
    selectLabel: 'Hospital Admin (Owner)',
    hint: 'Full hospital command, billing, RBAC & P&L.',
    allowed: [2, 3, 4, 5, 6, 7, 8, 9, 10],
    defaultMod: 2,
  },
  saas_super_admin: {
    key: 'saas_super_admin',
    label: 'SaaS Super Admin',
    selectLabel: 'SaaS Super Admin',
    hint: 'Platform entity onboarding & MRR metrics.',
    allowed: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    defaultMod: 1,
  },
  saas_support: {
    key: 'saas_support',
    label: 'SaaS Support (Scoped)',
    selectLabel: 'SaaS Support Agent (Scoped)',
    hint: 'Config & migration only; Clinical & P&L masked.',
    allowed: [1, 9],
    defaultMod: 1,
  },
  doctor: {
    key: 'doctor',
    label: 'Doctor (Dr. Sharma)',
    selectLabel: 'Doctor (Dr. Rajesh Sharma)',
    hint: 'Strict self-patient isolation; Expenses & POS hidden.',
    allowed: [4, 6, 7],
    defaultMod: 4,
  },
  receptionist: {
    key: 'receptionist',
    label: 'Receptionist',
    selectLabel: 'Receptionist (Front Desk)',
    hint: 'Family lookup, 1-hr queue & OPD receipts.',
    allowed: [2, 3],
    defaultMod: 3,
  },
  nurse: {
    key: 'nurse',
    label: 'Nurse (IPD Ward)',
    selectLabel: 'Nurse (IPD Ward)',
    hint: 'Vitals capture, IPD bed map & ward rounds.',
    allowed: [3, 7],
    defaultMod: 7,
  },
  pharmacist: {
    key: 'pharmacist',
    label: 'Pharmacist (POS)',
    selectLabel: 'Pharmacist (POS)',
    hint: 'OPD/IPD dispensing & Schedule H inventory.',
    allowed: [5],
    defaultMod: 5,
  },
  lab_tech: {
    key: 'lab_tech',
    label: 'Lab & Radiology Tech',
    selectLabel: 'Lab & Radiology Tech',
    hint: 'Diagnostic queue & Global UHID vault sync.',
    allowed: [6],
    defaultMod: 6,
  },
};

export const MODULE_LIST: { id: ModuleId; name: string }[] = [
  { id: 1, name: 'SaaS Super Admin' },
  { id: 2, name: 'Admin & Billing' },
  { id: 3, name: 'Reception & Queue' },
  { id: 4, name: 'Doctor Console' },
  { id: 5, name: 'Pharmacy POS' },
  { id: 6, name: 'Lab & Radiology' },
  { id: 7, name: 'IPD Ward & Vault' },
  { id: 8, name: 'Expenses & P&L' },
  { id: 9, name: 'Settings & Migration' },
  { id: 10, name: 'Patient Mobile' },
];

export const INITIAL_WHITE_LABEL: WhiteLabelConfig = {
  entityType: 'Multispecialty Hospital (All 10 Modules)',
  hospitalName: 'CityCare Multispecialty Hospital',
  subdomain: 'citycare.medos.in',
  gstin: '29AABCC4821M1Z5',
  drugLicense: 'KA-BLR-2024-88412',
  primaryColor: '#0F766E',
  features: {
    familyUhid: true,
    queueAlerts: true,
    aiPaperOcr: true,
    ipdTpaBilling: true,
  },
};

export const INITIAL_FAMILY_MEMBERS: FamilyMember[] = [
  {
    id: 'fam-1',
    name: 'Ramesh Kumar',
    shortName: 'Ramesh',
    ageGender: '45M',
    relation: 'Self',
    uhid: 'MED-2026-00101',
    bloodGroup: 'B+',
    phone: '+91 98765 43210',
    vitals: { bp: '124/80', temp: '98.4°F', spo2: '99%', weight: '74kg' },
  },
  {
    id: 'fam-2',
    name: 'Lakshmi Devi',
    shortName: 'Lakshmi',
    ageGender: '72F',
    relation: 'Mother',
    uhid: 'MED-2026-00102',
    bloodGroup: 'O+',
    phone: '+91 98765 43210',
    allergy: 'Penicillin',
    wardBed: 'ICU-04',
    vitals: { bp: '132/84', temp: '98.8°F', spo2: '98%', weight: '58kg' },
  },
  {
    id: 'fam-3',
    name: 'Aarav Kumar',
    shortName: 'Aarav',
    ageGender: '8M',
    relation: 'Son',
    uhid: 'MED-2026-00103',
    bloodGroup: 'B+',
    phone: '+91 98765 43210',
    vitals: { bp: '102/68', temp: '98.6°F', spo2: '99%', weight: '26kg' },
  },
];

export const INITIAL_SUPPORT_TICKETS: SupportTicket[] = [
  {
    id: '#409',
    title: 'CityCare Logo & 80mm Printer',
    subtitle: 'Thermal POS header alignment',
    assigned: 'Ananya K.',
    scopeBadge: 'Config Only · PII Locked',
  },
  {
    id: '#414',
    title: 'Apex Clinic -> Hospital Upgrade',
    subtitle: 'Enable IPD Ward & TPA Billing',
    assigned: 'Karthik M.',
    scopeBadge: 'Modules Only · P&L Locked',
  },
];

export const INITIAL_OPD_RECEIPTS: OpdReceipt[] = [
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

export const INITIAL_IPD_ITEMS: IpdLineItem[] = [
  {
    id: 'ipd-1',
    particulars: 'Room / ICU Rent',
    details: 'Bed ICU-04 · Ventilator & Nursing',
    qtyLabel: '4 Days',
    rate: 6500,
    total: 26000,
  },
  {
    id: 'ipd-2',
    particulars: 'Doctor Rounds & ICU Consult',
    details: 'Dr. Rajesh Sharma + Critical Care',
    qtyLabel: '4 Visits',
    rate: 3000,
    total: 12000,
  },
  {
    id: 'ipd-3',
    particulars: 'Pharmacy IPD Orders (Auto-Synced)',
    details: 'IV Meropenem, Nebulizers + GST',
    qtyLabel: '14 Items',
    rate: null,
    total: 14850,
  },
  {
    id: 'ipd-4',
    particulars: 'Lab & Radiology Tests',
    details: 'CBC, CRP, ABG, Chest X-Ray PA',
    qtyLabel: '4 Tests',
    rate: null,
    total: 8400,
  },
  {
    id: 'ipd-5',
    particulars: 'Procedures & Consumables',
    details: 'Central Line, Oxygen, PPE',
    qtyLabel: '1 Lot',
    rate: 18000,
    total: 18000,
  },
];

export const INITIAL_TPA_CLAIMS: TpaClaim[] = [
  {
    claimId: 'SH-9921',
    patientName: 'Lakshmi Devi',
    bed: 'ICU-04',
    provider: 'Star Health & Allied',
    status: 'Approved',
    approvedAmount: 40000,
  },
  {
    claimId: 'HDFC-7412',
    patientName: 'Kavita Menon',
    bed: 'PVT-102',
    provider: 'HDFC ERGO Health',
    status: 'Pre-Auth Review',
    approvedAmount: 85000,
  },
  {
    claimId: 'ICICI-3109',
    patientName: 'Mahesh Verma',
    bed: 'GEN-201',
    provider: 'ICICI Lombard',
    status: 'Pre-Auth Review',
    approvedAmount: 62000,
  },
];

export const INITIAL_QUEUE_TOKENS: QueueToken[] = [
  {
    tokenNumber: 18,
    uhid: 'MED-2026-00102',
    patientName: 'Lakshmi Devi',
    ageGender: '72F',
    doctor: 'Dr. Rajesh Sharma',
    estMinutes: 48,
    alertStatus: '1-Hr Alert Sent',
    bp: '132/84',
    temp: '98.8°F',
    spo2: '98%',
    wt: '58kg',
  },
  {
    tokenNumber: 19,
    uhid: 'MED-2026-00419',
    patientName: 'Suresh Babu',
    ageGender: '51M',
    doctor: 'Dr. Rajesh Sharma',
    estMinutes: 56,
    alertStatus: '1-Hr Alert Sent',
  },
  {
    tokenNumber: 22,
    uhid: 'MED-2026-004799',
    patientName: 'Kavita Menon',
    ageGender: '41F',
    doctor: 'Dr. Rajesh Sharma',
    estMinutes: 80,
    alertStatus: 'Alert Queued',
  },
];

export const INITIAL_APPOINTMENTS: AppointmentItem[] = [
  { id: 'apt-1', patientName: 'Ramesh Kumar', time: '11:30 AM', channel: 'Online', checkedIn: false },
  { id: 'apt-2', patientName: 'Aarav Kumar', time: '12:00 PM', channel: 'App', checkedIn: false },
  { id: 'apt-3', patientName: 'Meenakshi Rao', time: '12:30 PM', channel: 'WhatsApp', checkedIn: true },
];

export const INITIAL_RX_ITEMS: RxMedicine[] = [
  {
    id: 'rx-1',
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
  },
  {
    id: 'rx-2',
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
  },
];

export const INITIAL_DIAGNOSTIC_ORDERS: DiagnosticOrder[] = [
  {
    id: 'diag-1',
    patientName: 'Lakshmi Devi',
    location: 'ICU-04',
    uhid: 'MED-2026-00102',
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
    doctor: 'Dr. Rajesh Sharma',
    tests: 'Lipid Profile, HbA1c',
    priority: 'OPD Routine',
    status: 'Sample Collected',
    wbc: '7,200 /µL',
    crp: '2.1 mg/L',
    hasXray: false,
  },
];

export const INITIAL_WARD_BEDS: WardBed[] = [
  {
    bedId: 'ICU-04',
    wardType: 'ICU',
    status: 'Occupied',
    dayCount: 4,
    patientName: 'Lakshmi Devi',
    uhid: 'MED-2026-00102',
    doctor: 'Dr. Rajesh Sharma',
    runningBill: 79250,
  },
  {
    bedId: 'PVT-102',
    wardType: 'Private',
    status: 'Occupied',
    dayCount: 2,
    patientName: 'Kavita Menon',
    uhid: 'MED-2026-004799',
    doctor: 'Dr. Meera Iyer',
    runningBill: 34800,
  },
  {
    bedId: 'GEN-204',
    wardType: 'General',
    status: 'Available',
  },
  {
    bedId: 'ICU-05',
    wardType: 'ICU',
    status: 'Occupied',
    dayCount: 1,
    patientName: 'Arvind Nair',
    uhid: 'MED-2026-005011',
    doctor: 'Dr. Rajesh Sharma',
    runningBill: 18400,
  },
  {
    bedId: 'PVT-103',
    wardType: 'Private',
    status: 'Available',
  },
  {
    bedId: 'GEN-205',
    wardType: 'General',
    status: 'Occupied',
    dayCount: 3,
    patientName: 'Mahesh Verma',
    uhid: 'MED-2026-004882',
    doctor: 'Dr. Meera Iyer',
    runningBill: 22900,
  },
];

export const INITIAL_EXPENSES: ExpenseRecord[] = [
  { id: 'exp-1', date: '07 Dec', vendor: 'Cipla Distributors', category: 'Pharmacy Stock', amount: 142000 },
  { id: 'exp-2', date: '05 Dec', vendor: 'Roche Diagnostics', category: 'Lab Reagents', amount: 48500 },
  { id: 'exp-3', date: '02 Dec', vendor: 'Staff & Consultant Payroll', category: 'Salaries', amount: 465000 },
  { id: 'exp-4', date: '01 Dec', vendor: 'BESCOM & Facility Lease', category: 'Rent & Utilities', amount: 129500 },
];

export const INITIAL_RBAC_MATRIX: RbacPermissionRow[] = [
  { moduleName: 'OPD & Family Lookup', view: true, create: true, edit: true, export: true },
  { moduleName: 'Doctor EMR & Prescriptions', view: true, create: true, edit: false, export: false },
  { moduleName: 'Pharmacy POS & FEFO', view: true, create: true, edit: true, export: false },
  { moduleName: 'Hospital Expenses & P&L', view: false, create: false, edit: false, export: false },
];
