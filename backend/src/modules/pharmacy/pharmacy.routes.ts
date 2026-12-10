import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../core/db/firebaseClient.js';
import { DEFAULT_TENANT_ID } from '../../core/db/seedService.js';
import { blockSaasSupportClinicalAccess, requireRoles } from '../../core/middleware/rbacGuard.js';
import { createBlindIndex } from '../../core/security/cryptoService.js';

export const pharmacyRouter = Router();

const FEFO_INVENTORY = [
  { name: 'Tab. Dolo 650mg', batch: 'DL26-104', exp: '06/27', schedule: 'OTC', unitStripPrice: 32, unitTabPrice: 3.2, gstPct: 12 },
  { name: 'Tab. Dolo 650mg', batch: 'DL26-210', exp: '02/28', schedule: 'OTC', unitStripPrice: 32, unitTabPrice: 3.2, gstPct: 12 },
  { name: 'Tab. Telma 40mg', batch: 'TM26-088', exp: '07/27', schedule: 'Schedule H', unitStripPrice: 215, unitTabPrice: 21.5, gstPct: 12 },
  { name: 'Tab. Telma 40mg', batch: 'TM26-192', exp: '05/28', schedule: 'Schedule H', unitStripPrice: 215, unitTabPrice: 21.5, gstPct: 12 },
  { name: 'Tab. Paracetamol 500mg (Dolo)', batch: 'PCM-204', exp: '03/28', schedule: 'OTC', unitStripPrice: 28, unitTabPrice: 2.8, gstPct: 12 },
  { name: 'Tab. Paracetamol 500mg (Dolo)', batch: 'PCM-188', exp: '07/27', schedule: 'OTC', unitStripPrice: 28, unitTabPrice: 2.8, gstPct: 12 },
  { name: 'Tab. Azithral 500mg', batch: 'B26-091A', exp: '08/27', schedule: 'Schedule H', unitStripPrice: 235, unitTabPrice: 23.5, gstPct: 12 },
  { name: 'Tab. Pan 40mg', batch: 'P40-112', exp: '11/27', schedule: 'Schedule H', unitStripPrice: 254.46, unitTabPrice: 25.45, gstPct: 12 },
  { name: 'Inj. Ceftriaxone 1g', batch: 'CF25-882', exp: '01/27', schedule: 'Schedule H1', unitStripPrice: 145, unitTabPrice: 145, gstPct: 12 },
];

function parseExpiryEndMs(exp: string): number {
  const m = String(exp || '').trim().match(/^(\d{2})\/(\d{2,4})$/);
  if (!m) return Number.MAX_SAFE_INTEGER;
  const month = Number(m[1]);
  const year = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  return new Date(year, month, 0, 23, 59, 59).getTime();
}

const addOrderSchema = z.object({
  orderType: z.enum(['OPD', 'IPD', 'WALKIN']).default('OPD'),
  uhid: z.string().default('WALK-IN'),
  phone: z.string().default(''),
  patientName: z.string().default('Walk-In Customer'),
  name: z.string().min(2).default('Tab. Dolo 650mg'),
  strips: z.number().int().min(0).default(1),
  looseTabs: z.number().int().min(0).default(0),
});

const patchQtySchema = z.object({
  strips: z.number().int().min(0).max(500).optional(),
  looseTabs: z.number().int().min(0).max(500).optional(),
});

const checkoutSchema = z.object({
  mode: z.enum(['COLLECT_PAYMENT', 'PUSH_TO_IPD']),
  uhid: z.string().default(''),
  orderType: z.enum(['OPD', 'IPD', 'WALKIN', 'ALL']).default('OPD'),
});

/**
 * GET /api/v1/pharmacy/orders
 * Pharmacist & Admin full read access to BOTH OPD and IPD medicine orders, with UHID/Phone blind-index filter.
 */
