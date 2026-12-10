import type {
  AdmittedPatientForDischarge,
  AppointmentItem,
  AuthUserSession,
  DiagnosticOrder,
  DischargeRecord,
  ExpenseRecord,
  FamilyMember,
  IpdLineItem,
  OpdReceipt,
  QueueToken,
  RbacPermissionRow,
  RoleKey,
  RxMedicine,
  StaffMember,
  SupportTicket,
  TakeHomeMed,
  TpaClaim,
  WardBed,
  WhiteLabelConfig,
} from '../types/medos';
import {
  type BatchSyncResponse,
  buildOptimisticOfflineResponse,
  enqueueOfflineMutation,
  isOfflineQueueableEndpoint,
  type OfflineMutation,
  registerOfflineSyncHandlers,
  replayOfflineQueue,
} from './offlineSyncQueue';

const DEFAULT_API_BASE = '/api/v1';

function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  if (configured) return configured.replace(/\/$/, '');
  return DEFAULT_API_BASE;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

// In-memory auth session state (never stored in localStorage)
let currentRole: RoleKey = 'hospital_admin';
let currentTenantId = 'citycare';
let canSwitchRolesFlag = false;
let firebaseIdToken: string | null = null;
let globalErrorNotifier: ((msg: string) => void) | null = null;

export function setApiContext(opts: {
  role?: RoleKey;
  tenantId?: string;
  idToken?: string | null;
  canSwitchRoles?: boolean;
  onError?: (msg: string) => void;
}) {
  if (opts.role !== undefined) currentRole = opts.role;
  if (opts.tenantId !== undefined) currentTenantId = opts.tenantId;
  if (opts.idToken !== undefined) firebaseIdToken = opts.idToken;
  if (opts.canSwitchRoles !== undefined) canSwitchRolesFlag = opts.canSwitchRoles;
  if (opts.onError !== undefined) globalErrorNotifier = opts.onError;

  registerOfflineSyncHandlers(executeSyncBatch, opts.onError || globalErrorNotifier || undefined);
}

async function executeSyncBatch(
  mutations: OfflineMutation[],
  tenantId: string,
  actorRole: RoleKey
): Promise<BatchSyncResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-medos-role': actorRole || currentRole,
    'x-medos-tenant': tenantId || currentTenantId,
    ...(firebaseIdToken ? { Authorization: `Bearer ${firebaseIdToken}` } : {}),
  };
  const res = await fetch(`${getApiBaseUrl()}/sync/batch`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ mutations }),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ApiError(String(data.error || `Sync failed (${res.status})`), res.status);
  }
  return data as unknown as BatchSyncResponse;
}

