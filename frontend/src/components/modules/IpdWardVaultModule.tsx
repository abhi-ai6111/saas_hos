import { useEffect, useState } from 'react';
import { ClipboardCheck, FileText, Plus, Upload } from 'lucide-react';
import { medosApi } from '../../services/apiClient';
import type { FamilyMember, StaffMember, WardBed } from '../../types/medos';

interface IpdWardVaultModuleProps {
  activeMember: FamilyMember | null;
  staffList: StaffMember[];
  onNavigateToDischarge: () => void;
  onToast: (msg: string) => void;
}

export function IpdWardVaultModule({
  activeMember,
  staffList,
  onNavigateToDischarge,
  onToast,
}: IpdWardVaultModuleProps) {
  const doctorOptions = staffList
    .filter((s) => s.role.toLowerCase().includes('doctor'))
    .map((s) => s.name);

  const [beds, setBeds] = useState<WardBed[]>([]);
  const [occupiedCount, setOccupiedCount] = useState(0);
  const [availableCount, setAvailableCount] = useState(0);
  const [selectedBedId, setSelectedBedId] = useState<string>('');
  const [admittingBedId, setAdmittingBedId] = useState<string | null>(null);
  const [admitName, setAdmitName] = useState('');
  const [admitUhid, setAdmitUhid] = useState('');
  const [admitDoctor, setAdmitDoctor] = useState('');
  const [admitReason, setAdmitReason] = useState('');
  const [admitDailyRate, setAdmitDailyRate] = useState('4500');
  const [roundNoteDraft, setRoundNoteDraft] = useState('');

  useEffect(() => {
    if (!admitDoctor && doctorOptions.length > 0) {
      setAdmitDoctor(doctorOptions[0]);
    }
  }, [doctorOptions.join('|')]);

  const loadBeds = async () => {
    try {
      const res = await medosApi.getIpdBeds();
      setBeds(res.beds);
      setOccupiedCount(res.occupiedCount);
      setAvailableCount(res.availableCount);
      const current =
        res.beds.find((b) => b.bedId === selectedBedId) ||
        res.beds.find((b) => b.status === 'Occupied') ||
        res.beds[0];
      if (current) {
        setSelectedBedId(current.bedId);
        setRoundNoteDraft(current.nursingNote || '');
      }
    } catch {
      // Handled by apiClient
    }
  };

  useEffect(() => {
    void loadBeds();
  }, []);

  const selectedBed = beds.find((b) => b.bedId === selectedBedId) || beds[0] || null;

  const openAdmitForm = (bed: WardBed) => {
    setAdmittingBedId(bed.bedId);
    setAdmitName(activeMember?.name || '');
    setAdmitUhid(activeMember?.uhid || '');
    setAdmitDoctor(doctorOptions[0] || '');
    setAdmitReason('');
    setAdmitDailyRate(bed.wardType === 'ICU' ? '8500' : bed.wardType === 'Private' ? '4500' : '2200');
  };

  const handleConfirmAdmit = async () => {
    if (!admittingBedId || !admitName.trim()) {
      onToast('Enter patient name to complete bed admission.');
      return;
    }
    try {
      await medosApi.admitIpdPatient(admittingBedId, {
        patientName: admitName.trim(),
        uhid: admitUhid.trim() || `MED-2026-${Date.now().toString().slice(-6)}`,
        doctor: admitDoctor.trim() || 'Attending Doctor',
        admissionReason: admitReason.trim() || undefined,
        dailyRate: Number(admitDailyRate) > 0 ? Number(admitDailyRate) : undefined,
      });
      await loadBeds();
      setSelectedBedId(admittingBedId);
      setAdmittingBedId(null);
      setAdmitName('');
      setAdmitUhid('');
      setAdmitReason('');
      onToast(`Admitted ${admitName.trim()} to bed ${admittingBedId}`);
    } catch {
      // Handled by apiClient
    }
  };

  const handleSaveRoundNote = async () => {
    if (!selectedBed || !roundNoteDraft.trim()) {
      onToast('Enter a nursing round note before saving.');
      return;
    }
    try {
      await medosApi.saveIpdRoundNote(selectedBed.bedId, roundNoteDraft.trim());
      await loadBeds();
      onToast(`Nursing round note saved for ${selectedBed.bedId}`);
    } catch {
      // Handled by apiClient
    }
  };

  const handleUploadVaultDoc = async (file: File) => {
    if (!selectedBed) return;
    try {
      const res = await medosApi.uploadIpdVaultDoc(selectedBed.bedId, file);
      await loadBeds();
      onToast(`Uploaded ${res.fileName} to ${selectedBed.bedId} patient chart`);
    } catch {
      // Handled by apiClient
    }
  };

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div>
          <h2 className="font-bold text-[20px] sm:text-[24px] leading-tight text-[#0F172A] tracking-tight">
            IPD Ward, Live Bed Map &amp; Patient Chart
          </h2>
          <p className="text-[13px] sm:text-[14px] text-[#475569] mt-0.5">
            Admit patients to ICU, Private, or General ward beds, log daily nursing rounds, and attach inpatient documents.
          </p>
        </div>
        <div className="flex items-center gap-3 text-[12px] font-semibold">
          <span className="text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] px-3 py-1 rounded-md tabular-nums">
            Occupied: {occupiedCount}
          </span>
          <span className="text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-1 rounded-md tabular-nums">
            Available: {availableCount}
          </span>
        </div>
      </div>

      {admittingBedId && (
        <div className="bg-white border wl-border rounded-lg p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-[15px] wl-text">Admit Patient to Bed {admittingBedId}</h3>
            {activeMember && (
              <span className="text-[11px] text-[#64748B]">
                Pre-filled with active patient: <strong>{activeMember.name}</strong> ({activeMember.uhid})
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                Patient Name *
              </label>
              <input
                type="text"
                placeholder="Patient Full Name"
                value={admitName}
                onChange={(e) => setAdmitName(e.target.value)}
                className="w-full rounded border border-[#E2E8F0] text-base sm:text-[13px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">UHID</label>
              <input
                type="text"
                placeholder="MED-2026-000101"
                value={admitUhid}
                onChange={(e) => setAdmitUhid(e.target.value)}
                className="w-full rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                Attending Doctor
              </label>
              {doctorOptions.length > 0 ? (
                <select
                  value={admitDoctor}
                  onChange={(e) => setAdmitDoctor(e.target.value)}
                  className="w-full rounded border border-[#E2E8F0] bg-white text-base sm:text-[13px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                >
                  {doctorOptions.map((doc) => (
                    <option key={doc} value={doc}>
                      {doc}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  placeholder="Doctor Name"
                  value={admitDoctor}
                  onChange={(e) => setAdmitDoctor(e.target.value)}
                  className="w-full rounded border border-[#E2E8F0] bg-white text-base sm:text-[13px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                />
              )}
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                Reason / Diagnosis
              </label>
              <input
                type="text"
                placeholder="e.g. Viral Fever Observation"
                value={admitReason}
                onChange={(e) => setAdmitReason(e.target.value)}
                className="w-full rounded border border-[#E2E8F0] text-base sm:text-[13px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                Daily Bed Rate (₹)
              </label>
              <input
                type="number"
                min={0}
                value={admitDailyRate}
                onChange={(e) => setAdmitDailyRate(e.target.value)}
                className="w-full rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
              />
            </div>
          </div>
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
            <button
              type="button"
              onClick={() => setAdmittingBedId(null)}
              className="px-3.5 py-2 sm:py-1.5 min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] text-[12px] font-semibold text-[#475569]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmAdmit}
              className="px-4 py-2 sm:py-1.5 min-h-[42px] lg:min-h-0 rounded wl-bg text-white font-semibold text-[12px]"
            >
              Confirm Admission
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
        <div className="lg:col-span-7 xl:col-span-8 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 items-stretch">
          {beds.map((bed) => {
            const isSelected = bed.bedId === selectedBed?.bedId;
            if (bed.status === 'Available') {
              return (
                <article
                  key={bed.bedId}
                  className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg p-3.5 flex flex-col justify-between gap-2 h-full"
                >
                  <div className="flex justify-between items-center">
                    <span className="font-mono text-[13px] font-semibold text-[#065F46]">{bed.bedId}</span>
                    <span className="text-[11px] font-semibold text-[#065F46]">Available</span>
                  </div>
                  <p className="text-[12px] text-[#065F46]">{bed.wardType} Ward · Ready</p>
                  <button
                    type="button"
                    onClick={() => openAdmitForm(bed)}
                    className="w-full py-2 sm:py-1.5 min-h-[40px] lg:min-h-0 rounded wl-bg text-white font-semibold text-[12px] inline-flex items-center justify-center gap-1 hover:opacity-95"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Admit Patient</span>
                  </button>
                </article>
              );
            }

            return (
              <button
                key={bed.bedId}
                type="button"
                onClick={() => {
                  setSelectedBedId(bed.bedId);
                  setRoundNoteDraft(bed.nursingNote || '');
                }}
                className={`text-left bg-white rounded-lg p-3.5 flex flex-col justify-between gap-2 h-full transition-colors ${
                  isSelected ? 'border-2 wl-border' : 'border border-[#E2E8F0] hover:bg-[#F8FAFC]'
                }`}
              >
                <div className="flex justify-between items-center w-full">
                  <span className={`font-mono text-[13px] font-semibold ${isSelected ? 'wl-text' : 'text-[#0F172A]'}`}>
                    {bed.bedId}
                  </span>
                  <span className="text-[11px] font-semibold text-[#991B1B]">Day {bed.dayCount || 1}</span>
                </div>
                <div>
                  <p className="font-semibold text-[14px] text-[#0F172A]">{bed.patientName}</p>
                  <p className="font-mono text-[11px] text-[#64748B]">{bed.uhid}</p>
                  <p className="text-[12px] text-[#475569] mt-0.5">{bed.doctor}</p>
                  {bed.admissionReason && (
                    <p className="text-[11px] text-[#64748B] truncate mt-0.5">{bed.admissionReason}</p>
                  )}
                </div>
                <p className="font-mono text-[13px] font-semibold text-[#0F172A] border-t border-[#E2E8F0] pt-2 w-full tabular-nums">
                  ₹{(bed.runningBill || 0).toLocaleString('en-IN')}
                </p>
              </button>
            );
          })}
        </div>

        {/* Right Pane: Selected Bed Chart & Documents */}
        <div className="lg:col-span-5 xl:col-span-4 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-3">
          {!selectedBed || selectedBed.status === 'Available' ? (
            <div className="py-10 text-center">
              <p className="text-[14px] font-semibold text-[#0F172A]">
                {selectedBed ? `${selectedBed.bedId} is currently available` : 'No occupied beds'}
              </p>
              <p className="text-[12px] text-[#64748B] mt-1">
                Click &ldquo;+ Admit Patient&rdquo; on any available ward bed to start inpatient care and open their bedside chart.
              </p>
            </div>
          ) : (
            <>
              <div className="flex justify-between items-start border-b border-[#E2E8F0] pb-2.5 gap-2">
                <div>
                  <h3 className="font-semibold text-[17px] text-[#0F172A]">
                    {selectedBed.bedId} · {selectedBed.patientName}
                  </h3>
                  <p className="text-[12px] text-[#64748B]">
                    {selectedBed.doctor}
                    {selectedBed.admissionReason ? ` · ${selectedBed.admissionReason}` : ''}
                  </p>
                </div>
                {selectedBed.uhid && <span className="font-mono text-[11px] wl-text">{selectedBed.uhid}</span>}
              </div>

              {/* Uploaded Inpatient Documents */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-[12px] text-[#0F172A]">
                    Inpatient Chart Documents ({selectedBed.vaultDocuments?.length || 0})
                  </p>
                  <label className="inline-flex items-center gap-1 py-1 px-2.5 rounded border border-[#CBD5E1] bg-[#F8FAFC] text-[11px] font-semibold text-[#0F172A] cursor-pointer hover:bg-[#F1F5F9]">
                    <Upload className="w-3 h-3" aria-hidden="true" />
                    <span>Upload File</span>
                    <input
                      type="file"
                      accept=".pdf,.dcm,.jpg,.png"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadVaultDoc(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {!selectedBed.vaultDocuments || selectedBed.vaultDocuments.length === 0 ? (
                  <p className="text-[12px] text-[#64748B] p-3 rounded bg-[#F8FAFC] border border-dashed border-[#CBD5E1] text-center">
                    No ward scans or clinical PDFs uploaded yet.
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                    {selectedBed.vaultDocuments.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-2 p-2 rounded border border-[#E2E8F0] bg-[#F8FAFC]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 wl-text shrink-0" aria-hidden="true" />
                          <span className="text-[12px] font-medium text-[#0F172A] truncate">
                            {doc.fileName}
                          </span>
                        </div>
                        <a
                          href={doc.publicUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-semibold wl-text hover:underline shrink-0"
                        >
                          View
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Nursing Round Note */}
              <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-[12px] text-[#0F172A]">Daily Nursing Round Note</p>
                  <button
                    type="button"
                    onClick={handleSaveRoundNote}
                    className="text-[11px] font-semibold wl-text hover:underline"
                  >
                    Save Round Note
                  </button>
                </div>
                <textarea
                  rows={3}
                  placeholder="Record vitals, IV fluids, medications administered, and patient observations..."
                  value={roundNoteDraft}
                  onChange={(e) => setRoundNoteDraft(e.target.value)}
                  className="w-full rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] text-[#0F172A] p-2"
                />
              </div>

              <button
                type="button"
                onClick={onNavigateToDischarge}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-3 min-h-[44px] lg:min-h-0 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95"
              >
                <ClipboardCheck className="w-4 h-4" aria-hidden="true" />
                <span>Proceed to Discharge Module &rarr;</span>
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
