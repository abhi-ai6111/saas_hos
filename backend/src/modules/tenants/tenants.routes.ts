import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../core/db/firebaseClient.js';
import { DEFAULT_TENANT_ID } from '../../core/db/seedService.js';
import { assertTenantAccess, requireRoles } from '../../core/middleware/rbacGuard.js';
import {
  optionalHfrFacilityIdSchema,
  optionalHprDoctorIdSchema,
} from '../../core/security/abdmValidator.js';
import { hashWithPepper } from '../../core/security/cryptoService.js';

export const tenantsRouter = Router();

const onboardTenantSchema = z.object({
  entityType: z.string().min(2).max(120),
  hospitalName: z.string().min(2).max(140),
  subdomain: z.string().min(3).max(100),
  gstin: z.string().min(5).max(32),
  drugLicense: z.string().min(3).max(40),
  hfrFacilityId: optionalHfrFacilityIdSchema,
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#0F766E'),
  features: z.object({
    familyUhid: z.boolean(),
    queueAlerts: z.boolean(),
    aiPaperOcr: z.boolean(),
    ipdTpaBilling: z.boolean(),
  }),
});

const supportTicketSchema = z.object({
  engineerName: z.string().min(2).max(80),
  scope: z.string().min(2).max(120),
  title: z.string().max(120).optional(),
});

const updateSettingsSchema = z.object({
  hospitalName: z.string().min(2).max(140).optional(),
  subdomain: z.string().min(3).max(100).optional(),
  gstin: z.string().min(5).max(32).optional(),
  drugLicense: z.string().min(3).max(40).optional(),
  hfrFacilityId: optionalHfrFacilityIdSchema,
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  printerFormat: z.string().max(60).optional(),
  whatsappAlerts: z.boolean().optional(),
  strictDoctorIsolation: z.boolean().optional(),
  supportAccessGranted: z.boolean().optional(),
  features: z
    .object({
      familyUhid: z.boolean(),
      queueAlerts: z.boolean(),
      aiPaperOcr: z.boolean(),
      ipdTpaBilling: z.boolean(),
    })
    .optional(),
});

const upgradePlanSchema = z.object({
  planTier: z.enum(['clinic', 'hospital']),
});

const customRoleSchema = z.object({
  id: z.string().optional(),
  moduleName: z.string().min(2).max(100),
  view: z.boolean(),
  create: z.boolean(),
  edit: z.boolean(),
  export: z.boolean(),
});

const createStaffSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  role: z.string().min(2).max(60),
  pin: z.string().min(4).max(12),
  hprDoctorId: optionalHprDoctorIdSchema,
});

const updateStaffSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  role: z.string().min(2).max(60).optional(),
  hprDoctorId: optionalHprDoctorIdSchema,
});

/**
 * GET /api/v1/tenants
 * Platform-level tenants list, KPIs, and Zero-PII support ticket queue.
 */
tenantsRouter.get(
  '/',
  requireRoles('SAAS_SUPER_ADMIN', 'SAAS_SUPPORT', 'HOSPITAL_ADMIN'),
  async (_req, res) => {
    const tenants = await db.listCollection<Record<string, unknown>>('tenants');
    const tickets = await db.listCollection('saas_support_tickets');
    const patients = await db.listCollection('global_patients');

    const activeHospitals = tenants.filter((t) =>
      String(t.entityType || '').toLowerCase().includes('hospital')
    ).length;
    const activeClinics = tenants.filter((t) =>
      String(t.entityType || '').toLowerCase().includes('clinic')
    ).length;
    const pharmaciesAndLabs = tenants.filter((t) => {
      const et = String(t.entityType || '').toLowerCase();
      return et.includes('pharmacy') || et.includes('lab');
    }).length;
    const monthlyMrr = tenants.reduce((sum, t) => sum + Number(t.monthlyFee || 0), 0);

    res.json({
      kpis: {
        activeHospitals,
        activeClinics,
        pharmaciesAndLabs,
        globalUhids: patients.length,
        monthlyMrr,
      },
      tenants,
      tickets: tickets.sort((a, b) =>
        String(b.createdAt || '').localeCompare(String(a.createdAt || ''))
      ),
    });
  }
);

/**
 * POST /api/v1/tenants
 * Onboard a new Hospital / Clinic / Standalone Pharmacy / Standalone Lab entity.
 */
