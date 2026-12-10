import { useEffect, useState } from 'react';
import { BellRing, Camera, RefreshCw } from 'lucide-react';
import { type HydratedPatient, medosApi } from '../../services/apiClient';
import type { FamilyMember } from '../../types/medos';

interface PatientMobileModuleProps {
  hospitalName: string;
  familyMembers: FamilyMember[];
  runningToken: number;
  onToast: (msg: string) => void;
}

export function PatientMobileModule({
  hospitalName,
  familyMembers,
  runningToken,
  onToast,
}: PatientMobileModuleProps) {
  const [selectedUhid, setSelectedUhid] = useState<string>(familyMembers[0]?.uhid || '');
  const [vaultPatient, setVaultPatient] = useState<HydratedPatient | null>(null);
  const [timelineFilter, setTimelineFilter] = useState<'All' | 'Rx' | 'Pharmacy' | 'Lab PDFs'>('All');
  const [otpCode, setOtpCode] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [abhaNumberInput, setAbhaNumberInput] = useState('');
  const [abhaAddressInput, setAbhaAddressInput] = useState('');
  const [savingAbha, setSavingAbha] = useState(false);
  const [mobileScreen, setMobileScreen] = useState<'cards' | 'timeline' | 'otp'>('cards');

  useEffect(() => {
    if (familyMembers.length > 0 && !familyMembers.some((m) => m.uhid === selectedUhid)) {
      setSelectedUhid(familyMembers[0].uhid);
    } else if (familyMembers.length === 0) {
      setSelectedUhid('');
      setVaultPatient(null);
    }
  }, [familyMembers]);

  const loadVault = async (uhid: string) => {
    try {
      const res = await medosApi.getPatientVault(uhid);
      setVaultPatient(res.patient);
      setAbhaNumberInput(res.patient.abhaNumber || '');
      setAbhaAddressInput(res.patient.abhaAddress || '');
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
    familyMembers[0] ||
    null;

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
        file ? file.name : 'Uploaded Health Record'
      );
      await loadVault(activeMobileMember.uhid);
      onToast('Record uploaded to patient health timeline!');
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
      onToast(`Generated new 6-digit doctor access OTP for ${activeMobileMember.name}`);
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
        wasActive ? `Revoked ${hospital} access` : `Restored ${hospital} access`
      );
    } catch {
      // Handled by apiClient
    }
  };

  const handleSaveAbha = async () => {
    if (!activeMobileMember) return;
    if (!abhaNumberInput.trim() && !abhaAddressInput.trim()) {
      onToast('Enter a 14-digit ABHA Number or ABHA Address (e.g., name@abdm).');
      return;
    }
    setSavingAbha(true);
    try {
      const res = await medosApi.updatePatientAbdm(activeMobileMember.uhid, {
        abhaNumber: abhaNumberInput.trim() || undefined,
        abhaAddress: abhaAddressInput.trim() || undefined,
      });
      setVaultPatient(res.patient);
      onToast(`ABHA Health ID linked for ${activeMobileMember.name}!`);
    } catch {
      // Handled by apiClient
    } finally {
      setSavingAbha(false);
    }
  };

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h2 className="font-bold text-[20px] sm:text-[24px] leading-tight text-[#0F172A] tracking-tight">
          Patient Mobile App Preview (Family Health Card &amp; Records)
        </h2>
        <p className="text-[13px] sm:text-[14px] text-[#475569] mt-0.5">
          Preview what patients see on their phone: Family Health Cards, Live OPD Queue, Prescriptions &amp; Discharge Summaries, and OTP Access Control.
        </p>
      </div>

      {!activeMobileMember ? (
        <div className="bg-white border border-dashed border-[#CBD5E1] rounded-lg p-10 text-center">
          <p className="text-[15px] font-semibold text-[#0F172A]">No registered patients yet</p>
          <p className="text-[13px] text-[#64748B] mt-1">
            Register a patient at Reception &amp; Queue to preview their Family Health Pass, timeline, and OTP consent screen here.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {/* Native-style Mobile Screen Switcher (< lg) */}
          <div
            role="tablist"
            aria-label="Patient app screens"
            className="lg:hidden grid grid-cols-3 p-1 rounded-lg bg-[#E2E8F0]/70 border border-[#CBD5E1] gap-1 max-w-md mx-auto w-full"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobileScreen === 'cards'}
              onClick={() => setMobileScreen('cards')}
              className={`min-h-[42px] px-2 py-1.5 rounded-md text-[12px] font-semibold transition-colors ${
                mobileScreen === 'cards' ? 'bg-white wl-text shadow-xs' : 'text-[#475569]'
              }`}
            >
              Health Cards
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileScreen === 'timeline'}
              onClick={() => setMobileScreen('timeline')}
              className={`min-h-[42px] px-2 py-1.5 rounded-md text-[12px] font-semibold transition-colors ${
                mobileScreen === 'timeline' ? 'bg-white wl-text shadow-xs' : 'text-[#475569]'
              }`}
            >
              Timeline &amp; OCR
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileScreen === 'otp'}
              onClick={() => setMobileScreen('otp')}
              className={`min-h-[42px] px-2 py-1.5 rounded-md text-[12px] font-semibold transition-colors ${
                mobileScreen === 'otp' ? 'bg-white wl-text shadow-xs' : 'text-[#475569]'
              }`}
            >
              OTP Access
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 lg:gap-6 items-stretch">
            {/* Screen 1: Family Health Cards & Live Queue Tracker */}
            <div
              className={`${
                mobileScreen === 'cards' ? 'flex' : 'hidden lg:flex'
              } bg-white border border-[#E2E8F0] lg:border-2 lg:border-[#0F172A] rounded-xl p-4 flex-col gap-3 w-full max-w-md lg:max-w-sm mx-auto`}
            >
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                <span className="font-semibold text-[12px] wl-text">Family Health Pass</span>
                <span className="font-mono text-[11px] text-[#64748B]">
                  {activeMobileMember.phone || '—'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {familyMembers.slice(0, 6).map((m) => {
                  const selected = m.uhid === activeMobileMember.uhid;
                  return (
                    <button
                      key={m.uhid}
                      type="button"
                      onClick={() => {
                        setSelectedUhid(m.uhid);
                        setOtpCode(null);
                        onToast(`Viewing mobile pass for ${m.name}`);
                      }}
                      className={`p-2 sm:p-1.5 min-h-[38px] lg:min-h-0 rounded border font-semibold text-[11px] truncate transition-colors ${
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

            <div className="p-3.5 rounded-lg wl-bg text-white flex items-center justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="text-[11px] font-semibold opacity-90">
                    Health Card · {activeMobileMember.bloodGroup}
                  </p>
                  {(activeMobileMember.abdmVerified ||
                    activeMobileMember.abhaNumber ||
                    activeMobileMember.abhaAddress) && (
                    <span className="px-1.5 py-0.5 rounded bg-white/20 text-white font-semibold text-[9px]">
                      ABDM Verified
                    </span>
                  )}
                </div>
                <p className="font-semibold text-[15px] mt-0.5">{activeMobileMember.name}</p>
                <p className="font-mono text-[11px] mt-0.5">{activeMobileMember.uhid}</p>
                {activeMobileMember.abhaNumber && (
                  <p className="font-mono text-[10px] opacity-90 mt-0.5">
                    ABHA: {activeMobileMember.abhaNumber}
                  </p>
                )}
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

              {/* Optional ABDM / ABHA Profile Linking */}
              <div className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col gap-2 sm:gap-1.5">
                <span className="text-[10px] font-semibold text-[#475569] uppercase tracking-wider">
                  ABHA Health ID
                </span>
                <input
                  type="text"
                  placeholder="14-Digit ABHA (XX-XXXX-XXXX-XXXX)"
                  value={abhaNumberInput}
                  onChange={(e) => setAbhaNumberInput(e.target.value)}
                  className="w-full rounded border border-[#E2E8F0] bg-white font-mono text-base sm:text-[11px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5 sm:px-2 sm:py-1"
                />
                <div className="flex flex-col sm:flex-row gap-1.5">
                  <input
                    type="text"
                    placeholder="name@abdm"
                    value={abhaAddressInput}
                    onChange={(e) => setAbhaAddressInput(e.target.value)}
                    className="flex-1 rounded border border-[#E2E8F0] bg-white font-mono text-base sm:text-[11px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5 sm:px-2 sm:py-1"
                  />
                  <button
                    type="button"
                    disabled={savingAbha}
                    onClick={() => void handleSaveAbha()}
                    className="px-3 py-2 sm:px-2.5 sm:py-1 min-h-[42px] lg:min-h-0 rounded wl-bg text-white text-[12px] sm:text-[11px] font-semibold whitespace-nowrap disabled:opacity-50"
                  >
                    {savingAbha ? 'Saving...' : 'Link ABHA'}
                  </button>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold text-[#065F46]">
                    Live Queue · {hospitalName}
                  </p>
                  <p className="font-mono text-[11px] text-[#065F46] font-semibold mt-0.5 tabular-nums">
                    {runningToken > 0
                      ? `Current Running Token: #${runningToken}`
                      : 'No active OPD queue running right now'}
                  </p>
                </div>
                <BellRing className="w-4 h-4 text-[#065F46] shrink-0" aria-hidden="true" />
              </div>
            </div>

            {/* Screen 2: Unified Health Timeline */}
            <div
              className={`${
                mobileScreen === 'timeline' ? 'flex' : 'hidden lg:flex'
              } bg-white border border-[#E2E8F0] lg:border-2 lg:border-[#0F172A] rounded-xl p-4 flex-col gap-3 w-full max-w-md lg:max-w-sm mx-auto`}
            >
              <div className="border-b border-[#E2E8F0] pb-2">
                <p className="font-semibold text-[15px] text-[#0F172A]">Health Timeline</p>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {(['All', 'Rx', 'Pharmacy', 'Lab PDFs'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setTimelineFilter(tab)}
                      className={`px-3 py-1.5 sm:px-2.5 sm:py-0.5 min-h-[36px] lg:min-h-0 rounded font-semibold text-[11px] whitespace-nowrap transition-colors ${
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

              <label className="w-full py-2.5 sm:py-2 px-3 min-h-[42px] lg:min-h-0 rounded wl-soft-bg border wl-border wl-text font-semibold text-[12px] sm:text-[11px] flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer">
                <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{uploading ? 'Uploading...' : '+ Upload Old Prescription / Report'}</span>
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

            <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
              {visibleTimeline.length === 0 ? (
                <p className="text-[12px] text-[#64748B] text-center py-6">
                  No records in this view yet. Prescriptions, lab reports, and discharge summaries will appear here automatically.
                </p>
              ) : (
                visibleTimeline.map((item) => (
                  <div key={item.id} className="p-2.5 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC]">
                    <p className="text-[11px] font-semibold wl-text">{item.dateLabel}</p>
                    <p className="font-semibold text-[13px] text-[#0F172A] mt-0.5">{item.title}</p>
                  </div>
                ))
              )}
            </div>
          </div>

            {/* Screen 3: Consent & OTP Access Control */}
            <div
              className={`${
                mobileScreen === 'otp' ? 'flex' : 'hidden lg:flex'
              } bg-white border border-[#E2E8F0] lg:border-2 lg:border-[#0F172A] rounded-xl p-4 flex-col gap-3 w-full max-w-md lg:max-w-sm mx-auto`}
            >
              <div className="border-b border-[#E2E8F0] pb-2">
                <p className="font-semibold text-[15px] text-[#0F172A]">Doctor Sharing &amp; Consent</p>
                <p className="text-[12px] text-[#64748B]">Share health records with a 6-digit OTP</p>
              </div>

              <div className="p-4 rounded-lg wl-soft-bg border wl-border text-center flex flex-col gap-1">
                <span className="text-[11px] font-semibold wl-text uppercase tracking-wider">
                  6-Digit Doctor Access OTP
                </span>
                <p className="font-mono text-[28px] font-bold text-[#0F172A] tracking-widest tabular-nums">
                  {otpCode || '— —'}
                </p>
                <button
                  type="button"
                  onClick={handleRefreshOtp}
                  className="inline-flex items-center justify-center gap-1 text-[12px] font-semibold wl-text mt-1 py-1.5 sm:py-0 hover:underline"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{otpCode ? 'Generate New OTP' : 'Generate OTP'}</span>
                </button>
              </div>

              <div className="flex flex-col gap-2">
                {consents.length === 0 ? (
                  <p className="text-[12px] text-[#64748B] text-center py-3">
                    No hospitals linked for record sharing yet.
                  </p>
                ) : (
                  consents.map((c) => (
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
                        className={`px-3 py-1.5 sm:px-2.5 sm:py-1 min-h-[36px] lg:min-h-0 rounded font-semibold text-[11px] whitespace-nowrap ${
                          c.active
                            ? 'bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]'
                            : 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
                        }`}
                      >
                        {c.active ? 'Revoke' : 'Grant'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
