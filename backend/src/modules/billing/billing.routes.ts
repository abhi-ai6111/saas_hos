import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../core/db/firebaseClient.js';
import { DEFAULT_TENANT_ID } from '../../core/db/seedService.js';
import { requireRoles } from '../../core/middleware/rbacGuard.js';

export const billingRouter = Router();

const settleSchema = z.object({
  uhid: z.string().min(3),
  upi: z.number().nonnegative(),
  cash: z.number().nonnegative(),
  card: z.number().nonnegative(),
});

const createTpaClaimSchema = z.object({
  patientName: z.string().min(2).max(100),
  uhid: z.string().min(3).max(40).optional(),
  bed: z.string().min(2).max(30),
  provider: z.string().min(2).max(100),
  approvedAmount: z.coerce.number().positive(),
});

const addIpdChargeSchema = z.object({
  uhid: z.string().min(3),
  particulars: z.string().min(2).max(120),
  details: z.string().max(180).default(''),
  qtyLabel: z.string().default('1 Unit'),
  rate: z.coerce.number().nonnegative().nullable().default(null),
  total: z.coerce.number().positive(),
});

/**
 * GET /api/v1/billing/summary
 * Computes live OPD receipts, consolidated IPD final GST bill, TPA claims, and KPIs strictly from persisted records.
 */
billingRouter.get(
  '/summary',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'RECEPTIONIST'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;

    const [opdReceipts, allIpdItems, tpaClaims, beds, staff, pharmacyInvoices, settlements] =
      await Promise.all([
        db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/opd_receipts`),
        db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_bill_items`),
        db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/tpa_claims`),
        db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_beds`),
        db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/staff`),
        db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/pharmacy_invoices`),
        db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_settlements`),
      ]);

    const occupiedBedsList = beds.filter((b) => b.status === 'Occupied');
    const requestedUhid = String(req.query.uhid || '').trim();
    const activeBed =
      (requestedUhid && occupiedBedsList.find((b) => String(b.uhid) === requestedUhid)) ||
      occupiedBedsList[0] ||
      null;

    const activeUhid = activeBed ? String(activeBed.uhid || '') : '';
    const ipdItems = activeUhid
      ? allIpdItems.filter((item) => !item.uhid || String(item.uhid) === activeUhid)
      : [];

    const settlement = activeUhid
      ? await db.getDoc<Record<string, unknown>>(`tenants/${tenantId}/ipd_settlements`, activeUhid)
      : null;

    const grossTotal = ipdItems.reduce((sum, i) => sum + Number(i.total || 0), 0);
    const cgst = Math.round(grossTotal * 0.025);
    const sgst = Math.round(grossTotal * 0.025);
    const tpaApproved = tpaClaims
      .filter(
        (c) =>
          c.status === 'Approved' &&
          activeUhid &&
          (String(c.uhid || '') === activeUhid ||
            String(c.patientName || '') === String(activeBed?.patientName || ''))
      )
      .reduce((sum, c) => sum + Number(c.approvedAmount || 0), 0);
    const advancePaid = 0;
    const netPayable = Math.max(0, grossTotal + cgst + sgst - tpaApproved - advancePaid);

    const opdRevenue = opdReceipts.reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const pharmRevenue = pharmacyInvoices.reduce((sum, p) => sum + Number(p.grandTotal || 0), 0);
    const ipdSettledRevenue = settlements.reduce((sum, s) => sum + Number(s.paidSum || 0), 0);
    const todayRevenue = Math.round(opdRevenue + pharmRevenue + ipdSettledRevenue);

    const pendingClaims = tpaClaims.filter((c) => c.status !== 'Approved');
    const pendingTpaAmount = pendingClaims.reduce((s, c) => s + Number(c.approvedAmount || 0), 0);

    const activeIpdPatient = activeBed
      ? {
          uhid: activeUhid,
          patientName: String(activeBed.patientName || ''),
          bedId: String(activeBed.bedId || ''),
          doctor: String(activeBed.doctor || ''),
          dayCount: Number(activeBed.dayCount || 1),
        }
      : null;

    res.json({
      kpis: {
        todayRevenue,
        opdRevenue: Math.round(opdRevenue),
        ipdRevenue: Math.round(ipdSettledRevenue),
        pharmacyRevenue: Math.round(pharmRevenue),
        occupiedBeds: occupiedBedsList.length,
        totalBeds: beds.length,
        activeStaff: staff.length,
        pendingTpaAmount,
        pendingTpaCount: pendingClaims.length,
      },
      activeIpdPatient,
      opdReceipts: opdReceipts.sort((a, b) => String(b.id).localeCompare(String(a.id))),
      ipdItems: ipdItems.sort((a, b) => String(a.id).localeCompare(String(b.id))),
      ipdTotals: {
        grossTotal,
        cgst,
        sgst,
        tpaApproved,
        advancePaid,
        netPayable,
        settled: Boolean(settlement),
        settlement,
      },
      tpaClaims,
    });
  }
);

/**
 * POST /api/v1/billing/ipd/charges
 * Adds an IPD charge line item (e.g. room rent, procedure, doctor rounds) for an admitted patient.
 */
billingRouter.post(
  '/ipd/charges',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'RECEPTIONIST', 'NURSE', 'DOCTOR'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const parsed = addIpdChargeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid IPD charge details' });
      return;
    }

    const id = `ipd-${Date.now()}`;
    const item = {
      id,
      ...parsed.data,
      createdAt: new Date().toISOString(),
    };
    await db.setDoc(`tenants/${tenantId}/ipd_bill_items`, id, item);

    // Sync running bill on the patient's occupied bed
    const beds = await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_beds`);
    const bed = beds.find((b) => b.status === 'Occupied' && String(b.uhid) === parsed.data.uhid);
    if (bed) {
      await db.updateDoc(`tenants/${tenantId}/ipd_beds`, String(bed.bedId), {
        runningBill: Number(bed.runningBill || 0) + Math.round(parsed.data.total),
      });
    }

    res.status(201).json({ item });
  }
);

