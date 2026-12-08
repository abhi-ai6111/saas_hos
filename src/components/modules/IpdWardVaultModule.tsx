import { useEffect, useState } from 'react';
import { FileDown, Plus, Upload } from 'lucide-react';
import { DESIGN_IMAGES } from '../../data/initialData';
import { medosApi } from '../../services/apiClient';
import type { WardBed } from '../../types/medos';
import { ResilientImage } from '../ResilientImage';

interface IpdWardVaultModuleProps {
  onToast: (msg: string) => void;
}

export function IpdWardVaultModule({ onToast }: IpdWardVaultModuleProps) {
  const [beds, setBeds] = useState<Array<WardBed & { nursingNote?: string }>>([]);
  const [occupiedCount, setOccupiedCount] = useState(34);
  const [availableCount, setAvailableCount] = useState(12);
  const [selectedBedId, setSelectedBedId] = useState<string>('ICU-04');
  const [admittingBedId, setAdmittingBedId] = useState<string | null>(null);
  const [admitName, setAdmitName] = useState('');
  const [admitUhid, setAdmitUhid] = useState('MED-2026-00101');
  const [admitDoctor, setAdmitDoctor] = useState('Dr. Rajesh Sharma');
  const [roundNoteDraft, setRoundNoteDraft] = useState('');

  const loadBeds = async () => {
    try {
      const res = await medosApi.getIpdBeds();
      setBeds(res.beds);
      setOccupiedCount(res.occupiedCount);
      setAvailableCount(res.availableCount);
      const current = res.beds.find((b) => b.bedId === selectedBedId) || res.beds[0];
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

  const selectedBed = beds.find((b) => b.bedId === selectedBedId) || beds[0];

  const handleConfirmAdmit = async () => {
    if (!admittingBedId || !admitName.trim()) {
      onToast('Enter patient name to complete bed admission.');
      return;
    }
    try {
      await medosApi.admitIpdPatient(admittingBedId, {
        patientName: admitName.trim(),
        uhid: admitUhid.trim(),
        doctor: admitDoctor,
      });
      await loadBeds();
      setSelectedBedId(admittingBedId);
      setAdmittingBedId(null);
      setAdmitName('');
      onToast(`Admitted ${admitName.trim()} to ${admittingBedId}`);
    } catch {
      // Handled by apiClient
    }
  };

  const handleSaveRoundNote = async () => {
    if (!selectedBed || !roundNoteDraft.trim()) return;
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
      onToast(`Uploaded ${res.fileName} to ${selectedBed.bedId} Patient Vault`);
    } catch {
      // Handled by apiClient
    }
  };

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-bold text-[24px] leading-tight text-[#0F172A] tracking-tight">
            IPD Ward, Live Bed Map &amp; Patient Vault
          </h2>
          <p className="text-[14px] text-[#475569] mt-0.5">
            Live ward occupancy, daily nursing rounds, and patient medical document vault.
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
        <div className="bg-white border wl-border rounded-lg p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-[#475569] mb-1">
              Admitting to {admittingBedId} — Patient Name
            </label>
            <input
              type="text"
              placeholder="Patient Full Name"
              value={admitName}
              onChange={(e) => setAdmitName(e.target.value)}
              className="w-full rounded border border-[#E2E8F0] text-[13px] px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#475569] mb-1">UHID</label>
            <input
              type="text"
              value={admitUhid}
              onChange={(e) => setAdmitUhid(e.target.value)}
              className="w-full rounded border border-[#E2E8F0] font-mono text-[12px] px-2.5 py-1.5"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#475569] mb-1">Attending Doctor</label>
            <select
              value={admitDoctor}
              onChange={(e) => setAdmitDoctor(e.target.value)}
              className="w-full rounded border border-[#E2E8F0] bg-white text-[13px] px-2.5 py-1.5"
            >
              <option>Dr. Rajesh Sharma</option>
              <option>Dr. Meera Iyer</option>
            </select>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleConfirmAdmit}
              className="flex-1 py-1.5 rounded wl-bg text-white font-semibold text-[12px]"
            >
              Confirm Admit
            </button>
            <button
              type="button"
              onClick={() => setAdmittingBedId(null)}
              className="px-3 py-1.5 rounded border border-[#E2E8F0] text-[12px] font-semibold text-[#475569]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-stretch">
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
                    onClick={() => setAdmittingBedId(bed.bedId)}
                    className="w-full py-1.5 rounded wl-bg text-white font-semibold text-[12px] inline-flex items-center justify-center gap-1 hover:opacity-95"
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
                  <span className="text-[11px] font-semibold text-[#991B1B]">Day {bed.dayCount}</span>
                </div>
                <div>
                  <p className="font-semibold text-[14px] text-[#0F172A]">{bed.patientName}</p>
                  <p className="font-mono text-[11px] text-[#64748B]">{bed.uhid}</p>
                  <p className="text-[12px] text-[#475569] mt-0.5">{bed.doctor}</p>
                </div>
                <p className="font-mono text-[13px] font-semibold text-[#0F172A] border-t border-[#E2E8F0] pt-2 w-full tabular-nums">
                  ₹{(bed.runningBill || 0).toLocaleString('en-IN')}
                </p>
              </button>
            );
          })}
        </div>

        {/* Right Pane: Selected Patient Vault */}
        {selectedBed && (
          <div className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-3">
            <div className="flex justify-between items-center border-b border-[#E2E8F0] pb-2">
              <h3 className="font-semibold text-[17px] text-[#0F172A]">
                {selectedBed.bedId} · {selectedBed.patientName || 'Available Bed'}
              </h3>
              {selectedBed.uhid && <span className="font-mono text-[11px] wl-text">{selectedBed.uhid}</span>}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="border border-[#E2E8F0] rounded p-2 bg-[#F8FAFC]">
                <ResilientImage
                  src={DESIGN_IMAGES.chestXray}
                  alt="Chest X-Ray"
                  fallbackType="xray"
                  fallbackLabel="Chest X-Ray PA.dcm"
                  className="w-full h-24 object-cover rounded mb-1.5"
                />
                <p className="font-semibold text-[12px] text-[#0F172A]">Chest X-Ray PA.dcm</p>
                <p className="text-[11px] text-[#64748B]">Synced from Radiology</p>
              </div>
              <div className="border border-[#E2E8F0] rounded p-2.5 bg-[#F8FAFC] flex flex-col justify-between gap-2">
                <div>
                  <p className="font-semibold text-[12px] text-[#0F172A]">ABG &amp; CBC Panel.pdf</p>
                  <p className="text-[11px] text-[#64748B] mt-1">
                    WBC: 11,400 /µL · CRP: 24.5 mg/L · SpO2: 98%
                  </p>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="inline-flex items-center justify-center gap-1 py-1 px-2 rounded border border-[#CBD5E1] bg-white text-[11px] font-semibold text-[#0F172A] cursor-pointer hover:bg-[#F1F5F9]">
                    <Upload className="w-3 h-3" aria-hidden="true" />
                    <span>Upload Vault File</span>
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
                  <button
                    type="button"
                    onClick={() =>
                      onToast(
                        `Generated Final Discharge Summary PDF for ${selectedBed.patientName || selectedBed.bedId}`
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded wl-bg text-white font-semibold text-[12px] hover:opacity-95"
                  >
                    <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Discharge Summary</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-[12px] text-[#0F172A]">Latest Nursing Round Note</p>
                <button
                  type="button"
                  onClick={handleSaveRoundNote}
                  className="text-[11px] font-semibold wl-text hover:underline"
                >
                  Save Round Note
                </button>
              </div>
              <textarea
                rows={2}
                value={roundNoteDraft}
                onChange={(e) => setRoundNoteDraft(e.target.value)}
                className="w-full rounded border border-[#E2E8F0] bg-white text-[12px] text-[#475569] p-2"
              />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
