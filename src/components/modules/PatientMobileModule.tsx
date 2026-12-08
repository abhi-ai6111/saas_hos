import { useEffect, useState } from 'react';
import { BellRing, Camera, RefreshCw } from 'lucide-react';
import { type HydratedPatient, medosApi } from '../../services/apiClient';
import type { FamilyMember } from '../../types/medos';

interface PatientMobileModuleProps {
  familyMembers: FamilyMember[];
  runningToken: number;
  onToast: (msg: string) => void;
}

export function PatientMobileModule({
  familyMembers,
  runningToken,
  onToast,
}: PatientMobileModuleProps) {
  const [selectedUhid, setSelectedUhid] = useState<string>(
    familyMembers[1]?.uhid || familyMembers[0]?.uhid || 'MED-2026-00102'
  );
  const [vaultPatient, setVaultPatient] = useState<HydratedPatient | null>(null);
  const [timelineFilter, setTimelineFilter] = useState<'All' | 'Rx' | 'Pharmacy' | 'Lab PDFs'>('All');
  const [otpCode, setOtpCode] = useState('482 910');
  const [uploading, setUploading] = useState(false);

  const loadVault = async (uhid: string) => {
    try {
      const res = await medosApi.getPatientVault(uhid);
      setVaultPatient(res.patient);
    } catch {
      // Handled by apiClient
    }
  };

  useEffect(() => {
    if (selectedUhid) {
      void loadVault(selectedUhid);
    }
  }, [selectedUhid]);

  const activeMobileMember =
    vaultPatient ||
    familyMembers.find((m) => m.uhid === selectedUhid) ||
    familyMembers[0];

  const timelineItems = vaultPatient?.timeline || [];
  const visibleTimeline = timelineItems.filter((item) =>
    timelineFilter === 'All' ? true : item.category === timelineFilter
  );
  const consents = vaultPatient?.consents || [];

  const handleUploadOldPaper = async (file?: File) => {
    if (!activeMobileMember) return;
    setUploading(true);
    try {
      await medosApi.uploadPaperRecord(
        activeMobileMember.uhid,
        file,
        file ? file.name : '2024 Old Cardiology Rx'
      );
      await loadVault(activeMobileMember.uhid);
      onToast('Old paper record uploaded & synced to Unified Health Timeline!');
    } catch {
      // Handled by apiClient
    } finally {
      setUploading(false);
    }
  };

  const handleRefreshOtp = async () => {
    if (!activeMobileMember) return;
    try {
      const res = await medosApi.requestPatientOtp(activeMobileMember.uhid);
      if (res.devOtpPreview) {
        setOtpCode(res.devOtpPreview);
      }
      onToast(`Refreshed Argon2id-hashed Doctor Access OTP via ${res.provider}`);
    } catch {
      // Handled by apiClient
    }
  };

  const handleToggleConsent = async (consentId: string, hospital: string, wasActive: boolean) => {
    if (!activeMobileMember) return;
    try {
      const res = await medosApi.togglePatientConsent(activeMobileMember.uhid, consentId);
      setVaultPatient((prev) => (prev ? { ...prev, consents: res.consents } : prev));
      onToast(
        wasActive ? `Revoked ${hospital} vault access` : `Restored ${hospital} vault access`
      );
    } catch {
      // Handled by apiClient
    }
  };

  const estMinutes = Math.max(8, (18 - runningToken) * 8);

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h2 className="font-bold text-[24px] leading-tight text-[#0F172A] tracking-tight">
          Patient Mobile App Companion (Family Vault &amp; Live Queue)
        </h2>
        <p className="text-[14px] text-[#475569] mt-0.5">
          3 side-by-side responsive mobile viewports for Family Health Cards, Live Token Tracker, Old Paper AI OCR, and
          OTP Consent.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 items-stretch">
        {/* Screen 1: Family Health Cards & Live Queue Tracker */}
        <div className="bg-white border-2 border-[#0F172A] rounded-xl p-4 flex flex-col gap-3 max-w-sm mx-auto w-full">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
            <span className="font-semibold text-[12px] wl-text">MedOS Family Pass</span>
            <span className="font-mono text-[11px] text-[#64748B]">+91 98765 43210</span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {familyMembers.slice(0, 3).map((m) => {
              const selected = m.uhid === activeMobileMember?.uhid;
              return (
                <button
                  key={m.uhid}
                  type="button"
                  onClick={() => {
                    setSelectedUhid(m.uhid);
                    onToast(`Switched Mobile Pass to ${m.name} (${m.uhid})`);
                  }}
                  className={`p-1.5 rounded border font-semibold text-[11px] truncate transition-colors ${
                    selected
                      ? 'wl-border wl-soft-bg wl-text'
                      : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]'
                  }`}
                >
                  {m.shortName}
                </button>
              );
            })}
          </div>

          {activeMobileMember && (
            <div className="p-3.5 rounded-lg wl-bg text-white flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold opacity-90">
                  Individual UHID · {activeMobileMember.bloodGroup}
                </p>
                <p className="font-semibold text-[15px] mt-0.5">{activeMobileMember.name}</p>
                <p className="font-mono text-[11px] mt-0.5">{activeMobileMember.uhid}</p>
              </div>
              <svg
                width="48"
                height="48"
                viewBox="0 0 64 64"
                className="bg-white rounded p-1 shrink-0"
                aria-label="QR Code"
              >
                <rect x="4" y="4" width="18" height="18" fill="#0F172A" />
                <rect x="42" y="4" width="18" height="18" fill="#0F172A" />
                <rect x="4" y="42" width="18" height="18" fill="#0F172A" />
                <rect x="28" y="28" width="12" height="12" fill="#0F766E" />
              </svg>
            </div>
          )}

          <div className="p-3 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-semibold text-[#065F46]">Live Hospital Queue · CityCare</p>
              <p className="font-mono text-[11px] text-[#065F46] font-semibold mt-0.5 tabular-nums">
                Token #{runningToken} Running | Your Token #18 in ~{estMinutes} mins
              </p>
            </div>
            <BellRing className="w-4 h-4 text-[#065F46] shrink-0" aria-hidden="true" />
          </div>
        </div>

        {/* Screen 2: Unified Timeline & Old Paper Records Uploader */}
        <div className="bg-white border-2 border-[#0F172A] rounded-xl p-4 flex flex-col gap-3 max-w-sm mx-auto w-full">
          <div className="border-b border-[#E2E8F0] pb-2">
            <p className="font-semibold text-[15px] text-[#0F172A]">Unified Health Timeline</p>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {(['All', 'Rx', 'Pharmacy', 'Lab PDFs'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setTimelineFilter(tab)}
                  className={`px-2.5 py-0.5 rounded font-semibold text-[11px] whitespace-nowrap transition-colors ${
                    timelineFilter === tab
                      ? 'wl-bg text-white'
                      : 'bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <label className="w-full py-2 px-3 rounded wl-soft-bg border wl-border wl-text font-semibold text-[11px] flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer">
            <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {uploading ? 'Uploading & Scanning...' : '+ Upload Old Paper Rx / Reports (AI OCR)'}
            </span>
            <input
              type="file"
              accept="image/*,.pdf"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadOldPaper(f);
                e.target.value = '';
              }}
            />
          </label>

          <div className="flex flex-col gap-2">
            {visibleTimeline.map((item) => (
              <div key={item.id} className="p-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
                <p className="text-[11px] font-semibold wl-text">{item.dateLabel}</p>
                <p className="font-semibold text-[13px] text-[#0F172A] mt-0.5">{item.title}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Screen 3: Consent & OTP Access Control */}
        <div className="bg-white border-2 border-[#0F172A] rounded-xl p-4 flex flex-col gap-3 max-w-sm mx-auto w-full">
          <div className="border-b border-[#E2E8F0] pb-2">
            <p className="font-semibold text-[15px] text-[#0F172A]">Consent &amp; OTP Access Control</p>
            <p className="text-[12px] text-[#64748B]">Share family member vault securely</p>
          </div>

          <div className="p-4 rounded-lg wl-soft-bg border wl-border text-center flex flex-col gap-1">
            <span className="text-[11px] font-semibold wl-text uppercase tracking-wider">
              6-Digit Doctor Access OTP
            </span>
            <p className="font-mono text-[28px] font-bold text-[#0F172A] tracking-widest tabular-nums">{otpCode}</p>
            <button
              type="button"
              onClick={handleRefreshOtp}
              className="inline-flex items-center justify-center gap-1 text-[12px] font-semibold wl-text mt-1 hover:underline"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh OTP</span>
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {consents.map((c) => (
              <div
                key={c.id}
                className="p-2.5 rounded border border-[#E2E8F0] flex items-center justify-between gap-2"
              >
                <div>
                  <p className="font-semibold text-[12px] text-[#0F172A]">{c.hospital}</p>
                  <p className="text-[11px] text-[#64748B]">
                    {c.active ? c.scope : 'Access Revoked'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleConsent(c.id, c.hospital, c.active)}
                  className={`px-2.5 py-1 rounded font-semibold text-[11px] whitespace-nowrap ${
                    c.active
                      ? 'bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]'
                      : 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
                  }`}
                >
                  {c.active ? 'Revoke' : 'Grant'}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