/**
 * POST /api/v1/billing/ipd/settle
 * Settles Consolidated IPD Final GST Discharge Bill with split UPI / Cash / Card payment.
 */
billingRouter.post(
  '/ipd/settle',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'RECEPTIONIST'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const parsed = settleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid split payment details' });
      return;
    }

    const [allIpdItems, tpaClaims] = await Promise.all([
      db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_bill_items`),
      db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/tpa_claims`),
    ]);
    const ipdItems = allIpdItems.filter((i) => !i.uhid || String(i.uhid) === parsed.data.uhid);
    const grossTotal = ipdItems.reduce((sum, i) => sum + Number(i.total || 0), 0);
    const cgst = Math.round(grossTotal * 0.025);
    const sgst = Math.round(grossTotal * 0.025);
    const tpaApproved = tpaClaims
      .filter((c) => c.status === 'Approved' && String(c.uhid || '') === parsed.data.uhid)
      .reduce((sum, c) => sum + Number(c.approvedAmount || 0), 0);
    const netPayable = Math.max(0, grossTotal + cgst + sgst - tpaApproved);
    const paidSum = parsed.data.upi + parsed.data.cash + parsed.data.card;

    const receiptNumber = `GST-IPD-${Date.now().toString().slice(-6)}`;
    const record = {
      receiptNumber,
      uhid: parsed.data.uhid,
      netPayable,
      paidSum,
      split: {
        upi: parsed.data.upi,
        cash: parsed.data.cash,
        card: parsed.data.card,
      },
      settledBy: req.auth?.email,
      settledAt: new Date().toISOString(),
    };

    await db.setDoc(`tenants/${tenantId}/ipd_settlements`, parsed.data.uhid, record);
    res.status(201).json({ settlement: record });
  }
);

/**
 * POST /api/v1/billing/tpa
 * Submit a new Insurance / TPA Pre-Auth Claim for an admitted patient.
 */
billingRouter.post(
  '/tpa',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'RECEPTIONIST'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const parsed = createTpaClaimSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter valid patient, bed, insurer, and amount.' });
      return;
    }

    const claimId = `TPA-${Date.now().toString().slice(-5)}`;
    const claim = {
      id: claimId,
      claimId,
      uhid: parsed.data.uhid || '',
      patientName: parsed.data.patientName,
      bed: parsed.data.bed,
      provider: parsed.data.provider,
      status: 'Pre-Auth Review',
      approvedAmount: parsed.data.approvedAmount,
      createdAt: new Date().toISOString(),
    };
    await db.setDoc(`tenants/${tenantId}/tpa_claims`, claimId, claim);
    res.status(201).json({ claim });
  }
);

/**
 * PATCH /api/v1/billing/tpa/:claimId/approve
 */
billingRouter.patch(
  '/tpa/:claimId/approve',
  requireRoles('HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const claimId = req.params.claimId;
    const ok = await db.updateDoc(`tenants/${tenantId}/tpa_claims`, claimId, {
      status: 'Approved',
      approvedAt: new Date().toISOString(),
    });
    if (!ok) {
      res.status(404).json({ error: 'TPA claim not found' });
      return;
    }
    const claim = await db.getDoc(`tenants/${tenantId}/tpa_claims`, claimId);
    res.json({ claim });
  }
);
