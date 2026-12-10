import { useEffect, useState } from 'react';
import { Download, ShieldCheck, Upload } from 'lucide-react';
import { type AuditLogItem, type MigrationJob, medosApi } from '../../services/apiClient';
import type { RbacPermissionRow, StaffMember, WhiteLabelConfig } from '../../types/medos';

interface SettingsMigrationModuleProps {
  activeTenantId: string;
  activeTab: 'migration' | 'rbac' | 'upgrade' | 'branding' | 'print' | 'audit';
  onChangeTab: (tab: 'migration' | 'rbac' | 'upgrade' | 'branding' | 'print' | 'audit') => void;
  whiteLabel: WhiteLabelConfig;
  onUpdateWhiteLabel: (next: WhiteLabelConfig) => void;
  onStaffUpdated: (staff: StaffMember[]) => void;
  onToast: (msg: string) => void;
}

const ROLE_DISPLAY_NAMES: Record<string, string> = {
  HOSPITAL_ADMIN: 'Hospital Admin',
  DOCTOR: 'Doctor',
  RECEPTIONIST: 'Reception',
  PHARMACIST: 'Pharmacist',
  LAB_TECH: 'Lab Technician',
  NURSE: 'Ward Nurse',
  SAAS_SUPER_ADMIN: 'Network Admin',
  SAAS_SUPPORT: 'Support Staff',
  PATIENT: 'Patient',
};

