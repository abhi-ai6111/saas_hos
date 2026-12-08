import { useEffect, useState } from 'react';
import { BellRing, Check, LockKeyhole, Plus, Upload } from 'lucide-react';
import { DESIGN_IMAGES } from '../../data/initialData';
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
  { name: 'Tab. Augmentin 625mg', instructions: 'After Food · 5D', dose: '1-0-1', stripPrice: 210 },
  { name: 'Syp. Ascoril LS 100ml', instructions: 'SOS Cough · 5D', dose: '5ml TDS', stripPrice: 118 },
  { name: 'Tab. Dolo 650mg', instructions: 'SOS Fever · 3D', dose: '1-0-1', stripPrice: 32 },
  { name: 'Tab. Montair LC', instructions: 'At Bedtime · 10D', dose: '0-0-1', stripPrice: 185 },
];

export function DoctorConsoleModule({
  runningToken,
  onRunningTokenSync,
  onNavigateModule,
  onToast,
}: DoctorConsoleModuleProps) {
  const [patients, setPatients] = useState<HydratedPatient[]>([]);
  const [selectedUhid, setSelectedUhid] = useState<string>('MED-2026-00102');
  const [rxItems, setRxItems] = useState<RxMedicine[]>([]);
  const [rxMode, setRxMode] = useState<'ocr' | 'digital'>('ocr');
  const [formularySearch, setFormularySearch] = useState('');
  const [selectedLabs, setSelectedLabs] = useState<string[]>(['CBC', 'CRP', 'Chest X-Ray']);
  const [coldArchive, setColdArchive] = useState<
    Array<{ date: string; hospital: string; summary: string }>
  >([]);
  const [coldArchiveLoaded, setColdArchiveLoaded] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);
  const [rxPreviewUrl, setRxPreviewUrl] = useState<string>(DESIGN_IMAGES.handwrittenRx);

  const loadDoctorWorkspace = async () => {
    try {
      const [emrRes, pharmRes] = await Promise.all([
        medosApi.getEmrPatients(),
        medosApi.getPharmacyOrders('OPD'),
      ]);
      setPatients(emrRes.patients);
      if (emrRes.patients.length > 0 && !emrRes.patients.some((p) => p.uhid === selectedUhid)) {
        setSelectedUhid(emrRes.patients[0].uhid);
      }
      setRxItems(pharmRes.items);
    } catch {
      // Handled by apiClient
    }
  };

  useEffect(() => {
    void loadDoctorWorkspace();
  }, []);

  const currentPatient =
    patients.find((p) => p.uhid === selectedUhid) || patients[0];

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
          ? ` Triggered ${res.alertsTriggered.length} auto 1-hour WhatsApp alert(s)!`
          : ' Auto 1-Hour WhatsApp Queue recalculated.';
      onToast(`Token #${res.queueState.runningToken} called!${alertSummary}`);
    } catch {
      // Handled by apiClient
    }
  };

  const handleUploadPrescriptionImage = async (file: File) => {
    if (!currentPatient) return;
    setOcrLoading(true);
    try {
      const res = await medosApi.ocrPrescription(
        file,
        currentPatient.uhid,
        currentPatient.name,
        currentPatient.phone || '+91 98765 43210'
      );
      if (res.rxImageUrl) setRxPreviewUrl(res.rxImageUrl);
      if (res.medicines.length > 0) {
        setRxItems((prev) => [...res.medicines, ...prev]);
      }
      if (res.labOrders.length > 0) {
        setSelectedLabs((prev) => Array.from(new Set([...prev, ...res.labOrders])));
      }
      onToast(
        `Gemini Vision OCR extracted ${res.medicines.length} medicines & pushed to Pharmacy/Lab!`
      );
    } catch {
      // Handled by apiClient with real upstream error message
    } finally {
      setOcrLoading(false);
    }
  };

  const handleSaveAndPush = async () => {
    if (!currentPatient) return;
    try {
      await medosApi.saveConsultation({
        uhid: currentPatient.uhid,
        patientName: currentPatient.name,
        phone: currentPatient.phone || '+91 98765 43210',
        diagnosis: currentPatient.clinicalNotes || 'OPD Consultation',
        medicines: rxItems.map((m) => ({
          name: m.name,
          instructions: m.instructions,
          dose: m.dose,
          confidence: m.confidence,
          unitStripPrice: m.unitStripPrice,
        })),
        labOrders: selectedLabs,
      });
      onToast('Consultation saved (AES-256-GCM) & pushed to Pharmacy POS and Lab Queue!');
    } catch {
      // Handled by apiClient
    }
  };

  const handleLoadColdArchive = async () => {
    if (!currentPatient) return;
    try {
      const res = await medosApi.getPatientVault(currentPatient.uhid);
      setColdArchive(res.patient.coldArchive || []);
      setColdArchiveLoaded(true);
      onToast(
        `Loaded ${(res.patient.coldArchive || []).length} Cold-Archive records for ${currentPatient.uhid}`
      );
    } catch {
      // Handled by apiClient
    }
  };

  const filteredFormulary = FORMULARY_OPTIONS.filter((f) =>
    f.name.toLowerCase().includes(formularySearch.trim().toLowerCase())
  );

  return (
    <section className="flex flex-col gap-5">
      {/* Strict Doctor Isolation Banner */}
      <div className="p-3 rounded-lg wl-soft-bg border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 wl-text">
          <LockKeyhole className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="font-semibold text-[13px]">
            Strict Doctor Isolation Active — Showing Only Dr. Rajesh Sharma&apos;s Assigned OPD &amp; IPD Patients
          </span>
        </div>
        <span className="font-mono text-[11px] text-[#475569]">Hospital Expenses &amp; Admin P&amp;L Masked</span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Pane: Queue + Complete & Call Next Token */}
        <div className="xl:col-span-3 bg-white border border-[#E2E8F0] rounded-lg p-3.5 flex flex-col gap-3">
          <button
            type="button"
            onClick={handleAdvanceToken}
            className="w-full py-2.5 px-3 rounded-md wl-bg text-white font-semibold text-[12px] hover:opacity-95 flex items-center justify-center gap-1.5 transition-opacity"
          >
            <BellRing className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Complete &amp; Call Next Token (#{runningToken + 1})</span>
          </button>

          <div className="flex flex-col gap-2">
            {patients.map((pt, idx) => {
              const selected = pt.uhid === currentPatient?.uhid;
              return (
                <button
                  key={pt.uhid}
                  type="button"
                  onClick={() => {
                    setSelectedUhid(pt.uhid);
                    setColdArchiveLoaded(false);
                  }}
                  className={`p-2.5 rounded-md border text-left transition-colors ${
                    selected ? 'wl-border wl-soft-bg' : 'border-[#E2E8F0] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <p className="font-semibold text-[13px] text-[#0F172A]">
                    {pt.name} ({pt.ageGender})
                  </p>
                  <p className={`font-mono text-[11px] ${selected ? 'wl-text' : 'text-[#64748B]'}`}>
                    {pt.uhid} · Token #{runningToken + idx}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Center Pane: Hybrid Rx Workspace */}
        <div className="xl:col-span-6 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-4">
          {currentPatient && (
            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="font-semibold text-[17px] text-[#0F172A]">{currentPatient.name}</h3>
                <span className="font-mono text-[12px] wl-text">{currentPatient.uhid}</span>
                {currentPatient.allergy && (
                  <span className="text-[11px] font-semibold text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] px-2 py-0.5 rounded">
                    Allergy: {currentPatient.allergy}
                  </span>
                )}
              </div>
              <p className="font-mono text-[11px] text-[#475569] mt-1">
                {currentPatient.ageGender} ({currentPatient.relation}) · BP: {currentPatient.vitals?.bp} · SpO2:{' '}
                {currentPatient.vitals?.spo2} · Temp: {currentPatient.vitals?.temp}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex p-1 rounded-lg bg-[#F1F5F9] border border-[#E2E8F0] gap-1">
              <button
                type="button"
                onClick={() => setRxMode('ocr')}
                className={`px-3 py-1.5 rounded font-semibold text-[12px] whitespace-nowrap transition-colors ${
                  rxMode === 'ocr' ? 'bg-white wl-text shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Handwritten Pad AI OCR
              </button>
              <button
                type="button"
                onClick={() => setRxMode('digital')}
                className={`px-3 py-1.5 rounded font-semibold text-[12px] whitespace-nowrap transition-colors ${
                  rxMode === 'digital' ? 'bg-white wl-text shadow-xs' : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Digital Quick Rx
              </button>
            </div>

            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-semibold wl-text cursor-pointer hover:bg-[#F0FDFA]">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{ocrLoading ? 'Running Gemini OCR...' : 'Scan Rx Photo (Gemini Vision)'}</span>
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
              <div className="md:col-span-5 border border-[#E2E8F0] rounded-lg p-2 bg-[#F8FAFC]">
                <ResilientImage
                  src={rxPreviewUrl}
                  alt="Handwritten prescription photo"
                  fallbackType="rx"
                  fallbackLabel="Handwritten Rx Pad"
                  className="w-full h-52 object-cover rounded"
                />
                <p className="font-mono text-[11px] text-[#64748B] mt-1.5 text-center">
                  {ocrLoading ? 'Extracting via Gemini Vision...' : '98.2% OCR Match'}
                </p>
              </div>
              <div className="md:col-span-7 overflow-x-auto border border-[#E2E8F0] rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                      <th className="px-2.5 py-2 text-[11px] font-semibold text-[#475569]">Medicine</th>
                      <th className="px-2.5 py-2 text-[11px] font-semibold text-[#475569]">Dose</th>
                      <th className="px-2.5 py-2 text-[11px] font-semibold text-[#475569]">AI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {rxItems.map((med) => (
                      <tr key={med.id}>
                        <td className="px-2.5 py-2">
                          <p className="font-semibold text-[12px] text-[#0F172A]">{med.name}</p>
                          <p className="text-[11px] text-[#64748B]">{med.instructions}</p>
                        </td>
                        <td className="px-2.5 py-2 font-mono text-[11px] text-[#0F172A]">{med.dose}</td>
                        <td className="px-2.5 py-2 font-mono text-[11px] font-semibold text-[#065F46]">
                          {med.confidence}%
                        </td>
                      </tr>
                    ))}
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
                placeholder="Search hospital formulary (e.g., Augmentin, Dolo, Montair)..."
                className="w-full rounded border border-[#E2E8F0] bg-white text-[13px] px-3 py-2"
              />
              <div className="flex flex-col gap-1.5">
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
                            id: `rx-dig-${Date.now()}`,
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
                        onToast(`Added ${item.name} to active prescription`);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded wl-bg text-white text-[11px] font-semibold whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>Add to Rx</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Lab Orders */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#475569] mr-1">Lab Orders:</span>
            {['CBC', 'CRP', 'Chest X-Ray', 'Lipid Profile', 'LFT'].map((lab) => {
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

          <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => onNavigateModule(7)}
              className="px-3.5 py-2 rounded-md border border-[#E2E8F0] font-semibold text-[13px] text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              Admit to IPD
            </button>
            <button
              type="button"
              onClick={handleSaveAndPush}
              className="px-4 py-2 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95"
            >
              Save &amp; Push to Pharmacy/Lab
            </button>
          </div>
        </div>

        {/* Right Pane: Cross-Hospital Global History + Cold Archive Loader */}
        <div className="xl:col-span-3 bg-white border border-[#E2E8F0] rounded-lg p-3.5 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
            <h3 className="font-semibold text-[15px] text-[#0F172A]">Global UHID History</h3>
            <span className="font-mono text-[11px] font-semibold text-[#065F46]">OTP Verified</span>
          </div>
          <div className="p-2.5 rounded border border-[#E2E8F0] bg-[#F8FAFC]">
            <p className="text-[11px] font-semibold wl-text">18 Nov 2026 · Apollo Spectra</p>
            <p className="text-[12px] text-[#0F172A]">Spirometry &amp; Chest Consult</p>
          </div>
          <div className="p-2.5 rounded border border-[#E2E8F0] bg-[#F8FAFC]">
            <p className="text-[11px] font-semibold text-[#475569]">02 Oct 2026 · MedPlus</p>
            <p className="text-[12px] text-[#0F172A]">Outside Rx Bill #MP-4410 (₹620)</p>
          </div>

          {coldArchiveLoaded && (
            <div className="p-2.5 rounded border border-[#CBD5E1] bg-white flex flex-col gap-1.5">
              <p className="text-[11px] font-semibold text-[#075985]">
                Cold Archive (2018–2023) · {coldArchive.length} Records
              </p>
              {coldArchive.length === 0 ? (
                <p className="text-[12px] text-[#64748B]">No historical archive entries.</p>
              ) : (
                coldArchive.map((rec, idx) => (
                  <p key={idx} className="text-[12px] text-[#475569]">
                    {rec.date} · {rec.hospital} — {rec.summary}
                  </p>
                ))
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleLoadColdArchive}
            className="w-full py-2 rounded border border-dashed wl-border wl-text font-semibold text-[12px] hover:bg-[#F0FDFA] transition-colors"
          >
            {coldArchiveLoaded
              ? `Cold-Archive Loaded (${coldArchive.length})`
              : 'Load Cold-Archive (2018–2023)'}
          </button>
        </div>
      </div>
    </section>
  );
}
