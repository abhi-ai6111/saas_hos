import { useEffect, useState } from 'react';
import { BellRing, Check, Plus, Stethoscope, Trash2, Upload } from 'lucide-react';
import { type HydratedPatient, medosApi } from '../../services/apiClient';
import type { ModuleId, RxMedicine } from '../../types/medos';
import { ResilientImage } from '../ResilientImage';

interface DoctorConsoleModuleProps {
  runningToken: number;
  onRunningTokenSync: (token: number) => void;
  onNavigateModule: (modId: ModuleId) => void;
  onToast: (msg: string) => void;
}

const FORMULARY_OPTIONS = [
  { name: 'Tab. Dolo 650mg', instructions: 'SOS Fever · 3D', dose: '1-0-1', stripPrice: 32 },
  { name: 'Tab. Telma 40mg', instructions: 'After Breakfast · 30D', dose: '1-0-0', stripPrice: 215 },
  { name: 'Tab. Augmentin 625mg', instructions: 'After Food · 5D', dose: '1-0-1', stripPrice: 210 },
  { name: 'Syp. Ascoril LS 100ml', instructions: 'SOS Cough · 5D', dose: '5ml TDS', stripPrice: 118 },
  { name: 'Tab. Montair LC', instructions: 'At Bedtime · 10D', dose: '0-0-1', stripPrice: 185 },
  { name: 'Tab. Pan 40mg', instructions: 'Before Breakfast · 7D', dose: '1-0-0', stripPrice: 140 },
  { name: 'Cap. Azithral 500mg', instructions: 'After Food · 3D', dose: '1-0-0', stripPrice: 119 },
];

