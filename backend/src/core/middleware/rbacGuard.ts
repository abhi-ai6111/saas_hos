import type { NextFunction, Request, Response } from 'express';
import { getFirebaseAuth } from '../db/firebaseClient.js';
import { verifySessionToken } from '../../modules/auth/auth.routes.js';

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
  baseRole: BackendRole;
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
 * Verifies Signed MedOS Session Tokens and Firebase ID Tokens.
 * CRITICAL RBAC RULE: Only SAAS_SUPER_ADMIN sessions are permitted to use `x-medos-role`
 * to preview/impersonate other roles. All other authenticated roles are strictly locked
 * to their own signed token role and tenantId.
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

    // 1. Signed MedOS Role Session Token (HMAC-SHA256 verified)
    if (token.startsWith('medos.')) {
      const session = verifySessionToken(token);
      if (!session) {
        res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
        return;
      }

      // ONLY SaaS Super Admin may preview/switch roles via x-medos-role
      let effectiveRole: BackendRole = session.role;
      let effectiveTenant = session.tenantId;
      let effectiveDoctorId = session.doctorId;
      let effectiveDoctorName = session.doctorName;

      if (session.baseRole === 'SAAS_SUPER_ADMIN') {
        const previewRoleRaw = req.header('x-medos-role');
        if (previewRoleRaw && ROLE_HEADER_MAP[previewRoleRaw]) {
          effectiveRole = ROLE_HEADER_MAP[previewRoleRaw];
        }
        if (requestedTenant) {
          effectiveTenant = requestedTenant;
        }
        if (effectiveRole === 'DOCTOR') {
          effectiveDoctorId = req.header('x-medos-doctor-id') || 'doc-rajesh';
          effectiveDoctorName = 'Dr. Rajesh Sharma';
        }
      }

      req.auth = {
        uid: session.uid,
        email: session.email,
        role: effectiveRole,
        baseRole: session.baseRole,
        tenantId: effectiveTenant,
        doctorId: effectiveDoctorId,
        doctorName: effectiveDoctorName,
        isDevSimulator: false,
      };
      next();
      return;
    }

    // 2. Firebase Admin ID Token verification
    const firebaseAuth = getFirebaseAuth();
    if (firebaseAuth && token) {
      try {
        const decoded = await firebaseAuth.verifyIdToken(token);
        const claimRole = ROLE_HEADER_MAP[String(decoded.role || 'HOSPITAL_ADMIN')] || 'HOSPITAL_ADMIN';
        let effectiveRole: BackendRole = claimRole;
        if (claimRole === 'SAAS_SUPER_ADMIN') {
          const previewRoleRaw = req.header('x-medos-role');
          if (previewRoleRaw && ROLE_HEADER_MAP[previewRoleRaw]) {
            effectiveRole = ROLE_HEADER_MAP[previewRoleRaw];
          }
        }
        req.auth = {
          uid: decoded.uid,
          email: decoded.email || 'user@citycare.medos.in',
          role: effectiveRole,
          baseRole: claimRole,
          tenantId: claimRole === 'SAAS_SUPER_ADMIN' ? requestedTenant : String(decoded.tenantId || requestedTenant),
          doctorId: decoded.doctorId ? String(decoded.doctorId) : effectiveRole === 'DOCTOR' ? 'doc-rajesh' : undefined,
          doctorName: effectiveRole === 'DOCTOR' ? 'Dr. Rajesh Sharma' : undefined,
          isDevSimulator: false,
        };
        next();
        return;
      } catch {
        if (process.env.NODE_ENV === 'production') {
          res.status(401).json({ error: 'Invalid or expired Firebase ID token' });
          return;
        }
      }
    }
  }

  // Zero-Config Local CLI / Automated Testing Mode (when no Bearer session token is sent)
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
      baseRole: role,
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
        error: 'You do not have permission to perform this action with your current role.',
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
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  if (req.auth.role !== 'HOSPITAL_ADMIN') {
    res.status(403).json({
      error: 'Expenses & Financial Reports are restricted to Hospital Administrators only.',
      code: 'EXPENSES_ADMIN_ONLY',
    });
    return;
  }
  next();
}

/**
 * Blocks Support Agents from reading/mutating patient clinical notes or EMR data.
 */
export function blockSaasSupportClinicalAccess(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (req.auth?.role === 'SAAS_SUPPORT') {
    res.status(403).json({
      error: 'Support accounts have setup-only access. Patient medical records remain private.',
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

/**
 * Enforces cross-tenant isolation on routes taking a `:id` or `:tenantId` URL parameter.
 * Only platform roles (SAAS_SUPER_ADMIN, SAAS_SUPPORT) may access other tenants.
 */
export function assertTenantAccess(req: Request, res: Response, targetTenantId: string): boolean {
  if (!req.auth) {
    res.status(401).json({ error: 'Authentication required' });
    return false;
  }
  if (req.auth.role === 'SAAS_SUPER_ADMIN' || req.auth.role === 'SAAS_SUPPORT') {
    return true;
  }
  if (req.auth.tenantId !== targetTenantId) {
    res.status(403).json({
      error: 'Cross-tenant access denied. You can only access data within your own hospital.',
      code: 'TENANT_ISOLATION_VIOLATION',
    });
    return false;
  }
  return true;
}

/**
 * Enforces Strict Doctor Isolation on clinical write endpoints:
 * rejects mutations if a DOCTOR attempts to modify a patient/bed assigned to another doctor.
 */
export function assertDoctorOwnership(
  req: Request,
  res: Response,
  assignedDoctorId?: string | null
): boolean {
  if (req.auth?.role !== 'DOCTOR') return true;
  const callerDoctorId = req.auth.doctorId || 'doc-rajesh';
  if (assignedDoctorId && assignedDoctorId !== callerDoctorId) {
    res.status(403).json({
      error: 'Strict Doctor Isolation: you may only modify records for patients assigned to you.',
      code: 'DOCTOR_ISOLATION_VIOLATION',
    });
    return false;
  }
  return true;
}

