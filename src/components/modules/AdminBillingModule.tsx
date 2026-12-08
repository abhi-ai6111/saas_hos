import { useEffect, useState } from 'react';
import { CheckCircle2, Printer } from 'lucide-react';
import { medosApi } from '../../services/apiClient';
import type { IpdLineItem, ModuleId, OpdReceipt, TpaClaim } from '../../types/medos';

interface AdminBillingModuleProps {
  onNavigateModule: (modId: ModuleId, settingsTab?: 'migration' | 'rbac' | 'upgrade') => void;
  onToast: (msg: string) => void;
}

export function AdminBillingModule({
  onNavigateModule,
  onToast,
}: AdminBillingModuleProps) {
  const [billTab, setBillTab] = useState<'opd' | 'ipd' | 'tpa'>('ipd');
  const [opdReceipts, setOpdReceipts] = useState<OpdReceipt[]>([]);
  const [ipdItems, setIpdItems] = useState<IpdLineItem[]>([]);
  const [tpaClaims, setTpaClaims] = useState<TpaClaim[]>([]);
  const [kpis, setKpis] = useState({
    todayRevenue: 248650,
    occupiedBeds: 34,
    totalBeds: 46,
    activeStaff: 84,
    pendingTpaAmount: 418000,
    pendingTpaCount: 6,
  });
  const [ipdTotals, setIpdTotals] = useState({
    grossTotal: 79250,
    cgst: 1980,
    sgst: 1980,
    tpaApproved: 40000,
    advancePaid: 28960,
    netPayable: 14250,
    settled: false,
  });
  const [upiAmt, setUpiAmt] = useState('8000');
  const [cashAmt, setCashAmt] = useState('2250');
  const [cardAmt, setCardAmt] = useState('4000');
  const [settling, setSettling] = useState(false);

  const loadBilling = async () => {
    try {
      const res = await medosApi.getBillingSummary();
      setKpis(res.kpis);
      setOpdReceipts(res.opdReceipts);
      setIpdItems(res.ipdItems);
      setIpdTotals(res.ipdTotals);
      setTpaClaims(res.tpaClaims);
    } catch {
      // Handled by apiClient
    }
  };

  useEffect(() => {
    void loadBilling();
  }, []);

  const parseAmount = (val: string) => {
    const num = Number(val.replace(/,/g, '').trim());
    return Number.isFinite(num) ? num : 0;
  };
  const splitSum = parseAmount(upiAmt) + parseAmount(cashAmt) + parseAmount(cardAmt);

  const handleSettleBill = async () => {
    setSettling(true);
    try {
      const res = await medosApi.settleIpdBill({
        uhid: 'MED-2026-00102',
        upi: parseAmount(upiAmt),
        cash: parseAmount(cashAmt),
        card: parseAmount(cardAmt),
      });
      await loadBilling();
      onToast(
        `Final GST Discharge Bill ${res.settlement.receiptNumber} settled (₹${res.settlement.netPayable.toLocaleString('en-IN')})!`
      );
    } catch {
      // Handled by apiClient
    } finally {
      setSettling(false);
    }
  };

  const handleApproveClaim = async (claimId: string) => {
    try {
      await medosApi.approveTpaClaim(claimId);
      await loadBilling();
      onToast(`TPA Pre-Auth #${claimId} marked Approved`);
    } catch {
      // Handled by apiClient
    }
  };

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-bold text-[24px] leading-tight text-[#0F172A] tracking-tight">
            Hospital Admin &amp; Multi-Stage Billing Engine
          </h2>
          <p className="text-[14px] text-[#475569] mt-0.5">
            OPD receipts, consolidated IPD final GST billing, and TPA claim settlements.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateModule(9, 'rbac')}
            className="px-3.5 py-2 rounded-md bg-white border border-[#E2E8F0] font-semibold text-[13px] text-[#0F172A] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            + Create Sub-Admin
          </button>
          <button
            type="button"
            onClick={() => onNavigateModule(8)}
            className="px-3.5 py-2 rounded-md wl-soft-bg border border-[#E2E8F0] font-semibold text-[13px] wl-text hover:opacity-90 whitespace-nowrap shrink-0"
          >
            View Expenses &amp; P&amp;L
          </button>
        </div>
      </div>

      {/* 4-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
            Today&apos;s Total Revenue
          </p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">
            ₹{kpis.todayRevenue.toLocaleString('en-IN')}
          </p>
          <p className="text-[12px] text-[#64748B] mt-1">OPD ₹42.5k · IPD ₹1.68L · Pharm ₹38.1k</p>
        </article>
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">Bed Occupancy</p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">
            73.5%{' '}
            <span className="font-sans font-normal text-[13px] text-[#64748B]">
              ({kpis.occupiedBeds}/{kpis.totalBeds})
            </span>
          </p>
          <p className="text-[12px] text-[#065F46] mt-1">ICU: 8/10 · Private: 12/14</p>
        </article>
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
            Active Staff On Duty
          </p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">{kpis.activeStaff}</p>
          <p className="text-[12px] text-[#64748B] mt-1">18 Doctors · 42 Nurses · 24 Staff</p>
        </article>
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
            Pending TPA Claims
          </p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">
            ₹{kpis.pendingTpaAmount.toLocaleString('en-IN')}
          </p>
          <p className="text-[12px] text-[#92400E] mt-1">{kpis.pendingTpaCount} claims in pre-auth review</p>
        </article>
      </div>

      {/* Multi-Stage Billing Tabs */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col gap-5">
        <div
          role="tablist"
          aria-label="Billing stages"
          className="flex flex-wrap items-center gap-2 border-b border-[#E2E8F0] pb-3"
        >
          <button
            type="button"
            role="tab"
            aria-selected={billTab === 'opd'}
            onClick={() => setBillTab('opd')}
            className={`px-4 py-2 rounded-md font-semibold text-[13px] whitespace-nowrap shrink-0 transition-colors ${
              billTab === 'opd'
                ? 'wl-bg text-white'
                : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
            }`}
          >
            OPD Receipts ({opdReceipts.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={billTab === 'ipd'}
            onClick={() => setBillTab('ipd')}
            className={`px-4 py-2 rounded-md font-semibold text-[13px] whitespace-nowrap shrink-0 transition-colors ${
              billTab === 'ipd'
                ? 'wl-bg text-white'
                : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
            }`}
          >
            IPD Consolidated Final Bill
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={billTab === 'tpa'}
            onClick={() => setBillTab('tpa')}
            className={`px-4 py-2 rounded-md font-semibold text-[13px] whitespace-nowrap shrink-0 transition-colors ${
              billTab === 'tpa'
                ? 'wl-bg text-white'
                : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
            }`}
          >
            Insurance / TPA Claims ({tpaClaims.length})
          </button>
        </div>

        {/* OPD RECEIPTS */}
        {billTab === 'opd' && (
          <div className="overflow-x-auto border border-[#E2E8F0] rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                  <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Receipt #
                  </th>
                  <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Family Member &amp; UHID
                  </th>
                  <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Doctor
                  </th>
                  <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider text-right">
                    Amount (₹)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {opdReceipts.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono text-[12px] wl-text font-medium">{r.id}</td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-[13px] text-[#0F172A]">
                        {r.patientName} ({r.ageGender})
                      </span>{' '}
                      <span className="text-[#CBD5E1]">·</span>{' '}
                      <span className="font-mono text-[12px] text-[#64748B]">{r.uhid}</span>
                    </td>
                    <td className="px-4 py-3 text-[13px] text-[#475569]">{r.doctor}</td>
                    <td className="px-4 py-3 text-[12px] font-semibold text-[#065F46]">{r.status}</td>
                    <td className="px-4 py-3 font-mono text-[13px] text-right tabular-nums font-semibold">
                      ₹{r.amount.toLocaleString('en-IN')}.00
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* IPD CONSOLIDATED FINAL BILL */}
        {billTab === 'ipd' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
            <div className="xl:col-span-8 flex flex-col gap-4">
              <div className="p-3.5 rounded-lg wl-soft-bg border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-[15px] text-[#0F172A]">
                    Lakshmi Devi (72F · Mother){' '}
                    <span className="text-[#CBD5E1]">·</span>{' '}
                    <span className="font-mono text-[13px] wl-text">UHID: MED-2026-00102</span>
                  </p>
                  <p className="text-[12px] text-[#475569] mt-0.5">
                    Family Phone: +91 98765 43210 · Bed: <span className="font-mono font-semibold">ICU-04</span> · Dr.
                    Rajesh Sharma
                  </p>
                </div>
                <span className="text-[12px] font-semibold text-[#075985] bg-[#F0F9FF] border border-[#BAE6FD] px-3 py-1 rounded-md">
                  Star Health TPA (#SH-9921)
                </span>
              </div>

              <div className="overflow-x-auto border border-[#E2E8F0] rounded-lg">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                      <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                        Department &amp; Particulars
                      </th>
                      <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                        Qty / Days
                      </th>
                      <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider text-right">
                        Rate (₹)
                      </th>
                      <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider text-right">
                        Total (₹)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {ipdItems.map((item) => (
                      <tr key={item.id} className="hover:bg-[#F8FAFC]">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[13px] text-[#0F172A]">{item.particulars}</p>
                          <p className="text-[12px] text-[#64748B]">{item.details}</p>
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px] text-[#475569] whitespace-nowrap">
                          {item.qtyLabel}
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px] text-right tabular-nums text-[#475569]">
                          {item.rate !== null ? `₹${item.rate.toLocaleString('en-IN')}.00` : '—'}
                        </td>
                        <td className="px-4 py-3 font-mono text-[13px] text-right tabular-nums font-semibold text-[#0F172A]">
                          ₹{item.total.toLocaleString('en-IN')}.00
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="xl:col-span-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                <h3 className="font-semibold text-[17px] text-[#0F172A]">Final Bill Settlement</h3>
                {ipdTotals.settled && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#065F46]">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Settled</span>
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-2 text-[13px]">
                <div className="flex justify-between">
                  <span className="text-[#475569]">Gross Total</span>
                  <span className="font-mono tabular-nums">
                    ₹{ipdTotals.grossTotal.toLocaleString('en-IN')}.00
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#475569]">CGST (2.5% Taxable)</span>
                  <span className="font-mono tabular-nums">₹{ipdTotals.cgst.toLocaleString('en-IN')}.00</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#475569]">SGST (2.5% Taxable)</span>
                  <span className="font-mono tabular-nums">₹{ipdTotals.sgst.toLocaleString('en-IN')}.00</span>
                </div>
                <div className="flex justify-between text-[#065F46]">
                  <span className="font-medium">Insurance / TPA Approved</span>
                  <span className="font-mono tabular-nums">
                    -₹{ipdTotals.tpaApproved.toLocaleString('en-IN')}.00
                  </span>
                </div>
                <div className="flex justify-between text-[#075985]">
                  <span className="font-medium">Advance Paid</span>
                  <span className="font-mono tabular-nums">
                    -₹{ipdTotals.advancePaid.toLocaleString('en-IN')}.00
                  </span>
                </div>
              </div>

              <div className="border-t border-[#E2E8F0] pt-3 flex items-center justify-between">
                <span className="font-semibold text-[15px] text-[#0F172A]">Net Payable</span>
                <span className="font-mono text-[24px] font-bold wl-text tabular-nums">
                  ₹{ipdTotals.netPayable.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="bg-white border border-[#E2E8F0] rounded-md p-3 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Split Payment (UPI / Cash / Card)
                  </p>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      splitSum === ipdTotals.netPayable ? 'text-[#065F46]' : 'text-[#92400E]'
                    }`}
                  >
                    Sum: ₹{splitSum.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-[#64748B] mb-0.5">UPI</label>
                    <input
                      type="text"
                      value={upiAmt}
                      onChange={(e) => setUpiAmt(e.target.value)}
                      aria-label="UPI"
                      className="w-full rounded border border-[#E2E8F0] font-mono text-[12px] px-2 py-1"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#64748B] mb-0.5">Cash</label>
                    <input
                      type="text"
                      value={cashAmt}
                      onChange={(e) => setCashAmt(e.target.value)}
                      aria-label="Cash"
                      className="w-full rounded border border-[#E2E8F0] font-mono text-[12px] px-2 py-1"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-[#64748B] mb-0.5">Card</label>
                    <input
                      type="text"
                      value={cardAmt}
                      onChange={(e) => setCardAmt(e.target.value)}
                      aria-label="Card"
                      className="w-full rounded border border-[#E2E8F0] font-mono text-[12px] px-2 py-1"
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                disabled={settling}
                onClick={handleSettleBill}
                className="w-full py-2.5 px-4 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95 flex items-center justify-center gap-2 transition-opacity disabled:opacity-50"
              >
                <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {ipdTotals.settled
                    ? 'Reprint Settled GST Discharge Bill'
                    : 'Settle & Print Final GST Discharge Bill'}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* TPA CLAIMS */}
        {billTab === 'tpa' && (
          <div className="overflow-x-auto border border-[#E2E8F0] rounded-lg">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                  <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Claim ID
                  </th>
                  <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Patient
                  </th>
                  <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    TPA Provider
                  </th>
                  <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider text-right">
                    Approved (₹)
                  </th>
                  <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider text-right">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {tpaClaims.map((claim) => (
                  <tr key={claim.claimId} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono text-[12px] text-[#0F172A]">{claim.claimId}</td>
                    <td className="px-4 py-3 font-semibold text-[13px] text-[#0F172A]">
                      {claim.patientName} ({claim.bed})
                    </td>
                    <td className="px-4 py-3 text-[13px] text-[#475569]">{claim.provider}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`text-[12px] font-semibold ${
                          claim.status === 'Approved' ? 'text-[#065F46]' : 'text-[#92400E]'
                        }`}
                      >
                        {claim.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[13px] text-right tabular-nums">
                      ₹{claim.approvedAmount.toLocaleString('en-IN')}.00
                    </td>
                    <td className="px-4 py-3 text-right">
                      {claim.status !== 'Approved' ? (
                        <button
                          type="button"
                          onClick={() => handleApproveClaim(claim.claimId)}
                          className="px-2.5 py-1 rounded border border-[#E2E8F0] text-[12px] font-semibold wl-text hover:bg-[#F0FDFA]"
                        >
                          Approve Pre-Auth
                        </button>
                      ) : (
                        <span className="text-[12px] text-[#64748B]">Cleared</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
