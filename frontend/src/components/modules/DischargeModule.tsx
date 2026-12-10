import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BedDouble,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import { medosApi } from '../../services/apiClient';
import type {
  AdmittedPatientForDischarge,
  DischargeRecord,
  TakeHomeMed,
} from '../../types/medos';

interface DischargeModuleProps {
  hospitalName: string;
  onNavigateToBilling: () => void;
  onNavigateToIpd: () => void;
  onToast: (msg: string) => void;
}

const DISCHARGE_TYPES: DischargeRecord['dischargeType'][] = [
  'Normal Recovery',
  'LAMA (Left Against Medical Advice)',
  'Referred to Higher Center',
  'Transfer',
  'Expired',
];

const CONDITION_OPTIONS: DischargeRecord['conditionAtDischarge'][] = [
  'Stable',
  'Improved',
  'Guarded',
  'Critical',
];

function getDefaultDateTimeLocal(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

function getDefaultFollowUpDate(): string {
  const next = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  return next.toISOString().slice(0, 10);
}

export function DischargeModule({
  hospitalName,
  onNavigateToBilling,
  onNavigateToIpd,
  onToast,
}: DischargeModuleProps) {
  const [activeView, setActiveView] = useState<'new' | 'completed'>('new');
  const [admittedPatients, setAdmittedPatients] = useState<AdmittedPatientForDischarge[]>([]);
  const [completedDischarges, setCompletedDischarges] = useState<DischargeRecord[]>([]);
  const [selectedBedId, setSelectedBedId] = useState<string>('');
  const [selectedDischargeId, setSelectedDischargeId] = useState<string>('');
  const [historySearch, setHistorySearch] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Discharge Form State
  const [dischargeType, setDischargeType] =
    useState<DischargeRecord['dischargeType']>('Normal Recovery');
  const [dischargeDate, setDischargeDate] = useState<string>(getDefaultDateTimeLocal);
  const [conditionAtDischarge, setConditionAtDischarge] =
    useState<DischargeRecord['conditionAtDischarge']>('Stable');
  const [bp, setBp] = useState('');
  const [pulse, setPulse] = useState('');
  const [temp, setTemp] = useState('');
  const [spo2, setSpo2] = useState('');
  const [finalDiagnosis, setFinalDiagnosis] = useState('');
  const [icdCode, setIcdCode] = useState('');
  const [chiefComplaints, setChiefComplaints] = useState('');
  const [hospitalCourse, setHospitalCourse] = useState('');
  const [proceduresPerformed, setProceduresPerformed] = useState('');
  const [takeHomeMeds, setTakeHomeMeds] = useState<TakeHomeMed[]>([
    { name: '', dose: '1-0-1', duration: '5 Days', instructions: 'After Food' },
  ]);
  const [pushMedsToPharmacy, setPushMedsToPharmacy] = useState(true);
  const [dietAndActivity, setDietAndActivity] = useState('');
  const [emergencyWarnings, setEmergencyWarnings] = useState('');
  const [followUpDate, setFollowUpDate] = useState<string>(getDefaultFollowUpDate);
  const [followUpDoctor, setFollowUpDoctor] = useState('');
  const [clearance, setClearance] = useState<DischargeRecord['clearance']>({
    billSettled: false,
    pharmacyCleared: false,
    reportsHandedOver: false,
    cannulaRemoved: false,
    summarySigned: false,
  });

  const loadOverview = async () => {
    try {
      const res = await medosApi.getDischargeOverview();
      setAdmittedPatients(res.admittedPatients);
      setCompletedDischarges(res.completedDischarges);

      if (res.admittedPatients.length > 0) {
        const match =
          res.admittedPatients.find((p) => p.bedId === selectedBedId) || res.admittedPatients[0];
        setSelectedBedId(match.bedId);
        hydrateFormForPatient(match);
      } else {
        setSelectedBedId('');
      }

      if (res.completedDischarges.length > 0 && !selectedDischargeId) {
        setSelectedDischargeId(res.completedDischarges[0].id);
      }
    } catch {
      // Handled by apiClient
    }
  };

  const hydrateFormForPatient = (pt: AdmittedPatientForDischarge) => {
    setFollowUpDoctor(pt.attendingDoctor || '');
    setFinalDiagnosis(pt.admissionReason || '');
    setClearance({
      billSettled: pt.billSettled,
      pharmacyCleared: false,
      reportsHandedOver: false,
      cannulaRemoved: false,
      summarySigned: false,
    });
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  const selectedPatient =
    admittedPatients.find((p) => p.bedId === selectedBedId) || admittedPatients[0] || null;

  const handleSelectAdmitted = (pt: AdmittedPatientForDischarge) => {
    setSelectedBedId(pt.bedId);
    hydrateFormForPatient(pt);
    setDischargeDate(getDefaultDateTimeLocal());
    setBp('');
    setPulse('');
    setTemp('');
    setSpo2('');
    setIcdCode('');
    setChiefComplaints('');
    setHospitalCourse('');
    setProceduresPerformed('');
    setTakeHomeMeds([{ name: '', dose: '1-0-1', duration: '5 Days', instructions: 'After Food' }]);
    setDietAndActivity('');
    setEmergencyWarnings('');
  };

  const addMedRow = () => {
    setTakeHomeMeds((prev) => [
      ...prev,
      { name: '', dose: '1-0-1', duration: '5 Days', instructions: 'After Food' },
    ]);
  };

  const updateMedRow = (index: number, field: keyof TakeHomeMed, value: string) => {
    setTakeHomeMeds((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    );
  };

  const removeMedRow = (index: number) => {
    setTakeHomeMeds((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmitDischarge = async () => {
    if (!selectedPatient) return;
    if (!finalDiagnosis.trim()) {
      onToast('Please enter the Final Diagnosis before completing discharge.');
      return;
    }
    if (!hospitalCourse.trim()) {
      onToast('Please enter the Hospital Course / Treatment Summary.');
      return;
    }

    const validMeds = takeHomeMeds.filter((m) => m.name.trim().length > 0);
    setSubmitting(true);
    try {
      const res = await medosApi.completeDischarge({
        bedId: selectedPatient.bedId,
        uhid: selectedPatient.uhid,
        patientName: selectedPatient.patientName,
        attendingDoctor: selectedPatient.attendingDoctor,
        dischargeType,
        dischargeDate: dischargeDate || new Date().toISOString(),
        conditionAtDischarge,
        vitals: {
          bp: bp.trim() || '—',
          pulse: pulse.trim() || '—',
          temp: temp.trim() || '—',
          spo2: spo2.trim() || '—',
        },
        finalDiagnosis: finalDiagnosis.trim(),
        icdCode: icdCode.trim() || undefined,
        chiefComplaints: chiefComplaints.trim() || undefined,
        hospitalCourse: hospitalCourse.trim(),
        proceduresPerformed: proceduresPerformed.trim() || undefined,
        takeHomeMeds: validMeds,
        dietAndActivity: dietAndActivity.trim() || undefined,
        emergencyWarnings: emergencyWarnings.trim() || undefined,
        followUpDate: followUpDate || undefined,
        followUpDoctor: followUpDoctor.trim() || selectedPatient.attendingDoctor,
        clearance,
        pushMedsToPharmacy: pushMedsToPharmacy && validMeds.length > 0,
      });

      await loadOverview();
      setSelectedDischargeId(res.discharge.id);
      setActiveView('completed');
      onToast(
        `Discharged ${res.discharge.patientName} · Bed ${res.bedReleased} released and Summary ready to print!`
      );
    } catch {
      // Handled by apiClient
    } finally {
      setSubmitting(false);
    }
  };

  const filteredCompleted = completedDischarges.filter((rec) => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      rec.patientName.toLowerCase().includes(q) ||
      rec.uhid.toLowerCase().includes(q) ||
      rec.bedId.toLowerCase().includes(q) ||
      rec.finalDiagnosis.toLowerCase().includes(q)
    );
  });

  const activeSummary =
    filteredCompleted.find((d) => d.id === selectedDischargeId) || filteredCompleted[0] || null;

  const completedChecklistCount = Object.values(clearance).filter(Boolean).length;

  return (
    <section className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div>
          <h2 className="font-bold text-[20px] sm:text-[24px] leading-tight text-[#0F172A] tracking-tight">
            Patient Discharge &amp; Clinical Summary
          </h2>
          <p className="text-[13px] sm:text-[14px] text-[#475569] mt-0.5">
            Complete final diagnosis, hospital course, take-home prescriptions, pre-discharge clearances, and release IPD beds.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto p-1 rounded-lg bg-[#F1F5F9] border border-[#E2E8F0] gap-1">
          <button
            type="button"
            onClick={() => setActiveView('new')}
            className={`px-3 sm:px-3.5 py-2 sm:py-1.5 min-h-[42px] lg:min-h-0 rounded-md font-semibold text-[12px] sm:text-[13px] whitespace-nowrap transition-colors ${
              activeView === 'new'
                ? 'bg-white wl-text shadow-xs'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Admitted Patients ({admittedPatients.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveView('completed')}
            className={`px-3 sm:px-3.5 py-2 sm:py-1.5 min-h-[42px] lg:min-h-0 rounded-md font-semibold text-[12px] sm:text-[13px] whitespace-nowrap transition-colors ${
              activeView === 'completed'
                ? 'bg-white wl-text shadow-xs'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Completed Discharges ({completedDischarges.length})
          </button>
        </div>
      </div>

      {/* VIEW 1: NEW DISCHARGE FORM */}
      {activeView === 'new' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
          {/* Left Pane: Admitted Patients Ready for Discharge */}
          <div className="lg:col-span-3 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
              <h3 className="font-semibold text-[15px] text-[#0F172A]">Active IPD Patients</h3>
              <span className="font-mono text-[11px] text-[#64748B]">{admittedPatients.length}</span>
            </div>

            {admittedPatients.length === 0 ? (
              <div className="p-5 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] text-center flex flex-col items-center gap-2">
                <BedDouble className="w-6 h-6 text-[#94A3B8]" aria-hidden="true" />
                <p className="text-[13px] font-semibold text-[#0F172A]">No patients currently admitted</p>
                <p className="text-[11px] text-[#64748B]">
                  Admit a patient in IPD Ward first before preparing a discharge summary.
                </p>
                <button
                  type="button"
                  onClick={onNavigateToIpd}
                  className="mt-1 px-3 py-1.5 rounded wl-bg text-white text-[12px] font-semibold"
                >
                  Go to IPD Ward &rarr;
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {admittedPatients.map((pt) => {
                  const selected = pt.bedId === selectedPatient?.bedId;
                  return (
                    <button
                      key={pt.bedId}
                      type="button"
                      onClick={() => handleSelectAdmitted(pt)}
                      className={`p-3 rounded-lg border text-left transition-colors flex flex-col gap-1 ${
                        selected
                          ? 'wl-border wl-soft-bg'
                          : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[12px] font-semibold wl-text">
                          {pt.bedId} · {pt.wardType}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                            pt.billSettled
                              ? 'bg-[#ECFDF5] text-[#065F46]'
                              : 'bg-[#FFFBEB] text-[#92400E]'
                          }`}
                        >
                          {pt.billSettled ? 'Bill Settled' : 'Bill Open'}
                        </span>
                      </div>
                      <p className="font-semibold text-[13px] text-[#0F172A]">{pt.patientName}</p>
                      <p className="font-mono text-[11px] text-[#64748B]">{pt.uhid}</p>
                      <div className="flex justify-between items-center text-[11px] text-[#475569] pt-1 border-t border-[#E2E8F0]">
                        <span>{pt.attendingDoctor}</span>
                        <span className="font-mono font-semibold">
                          ₹{pt.runningBill.toLocaleString('en-IN')}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Pane: Full Structured Discharge Form */}
          <div className="lg:col-span-9 bg-white border border-[#E2E8F0] rounded-lg p-4 sm:p-5 flex flex-col gap-5">
            {!selectedPatient ? (
              <div className="py-14 text-center">
                <p className="text-[15px] font-semibold text-[#0F172A]">
                  Select an admitted inpatient to prepare discharge
                </p>
                <p className="text-[13px] text-[#64748B] mt-1">
                  Once admitted in IPD Ward, the patient appears on the left with their running bill and bed details.
                </p>
              </div>
            ) : (
              <>
                {/* Section 0: Patient Banner & Billing Status */}
                <div className="p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-[17px] text-[#0F172A]">
                        {selectedPatient.patientName}
                      </h3>
                      <span className="font-mono text-[12px] wl-text">{selectedPatient.uhid}</span>
                      {selectedPatient.ageGender && (
                        <span className="text-[12px] text-[#475569]">
                          ({selectedPatient.ageGender})
                        </span>
                      )}
                    </div>
                    <p className="text-[12px] text-[#475569] mt-0.5">
                      Bed <strong>{selectedPatient.bedId}</strong> ({selectedPatient.wardType}) ·
                      Doctor: <strong>{selectedPatient.attendingDoctor}</strong> · Day{' '}
                      {selectedPatient.dayCount} · Running Bill:{' '}
                      <strong className="font-mono">
                        ₹{selectedPatient.runningBill.toLocaleString('en-IN')}
                      </strong>
                    </p>
                  </div>

                  {selectedPatient.billSettled ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] font-semibold text-[12px]">
                      <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      <span>Final Bill Settled</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={onNavigateToBilling}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] font-semibold text-[12px] hover:opacity-90"
                    >
                      <AlertCircle className="w-4 h-4" aria-hidden="true" />
                      <span>Bill Unsettled · Settle in Billing &rarr;</span>
                    </button>
                  )}
                </div>

                {/* Section 1: Discharge Type, Date & Condition */}
                <div className="flex flex-col gap-3">
                  <h4 className="font-semibold text-[13px] text-[#0F172A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                    1. Discharge Details &amp; Condition
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Discharge Type *
                      </label>
                      <select
                        value={dischargeType}
                        onChange={(e) =>
                          setDischargeType(e.target.value as DischargeRecord['dischargeType'])
                        }
                        className="w-full rounded border border-[#E2E8F0] bg-white text-base sm:text-[13px] min-h-[42px] lg:min-h-0 px-2.5 py-2"
                      >
                        {DISCHARGE_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Discharge Date &amp; Time *
                      </label>
                      <input
                        type="datetime-local"
                        value={dischargeDate}
                        onChange={(e) => setDischargeDate(e.target.value)}
                        className="w-full rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-2"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Condition at Discharge *
                      </label>
                      <select
                        value={conditionAtDischarge}
                        onChange={(e) =>
                          setConditionAtDischarge(
                            e.target.value as DischargeRecord['conditionAtDischarge']
                          )
                        }
                        className="w-full rounded border border-[#E2E8F0] bg-white text-base sm:text-[13px] min-h-[42px] lg:min-h-0 px-2.5 py-2"
                      >
                        {CONDITION_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Section 2: Vitals at Discharge */}
                <div className="flex flex-col gap-3">
                  <h4 className="font-semibold text-[13px] text-[#0F172A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                    2. Vitals at Discharge
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Blood Pressure (BP)
                      </label>
                      <input
                        type="text"
                        placeholder="120/80 mmHg"
                        value={bp}
                        onChange={(e) => setBp(e.target.value)}
                        className="w-full rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Pulse Rate
                      </label>
                      <input
                        type="text"
                        placeholder="76 bpm"
                        value={pulse}
                        onChange={(e) => setPulse(e.target.value)}
                        className="w-full rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Temperature
                      </label>
                      <input
                        type="text"
                        placeholder="98.6 °F"
                        value={temp}
                        onChange={(e) => setTemp(e.target.value)}
                        className="w-full rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        SpO2 (%)
                      </label>
                      <input
                        type="text"
                        placeholder="99%"
                        value={spo2}
                        onChange={(e) => setSpo2(e.target.value)}
                        className="w-full rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 3: Clinical Summary & Diagnosis */}
                <div className="flex flex-col gap-3">
                  <h4 className="font-semibold text-[13px] text-[#0F172A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                    3. Final Diagnosis &amp; Clinical Summary
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Final Diagnosis *
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Community-Acquired Pneumonia (Resolved)"
                        value={finalDiagnosis}
                        onChange={(e) => setFinalDiagnosis(e.target.value)}
                        className="w-full rounded border border-[#E2E8F0] text-base sm:text-[13px] min-h-[42px] lg:min-h-0 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        ICD-10 Code (Optional)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. J18.9"
                        value={icdCode}
                        onChange={(e) => setIcdCode(e.target.value)}
                        className="w-full rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-3 py-2"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                      Chief Complaints &amp; Admission History
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Presenting symptoms, duration, and relevant past medical history..."
                      value={chiefComplaints}
                      onChange={(e) => setChiefComplaints(e.target.value)}
                      className="w-full rounded border border-[#E2E8F0] text-base sm:text-[13px] px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                      Hospital Course &amp; Treatment Given *
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Summary of clinical progress, IV antibiotics/medications administered, key lab/radiology findings, and response to treatment..."
                      value={hospitalCourse}
                      onChange={(e) => setHospitalCourse(e.target.value)}
                      className="w-full rounded border border-[#E2E8F0] text-base sm:text-[13px] px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                      Procedures / Surgeries Performed (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. None / Laparoscopic Appendectomy on Day 1"
                      value={proceduresPerformed}
                      onChange={(e) => setProceduresPerformed(e.target.value)}
                      className="w-full rounded border border-[#E2E8F0] text-base sm:text-[13px] min-h-[42px] lg:min-h-0 px-3 py-2"
                    />
                  </div>
                </div>

                {/* Section 4: Take-Home Medications (Discharge Rx) */}
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-1.5">
                    <h4 className="font-semibold text-[13px] text-[#0F172A] uppercase tracking-wider">
                      4. Take-Home Medications (Discharge Prescription)
                    </h4>
                    <button
                      type="button"
                      onClick={addMedRow}
                      className="inline-flex items-center gap-1 text-[12px] font-semibold wl-text hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Medicine</span>
                    </button>
                  </div>

                  <div className="flex flex-col gap-2">
                    {takeHomeMeds.map((med, idx) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          placeholder="Medicine Name (e.g. Tab. Augmentin 625mg)"
                          value={med.name}
                          onChange={(e) => updateMedRow(idx, 'name', e.target.value)}
                          className="sm:col-span-4 rounded border border-[#E2E8F0] text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                        />
                        <input
                          type="text"
                          placeholder="Dose (1-0-1)"
                          value={med.dose}
                          onChange={(e) => updateMedRow(idx, 'dose', e.target.value)}
                          className="sm:col-span-2 rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                        />
                        <input
                          type="text"
                          placeholder="Duration (5 Days)"
                          value={med.duration}
                          onChange={(e) => updateMedRow(idx, 'duration', e.target.value)}
                          className="sm:col-span-2 rounded border border-[#E2E8F0] text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                        />
                        <input
                          type="text"
                          placeholder="Instructions (After Food)"
                          value={med.instructions}
                          onChange={(e) => updateMedRow(idx, 'instructions', e.target.value)}
                          className="sm:col-span-3 rounded border border-[#E2E8F0] text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                        />
                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => removeMedRow(idx)}
                            className="p-2 sm:p-1.5 text-[#64748B] hover:text-[#DC2626]"
                            aria-label="Remove medicine row"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <label className="inline-flex items-center gap-2 text-[12px] font-medium text-[#0F172A] cursor-pointer w-fit">
                    <input
                      type="checkbox"
                      checked={pushMedsToPharmacy}
                      onChange={(e) => setPushMedsToPharmacy(e.target.checked)}
                      className="rounded accent-[#0F766E]"
                    />
                    <span>Send take-home medicines to Pharmacy counter for dispensing</span>
                  </label>
                </div>

                {/* Section 5: Home Care Advice & Follow-Up */}
                <div className="flex flex-col gap-3">
                  <h4 className="font-semibold text-[13px] text-[#0F172A] uppercase tracking-wider border-b border-[#E2E8F0] pb-1.5">
                    5. Home Care Advice &amp; Follow-Up Plan
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Diet &amp; Activity Instructions
                      </label>
                      <textarea
                        rows={2}
                        placeholder="e.g. Soft normal diet, plenty of fluids, avoid strenuous activity for 1 week"
                        value={dietAndActivity}
                        onChange={(e) => setDietAndActivity(e.target.value)}
                        className="w-full rounded border border-[#E2E8F0] text-base sm:text-[13px] px-3 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Emergency Warning Signs (Return Immediately If)
                      </label>
                      <textarea
                        rows={2}
                        placeholder="e.g. High fever >101°F, shortness of breath, chest pain, persistent vomiting"
                        value={emergencyWarnings}
                        onChange={(e) => setEmergencyWarnings(e.target.value)}
                        className="w-full rounded border border-[#E2E8F0] text-base sm:text-[13px] px-3 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Follow-Up Appointment Date
                      </label>
                      <input
                        type="date"
                        value={followUpDate}
                        onChange={(e) => setFollowUpDate(e.target.value)}
                        className="w-full rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-3 py-1.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                        Follow-Up Doctor
                      </label>
                      <input
                        type="text"
                        placeholder="Doctor Name"
                        value={followUpDoctor}
                        onChange={(e) => setFollowUpDoctor(e.target.value)}
                        className="w-full rounded border border-[#E2E8F0] text-base sm:text-[13px] min-h-[42px] lg:min-h-0 px-3 py-1.5"
                      />
                    </div>
                  </div>
                </div>

                {/* Section 6: Pre-Discharge Clearance Checklist */}
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-1.5">
                    <h4 className="font-semibold text-[13px] text-[#0F172A] uppercase tracking-wider">
                      6. Pre-Discharge Clearance Checklist
                    </h4>
                    <span className="font-mono text-[11px] font-semibold wl-text">
                      {completedChecklistCount} / 5 Cleared
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {(
                      [
                        ['billSettled', 'Final Bill Settled'],
                        ['pharmacyCleared', 'Pharmacy Returns / Take-Home Cleared'],
                        ['reportsHandedOver', 'Lab & Radiology Reports Handed Over'],
                        ['cannulaRemoved', 'IV Cannula / Catheter / Devices Removed'],
                        ['summarySigned', 'Discharge Summary Reviewed & Signed'],
                      ] as const
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        className={`flex items-center gap-2 p-2.5 rounded-md border text-[12px] font-medium cursor-pointer transition-colors ${
                          clearance[key]
                            ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                            : 'bg-[#F8FAFC] border-[#E2E8F0] text-[#475569]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={clearance[key]}
                          onChange={(e) =>
                            setClearance((prev) => ({ ...prev, [key]: e.target.checked }))
                          }
                          className="rounded accent-[#0F766E]"
                        />
                        <span>{label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Submit Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E2E8F0]">
                  <p className="text-[12px] text-[#64748B]">
                    Completing discharge saves the clinical summary to the patient&apos;s timeline and releases bed{' '}
                    <strong className="font-mono text-[#0F172A]">{selectedPatient.bedId}</strong>.
                  </p>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSubmitDischarge()}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] lg:min-h-0 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95 disabled:opacity-50"
                  >
                    <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
                    <span>{submitting ? 'Completing Discharge...' : 'Complete Discharge & Release Bed'}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* VIEW 2: COMPLETED DISCHARGES & PRINTABLE SUMMARY */}
      {activeView === 'completed' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
          {/* Left History List */}
          <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-3">
            <div className="relative">
              <Search
                className="w-4 h-4 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                placeholder="Search by patient, UHID, or diagnosis..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] text-base sm:text-[12px]"
              />
            </div>

            {filteredCompleted.length === 0 ? (
              <div className="p-6 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] text-center">
                <FileText className="w-6 h-6 text-[#94A3B8] mx-auto mb-1.5" aria-hidden="true" />
                <p className="text-[13px] font-semibold text-[#0F172A]">No completed discharges yet</p>
                <p className="text-[12px] text-[#64748B] mt-1">
                  Discharged patient summaries will be stored here permanently for printing and follow-up reference.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-2 max-h-[600px] overflow-y-auto">
                {filteredCompleted.map((rec) => {
                  const selected = rec.id === activeSummary?.id;
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => setSelectedDischargeId(rec.id)}
                      className={`p-3 rounded-lg border text-left transition-colors ${
                        selected
                          ? 'wl-border wl-soft-bg'
                          : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="flex justify-between items-center gap-2">
                        <span className="font-semibold text-[13px] text-[#0F172A]">
                          {rec.patientName}
                        </span>
                        <span className="font-mono text-[11px] wl-text">{rec.bedId}</span>
                      </div>
                      <p className="font-mono text-[11px] text-[#64748B] mt-0.5">
                        {rec.uhid} · {rec.dischargeType}
                      </p>
                      <p className="text-[12px] text-[#475569] truncate mt-1">
                        {rec.finalDiagnosis}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Printable Discharge Summary */}
          <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-lg p-4 sm:p-6 flex flex-col gap-5">
            {!activeSummary ? (
              <div className="py-14 text-center">
                <p className="text-[14px] font-semibold text-[#0F172A]">
                  Select a discharge record to view or print the summary
                </p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-[#0F172A] pb-4">
                  <div>
                    <p className="text-[11px] font-semibold wl-text uppercase tracking-wider">
                      {hospitalName}
                    </p>
                    <h3 className="font-bold text-[18px] sm:text-[20px] text-[#0F172A]">
                      DISCHARGE SUMMARY
                    </h3>
                    <p className="font-mono text-[11px] text-[#64748B] mt-0.5">
                      Discharge No: {activeSummary.dischargeNumber || activeSummary.id}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      window.print();
                      onToast(`Printing Discharge Summary for ${activeSummary.patientName}`);
                    }}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 min-h-[42px] lg:min-h-0 rounded-md wl-bg text-white font-semibold text-[12px] hover:opacity-95"
                  >
                    <Printer className="w-4 h-4" aria-hidden="true" />
                    <span>Print Discharge Summary</span>
                  </button>
                </div>

                {/* Patient & Stay Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[12px]">
                  <div>
                    <span className="text-[#64748B] block text-[11px]">Patient Name</span>
                    <strong className="text-[#0F172A]">{activeSummary.patientName}</strong>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[11px]">UHID</span>
                    <strong className="font-mono text-[#0F172A]">{activeSummary.uhid}</strong>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[11px]">Ward / Bed</span>
                    <strong className="font-mono text-[#0F172A]">
                      {activeSummary.bedId} ({activeSummary.wardType})
                    </strong>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[11px]">Attending Doctor</span>
                    <strong className="text-[#0F172A]">{activeSummary.attendingDoctor}</strong>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[11px]">Discharge Type</span>
                    <strong className="text-[#0F172A]">{activeSummary.dischargeType}</strong>
                  </div>
                  <div>
                    <span className="text-[#64748B] block text-[11px]">Condition at Discharge</span>
                    <strong className="text-[#065F46]">{activeSummary.conditionAtDischarge}</strong>
                  </div>
                </div>

                {/* Vitals Row */}
                <div className="flex flex-wrap gap-2 font-mono text-[12px]">
                  <span className="px-2.5 py-1 rounded bg-[#F8FAFC] border border-[#E2E8F0]">
                    BP: {activeSummary.vitals.bp}
                  </span>
                  <span className="px-2.5 py-1 rounded bg-[#F8FAFC] border border-[#E2E8F0]">
                    Pulse: {activeSummary.vitals.pulse}
                  </span>
                  <span className="px-2.5 py-1 rounded bg-[#F8FAFC] border border-[#E2E8F0]">
                    Temp: {activeSummary.vitals.temp}
                  </span>
                  <span className="px-2.5 py-1 rounded bg-[#F8FAFC] border border-[#E2E8F0]">
                    SpO2: {activeSummary.vitals.spo2}
                  </span>
                </div>

                {/* Clinical Sections */}
                <div className="flex flex-col gap-3 text-[13px]">
                  <div>
                    <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                      Final Diagnosis
                    </p>
                    <p className="font-semibold text-[#0F172A] mt-0.5">
                      {activeSummary.finalDiagnosis}
                      {activeSummary.icdCode ? ` (ICD-10: ${activeSummary.icdCode})` : ''}
                    </p>
                  </div>

                  {activeSummary.chiefComplaints && (
                    <div>
                      <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                        Chief Complaints
                      </p>
                      <p className="text-[#334155] mt-0.5">{activeSummary.chiefComplaints}</p>
                    </div>
                  )}

                  <div>
                    <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                      Hospital Course &amp; Treatment Summary
                    </p>
                    <p className="text-[#334155] mt-0.5 whitespace-pre-line">
                      {activeSummary.hospitalCourse}
                    </p>
                  </div>

                  {activeSummary.proceduresPerformed && (
                    <div>
                      <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                        Procedures Performed
                      </p>
                      <p className="text-[#334155] mt-0.5">{activeSummary.proceduresPerformed}</p>
                    </div>
                  )}
                </div>

                {/* Take-Home Medications Table */}
                {activeSummary.takeHomeMeds.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                      Take-Home Medications
                    </p>
                    <div className="w-full overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                      <div className="min-w-[640px] border border-[#E2E8F0] rounded-lg overflow-hidden">
                        <table className="w-full text-left border-collapse text-[12px]">
                          <thead>
                            <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                              <th className="px-3 py-2 font-semibold text-[#475569]">Medicine</th>
                              <th className="px-3 py-2 font-semibold text-[#475569]">Dose</th>
                              <th className="px-3 py-2 font-semibold text-[#475569]">Duration</th>
                              <th className="px-3 py-2 font-semibold text-[#475569]">Instructions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E2E8F0]">
                            {activeSummary.takeHomeMeds.map((m, idx) => (
                              <tr key={idx}>
                                <td className="px-3 py-2 font-semibold text-[#0F172A]">{m.name}</td>
                                <td className="px-3 py-2 font-mono">{m.dose}</td>
                                <td className="px-3 py-2">{m.duration}</td>
                                <td className="px-3 py-2 text-[#475569]">{m.instructions}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {/* Home Care & Follow-Up */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12px] p-3.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                  {activeSummary.dietAndActivity && (
                    <div>
                      <span className="font-semibold text-[#475569] block mb-0.5">
                        Diet &amp; Activity Advice
                      </span>
                      <p className="text-[#0F172A]">{activeSummary.dietAndActivity}</p>
                    </div>
                  )}
                  {activeSummary.emergencyWarnings && (
                    <div>
                      <span className="font-semibold text-[#991B1B] block mb-0.5">
                        Emergency Warning Signs
                      </span>
                      <p className="text-[#0F172A]">{activeSummary.emergencyWarnings}</p>
                    </div>
                  )}
                  <div>
                    <span className="font-semibold text-[#475569] block mb-0.5">Follow-Up Date</span>
                    <p className="font-mono text-[#0F172A]">
                      {activeSummary.followUpDate || 'As advised'}
                    </p>
                  </div>
                  <div>
                    <span className="font-semibold text-[#475569] block mb-0.5">
                      Follow-Up Doctor
                    </span>
                    <p className="text-[#0F172A]">
                      {activeSummary.followUpDoctor || activeSummary.attendingDoctor}
                    </p>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