export function SettingsMigrationModule({
  activeTenantId,
  activeTab,
  onChangeTab,
  whiteLabel,
  onUpdateWhiteLabel,
  onStaffUpdated,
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

  // Staff / Doctor creation inline form
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffRole, setStaffRole] = useState('Doctor');
  const [staffPin, setStaffPin] = useState('');
  const [staffHprId, setStaffHprId] = useState('');

  // Full Hospital Data Export state
  const [exportFormat, setExportFormat] = useState<'zip' | 'json' | 'csv'>('zip');
  const [exporting, setExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState<{
    canExport: boolean;
    totalExports: number;
    lastExportedAt: string | null;
    lastExportedBy: string | null;
    lastAction: string | null;
  }>({
    canExport: true,
    totalExports: 0,
    lastExportedAt: null,
    lastExportedBy: null,
    lastAction: null,
  });

  const loadSettingsData = async () => {
    try {
      const [tenantRes, migRes] = await Promise.all([
        medosApi.getTenantDetails(activeTenantId),
        medosApi.getMigrationStatus(),
      ]);
      setRbacMatrix(tenantRes.rbacMatrix);
      const nextStaff = tenantRes.staff || [];
      setStaffList(nextStaff);
      onStaffUpdated(nextStaff);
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

      try {
        const expRes = await medosApi.getTenantExportStatus(activeTenantId);
        setExportStatus(expRes);
      } catch {
        setExportStatus((prev) => ({ ...prev, canExport: false }));
      }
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
      onToast(`Mapped ${res.mappings.length} columns from ${file.name}`);
    } catch {
      // Handled by apiClient
    } finally {
      setMappingBusy(false);
    }
  };

  const handleAdvanceMigration = async () => {
    try {
      const res = await medosApi.processMigrationChunk(500);
      setMigrationJob(res.job);
      onToast(`Imported batch cleanly (${res.job.processedRows.toLocaleString('en-IN')} rows done)`);
    } catch {
      // Handled by apiClient
    }
  };

  const handleTogglePermissionCell = async (
    row: RbacPermissionRow & { id: string },
    field: 'view' | 'create' | 'edit' | 'export'
  ) => {
    const updated = { ...row, [field]: !row[field] };
    try {
      await medosApi.upsertRbacRole(activeTenantId, updated);
      setRbacMatrix((prev) => prev.map((r) => (r.id === row.id ? updated : r)));
      onToast(`Updated permissions for ${row.moduleName}`);
    } catch {
      // Handled by apiClient
    }
  };

  const handleCreateStaff = async () => {
    if (!staffName.trim() || !staffEmail.trim() || staffPin.length < 4) {
      onToast('Enter name, valid email, and a 4+ digit login PIN.');
      return;
    }
    try {
      const res = await medosApi.createStaff(activeTenantId, {
        name: staffName.trim(),
        email: staffEmail.trim(),
        role: staffRole,
        pin: staffPin,
        hprDoctorId: staffRole === 'Doctor' && staffHprId.trim() ? staffHprId.trim() : undefined,
      });
      const updatedStaff = [...staffList, res.staff];
      setStaffList(updatedStaff);
      onStaffUpdated(updatedStaff);
      onToast(
        `Added ${res.staff.name} (${res.staff.role})${
          res.staff.abdmVerified ? ' · ABDM HPR Verified' : ''
        }`
      );
      setStaffName('');
      setStaffEmail('');
      setStaffPin('');
      setStaffHprId('');
    } catch {
      // Handled by apiClient
    }
  };

  const handleFullHospitalExport = async () => {
    setExporting(true);
    try {
      const { blob, filename } = await medosApi.downloadTenantExport(activeTenantId, exportFormat);
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);
      await loadSettingsData();
      onToast(`Downloaded hospital backup (${filename})`);
    } catch {
      // Handled by apiClient
    } finally {
      setExporting(false);
    }
  };

  const handlePlanUpgrade = async (tier: 'clinic' | 'hospital') => {
    try {
      const res = await medosApi.upgradeTenantPlan(activeTenantId, tier);
      setActivePlan(tier);
      onUpdateWhiteLabel(res.tenant);
      onToast(
        tier === 'hospital'
          ? 'Switched to Multispecialty Hospital plan (₹14,999/mo)'
          : 'Switched to Solo Clinic plan (₹2,999/mo)'
      );
    } catch {
      // Handled by apiClient
    }
  };

  const processedRows = migrationJob?.processedRows ?? 0;
  const totalRows = migrationJob?.totalRows ?? 0;
  const pct = totalRows > 0 ? ((processedRows / totalRows) * 100).toFixed(1) : '0.0';

  const tabs: { id: typeof activeTab; label: string }[] = [
    { id: 'rbac', label: 'Staff, Doctors & Permissions' },
    { id: 'branding', label: 'Hospital Profile & ABDM' },
    { id: 'print', label: 'Print Formats & WhatsApp' },
    { id: 'migration', label: 'Import Patient CSV' },
    { id: 'upgrade', label: 'Plan & Modules' },
    { id: 'audit', label: 'Data Export & Activity Log' },
  ];

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h2 className="font-bold text-[20px] sm:text-[24px] leading-tight text-[#0F172A] tracking-tight">
          Hospital Settings, Staff &amp; Data Import
        </h2>
        <p className="text-[13px] sm:text-[14px] text-[#475569] mt-0.5">
          Manage doctors and staff accounts, hospital branding, ABDM details, print formats, CSV imports, and full data backups.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
        {/* Left Settings Nav */}
        <div className="lg:col-span-3 bg-white border border-[#E2E8F0] rounded-lg p-2 flex flex-row lg:flex-col gap-1.5 lg:gap-1 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeTab(tab.id)}
              className={`text-left px-3 py-2 min-h-[40px] lg:min-h-0 rounded font-semibold text-[12px] whitespace-nowrap shrink-0 lg:whitespace-normal transition-colors ${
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
        <div className="lg:col-span-9 flex flex-col gap-5">
          {activeTab === 'migration' && (
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 sm:p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                <div>
                  <h3 className="font-semibold text-[17px] text-[#0F172A]">
                    Import Existing Patient Records (CSV)
                  </h3>
                  <p className="font-mono text-[12px] text-[#64748B] mt-0.5">
                    {migrationJob ? `Active File: ${migrationJob.fileName}` : 'No CSV file uploaded yet'}
                  </p>
                </div>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#F0F9FF] border border-[#BAE6FD] text-[#075985] font-semibold text-[12px] cursor-pointer hover:opacity-90">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{mappingBusy ? 'Reading Columns...' : 'Upload Patient CSV'}</span>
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

              {!migrationJob ? (
                <div className="p-8 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] text-center">
                  <p className="text-[14px] font-semibold text-[#0F172A]">Ready to import your records</p>
                  <p className="text-[12px] text-[#64748B] mt-1">
                    Upload a CSV export from your previous hospital software to map patient names, mobile numbers, and UHIDs automatically.
                  </p>
                </div>
              ) : (
                <>
                  <div className="w-full overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                    <div className="min-w-[640px] border border-[#E2E8F0] rounded-lg overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                            <th className="px-3 py-2.5 text-[11px] font-semibold text-[#475569] uppercase">
                              CSV Column
                            </th>
                            <th className="px-3 py-2.5 text-[11px] font-semibold text-[#475569] uppercase">
                              Mapped Field
                            </th>
                            <th className="px-3 py-2.5 text-[11px] font-semibold text-[#475569] uppercase">
                              Match Confidence
                            </th>
                            <th className="px-3 py-2.5 text-[11px] font-semibold text-[#475569] uppercase text-center">
                              Include
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {migrationJob.mappings.map((m) => (
                            <tr key={m.sourceColumn}>
                              <td className="px-3 py-2.5 font-mono text-[12px]">{m.sourceColumn}</td>
                              <td className="px-3 py-2.5 font-semibold text-[13px] wl-text">{m.targetField}</td>
                              <td className="px-3 py-2.5 font-mono text-[12px] font-semibold text-[#065F46]">
                                {m.confidence}% Match
                              </td>
                              <td className="px-3 py-2.5 text-center">
                                <input type="checkbox" defaultChecked className="rounded accent-[#0F766E]" />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[12px] text-[#0F172A] font-semibold tabular-nums">
                        {processedRows.toLocaleString('en-IN')} / {totalRows.toLocaleString('en-IN')} rows imported
                        {migrationJob.duplicatePhonesMerged > 0
                          ? ` · ${migrationJob.duplicatePhonesMerged} duplicates merged`
                          : ''}
                      </span>
                      <span className="font-mono text-[12px] wl-text font-semibold tabular-nums">{pct}%</span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-[#E2E8F0] overflow-hidden">
                      <div className="h-full wl-bg rounded-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="flex justify-end gap-2 mt-1">
                      <button
                        type="button"
                        disabled={totalRows === 0 || processedRows >= totalRows}
                        onClick={handleAdvanceMigration}
                        className="px-3.5 py-1.5 rounded wl-bg text-white font-semibold text-[12px] disabled:opacity-50"
                      >
                        {totalRows > 0 && processedRows >= totalRows
                          ? 'Import Complete (100%)'
                          : 'Import Next Batch'}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === 'rbac' && (
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                <h3 className="font-semibold text-[17px] text-[#0F172A]">
                  Staff Directory &amp; Role Permissions
                </h3>
                <label className="inline-flex items-center gap-2 px-3 py-1 rounded wl-soft-bg font-semibold text-[12px] wl-text cursor-pointer">
                  <input
                    type="checkbox"
                    checked={strictIsolation}
                    onChange={async (e) => {
                      const next = e.target.checked;
                      setStrictIsolation(next);
                      await medosApi.updateTenantSettings(activeTenantId, { strictDoctorIsolation: next });
                      onToast(
                        next
                          ? 'Doctors will only view their own assigned patients'
                          : 'Doctors can view all hospital patients'
                      );
                    }}
                    className="rounded accent-[#0F766E]"
                  />
                  <span>Restrict Doctors to Assigned Patients</span>
                </label>
              </div>

              {/* Add Staff / Doctor Form */}
              <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end">
                <input
                  type="text"
                  placeholder="Full Name (e.g. Dr. Priya)"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                />
                <input
                  type="email"
                  placeholder="Email"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                />
                <select
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                >
                  <option>Doctor</option>
                  <option>Receptionist</option>
                  <option>Pharmacist</option>
                  <option>Lab Technician</option>
                  <option>Ward Nurse</option>
                  <option>Billing Manager</option>
                  <option>Sub-Admin</option>
                </select>
                <input
                  type="text"
                  placeholder={staffRole === 'Doctor' ? 'HPR ID (Opt)' : 'Doctors only'}
                  disabled={staffRole !== 'Doctor'}
                  value={staffHprId}
                  onChange={(e) => setStaffHprId(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white font-mono text-base sm:text-[11px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5 disabled:bg-[#F1F5F9] disabled:text-[#94A3B8]"
                />
                <input
                  type="password"
                  placeholder="4+ Digit PIN"
                  value={staffPin}
                  onChange={(e) => setStaffPin(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                />
                <button
                  type="button"
                  onClick={handleCreateStaff}
                  className="py-1.5 px-3 min-h-[42px] lg:min-h-0 rounded wl-bg text-white font-semibold text-[12px] whitespace-nowrap"
                >
                  + Add Staff
                </button>
              </div>

              {staffList.length === 0 ? (
                <p className="text-[12px] text-[#64748B] bg-[#F8FAFC] border border-dashed border-[#CBD5E1] rounded p-3 text-center">
                  No staff members added yet. Add your doctors and reception/ward team above so they appear in dropdowns across the workspace.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {staffList.map((st) => (
                    <div
                      key={st.id}
                      className="px-2.5 py-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] flex items-center gap-2 text-[12px]"
                    >
                      <span className="font-semibold text-[#0F172A]">{st.name}</span>
                      <span className="text-[#64748B]">({st.role})</span>
                      {st.hprDoctorId && (
                        <span className="px-1.5 py-0.5 rounded bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] font-mono text-[10px] font-semibold">
                          ABDM Verified · {st.hprDoctorId}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <div className="w-full overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                <div className="min-w-[640px] border border-[#E2E8F0] rounded-lg overflow-hidden">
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
                                onChange={() => void handleTogglePermissionCell(row, field)}
                                className="rounded accent-[#0F766E] cursor-pointer"
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <label className="inline-flex items-center gap-2 font-semibold text-[12px] text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2 rounded w-fit cursor-pointer">
                <input
                  type="checkbox"
                  checked={supportAccess}
                  onChange={async (e) => {
                    const next = e.target.checked;
                    setSupportAccess(next);
                    await medosApi.updateTenantSettings(activeTenantId, { supportAccessGranted: next });
                    onToast(
                      next
                        ? 'Enabled 2-Hour Technical Support Access (Patient details hidden)'
                        : 'Disabled Technical Support Access'
                    );
                  }}
                  className="rounded accent-[#D97706]"
                />
                <span>Allow Temporary Support Access (Settings Only)</span>
              </label>
            </div>
          )}

          {activeTab === 'upgrade' && (
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col gap-4">
              <h3 className="font-semibold text-[17px] text-[#0F172A]">Subscription Plan &amp; Modules</h3>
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
                  <p className="text-[12px] text-[#64748B] mt-1">OPD Queue, Digital Rx, Patient App &amp; WhatsApp</p>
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
                    Includes IPD Ward, Discharge, TPA Billing, Pharmacy POS, Lab &amp; P&amp;L
                  </p>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'branding' && (
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-[17px] text-[#0F172A]">Hospital Profile &amp; ABDM Registry</h3>
                {whiteLabel.hfrFacilityId && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] font-mono text-[11px] font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>HFR Linked: {whiteLabel.hfrFacilityId}</span>
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">Hospital Display Name</label>
                  <input
                    type="text"
                    value={whiteLabel.hospitalName}
                    onChange={(e) => onUpdateWhiteLabel({ ...whiteLabel, hospitalName: e.target.value })}
                    className="w-full rounded border border-[#E2E8F0] text-base sm:text-[13px] min-h-[42px] lg:min-h-0 px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">Portal Subdomain</label>
                  <input
                    type="text"
                    value={whiteLabel.subdomain}
                    onChange={(e) => onUpdateWhiteLabel({ ...whiteLabel, subdomain: e.target.value })}
                    className="w-full rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                    ABDM HFR Facility ID (12-char, Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="IN2910004821"
                    value={whiteLabel.hfrFacilityId || ''}
                    onChange={(e) =>
                      onUpdateWhiteLabel({ ...whiteLabel, hfrFacilityId: e.target.value.toUpperCase() })
                    }
                    className="w-full rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">Primary Theme Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={whiteLabel.primaryColor}
                      onChange={(e) => onUpdateWhiteLabel({ ...whiteLabel, primaryColor: e.target.value })}
                      className="w-10 h-10 sm:h-8 rounded border border-[#E2E8F0] cursor-pointer"
                    />
                    <span className="font-mono text-[12px] text-[#475569]">{whiteLabel.primaryColor}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await medosApi.updateTenantSettings(activeTenantId, {
                      hospitalName: whiteLabel.hospitalName,
                      subdomain: whiteLabel.subdomain,
                      primaryColor: whiteLabel.primaryColor,
                      hfrFacilityId: whiteLabel.hfrFacilityId?.trim() || undefined,
                    });
                    onUpdateWhiteLabel(res.tenant);
                    onToast('Hospital profile & ABDM settings saved');
                  } catch {
                    // Handled by apiClient
                  }
                }}
                className="w-full sm:w-auto sm:self-start px-4 py-2 min-h-[44px] lg:min-h-0 rounded wl-bg text-white font-semibold text-[13px]"
              >
                Save Hospital Profile
              </button>
            </div>
          )}

          {activeTab === 'print' && (
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 sm:p-5 flex flex-col gap-4">
              <h3 className="font-semibold text-[17px] text-[#0F172A]">Print Formats &amp; WhatsApp Alerts</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">Receipt Printer Format</label>
                  <select
                    value={printerFormat}
                    onChange={(e) => setPrinterFormat(e.target.value)}
                    className="w-full rounded border border-[#E2E8F0] bg-white text-base sm:text-[13px] min-h-[42px] lg:min-h-0 px-3 py-1.5"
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
                    <span>Send Queue Turn Alerts &amp; Discharge Summaries on WhatsApp</span>
                  </label>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await medosApi.updateTenantSettings(activeTenantId, { printerFormat, whatsappAlerts });
                  onToast(`Saved print format (${printerFormat}) & WhatsApp settings`);
                }}
                className="w-full sm:w-auto sm:self-start px-4 py-2 min-h-[44px] lg:min-h-0 rounded wl-bg text-white font-semibold text-[13px]"
              >
                Save Print &amp; Alert Settings
              </button>
            </div>
          )}

          {activeTab === 'audit' && (
            <div className="flex flex-col gap-5">
              {/* 1-Click Full Hospital Data Export */}
              <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 sm:p-5 flex flex-col gap-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] pb-3">
                  <div>
                    <h3 className="font-semibold text-[17px] text-[#0F172A]">
                      Download Complete Hospital Backup
                    </h3>
                    <p className="text-[12px] text-[#475569] mt-0.5">
                      Export all hospital records (Patients, Consultations, Pharmacy, Lab, IPD, Billing, Expenses &amp; ABDM Health Bundle) anytime. Available to Hospital Admin.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor="tenant-export-format"
                      className="block text-[11px] font-semibold text-[#475569] mb-1"
                    >
                      Backup Format
                    </label>
                    <select
                      id="tenant-export-format"
                      value={exportFormat}
                      onChange={(e) => setExportFormat(e.target.value as 'zip' | 'json' | 'csv')}
                      className="w-full rounded border border-[#E2E8F0] bg-white text-base sm:text-[13px] min-h-[42px] lg:min-h-0 px-3 py-2"
                    >
                      <option value="zip">Complete ZIP Archive (Spreadsheets + ABDM Health Bundle)</option>
                      <option value="json">Structured JSON Backup</option>
                      <option value="csv">Patients Master Spreadsheet (CSV)</option>
                    </select>
                  </div>

                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => void handleFullHospitalExport()}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] lg:min-h-0 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" aria-hidden="true" />
                    <span>{exporting ? 'Preparing Download...' : 'Download Hospital Backup'}</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded px-3 py-2">
                  <span>
                    Last Backup:{' '}
                    <strong className="font-mono text-[#0F172A]">
                      {exportStatus.lastExportedAt
                        ? new Date(exportStatus.lastExportedAt).toLocaleString()
                        : 'No backup downloaded yet'}
                    </strong>
                  </span>
                  <span className="font-medium">
                    {exportStatus.canExport ? 'Admin Access Ready' : 'Hospital Admin Only'}
                  </span>
                </div>
              </div>

              {/* Hospital Activity Log */}
              <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col gap-3">
                <h3 className="font-semibold text-[17px] text-[#0F172A]">
                  Hospital Activity Log ({auditLogs.length})
                </h3>
                <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-lg">
                  {auditLogs.length === 0 ? (
                    <p className="px-3.5 py-4 text-[12px] text-[#64748B]">
                      Recent staff actions across Registration, Consultation, Pharmacy, Billing, and Discharge will appear here.
                    </p>
                  ) : (
                    auditLogs.map((log) => (
                      <div key={log.id} className="px-3.5 py-2.5 flex flex-wrap justify-between gap-2 text-[12px]">
                        <span className="font-medium text-[#0F172A]">
                          <span className="font-semibold wl-text">
                            {ROLE_DISPLAY_NAMES[log.actorRole] || log.actorRole}
                          </span>{' '}
                          · {log.action.replace(/^(POST|PATCH|PUT|DELETE)\s+\/api\/v1\//, '').replace(/\//g, ' › ')}
                        </span>
                        <span className="font-mono text-[#64748B]">
                          {new Date(log.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