export function DoctorConsoleModule({
  runningToken,
  onRunningTokenSync,
  onNavigateModule,
  onToast,
}: DoctorConsoleModuleProps) {
  const [patients, setPatients] = useState<HydratedPatient[]>([]);
  const [selectedUhid, setSelectedUhid] = useState<string>('');
  const [diagnosisInput, setDiagnosisInput] = useState<string>('');
  const [rxItems, setRxItems] = useState<RxMedicine[]>([]);
  const [rxMode, setRxMode] = useState<'digital' | 'ocr'>('digital');
  const [formularySearch, setFormularySearch] = useState('');
  const [selectedLabs, setSelectedLabs] = useState<string[]>([]);
  const [pastRecords, setPastRecords] = useState<
    Array<{ date: string; hospital: string; summary: string }>
  >([]);
  const [pastRecordsLoaded, setPastRecordsLoaded] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [requestingOtp, setRequestingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [rxPreviewUrl, setRxPreviewUrl] = useState<string | null>(null);
  const [doctorHprId, setDoctorHprId] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'queue' | 'chart' | 'history'>('chart');

  const loadDoctorWorkspace = async () => {
    try {
      const emrRes = await medosApi.getEmrPatients();
      setPatients(emrRes.patients);
      setDoctorHprId(emrRes.doctorHprId || null);
      if (emrRes.patients.length > 0 && !emrRes.patients.some((p) => p.uhid === selectedUhid)) {
        const first = emrRes.patients[0];
        setSelectedUhid(first.uhid);
        setDiagnosisInput(first.clinicalNotes || '');
      }
    } catch {
      // Handled by apiClient
    }
  };

  useEffect(() => {
    void loadDoctorWorkspace();
  }, []);

  const currentPatient = patients.find((p) => p.uhid === selectedUhid) || patients[0] || null;

  const toggleLab = (lab: string) => {
    setSelectedLabs((prev) =>
      prev.includes(lab) ? prev.filter((item) => item !== lab) : [...prev, lab]
    );
  };

  const handleAdvanceToken = async () => {
    try {
      const res = await medosApi.advanceNextToken(8);
      onRunningTokenSync(res.queueState.runningToken);
      const alertSummary =
        res.alertsTriggered.length > 0
          ? ` Sent ${res.alertsTriggered.length} advance WhatsApp turn alert(s).`
          : '';
      onToast(`Called Token #${res.queueState.runningToken}.${alertSummary}`);
    } catch {
      // Handled by apiClient
    }
  };

  const handleUploadPrescriptionImage = async (file: File) => {
    if (!currentPatient) {
      onToast('Select a patient before scanning a prescription.');
      return;
    }
    setOcrLoading(true);
    try {
      const res = await medosApi.ocrPrescription(
        file,
        currentPatient.uhid,
        currentPatient.name,
        currentPatient.phone || ''
      );
      if (res.rxImageUrl) setRxPreviewUrl(res.rxImageUrl);
      if (res.diagnosisSummary && !diagnosisInput.trim()) {
        setDiagnosisInput(res.diagnosisSummary);
      }
      if (res.medicines.length > 0) {
        setRxItems((prev) => [...res.medicines, ...prev]);
      }
      if (res.labOrders.length > 0) {
        setSelectedLabs((prev) => Array.from(new Set([...prev, ...res.labOrders])));
      }
      setRxMode('ocr');
      onToast(
        `Prescription scanned: ${res.medicines.length} medicine(s) extracted and sent to Pharmacy.`
      );
    } catch {
      // Handled by apiClient
    } finally {
      setOcrLoading(false);
    }
  };

  const handleSaveAndPush = async () => {
    if (!currentPatient) {
      onToast('Select a patient first.');
      return;
    }
    try {
      const res = await medosApi.saveConsultation({
        uhid: currentPatient.uhid,
        patientName: currentPatient.name,
        phone: currentPatient.phone || '',
        diagnosis: diagnosisInput.trim() || 'OPD Consultation',
        medicines: rxItems.map((m) => ({
          name: m.name,
          instructions: m.instructions,
          dose: m.dose,
          confidence: m.confidence,
          unitStripPrice: m.unitStripPrice,
        })),
        labOrders: selectedLabs,
      });
      if (typeof res.runningToken === 'number') {
        onRunningTokenSync(res.runningToken);
      }
      await loadDoctorWorkspace();
      onToast(
        `Consultation saved for ${currentPatient.name} & sent to Pharmacy (${rxItems.length}) and Lab (${selectedLabs.length}).`
      );
    } catch {
      // Handled by apiClient
    }
  };

  const handleLoadPastRecords = async () => {
    if (!currentPatient) return;
    try {
      const res = await medosApi.getPatientVault(currentPatient.uhid);
      setPastRecords(res.patient.coldArchive || []);
      setPastRecordsLoaded(true);
      onToast(
        `Loaded ${(res.patient.coldArchive || []).length} archived record(s) for ${currentPatient.name}`
      );
    } catch {
      // Handled by apiClient
    }
  };

  const handleRequestConsentOtp = async () => {
    if (!currentPatient) return;
    setRequestingOtp(true);
    try {
      const res = await medosApi.requestPatientOtp(currentPatient.uhid);
      if (res.devOtpPreview) {
        setDevOtpHint(res.devOtpPreview);
      }
      onToast(`6-digit consent OTP sent to ${currentPatient.name}'s registered mobile.`);
    } catch {
      // Handled by apiClient
    } finally {
      setRequestingOtp(false);
    }
  };

  const handleVerifyConsentOtp = async () => {
    if (!currentPatient) return;
    const cleaned = otpInput.replace(/\s+/g, '');
    if (cleaned.length !== 6) {
      onToast('Enter the 6-digit consent OTP shared by the patient.');
      return;
    }
    setVerifyingOtp(true);
    try {
      const res = await medosApi.verifyPatientOtp(currentPatient.uhid, cleaned);
      setPastRecords(res.coldArchive || []);
      setPastRecordsLoaded(true);
      setOtpInput('');
      setDevOtpHint(null);
      await loadDoctorWorkspace();
      onToast(`Consent OTP verified! Cross-hospital history unlocked for ${currentPatient.name}.`);
    } catch {
      // Handled by apiClient
    } finally {
      setVerifyingOtp(false);
    }
  };

  const filteredFormulary = FORMULARY_OPTIONS.filter((f) =>
    f.name.toLowerCase().includes(formularySearch.trim().toLowerCase())
  );

  return (
    <section className="flex flex-col gap-4 lg:gap-5 min-w-0">
      {/* Assigned Patients Header */}
      <div className="p-3 rounded-lg wl-soft-bg border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex flex-wrap items-center gap-2 wl-text min-w-0">
          <Stethoscope className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="font-semibold text-[13px]">
            Doctor Consultation Workspace — Assigned OPD &amp; IPD Patients
          </span>
          {doctorHprId && (
            <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] font-mono text-[10px] font-semibold">
              ABDM Verified · HPR: {doctorHprId}
            </span>
          )}
        </div>
        <span className="font-mono text-[11px] text-[#475569] shrink-0">
          {patients.length} Patient{patients.length === 1 ? '' : 's'} Assigned
        </span>
      </div>

      {/* Mobile Sub-Tab Switcher (< lg) */}
      <div
        role="tablist"
        aria-label="Doctor consultation panes"
        className="lg:hidden grid grid-cols-3 p-1 rounded-lg bg-[#F1F5F9] border border-[#E2E8F0] gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'queue'}
          onClick={() => setMobilePane('queue')}
          className={`min-h-[42px] px-2 py-1.5 rounded-md text-xs font-semibold transition-colors truncate ${
            mobilePane === 'queue'
              ? 'bg-white wl-text shadow-xs'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Queue ({patients.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'chart'}
          onClick={() => setMobilePane('chart')}
          className={`min-h-[42px] px-2 py-1.5 rounded-md text-xs font-semibold transition-colors truncate ${
            mobilePane === 'chart'
              ? 'bg-white wl-text shadow-xs'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Patient Chart
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'history'}
          onClick={() => setMobilePane('history')}
          className={`min-h-[42px] px-2 py-1.5 rounded-md text-xs font-semibold transition-colors truncate ${
            mobilePane === 'history'
              ? 'bg-white wl-text shadow-xs'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Global History
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
        {/* Left Pane: Queue + Call Next Token */}
        <div
          className={`${
            mobilePane === 'queue' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-3 bg-white border border-[#E2E8F0] rounded-lg p-3.5 flex-col gap-3 min-w-0`}
        >
          <button
            type="button"
            onClick={handleAdvanceToken}
            className="w-full min-h-[42px] lg:min-h-0 py-2.5 px-3 rounded-md wl-bg text-white font-semibold text-[12px] hover:opacity-95 flex items-center justify-center gap-1.5 transition-opacity"
          >
            <BellRing className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Call Next Token (#{runningToken + 1})</span>
          </button>

          <div className="flex flex-col gap-2">
            {patients.length === 0 ? (
              <div className="p-4 rounded-md border border-dashed border-[#CBD5E1] bg-[#F8FAFC] text-center">
                <p className="text-[12px] font-semibold text-[#0F172A]">No patients waiting</p>
                <p className="text-[11px] text-[#64748B] mt-1">
                  Register a patient at Reception &amp; Queue to begin consultation.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateModule(3)}
                  className="mt-2 text-[11px] font-semibold wl-text hover:underline"
                >
                  Go to Reception &rarr;
                </button>
              </div>
            ) : (
              patients.map((pt) => {
                const selected = pt.uhid === currentPatient?.uhid;
                return (
                  <button
                    key={pt.uhid}
                    type="button"
                    onClick={() => {
                      setSelectedUhid(pt.uhid);
                      setDiagnosisInput(pt.clinicalNotes || '');
                      setPastRecordsLoaded(false);
                      setRxItems([]);
                      setSelectedLabs([]);
                      setRxPreviewUrl(null);
                      setMobilePane('chart');
                    }}
                    className={`min-h-[44px] lg:min-h-0 p-2.5 rounded-md border text-left transition-colors ${
                      selected ? 'wl-border wl-soft-bg' : 'border-[#E2E8F0] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <p className="font-semibold text-[13px] text-[#0F172A]">
                      {pt.name} ({pt.ageGender})
                    </p>
                    <p className={`font-mono text-[11px] ${selected ? 'wl-text' : 'text-[#64748B]'}`}>
                      {pt.uhid}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Center Pane: Prescription & Clinical Notes */}
        <div
          className={`${
            mobilePane === 'chart' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-6 bg-white border border-[#E2E8F0] rounded-lg p-4 flex-col gap-4 min-w-0`}
        >
          {!currentPatient ? (
            <div className="py-12 text-center">
              <p className="text-[14px] font-semibold text-[#0F172A]">Select a patient to start consultation</p>
              <p className="text-[12px] text-[#64748B] mt-1">
                Once a patient is registered at Reception, they will appear in the queue on the left.
              </p>
            </div>
          ) : (
            <>
              <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="font-semibold text-[17px] text-[#0F172A]">{currentPatient.name}</h3>
                  <span className="font-mono text-[12px] wl-text">{currentPatient.uhid}</span>
                  {(currentPatient.abdmVerified ||
                    currentPatient.abhaNumber ||
                    currentPatient.abhaAddress) && (
                    <span className="text-[10px] font-semibold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] px-2 py-0.5 rounded-full">
                      ABDM Verified
                      {currentPatient.abhaAddress ? ` · ${currentPatient.abhaAddress}` : ''}
                    </span>
                  )}
                  {currentPatient.allergy && (
                    <span className="text-[11px] font-semibold text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] px-2 py-0.5 rounded">
                      Allergy: {currentPatient.allergy}
                    </span>
                  )}
                </div>
                <p className="font-mono text-[11px] text-[#475569] mt-1">
                  {currentPatient.ageGender}
                  {currentPatient.relation ? ` (${currentPatient.relation})` : ''} · BP:{' '}
                  {currentPatient.vitals?.bp || '—'} · SpO2: {currentPatient.vitals?.spo2 || '—'} ·
                  Temp: {currentPatient.vitals?.temp || '—'}
                  {currentPatient.abhaNumber ? ` · ABHA: ${currentPatient.abhaNumber}` : ''}
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                  Diagnosis &amp; Clinical Notes
                </label>
                <textarea
                  rows={2}
                  placeholder="Enter chief complaints, examination findings, and clinical diagnosis..."
                  value={diagnosisInput}
                  onChange={(e) => setDiagnosisInput(e.target.value)}
                  className="w-full rounded border border-[#E2E8F0] bg-white text-base sm:text-[13px] px-3 py-2"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex p-1 rounded-lg bg-[#F1F5F9] border border-[#E2E8F0] gap-1">
                  <button
                    type="button"
                    onClick={() => setRxMode('digital')}
                    className={`px-3 py-1.5 rounded font-semibold text-[12px] whitespace-nowrap transition-colors ${
                      rxMode === 'digital'
                        ? 'bg-white wl-text shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    Digital Quick Rx
                  </button>
                  <button
                    type="button"
                    onClick={() => setRxMode('ocr')}
                    className={`px-3 py-1.5 rounded font-semibold text-[12px] whitespace-nowrap transition-colors ${
                      rxMode === 'ocr'
                        ? 'bg-white wl-text shadow-xs'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    Handwritten Rx Scan ({rxItems.length})
                  </button>
                </div>

                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-semibold wl-text cursor-pointer hover:bg-[#F0FDFA]">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{ocrLoading ? 'Reading prescription...' : 'Scan Handwritten Rx'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={ocrLoading}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadPrescriptionImage(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {rxMode === 'ocr' ? (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                  <div className="md:col-span-5 border border-[#E2E8F0] rounded-lg p-3 bg-[#F8FAFC] flex flex-col items-center justify-center min-h-[180px]">
                    {rxPreviewUrl ? (
                      <>
                        <ResilientImage
                          src={rxPreviewUrl}
                          alt="Uploaded handwritten prescription"
                          fallbackType="rx"
                          fallbackLabel="Prescription Scan"
                          className="w-full h-44 object-cover rounded"
                        />
                        <p className="font-mono text-[11px] text-[#64748B] mt-1.5 text-center">
                          {ocrLoading ? 'Reading prescription...' : 'Prescription attached'}
                        </p>
                      </>
                    ) : (
                      <p className="text-[12px] text-[#64748B] text-center px-2">
                        Upload a photo of a handwritten prescription using &ldquo;Scan Handwritten Rx&rdquo; above to extract medicines automatically.
                      </p>
                    )}
                  </div>
                  <div className="md:col-span-7 w-full overflow-x-auto border border-[#E2E8F0] rounded-lg">
                    <table className="w-full min-w-[420px] text-left border-collapse">
                      <thead>
                        <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                          <th className="px-2.5 py-2 text-[11px] font-semibold text-[#475569]">Medicine</th>
                          <th className="px-2.5 py-2 text-[11px] font-semibold text-[#475569]">Dose</th>
                          <th className="px-2.5 py-2 text-[11px] font-semibold text-[#475569] text-right">
                            Remove
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {rxItems.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="px-3 py-6 text-center text-[12px] text-[#64748B]">
                              No medicines added yet. Add from Digital Quick Rx or scan a handwritten prescription.
                            </td>
                          </tr>
                        ) : (
                          rxItems.map((med) => (
                            <tr key={med.id}>
                              <td className="px-2.5 py-2">
                                <p className="font-semibold text-[12px] text-[#0F172A]">{med.name}</p>
                                <p className="text-[11px] text-[#64748B]">{med.instructions}</p>
                              </td>
                              <td className="px-2.5 py-2 font-mono text-[11px] text-[#0F172A]">
                                {med.dose}
                              </td>
                              <td className="px-2.5 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRxItems((prev) => prev.filter((item) => item.id !== med.id))
                                  }
                                  className="text-[#64748B] hover:text-[#DC2626] p-1"
                                  aria-label={`Remove ${med.name}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="p-3 border border-[#E2E8F0] rounded-lg bg-[#F8FAFC] flex flex-col gap-2.5">
                  <input
                    type="text"
                    value={formularySearch}
                    onChange={(e) => setFormularySearch(e.target.value)}
                    placeholder="Search hospital formulary (e.g., Augmentin, Dolo, Pan 40)..."
                    className="w-full min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] bg-white text-base sm:text-[13px] px-3 py-2"
                  />
                  <div className="flex flex-col gap-1.5 max-h-52 overflow-y-auto">
                    {filteredFormulary.map((item) => (
                      <div
                        key={item.name}
                        className="flex items-center justify-between gap-2 bg-white border border-[#E2E8F0] rounded px-3 py-2"
                      >
                        <div>
                          <p className="font-semibold text-[12px] text-[#0F172A]">{item.name}</p>
                          <p className="text-[11px] text-[#64748B]">
                            {item.dose} · {item.instructions}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setRxItems((prev) => [
                              ...prev,
                              {
                                id: `rx-dig-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                name: item.name,
                                instructions: item.instructions,
                                dose: item.dose,
                                confidence: 100,
                                schedule: 'Schedule H',
                                batch: 'F26-408',
                                exp: '09/27',
                                strips: 1,
                                looseTabs: 0,
                                gstPct: 12,
                                unitStripPrice: item.stripPrice,
                                unitTabPrice: Math.round(item.stripPrice / 10),
                              },
                            ]);
                            onToast(`Added ${item.name} to prescription`);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded wl-bg text-white text-[11px] font-semibold whitespace-nowrap"
                        >
                          <Plus className="w-3 h-3" aria-hidden="true" />
                          <span>Add to Rx</span>
                        </button>
                      </div>
                    ))}
                  </div>
                  {rxItems.length > 0 && (
                    <div className="pt-2 border-t border-[#E2E8F0] flex flex-wrap gap-1.5">
                      {rxItems.map((med) => (
                        <span
                          key={med.id}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-white border border-[#CBD5E1] text-[11px] text-[#0F172A]"
                        >
                          <span>{med.name}</span>
                          <button
                            type="button"
                            onClick={() => setRxItems((prev) => prev.filter((x) => x.id !== med.id))}
                            className="text-[#94A3B8] hover:text-[#DC2626]"
                            aria-label={`Remove ${med.name}`}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Lab Orders */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[#475569] mr-1">Lab Orders:</span>
                {['CBC Complete Blood Count', 'CRP', 'Chest X-Ray', 'Lipid Profile', 'LFT', 'HbA1c', 'ECG'].map((lab) => {
                  const active = selectedLabs.includes(lab);
                  return (
                    <button
                      key={lab}
                      type="button"
                      onClick={() => toggleLab(lab)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                        active
                          ? 'wl-bg text-white'
                          : 'bg-[#F8FAFC] border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A]'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" aria-hidden="true" />}
                      <span>{lab}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col sm:flex-row sm:justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => onNavigateModule(7)}
                  className="min-h-[42px] lg:min-h-0 px-3.5 py-2 rounded-md border border-[#E2E8F0] font-semibold text-[13px] text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  Admit to IPD Ward
                </button>
                <button
                  type="button"
                  onClick={handleSaveAndPush}
                  className="min-h-[44px] lg:min-h-0 px-4 py-2 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95"
                >
                  Save &amp; Send to Pharmacy / Lab
                </button>
              </div>
            </>
          )}
        </div>

        {/* Right Pane: Patient Health Timeline & Past Records */}
        <div
          className={`${
            mobilePane === 'history' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-3 bg-white border border-[#E2E8F0] rounded-lg p-3.5 flex-col gap-3 min-w-0`}
        >
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
            <h3 className="font-semibold text-[15px] text-[#0F172A]">Patient History</h3>
            {currentPatient && (
              <span className="font-mono text-[11px] font-semibold text-[#065F46]">
                {currentPatient.uhid}
              </span>
            )}
          </div>

          {currentPatient?.crossHospitalLocked && (
            <div className="p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] flex flex-col gap-2">
              <p className="text-[12px] font-semibold text-[#92400E]">
                Cross-Hospital History Locked ({currentPatient.externalRecordsCount || 0} record
                {(currentPatient.externalRecordsCount || 0) === 1 ? '' : 's'} from other facilities)
              </p>
              <p className="text-[11px] text-[#78350F]">
                Request and verify the patient&apos;s 6-digit consent OTP to unlock past diagnoses, lab PDFs, and pharmacy bills.
              </p>
              <button
                type="button"
                disabled={requestingOtp}
                onClick={() => void handleRequestConsentOtp()}
                className="w-full py-1.5 px-2.5 rounded bg-[#0F766E] text-white text-[11px] font-semibold hover:opacity-95 disabled:opacity-50"
              >
                {requestingOtp ? 'Sending OTP...' : 'Request 6-Digit Consent OTP'}
              </button>
              {devOtpHint && (
                <p
                  data-testid="dev-otp-preview"
                  className="font-mono text-[11px] font-semibold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] rounded px-2 py-1 text-center"
                >
                  Patient OTP: {devOtpHint}
                </p>
              )}
            </div>
          )}

          {!currentPatient || (currentPatient.timeline || []).length === 0 ? (
            <p className="text-[12px] text-[#64748B] py-3 text-center">
              {currentPatient?.crossHospitalLocked
                ? 'Local history empty. Verify 6-digit OTP below to unlock external hospital records.'
                : 'No visits, lab reports, or prescriptions recorded for this patient yet.'}
            </p>
          ) : (
            <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
              {(currentPatient.timeline || []).map((item) => (
                <div key={item.id} className="p-2.5 rounded border border-[#E2E8F0] bg-[#F8FAFC]">
                  <p className="text-[11px] font-semibold wl-text">{item.dateLabel}</p>
                  <p className="text-[12px] text-[#0F172A] mt-0.5">{item.title}</p>
                </div>
              ))}
            </div>
          )}

          {pastRecordsLoaded && (
            <div className="p-2.5 rounded border border-[#CBD5E1] bg-white flex flex-col gap-1.5">
              <p className="text-[11px] font-semibold text-[#075985]">
                Archived Records ({pastRecords.length})
              </p>
              {pastRecords.length === 0 ? (
                <p className="text-[12px] text-[#64748B]">No older archived visits found.</p>
              ) : (
                pastRecords.map((rec, idx) => (
                  <p key={idx} className="text-[12px] text-[#475569]">
                    {rec.date} · {rec.hospital} — {rec.summary}
                  </p>
                ))
              )}
            </div>
          )}

          {currentPatient && (
            <div className="pt-2 border-t border-[#E2E8F0] flex flex-col gap-2">
              {!currentPatient.crossHospitalLocked && (
                <button
                  type="button"
                  disabled={requestingOtp}
                  onClick={() => void handleRequestConsentOtp()}
                  className="w-full py-1.5 rounded border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] text-[11px] font-semibold hover:bg-[#F1F5F9]"
                >
                  {requestingOtp ? 'Sending OTP...' : 'Request 6-Digit Consent OTP'}
                </button>
              )}
              <div className="flex gap-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={7}
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  placeholder="6-digit Consent OTP"
                  className="flex-1 min-w-0 min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] bg-[#F8FAFC] focus:bg-white font-mono text-base sm:text-[12px] px-2.5 py-1.5"
                />
                <button
                  type="button"
                  disabled={verifyingOtp}
                  onClick={() => void handleVerifyConsentOtp()}
                  className="min-h-[42px] lg:min-h-0 px-3 py-1.5 rounded wl-bg text-white text-[12px] sm:text-[11px] font-semibold whitespace-nowrap disabled:opacity-50"
                >
                  {verifyingOtp ? '...' : 'Verify OTP'}
                </button>
              </div>
              <button
                type="button"
                onClick={handleLoadPastRecords}
                className="w-full py-2 rounded border border-dashed wl-border wl-text font-semibold text-[12px] hover:bg-[#F0FDFA] transition-colors"
              >
                {pastRecordsLoaded
                  ? `Past Records Loaded (${pastRecords.length})`
                  : 'Load Past Records'}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