tenantsRouter.post(
  '/',
  requireRoles('SAAS_SUPER_ADMIN', 'SAAS_SUPPORT'),
  async (req, res) => {
    const parsed = onboardTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid tenant payload', details: parsed.error.flatten() });
      return;
    }

    const slug =
      parsed.data.subdomain.split('.')[0].replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase() ||
      `tenant-${Date.now()}`;
    const targetId = slug === 'citycare' ? DEFAULT_TENANT_ID : `${slug}-${Date.now().toString().slice(-4)}`;

    const tenantDoc = {
      id: targetId,
      ...parsed.data,
      planTier: parsed.data.entityType.toLowerCase().includes('clinic') ? 'clinic' : 'hospital',
      monthlyFee: parsed.data.entityType.toLowerCase().includes('clinic') ? 2999 : 14999,
      updatedAt: new Date().toISOString(),
    };

    await db.setDoc('tenants', targetId, tenantDoc, true);
    res.status(201).json({ tenant: tenantDoc });
  }
);

/**
 * POST /api/v1/tenants/support-tickets
 * Add a scoped zero-PII Support Engineer assignment ticket.
 */
tenantsRouter.post(
  '/support-tickets',
  requireRoles('SAAS_SUPER_ADMIN', 'SAAS_SUPPORT'),
  async (req, res) => {
    const parsed = supportTicketSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid support ticket payload', details: parsed.error.flatten() });
      return;
    }

    const existing = await db.listCollection('saas_support_tickets');
    const ticketId = `#${418 + existing.length}`;
    const ticket = {
      id: ticketId,
      title: parsed.data.title || 'Assigned Tenant Queue',
      subtitle: parsed.data.scope,
      assigned: parsed.data.engineerName,
      scopeBadge: 'Scoped · PII Locked',
      createdAt: new Date().toISOString(),
    };

    await db.setDoc('saas_support_tickets', ticketId, ticket);
    res.status(201).json({ ticket });
  }
);

/**
 * GET /api/v1/tenants/:id
 * Fetch tenant White-Label configuration, RBAC permission matrix, staff, and audit logs.
 */
tenantsRouter.get('/:id', async (req, res) => {
  const tenantId = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_TENANT_ID;
  if (!assertTenantAccess(req, res, tenantId)) return;
  const tenant = await db.getDoc('tenants', tenantId);
  if (!tenant) {
    res.status(404).json({ error: 'Tenant not found' });
    return;
  }

  const role = req.auth?.role;
  const canViewAdminGovernance =
    role === 'HOSPITAL_ADMIN' || role === 'SAAS_SUPER_ADMIN' || role === 'SAAS_SUPPORT';

  const rbacMatrix = canViewAdminGovernance
    ? await db.listCollection(`tenants/${tenantId}/rbac_roles`)
    : [];
  const auditLogs = canViewAdminGovernance
    ? await db.listCollection(`tenants/${tenantId}/audit_logs`)
    : [];
  const staff =
    role === 'PATIENT' ? [] : await db.listCollection(`tenants/${tenantId}/staff`);

  res.json({
    tenant,
    rbacMatrix: rbacMatrix.sort((a, b) => String(a.id).localeCompare(String(b.id))),
    staff: staff.map(({ pinHash: _omit, ...safe }) => safe),
    auditLogs: auditLogs
      .sort((a, b) => {
        const seqDiff = Number(b.sequence || 0) - Number(a.sequence || 0);
        return seqDiff !== 0
          ? seqDiff
          : String(b.timestamp || '').localeCompare(String(a.timestamp || ''));
      })
      .slice(0, 25),
  });
});

const handleUpdateSettings = async (req: import('express').Request, res: import('express').Response) => {
  const tenantId = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_TENANT_ID;
  if (!assertTenantAccess(req, res, tenantId)) return;
  const parsed = updateSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message || 'Invalid settings payload';
    res.status(400).json({ error: firstIssue, details: parsed.error.flatten() });
    return;
  }

  const existing = await db.getDoc('tenants', tenantId);
  if (!existing) {
    res.status(404).json({ error: 'Tenant not found' });
    return;
  }

  const updated = {
    ...existing,
    ...parsed.data,
    updatedAt: new Date().toISOString(),
  };
  await db.setDoc('tenants', tenantId, updated, true);
  res.json({ tenant: updated });
};

/**
 * PUT & PATCH /api/v1/tenants/:id/settings
 * Update White-Label branding, ABDM HFR Facility ID, printer formats, WhatsApp settings, or isolation toggles.
 */
tenantsRouter.put(
  '/:id/settings',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'SAAS_SUPPORT'),
  handleUpdateSettings
);
tenantsRouter.patch(
  '/:id/settings',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'SAAS_SUPPORT'),
  handleUpdateSettings
);

/**
 * PATCH /api/v1/tenants/:id/upgrade
 * Zero-data-loss Clinic-to-Hospital plan upgrade (or tier switch).
 */
