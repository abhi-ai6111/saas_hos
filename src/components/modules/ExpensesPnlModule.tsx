import { useEffect, useState } from 'react';
import { ShieldAlert, Trash2, Upload } from 'lucide-react';
import { ApiError, medosApi } from '../../services/apiClient';
import type { ExpenseRecord } from '../../types/medos';

interface ExpensesPnlModuleProps {
  onToast: (msg: string) => void;
}

export function ExpensesPnlModule({ onToast }: ExpensesPnlModuleProps) {
  const [expenses, setExpenses] = useState<Array<ExpenseRecord & { receiptFileName?: string }>>([]);
  const [summary, setSummary] = useState({
    monthlyRevenue: 1840000,
    totalExpenses: 785000,
    netProfit: 1055000,
    pendingVendorBills: 112000,
  });
  const [monthlyTrend, setMonthlyTrend] = useState<Array<{ month: string; rev: number; exp: number }>>([]);
  const [breakdown, setBreakdown] = useState<Array<{ label: string; pct: number }>>([]);
  const [forbiddenMsg, setForbiddenMsg] = useState<string | null>(null);

  const [vendor, setVendor] = useState('');
  const [category, setCategory] = useState('Pharmacy Stock');
  const [amountInput, setAmountInput] = useState('');
  const [billFile, setBillFile] = useState<File | null>(null);
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  const loadAnalytics = async () => {
    try {
      setForbiddenMsg(null);
      const res = await medosApi.getExpensesAnalytics('citycare');
      setSummary(res.summary);
      setMonthlyTrend(res.monthlyTrend);
      setBreakdown(res.breakdown);
      setExpenses(res.expenses);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setForbiddenMsg(err.message);
      }
    }
  };

  useEffect(() => {
    void loadAnalytics();
  }, []);

  const handleRecordExpense = async () => {
    const amt = Number(amountInput.replace(/,/g, '').trim());
    if (!vendor.trim() || !Number.isFinite(amt) || amt <= 0) {
      onToast('Enter valid vendor name and amount.');
      return;
    }
    try {
      await medosApi.createExpense('citycare', {
        vendor: vendor.trim(),
        category,
        amount: amt,
        file: billFile || undefined,
      });
      await loadAnalytics();
      onToast(`Expense recorded: ${vendor.trim()} (₹${amt.toLocaleString('en-IN')})`);
      setVendor('');
      setAmountInput('');
      setBillFile(null);
    } catch {
      // Handled by apiClient
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    try {
      await medosApi.deleteExpense('citycare', expenseId);
      await loadAnalytics();
      onToast('Expense entry deleted from ledger');
    } catch {
      // Handled by apiClient
    }
  };

  if (forbiddenMsg) {
    return (
      <section className="flex flex-col gap-5">
        <div className="p-5 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] flex items-center gap-3">
          <ShieldAlert className="w-5 h-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold text-[15px]">403 Forbidden — Hospital Admin Exclusive Module</p>
            <p className="text-[13px] mt-0.5">{forbiddenMsg}</p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-5">
      <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[#991B1B]">
          <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="font-semibold text-[13px]">
            Hospital Admin Exclusive View — Hidden from all Doctors, Pharmacy, Lab &amp; Staff roles
          </span>
        </div>
      </div>

      {/* 4 Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">Monthly Revenue</p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">
            ₹{summary.monthlyRevenue.toLocaleString('en-IN')}
          </p>
        </article>
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">Total Expenses</p>
          <p className="font-mono text-[24px] font-bold text-[#0F172A] tabular-nums mt-1">
            ₹{summary.totalExpenses.toLocaleString('en-IN')}
          </p>
        </article>
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">Net Profit</p>
          <p className="font-mono text-[24px] font-bold text-[#065F46] tabular-nums mt-1">
            ₹{summary.netProfit.toLocaleString('en-IN')}
          </p>
          <p className="text-[12px] font-semibold text-[#065F46] mt-1">+14.2% vs last month</p>
        </article>
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">Pending Vendor Bills</p>
          <p className="font-mono text-[24px] font-bold text-[#92400E] tabular-nums mt-1">
            ₹{summary.pendingVendorBills.toLocaleString('en-IN')}
          </p>
        </article>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-semibold text-[16px] text-[#0F172A]">
              6-Month Revenue vs. Expenses Trend (₹ Lakhs)
            </h3>
            <span className="text-[12px] font-mono text-[#475569]">
              {hoveredMonth
                ? (() => {
                    const m = monthlyTrend.find((x) => x.month === hoveredMonth);
                    return m ? `${m.month}: Rev ₹${m.rev}L · Exp ₹${m.exp}L` : '';
                  })()
                : 'Revenue (Teal) · Expenses (Slate)'}
            </span>
          </div>
          <svg viewBox="0 0 520 175" className="w-full h-44" aria-label="Revenue vs Expenses Chart">
            <line x1="40" y1="145" x2="500" y2="145" stroke="#CBD5E1" />
            {monthlyTrend.map((item, idx) => {
              const xBase = 60 + idx * 75;
              const revH = Math.min(130, item.rev * 6.8);
              const expH = Math.min(130, item.exp * 6.8);
              return (
                <g
                  key={item.month}
                  onMouseEnter={() => setHoveredMonth(item.month)}
                  onMouseLeave={() => setHoveredMonth(null)}
                  className="cursor-pointer"
                >
                  <rect x={xBase} y={145 - revH} width="18" height={revH} fill="#0F766E" rx="2" />
                  <rect x={xBase + 22} y={145 - expH} width="18" height={expH} fill="#94A3B8" rx="2" />
                  <text
                    x={xBase + 12}
                    y="165"
                    fontSize="11"
                    fill={item.month === 'Mar' ? '#0F172A' : '#64748B'}
                    fontWeight={item.month === 'Mar' ? '600' : '400'}
                  >
                    {item.month}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-4">
          <h3 className="font-semibold text-[16px] text-[#0F172A] mb-3">Expense Category Breakdown</h3>
          <div className="flex items-center gap-5">
            <svg viewBox="0 0 120 120" className="w-28 h-28 shrink-0" aria-label="Expense Breakdown Donut">
              <circle cx="60" cy="60" r="44" fill="none" stroke="#E2E8F0" strokeWidth="18" />
              <circle
                cx="60"
                cy="60"
                r="44"
                fill="none"
                stroke="#0F766E"
                strokeWidth="18"
                strokeDasharray="132 276"
                transform="rotate(-90 60 60)"
              />
              <circle
                cx="60"
                cy="60"
                r="44"
                fill="none"
                stroke="#0284C7"
                strokeWidth="18"
                strokeDasharray="77 276"
                strokeDashoffset="-132"
                transform="rotate(-90 60 60)"
              />
            </svg>
            <div className="flex flex-col gap-1.5 text-[13px] text-[#0F172A]">
              {breakdown.map((b, idx) => {
                const colors = ['bg-[#0F766E]', 'bg-[#0284C7]', 'bg-[#CBD5E1]', 'bg-[#94A3B8]'];
                return (
                  <span key={b.label}>
                    <span className={`inline-block w-2.5 h-2.5 rounded-xs ${colors[idx % 4]} mr-2`} />
                    {b.label} ({b.pct}%)
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Expense Ledger + Log New Expense */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0]">
                <th className="px-4 py-2.5 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                  Date
                </th>
                <th className="px-4 py-2.5 text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                  Vendor &amp; Category
                </th>
                <th className="px-4 py-2.5 text-[11px] font-semibold text-[#475569] uppercase tracking-wider text-right">
                  Amount
                </th>
                <th className="px-4 py-2.5 text-[11px] font-semibold text-[#475569] uppercase tracking-wider text-right">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {expenses.map((exp) => (
                <tr key={exp.id} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-3 font-mono text-[12px] text-[#475569] whitespace-nowrap">{exp.date}</td>
                  <td className="px-4 py-3 font-semibold text-[13px] text-[#0F172A]">
                    {exp.vendor} <span className="text-[#CBD5E1]">·</span>{' '}
                    <span className="font-normal text-[#64748B]">{exp.category}</span>
                    {exp.receiptFileName && (
                      <span className="ml-2 font-mono text-[11px] wl-text">({exp.receiptFileName})</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-[13px] text-right tabular-nums font-semibold">
                    ₹{exp.amount.toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => void handleDeleteExpense(exp.id)}
                      aria-label={`Delete expense ${exp.vendor}`}
                      className="p-1 text-[#64748B] hover:text-[#DC2626]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="xl:col-span-4 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-2.5">
          <h3 className="font-semibold text-[15px] text-[#0F172A]">+ Log New Expense</h3>
          <input
            type="text"
            placeholder="Vendor Name"
            value={vendor}
            onChange={(e) => setVendor(e.target.value)}
            className="rounded border border-[#E2E8F0] text-[13px] px-2.5 py-1.5"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded border border-[#E2E8F0] bg-white text-[13px] px-2.5 py-1.5"
          >
            <option>Pharmacy Stock</option>
            <option>Lab Reagents</option>
            <option>Salaries</option>
            <option>Rent &amp; Utilities</option>
            <option>Equipment &amp; Misc</option>
          </select>
          <input
            type="text"
            placeholder="Amount (₹)"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            className="rounded border border-[#E2E8F0] font-mono text-[12px] px-2.5 py-1.5"
          />
          <label className="border-2 border-dashed border-[#CBD5E1] rounded p-2.5 text-center cursor-pointer hover:bg-[#F8FAFC] flex items-center justify-center gap-1.5 text-[12px] font-semibold text-[#64748B]">
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{billFile ? billFile.name : 'Attach Bill Image / PDF'}</span>
            <input
              type="file"
              accept=".pdf,.jpg,.png"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) setBillFile(file);
              }}
            />
          </label>
          <button
            type="button"
            onClick={handleRecordExpense}
            className="py-2 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95"
          >
            Record Expense
          </button>
        </div>
      </div>
    </section>
  );
}
