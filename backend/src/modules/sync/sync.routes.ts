import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../core/db/firebaseClient.js';
import { DEFAULT_TENANT_ID } from '../../core/db/seedService.js';
import { writeAuditEvent } from '../../core/middleware/auditLogger.js';
import {
  type BackendRole,
  blockSaasSupportClinicalAccess,
} from '../../core/middleware/rbacGuard.js';
import { sendNotification } from '../../core/notifications/notificationService.js';

export const syncRouter = Router();

const syncMutationSchema = z.object({
  id: z.string().min(1).max(120).optional(),
  idempotencyKey: z.string().min(6).max(128),
  endpoint: z.string().min(3).max(200),
  method: z.enum(['POST', 'PATCH', 'PUT']),
  payload: z.record(z.string(), z.unknown()).default({}),
  createdAt: z.string().optional(),
});

const batchSyncSchema = z.object({
  mutations: z.array(syncMutationSchema).min(1).max(100),
});

interface SyncOutcome {
  idempotencyKey: string;
  endpoint: string;
  status: 'synced' | 'deduplicated' | 'conflict' | 'forbidden' | 'error';
  httpStatus: number;
  message?: string;
  data?: Record<string, unknown>;
}

function normalizeEndpoint(raw: string): string {
  return raw.replace(/^\/api\/v1/, '').split('?')[0];
}

function roleCanExecuteEndpoint(role: BackendRole, normalizedPath: string): boolean {
  if (normalizedPath === '/opd/tokens' || normalizedPath === '/opd/vitals' || /^\/opd\/tokens\/\d+\/vitals$/.test(normalizedPath)) {
    return ['HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN', 'RECEPTIONIST', 'NURSE', 'DOCTOR'].includes(role);
  }
  if (normalizedPath === '/pharmacy/dispense' || normalizedPath === '/pharmacy/checkout') {
    return ['PHARMACIST', 'HOSPITAL_ADMIN', 'SAAS_SUPER_ADMIN'].includes(role);
  }
  return false;
}

/**
 * POST /api/v1/sync/batch
 * Idempotent FIFO replay endpoint for Offline-First IndexedDB Outbox mutations.
 * Deduplicates via tenants/{tenantId}/sync_idempotency/{idempotencyKey} inside Firestore transactions.
 */
