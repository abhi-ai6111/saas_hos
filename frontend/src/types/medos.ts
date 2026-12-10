export type ModuleId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11;

export type RoleKey =
  | 'hospital_admin'
  | 'saas_super_admin'
  | 'saas_support'
  | 'doctor'
  | 'receptionist'
  | 'nurse'
  | 'pharmacist'
  | 'lab_tech'
  | 'patient';

export interface AuthUserSession {
  uid: string;
  name: string;
  email: string;
  role: RoleKey;
  baseRole: RoleKey;
  tenantId: string;
  canSwitchRoles: boolean;
}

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
  abhaNumber?: string;
  abhaAddress?: string;
  abdmVerified?: boolean;
  allergy?: string;
  wardBed?: string;
  vitals: {
    bp: string;
    temp: string;
    spo2: string;
    weight: string;
  };
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: string;
  hprDoctorId?: string;
  abdmVerified?: boolean;
  createdAt?: string;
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
  uhid?: string;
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
  uhid?: string;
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
  uhid?: string;
  patientName?: string;
  orderType?: string;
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
  reportUrl?: string;
  reportFileName?: string;
}

export interface WardVaultDoc {
  id: string;
  fileName: string;
  publicUrl: string;
  uploadedAt: string;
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
  nursingNote?: string;
  admissionReason?: string;
  admittedAt?: string;
  vaultDocuments?: WardVaultDoc[];
}

export interface TakeHomeMed {
  name: string;
  dose: string;
  duration: string;
  instructions: string;
}

export interface AdmittedPatientForDischarge {
  bedId: string;
  wardType: string;
  uhid: string;
  patientName: string;
  ageGender: string;
  phone: string;
  allergy?: string;
  attendingDoctor: string;
  dayCount: number;
  admittedAt?: string;
  admissionReason: string;
  nursingNote: string;
  runningBill: number;
  billSettled: boolean;
}

export interface DischargeRecord {
  id: string;
  dischargeNumber: string;
  bedId: string;
  wardType: string;
  uhid: string;
  patientName: string;
  attendingDoctor: string;
  admittedAt?: string;
  dischargeDate: string;
  dischargeType:
    | 'Normal Recovery'
    | 'LAMA (Left Against Medical Advice)'
    | 'Referred to Higher Center'
    | 'Transfer'
    | 'Expired';
  conditionAtDischarge: 'Stable' | 'Improved' | 'Guarded' | 'Critical';
  vitals: {
    bp: string;
    pulse: string;
    temp: string;
    spo2: string;
  };
  finalDiagnosis: string;
  icdCode?: string;
  chiefComplaints?: string;
  hospitalCourse: string;
  proceduresPerformed?: string;
  takeHomeMeds: TakeHomeMed[];
  dietAndActivity?: string;
  emergencyWarnings?: string;
  followUpDate?: string;
  followUpDoctor?: string;
  clearance: {
    billSettled: boolean;
    pharmacyCleared: boolean;
    reportsHandedOver: boolean;
    cannulaRemoved: boolean;
    summarySigned: boolean;
  };
  finalBillAmount: number;
  createdAt: string;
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
  hfrFacilityId?: string;
  primaryColor: string;
  features: {
    familyUhid: boolean;
    queueAlerts: boolean;
    aiPaperOcr: boolean;
    ipdTpaBilling: boolean;
  };
}
