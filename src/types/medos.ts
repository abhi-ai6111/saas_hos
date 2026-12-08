export type ModuleId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;

export type RoleKey =
  | 'hospital_admin'
  | 'saas_super_admin'
  | 'saas_support'
  | 'doctor'
  | 'receptionist'
  | 'nurse'
  | 'pharmacist'
  | 'lab_tech';

export interface RoleConfig {
  key: RoleKey;
  label: string;
  selectLabel: string;
  hint: string;
  allowed: ModuleId[];
  defaultMod: ModuleId;
}

export interface FamilyMember {
  id: string;
  name: string;
  shortName: string;
  ageGender: string;
  relation: string;
  uhid: string;
  bloodGroup: string;
  phone: string;
  allergy?: string;
  wardBed?: string;
  vitals: {
    bp: string;
    temp: string;
    spo2: string;
    weight: string;
  };
}

export interface SupportTicket {
  id: string;
  title: string;
  subtitle: string;
  assigned: string;
  scopeBadge: string;
}

export interface OpdReceipt {
  id: string;
  patientName: string;
  ageGender: string;
  uhid: string;
  doctor: string;
  paymentMode: string;
  status: 'UPI Paid' | 'Cash Paid' | 'Card Paid';
  amount: number;
}

export interface IpdLineItem {
  id: string;
  particulars: string;
  details: string;
  qtyLabel: string;
  rate: number | null;
  total: number;
}

export interface TpaClaim {
  claimId: string;
  patientName: string;
  bed: string;
  provider: string;
  status: 'Approved' | 'Pre-Auth Review' | 'Query Raised';
  approvedAmount: number;
}

export interface QueueToken {
  tokenNumber: number;
  uhid: string;
  patientName: string;
  ageGender: string;
  doctor: string;
  estMinutes: number;
  alertStatus: '1-Hr Alert Sent' | 'Alert Queued' | 'In Consultation' | 'Completed';
  bp?: string;
  temp?: string;
  spo2?: string;
  wt?: string;
}

export interface AppointmentItem {
  id: string;
  patientName: string;
  time: string;
  channel: string;
  checkedIn: boolean;
}

export interface RxMedicine {
  id: string;
  name: string;
  instructions: string;
  dose: string;
  confidence: number;
  schedule: 'Schedule H' | 'Schedule H1' | 'OTC';
  batch: string;
  exp: string;
  strips: number;
  looseTabs: number;
  gstPct: number;
  unitStripPrice: number;
  unitTabPrice: number;
}

export interface DiagnosticOrder {
  id: string;
  patientName: string;
  location: string;
  uhid: string;
  doctor: string;
  tests: string;
  priority: 'STAT IPD' | 'OPD Routine';
  status: 'STAT IPD' | 'Sample Collected' | 'Published to UHID';
  wbc?: string;
  crp?: string;
  hasXray?: boolean;
}

export interface WardBed {
  bedId: string;
  wardType: 'ICU' | 'Private' | 'General';
  status: 'Occupied' | 'Available';
  dayCount?: number;
  patientName?: string;
  uhid?: string;
  doctor?: string;
  runningBill?: number;
}

export interface ExpenseRecord {
  id: string;
  date: string;
  vendor: string;
  category: string;
  amount: number;
}

export interface RbacPermissionRow {
  moduleName: string;
  view: boolean;
  create: boolean;
  edit: boolean;
  export: boolean;
}

export interface WhiteLabelConfig {
  entityType: string;
  hospitalName: string;
  subdomain: string;
  gstin: string;
  drugLicense: string;
  primaryColor: string;
  features: {
    familyUhid: boolean;
    queueAlerts: boolean;
    aiPaperOcr: boolean;
    ipdTpaBilling: boolean;
  };
}
