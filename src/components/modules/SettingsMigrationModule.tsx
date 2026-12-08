import { useEffect, useState } from 'react';
import { Upload } from 'lucide-react';
import { type AuditLogItem, type MigrationJob, medosApi } from '../../services/apiClient';
import type { RbacPermissionRow, WhiteLabelConfig } from '../../types/medos';

interface SettingsMigrationModuleProps {
  activeTab: 'migration' | 'rbac' | 'upgrade' | 'branding' | 'print' | 'audit';
  onChangeTab: (tab: 'migration' | 'rbac' | 'upgrade' | 'branding' | 'print' | 'audit') => void;
  whiteLabel: WhiteLabelConfig;
  onUpdateWhiteLabel: (next: WhiteLabelConfig) => void;
  onToast: (msg: string) => void;
}

export function SettingsMigrationModule({
  activeTab,
  onChangeTab,
  whiteLabel,
  onUpdateWhiteLabel,
  onToast,
}: SettingsMigrationModuleProps) {
  const [migrationJob, setMigrationJob] = useState<MigrationJob | null>(null);
  const [rbacMatrix, setRbacMatrix] = useState<Array<RbacPermissionRow & { id: string }>>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [strictIsolation, setStrictIsolation] = useState(true);
  const [supportAccess, setSupportAccess] = useState(false);
  const [activePlan, setActivePlan] = useState<'clinic' | 'hospital'>('hospital');
  const [printerFormat, setPrinterFormat] = useState('80mm Thermal POS');
  const [whatsappAlerts, setWhatsappAlerts] = useState(true);
  const [mappingBusy, setMappingBusy] = useState(false);

  // Sub-Admin creation inline form
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState('Sub-Admin');
  const [staffPin, setStaffPin] = useState('');

  const loadSettingsData = async () => {
    try {
      const [tenantRes, migRes] = await Promise.all([
        medosApi.getTenantDetails('citycare'),
        medosApi.getMigrationStatus(),
      ]);
      setRbacMatrix(tenantRes.rbacMatrix);
      setAuditLogs(tenantRes.auditLogs);
      if (tenantRes.tenant.planTier) setActivePlan(tenantRes.tenant.planTier);
      if (tenantRes.tenant.printerFormat) setPrinterFormat(tenantRes.tenant.printerFormat);
      if (typeof tenantRes.tenant.whatsappAlerts === 'boolean') {
        setWhatsappAlerts(tenantRes.tenant.whatsappAlerts);
      }
      if (typeof tenantRes.tenant.strictDoctorIsolation === 'boolean') {
        setStrictIsolation(tenantRes.tenant.strictDoctorIsolation);
      }
      if (typeof tenantRes.tenant.supportAccessGranted === 'boolean') {
        setSupportAccess(tenantRes.tenant.supportAccessGranted);
      }
      setMigrationJob(migRes.job);
    } catch {
      // Handled by apiClient
    }
  };

  useEffect(() => {
    void loadSettingsData();
  }, [activeTab]);

  const handleCsvUpload = async (file: File) => {
    setMappingBusy(true);
    try {
      const res = await medosApi.mapMigrationColumns(file);
      setMigrationJob(res.job);
      onToast(`Gemini AI mapped ${res.mappings.length} CSV columns from ${file.name}`);
    } catch {
      // Handled by apiClient
    } finally {
      setMappingBusy(false);
    }
  };

  const handleAdvanceMigration = async () => {
    try {
      const res = await medosApi.processMigrationChunk(15000);
      setMigrationJob(res.job);
      onToast(
        `Chunked BulkWriter processed batch (${res.duplicatesMergedInChunk} duplicate phones merged)`
      );
    } catch {
      // Handled by apiClient
    }
  };

  const handleToggleRbacCell = async (
    row: RbacPermissionRow & { id: string },
    field: 'view' | 'create' | 'edit' | 'export'
  ) => {
    const updated = { ...row, [field]: !row[field] };
    try {
      await medosApi.upsertRbacRole('citycare', updated);
      setRbacMatrix((prev) => prev.map((r) => (r.id === row.id ? updated : r)));
      onToast(`Updated RBAC permission for ${row.moduleName}`);
    } catch {
      // Handled by apiClient
    }
  };

  const handleCreateSubAdmin = async () => {
    if (!staffName.trim() || !staffEmail.trim() || staffPin.length < 4) {
      onToast('Enter name, valid email, and 4+ digit staff PIN.');
      return;
    }
    try {
      const res = await medosApi.createStaff('citycare', {
        name: staffName.trim(),
        email: staffEmail.trim(),
        role: staffRole,
        pin: staffPin,
      });
      onToast(`Provisioned ${res.staff.name} (${res.staff.role}) with Argon2id hashed PIN`);
      setStaffName('');
      setStaffEmail('');
      setStaffPin('');
    } catch {
      // Handled by apiClient
    }
  };

  const handlePlanUpgrade = async (tier: 'clinic' | 'hospital') => {
    try {
      const res = await medosApi.upgradeTenantPlan('citycare', tier);
      setActivePlan(tier);
      onUpdateWhiteLabel(res.tenant);
      onToast(
        tier === 'hospital'
          ? 'Upgraded to Multispecialty Hospital (₹14,999/mo · Zero-Data-Loss Verified)'
          : 'Switched plan to Solo Clinic (₹2,999/mo)'
      );
    } catch {
      // Handled by apiClient
    }
  };

  const processedRows = migrationJob?.processedRows ?? 45000;
  const totalRows = migrationJob?.totalRows ?? 120000;
  const pct = ((processedRows / Math.max(1, totalRows)) * 100).toFixed(1);

  const tabs: { id: typeof activeTab; label: string }[] = [
    { id: 'migration', label: 'AI Legacy Data Migration' },
    { id: 'rbac', label: 'Sub-Admins & Custom RBAC' },
    { id: 'upgrade', label: 'Module & Plan Upgrade' },
    { id: 'branding', label: 'White-Label Branding' },
    { id: 'print', label: 'Print Formats & WhatsApp' },
    { id: 'audit', label: 'Security & Audit Logs' },
  ];

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h2 className="font-bold text-[24px] leading-tight text-[#0F172A] tracking-tight">
          Hospital Settings, RBAC, Plan Upgrade &amp; AI Legacy Data Migration
        </h2>
        <p className="text-[14px] text-[#475569] mt-0.5">
          Configure white-label branding, custom RBAC matrices, Clinic-to-Hospital plan upgrades, and AI Excel/CSV
          migration.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Settings Nav */}
        <div className="xl:col-span-3 bg-white border border-[#E2E8F0] rounded-lg p-2 flex flex-col gap-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`text-left px-3 py-2 rounded font-semibold text-[12px] transition-colors ${
                activeTab === tab.id
                  ? 'wl-soft-bg wl-text'
                  : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Right Split Content */}
        <div className="xl:col-span-9 flex flex-col gap-5">
          {activeTab === 'migration' && (
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                <div>
                  <h3 className="font-semibold text-[17px] text-[#0F172A]">
                    AI Legacy Data Migration (Excel / CSV Smart Mapper)
                  </h3>
                  <p className="font-mono text-[12px] wl-text mt-0.5">
                    File: {migrationJob?.fileName || 'old_hospital_patients_120k.xlsx'}
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#F0F9FF] border border-[#BAE6FD] text-[#075985] font-semibold text-[12px] cursor-pointer hover:opacity-90">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{mappingBusy ? 'Gemini Mapping...' : 'Upload CSV for Gemini Mapping'}</span>
                  <input
                    type="file"
                    accept=".csv"
                    className="hidden"
                    disabled={mappingBusy}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleCsvUpload(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <div className="overflow-x-auto border border-[#E2E8F0] rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                      <th className="px-3 py-2.5 text-[11px] font-semibold text-[#475569] uppercase">
                        Legacy CSV Column
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold text-[#475569] uppercase">
                        MedOS Target Field
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold text-[#475569] uppercase">
                        AI Match Confidence
                      </th>
                      <th className="px-3 py-2.5 text-[11px] font-semibold text-[#475569] uppercase text-center">
                        Confirm
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {(migrationJob?.mappings || []).map((m) => (
                      <tr key={m.sourceColumn}>
                        <td className="px-3 py-2.5 font-mono text-[12px]">{m.sourceColumn}</td>
                        <td className="px-3 py-2.5 font-semibold text-[13px] wl-text">{m.targetField}</td>
                        <td className="px-3 py-2.5 font-mono text-[12px] font-semibold text-[#065F46]">
                          {m.confidence}% AI Match
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <input type="checkbox" defaultChecked className="rounded accent-[#0F766E]" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[12px] text-[#0F172A] font-semibold tabular-nums">
                    {processedRows.toLocaleString('en-IN')} / {totalRows.toLocaleString('en-IN')} rows processed in
                    500-row batches | {migrationJob?.duplicatePhonesMerged ?? 180} duplicate phones merged | Hot/Cold
                    Archive tiered
                  </span>
                  <span className="font-mono text-[12px] wl-text font-semibold tabular-nums">{pct}%</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-[#E2E8F0] overflow-hidden">
                  <div className="h-full wl-bg rounded-full transition-all" style={{ width: `${pct}%` }} />
                </div>
                <div className="flex justify-end gap-2 mt-1">
                  <button
                    type="button"
                    disabled={processedRows >= totalRows}
                    onClick={handleAdvanceMigration}
                    className="px-3.5 py-1.5 rounded wl-bg text-white font-semibold text-[12px] disabled:opacity-50"
                  >
                    {processedRows >= totalRows ? 'Migration Complete (100%)' : 'Process Next 15,000 Rows'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'rbac' && (
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                <h3 className="font-semibold text-[17px] text-[#0F172A]">
                  Unlimited Sub-Admins &amp; Custom RBAC Matrix
                </h3>
                <label className="inline-flex items-center gap-2 px-3 py-1 rounded wl-soft-bg font-semibold text-[12px] wl-text cursor-pointer">
                  <input
                    type="checkbox"
                    checked={strictIsolation}
                    onChange={async (e) => {
                      const next = e.target.checked;
                      setStrictIsolation(next);
                      await medosApi.updateTenantSettings('citycare', { strictDoctorIsolation: next });
                      onToast(
                        next ? 'Strict Doctor Isolation enabled' : 'Strict Doctor Isolation disabled'
                      );
                    }}
                    className="rounded accent-[#0F766E]"
                  />
                  <span>Strict Doctor Isolation</span>
                </label>
              </div>

              {/* Add Sub-Admin / Staff Form */}
              <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
                <input
                  type="text"
                  placeholder="Sub-Admin Name"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white text-[12px] px-2.5 py-1.5"
                />
                <input
                  type="email"
                  placeholder="Email"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white text-[12px] px-2.5 py-1.5"
                />
                <select
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white text-[12px] px-2.5 py-1.5"
                >
                  <option>Sub-Admin</option>
                  <option>Billing Manager</option>
                  <option>Nursing Supervisor</option>
                </select>
                <input
                  type="password"
                  placeholder="Staff PIN (4+ digits)"
                  value={staffPin}
                  onChange={(e) => setStaffPin(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white font-mono text-[12px] px-2.5 py-1.5"
                />
                <button
                  type="button"
                  onClick={handleCreateSubAdmin}
                  className="py-1.5 px-3 rounded wl-bg text-white font-semibold text-[12px] whitespace-nowrap"
                >
                  + Provision Staff
                </button>
              </div>

              <div className="overflow-x-auto border border-[#E2E8F0] rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                      <th className="px-3 py-2 text-[11px] font-semibold text-[#475569] uppercase">Module</th>
                      <th className="px-3 py-2 text-center text-[11px] font-semibold text-[#475569] uppercase">View</th>
                      <th className="px-3 py-2 text-center text-[11px] font-semibold text-[#475569] uppercase">
                        Create
                      </th>
                      <th className="px-3 py-2 text-center text-[11px] font-semibold text-[#475569] uppercase">Edit</th>
                      <th className="px-3 py-2 text-center text-[11px] font-semibold text-[#475569] uppercase">
                        Export
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {rbacMatrix.map((row) => (
                      <tr key={row.id}>
                        <td className="px-3 py-2.5 font-semibold text-[13px] text-[#0F172A]">{row.moduleName}</td>
                        {(['view', 'create', 'edit', 'export'] as const).map((field) => (
                          <td key={field} className="px-3 py-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={row[field]}
                              onChange={() => void handleToggleRbacCell(row, field)}
                              className="rounded accent-[#0F766E] cursor-pointer"
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <label className="inline-flex items-center gap-2 font-semibold text-[12px] text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 rounded w-fit cursor-pointer">
                <input
                  type="checkbox"
                  checked={supportAccess}
                  onChange={async (e) => {
                    const next = e.target.checked;
                    setSupportAccess(next);
                    await medosApi.updateTenantSettings('citycare', { supportAccessGranted: next });
                    onToast(
                      next
                        ? 'Granted 2-Hour Scoped SaaS Support Access (PII Masked)'
                        : 'Revoked SaaS Support Access'
                    );
                  }}
                  className="rounded accent-[#D97706]"
                />
                <span>Grant 2-Hour SaaS Support Access (Config Only)</span>
              </label>
            </div>
          )}

          {activeTab === 'upgrade' && (
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col gap-4">
              <h3 className="font-semibold text-[17px] text-[#0F172A]">
                Module &amp; Plan Upgrade (Clinic -&gt; Hospital Switcher)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => void handlePlanUpgrade('clinic')}
                  className={`text-left p-4 rounded-lg border transition-colors ${
                    activePlan === 'clinic'
                      ? 'border-2 wl-border wl-soft-bg'
                      : 'border-[#E2E8F0] bg-[#F8FAFC]'
                  }`}
                >
                  <p className="font-semibold text-[15px] text-[#0F172A]">
                    Solo Clinic Plan {activePlan === 'clinic' ? '(Active)' : ''}
                  </p>
                  <p className="font-mono text-[18px] font-bold text-[#475569] mt-1 tabular-nums">₹2,999 / mo</p>
                  <p className="text-[12px] text-[#64748B] mt-1">OPD, Family UHID, AI OCR, WhatsApp</p>
                </button>
                <button
                  type="button"
                  onClick={() => void handlePlanUpgrade('hospital')}
                  className={`text-left p-4 rounded-lg border transition-colors ${
                    activePlan === 'hospital'
                      ? 'border-2 wl-border wl-soft-bg'
                      : 'border-[#E2E8F0] bg-[#F8FAFC]'
                  }`}
                >
                  <p className="font-semibold text-[15px] wl-text">
                    Multispecialty Hospital {activePlan === 'hospital' ? '(Active)' : ''}
                  </p>
                  <p className="font-mono text-[18px] font-bold text-[#0F172A] mt-1 tabular-nums">₹14,999 / mo</p>
                  <p className="text-[12px] text-[#475569] mt-1">
                    Adds IPD Ward, TPA Billing, Pharmacy POS, Lab &amp; P&amp;L
                  </p>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'branding' && (
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col gap-4">
              <h3 className="font-semibold text-[17px] text-[#0F172A]">White-Label Branding</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">Hospital Display Name</label>
                  <input
                    type="text"
                    value={whiteLabel.hospitalName}
                    onChange={(e) => onUpdateWhiteLabel({ ...whiteLabel, hospitalName: e.target.value })}
                    className="w-full rounded border border-[#E2E8F0] text-[13px] px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">Custom Subdomain</label>
                  <input
                    type="text"
                    value={whiteLabel.subdomain}
                    onChange={(e) => onUpdateWhiteLabel({ ...whiteLabel, subdomain: e.target.value })}
                    className="w-full rounded border border-[#E2E8F0] font-mono text-[12px] px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">Primary Brand Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={whiteLabel.primaryColor}
                      onChange={(e) => onUpdateWhiteLabel({ ...whiteLabel, primaryColor: e.target.value })}
                      className="w-10 h-8 rounded border border-[#E2E8F0] cursor-pointer"
                    />
                    <span className="font-mono text-[12px] text-[#475569]">{whiteLabel.primaryColor}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await medosApi.updateTenantSettings('citycare', {
                    hospitalName: whiteLabel.hospitalName,
                    subdomain: whiteLabel.subdomain,
                    primaryColor: whiteLabel.primaryColor,
                  });
                  onToast('White-label branding saved to Firestore');
                }}
                className="self-start px-4 py-2 rounded wl-bg text-white font-semibold text-[13px]"
              >
                Save Branding
              </button>
            </div>
          )}

          {activeTab === 'print' && (
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col gap-4">
              <h3 className="font-semibold text-[17px] text-[#0F172A]">Print Formats &amp; WhatsApp Automation</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">Thermal Printer Format</label>
                  <select
                    value={printerFormat}
                    onChange={(e) => setPrinterFormat(e.target.value)}
                    className="w-full rounded border border-[#E2E8F0] bg-white text-[13px] px-3 py-1.5"
                  >
                    <option>80mm Thermal POS</option>
                    <option>58mm Compact Receipt</option>
                    <option>A4 GST Letterhead</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <label className="inline-flex items-center gap-2 text-[13px] font-medium text-[#0F172A]">
                    <input
                      type="checkbox"
                      checked={whatsappAlerts}
                      onChange={(e) => setWhatsappAlerts(e.target.checked)}
                      className="rounded accent-[#0F766E]"
                    />
                    <span>Auto-send 1-Hour Queue &amp; Discharge PDFs on WhatsApp</span>
                  </label>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await medosApi.updateTenantSettings('citycare', { printerFormat, whatsappAlerts });
                  onToast(`Saved print config (${printerFormat}) & WhatsApp rules`);
                }}
                className="self-start px-4 py-2 rounded wl-bg text-white font-semibold text-[13px]"
              >
                Save Print &amp; Messaging Config
              </button>
            </div>
          )}

          {activeTab === 'audit' && (
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col gap-3">
              <h3 className="font-semibold text-[17px] text-[#0F172A]">
                Immutable Security &amp; Audit Logs ({auditLogs.length})
              </h3>
              <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-lg">
                {auditLogs.length === 0 ? (
                  <p className="px-3.5 py-4 text-[12px] text-[#64748B]">
                    Perform any mutation across the workspace to see live chained audit log records here.
                  </p>
                ) : (
                  auditLogs.map((log) => (
                    <div key={log.id} className="px-3.5 py-2.5 flex flex-wrap justify-between gap-2 text-[12px]">
                      <span className="font-medium text-[#0F172A]">
                        <span className="font-mono wl-text">{log.actorRole}</span> · {log.action} (HTTP{' '}
                        {log.statusCode})
                      </span>
                      <span className="font-mono text-[#64748B]">
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
