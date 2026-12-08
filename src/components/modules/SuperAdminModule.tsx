import { useEffect, useState } from 'react';
import { Building2, Check, Plus, ShieldAlert } from 'lucide-react';
import { medosApi } from '../../services/apiClient';
import type { SupportTicket, WhiteLabelConfig } from '../../types/medos';

interface SuperAdminModuleProps {
  whiteLabel: WhiteLabelConfig;
  onUpdateWhiteLabel: (next: WhiteLabelConfig) => void;
  onToast: (msg: string) => void;
}

export function SuperAdminModule({
  whiteLabel,
  onUpdateWhiteLabel,
  onToast,
}: SuperAdminModuleProps) {
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [engName, setEngName] = useState('');
  const [engScope, setEngScope] = useState('Onboarding & Printer Setup');
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [kpis, setKpis] = useState({
    activeHospitals: 0,
    activeClinics: 0,
    pharmaciesAndLabs: 0,
    globalUhids: 0,
    monthlyMrr: 0,
  });
  const [submitting, setSubmitting] = useState(false);

  const loadPlatformData = async () => {
    try {
      const res = await medosApi.getPlatformOverview();
      setKpis(res.kpis);
      setTickets(res.tickets);
    } catch {
      // Handled centrally
    }
  };

  useEffect(() => {
    void loadPlatformData();
  }, []);

  const handleAddEngineer = async () => {
    if (!engName.trim()) {
      onToast('Please enter a support member name.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await medosApi.addSupportTicket(engName.trim(), engScope);
      setTickets((prev) => [res.ticket, ...prev]);
      onToast(`Assigned support request ${res.ticket.id} to ${engName.trim()}`);
      setEngName('');
    } catch {
      // Handled centrally
    } finally {
      setSubmitting(false);
    }
  };

  const handleProvisionEntity = async () => {
    setSubmitting(true);
    try {
      const res = await medosApi.onboardTenant(whiteLabel);
      onUpdateWhiteLabel(res.tenant);
      await loadPlatformData();
      onToast(`Facility created on ${res.tenant.subdomain}!`);
    } catch {
      // Handled centrally
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-bold text-[24px] leading-tight text-[#0F172A] tracking-tight">
            Platform Admin &amp; Hospital Onboarding
          </h2>
          <p className="text-[14px] text-[#475569] mt-0.5">
            Onboard hospitals, clinics, pharmacies, and labs, track subscriptions, and manage support requests.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md wl-bg text-white font-semibold text-[13px] whitespace-nowrap shrink-0 hover:opacity-95 transition-opacity"
        >
          <Building2 className="w-4 h-4" aria-hidden="true" />
          <span>{drawerOpen ? 'Hide Onboarding Panel' : 'Onboard New Facility'}</span>
        </button>
      </div>

      {/* 5-Card Platform KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-stretch">
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">Active Hospitals</p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">{kpis.activeHospitals}</p>
          <p className="text-[12px] text-[#065F46] mt-1">Multispecialty IPD &amp; OPD</p>
        </article>
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">Active Clinics</p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">{kpis.activeClinics}</p>
          <p className="text-[12px] text-[#64748B] mt-1">Solo &amp; Polyclinics</p>
        </article>
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">Pharmacies &amp; Labs</p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">{kpis.pharmaciesAndLabs}</p>
          <p className="text-[12px] text-[#64748B] mt-1">Standalone Centres</p>
        </article>
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">Registered Patients</p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">
            {kpis.globalUhids.toLocaleString('en-IN')}
          </p>
          <p className="text-[12px] wl-text mt-1">Active UHIDs</p>
        </article>
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">Monthly Subscriptions</p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">
            ₹{kpis.monthlyMrr.toLocaleString('en-IN')}
          </p>
          <p className="text-[12px] text-[#64748B] mt-1">Active facility plans</p>
        </article>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Support Queue */}
        <div
          className={`${
            drawerOpen ? 'xl:col-span-7' : 'xl:col-span-12'
          } bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col gap-4`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-semibold text-[18px] text-[#0F172A]">Support Team Queue</h3>
              <p className="text-[12px] text-[#475569]">
                Setup &amp; onboarding assistance only. Patient clinical records and hospital finances remain private.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1 rounded-md">
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Privacy Protected</span>
            </span>
          </div>

          <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
            <div>
              <label htmlFor="new-eng-name" className="block text-[11px] font-semibold text-[#475569] mb-1">
                Support Member Name
              </label>
              <input
                id="new-eng-name"
                type="text"
                value={engName}
                onChange={(e) => setEngName(e.target.value)}
                placeholder="Enter staff name..."
                className="w-full rounded border border-[#E2E8F0] bg-white text-[13px] px-2.5 py-1.5 focus:outline-none focus:border-[#0F766E]"
              />
            </div>
            <div>
              <label htmlFor="new-eng-scope" className="block text-[11px] font-semibold text-[#475569] mb-1">
                Assignment Scope
              </label>
              <select
                id="new-eng-scope"
                value={engScope}
                onChange={(e) => setEngScope(e.target.value)}
                className="w-full rounded border border-[#E2E8F0] bg-white text-[13px] px-2.5 py-1.5 focus:outline-none focus:border-[#0F766E]"
              >
                <option>Onboarding &amp; Printer Setup</option>
                <option>Data Import &amp; Domain Setup</option>
                <option>WhatsApp Alert Setup</option>
              </select>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleAddEngineer}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded wl-bg text-white font-semibold text-[13px] hover:opacity-95 whitespace-nowrap disabled:opacity-50"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Assign Support</span>
            </button>
          </div>

          <div className="overflow-x-auto border border-[#E2E8F0] rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                  <th className="px-3 py-2.5 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Ticket
                  </th>
                  <th className="px-3 py-2.5 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Facility &amp; Request
                  </th>
                  <th className="px-3 py-2.5 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Assigned
                  </th>
                  <th className="px-3 py-2.5 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Access Level
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {tickets.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-[13px] text-[#64748B]">
                      No open support tickets. Assign a support member above to log a new request.
                    </td>
                  </tr>
                ) : (
                  tickets.map((t) => (
                    <tr key={t.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-3 py-3 font-mono text-[12px] wl-text font-medium">{t.id}</td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-[13px] text-[#0F172A]">{t.title}</p>
                        <p className="text-[12px] text-[#64748B]">{t.subtitle}</p>
                      </td>
                      <td className="px-3 py-3 text-[13px] text-[#0F172A] whitespace-nowrap">{t.assigned}</td>
                      <td className="px-3 py-3 text-[12px] font-medium text-[#075985] whitespace-nowrap">
                        Setup Only
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Facility Onboarding Panel */}
        {drawerOpen && (
          <div className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col gap-3.5">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2.5">
              <h3 className="font-semibold text-[18px] text-[#0F172A]">Onboard New Facility</h3>
              <span className="text-[11px] font-semibold wl-text uppercase tracking-wider">Hospital Branding</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Facility Type</label>
                <select
                  value={whiteLabel.entityType}
                  onChange={(e) => onUpdateWhiteLabel({ ...whiteLabel, entityType: e.target.value })}
                  className="w-full rounded border border-[#E2E8F0] bg-white text-[13px] px-3 py-1.5"
                >
                  <option>Multispecialty Hospital (All Modules)</option>
                  <option>Solo Clinic (OPD + EMR + WhatsApp)</option>
                  <option>Standalone Pharmacy (POS + GST)</option>
                  <option>Standalone Lab (Diagnostics)</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Hospital / Clinic Name</label>
                <input
                  type="text"
                  placeholder="Enter hospital name..."
                  value={whiteLabel.hospitalName}
                  onChange={(e) =>
                    onUpdateWhiteLabel({
                      ...whiteLabel,
                      hospitalName: e.target.value,
                    })
                  }
                  className="w-full rounded border border-[#E2E8F0] text-[13px] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Portal Web Address</label>
                <input
                  type="text"
                  placeholder="myhospital.medos.in"
                  value={whiteLabel.subdomain}
                  onChange={(e) => onUpdateWhiteLabel({ ...whiteLabel, subdomain: e.target.value })}
                  className="w-full rounded border border-[#E2E8F0] font-mono text-[12px] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">GSTIN</label>
                <input
                  type="text"
                  placeholder="e.g. 29AABCC4821M1Z5"
                  value={whiteLabel.gstin}
                  onChange={(e) => onUpdateWhiteLabel({ ...whiteLabel, gstin: e.target.value })}
                  className="w-full rounded border border-[#E2E8F0] font-mono text-[12px] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Drug License #</label>
                <input
                  type="text"
                  placeholder="e.g. KA-BLR-2026-001"
                  value={whiteLabel.drugLicense}
                  onChange={(e) => onUpdateWhiteLabel({ ...whiteLabel, drugLicense: e.target.value })}
                  className="w-full rounded border border-[#E2E8F0] font-mono text-[12px] px-3 py-1.5"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                  ABDM HFR Facility ID (Optional)
                </label>
                <input
                  type="text"
                  placeholder="12-character HFR ID"
                  value={whiteLabel.hfrFacilityId || ''}
                  onChange={(e) =>
                    onUpdateWhiteLabel({ ...whiteLabel, hfrFacilityId: e.target.value.toUpperCase() })
                  }
                  className="w-full rounded border border-[#E2E8F0] font-mono text-[12px] px-3 py-1.5"
                />
              </div>
              <div className="flex items-center gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">Brand Color</label>
                  <input
                    type="color"
                    value={whiteLabel.primaryColor}
                    onChange={(e) => onUpdateWhiteLabel({ ...whiteLabel, primaryColor: e.target.value })}
                    className="w-10 h-8 rounded border border-[#E2E8F0] cursor-pointer"
                  />
                </div>
                <div className="flex-1">
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">Logo / Stamp</label>
                  <div className="flex items-center justify-center gap-1 py-1 px-2 rounded border border-dashed border-[#CBD5E1] text-[12px] font-medium text-[#065F46]">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Ready</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <label className="flex items-center gap-2 text-[12px] text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={whiteLabel.features.familyUhid}
                  onChange={(e) =>
                    onUpdateWhiteLabel({
                      ...whiteLabel,
                      features: { ...whiteLabel.features, familyUhid: e.target.checked },
                    })
                  }
                  className="rounded accent-[#0F766E]"
                />
                <span>Family UHID Hub</span>
              </label>
              <label className="flex items-center gap-2 text-[12px] text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={whiteLabel.features.queueAlerts}
                  onChange={(e) =>
                    onUpdateWhiteLabel({
                      ...whiteLabel,
                      features: { ...whiteLabel.features, queueAlerts: e.target.checked },
                    })
                  }
                  className="rounded accent-[#0F766E]"
                />
                <span>1-Hr Queue Alerts</span>
              </label>
              <label className="flex items-center gap-2 text-[12px] text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={whiteLabel.features.aiPaperOcr}
                  onChange={(e) =>
                    onUpdateWhiteLabel({
                      ...whiteLabel,
                      features: { ...whiteLabel.features, aiPaperOcr: e.target.checked },
                    })
                  }
                  className="rounded accent-[#0F766E]"
                />
                <span>Handwritten Rx Scan</span>
              </label>
              <label className="flex items-center gap-2 text-[12px] text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={whiteLabel.features.ipdTpaBilling}
                  onChange={(e) =>
                    onUpdateWhiteLabel({
                      ...whiteLabel,
                      features: { ...whiteLabel.features, ipdTpaBilling: e.target.checked },
                    })
                  }
                  className="rounded accent-[#0F766E]"
                />
                <span>IPD &amp; TPA Billing</span>
              </label>
            </div>

            <button
              type="button"
              disabled={submitting}
              onClick={handleProvisionEntity}
              className="w-full py-2.5 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95 transition-opacity disabled:opacity-50"
            >
              Create Facility
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
