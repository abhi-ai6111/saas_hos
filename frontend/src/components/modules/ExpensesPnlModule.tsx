import { useEffect, useState } from 'react';
import { ShieldAlert, Trash2, Upload } from 'lucide-react';
import { ApiError, medosApi } from '../../services/apiClient';
import type { ExpenseRecord } from '../../types/medos';

interface ExpensesPnlModuleProps {
  activeTenantId: string;
  onToast: (msg: string) => void;
}

const DONUT_COLORS = ['#0F766E', '#0284C7', '#64748B', '#94A3B8', '#CBD5E1'];
const DONUT_BG_CLASSES = [
  'bg-[#0F766E]',
  'bg-[#0284C7]',
  'bg-[#64748B]',
  'bg-[#94A3B8]',
  'bg-[#CBD5E1]',
];

export function ExpensesPnlModule({ activeTenantId, onToast }: ExpensesPnlModuleProps) {
  const [expenses, setExpenses] = useState<Array<ExpenseRecord & { receiptFileName?: string }>>([]);
  const [summary, setSummary] = useState({
    monthlyRevenue: 0,
    totalExpenses: 0,
    netProfit: 0,
    pendingVendorBills: 0,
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
      const res = await medosApi.getExpensesAnalytics(activeTenantId);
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
  }, [activeTenantId]);

  const handleRecordExpense = async () => {
    const amt = Number(amountInput.replace(/,/g, '').trim());
    if (!vendor.trim() || !Number.isFinite(amt) || amt <= 0) {
      onToast('Enter a valid vendor name and amount.');
      return;
    }
    try {
      await medosApi.createExpense(activeTenantId, {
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
      await medosApi.deleteExpense(activeTenantId, expenseId);
      await loadAnalytics();
      onToast('Expense entry removed from ledger');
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
            <p className="font-semibold text-[15px]">Access Restricted — Hospital Admin Only</p>
            <p className="text-[13px] mt-0.5">{forbiddenMsg}</p>
          </div>
        </div>
      </section>
    );
  }

  const maxTrendVal = Math.max(
    1,
    ...monthlyTrend.flatMap((m) => [m.rev, m.exp])
  );
  const circumference = 2 * Math.PI * 44;

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-bold text-[20px] sm:text-[24px] leading-tight text-[#0F172A] tracking-tight">
            Hospital Expenses &amp; Profit / Loss
          </h2>
          <p className="text-[13px] sm:text-[14px] text-[#475569] mt-0.5">
            Track hospital operating expenses, vendor bills, and live net profit from OPD, Pharmacy, and IPD collections.
          </p>
        </div>
        <span className="text-[12px] font-semibold text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] px-3 py-1 rounded-md">
          Hospital Admin Financial View
        </span>
      </div>

      {/* 4 Financial KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">Total Revenue</p>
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
          <p
            className={`font-mono text-[24px] font-bold tabular-nums mt-1 ${
              summary.netProfit >= 0 ? 'text-[#065F46]' : 'text-[#991B1B]'
            }`}
          >
            ₹{summary.netProfit.toLocaleString('en-IN')}
          </p>
        </article>
        <article className="bg-white border border-[#E2E8F0] rounded-lg p-4 h-full">
          <p className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
            Pending Vendor Bills
          </p>
          <p className="font-mono text-[24px] font-bold text-[#92400E] tabular-nums mt-1">
            ₹{summary.pendingVendorBills.toLocaleString('en-IN')}
          </p>
        </article>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-5 items-stretch">
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="font-semibold text-[16px] text-[#0F172A]">
              Revenue vs. Expenses Trend (₹ Lakhs)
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
          {monthlyTrend.length === 0 ? (
            <div className="h-44 flex items-center justify-center rounded bg-[#F8FAFC] border border-dashed border-[#CBD5E1] text-[12px] text-[#64748B] text-center px-3">
              Record bills or hospital expenses to see the monthly revenue vs. expense chart.
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <svg viewBox="0 0 520 175" className="w-full min-w-[300px] h-44" aria-label="Revenue vs Expenses Chart">
                <line x1="40" y1="145" x2="500" y2="145" stroke="#CBD5E1" />
                {monthlyTrend.map((item, idx) => {
                  const xBase = 60 + idx * 75;
                  const revH = Math.max(4, Math.min(125, (item.rev / maxTrendVal) * 120));
                  const expH = Math.max(4, Math.min(125, (item.exp / maxTrendVal) * 120));
                  return (
                    <g
                      key={item.month}
                      onMouseEnter={() => setHoveredMonth(item.month)}
                      onMouseLeave={() => setHoveredMonth(null)}
                      className="cursor-pointer"
                    >
                      <rect x={xBase} y={145 - revH} width="18" height={revH} fill="#0F766E" rx="2" />
                      <rect x={xBase + 22} y={145 - expH} width="18" height={expH} fill="#94A3B8" rx="2" />
                      <text x={xBase + 10} y="165" fontSize="11" fill="#0F172A" fontWeight="600">
                        {item.month}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          )}
        </div>

        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4">
          <h3 className="font-semibold text-[16px] text-[#0F172A] mb-3">Expense Category Breakdown</h3>
          {breakdown.length === 0 ? (
            <div className="h-36 flex items-center justify-center rounded bg-[#F8FAFC] border border-dashed border-[#CBD5E1] text-[12px] text-[#64748B] text-center px-4">
              No expense categories recorded yet. Log an expense below to view the breakdown.
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-5">
              <svg viewBox="0 0 120 120" className="w-28 h-28 shrink-0" aria-label="Expense Breakdown Donut">
                <circle cx="60" cy="60" r="44" fill="none" stroke="#E2E8F0" strokeWidth="18" />
                {(() => {
                  let cumulative = 0;
                  return breakdown.map((b, idx) => {
                    const segLen = (b.pct / 100) * circumference;
                    const offset = -cumulative;
                    cumulative += segLen;
                    return (
                      <circle
                        key={b.label}
                        cx="60"
                        cy="60"
                        r="44"
                        fill="none"
                        stroke={DONUT_COLORS[idx % DONUT_COLORS.length]}
                        strokeWidth="18"
                        strokeDasharray={`${segLen} ${circumference}`}
                        strokeDashoffset={offset}
                        transform="rotate(-90 60 60)"
                      />
                    );
                  });
                })()}
              </svg>
              <div className="flex flex-col gap-1.5 text-[13px] text-[#0F172A] w-full sm:w-auto">
                {breakdown.map((b, idx) => (
                  <span key={b.label}>
                    <span
                      className={`inline-block w-2.5 h-2.5 rounded-xs ${
                        DONUT_BG_CLASSES[idx % DONUT_BG_CLASSES.length]
                      } mr-2`}
                    />
                    {b.label} ({b.pct}%)
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Expense Ledger + Log New Expense */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
        <div className="lg:col-span-8 w-full overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
          <div className="min-w-[640px] bg-white border border-[#E2E8F0] rounded-lg overflow-hidden">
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
              {expenses.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-[13px] text-[#64748B]">
                    No expenses logged yet. Use the form on the right to record vendor invoices or hospital operating costs.
                  </td>
                </tr>
              ) : (
                expenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono text-[12px] text-[#475569] whitespace-nowrap">
                      {exp.date}
                    </td>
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
                ))
              )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-2.5">
          <h3 className="font-semibold text-[15px] text-[#0F172A]">+ Log New Expense</h3>
          <input
            type="text"
            placeholder="Vendor Name"
            value={vendor}
            onChange={(e) => setVendor(e.target.value)}
            className="rounded border border-[#E2E8F0] text-base sm:text-[13px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded border border-[#E2E8F0] bg-white text-base sm:text-[13px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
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
            className="rounded border border-[#E2E8F0] font-mono text-base sm:text-[12px] min-h-[42px] lg:min-h-0 px-2.5 py-1.5"
          />
          <label className="border-2 border-dashed border-[#CBD5E1] rounded p-2.5 min-h-[42px] lg:min-h-0 text-center cursor-pointer hover:bg-[#F8FAFC] flex items-center justify-center gap-1.5 text-[12px] font-semibold text-[#64748B]">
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
            className="py-2 min-h-[44px] lg:min-h-0 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95"
          >
            Record Expense
          </button>
        </div>
      </div>
    </section>
  );
}
