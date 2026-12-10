import { useEffect, useState } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import { medosApi } from '../../services/apiClient';
import type { FamilyMember, RxMedicine } from '../../types/medos';

interface PharmacyPosModuleProps {
  activeMember: FamilyMember | null;
  onToast: (msg: string) => void;
}

const OTC_CATALOG = [
  'Tab. Dolo 650mg',
  'Tab. Telma 40mg',
  'Tab. Paracetamol 500mg (Dolo)',
  'Cap. Azithral 500mg',
  'Tab. Pan 40mg',
  'Inj. Ceftriaxone 1g IV',
];

export function PharmacyPosModule({ activeMember, onToast }: PharmacyPosModuleProps) {
  const [posTab, setPosTab] = useState<'OPD' | 'IPD' | 'WALKIN'>('OPD');
  const [uhidFilter, setUhidFilter] = useState('');
  const [selectedOtc, setSelectedOtc] = useState(OTC_CATALOG[0]);
  const [items, setItems] = useState<RxMedicine[]>([]);
  const [totals, setTotals] = useState({ subtotal: 0, cgst: 0, sgst: 0, grandTotal: 0 });
  const [alerts, setAlerts] = useState<
    Array<{ name: string; batch: string; exp: string; daysLeft: number }>
  >([]);

  const loadOrders = async (tab = posTab, query = uhidFilter) => {
    try {
      const res = await medosApi.getPharmacyOrders(tab, tab === 'WALKIN' ? '' : query);
      setItems(res.items);
      setTotals(res.totals);
      setAlerts(res.nearExpiryAlerts);
    } catch {
      // Handled by apiClient
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadOrders(posTab, uhidFilter);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [posTab, uhidFilter]);

  const handleUpdateQty = async (med: RxMedicine, field: 'strips' | 'looseTabs', delta: number) => {
    const nextStrips = field === 'strips' ? Math.max(0, med.strips + delta) : med.strips;
    const nextLoose = field === 'looseTabs' ? Math.max(0, med.looseTabs + delta) : med.looseTabs;
    try {
      await medosApi.updatePharmacyQty(med.id, nextStrips, nextLoose);
      await loadOrders();
    } catch {
      // Handled by apiClient
    }
  };

  const handleAddOtc = async () => {
    const targetUhid = posTab === 'WALKIN' ? 'WALKIN' : activeMember?.uhid || 'WALKIN';
    const targetName =
      posTab === 'WALKIN' ? 'Walk-In Customer' : activeMember?.name || 'Walk-In Customer';
    try {
      await medosApi.addPharmacyItem({
        orderType: posTab,
        uhid: targetUhid,
        phone: activeMember?.phone || uhidFilter || '',
        patientName: targetName,
        name: selectedOtc,
        strips: 1,
        looseTabs: 0,
      });
      await loadOrders();
      onToast(`Added ${selectedOtc} to ${posTab} bill`);
    } catch {
      // Handled by apiClient
    }
  };

  const handleCheckout = async (mode: 'COLLECT_PAYMENT' | 'PUSH_TO_IPD') => {
    if (items.length === 0) {
      onToast('Add at least one medicine item before checkout.');
      return;
    }
    const targetUhid = items[0]?.uhid || activeMember?.uhid || 'WALKIN';
    try {
      const res = await medosApi.checkoutPharmacy(mode, targetUhid, posTab);
      if (res.offlineQueued) {
        onToast(
          `Saved offline: Pharmacy ${mode === 'PUSH_TO_IPD' ? 'ward charge' : 'sale'} will sync automatically once connected.`
        );
        return;
      }
      await loadOrders();
      if (mode === 'PUSH_TO_IPD') {
        onToast(
          `Added ₹${(res.pushedAmount || totals.grandTotal).toFixed(2)} to IPD Running Bill (${res.scheduleHLogged} Schedule H logged)`
        );
      } else {
        onToast(
          `Collected ₹${(res.grandTotal || totals.grandTotal).toFixed(2)} · GST Invoice ${res.invoiceId} generated!`
        );
      }
    } catch {
      // Handled by apiClient
    }
  };

  const activeHeaderLabel =
    posTab === 'WALKIN'
      ? 'Walk-In Cash Customer'
      : activeMember
      ? `${activeMember.name} (${activeMember.ageGender})`
      : 'All Active Orders';

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div>
          <h2 className="font-bold text-[20px] sm:text-[24px] leading-tight text-[#0F172A] tracking-tight">
            Pharmacy POS &amp; Dispensing Counter
          </h2>
          <p className="text-[13px] sm:text-[14px] text-[#475569] mt-0.5">
            Dispense OPD prescriptions, IPD ward orders, and walk-in sales with strip + loose tablet billing and GST invoices.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            onToast(
              alerts.map((a) => `${a.name} (${a.batch}, Exp ${a.exp})`).join(' · ') ||
                'All pharmacy batches are within safe expiry dates.'
            )
          }
          className={`inline-flex items-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-md border font-semibold text-[12px] whitespace-nowrap ${
            alerts.length > 0
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{alerts.length} Near-Expiry Alerts (&lt;60 Days)</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-nowrap sm:flex-wrap gap-1.5 overflow-x-auto w-full sm:w-auto pb-0.5 sm:pb-0">
          <button
            type="button"
            onClick={() => setPosTab('OPD')}
            className={`px-3 py-1.5 min-h-[40px] lg:min-h-0 rounded-md font-semibold text-[13px] whitespace-nowrap shrink-0 ${
              posTab === 'OPD' ? 'wl-bg text-white' : 'bg-white border border-[#E2E8F0] text-[#475569]'
            }`}
          >
            OPD Prescriptions
          </button>
          <button
            type="button"
            onClick={() => setPosTab('IPD')}
            className={`px-3 py-1.5 min-h-[40px] lg:min-h-0 rounded-md font-semibold text-[13px] whitespace-nowrap shrink-0 ${
              posTab === 'IPD' ? 'wl-bg text-white' : 'bg-white border border-[#E2E8F0] text-[#475569]'
            }`}
          >
            IPD Ward Orders
          </button>
          <button
            type="button"
            onClick={() => setPosTab('WALKIN')}
            className={`px-3 py-1.5 min-h-[40px] lg:min-h-0 rounded-md font-semibold text-[13px] whitespace-nowrap shrink-0 ${
              posTab === 'WALKIN' ? 'wl-bg text-white' : 'bg-white border border-[#E2E8F0] text-[#475569]'
            }`}
          >
            Walk-in Sale
          </button>
        </div>
        <input
          type="search"
          value={uhidFilter}
          onChange={(e) => setUhidFilter(e.target.value)}
          placeholder="Filter by Mobile or UHID..."
          className="w-full sm:w-64 rounded-md border border-[#E2E8F0] bg-white font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-3 py-1.5"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
        <div className="lg:col-span-8 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
            <p className="font-semibold text-[15px] text-[#0F172A]">
              {activeHeaderLabel}{' '}
              {posTab !== 'WALKIN' && activeMember && (
                <>
                  <span className="text-[#CBD5E1]">·</span>{' '}
                  <span className="font-mono text-[12px] wl-text">{activeMember.uhid}</span>
                </>
              )}{' '}
              <span className="text-[#CBD5E1]">·</span> {posTab} Queue
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
              <select
                value={selectedOtc}
                onChange={(e) => setSelectedOtc(e.target.value)}
                className="w-full sm:w-auto rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2 py-1"
              >
                {OTC_CATALOG.map((med) => (
                  <option key={med} value={med}>
                    {med}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddOtc}
                className="inline-flex items-center justify-center gap-1 px-3 py-1.5 sm:px-2.5 sm:py-1 min-h-[42px] lg:min-h-0 rounded wl-soft-bg wl-text font-semibold text-[12px] whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Medicine</span>
              </button>
            </div>
          </div>

          <div className="w-full overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <table className="w-full min-w-[640px] text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                  <th className="px-3 py-2 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Medicine &amp; Schedule
                  </th>
                  <th className="px-3 py-2 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Batch / Expiry
                  </th>
                  <th className="px-3 py-2 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Strip + Loose
                  </th>
                  <th className="px-3 py-2 text-[11px] font-semibold text-[#475569] uppercase tracking-wider text-right">
                    GST
                  </th>
                  <th className="px-3 py-2 text-[11px] font-semibold text-[#475569] uppercase tracking-wider text-right">
                    Total (₹)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-[13px] text-[#64748B]">
                      No pending items in {posTab} queue. Prescriptions sent by doctors appear here automatically, or click &ldquo;+ Add Medicine&rdquo; for counter sales.
                    </td>
                  </tr>
                ) : (
                  items.map((med) => {
                    const rowNet =
                      (med.strips * med.unitStripPrice + med.looseTabs * med.unitTabPrice) *
                      (1 + med.gstPct / 100);
                    return (
                      <tr key={med.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-3 py-2.5">
                          <p className="font-semibold text-[13px] text-[#0F172A]">{med.name}</p>
                          <span
                            className={`text-[11px] font-semibold ${
                              med.schedule.startsWith('Schedule H') ? 'text-[#991B1B]' : 'text-[#475569]'
                            }`}
                          >
                            {med.schedule}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[12px] text-[#475569] whitespace-nowrap">
                          {med.batch} · Exp {med.exp}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2 font-mono text-[12px]">
                            <div className="inline-flex items-center border border-[#E2E8F0] rounded bg-white">
                              <button
                                type="button"
                                onClick={() => void handleUpdateQty(med, 'strips', -1)}
                                className="px-2 py-1.5 sm:px-1.5 sm:py-0.5 min-w-[30px] sm:min-w-0 text-[#475569] hover:bg-[#F1F5F9]"
                                aria-label="Decrease strips"
                              >
                                -
                              </button>
                              <span className="px-1.5 tabular-nums">{med.strips}S</span>
                              <button
                                type="button"
                                onClick={() => void handleUpdateQty(med, 'strips', 1)}
                                className="px-2 py-1.5 sm:px-1.5 sm:py-0.5 min-w-[30px] sm:min-w-0 text-[#475569] hover:bg-[#F1F5F9]"
                                aria-label="Increase strips"
                              >
                                +
                              </button>
                            </div>
                            <div className="inline-flex items-center border border-[#E2E8F0] rounded bg-white">
                              <button
                                type="button"
                                onClick={() => void handleUpdateQty(med, 'looseTabs', -1)}
                                className="px-2 py-1.5 sm:px-1.5 sm:py-0.5 min-w-[30px] sm:min-w-0 text-[#475569] hover:bg-[#F1F5F9]"
                                aria-label="Decrease loose tablets"
                              >
                                -
                              </button>
                              <span className="px-1.5 tabular-nums">{med.looseTabs}T</span>
                              <button
                                type="button"
                                onClick={() => void handleUpdateQty(med, 'looseTabs', 1)}
                                className="px-2 py-1.5 sm:px-1.5 sm:py-0.5 min-w-[30px] sm:min-w-0 text-[#475569] hover:bg-[#F1F5F9]"
                                aria-label="Increase loose tablets"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[12px] text-right tabular-nums">
                          {med.gstPct}%
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[13px] text-right tabular-nums font-semibold">
                          ₹{rowNet.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-3">
          <h3 className="font-semibold text-[17px] text-[#0F172A] border-b border-[#E2E8F0] pb-2">
            Pharmacy Checkout
          </h3>
          <div className="flex flex-col gap-1.5 text-[13px]">
            <div className="flex justify-between">
              <span className="text-[#475569]">Subtotal</span>
              <span className="font-mono tabular-nums">₹{totals.subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">CGST (6%)</span>
              <span className="font-mono tabular-nums">₹{totals.cgst.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">SGST (6%)</span>
              <span className="font-mono tabular-nums">₹{totals.sgst.toFixed(2)}</span>
            </div>
          </div>
          <div className="border-t border-[#E2E8F0] pt-2.5 flex justify-between items-center">
            <span className="font-semibold text-[15px] text-[#0F172A]">Grand Total</span>
            <span className="font-mono text-[22px] font-bold wl-text tabular-nums">
              ₹{totals.grandTotal.toFixed(2)}
            </span>
          </div>
          <button
            type="button"
            disabled={items.length === 0}
            onClick={() => void handleCheckout('COLLECT_PAYMENT')}
            className="w-full py-2.5 min-h-[44px] lg:min-h-0 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95 transition-opacity disabled:opacity-50"
          >
            Collect Payment Now
          </button>
          <button
            type="button"
            disabled={items.length === 0 || posTab === 'WALKIN'}
            onClick={() => void handleCheckout('PUSH_TO_IPD')}
            className="w-full py-2 min-h-[44px] lg:min-h-0 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] font-semibold text-[13px] text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-50"
          >
            Add to IPD Running Bill
          </button>
        </div>
      </div>
    </section>
  );
}
