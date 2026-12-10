import { useEffect, useState } from 'react';
import { CheckCircle2, Plus, Printer } from 'lucide-react';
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
  const [billTab, setBillTab] = useState<'opd' | 'ipd' | 'tpa'>('opd');
  const [opdReceipts, setOpdReceipts] = useState<OpdReceipt[]>([]);
  const [ipdItems, setIpdItems] = useState<IpdLineItem[]>([]);
  const [tpaClaims, setTpaClaims] = useState<TpaClaim[]>([]);
  const [activeIpdPatient, setActiveIpdPatient] = useState<{
    uhid: string;
    patientName: string;
    bedId: string;
    doctor: string;
    dayCount: number;
  } | null>(null);
  const [kpis, setKpis] = useState({
    todayRevenue: 0,
    opdRevenue: 0,
    ipdRevenue: 0,
    pharmacyRevenue: 0,
    occupiedBeds: 0,
    totalBeds: 0,
    activeStaff: 0,
    pendingTpaAmount: 0,
    pendingTpaCount: 0,
  });
  const [ipdTotals, setIpdTotals] = useState({
    grossTotal: 0,
    cgst: 0,
    sgst: 0,
    tpaApproved: 0,
    advancePaid: 0,
    netPayable: 0,
    settled: false,
  });
  const [upiAmt, setUpiAmt] = useState('0');
  const [cashAmt, setCashAmt] = useState('0');
  const [cardAmt, setCardAmt] = useState('0');
  const [settling, setSettling] = useState(false);

  // Add IPD Charge inline form
  const [chargeParticulars, setChargeParticulars] = useState('');
  const [chargeDetails, setChargeDetails] = useState('');
  const [chargeAmount, setChargeAmount] = useState('');

  // Add TPA Claim inline form
  const [tpaProvider, setTpaProvider] = useState('');
  const [tpaAmount, setTpaAmount] = useState('');

  const loadBilling = async () => {
    try {
      const res = await medosApi.getBillingSummary();
      setKpis({
        todayRevenue: res.kpis.todayRevenue,
        opdRevenue: res.kpis.opdRevenue || 0,
        ipdRevenue: res.kpis.ipdRevenue || 0,
        pharmacyRevenue: res.kpis.pharmacyRevenue || 0,
        occupiedBeds: res.kpis.occupiedBeds,
        totalBeds: res.kpis.totalBeds,
        activeStaff: res.kpis.activeStaff,
        pendingTpaAmount: res.kpis.pendingTpaAmount,
        pendingTpaCount: res.kpis.pendingTpaCount,
      });
      setActiveIpdPatient(res.activeIpdPatient);
      setOpdReceipts(res.opdReceipts);
      setIpdItems(res.ipdItems);
      setIpdTotals(res.ipdTotals);
      setTpaClaims(res.tpaClaims);
      if (res.ipdTotals.netPayable > 0 && upiAmt === '0' && cashAmt === '0' && cardAmt === '0') {
        setUpiAmt(String(res.ipdTotals.netPayable));
      }
    } catch {
      // Handled centrally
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
  const occupancyPct =
    kpis.totalBeds > 0 ? Math.round((kpis.occupiedBeds / kpis.totalBeds) * 100) : 0;

  const handleAddIpdCharge = async () => {
    if (!activeIpdPatient) return;
    const total = parseAmount(chargeAmount);
    if (!chargeParticulars.trim() || total <= 0) {
      onToast('Enter charge description and amount.');
      return;
    }
    try {
      await medosApi.addIpdCharge({
        uhid: activeIpdPatient.uhid,
        particulars: chargeParticulars.trim(),
        details: chargeDetails.trim(),
        qtyLabel: '1 Unit',
        rate: total,
        total,
      });
      setChargeParticulars('');
      setChargeDetails('');
      setChargeAmount('');
      await loadBilling();
      onToast(`Added ₹${total.toLocaleString('en-IN')} to ${activeIpdPatient.patientName}'s IPD bill.`);
    } catch {
      // Handled centrally
    }
  };

  const handleSettleBill = async () => {
    if (!activeIpdPatient) return;
    setSettling(true);
    try {
      const res = await medosApi.settleIpdBill({
        uhid: activeIpdPatient.uhid,
        upi: parseAmount(upiAmt),
        cash: parseAmount(cashAmt),
        card: parseAmount(cardAmt),
      });
      await loadBilling();
      onToast(
        `Final GST Bill ${res.settlement.receiptNumber} settled (₹${res.settlement.netPayable.toLocaleString('en-IN')})!`
      );
    } catch {
      // Handled centrally
    } finally {
      setSettling(false);
    }
  };

  const handleCreateTpaClaim = async () => {
    if (!activeIpdPatient) {
      onToast('Admit an IPD patient first to submit a TPA claim.');
      return;
    }
    const amt = parseAmount(tpaAmount);
    if (!tpaProvider.trim() || amt <= 0) {
      onToast('Enter insurer / TPA name and claim amount.');
      return;
    }
    try {
      await medosApi.createTpaClaim({
        patientName: activeIpdPatient.patientName,
        uhid: activeIpdPatient.uhid,
        bed: activeIpdPatient.bedId,
        provider: tpaProvider.trim(),
        approvedAmount: amt,
      });
      setTpaProvider('');
      setTpaAmount('');
      await loadBilling();
      onToast(`TPA Pre-Auth submitted for ${activeIpdPatient.patientName}`);
    } catch {
      // Handled centrally
    }
  };

  const handleApproveClaim = async (claimId: string) => {
    try {
      await medosApi.approveTpaClaim(claimId);
      await loadBilling();
      onToast(`TPA Pre-Auth #${claimId} marked Approved`);
    } catch {
      // Handled centrally
    }
  };

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
        <div>
          <h2 className="font-bold text-[20px] sm:text-[24px] leading-tight text-[#0F172A] tracking-tight">
            Hospital Admin &amp; Billing Center
          </h2>
          <p className="text-[13px] sm:text-[14px] text-[#475569] mt-0.5">
            OPD receipts, consolidated IPD GST billing, and insurance / TPA claim settlements.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => onNavigateModule(9, 'rbac')}
            className="flex-1 sm:flex-none px-3.5 py-2 min-h-[42px] lg:min-h-0 rounded-md bg-white border border-[#E2E8F0] font-semibold text-[13px] text-[#0F172A] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            + Add Staff / Doctor
          </button>
          <button
            type="button"
            onClick={() => onNavigateModule(8)}
            className="flex-1 sm:flex-none px-3.5 py-2 min-h-[42px] lg:min-h-0 rounded-md wl-soft-bg border border-[#E2E8F0] font-semibold text-[13px] wl-text hover:opacity-90 whitespace-nowrap shrink-0"
          >
            View Expenses &amp; P&amp;L
          </button>
        </div>
      </div>

      {/* 4-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
            Total Revenue
          </p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">
            ₹{kpis.todayRevenue.toLocaleString('en-IN')}
          </p>
          <p className="text-[12px] text-[#64748B] mt-1">
            OPD ₹{kpis.opdRevenue.toLocaleString('en-IN')} · IPD ₹{kpis.ipdRevenue.toLocaleString('en-IN')} · Pharm ₹{kpis.pharmacyRevenue.toLocaleString('en-IN')}
          </p>
        </article>
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">Bed Occupancy</p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">
            {occupancyPct}%{' '}
            <span className="font-sans font-normal text-[13px] text-[#64748B]">
              ({kpis.occupiedBeds}/{kpis.totalBeds})
            </span>
          </p>
          <p className="text-[12px] text-[#065F46] mt-1">
            {Math.max(0, kpis.totalBeds - kpis.occupiedBeds)} beds available now
          </p>
        </article>
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
            Registered Staff
          </p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">{kpis.activeStaff}</p>
          <p className="text-[12px] text-[#64748B] mt-1">Doctors, nurses &amp; admins</p>
        </article>
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
            Pending TPA Claims
          </p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">
            ₹{kpis.pendingTpaAmount.toLocaleString('en-IN')}
          </p>
          <p className="text-[12px] text-[#92400E] mt-1">
            {kpis.pendingTpaCount} {kpis.pendingTpaCount === 1 ? 'claim' : 'claims'} awaiting approval
          </p>
        </article>
      </div>

      {/* Multi-Stage Billing Tabs */}
      <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 sm:p-5 flex flex-col gap-5">
        <div
          role="tablist"
          aria-label="Billing stages"
          className="flex flex-nowrap sm:flex-wrap items-center gap-2 border-b border-[#E2E8F0] pb-3 overflow-x-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={billTab === 'opd'}
            onClick={() => setBillTab('opd')}
            className={`px-4 py-2 min-h-[42px] lg:min-h-0 rounded-md font-semibold text-[13px] whitespace-nowrap shrink-0 transition-colors ${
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
            className={`px-4 py-2 min-h-[42px] lg:min-h-0 rounded-md font-semibold text-[13px] whitespace-nowrap shrink-0 transition-colors ${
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
            className={`px-4 py-2 min-h-[42px] lg:min-h-0 rounded-md font-semibold text-[13px] whitespace-nowrap shrink-0 transition-colors ${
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
          <div className="w-full overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
            <div className="min-w-[640px] border border-[#E2E8F0] rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                    <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                      Receipt #
                    </th>
                    <th className="px-4 py-3 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                      Patient &amp; UHID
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
                  {opdReceipts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-[13px] text-[#64748B]">
                        No OPD receipts yet. Issue an OPD token in Reception &amp; Queue to generate a receipt.
                      </td>
                    </tr>
                  ) : (
                    opdReceipts.map((r) => (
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
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* IPD CONSOLIDATED FINAL BILL */}
        {billTab === 'ipd' && (
          !activeIpdPatient ? (
            <div className="p-8 text-center border border-dashed border-[#CBD5E1] rounded-lg bg-[#F8FAFC] flex flex-col items-center gap-2">
              <p className="font-semibold text-[15px] text-[#0F172A]">No Active IPD Admission</p>
              <p className="text-[13px] text-[#64748B] max-w-md">
                Admit a patient to a ward bed in IPD Ward &amp; Vault to start accumulating room, doctor, pharmacy, and lab charges.
              </p>
              <button
                type="button"
                onClick={() => onNavigateModule(7)}
                className="mt-2 px-4 py-2 rounded-md wl-bg text-white text-[13px] font-semibold"
              >
                Go to IPD Ward &amp; Vault
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
              <div className="lg:col-span-8 flex flex-col gap-4">
                <div className="p-3.5 rounded-lg wl-soft-bg border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[15px] text-[#0F172A]">
                      {activeIpdPatient.patientName}{' '}
                      <span className="text-[#CBD5E1]">·</span>{' '}
                      <span className="font-mono text-[13px] wl-text">UHID: {activeIpdPatient.uhid}</span>
                    </p>
                    <p className="text-[12px] text-[#475569] mt-0.5">
                      Bed: <span className="font-mono font-semibold">{activeIpdPatient.bedId}</span> · Day {activeIpdPatient.dayCount} · {activeIpdPatient.doctor}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateModule(11)}
                    className="px-3 py-2 sm:py-1.5 min-h-[40px] lg:min-h-0 rounded-md bg-white border border-[#E2E8F0] text-[12px] font-semibold wl-text hover:bg-[#F8FAFC]"
                  >
                    Proceed to Discharge →
                  </button>
                </div>

                {/* Add Charge Inline Form */}
                <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                  <input
                    type="text"
                    placeholder="Charge (e.g. Doctor Rounds)"
                    value={chargeParticulars}
                    onChange={(e) => setChargeParticulars(e.target.value)}
                    className="rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    placeholder="Details (optional)"
                    value={chargeDetails}
                    onChange={(e) => setChargeDetails(e.target.value)}
                    className="rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    placeholder="Amount (₹)"
                    value={chargeAmount}
                    onChange={(e) => setChargeAmount(e.target.value)}
                    className="rounded border border-[#E2E8F0] bg-white font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                  />
                  <button
                    type="button"
                    onClick={handleAddIpdCharge}
                    className="inline-flex items-center justify-center gap-1 py-1.5 px-3 min-h-[42px] lg:min-h-0 rounded wl-bg text-white text-[12px] font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Add Charge</span>
                  </button>
                </div>

                <div className="w-full overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
                  <div className="min-w-[640px] border border-[#E2E8F0] rounded-lg overflow-hidden">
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
              </div>

              <div className="lg:col-span-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-3">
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
                    <span className="text-[#475569]">CGST (2.5%)</span>
                    <span className="font-mono tabular-nums">₹{ipdTotals.cgst.toLocaleString('en-IN')}.00</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#475569]">SGST (2.5%)</span>
                    <span className="font-mono tabular-nums">₹{ipdTotals.sgst.toLocaleString('en-IN')}.00</span>
                  </div>
                  <div className="flex justify-between text-[#065F46]">
                    <span className="font-medium">Insurance / TPA Approved</span>
                    <span className="font-mono tabular-nums">
                      -₹{ipdTotals.tpaApproved.toLocaleString('en-IN')}.00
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
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] text-[#64748B] mb-0.5">UPI</label>
                      <input
                        type="text"
                        value={upiAmt}
                        onChange={(e) => setUpiAmt(e.target.value)}
                        aria-label="UPI"
                        className="w-full rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2 py-1"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[#64748B] mb-0.5">Cash</label>
                      <input
                        type="text"
                        value={cashAmt}
                        onChange={(e) => setCashAmt(e.target.value)}
                        aria-label="Cash"
                        className="w-full rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2 py-1"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[#64748B] mb-0.5">Card</label>
                      <input
                        type="text"
                        value={cardAmt}
                        onChange={(e) => setCardAmt(e.target.value)}
                        aria-label="Card"
                        className="w-full rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2 py-1"
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={settling}
                  onClick={handleSettleBill}
                  className="w-full py-2.5 px-4 min-h-[44px] lg:min-h-0 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95 flex items-center justify-center gap-2 transition-opacity disabled:opacity-50"
                >
                  <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {ipdTotals.settled
                      ? 'Reprint Settled GST Bill'
                      : 'Settle & Print Final GST Bill'}
                  </span>
                </button>
              </div>
            </div>
          )
        )}

        {/* TPA CLAIMS */}
        {billTab === 'tpa' && (
          <div className="flex flex-col gap-4">
            {activeIpdPatient && (
              <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                <input
                  type="text"
                  placeholder="Insurer / TPA Provider (e.g. Star Health)"
                  value={tpaProvider}
                  onChange={(e) => setTpaProvider(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                />
                <input
                  type="text"
                  placeholder="Claim Amount (₹)"
                  value={tpaAmount}
                  onChange={(e) => setTpaAmount(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
                />
                <button
                  type="button"
                  onClick={handleCreateTpaClaim}
                  className="py-1.5 px-3 min-h-[42px] lg:min-h-0 rounded wl-bg text-white text-[12px] font-semibold"
                >
                  + Submit TPA Pre-Auth for {activeIpdPatient.patientName}
                </button>
              </div>
            )}

            <div className="w-full overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
              <div className="min-w-[640px] border border-[#E2E8F0] rounded-lg overflow-hidden">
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
                    {tpaClaims.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-[13px] text-[#64748B]">
                          No insurance or TPA claims recorded yet.
                        </td>
                      </tr>
                    ) : (
                      tpaClaims.map((claim) => (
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
                                className="px-2.5 py-1.5 sm:py-1 rounded border border-[#E2E8F0] text-[12px] font-semibold wl-text hover:bg-[#F0FDFA]"
                              >
                                Approve Pre-Auth
                              </button>
                            ) : (
                              <span className="text-[12px] text-[#64748B]">Cleared</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
