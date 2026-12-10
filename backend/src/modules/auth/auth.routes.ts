import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../core/db/firebaseClient.js';
import { DEFAULT_TENANT_ID } from '../../core/db/seedService.js';
import type { BackendRole } from '../../core/middleware/rbacGuard.js';
import { createBlindIndex, hashWithPepper, verifyWithPepper } from '../../core/security/cryptoService.js';

export const authRouter = Router();

export interface SignedSessionPayload {
  uid: string;
  name: string;
  email: string;
  role: BackendRole;
  baseRole: BackendRole;
  tenantId: string;
  doctorId?: string;
  doctorName?: string;
  exp: number;
}

interface BuiltinAccount {
  uid: string;
  name: string;
  email: string;
  role: BackendRole;
  tenantId: string;
  doctorId?: string;
  doctorName?: string;
  defaultPin: string;
  title: string;
  pinHash?: string;
}

const BUILTIN_ACCOUNTS: BuiltinAccount[] = [
  {
    uid: 'usr-super-admin',
    name: 'SaaS Super Admin (Developer)',
    email: 'superadmin@medos.in',
    role: 'SAAS_SUPER_ADMIN',
    tenantId: DEFAULT_TENANT_ID,
    defaultPin: '9999',
    title: 'Platform Developer · Role Preview Enabled',
  },
  {
    uid: 'usr-saas-support',
    name: 'Support Engineer',
    email: 'support@medos.in',
    role: 'SAAS_SUPPORT',
    tenantId: DEFAULT_TENANT_ID,
    defaultPin: '1001',
    title: 'Onboarding & Setup (Zero-PII)',
  },
  {
    uid: 'usr-hosp-admin',
    name: 'Hospital Administrator',
    email: 'admin@hospital.medos.in',
    role: 'HOSPITAL_ADMIN',
    tenantId: DEFAULT_TENANT_ID,
    defaultPin: '2001',
    title: 'Hospital Owner · Full Operations & P&L',
  },
  {
    uid: 'usr-doctor-rajesh',
    name: 'Dr. Rajesh Sharma',
    email: 'doctor@hospital.medos.in',
    role: 'DOCTOR',
    tenantId: DEFAULT_TENANT_ID,
    doctorId: 'doc-rajesh',
    doctorName: 'Dr. Rajesh Sharma',
    defaultPin: '3001',
    title: 'Consultant Physician · EMR & IPD',
  },
  {
    uid: 'usr-reception',
    name: 'Front Desk Receptionist',
    email: 'reception@hospital.medos.in',
    role: 'RECEPTIONIST',
    tenantId: DEFAULT_TENANT_ID,
    defaultPin: '4001',
    title: 'Registration, Tokens & Billing Desk',
  },
  {
    uid: 'usr-nurse',
    name: 'Ward Duty Nurse',
    email: 'nurse@hospital.medos.in',
    role: 'NURSE',
    tenantId: DEFAULT_TENANT_ID,
    defaultPin: '5001',
    title: 'Vitals, IPD Wards & Discharge Care',
  },
  {
    uid: 'usr-pharmacist',
    name: 'Chief Pharmacist',
    email: 'pharmacy@hospital.medos.in',
    role: 'PHARMACIST',
    tenantId: DEFAULT_TENANT_ID,
    defaultPin: '6001',
    title: 'OPD/IPD Pharmacy POS & FEFO Stock',
  },
  {
    uid: 'usr-lab-tech',
    name: 'Lab & Radiology Technician',
    email: 'lab@hospital.medos.in',
    role: 'LAB_TECH',
    tenantId: DEFAULT_TENANT_ID,
    defaultPin: '7001',
    title: 'Diagnostics Queue & Report Upload',
  },
  {
    uid: 'usr-patient',
    name: 'Patient Portal User',
    email: 'patient@hospital.medos.in',
    role: 'PATIENT',
    tenantId: DEFAULT_TENANT_ID,
    defaultPin: '8001',
    title: 'Family Health Vault & Live Token',
  },
];

let builtinHashesReady: Promise<void> | null = null;
function ensureBuiltinHashes(): Promise<void> {
  if (!builtinHashesReady) {
    builtinHashesReady = (async () => {
      for (const acc of BUILTIN_ACCOUNTS) {
        acc.pinHash = await hashWithPepper(acc.defaultPin);
      }
    })();
  }
  return builtinHashesReady;
}

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET ||
    process.env.PEPPER_SECRET ||
    'medos-dev-session-secret-change-in-production'
  );
}