async function request<T>(
  endpoint: string,
  options: RequestInit & { suppressErrorToast?: boolean } = {}
): Promise<T> {
  const { suppressErrorToast, headers: customHeaders, body, ...rest } = options;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const method = (rest.method || 'GET').toUpperCase();
  const canOfflineQueue = !isFormData && isOfflineQueueableEndpoint(endpoint, method);

  const parseJsonPayload = (): Record<string, unknown> => {
    if (typeof body === 'string') {
      try {
        return JSON.parse(body) as Record<string, unknown>;
      } catch {
        return {};
      }
    }
    return {};
  };

  // Immediate offline interception when browser is offline
  if (canOfflineQueue && typeof navigator !== 'undefined' && !navigator.onLine) {
    const payload = parseJsonPayload();
    const queued = await enqueueOfflineMutation({
      endpoint,
      method: method as 'POST' | 'PATCH' | 'PUT',
      payload,
      tenantId: currentTenantId,
      actorRole: currentRole,
    });
    return buildOptimisticOfflineResponse(endpoint, payload, queued) as T;
  }

  const headers: Record<string, string> = {
    ...(canSwitchRolesFlag || !firebaseIdToken ? { 'x-medos-role': currentRole } : {}),
    'x-medos-tenant': currentTenantId,
    ...(currentRole === 'doctor' ? { 'x-medos-doctor-id': 'doc-rajesh' } : {}),
    ...(firebaseIdToken ? { Authorization: `Bearer ${firebaseIdToken}` } : {}),
    ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
    ...(customHeaders as Record<string, string> | undefined),
  };

  const url = `${getApiBaseUrl()}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      method,
      headers,
      body,
    });
  } catch (networkErr) {
    // Intercept network timeout / Failed to fetch for critical counter writes
    if (canOfflineQueue) {
      const payload = parseJsonPayload();
      const queued = await enqueueOfflineMutation({
        endpoint,
        method: method as 'POST' | 'PATCH' | 'PUT',
        payload,
        tenantId: currentTenantId,
        actorRole: currentRole,
      });
      return buildOptimisticOfflineResponse(endpoint, payload, queued) as T;
    }
    const msg =
      networkErr instanceof Error ? networkErr.message : 'Network error connecting to MedOS API';
    if (!suppressErrorToast && globalErrorNotifier) {
      globalErrorNotifier(msg);
    }
    throw networkErr;
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errMsg = String(data.error || `Request failed (${res.status})`);
    const err = new ApiError(errMsg, res.status, data.code ? String(data.code) : undefined);
    if (!suppressErrorToast && globalErrorNotifier) {
      globalErrorNotifier(errMsg);
    }
    throw err;
  }

  return data as T;
}

export interface HydratedPatient extends FamilyMember {
  clinicalNotes?: string;
  otpVerified?: boolean;
  crossHospitalLocked?: boolean;
  externalRecordsCount?: number;
  consents?: Array<{ id: string; hospital: string; scope: string; active: boolean }>;
  timeline?: Array<{
    id: string;
    tenantId?: string;
    dateLabel: string;
    hospital: string;
    title: string;
    category: 'Rx' | 'Pharmacy' | 'Lab PDFs';
    summary?: string;
    fileUrl?: string;
  }>;
  coldArchive?: Array<{ date: string; hospital: string; summary: string }>;
  coldArchiveCount?: number;
}

export interface AuditLogItem {
  id: string;
  actorRole: string;
  actorUid: string;
  method: string;
  path: string;
  action: string;
  statusCode: number;
  timestamp: string;
}

export interface MigrationJob {
  id: string;
  fileName: string;
  totalRows: number;
  processedRows: number;
  duplicatePhonesMerged: number;
  status: string;
  mappings: Array<{
    sourceColumn: string;
    targetField: string;
    confidence: number;
    rationale?: string;
  }>;
}

export const medosApi = {
  // Authentication (Signed Role Session)
  login: (email: string, pin: string, tenantId = 'citycare') =>
    request<{ token: string; user: AuthUserSession }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, pin, tenantId }),
    }),

  patientLogin: (phoneOrUhid: string) =>
    request<{ token: string; user: AuthUserSession }>('/auth/patient-login', {
      method: 'POST',
      body: JSON.stringify({ phoneOrUhid }),
    }),

  getMe: (token: string) =>
    request<{ user: AuthUserSession }>('/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
      suppressErrorToast: true,
    }),

  // Health
  health: () =>
    request<{ status: string; storageMode: string; timestamp: string }>('/health', {
      suppressErrorToast: true,
    }),

  // Module 1 & 9: Tenants, Support Queue, Settings, Plan Upgrade, Custom RBAC
  getPlatformOverview: () =>
    request<{
      kpis: {
        activeHospitals: number;
        activeClinics: number;
        pharmaciesAndLabs: number;
        globalUhids: number;
        monthlyMrr: number;
      };
      tenants: WhiteLabelConfig[];
      tickets: SupportTicket[];
    }>('/tenants'),

  onboardTenant: (payload: WhiteLabelConfig) =>
    request<{ tenant: WhiteLabelConfig }>('/tenants', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  addSupportTicket: (engineerName: string, scope: string) =>
    request<{ ticket: SupportTicket }>('/tenants/support-tickets', {
      method: 'POST',
      body: JSON.stringify({ engineerName, scope }),
    }),

  getTenantDetails: (tenantId = 'citycare') =>
    request<{
      tenant: WhiteLabelConfig & {
        planTier?: 'clinic' | 'hospital';
        printerFormat?: string;
        whatsappAlerts?: boolean;
        strictDoctorIsolation?: boolean;
        supportAccessGranted?: boolean;
      };
      rbacMatrix: Array<RbacPermissionRow & { id: string }>;
      staff: StaffMember[];
      auditLogs: AuditLogItem[];
    }>(`/tenants/${tenantId}`),

  updateTenantSettings: (
    tenantId: string,
    payload: Partial<
      WhiteLabelConfig & {
        printerFormat: string;
        whatsappAlerts: boolean;
        strictDoctorIsolation: boolean;
        supportAccessGranted: boolean;
      }
    >
  ) =>
    request<{ tenant: WhiteLabelConfig }>(`/tenants/${tenantId}/settings`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  upgradeTenantPlan: (tenantId: string, planTier: 'clinic' | 'hospital') =>
    request<{ tenant: WhiteLabelConfig; zeroDataLossVerified: boolean }>(
      `/tenants/${tenantId}/upgrade`,
      {
        method: 'PATCH',
        body: JSON.stringify({ planTier }),
      }
    ),

  upsertRbacRole: (tenantId: string, role: RbacPermissionRow & { id?: string }) =>
    request<{ role: RbacPermissionRow & { id: string } }>(`/tenants/${tenantId}/roles`, {
      method: 'POST',
      body: JSON.stringify(role),
    }),

  createStaff: (
    tenantId: string,
    payload: { name: string; email: string; role: string; pin: string; hprDoctorId?: string }
  ) =>
    request<{ staff: StaffMember }>(`/tenants/${tenantId}/staff`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateStaff: (
    tenantId: string,
    staffId: string,
    payload: { name?: string; role?: string; hprDoctorId?: string }
  ) =>
    request<{ staff: StaffMember }>(
      `/tenants/${tenantId}/staff/${encodeURIComponent(staffId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  // Universal Family UHID Hub (Header + Reception + Doctor + Patient Mobile)
  familyLookup: (phoneOrQuery: string) =>
    request<{
      query: string;
      blindIndexPrefix: string;
      count: number;
      members: HydratedPatient[];
    }>(`/patients/family-lookup?phone=${encodeURIComponent(phoneOrQuery)}`),

  registerPatient: (payload: {
    phone: string;
    name: string;
    ageGender: string;
    relation: string;
    bloodGroup: string;
    allergy?: string;
    abhaNumber?: string;
    abhaAddress?: string;
  }) =>
    request<{ member: HydratedPatient; qrPayload: string }>('/patients/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePatientAbdm: (
    uhid: string,
    payload: { abhaNumber?: string; abhaAddress?: string }
  ) =>
    request<{ patient: HydratedPatient; abdmVerified: boolean }>(
      `/patients/${encodeURIComponent(uhid)}/abdm`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  requestPatientOtp: (uhid: string) =>
    request<{ uhid: string; otpSent: boolean; provider: string; devOtpPreview?: string }>(
      `/patients/${encodeURIComponent(uhid)}/request-otp`,
      { method: 'POST' }
    ),

  verifyPatientOtp: (uhid: string, otp: string) =>
    request<{
      verified: boolean;
      uhid: string;
      coldArchive: Array<{ date: string; hospital: string; summary: string }>;
      timeline: HydratedPatient['timeline'];
    }>(`/patients/${encodeURIComponent(uhid)}/verify-otp`, {
      method: 'POST',
      body: JSON.stringify({ otp }),
    }),

  getPatientVault: (uhid: string) =>
    request<{ patient: HydratedPatient }>(`/patients/${encodeURIComponent(uhid)}/vault`),

  togglePatientConsent: (uhid: string, consentId: string) =>
    request<{
      uhid: string;
      consents: Array<{ id: string; hospital: string; scope: string; active: boolean }>;
    }>(`/patients/${encodeURIComponent(uhid)}/consents/${encodeURIComponent(consentId)}/toggle`, {
      method: 'POST',
    }),

  uploadPaperRecord: (uhid: string, file?: File, title?: string) => {
    const form = new FormData();
    if (file) form.append('file', file);
    if (title) form.append('title', title);
    return request<{ entry: NonNullable<HydratedPatient['timeline']>[number]; timeline: HydratedPatient['timeline'] }>(
      `/patients/${encodeURIComponent(uhid)}/upload-paper-record`,
      {
        method: 'POST',
        body: form,
      }
    );
  },

  // Module 3: OPD Reception & Dynamic 1-Hour Queue Engine
  getOpdQueue: () =>
    request<{
      queueState: { runningToken: number; avgMinutesPerPatient: number; doctorName: string };
      tokens: QueueToken[];
      appointments: AppointmentItem[];
    }>('/opd/queue'),

  issueOpdToken: (payload: {
    uhid: string;
    patientName: string;
    ageGender: string;
    phone: string;
    doctor: string;
    department: string;
    paymentMode: string;
    fee: number;
  }) =>
    request<{ token: QueueToken; receipt: OpdReceipt; offlineQueued?: boolean; tempLocalId?: string }>(
      '/opd/tokens',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  recordTokenVitals: (
    tokenNumber: number,
    vitals: { bp: string; temp: string; spo2: string; wt?: string }
  ) =>
    request<{ token: QueueToken; offlineQueued?: boolean; tempLocalId?: string }>('/opd/vitals', {
      method: 'POST',
      body: JSON.stringify({ tokenNumber, ...vitals }),
    }),

  advanceNextToken: (actualConsultMinutes = 8) =>
    request<{
      queueState: { runningToken: number; avgMinutesPerPatient: number };
      tokens: QueueToken[];
      alertsTriggered: Array<{ tokenNumber: number; patientName: string; estMinutes: number }>;
    }>('/opd/next-token', {
      method: 'POST',
      body: JSON.stringify({ actualConsultMinutes }),
    }),

  createAppointment: (payload: {
    patientName: string;
    uhid?: string;
    time: string;
    channel: string;
  }) =>
    request<{ appointment: AppointmentItem }>('/opd/appointments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleAppointmentCheckIn: (aptId: string) =>
    request<{ appointment: AppointmentItem }>(`/opd/appointments/${encodeURIComponent(aptId)}/check-in`, {
      method: 'PATCH',
    }),

  // Module 4: EMR Doctor Console & Gemini Vision OCR
  getEmrPatients: () =>
    request<{
      strictDoctorIsolation: boolean;
      doctorId: string | null;
      doctorHprId?: string | null;
      patients: HydratedPatient[];
    }>('/emr/patients'),

  ocrPrescription: (file: File, uhid: string, patientName: string, phone: string) => {
    const form = new FormData();
    form.append('image', file);
    form.append('uhid', uhid);
    form.append('patientName', patientName);
    form.append('phone', phone);
    return request<{
      consultationId: string;
      rxImageUrl?: string;
      diagnosisSummary: string;
      medicines: RxMedicine[];
      labOrders: string[];
    }>('/emr/ocr-prescription', {
      method: 'POST',
      body: form,
    });
  },

  saveConsultation: (payload: {
    uhid: string;
    patientName: string;
    phone: string;
    diagnosis: string;
    medicines: Array<{
      name: string;
      instructions: string;
      dose: string;
      confidence: number;
      unitStripPrice: number;
    }>;
    labOrders: string[];
  }) =>
    request<{ consultationId: string; pushedMedsCount: number; runningToken?: number }>(
      '/emr/consultations',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  // Module 5: Pharmacy POS & FEFO Inventory (OPD + IPD)
  getPharmacyOrders: (type: 'ALL' | 'OPD' | 'IPD' | 'WALKIN' = 'ALL', q = '') =>
    request<{
      items: Array<RxMedicine & { orderType?: string; patientName?: string }>;
      totals: { subtotal: number; cgst: number; sgst: number; grandTotal: number };
      nearExpiryAlerts: Array<{ name: string; batch: string; exp: string; daysLeft: number }>;
    }>(`/pharmacy/orders?type=${encodeURIComponent(type)}&q=${encodeURIComponent(q)}`),

  addPharmacyItem: (payload: {
    orderType: 'OPD' | 'IPD' | 'WALKIN';
    uhid: string;
    phone: string;
    patientName: string;
    name: string;
    strips?: number;
    looseTabs?: number;
  }) =>
    request<{ item: RxMedicine }>('/pharmacy/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePharmacyQty: (id: string, strips: number, looseTabs: number) =>
    request<{ item: RxMedicine }>(`/pharmacy/orders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ strips, looseTabs }),
    }),

  checkoutPharmacy: (
    mode: 'COLLECT_PAYMENT' | 'PUSH_TO_IPD',
    uhid: string,
    orderType: 'OPD' | 'IPD' | 'WALKIN' | 'ALL' = 'OPD'
  ) =>
    request<{
      mode: string;
      invoiceId?: string;
      grandTotal?: number;
      pushedAmount?: number;
      scheduleHLogged: number;
      offlineQueued?: boolean;
      tempLocalId?: string;
    }>('/pharmacy/dispense', {
      method: 'POST',
      body: JSON.stringify({ mode, uhid, orderType }),
    }),

  // Module 6: Lab & Radiology Diagnostics
  getLabOrders: (priority = 'ALL', q = '') =>
    request<{ orders: DiagnosticOrder[] }>(
      `/lab/orders?priority=${encodeURIComponent(priority)}&q=${encodeURIComponent(q)}`
    ),

  updateLabOrderStatus: (orderId: string, status: string) =>
    request<{ order: DiagnosticOrder }>(`/lab/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  publishLabReport: (orderId: string, wbc: string, crp: string, file?: File) => {
    const form = new FormData();
    form.append('wbc', wbc);
    form.append('crp', crp);
    if (file) form.append('report', file);
    return request<{ order: DiagnosticOrder; syncedToGlobalVault: boolean }>(
      `/lab/orders/${encodeURIComponent(orderId)}/publish`,
      {
        method: 'POST',
        body: form,
      }
    );
  },

  // Module 7: IPD Ward & Vault
  getIpdBeds: () =>
    request<{
      beds: Array<WardBed & { nursingNote?: string }>;
      occupiedCount: number;
      availableCount: number;
    }>('/ipd/beds'),

  admitIpdPatient: (
    bedId: string,
    payload: { patientName: string; uhid: string; doctor: string; dailyRate?: number; admissionReason?: string }
  ) =>
    request<{ bed: WardBed }>(`/ipd/beds/${encodeURIComponent(bedId)}/admit`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  saveIpdRoundNote: (bedId: string, note: string) =>
    request<{ bed: WardBed }>(`/ipd/beds/${encodeURIComponent(bedId)}/rounds`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),

  uploadIpdVaultDoc: (bedId: string, file: File) => {
    const form = new FormData();
    form.append('document', file);
    return request<{ fileName: string; publicUrl: string }>(
      `/ipd/beds/${encodeURIComponent(bedId)}/vault-upload`,
      {
        method: 'POST',
        body: form,
      }
    );
  },

  // Module 11: Discharge Management
  getDischargeOverview: () =>
    request<{
      admittedPatients: AdmittedPatientForDischarge[];
      completedDischarges: DischargeRecord[];
    }>('/discharge/overview'),

  completeDischarge: (payload: {
    bedId: string;
    uhid: string;
    patientName: string;
    attendingDoctor: string;
    dischargeType: DischargeRecord['dischargeType'];
    dischargeDate: string;
    conditionAtDischarge: DischargeRecord['conditionAtDischarge'];
    vitals: { bp: string; pulse: string; temp: string; spo2: string };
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
    clearance: DischargeRecord['clearance'];
    pushMedsToPharmacy: boolean;
  }) =>
    request<{ discharge: DischargeRecord; bedReleased: string }>('/discharge', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Module 2: Multi-Stage Billing Engine
  getBillingSummary: (uhid?: string) =>
    request<{
      kpis: {
        todayRevenue: number;
        opdRevenue?: number;
        ipdRevenue?: number;
        pharmacyRevenue?: number;
        occupiedBeds: number;
        totalBeds: number;
        activeStaff: number;
        pendingTpaAmount: number;
        pendingTpaCount: number;
      };
      activeIpdPatient: {
        uhid: string;
        patientName: string;
        bedId: string;
        doctor: string;
        dayCount: number;
      } | null;
      opdReceipts: OpdReceipt[];
      ipdItems: IpdLineItem[];
      ipdTotals: {
        grossTotal: number;
        cgst: number;
        sgst: number;
        tpaApproved: number;
        advancePaid: number;
        netPayable: number;
        settled: boolean;
      };
      tpaClaims: TpaClaim[];
    }>(`/billing/summary${uhid ? `?uhid=${encodeURIComponent(uhid)}` : ''}`),

  addIpdCharge: (payload: {
    uhid: string;
    particulars: string;
    details?: string;
    qtyLabel?: string;
    rate?: number | null;
    total: number;
  }) =>
    request<{ item: IpdLineItem }>('/billing/ipd/charges', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  settleIpdBill: (payload: { uhid: string; upi: number; cash: number; card: number }) =>
    request<{ settlement: { receiptNumber: string; netPayable: number } }>('/billing/ipd/settle', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createTpaClaim: (payload: {
    patientName: string;
    uhid?: string;
    bed: string;
    provider: string;
    approvedAmount: number;
  }) =>
    request<{ claim: TpaClaim }>('/billing/tpa', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  approveTpaClaim: (claimId: string) =>
    request<{ claim: TpaClaim }>(`/billing/tpa/${encodeURIComponent(claimId)}/approve`, {
      method: 'PATCH',
    }),

  // Module 8: Expenses & P&L Analytics (Hospital Admin Exclusive)
  getExpensesAnalytics: (tenantId = 'citycare') =>
    request<{
      summary: {
        monthlyRevenue: number;
        totalExpenses: number;
        netProfit: number;
        pendingVendorBills: number;
      };
      monthlyTrend: Array<{ month: string; rev: number; exp: number }>;
      breakdown: Array<{ label: string; pct: number }>;
      expenses: Array<ExpenseRecord & { receiptUrl?: string; receiptFileName?: string }>;
    }>(`/tenants/${tenantId}/expenses/analytics`),

  createExpense: (
    tenantId: string,
    payload: { vendor: string; category: string; amount: number; file?: File }
  ) => {
    const form = new FormData();
    form.append('vendor', payload.vendor);
    form.append('category', payload.category);
    form.append('amount', String(payload.amount));
    if (payload.file) form.append('receipt', payload.file);
    return request<{ expense: ExpenseRecord }>(`/tenants/${tenantId}/expenses`, {
      method: 'POST',
      body: form,
    });
  },

  deleteExpense: (tenantId: string, expenseId: string) =>
    request<{ deleted: boolean }>(`/tenants/${tenantId}/expenses/${encodeURIComponent(expenseId)}`, {
      method: 'DELETE',
    }),

  // Module 9: AI Legacy Excel/CSV Migration
  getMigrationStatus: () => request<{ job: MigrationJob | null }>('/migration/status'),

  mapMigrationColumns: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<{ job: MigrationJob; mappings: MigrationJob['mappings'] }>(
      '/migration/map-columns',
      {
        method: 'POST',
        body: form,
      }
    );
  },

  processMigrationChunk: (chunkRows = 15000) =>
    request<{ job: MigrationJob; duplicatesMergedInChunk: number }>('/migration/process-chunk', {
      method: 'POST',
      body: JSON.stringify({ chunkRows }),
    }),

  // Upgrade 1: Manual Offline Queue Sync Trigger
  triggerOfflineSync: () => replayOfflineQueue(),

  // Upgrade 3: 1-Click Full Hospital Data Export (Hospital Admin Exclusive)
  getTenantExportStatus: (tenantId = 'citycare') =>
    request<{
      canExport: boolean;
      totalExports: number;
      lastExportedAt: string | null;
      lastExportedBy: string | null;
      lastAction: string | null;
    }>(`/tenants/${encodeURIComponent(tenantId)}/export/status`, {
      suppressErrorToast: true,
    }),

  downloadTenantExport: async (
    tenantId = 'citycare',
    format: 'zip' | 'json' | 'csv' = 'zip'
  ): Promise<{ blob: Blob; filename: string }> => {
    const headers: Record<string, string> = {
      'x-medos-role': currentRole,
      'x-medos-tenant': currentTenantId,
      ...(firebaseIdToken ? { Authorization: `Bearer ${firebaseIdToken}` } : {}),
    };
    const url = `${getApiBaseUrl()}/tenants/${encodeURIComponent(tenantId)}/export?format=${encodeURIComponent(format)}`;
    const res = await fetch(url, { method: 'GET', headers });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      const errMsg = String(data.error || `Export failed (${res.status})`);
      if (globalErrorNotifier) globalErrorNotifier(errMsg);
      throw new ApiError(errMsg, res.status, data.code ? String(data.code) : undefined);
    }
    const disposition = res.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename =
      match?.[1] || `medos_${tenantId}_export.${format === 'zip' ? 'zip' : format}`;
    const blob = await res.blob();
    return { blob, filename };
  },
};
