import { Router } from 'express';
import { db } from '../../core/db/firebaseClient.js';
import { DEFAULT_TENANT_ID } from '../../core/db/seedService.js';
import { writeAuditEvent } from '../../core/middleware/auditLogger.js';
import { assertTenantAccess } from '../../core/middleware/rbacGuard.js';
import { decryptField } from '../../core/security/cryptoService.js';
import { createZipBuffer } from './zipBuilder.js';

export const exportRouter = Router();

/**
 * Neutralizes spreadsheet formula injection (CSV cells starting with =, +, -, @, tab, or CR)
 * and safely escapes commas, quotes, and newlines.
 */
function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsv(headers: string[], rows: Array<Record<string, unknown>>): string {
  const headerLine = headers.map(csvCell).join(',');
  const dataLines = rows.map((row) => headers.map((h) => csvCell(row[h])).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

function safeDecrypt(val: unknown): string {
  if (!val) return '';
  try {
    return decryptField(String(val));
  } catch {
    return String(val);
  }
}

/**
 * Verifies strict Hospital Admin / authorized Sub-Admin export permission.
 * Returns false (403 Forbidden) for all clinical, counter, patient, and SaaS Support roles.
 */
async function canExportTenantData(
  role: string | undefined,
  tenantId: string
): Promise<boolean> {
  if (role === 'HOSPITAL_ADMIN') return true;

  // Allow explicit SUB_ADMIN role only if granted export permission in tenant RBAC matrix
  if (role === 'SUB_ADMIN') {
    const rbacRows = await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/rbac_roles`);
    const hasExportGrant = rbacRows.some(
      (r) =>
        Boolean(r.export) &&
        String(r.moduleName || '').toLowerCase().includes('expenses')
    );
    return hasExportGrant;
  }

  return false;
}

/**
 * GET /api/v1/tenants/:tenantId/export/status
 * Returns last-exported audit timestamp and actor info for the Hospital Settings UI.
 */
exportRouter.get('/:tenantId/export/status', async (req, res) => {
  const tenantId = req.params.tenantId.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_TENANT_ID;
  if (!assertTenantAccess(req, res, tenantId)) return;
  const permitted = await canExportTenantData(req.auth?.role, tenantId);
  if (!permitted) {
    res.status(403).json({
      error: 'Full Hospital Data Export is strictly restricted to HOSPITAL_ADMIN or authorized Sub-Admin.',
      code: 'EXPORT_ADMIN_ONLY',
    });
    return;
  }

  const auditLogs = await db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/audit_logs`);
  const exportEvents = auditLogs
    .filter((l) => String(l.action || '').includes('FULL_TENANT_EXPORT'))
    .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));

  const latest = exportEvents[0];
  res.json({
    canExport: true,
    totalExports: exportEvents.length,
    lastExportedAt: latest?.timestamp ? String(latest.timestamp) : null,
    lastExportedBy: latest?.actorRole ? String(latest.actorRole) : null,
    lastAction: latest?.action ? String(latest.action) : null,
  });
});

/**
 * GET /api/v1/tenants/:tenantId/export?format=zip|json|csv
 * 1-Click Full Hospital Data Export (Zero Lock-In Portability):
 * - Strictly restricted to HOSPITAL_ADMIN (or authorized Sub-Admin with export permission).
 * - Server-side decrypts authorized tenant PII, clinical notes, and ABHA numbers.
 * - Generates CSV tables + ABDM FHIR R4 Bundle inside ZIP or JSON archive.
 * - Writes high-priority ACTION: FULL_TENANT_EXPORT entry to tenants/{tenantId}/audit_logs.
 */