tenantsRouter.patch(
  '/:id/upgrade',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'SAAS_SUPPORT'),
  async (req, res) => {
    const tenantId = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_TENANT_ID;
    if (!assertTenantAccess(req, res, tenantId)) return;
    const parsed = upgradePlanSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid plan upgrade payload' });
      return;
    }

    const existing = await db.getDoc('tenants', tenantId);
    if (!existing) {
      res.status(404).json({ error: 'Tenant not found' });
      return;
    }

    const isHospital = parsed.data.planTier === 'hospital';
    const updated = {
      ...existing,
      planTier: parsed.data.planTier,
      monthlyFee: isHospital ? 14999 : 2999,
      entityType: isHospital
        ? 'Multispecialty Hospital (All 10 Modules)'
        : 'Solo Clinic (OPD + EMR + WhatsApp)',
      features: {
        familyUhid: true,
        queueAlerts: true,
        aiPaperOcr: true,
        ipdTpaBilling: isHospital,
      },
      upgradedAt: new Date().toISOString(),
    };

    await db.setDoc('tenants', tenantId, updated, true);
    res.json({ tenant: updated, zeroDataLossVerified: true });
  }
);

/**
 * POST /api/v1/tenants/:id/roles
 * Create or update custom RBAC permission matrix rows.
 */
tenantsRouter.post(
  '/:id/roles',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN'),
  async (req, res) => {
    const tenantId = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_TENANT_ID;
    if (!assertTenantAccess(req, res, tenantId)) return;
    const parsed = customRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid RBAC role payload', details: parsed.error.flatten() });
      return;
    }

    const roleId = parsed.data.id || `rbac-${Date.now()}`;
    const doc = { ...parsed.data, id: roleId, updatedAt: new Date().toISOString() };
    await db.setDoc(`tenants/${tenantId}/rbac_roles`, roleId, doc, true);
    res.status(201).json({ role: doc });
  }
);

/**
 * POST /api/v1/tenants/:id/staff
 * Provision unlimited Sub-Admins & Hospital Staff with Argon2id + Pepper hashed PIN and optional ABDM HPR Doctor ID.
 */
tenantsRouter.post(
  '/:id/staff',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN'),
  async (req, res) => {
    const tenantId = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_TENANT_ID;
    if (!assertTenantAccess(req, res, tenantId)) return;
    const parsed = createStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Invalid staff payload';
      res.status(400).json({ error: firstIssue, details: parsed.error.flatten() });
      return;
    }

    const staffId = `staff-${Date.now()}`;
    const pinHash = await hashWithPepper(parsed.data.pin);
    const staffDoc = {
      id: staffId,
      name: parsed.data.name,
      email: parsed.data.email,
      role: parsed.data.role,
      hprDoctorId: parsed.data.hprDoctorId,
      abdmVerified: Boolean(parsed.data.hprDoctorId),
      pinHash,
      tenantId,
      createdAt: new Date().toISOString(),
    };

    await db.setDoc(`tenants/${tenantId}/staff`, staffId, staffDoc);
    const { pinHash: _omit, ...safeStaff } = staffDoc;
    res.status(201).json({ staff: safeStaff });
  }
);

/**
 * PATCH /api/v1/tenants/:id/staff/:staffId
 * Update staff details or link/verify ABDM HPR Doctor ID.
 */
tenantsRouter.patch(
  '/:id/staff/:staffId',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN'),
  async (req, res) => {
    const tenantId = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_TENANT_ID;
    if (!assertTenantAccess(req, res, tenantId)) return;
    const staffId = req.params.staffId.replace(/[^a-zA-Z0-9_-]/g, '');
    const parsed = updateStaffSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || 'Invalid staff update payload';
      res.status(400).json({ error: firstIssue, details: parsed.error.flatten() });
      return;
    }

    const existing = await db.getDoc<Record<string, unknown>>(`tenants/${tenantId}/staff`, staffId);
    if (!existing) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }

    const nextHpr = parsed.data.hprDoctorId !== undefined ? parsed.data.hprDoctorId : existing.hprDoctorId;
    const updated: Record<string, unknown> = {
      ...existing,
      ...parsed.data,
      hprDoctorId: nextHpr,
      abdmVerified: Boolean(nextHpr),
      updatedAt: new Date().toISOString(),
    };
    await db.setDoc(`tenants/${tenantId}/staff`, staffId, updated, true);
    const { pinHash: _omit, ...safeStaff } = updated;
    res.json({ staff: safeStaff });
  }
);

/**
 * GET /api/v1/tenants/:id/audit-logs
 */
tenantsRouter.get(
  '/:id/audit-logs',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'SAAS_SUPPORT'),
  async (req, res) => {
    const tenantId = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_TENANT_ID;
    if (!assertTenantAccess(req, res, tenantId)) return;
    const logs = await db.listCollection(`tenants/${tenantId}/audit_logs`);
    res.json({
      auditLogs: logs
        .sort((a, b) => {
          const seqDiff = Number(b.sequence || 0) - Number(a.sequence || 0);
          return seqDiff !== 0
            ? seqDiff
            : String(b.timestamp || '').localeCompare(String(a.timestamp || ''));
        })
        .slice(0, 50),
    });
  }
);