export function signSessionToken(payload: SignedSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `medos.${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SignedSessionPayload | null {
  if (!token.startsWith('medos.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SignedSessionPayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function mapStaffRoleString(rawRole: string): BackendRole {
  const r = rawRole.toLowerCase();
  if (r.includes('super')) return 'SAAS_SUPER_ADMIN';
  if (r.includes('support')) return 'SAAS_SUPPORT';
  if (r.includes('admin')) return 'HOSPITAL_ADMIN';
  if (r.includes('doctor') || r.includes('physician') || r.includes('surgeon')) return 'DOCTOR';
  if (r.includes('nurse') || r.includes('ward')) return 'NURSE';
  if (r.includes('pharm')) return 'PHARMACIST';
  if (r.includes('lab') || r.includes('radio') || r.includes('diag')) return 'LAB_TECH';
  if (r.includes('patient')) return 'PATIENT';
  return 'RECEPTIONIST';
}

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  pin: z.string().trim().min(4, 'PIN must be at least 4 characters').max(20),
  tenantId: z.string().trim().optional(),
});

const patientQuickLoginSchema = z.object({
  phoneOrUhid: z.string().trim().min(3, 'Enter your registered mobile number or UHID'),
});

/**
 * POST /api/v1/auth/login
 * Authenticates built-in workspace roles OR real hospital staff provisioned in Settings (via Argon2id PIN).
 * Issues an HMAC-SHA256 signed session token locking each user to their authorized role.
 */
authRouter.post('/login', async (req, res) => {
  await ensureBuiltinHashes();
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials' });
    return;
  }

  const emailLower = parsed.data.email.toLowerCase();
  const tenantId = (parsed.data.tenantId || DEFAULT_TENANT_ID).replace(/[^a-zA-Z0-9_-]/g, '');

  // 1. Check real hospital staff stored in tenants/{tenantId}/staff (Argon2id + pepper PIN)
  const staffList = await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/staff`);
  const matchedStaff = staffList.find(
    (s) => String(s.email || '').toLowerCase() === emailLower
  );

  if (matchedStaff && matchedStaff.pinHash) {
    const valid = await verifyWithPepper(String(matchedStaff.pinHash), parsed.data.pin);
    if (!valid) {
      res.status(401).json({ error: 'Invalid email or PIN. Please try again.' });
      return;
    }
    const role = mapStaffRoleString(String(matchedStaff.role || 'RECEPTIONIST'));
    const session: SignedSessionPayload = {
      uid: String(matchedStaff.id || `staff-${Date.now()}`),
      name: String(matchedStaff.name || 'Hospital Staff'),
      email: emailLower,
      role,
      baseRole: role,
      tenantId,
      doctorId: role === 'DOCTOR' ? String(matchedStaff.id || 'doc-rajesh') : undefined,
      doctorName: role === 'DOCTOR' ? String(matchedStaff.name || 'Doctor') : undefined,
      exp: Date.now() + 12 * 60 * 60 * 1000,
    };
    const token = signSessionToken(session);
    res.json({
      token,
      user: {
        uid: session.uid,
        name: session.name,
        email: session.email,
        role: session.role.toLowerCase(),
        baseRole: session.baseRole.toLowerCase(),
        tenantId: session.tenantId,
        canSwitchRoles: session.baseRole === 'SAAS_SUPER_ADMIN',
      },
    });
    return;
  }

  // 2. Check built-in workspace role accounts
  const builtin = BUILTIN_ACCOUNTS.find((a) => a.email.toLowerCase() === emailLower);
  if (!builtin || !builtin.pinHash) {
    res.status(401).json({ error: 'Account not found. Check your email or ask Hospital Admin to add you.' });
    return;
  }

  const validPin = await verifyWithPepper(builtin.pinHash, parsed.data.pin);
  if (!validPin) {
    res.status(401).json({ error: 'Invalid email or PIN. Please try again.' });
    return;
  }

  const session: SignedSessionPayload = {
    uid: builtin.uid,
    name: builtin.name,
    email: builtin.email,
    role: builtin.role,
    baseRole: builtin.role,
    tenantId: builtin.tenantId,
    doctorId: builtin.doctorId,
    doctorName: builtin.doctorName,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  const token = signSessionToken(session);

  res.json({
    token,
    user: {
      uid: session.uid,
      name: session.name,
      email: session.email,
      role: session.role.toLowerCase(),
      baseRole: session.baseRole.toLowerCase(),
      tenantId: session.tenantId,
      canSwitchRoles: session.baseRole === 'SAAS_SUPER_ADMIN',
    },
  });
});

/**
 * POST /api/v1/auth/patient-login
 * Allows a registered patient to sign into their Patient Portal using their registered Mobile or UHID.
 */
authRouter.post('/patient-login', async (req, res) => {
  const parsed = patientQuickLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter mobile number or UHID' });
    return;
  }

  const q = parsed.data.phoneOrUhid;
  const blindIdx = createBlindIndex(q);
  const allPatients = await db.listCollection<Record<string, unknown>>('global_patients');
  const found = allPatients.find(
    (p) =>
      p.phoneBlindIndex === blindIdx ||
      String(p.uhid || '').toLowerCase() === q.toLowerCase()
  );

  const session: SignedSessionPayload = {
    uid: found ? String(found.uhid) : 'usr-patient',
    name: found ? 'Patient Family Member' : 'Patient Portal User',
    email: found ? `${String(found.uhid).toLowerCase()}@patient.medos.in` : 'patient@hospital.medos.in',
    role: 'PATIENT',
    baseRole: 'PATIENT',
    tenantId: DEFAULT_TENANT_ID,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  const token = signSessionToken(session);

  res.json({
    token,
    user: {
      uid: session.uid,
      name: session.name,
      email: session.email,
      role: 'patient',
      baseRole: 'patient',
      tenantId: session.tenantId,
      canSwitchRoles: false,
    },
  });
});

/**
 * GET /api/v1/auth/me
 * Validates the current Bearer session token and returns the authenticated user profile.
 */
authRouter.get('/me', (req, res) => {
  const authHeader = req.header('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }

  res.json({
    user: {
      uid: session.uid,
      name: session.name,
      email: session.email,
      role: session.role.toLowerCase(),
      baseRole: session.baseRole.toLowerCase(),
      tenantId: session.tenantId,
      canSwitchRoles: session.baseRole === 'SAAS_SUPER_ADMIN',
    },
  });
});