exportRouter.get('/:tenantId/export', async (req, res) => {
  const tenantId = req.params.tenantId.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_TENANT_ID;
  if (!assertTenantAccess(req, res, tenantId)) return;
  const permitted = await canExportTenantData(req.auth?.role, tenantId);

  if (!permitted) {
    res.status(403).json({
      error: 'Full Hospital Data Export is strictly restricted to HOSPITAL_ADMIN (or Sub-Admin with export grant).',
      code: 'EXPORT_ADMIN_ONLY',
    });
    return;
  }

  const format = String(req.query.format || 'zip').toLowerCase();
  if (!['zip', 'json', 'csv'].includes(format)) {
    res.status(400).json({ error: 'Unsupported export format. Use format=zip, format=json, or format=csv.' });
    return;
  }

  // Load all tenant-scoped collections + tenant-linked global patients
  const [
    tenant,
    allPatients,
    consultations,
    pharmacyOrders,
    labOrders,
    ipdBeds,
    opdReceipts,
    ipdBillItems,
    tpaClaims,
    expenses,
    staffList,
    dischargesRaw,
  ] = await Promise.all([
    db.getDoc<Record<string, unknown>>('tenants', tenantId),
    db.listCollection<Record<string, unknown>>('global_patients'),
    db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/consultations`),
    db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/pharmacy_orders`),
    db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/lab_orders`),
    db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_beds`),
    db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/opd_receipts`),
    db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_bill_items`),
    db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/tpa_claims`),
    db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/expenses`),
    db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/staff`),
    db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/discharges`),
  ]);

  if (!tenant) {
    res.status(404).json({ error: 'Tenant not found' });
    return;
  }

  // Filter global patients linked to this tenant & decrypt authorized fields server-side
  const tenantPatients = allPatients
    .filter((p) => {
      const ids = Array.isArray(p.tenantIds) ? (p.tenantIds as string[]) : [DEFAULT_TENANT_ID];
      return ids.includes(tenantId);
    })
    .map((p) => ({
      uhid: String(p.uhid || p.id || ''),
      name: p.nameEncrypted ? safeDecrypt(p.nameEncrypted) : String(p.name || ''),
      phone: p.phoneEncrypted ? safeDecrypt(p.phoneEncrypted) : String(p.phone || ''),
      ageGender: String(p.ageGender || ''),
      relation: String(p.relation || ''),
      bloodGroup: String(p.bloodGroup || ''),
      abhaNumber: p.abhaNumberEncrypted ? safeDecrypt(p.abhaNumberEncrypted) : '',
      abhaAddress: String(p.abhaAddress || ''),
      allergy: p.allergyEncrypted ? safeDecrypt(p.allergyEncrypted) : '',
      wardBed: String(p.wardBed || ''),
      assignedDoctor: String(p.assignedDoctorName || ''),
      clinicalNotes: p.clinicalNotesEncrypted ? safeDecrypt(p.clinicalNotesEncrypted) : '',
    }));

  const decryptedConsultations = consultations.map((c) => ({
    id: String(c.id || ''),
    uhid: String(c.uhid || ''),
    doctorName: String(c.doctorName || ''),
    diagnosis: c.diagnosisEncrypted ? safeDecrypt(c.diagnosisEncrypted) : String(c.diagnosis || ''),
    medicines: JSON.stringify(c.medicines || []),
    labOrders: Array.isArray(c.labOrders) ? (c.labOrders as string[]).join('; ') : '',
    createdAt: String(c.createdAt || ''),
  }));

  const pharmacyRows = pharmacyOrders.map((o) => ({
    id: String(o.id || ''),
    orderType: String(o.orderType || 'OPD'),
    uhid: String(o.uhid || ''),
    patientName: String(o.patientName || ''),
    medicine: String(o.name || ''),
    schedule: String(o.schedule || ''),
    batch: String(o.batch || ''),
    exp: String(o.exp || ''),
    strips: Number(o.strips || 0),
    looseTabs: Number(o.looseTabs || 0),
    stockUnits: Number(o.stockUnits ?? 120),
    unitStripPrice: Number(o.unitStripPrice || 0),
    gstPct: Number(o.gstPct || 12),
    dispensed: Boolean(o.dispensed),
  }));

  const labRows = labOrders.map((l) => ({
    id: String(l.id || ''),
    uhid: String(l.uhid || ''),
    patientName: String(l.patientName || ''),
    location: String(l.location || ''),
    doctor: String(l.doctor || ''),
    tests: String(l.tests || ''),
    priority: String(l.priority || ''),
    status: String(l.status || ''),
    wbc: String(l.wbc || ''),
    crp: String(l.crp || ''),
    reportUrl: String(l.reportUrl || ''),
  }));

  const ipdRows = ipdBeds.map((b) => ({
    bedId: String(b.bedId || b.id || ''),
    wardType: String(b.wardType || ''),
    status: String(b.status || ''),
    patientName: String(b.patientName || ''),
    uhid: String(b.uhid || ''),
    doctor: String(b.doctor || ''),
    dayCount: Number(b.dayCount || 0),
    runningBill: Number(b.runningBill || 0),
    nursingNote: String(b.nursingNote || ''),
  }));

  const patientNameByUhid = new Map(tenantPatients.map((p) => [p.uhid, p.name]));

  const billingRows = [
    ...opdReceipts.map((r) => ({
      invoiceType: 'OPD_RECEIPT',
      id: String(r.id || ''),
      uhid: String(r.uhid || ''),
      patientName: String(r.patientName || ''),
      particulars: `OPD Consult · ${String(r.doctor || '')}`,
      paymentMode: String(r.paymentMode || ''),
      status: String(r.status || ''),
      amount: Number(r.amount || 0),
    })),
    ...ipdBillItems.map((i) => {
      const uhidVal = String(i.uhid || '');
      return {
        invoiceType: 'IPD_LINE_ITEM',
        id: String(i.id || ''),
        uhid: uhidVal,
        patientName: patientNameByUhid.get(uhidVal) || String(i.patientName || ''),
        particulars: `${String(i.particulars || '')} (${String(i.qtyLabel || '')})`,
        paymentMode: 'IPD Consolidated',
        status: 'Billed',
        amount: Number(i.total || 0),
      };
    }),
    ...tpaClaims.map((t) => ({
      invoiceType: 'TPA_CLAIM',
      id: String(t.claimId || t.id || ''),
      uhid: String(t.uhid || ''),
      patientName: String(t.patientName || ''),
      particulars: `TPA: ${String(t.provider || '')} (${String(t.bed || '')})`,
      paymentMode: 'Insurance TPA',
      status: String(t.status || ''),
      amount: Number(t.approvedAmount || 0),
    })),
  ];

  const dischargeRows = dischargesRaw.map((d) => ({
    dischargeNumber: String(d.dischargeNumber || d.id || ''),
    uhid: String(d.uhid || ''),
    patientName: String(d.patientName || ''),
    bedId: String(d.bedId || ''),
    attendingDoctor: String(d.attendingDoctor || ''),
    dischargeDate: String(d.dischargeDate || ''),
    dischargeType: String(d.dischargeType || ''),
    conditionAtDischarge: String(d.conditionAtDischarge || ''),
    finalDiagnosis: d.finalDiagnosisEncrypted
      ? safeDecrypt(d.finalDiagnosisEncrypted)
      : String(d.finalDiagnosis || ''),
    hospitalCourse: d.hospitalCourseEncrypted
      ? safeDecrypt(d.hospitalCourseEncrypted)
      : '',
    followUpDate: String(d.followUpDate || ''),
    finalBillAmount: Number(d.finalBillAmount || 0),
  }));

  const expenseRows = expenses.map((e) => ({
    id: String(e.id || ''),
    date: String(e.date || ''),
    vendor: String(e.vendor || ''),
    category: String(e.category || ''),
    amount: Number(e.amount || 0),
    receiptUrl: String(e.receiptUrl || ''),
  }));

  // ABDM-compliant FHIR R4 Bundle
  const exportedAt = new Date().toISOString();
  const abdmFhirBundle = {
    resourceType: 'Bundle',
    id: `medos-abdm-export-${tenantId}-${Date.now()}`,
    type: 'collection',
    timestamp: exportedAt,
    meta: {
      profile: ['https://nrces.in/ndhm/fhir/r4/StructureDefinition/DocumentBundle'],
      tag: [{ system: 'https://medos.in/portability', code: 'ZERO_LOCK_IN_EXPORT' }],
    },
    entry: [
      {
        resource: {
          resourceType: 'Organization',
          id: tenantId,
          name: String(tenant.hospitalName || ''),
          identifier: [
            ...(tenant.hfrFacilityId
              ? [{ system: 'https://facility.abdm.gov.in', value: String(tenant.hfrFacilityId) }]
              : []),
            { system: 'https://gst.gov.in', value: String(tenant.gstin || '') },
          ],
        },
      },
      ...staffList
        .filter((s) => Boolean(s.hprDoctorId))
        .map((s) => ({
          resource: {
            resourceType: 'Practitioner',
            id: String(s.id || ''),
            name: [{ text: String(s.name || '') }],
            identifier: [
              { system: 'https://hpr.abdm.gov.in', value: String(s.hprDoctorId) },
            ],
          },
        })),
      ...tenantPatients.map((p) => ({
        resource: {
          resourceType: 'Patient',
          id: p.uhid,
          name: [{ text: p.name }],
          telecom: [{ system: 'phone', value: p.phone }],
          identifier: [
            { system: 'https://medos.in/uhid', value: p.uhid },
            ...(p.abhaNumber
              ? [{ system: 'https://healthid.abdm.gov.in', value: p.abhaNumber }]
              : []),
            ...(p.abhaAddress
              ? [{ system: 'https://phr.abdm.gov.in', value: p.abhaAddress }]
              : []),
          ],
        },
      })),
      ...labRows.map((l) => ({
        resource: {
          resourceType: 'DiagnosticReport',
          id: l.id,
          status: l.status === 'Published to UHID' ? 'final' : 'preliminary',
          code: { text: l.tests },
          subject: { reference: `Patient/${l.uhid}` },
          conclusion: `WBC: ${l.wbc || 'N/A'}, CRP: ${l.crp || 'N/A'}`,
        },
      })),
    ],
  };

  // Write high-priority immutable audit trail entry BEFORE streaming payload
  await writeAuditEvent({
    tenantId,
    actorUid: req.auth?.uid || 'unknown',
    actorRole: req.auth?.role || 'HOSPITAL_ADMIN',
    method: 'GET',
    path: req.originalUrl,
    action: `FULL_TENANT_EXPORT (${format.toUpperCase()})`,
    statusCode: 200,
  });

  const dateStamp = exportedAt.slice(0, 10);

  if (format === 'json') {
    const archive = {
      exportedAt,
      exportVersion: 'MedOS-Portability-v1',
      tenant: {
        id: tenantId,
        hospitalName: tenant.hospitalName,
        subdomain: tenant.subdomain,
        gstin: tenant.gstin,
        drugLicense: tenant.drugLicense,
        hfrFacilityId: tenant.hfrFacilityId || null,
      },
      counts: {
        patients: tenantPatients.length,
        consultations: decryptedConsultations.length,
        pharmacyOrders: pharmacyRows.length,
        labReports: labRows.length,
        ipdBeds: ipdRows.length,
        discharges: dischargeRows.length,
        billingRecords: billingRows.length,
        expenses: expenseRows.length,
      },
      patients: tenantPatients,
      consultations: decryptedConsultations,
      pharmacyInventory: pharmacyRows,
      labReports: labRows,
      ipdAdmissions: ipdRows,
      discharges: dischargeRows,
      billingInvoices: billingRows,
      expenses: expenseRows,
      abdmFhirBundle,
    };

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="medos_${tenantId}_full_export_${dateStamp}.json"`
    );
    res.send(JSON.stringify(archive, null, 2));
    return;
  }

  const patientsCsv = toCsv(
    ['uhid', 'name', 'phone', 'ageGender', 'relation', 'bloodGroup', 'abhaNumber', 'abhaAddress', 'allergy', 'wardBed', 'assignedDoctor', 'clinicalNotes'],
    tenantPatients
  );

  if (format === 'csv') {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="medos_${tenantId}_patients_export_${dateStamp}.csv"`
    );
    res.send(patientsCsv);
    return;
  }

  // Complete ZIP bundle containing all 7 CSV tables + ABDM FHIR R4 JSON Bundle
  const zipBuffer = createZipBuffer([
    { name: 'patients.csv', content: patientsCsv },
    {
      name: 'consultations.csv',
      content: toCsv(
        ['id', 'uhid', 'doctorName', 'diagnosis', 'medicines', 'labOrders', 'createdAt'],
        decryptedConsultations
      ),
    },
    {
      name: 'pharmacy_inventory.csv',
      content: toCsv(
        ['id', 'orderType', 'uhid', 'patientName', 'medicine', 'schedule', 'batch', 'exp', 'strips', 'looseTabs', 'stockUnits', 'unitStripPrice', 'gstPct', 'dispensed'],
        pharmacyRows
      ),
    },
    {
      name: 'lab_reports.csv',
      content: toCsv(
        ['id', 'uhid', 'patientName', 'location', 'doctor', 'tests', 'priority', 'status', 'wbc', 'crp', 'reportUrl'],
        labRows
      ),
    },
    {
      name: 'ipd_admissions.csv',
      content: toCsv(
        ['bedId', 'wardType', 'status', 'patientName', 'uhid', 'doctor', 'dayCount', 'runningBill', 'nursingNote'],
        ipdRows
      ),
    },
    {
      name: 'billing_invoices.csv',
      content: toCsv(
        ['invoiceType', 'id', 'uhid', 'patientName', 'particulars', 'paymentMode', 'status', 'amount'],
        billingRows
      ),
    },
    {
      name: 'discharges.csv',
      content: toCsv(
        ['dischargeNumber', 'uhid', 'patientName', 'bedId', 'attendingDoctor', 'dischargeDate', 'dischargeType', 'conditionAtDischarge', 'finalDiagnosis', 'hospitalCourse', 'followUpDate', 'finalBillAmount'],
        dischargeRows
      ),
    },
    {
      name: 'expenses.csv',
      content: toCsv(['id', 'date', 'vendor', 'category', 'amount', 'receiptUrl'], expenseRows),
    },
    {
      name: 'abdm_fhir_bundle.json',
      content: JSON.stringify(abdmFhirBundle, null, 2),
    },
  ]);

  res.setHeader('Content-Type', 'application/zip');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="medos_${tenantId}_complete_export_${dateStamp}.zip"`
  );
  res.send(zipBuffer);
});
