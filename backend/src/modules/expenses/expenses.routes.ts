import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { db, uploadVaultFile } from '../../core/db/firebaseClient.js';
import { DEFAULT_TENANT_ID } from '../../core/db/seedService.js';
import { assertTenantAccess, requireHospitalAdminOnly } from '../../core/middleware/rbacGuard.js';

export const expensesRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const createExpenseSchema = z.object({
  vendor: z.string().min(2).max(120),
  category: z.string().min(2).max(80),
  amount: z.coerce.number().positive(),
  date: z.string().max(30).optional(),
});

// Enforce Hospital Admin Exclusive Lock on EVERY expenses route (403 for all other roles)
expensesRouter.use('/:id/expenses', requireHospitalAdminOnly);

/**
 * GET /api/v1/tenants/:id/expenses/analytics
 * Computes live Revenue vs. Expense aggregation strictly from real OPD, Pharmacy, IPD, and Expense records.
 */
expensesRouter.get('/:id/expenses/analytics', async (req, res) => {
  const tenantId = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_TENANT_ID;
  if (!assertTenantAccess(req, res, tenantId)) return;

  const [expenses, opdReceipts, pharmacyInvoices, ipdSettlements] = await Promise.all([
    db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/expenses`),
    db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/opd_receipts`),
    db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/pharmacy_invoices`),
    db.listCollection<Record<string, unknown>>(`tenants/${tenantId}/ipd_settlements`),
  ]);

  const monthlyRevenue = Math.round(
    opdReceipts.reduce((sum, r) => sum + Number(r.amount || 0), 0) +
      pharmacyInvoices.reduce((sum, p) => sum + Number(p.grandTotal || 0), 0) +
      ipdSettlements.reduce((sum, s) => sum + Number(s.paidSum || 0), 0)
  );
  const totalExpenses = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const netProfit = monthlyRevenue - totalExpenses;

  const categoryTotals: Record<string, number> = {
    Salaries: 0,
    'Pharmacy Stock': 0,
    'Rent & Utilities': 0,
    'Lab Reagents': 0,
    'Equipment & Misc': 0,
  };
  for (const exp of expenses) {
    const cat = String(exp.category || 'Equipment & Misc');
    categoryTotals[cat] = (categoryTotals[cat] || 0) + Number(exp.amount || 0);
  }

  const breakdown =
    totalExpenses === 0
      ? []
      : [
          { label: 'Salaries', pct: Math.round(((categoryTotals['Salaries'] || 0) / totalExpenses) * 100) },
          {
            label: 'Pharmacy Stock',
            pct: Math.round(((categoryTotals['Pharmacy Stock'] || 0) / totalExpenses) * 100),
          },
          {
            label: 'Rent & Utilities',
            pct: Math.round(((categoryTotals['Rent & Utilities'] || 0) / totalExpenses) * 100),
          },
          {
            label: 'Lab & Equipment',
            pct: Math.max(
              0,
              Math.round(
                (((categoryTotals['Lab Reagents'] || 0) + (categoryTotals['Equipment & Misc'] || 0)) /
                  totalExpenses) *
                  100
              )
            ),
          },
        ].filter((b) => b.pct > 0);

  const currentMonthLabel = new Date().toLocaleDateString('en-IN', { month: 'short' });
  const monthlyTrend =
    monthlyRevenue === 0 && totalExpenses === 0
      ? []
      : [
          {
            month: currentMonthLabel,
            rev: Math.round((monthlyRevenue / 100000) * 100) / 100,
            exp: Math.round((totalExpenses / 100000) * 100) / 100,
            revAmount: monthlyRevenue,
            expAmount: totalExpenses,
          },
        ];

  res.json({
    summary: {
      monthlyRevenue,
      totalExpenses,
      netProfit,
      pendingVendorBills: 0,
    },
    monthlyTrend,
    breakdown,
    expenses: expenses.sort((a, b) => String(b.id).localeCompare(String(a.id))),
  });
});

/**
 * POST /api/v1/tenants/:id/expenses
 * Logs a new hospital expense with optional receipt upload.
 */
expensesRouter.post('/:id/expenses', upload.single('receipt'), async (req, res) => {
  const tenantId = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_TENANT_ID;
  if (!assertTenantAccess(req, res, tenantId)) return;
  const parsed = createExpenseSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter a valid vendor name, category, and amount.' });
    return;
  }

  let receiptUrl: string | undefined;
  let receiptFileName: string | undefined;
  if (req.file) {
    const saved = await uploadVaultFile(
      `tenants/${tenantId}/expense-receipts`,
      req.file.originalname,
      req.file.buffer,
      req.file.mimetype
    );
    receiptUrl = saved.publicUrl;
    receiptFileName = req.file.originalname;
  }

  const id = `exp-${Date.now()}`;
  const todayLabel =
    parsed.data.date ||
    new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });

  const expense = {
    id,
    date: todayLabel,
    vendor: parsed.data.vendor,
    category: parsed.data.category,
    amount: parsed.data.amount,
    receiptUrl,
    receiptFileName,
    createdBy: req.auth?.email,
    createdAt: new Date().toISOString(),
  };

  await db.setDoc(`tenants/${tenantId}/expenses`, id, expense);
  res.status(201).json({ expense });
});

/**
 * DELETE /api/v1/tenants/:id/expenses/:expenseId
 */
expensesRouter.delete('/:id/expenses/:expenseId', async (req, res) => {
  const tenantId = req.params.id.replace(/[^a-zA-Z0-9_-]/g, '') || DEFAULT_TENANT_ID;
  if (!assertTenantAccess(req, res, tenantId)) return;
  const deleted = await db.deleteDoc(`tenants/${tenantId}/expenses`, req.params.expenseId);
  if (!deleted) {
    res.status(404).json({ error: 'Expense entry not found' });
    return;
  }
  res.json({ deleted: true, id: req.params.expenseId });
});