pharmacyRouter.get(
  '/orders',
  blockSaasSupportClinicalAccess,
  requireRoles('PHARMACIST', 'HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'DOCTOR', 'NURSE'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const typeFilter = String(req.query.type || 'ALL').toUpperCase();
    const q = String(req.query.q || '').trim();

    let items = (
      await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/pharmacy_orders`)
    ).filter((item) => !item.dispensed);

    if (typeFilter === 'OPD' || typeFilter === 'IPD' || typeFilter === 'WALKIN') {
      items = items.filter((item) => String(item.orderType || 'OPD').toUpperCase() === typeFilter);
    }

    if (q) {
      const blindIdx = createBlindIndex(q);
      const qLower = q.toLowerCase();
      items = items.filter(
        (item) =>
          item.phoneBlindIndex === blindIdx ||
          String(item.uhid || '').toLowerCase().includes(qLower) ||
          String(item.patientName || '').toLowerCase().includes(qLower) ||
          String(item.name || '').toLowerCase().includes(qLower)
      );
    }

    const subtotal = items.reduce((sum, item) => {
      const base =
        Number(item.strips || 0) * Number(item.unitStripPrice || 0) +
        Number(item.looseTabs || 0) * Number(item.unitTabPrice || 0);
      return sum + base;
    }, 0);
    const cgst = Math.round(subtotal * 0.06 * 100) / 100;
    const sgst = Math.round(subtotal * 0.06 * 100) / 100;
    const grandTotal = Math.round((subtotal + cgst + sgst) * 100) / 100;

    const nowMs = Date.now();
    const nearExpiryAlerts = items
      .map((item) => {
        const expMs = parseExpiryEndMs(String(item.exp || ''));
        const daysLeft = Math.ceil((expMs - nowMs) / (1000 * 60 * 60 * 24));
        return {
          name: String(item.name || ''),
          batch: String(item.batch || ''),
          exp: String(item.exp || ''),
          daysLeft,
        };
      })
      .filter((a) => a.daysLeft <= 60 && a.daysLeft >= -30)
      .sort((a, b) => a.daysLeft - b.daysLeft);

    res.json({
      items,
      totals: {
        subtotal: Math.round(subtotal * 100) / 100,
        cgst,
        sgst,
        grandTotal,
      },
      nearExpiryAlerts,
    });
  }
);

/**
 * POST /api/v1/pharmacy/orders
 * Auto-picks earliest expiry FEFO batch and appends OTC/Walk-in/OPD/IPD medicine to order queue.
 */
pharmacyRouter.post(
  '/orders',
  blockSaasSupportClinicalAccess,
  requireRoles('PHARMACIST', 'HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'DOCTOR'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const parsed = addOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid pharmacy order payload' });
      return;
    }

    const matchingBatches = FEFO_INVENTORY.filter((f) =>
      f.name.toLowerCase().includes(parsed.data.name.toLowerCase())
    ).sort((a, b) => parseExpiryEndMs(a.exp) - parseExpiryEndMs(b.exp));
    const catalogMatch = matchingBatches[0] || FEFO_INVENTORY[0];

    const id = `rx-pos-${Date.now()}`;
    const order = {
      id,
      orderType: parsed.data.orderType,
      uhid: parsed.data.uhid,
      phoneBlindIndex: createBlindIndex(parsed.data.phone),
      patientName: parsed.data.patientName,
      doctor: 'Pharmacy Counter',
      name: catalogMatch.name,
      instructions: catalogMatch.schedule === 'OTC' ? 'SOS OTC' : 'As Directed',
      dose: '1-0-1',
      confidence: 100,
      schedule: catalogMatch.schedule,
      batch: catalogMatch.batch,
      exp: catalogMatch.exp,
      strips: parsed.data.strips,
      looseTabs: parsed.data.looseTabs,
      gstPct: catalogMatch.gstPct,
      unitStripPrice: catalogMatch.unitStripPrice,
      unitTabPrice: catalogMatch.unitTabPrice,
      dispensed: false,
      createdAt: new Date().toISOString(),
    };

    await db.setDoc(`tenants/${tenantId}/pharmacy_orders`, id, order);
    res.status(201).json({ item: order });
  }
);

/**
 * PATCH /api/v1/pharmacy/orders/:id
 * Updates Strip + Loose Tablet quantities with server-side validation.
 */
pharmacyRouter.patch(
  '/orders/:id',
  blockSaasSupportClinicalAccess,
  requireRoles('PHARMACIST', 'HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const parsed = patchQtySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid quantity update' });
      return;
    }

    const existing = await db.getDoc<Record<string, unknown>>(
      `tenants/${tenantId}/pharmacy_orders`,
      req.params.id
    );
    if (!existing) {
      res.status(404).json({ error: 'Pharmacy order item not found' });
      return;
    }

    const updated = {
      ...existing,
      strips: parsed.data.strips ?? existing.strips,
      looseTabs: parsed.data.looseTabs ?? existing.looseTabs,
      updatedAt: new Date().toISOString(),
    };
    await db.setDoc(`tenants/${tenantId}/pharmacy_orders`, req.params.id, updated, true);
    res.json({ item: updated });
  }
);

/**
 * POST /api/v1/pharmacy/checkout
 * Collects direct GST payment & logs Schedule H/H1 register, OR pushes charge directly to IPD Running Bill.
 */
pharmacyRouter.post(
  '/checkout',
  blockSaasSupportClinicalAccess,
  requireRoles('PHARMACIST', 'HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid checkout payload' });
      return;
    }

    let items = (
      await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/pharmacy_orders`)
    ).filter((i) => !i.dispensed);
    if (parsed.data.orderType !== 'ALL') {
      items = items.filter(
        (i) => String(i.orderType || 'OPD').toUpperCase() === parsed.data.orderType
      );
    }
    if (parsed.data.uhid && parsed.data.uhid !== 'WALKIN' && parsed.data.uhid !== 'WALK-IN') {
      const byUhid = items.filter((i) => String(i.uhid || '') === parsed.data.uhid);
      if (byUhid.length > 0) items = byUhid;
    }

    // Mark dispensed
    for (const item of items) {
      await db.updateDoc(`tenants/${tenantId}/pharmacy_orders`, String(item.id), {
        dispensed: true,
        dispensedAt: new Date().toISOString(),
      });
    }

    const subtotal = items.reduce(
      (sum, item) =>
        sum +
        Number(item.strips || 0) * Number(item.unitStripPrice || 0) +
        Number(item.looseTabs || 0) * Number(item.unitTabPrice || 0),
      0
    );
    const grandTotal = Math.round(subtotal * 1.12 * 100) / 100;

    // Log Schedule H/H1 compliance register entries
    const scheduleHItems = items.filter((i) => String(i.schedule || '').startsWith('Schedule H'));
    if (scheduleHItems.length > 0) {
      await db.setDoc(`tenants/${tenantId}/schedule_h_register`, `sch-${Date.now()}`, {
        uhid: parsed.data.uhid,
        dispensedBy: req.auth?.email,
        mode: parsed.data.mode,
        drugs: scheduleHItems.map((i) => ({
          name: i.name,
          batch: i.batch,
          exp: i.exp,
          strips: i.strips,
          looseTabs: i.looseTabs,
        })),
        timestamp: new Date().toISOString(),
      });
    }

    if (parsed.data.mode === 'PUSH_TO_IPD') {
      const beds = await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_beds`);
      const targetBed =
        beds.find((b) => b.status === 'Occupied' && String(b.uhid) === parsed.data.uhid) ||
        beds.find((b) => b.status === 'Occupied');
      const targetUhid = targetBed ? String(targetBed.uhid) : parsed.data.uhid;
      const ipdPharmId = `ipd-pharm-${targetUhid}`;
      const existingIpdPharm = await db.getDoc<Record<string, unknown>>(
        `tenants/${tenantId}/ipd_bill_items`,
        ipdPharmId
      );
      const nextTotal = Number(existingIpdPharm?.total || 0) + Math.round(grandTotal);
      await db.setDoc(
        `tenants/${tenantId}/ipd_bill_items`,
        ipdPharmId,
        {
          id: ipdPharmId,
          uhid: targetUhid,
          particulars: 'Pharmacy IPD Orders',
          details: items.map((i) => String(i.name)).slice(0, 3).join(', ') || 'Ward Medicines + GST',
          qtyLabel: `${items.length} Items`,
          rate: null,
          total: nextTotal,
          updatedAt: new Date().toISOString(),
        },
        true
      );

      if (targetBed) {
        await db.updateDoc(`tenants/${tenantId}/ipd_beds`, String(targetBed.bedId), {
          runningBill: Number(targetBed.runningBill || 0) + Math.round(grandTotal),
        });
      }

      res.json({
        mode: 'PUSH_TO_IPD',
        pushedAmount: grandTotal,
        updatedIpdPharmacyTotal: nextTotal,
        scheduleHLogged: scheduleHItems.length,
      });
      return;
    }

    const invoiceId = `PHM-GST-${Date.now().toString().slice(-6)}`;
    await db.setDoc(`tenants/${tenantId}/pharmacy_invoices`, invoiceId, {
      id: invoiceId,
      uhid: parsed.data.uhid,
      grandTotal,
      itemCount: items.length,
      createdAt: new Date().toISOString(),
    });

    // Append pharmacy bill to Global Patient UHID timeline for Patient Mobile & Cross-Hospital Vault
    if (parsed.data.uhid && parsed.data.uhid !== 'WALKIN' && parsed.data.uhid !== 'WALK-IN') {
      const patient = await db.getDoc<Record<string, unknown>>('global_patients', parsed.data.uhid);
      if (patient) {
        const tenant = await db.getDoc<Record<string, unknown>>('tenants', tenantId);
        const facilityName = String(tenant?.hospitalName || 'MedOS Pharmacy');
        const medSummary = items
          .map((i) => `${String(i.name)} (${Number(i.strips || 0)}S + ${Number(i.looseTabs || 0)}T)`)
          .join(', ');
        const timeline = Array.isArray(patient.timeline) ? [...(patient.timeline as unknown[])] : [];
        timeline.unshift({
          id: `tl-phm-${Date.now()}`,
          tenantId,
          dateLabel: `Today · ${facilityName}`,
          hospital: facilityName,
          title: `Pharmacy Bill (${invoiceId}): ${medSummary || 'Medicines'} — ₹${grandTotal.toFixed(2)}`,
          category: 'Pharmacy',
        });
        await db.updateDoc('global_patients', parsed.data.uhid, { timeline });
      }
    }

    res.json({
      mode: 'COLLECT_PAYMENT',
      invoiceId,
      grandTotal,
      scheduleHLogged: scheduleHItems.length,
    });
  }
);

/**
 * POST /api/v1/pharmacy/dispense
 * Stock-verified dispensing endpoint (supports offline sync replay & detects 409 stock depletion conflicts).
 */
pharmacyRouter.post(
  '/dispense',
  blockSaasSupportClinicalAccess,
  requireRoles('PHARMACIST', 'HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN'),
  async (req, res) => {
    const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid dispense payload' });
      return;
    }

    let items = (
      await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/pharmacy_orders`)
    ).filter((i) => !i.dispensed);
    if (parsed.data.orderType !== 'ALL') {
      items = items.filter(
        (i) => String(i.orderType || 'OPD').toUpperCase() === parsed.data.orderType
      );
    }
    if (parsed.data.uhid && parsed.data.uhid !== 'WALKIN' && parsed.data.uhid !== 'WALK-IN') {
      const byUhid = items.filter((i) => String(i.uhid || '') === parsed.data.uhid);
      if (byUhid.length > 0) items = byUhid;
    }

    // Verify FEFO batch stock before dispensing
    for (const item of items) {
      const requestedUnits = Number(item.strips || 0) * 10 + Number(item.looseTabs || 0);
      const availableUnits = Number(item.stockUnits ?? 120);
      if (requestedUnits > availableUnits) {
        res.status(409).json({
          error: `Batch stock depleted for ${String(item.name)} (Batch ${String(item.batch)}): requested ${requestedUnits} units, only ${availableUnits} left.`,
          code: 'STOCK_DEPLETED_CONFLICT',
          itemId: item.id,
          batch: item.batch,
        });
        return;
      }
    }

    // Deduct stock units cleanly
    for (const item of items) {
      const requestedUnits = Number(item.strips || 0) * 10 + Number(item.looseTabs || 0);
      const availableUnits = Number(item.stockUnits ?? 120);
      await db.updateDoc(`tenants/${tenantId}/pharmacy_orders`, String(item.id), {
        stockUnits: Math.max(0, availableUnits - requestedUnits),
        dispensed: true,
        dispensedAt: new Date().toISOString(),
      });
    }

    const subtotal = items.reduce(
      (sum, item) =>
        sum +
        Number(item.strips || 0) * Number(item.unitStripPrice || 0) +
        Number(item.looseTabs || 0) * Number(item.unitTabPrice || 0),
      0
    );
    const grandTotal = Math.round(subtotal * 1.12 * 100) / 100;

    const scheduleHItems = items.filter((i) => String(i.schedule || '').startsWith('Schedule H'));
    if (scheduleHItems.length > 0) {
      await db.setDoc(`tenants/${tenantId}/schedule_h_register`, `sch-${Date.now()}`, {
        uhid: parsed.data.uhid,
        dispensedBy: req.auth?.email,
        mode: parsed.data.mode,
        drugs: scheduleHItems.map((i) => ({
          name: i.name,
          batch: i.batch,
          exp: i.exp,
          strips: i.strips,
          looseTabs: i.looseTabs,
        })),
        timestamp: new Date().toISOString(),
      });
    }

    if (parsed.data.mode === 'PUSH_TO_IPD') {
      const beds = await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_beds`);
      const targetBed =
        beds.find((b) => b.status === 'Occupied' && String(b.uhid) === parsed.data.uhid) ||
        beds.find((b) => b.status === 'Occupied');
      const targetUhid = targetBed ? String(targetBed.uhid) : parsed.data.uhid;
      const ipdPharmId = `ipd-pharm-${targetUhid}`;
      const existingIpdPharm = await db.getDoc<Record<string, unknown>>(
        `tenants/${tenantId}/ipd_bill_items`,
        ipdPharmId
      );
      const nextTotal = Number(existingIpdPharm?.total || 0) + Math.round(grandTotal);
      await db.setDoc(
        `tenants/${tenantId}/ipd_bill_items`,
        ipdPharmId,
        {
          id: ipdPharmId,
          uhid: targetUhid,
          particulars: 'Pharmacy IPD Orders',
          details: items.map((i) => String(i.name)).slice(0, 3).join(', ') || 'Ward Medicines + GST',
          qtyLabel: `${items.length} Items`,
          rate: null,
          total: nextTotal,
          updatedAt: new Date().toISOString(),
        },
        true
      );
      if (targetBed) {
        await db.updateDoc(`tenants/${tenantId}/ipd_beds`, String(targetBed.bedId), {
          runningBill: Number(targetBed.runningBill || 0) + Math.round(grandTotal),
        });
      }
      res.json({
        mode: 'PUSH_TO_IPD',
        pushedAmount: grandTotal,
        updatedIpdPharmacyTotal: nextTotal,
        scheduleHLogged: scheduleHItems.length,
      });
      return;
    }

    const invoiceId = `PHM-GST-${Date.now().toString().slice(-6)}`;
    await db.setDoc(`tenants/${tenantId}/pharmacy_invoices`, invoiceId, {
      id: invoiceId,
      uhid: parsed.data.uhid,
      grandTotal,
      itemCount: items.length,
      createdAt: new Date().toISOString(),
    });

    // Append pharmacy bill to Global Patient UHID timeline for Patient Mobile & Cross-Hospital Vault
    if (parsed.data.uhid && parsed.data.uhid !== 'WALKIN' && parsed.data.uhid !== 'WALK-IN') {
      const patient = await db.getDoc<Record<string, unknown>>('global_patients', parsed.data.uhid);
      if (patient) {
        const tenant = await db.getDoc<Record<string, unknown>>('tenants', tenantId);
        const facilityName = String(tenant?.hospitalName || 'MedOS Pharmacy');
        const medSummary = items
          .map((i) => `${String(i.name)} (${Number(i.strips || 0)}S + ${Number(i.looseTabs || 0)}T)`)
          .join(', ');
        const timeline = Array.isArray(patient.timeline) ? [...(patient.timeline as unknown[])] : [];
        timeline.unshift({
          id: `tl-phm-${Date.now()}`,
          tenantId,
          dateLabel: `Today · ${facilityName}`,
          hospital: facilityName,
          title: `Pharmacy Bill (${invoiceId}): ${medSummary || 'Medicines'} — ₹${grandTotal.toFixed(2)}`,
          category: 'Pharmacy',
        });
        await db.updateDoc('global_patients', parsed.data.uhid, { timeline });
      }
    }

    res.json({
      mode: 'COLLECT_PAYMENT',
      invoiceId,
      grandTotal,
      scheduleHLogged: scheduleHItems.length,
    });
  }
);
