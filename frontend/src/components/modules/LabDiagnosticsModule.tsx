import { useEffect, useState } from 'react';
import { CheckCircle2, FileText, Upload } from 'lucide-react';
import { medosApi } from '../../services/apiClient';
import type { DiagnosticOrder } from '../../types/medos';
import { ResilientImage } from '../ResilientImage';

interface LabDiagnosticsModuleProps {
  onToast: (msg: string) => void;
}

export function LabDiagnosticsModule({ onToast }: LabDiagnosticsModuleProps) {
  const [orders, setOrders] = useState<DiagnosticOrder[]>([]);
  const [filterPriority, setFilterPriority] = useState<'ALL' | 'OPD Routine' | 'STAT IPD'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [wbcInput, setWbcInput] = useState('');
  const [crpInput, setCrpInput] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [mobilePane, setMobilePane] = useState<'queue' | 'report'>('queue');

  const loadOrders = async (priority = filterPriority, q = searchQuery) => {
    try {
      const res = await medosApi.getLabOrders(priority, q);
      setOrders(res.orders);
      if (res.orders.length > 0) {
        const match = res.orders.find((o) => o.id === selectedOrderId) || res.orders[0];
        setSelectedOrderId(match.id);
        setWbcInput(match.wbc || '');
        setCrpInput(match.crp || '');
      } else {
        setSelectedOrderId('');
        setWbcInput('');
        setCrpInput('');
      }
    } catch {
      // Handled by apiClient
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadOrders(filterPriority, searchQuery);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [filterPriority, searchQuery]);

  const selectedOrder = orders.find((o) => o.id === selectedOrderId) || orders[0] || null;

  const handleSelectOrder = (order: DiagnosticOrder) => {
    setSelectedOrderId(order.id);
    setWbcInput(order.wbc || '');
    setCrpInput(order.crp || '');
    setSelectedFile(null);
    setMobilePane('report');
  };

  const handleStatusChange = async (nextStatus: string) => {
    if (!selectedOrder) return;
    setUpdatingStatus(true);
    try {
      await medosApi.updateLabOrderStatus(selectedOrder.id, nextStatus);
      await loadOrders(filterPriority, searchQuery);
      onToast(`Updated specimen status for ${selectedOrder.patientName} to "${nextStatus}"`);
    } catch {
      // Handled by apiClient
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handlePublish = async () => {
    if (!selectedOrder) return;
    setPublishing(true);
    try {
      await medosApi.publishLabReport(
        selectedOrder.id,
        wbcInput.trim(),
        crpInput.trim(),
        selectedFile || undefined
      );
      await loadOrders(filterPriority, searchQuery);
      setSelectedFile(null);
      onToast(`Published & synced report to ${selectedOrder.patientName}'s health record!`);
    } catch {
      // Handled by apiClient
    } finally {
      setPublishing(false);
    }
  };

  const opdCount = orders.filter((o) => o.priority === 'OPD Routine').length;
  const statCount = orders.filter((o) => o.priority === 'STAT IPD').length;

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div>
          <h2 className="font-bold text-[20px] sm:text-[24px] leading-tight text-[#0F172A] tracking-tight">
            Lab &amp; Radiology Diagnostics Portal
          </h2>
          <p className="text-[13px] sm:text-[14px] text-[#475569] mt-0.5">
            Process OPD and urgent IPD diagnostic orders and publish results directly to the patient&apos;s health timeline.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() =>
              setFilterPriority(filterPriority === 'OPD Routine' ? 'ALL' : 'OPD Routine')
            }
            className={`flex-1 sm:flex-none px-3 py-1.5 min-h-[42px] lg:min-h-0 rounded-md font-semibold text-[13px] whitespace-nowrap transition-colors ${
              filterPriority === 'OPD Routine' || filterPriority === 'ALL'
                ? 'wl-bg text-white'
                : 'bg-white border border-[#E2E8F0] text-[#475569]'
            }`}
          >
            OPD Test Orders ({opdCount})
          </button>
          <button
            type="button"
            onClick={() =>
              setFilterPriority(filterPriority === 'STAT IPD' ? 'ALL' : 'STAT IPD')
            }
            className={`flex-1 sm:flex-none px-3 py-1.5 min-h-[42px] lg:min-h-0 rounded-md font-semibold text-[13px] whitespace-nowrap transition-colors ${
              filterPriority === 'STAT IPD'
                ? 'bg-[#DC2626] text-white'
                : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
            }`}
          >
            IPD Urgent Orders ({statCount})
          </button>
        </div>
      </div>

      {/* Mobile Pane Switcher */}
      <div
        role="tablist"
        aria-label="Lab workspace views"
        className="lg:hidden grid grid-cols-2 p-1 rounded-lg bg-[#E2E8F0]/70 border border-[#CBD5E1] gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'queue'}
          onClick={() => setMobilePane('queue')}
          className={`min-h-[40px] px-3 py-1.5 rounded-md text-[12px] font-semibold transition-colors ${
            mobilePane === 'queue' ? 'bg-white wl-text shadow-xs' : 'text-[#475569]'
          }`}
        >
          Diagnostic Queue ({orders.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'report'}
          onClick={() => setMobilePane('report')}
          className={`min-h-[40px] px-3 py-1.5 rounded-md text-[12px] font-semibold transition-colors ${
            mobilePane === 'report' ? 'bg-white wl-text shadow-xs' : 'text-[#475569]'
          }`}
        >
          Report Entry
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
        <div
          className={`${
            mobilePane === 'queue' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-4 flex-col gap-3`}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-[15px] text-[#0F172A]">Active Diagnostic Queue</h3>
          </div>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Lookup by Family Mobile, UHID, Patient, or Test..."
            className="w-full rounded border border-[#E2E8F0] bg-[#F8FAFC] focus:bg-white text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-3 py-1.5"
          />
          {orders.length === 0 ? (
            <div className="p-6 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] text-center">
              <p className="text-[13px] font-semibold text-[#0F172A]">No pending lab orders</p>
              <p className="text-[12px] text-[#64748B] mt-1">
                When doctors order tests from the Doctor Console, they will appear in this queue automatically.
              </p>
            </div>
          ) : (
            orders.map((order) => {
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
            })
          )}
        </div>

        <div
          className={`${
            mobilePane === 'report' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-4 flex-col gap-4`}
        >
          {!selectedOrder ? (
            <div className="py-12 text-center">
              <p className="text-[14px] font-semibold text-[#0F172A]">Select a diagnostic order</p>
              <p className="text-[12px] text-[#64748B] mt-1">
                Choose an order from the queue to enter test values, attach lab PDFs or scans, and publish results.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap justify-between items-center border-b border-[#E2E8F0] pb-2.5 gap-2">
                <div>
                  <h3 className="font-semibold text-[17px] text-[#0F172A]">
                    Report Entry &amp; Upload · {selectedOrder.patientName}
                  </h3>
                  <p className="text-[12px] text-[#64748B]">Ordered: {selectedOrder.tests}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Specimen workflow status"
                    disabled={updatingStatus}
                    value={selectedOrder.status}
                    onChange={(e) => void handleStatusChange(e.target.value)}
                    className="rounded border border-[#E2E8F0] bg-[#F8FAFC] text-[13px] sm:text-[11px] min-h-[40px] lg:min-h-0 font-semibold text-[#0F172A] px-2.5 py-1"
                  >
                    <option value="Pending Sample">Pending Sample</option>
                    <option value="Sample Collected">Sample Collected</option>
                    <option value="In Analysis">In Analysis</option>
                    <option value="STAT IPD">STAT IPD</option>
                    <option value="Published to UHID">Published to UHID</option>
                  </select>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#ECFDF5] text-[#065F46] font-semibold text-[11px]">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Syncs to Patient Record</span>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-[#E2E8F0] rounded-lg p-3 bg-[#F8FAFC] flex flex-col gap-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2 text-[13px]">
                    <label htmlFor="wbc-val" className="text-[#475569]">
                      WBC Count
                    </label>
                    <input
                      id="wbc-val"
                      type="text"
                      placeholder="e.g. 8,400 /µL"
                      value={wbcInput}
                      onChange={(e) => setWbcInput(e.target.value)}
                      className="w-full sm:w-36 sm:text-right rounded border border-[#E2E8F0] bg-white font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 font-semibold text-[#0F172A] px-2 py-1"
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2 text-[13px]">
                    <label htmlFor="crp-val" className="text-[#475569]">
                      CRP Quantitative
                    </label>
                    <input
                      id="crp-val"
                      type="text"
                      placeholder="e.g. 4.2 mg/L"
                      value={crpInput}
                      onChange={(e) => setCrpInput(e.target.value)}
                      className="w-full sm:w-36 sm:text-right rounded border border-[#E2E8F0] bg-white font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 font-semibold text-[#0F172A] px-2 py-1"
                    />
                  </div>
                  <label className="mt-1 border-2 border-dashed border-[#CBD5E1] rounded p-3 text-center cursor-pointer hover:bg-white transition-colors flex flex-col items-center gap-1">
                    <Upload className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
                    <span className="text-[12px] font-semibold text-[#475569]">
                      {selectedFile ? selectedFile.name : 'Upload Lab PDF / Scan Image'}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.dcm,.jpg,.png"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setSelectedFile(file);
                          onToast(`Attached ${file.name} for ${selectedOrder.patientName}`);
                        }
                      }}
                    />
                  </label>
                </div>

                <div className="border border-[#E2E8F0] rounded-lg p-3 bg-[#F8FAFC] flex flex-col items-center justify-center min-h-[170px]">
                  {selectedOrder.reportUrl ? (
                    selectedOrder.reportFileName?.toLowerCase().endsWith('.pdf') ? (
                      <div className="text-center flex flex-col items-center gap-1.5">
                        <FileText className="w-8 h-8 wl-text" aria-hidden="true" />
                        <p className="font-semibold text-[12px] text-[#0F172A]">
                          {selectedOrder.reportFileName}
                        </p>
                        <a
                          href={selectedOrder.reportUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-semibold wl-text hover:underline"
                        >
                          Open Report PDF
                        </a>
                      </div>
                    ) : (
                      <>
                        <ResilientImage
                          src={selectedOrder.reportUrl}
                          alt="Uploaded diagnostic scan"
                          fallbackType="xray"
                          fallbackLabel={selectedOrder.reportFileName || selectedOrder.uhid}
                          className="w-full h-36 object-cover rounded"
                        />
                        <p className="font-mono text-[11px] text-[#475569] text-center mt-1.5">
                          {selectedOrder.reportFileName || selectedOrder.uhid}
                        </p>
                      </>
                    )
                  ) : (
                    <p className="text-[12px] text-[#64748B] text-center px-3">
                      No scan or PDF attached yet. Upload a report file on the left and publish to link it to the patient&apos;s chart.
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                disabled={publishing}
                onClick={handlePublish}
                className="w-full sm:w-auto sm:self-end px-4 py-2 min-h-[44px] lg:min-h-0 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95 transition-opacity disabled:opacity-50"
              >
                {publishing ? 'Publishing Report...' : 'Publish & Sync to Patient Record'}
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