syncRouter.post('/batch', blockSaasSupportClinicalAccess, async (req, res) => {
  const tenantId = req.auth?.tenantId || DEFAULT_TENANT_ID;
  const actorRole = req.auth?.role || 'RECEPTIONIST';
  const actorUid = req.auth?.uid || 'unknown';

  const parsed = batchSyncSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid sync batch payload', details: parsed.error.flatten() });
    return;
  }

  const results: SyncOutcome[] = [];

  for (const item of parsed.data.mutations) {
    const normalizedPath = normalizeEndpoint(item.endpoint);

    if (!roleCanExecuteEndpoint(actorRole, normalizedPath)) {
      results.push({
        idempotencyKey: item.idempotencyKey,
        endpoint: item.endpoint,
        status: 'forbidden',
        httpStatus: 403,
        message: `Role ${actorRole} is not permitted to replay ${item.method} ${normalizedPath}`,
      });
      continue;
    }

    // Atomic idempotency guard (Firestore Transaction / atomic local claim)
    const claim = await db.claimIdempotencyKey(tenantId, item.idempotencyKey, {
      endpoint: normalizedPath,
      method: item.method,
      actorUid,
      actorRole,
    });

    if (claim.alreadyProcessed) {
      results.push({
        idempotencyKey: item.idempotencyKey,
        endpoint: item.endpoint,
        status: 'deduplicated',
        httpStatus: 200,
        message: 'Mutation already applied earlier; duplicate prevented via idempotency key.',
        data: (claim.existingRecord?.result as Record<string, unknown>) || undefined,
      });
      continue;
    }

    const safeKey = item.idempotencyKey.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 128);

    try {
      // 1. Replay OPD Token Issuance
      if (normalizedPath === '/opd/tokens' && item.method === 'POST') {
        const p = item.payload;
        const meta =
          (await db.getDoc<Record<string, unknown>>(`tenants/${tenantId}/opd_meta`, 'queue_state')) || {
            runningToken: 0,
            avgMinutesPerPatient: 8,
          };
        const existingTokens = await db.listCollection<Record<string, unknown>>(
          `tenants/${tenantId}/opd_queue`
        );
        const runningToken = Number(meta.runningToken || 0);
        const avgMins = Number(meta.avgMinutesPerPatient || 8);
        const maxToken = existingTokens.reduce(
          (max, t) => Math.max(max, Number(t.tokenNumber || 0)),
          runningToken
        );
        const nextTokenNumber = maxToken + 1;
        const estMinutes = Math.max(avgMins, (nextTokenNumber - runningToken) * avgMins);
        const shouldAlertNow = estMinutes <= 60;
        const doctorName = String(p.doctor || 'Attending Doctor');
        const doctorId = doctorName.includes('Meera') ? 'doc-meera' : 'doc-rajesh';

        const tokenDoc: Record<string, unknown> = {
          id: `tok-${nextTokenNumber}`,
          tokenNumber: nextTokenNumber,
          uhid: String(p.uhid || ''),
          patientName: String(p.patientName || 'Offline Patient'),
          ageGender: String(p.ageGender || ''),
          phone: String(p.phone || ''),
          doctorId,
          doctor: doctorName,
          estMinutes,
          alertStatus: shouldAlertNow ? '1-Hr Alert Sent' : 'Alert Queued',
          alertSentAt: shouldAlertNow ? new Date().toISOString() : undefined,
          syncedFromOffline: true,
          idempotencyKey: item.idempotencyKey,
          createdAt: item.createdAt || new Date().toISOString(),
        };

        await db.setDoc(`tenants/${tenantId}/opd_queue`, `tok-${nextTokenNumber}`, tokenDoc);

        if (tokenDoc.uhid) {
          const existingPatient = await db.getDoc<Record<string, unknown>>(
            'global_patients',
            String(tokenDoc.uhid)
          );
          if (existingPatient) {
            const prevTenants = Array.isArray(existingPatient.tenantIds)
              ? (existingPatient.tenantIds as string[])
              : [];
            await db.updateDoc('global_patients', String(tokenDoc.uhid), {
              tenantIds: Array.from(new Set([...prevTenants, tenantId])),
              assignedDoctorId: doctorId,
              assignedDoctorName: doctorName,
            });
          }
        }

        const existingReceipts = await db.listCollection(`tenants/${tenantId}/opd_receipts`);
        const receiptId = `OPD-2026-${8819 + existingReceipts.length}`;
        const paymentMode = String(p.paymentMode || 'UPI QR');
        const receipt = {
          id: receiptId,
          patientName: tokenDoc.patientName,
          ageGender: tokenDoc.ageGender,
          uhid: tokenDoc.uhid,
          doctor: doctorName,
          paymentMode,
          status: paymentMode.includes('Cash')
            ? 'Cash Paid'
            : paymentMode.includes('Card')
            ? 'Card Paid'
            : 'UPI Paid',
          amount: Number(p.fee ?? 500),
          syncedFromOffline: true,
          createdAt: new Date().toISOString(),
        };
        await db.setDoc(`tenants/${tenantId}/opd_receipts`, receiptId, receipt);

        if (shouldAlertNow) {
          await sendNotification({
            tenantId,
            channel: 'WHATSAPP',
            recipientPhone: String(tokenDoc.phone),
            template: 'OPD_1HR_QUEUE_ALERT',
            message: `MedOS Synced Queue Alert: Token #${nextTokenNumber} for ${String(tokenDoc.patientName)} is ~${estMinutes} mins away.`,
            metadata: { tokenNumber: nextTokenNumber, syncedFromOffline: true },
          });
        }

        const resultData = { token: tokenDoc, receipt };
        await db.setDoc(
          `tenants/${tenantId}/sync_idempotency`,
          safeKey,
          { status: 'completed', completedAt: new Date().toISOString(), result: resultData },
          true
        );

        results.push({
          idempotencyKey: item.idempotencyKey,
          endpoint: item.endpoint,
          status: 'synced',
          httpStatus: 201,
          data: resultData,
        });
        continue;
      }

      // 2. Replay OPD Vitals Entry
      const vitalsMatch = normalizedPath.match(/^\/opd\/tokens\/(\d+)\/vitals$/);
      if (normalizedPath === '/opd/vitals' || vitalsMatch) {
        const tokenNum = Number(vitalsMatch ? vitalsMatch[1] : item.payload.tokenNumber);
        const tokenId = `tok-${tokenNum}`;
        const existing = await db.getDoc<Record<string, unknown>>(`tenants/${tenantId}/opd_queue`, tokenId);

        if (!existing) {
          await db.setDoc(
            `tenants/${tenantId}/sync_idempotency`,
            safeKey,
            { status: 'conflict', conflictReason: `Token #${tokenNum} no longer exists in queue` },
            true
          );
          results.push({
            idempotencyKey: item.idempotencyKey,
            endpoint: item.endpoint,
            status: 'conflict',
            httpStatus: 409,
            message: `Token #${tokenNum} not found during offline vitals replay.`,
          });
          continue;
        }

        const updatedPatch = {
          bp: String(item.payload.bp || '120/80'),
          temp: String(item.payload.temp || '98.6°F'),
          spo2: String(item.payload.spo2 || '99%'),
          wt: String(item.payload.wt || existing.wt || ''),
          vitalsRecordedAt: new Date().toISOString(),
          syncedFromOffline: true,
        };
        await db.updateDoc(`tenants/${tenantId}/opd_queue`, tokenId, updatedPatch);
        if (existing.uhid) {
          await db.updateDoc('global_patients', String(existing.uhid), {
            vitals: {
              bp: updatedPatch.bp,
              temp: updatedPatch.temp,
              spo2: updatedPatch.spo2,
              weight: updatedPatch.wt || '—',
            },
          });
        }
        const updatedToken = { ...existing, ...updatedPatch };
        await db.setDoc(
          `tenants/${tenantId}/sync_idempotency`,
          safeKey,
          { status: 'completed', completedAt: new Date().toISOString(), result: { token: updatedToken } },
          true
        );

        results.push({
          idempotencyKey: item.idempotencyKey,
          endpoint: item.endpoint,
          status: 'synced',
          httpStatus: 200,
          data: { token: updatedToken },
        });
        continue;
      }

      // 3. Replay Pharmacy Dispense / Checkout (with Stock Conflict Detection)
      if (normalizedPath === '/pharmacy/dispense' || normalizedPath === '/pharmacy/checkout') {
        const mode = String(item.payload.mode || 'COLLECT_PAYMENT') as 'COLLECT_PAYMENT' | 'PUSH_TO_IPD';
        const uhid = String(item.payload.uhid || '');
        const orderType = String(item.payload.orderType || 'OPD').toUpperCase();

        let items = await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/pharmacy_orders`);
        if (orderType !== 'ALL') {
          items = items.filter((i) => String(i.orderType || 'OPD').toUpperCase() === orderType);
        }

        // Conflict check: did batch stock deplete while offline?
        const depleted = items.find((ord) => {
          const reqUnits = Number(ord.strips || 0) * 10 + Number(ord.looseTabs || 0);
          const avail = Number(ord.stockUnits ?? 120);
          return reqUnits > avail;
        });

        if (depleted) {
          const conflictMsg = `Stock conflict while offline: ${String(depleted.name)} (Batch ${String(depleted.batch)}) has insufficient remaining stock.`;
          await db.setDoc(
            `tenants/${tenantId}/sync_idempotency`,
            safeKey,
            { status: 'conflict', conflictReason: conflictMsg },
            true
          );
          results.push({
            idempotencyKey: item.idempotencyKey,
            endpoint: item.endpoint,
            status: 'conflict',
            httpStatus: 409,
            message: conflictMsg,
          });
          continue;
        }

        for (const ord of items) {
          const reqUnits = Number(ord.strips || 0) * 10 + Number(ord.looseTabs || 0);
          const avail = Number(ord.stockUnits ?? 120);
          await db.updateDoc(`tenants/${tenantId}/pharmacy_orders`, String(ord.id), {
            stockUnits: Math.max(0, avail - reqUnits),
            dispensed: true,
            dispensedAt: new Date().toISOString(),
          });
        }

        const subtotal = items.reduce(
          (sum, ord) =>
            sum +
            Number(ord.strips || 0) * Number(ord.unitStripPrice || 0) +
            Number(ord.looseTabs || 0) * Number(ord.unitTabPrice || 0),
          0
        );
        const grandTotal = Math.round(subtotal * 1.12 * 100) / 100;
        const scheduleHItems = items.filter((i) => String(i.schedule || '').startsWith('Schedule H'));

        if (scheduleHItems.length > 0) {
          await db.setDoc(`tenants/${tenantId}/schedule_h_register`, `sch-sync-${Date.now()}`, {
            uhid,
            dispensedBy: req.auth?.email,
            mode,
            syncedFromOffline: true,
            drugs: scheduleHItems.map((i) => ({ name: i.name, batch: i.batch, exp: i.exp })),
            timestamp: new Date().toISOString(),
          });
        }

        let resultData: Record<string, unknown>;
        if (mode === 'PUSH_TO_IPD') {
          const beds = await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_beds`);
          const targetBed =
            beds.find((b) => b.status === 'Occupied' && String(b.uhid) === uhid) ||
            beds.find((b) => b.status === 'Occupied');
          const targetUhid = targetBed ? String(targetBed.uhid) : uhid;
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
          resultData = {
            mode,
            pushedAmount: grandTotal,
            updatedIpdPharmacyTotal: nextTotal,
            scheduleHLogged: scheduleHItems.length,
          };
        } else {
          const invoiceId = `PHM-SYNC-${Date.now().toString().slice(-6)}`;
          await db.setDoc(`tenants/${tenantId}/pharmacy_invoices`, invoiceId, {
            id: invoiceId,
            uhid,
            grandTotal,
            itemCount: items.length,
            syncedFromOffline: true,
            createdAt: new Date().toISOString(),
          });
          resultData = {
            mode,
            invoiceId,
            grandTotal,
            scheduleHLogged: scheduleHItems.length,
          };
        }

        await db.setDoc(
          `tenants/${tenantId}/sync_idempotency`,
          safeKey,
          { status: 'completed', completedAt: new Date().toISOString(), result: resultData },
          true
        );

        results.push({
          idempotencyKey: item.idempotencyKey,
          endpoint: item.endpoint,
          status: 'synced',
          httpStatus: 200,
          data: resultData,
        });
        continue;
      }

      results.push({
        idempotencyKey: item.idempotencyKey,
        endpoint: item.endpoint,
        status: 'error',
        httpStatus: 400,
        message: `Unsupported offline sync endpoint: ${item.method} ${normalizedPath}`,
      });
    } catch (err) {
      results.push({
        idempotencyKey: item.idempotencyKey,
        endpoint: item.endpoint,
        status: 'error',
        httpStatus: 500,
        message: err instanceof Error ? err.message : 'Batch item replay failed',
      });
    }
  }

  await writeAuditEvent({
    tenantId,
    actorUid,
    actorRole,
    method: 'POST',
    path: '/api/v1/sync/batch',
    action: `OFFLINE_SYNC_BATCH (${results.length} mutations)`,
    statusCode: 200,
  });

  res.json({
    syncedCount: results.filter((r) => r.status === 'synced').length,
    deduplicatedCount: results.filter((r) => r.status === 'deduplicated').length,
    conflictCount: results.filter((r) => r.status === 'conflict').length,
    results,
  });
});
