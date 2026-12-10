import type { ModuleId, RoleConfig, RoleKey, WhiteLabelConfig } from '../types/medos';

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
    hint: 'Full hospital operations, billing, staff access, discharge & finances.',
    allowed: [2, 3, 4, 5, 6, 7, 11, 8, 9, 10],
    defaultMod: 3,
  },
  saas_super_admin: {
    key: 'saas_super_admin',
    label: 'SaaS Super Admin',
    selectLabel: 'SaaS Super Admin (Developer)',
    hint: 'Full platform control with Role Preview switcher across all workspaces.',
    allowed: [1, 2, 3, 4, 5, 6, 7, 11, 8, 9, 10],
    defaultMod: 1,
  },
  saas_support: {
    key: 'saas_support',
    label: 'Support Staff',
    selectLabel: 'Support Staff',
    hint: 'Setup & data import only; patient records & finances remain private.',
    allowed: [1, 9],
    defaultMod: 1,
  },
  doctor: {
    key: 'doctor',
    label: 'Doctor',
    selectLabel: 'Doctor',
    hint: 'Consult assigned patients, review lab reports, wards & discharge.',
    allowed: [4, 6, 7, 11],
    defaultMod: 4,
  },
  receptionist: {
    key: 'receptionist',
    label: 'Receptionist',
    selectLabel: 'Receptionist (Front Desk)',
    hint: 'Patient registration, OPD tokens, billing & discharge desk.',
    allowed: [2, 3, 11],
    defaultMod: 3,
  },
  nurse: {
    key: 'nurse',
    label: 'Nurse (IPD Ward)',
    selectLabel: 'Nurse (IPD Ward)',
    hint: 'Vitals capture, IPD bed management, ward rounds & discharge.',
    allowed: [3, 7, 11],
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
    hint: 'Manage diagnostic orders and publish lab/scan reports.',
    allowed: [6],
    defaultMod: 6,
  },
  patient: {
    key: 'patient',
    label: 'Patient Portal',
    selectLabel: 'Patient (Family Vault)',
    hint: 'View live queue token, family health records, lab reports & consent OTP.',
    allowed: [10],
    defaultMod: 10,
  },
};

export const MODULE_LIST: { id: ModuleId; name: string }[] = [
  { id: 1, name: 'Platform Admin' },
  { id: 2, name: 'Admin & Billing' },
  { id: 3, name: 'Reception & Queue' },
  { id: 4, name: 'Doctor Console' },
  { id: 5, name: 'Pharmacy POS' },
  { id: 6, name: 'Lab & Radiology' },
  { id: 7, name: 'IPD Ward & Vault' },
  { id: 11, name: 'Discharge' },
  { id: 8, name: 'Expenses & P&L' },
  { id: 9, name: 'Settings & Import' },
  { id: 10, name: 'Patient Mobile' },
];

export const INITIAL_WHITE_LABEL: WhiteLabelConfig = {
  entityType: 'Multispecialty Hospital (All Modules)',
  hospitalName: 'MedOS Hospital',
  subdomain: 'hospital.medos.in',
  gstin: '',
  drugLicense: '',
  hfrFacilityId: '',
  primaryColor: '#0F766E',
  features: {
    familyUhid: true,
    queueAlerts: true,
    aiPaperOcr: true,
    ipdTpaBilling: true,
  },
};
