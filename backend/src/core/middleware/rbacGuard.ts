import type { NextFunction, Request, Response } from 'express';
import { getFirebaseAuth } from '../db/firebaseClient.js';

export type BackendRole =
  | 'SAAS_SUPER_ADMIN'
  | 'SAAS_SUPPORT'
  | 'HOSPITAL_ADMIN'
  | 'DOCTOR'
  | 'RECEPTIONIST'
  | 'NURSE'
  | 'PHARMACIST'
  | 'LAB_TECH'
  | 'PATIENT';

export interface AuthContext {
  uid: string;
  email: string;
  role: BackendRole;
  tenantId: string;
  doctorId?: string;
  doctorName?: string;
  isDevSimulator: boolean;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

const ROLE_HEADER_MAP: Record<string, BackendRole> = {
  hospital_admin: 'HOSPITAL_ADMIN',
  HOSPITAL_ADMIN: 'HOSPITAL_ADMIN',
  saas_super_admin: 'SAAS_SUPER_ADMIN',
  SAAS_SUPER_ADMIN: 'SAAS_SUPER_ADMIN',
  saas_support: 'SAAS_SUPPORT',
  SAAS_SUPPORT: 'SAAS_SUPPORT',
  doctor: 'DOCTOR',
  DOCTOR: 'DOCTOR',
  receptionist: 'RECEPTIONIST',
  RECEPTIONIST: 'RECEPTIONIST',
  nurse: 'NURSE',
  NURSE: 'NURSE',
  pharmacist: 'PHARMACIST',
  PHARMACIST: 'PHARMACIST',
  lab_tech: 'LAB_TECH',
  LAB_TECH: 'LAB_TECH',
  patient: 'PATIENT',
  PATIENT: 'PATIENT',
};

/**
 * Verifies Firebase ID Token via Firebase Admin Auth.
 * In local development (NODE_ENV !== 'production'), also supports the UI Role Simulator
 * header (`x-medos-role`) so the sidebar Role Switcher tests real server-side RBAC enforcement.
 */
export async function authenticateRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.header('authorization');
  const requestedTenant = (req.header('x-medos-tenant') || 'citycare').replace(/[^a-zA-Z0-9_-]/g, '');

  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    const firebaseAuth = getFirebaseAuth();
    if (firebaseAuth && token) {
      try {
        const decoded = await firebaseAuth.verifyIdToken(token);
        const claimRole = ROLE_HEADER_MAP[String(decoded.role || 'HOSPITAL_ADMIN')] || 'HOSPITAL_ADMIN';
        req.auth = {
          uid: decoded.uid,
          email: decoded.email || 'user@citycare.medos.in',
          role: claimRole,
          tenantId: String(decoded.tenantId || requestedTenant),
          doctorId: decoded.doctorId ? String(decoded.doctorId) : claimRole === 'DOCTOR' ? 'doc-rajesh' : undefined,
          doctorName: claimRole === 'DOCTOR' ? 'Dr. Rajesh Sharma' : undefined,
          isDevSimulator: false,
        };
        next();
        return;
      } catch {
        // Fall through to dev simulator check only in non-production
        if (process.env.NODE_ENV === 'production') {
          res.status(401).json({ error: 'Invalid or expired Firebase ID token' });
          return;
        }
      }
    }
  }

  // Zero-Config Local Development Mode: Dev Role-Simulator Header
  if (process.env.NODE_ENV !== 'production') {
    const simulatedRoleRaw = req.header('x-medos-role') || 'hospital_admin';
    const role = ROLE_HEADER_MAP[simulatedRoleRaw];
    if (!role) {
      res.status(400).json({ error: `Unknown simulated role: ${simulatedRoleRaw}` });
      return;
    }
    const doctorId =
      req.header('x-medos-doctor-id') || (role === 'DOCTOR' ? 'doc-rajesh' : undefined);
    req.auth = {
      uid: `dev-${role.toLowerCase()}`,
      email: `${role.toLowerCase()}@${requestedTenant}.medos.in`,
      role,
      tenantId: requestedTenant || 'citycare',
      doctorId,
      doctorName: role === 'DOCTOR' ? 'Dr. Rajesh Sharma' : undefined,
      isDevSimulator: true,
    };
    next();
    return;
  }

  res.status(401).json({ error: 'Authentication required' });
}

/**
 * Role guard enforcing explicit allowlists per endpoint.
 */
export function requireRoles(...allowedRoles: BackendRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Unauthenticated request' });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({
        error: `Access denied for role ${req.auth.role}. Required: ${allowedRoles.join(', ')}`,
        code: 'RBAC_FORBIDDEN',
      });
      return;
    }
    next();
  };
}

/**
 * Expenses Module Exclusive Guard: Strictly locked to HOSPITAL_ADMIN (returns 403 for all other roles).
 */
export function requireHospitalAdminOnly(req: Request, res: Response, next: NextFunction): void {
  if (!req.auth) {
    res.status(401).json({ error: 'Unauthenticated request' });
    return;
  }
  if (req.auth.role !== 'HOSPITAL_ADMIN') {
    res.status(403).json({
      error: 'Hospital Expenses & P&L is strictly restricted to HOSPITAL_ADMIN.',
      code: 'EXPENSES_ADMIN_ONLY',
    });
    return;
  }
  next();
}

/**
 * Blocks SaaS Support Agents from reading/mutating patient clinical notes or EMR data.
 */
export function blockSaasSupportClinicalAccess(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (req.auth?.role === 'SAAS_SUPPORT') {
    res.status(403).json({
      error: 'SaaS Support Agents have zero-PII config-only access. Clinical records are strictly masked.',
      code: 'SUPPORT_PII_MASKED',
    });
    return;
  }
  next();
}

/**
 * Helper to enforce Strict Doctor Isolation: returns the doctorId filter when caller is DOCTOR.
 */
export function getDoctorIsolationFilter(req: Request): { doctorId?: string; doctorName?: string } {
  if (req.auth?.role === 'DOCTOR') {
    return {
      doctorId: req.auth.doctorId || 'doc-rajesh',
      doctorName: req.auth.doctorName || 'Dr. Rajesh Sharma',
    };
  }
  return {};
}
