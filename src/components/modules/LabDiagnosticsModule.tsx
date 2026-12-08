import { useEffect, useState } from 'react';
import { CheckCircle2, Upload } from 'lucide-react';
import { DESIGN_IMAGES } from '../../data/initialData';
import { medosApi } from '../../services/apiClient';
import type { DiagnosticOrder } from '../../types/medos';
import { ResilientImage } from '../ResilientImage';

interface LabDiagnosticsModuleProps {
  onToast: (msg: string) => void;
}

export function LabDiagnosticsModule({ onToast }: LabDiagnosticsModuleProps) {
  const [orders, setOrders] = useState<DiagnosticOrder[]>([]);
  const [filterPriority, setFilterPriority] = useState<'ALL' | 'OPD Routine' | 'STAT IPD'>('ALL');
  const [selectedOrderId, setSelectedOrderId] = useState<string>('diag-1');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [wbcInput, setWbcInput] = useState('11,400 /µL');
  const [crpInput, setCrpInput] = useState('24.5 mg/L');
  const [publishing, setPublishing] = useState(false);

  const loadOrders = async (priority = filterPriority) => {
    try {
      const res = await medosApi.getLabOrders(priority);
      setOrders(res.orders);
      if (res.orders.length > 0) {
        const match = res.orders.find((o) => o.id === selectedOrderId) || res.orders[0];
        setSelectedOrderId(match.id);
        setWbcInput(match.wbc || '11,400 /µL');
        setCrpInput(match.crp || '24.5 mg/L');
      }
    } catch {
      // Handled by apiClient
    }
  };

  useEffect(() => {
    void loadOrders(filterPriority);
  }, [filterPriority]);

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) || orders[0];

  const handleSelectOrder = (order: DiagnosticOrder) => {
    setSelectedOrderId(order.id);
    setWbcInput(order.wbc || '8,100 /µL');
    setCrpInput(order.crp || '4.2 mg/L');
    setSelectedFile(null);
  };

  const handlePublish = async () => {
    if (!selectedOrder) return;
    setPublishing(true);
    try {
      await medosApi.publishLabReport(
        selectedOrder.id,
        wbcInput,
        crpInput,
        selectedFile || undefined
      );
      await loadOrders(filterPriority);
      setSelectedFile(null);
      onToast(`Published & synced reports to ${selectedOrder.patientName} Global UHID Vault!`);
    } catch {
      // Handled by apiClient
    } finally {
      setPublishing(false);
    }
  };

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-bold text-[24px] leading-tight text-[#0F172A] tracking-tight">
            Lab &amp; Radiology Diagnostics Portal
          </h2>
          <p className="text-[14px] text-[#475569] mt-0.5">
            OPD &amp; urgent IPD ward diagnostic queues syncing directly to the patient&apos;s Global UHID Vault.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              setFilterPriority(filterPriority === 'OPD Routine' ? 'ALL' : 'OPD Routine')
            }
            className={`px-3 py-1.5 rounded-md font-semibold text-[13px] whitespace-nowrap transition-colors ${
              filterPriority === 'OPD Routine' || filterPriority === 'ALL'
                ? 'wl-bg text-white'
                : 'bg-white border border-[#E2E8F0] text-[#475569]'
            }`}
          >
            OPD Test Orders ({orders.filter((o) => o.priority === 'OPD Routine').length + 7})
          </button>
          <button
            type="button"
            onClick={() =>
              setFilterPriority(filterPriority === 'STAT IPD' ? 'ALL' : 'STAT IPD')
            }
            className={`px-3 py-1.5 rounded-md font-semibold text-[13px] whitespace-nowrap transition-colors ${
              filterPriority === 'STAT IPD'
                ? 'bg-[#DC2626] text-white'
                : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
            }`}
          >
            IPD Urgent Ward Orders ({orders.filter((o) => o.priority === 'STAT IPD').length + 3})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-3">
          <h3 className="font-semibold text-[15px] text-[#0F172A]">Active Diagnostic Queue</h3>
          {orders.map((order) => {
            const isSelected = order.id === selectedOrder?.id;
            return (
              <button
                key={order.id}
                type="button"
                onClick={() => handleSelectOrder(order)}
                className={`p-3 rounded-lg border text-left transition-colors ${
                  isSelected
                    ? 'wl-border wl-soft-bg'
                    : 'border-[#E2E8F0] bg-white hover:bg-[#F8FAFC]'
                }`}
              >
                <div className="flex justify-between items-center gap-2">
                  <span className="font-semibold text-[13px] text-[#0F172A]">
                    {order.patientName} · {order.location}
                  </span>
                  <span
                    className={`text-[11px] font-semibold whitespace-nowrap ${
                      order.status === 'STAT IPD'
                        ? 'text-[#991B1B]'
                        : order.status === 'Published to UHID'
                        ? 'text-[#065F46]'
                        : 'text-[#075985]'
                    }`}
                  >
                    {order.status}
                  </span>
                </div>
                <p className="font-mono text-[11px] text-[#475569] mt-0.5">
                  {order.uhid} · {order.doctor}
                </p>
                <p className="text-[12px] text-[#0F172A] mt-1">{order.tests}</p>
              </button>
            );
          })}
        </div>

        {selectedOrder && (
          <div className="xl:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-4">
            <div className="flex flex-wrap justify-between items-center border-b border-[#E2E8F0] pb-2.5 gap-2">
              <h3 className="font-semibold text-[17px] text-[#0F172A]">
                Report Uploader &amp; Vault Sync · {selectedOrder.patientName}
              </h3>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#ECFDF5] text-[#065F46] font-semibold text-[11px]">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Auto-Syncing to UHID</span>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-[#E2E8F0] rounded-lg p-3 bg-[#F8FAFC] flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <label htmlFor="wbc-val" className="text-[#475569]">
                    WBC Count
                  </label>
                  <input
                    id="wbc-val"
                    type="text"
                    value={wbcInput}
                    onChange={(e) => setWbcInput(e.target.value)}
                    className="w-32 text-right rounded border border-[#E2E8F0] bg-white font-mono text-[12px] font-semibold text-[#991B1B] px-2 py-1"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 text-[13px]">
                  <label htmlFor="crp-val" className="text-[#475569]">
                    CRP Quantitative
                  </label>
                  <input
                    id="crp-val"
                    type="text"
                    value={crpInput}
                    onChange={(e) => setCrpInput(e.target.value)}
                    className="w-32 text-right rounded border border-[#E2E8F0] bg-white font-mono text-[12px] font-semibold text-[#991B1B] px-2 py-1"
                  />
                </div>
                <label className="mt-1 border-2 border-dashed border-[#CBD5E1] rounded p-3 text-center cursor-pointer hover:bg-white transition-colors flex flex-col items-center gap-1">
                  <Upload className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
                  <span className="text-[12px] font-semibold text-[#475569]">
                    {selectedFile ? selectedFile.name : 'Upload Lab PDF / DICOM'}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.dcm,.jpg,.png"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setSelectedFile(file);
                        onToast(`Selected ${file.name} for UHID ${selectedOrder.uhid}`);
                      }
                    }}
                  />
                </label>
              </div>

              <div className="border border-[#E2E8F0] rounded-lg p-2 bg-[#0F172A]">
                <ResilientImage
                  src={DESIGN_IMAGES.chestXray}
                  alt="Chest X-Ray Radiograph"
                  fallbackType="xray"
                  fallbackLabel={`Chest X-Ray PA · ${selectedOrder.uhid}`}
                  className="w-full h-40 object-cover rounded"
                />
                <p className="font-mono text-[11px] text-[#E2E8F0] text-center mt-1.5">
                  Chest X-Ray PA · {selectedOrder.uhid}
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={publishing}
              onClick={handlePublish}
              className="self-end px-4 py-2 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95 transition-opacity disabled:opacity-50"
            >
              {publishing ? 'Publishing to Vault...' : 'Publish & Sync to Global UHID Vault'}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
