import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const FAMILY_PHONE = '+91 98765 43210';
const LAKSHMI_ABHA = '91-1234-5678-9012';

test.describe.serial('MedOS Full-Stack Browser-to-Database E2E Suite', () => {
  let context: BrowserContext;
  let page: Page;

  let hospitalAName = 'Apollo City Care';
  let hospitalBName = 'Sunshine Multispecialty';
  let pharmacyCName = 'MedPlus Express';
  let rameshUhid = '';
  let lakshmiUhid = '';

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    page = await context.newPage();

    // Sign in as SaaS Super Admin (Developer) via real /api/v1/auth/login
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /MedOS Cloud/i })).toBeVisible();
    await page.getByLabel(/Work Email/i).fill('superadmin@medos.in');
    await page.getByLabel(/Access PIN/i).fill('9999');
    await page.getByRole('button', { name: /Sign In to Workspace/i }).click();
    await expect(page.getByRole('heading', { name: /Platform Admin & Hospital Onboarding/i })).toBeVisible();
  });

  test.afterAll(async () => {
    await context?.close();
  });

  async function switchRole(roleValue: string) {
    const roleSelect = page.locator('#role-switcher');
    await expect(roleSelect).toBeVisible();
    await roleSelect.selectOption(roleValue);
  }

  async function switchFacilityByName(name: string) {
    const facilitySelect = page.getByLabel('Active Facility');
    await expect(facilitySelect).toBeVisible();
    const optionValue = await facilitySelect
      .locator('option', { hasText: name })
      .first()
      .getAttribute('value');
    expect(optionValue, `Expected facility option matching "${name}"`).toBeTruthy();
    await facilitySelect.selectOption(optionValue!);
    await expect(page.locator('header h1')).toContainText(name);
  }

  test('Step 1 — Super Admin Onboards Two Hospitals & One Standalone Pharmacy (UI -> Backend)', async () => {
    // 1a. Onboard Hospital A (Apollo City Care) with HFR ID IN2910001111
    await page.locator('#onboard-entity-type').selectOption('Multispecialty Hospital (All Modules)');
    await page.locator('#onboard-hospital-name').fill(hospitalAName);
    await page.locator('#onboard-subdomain').fill('apollo-citycare.medos.in');
    await page.locator('#onboard-hfr').fill('IN2910001111');
    await page.getByRole('button', { name: 'Create Facility' }).click();
    await expect(page.locator('table').first()).toContainText(hospitalAName);

    // 1b. Onboard Hospital B (Sunshine Multispecialty) with HFR ID IN2810002222
    await page.locator('#onboard-entity-type').selectOption('Multispecialty Hospital (All Modules)');
    await page.locator('#onboard-hospital-name').fill(hospitalBName);
    await page.locator('#onboard-subdomain').fill('sunshine-multi.medos.in');
    await page.locator('#onboard-hfr').fill('IN2810002222');
    await page.getByRole('button', { name: 'Create Facility' }).click();
    await expect(page.locator('table').first()).toContainText(hospitalBName);

    // 1c. Onboard Standalone Pharmacy C (MedPlus Express)
    await page.locator('#onboard-entity-type').selectOption('Standalone Pharmacy (POS + GST)');
    await page.locator('#onboard-hospital-name').fill(pharmacyCName);
    await page.locator('#onboard-subdomain').fill('medplus-express.medos.in');
    await page.locator('#onboard-hfr').fill('');
    await page.getByRole('button', { name: 'Create Facility' }).click();
    await expect(page.locator('table').first()).toContainText(pharmacyCName);

    // Full page reload -> assert persistence in Active Onboarded Facilities table
    await page.reload();
    await expect(page.getByRole('heading', { name: /Platform Admin & Hospital Onboarding/i })).toBeVisible();
    const tenantsTable = page.locator('table').first();
    await expect(tenantsTable).toContainText(hospitalAName);
    await expect(tenantsTable).toContainText('IN2910001111');
    await expect(tenantsTable).toContainText(hospitalBName);
    await expect(tenantsTable).toContainText('IN2810002222');
    await expect(tenantsTable).toContainText(pharmacyCName);
  });

  test('Step 2 — Reception Family Lookup & Registration (Hospital A UI)', async () => {
    await switchFacilityByName(hospitalAName);
    await switchRole('receptionist');
    await page.getByRole('button', { name: 'Reception & Queue' }).click();
    await expect(page.getByRole('heading', { name: /Reception, Family Registration & Queue Desk/i })).toBeVisible();

    // Type family phone number
    const phoneInput = page.getByPlaceholder('+91 98765 00001');
    await phoneInput.fill(FAMILY_PHONE);

    // Register Ramesh Kumar (45M, Self)
    await page.getByRole('button', { name: '+ Register Patient' }).click();
    await page.getByPlaceholder('Full Name *').fill('Ramesh Kumar');
    await page.getByPlaceholder('Age/Sex (e.g. 42F) *').fill('45M');
    await page.getByRole('button', { name: 'Register & Generate UHID' }).click();
    const mainArea = page.getByRole('main');
    await expect(mainArea.getByText(/Patient Smart Pass/i)).toBeVisible();
    await expect(mainArea.getByText('Ramesh Kumar (45M)').first()).toBeVisible();
    const rameshUhidText = await mainArea.locator('p', { hasText: /^UHID: MED-2026-/ }).first().innerText();
    rameshUhid = rameshUhidText.replace('UHID:', '').trim();
    expect(rameshUhid).toMatch(/^MED-2026-\d{6}$/);

    // Register Lakshmi Devi (72F, Mother) with ABHA ID 91-1234-5678-9012
    await phoneInput.fill(FAMILY_PHONE);
    await page.getByRole('button', { name: '+ Register Patient' }).click();
    await page.getByPlaceholder('Full Name *').fill('Lakshmi Devi');
    await page.getByPlaceholder('Age/Sex (e.g. 42F) *').fill('72F');
    const relationSelect = page.locator('select').filter({ has: page.locator('option', { hasText: 'Mother' }) }).first();
    await relationSelect.selectOption('Mother');
    await page.getByPlaceholder('14-Digit ABHA (Opt)').fill(LAKSHMI_ABHA);
    await page.getByRole('button', { name: 'Register & Generate UHID' }).click();

    await expect(mainArea.getByText('Lakshmi Devi (72F)').first()).toBeVisible();
    const lakshmiUhidText = await mainArea.locator('p', { hasText: /^UHID: MED-2026-/ }).first().innerText();
    lakshmiUhid = lakshmiUhidText.replace('UHID:', '').trim();
    expect(lakshmiUhid).toMatch(/^MED-2026-\d{6}$/);
    expect(lakshmiUhid).not.toBe(rameshUhid);
    await expect(mainArea.getByText(`ABHA: ${LAKSHMI_ABHA}`).first()).toBeVisible();

    // Assign Dr. Rajesh Sharma and issue OPD Token #1 for Lakshmi Devi
    const doctorInput = page.getByPlaceholder('Enter Doctor Name');
    if (await doctorInput.isVisible()) {
      await doctorInput.fill('Dr. Rajesh Sharma');
    }
    await page.getByRole('button', { name: 'Issue OPD Token' }).click();
    await expect(page.getByText(/#1\s+Lakshmi Devi \(72F\)/)).toBeVisible();

    // Record Nurse Vitals (BP: 140/90, Temp: 99.4°F, SpO2: 97%)
    await page.getByPlaceholder('BP (120/80)').fill('140/90');
    await page.getByPlaceholder('Temp (98.6°F)').fill('99.4°F');
    await page.getByPlaceholder('SpO2 (99%)').fill('97%');
    await page.getByRole('button', { name: 'Save Vitals' }).click();

    await expect(page.getByText('BP: 140/90')).toBeVisible();
    await expect(page.getByText('SpO2: 97%')).toBeVisible();
  });

  test('Step 3 — Doctor Consultation & Rx Push (Hospital A UI)', async () => {
    await switchRole('doctor');
    await page.getByRole('button', { name: 'Doctor Console' }).click();
    await expect(page.getByText(/Doctor Consultation Workspace/i)).toBeVisible();

    // Select Lakshmi Devi from Doctor Queue
    await page.getByRole('button', { name: /Lakshmi Devi \(72F\)/ }).click();
    await expect(page.locator('h3', { hasText: 'Lakshmi Devi' })).toBeVisible();

    // Enter diagnosis
    await page
      .getByPlaceholder(/Enter chief complaints, examination findings/i)
      .fill('Viral Fever & Hypertension');

    // Add Dolo 650mg and Telma 40mg from Digital Quick Rx
    const doloRow = page.locator('div', { hasText: 'Tab. Dolo 650mg' }).filter({ has: page.getByRole('button', { name: 'Add to Rx' }) }).last();
    await doloRow.getByRole('button', { name: 'Add to Rx' }).click();

    const telmaRow = page.locator('div', { hasText: 'Tab. Telma 40mg' }).filter({ has: page.getByRole('button', { name: 'Add to Rx' }) }).last();
    await telmaRow.getByRole('button', { name: 'Add to Rx' }).click();

    // Select CBC Complete Blood Count lab order
    await page.getByRole('button', { name: 'CBC Complete Blood Count' }).click();

    // Save & Push to Pharmacy/Lab
    await page.getByRole('button', { name: /Save & Send to Pharmacy \/ Lab/i }).click();
    await expect(page.getByText(/Consultation saved for Lakshmi Devi/i)).toBeVisible();
    // Queue advances from #0 -> #1, so Call Next Token now displays #2
    await expect(page.getByRole('button', { name: /Call Next Token \(#2\)/ })).toBeVisible();
    // Patient history immediately reflects the saved consultation
    await expect(page.getByText(/Consultation: Viral Fever & Hypertension/).first()).toBeVisible();
  });

  test('Step 4 — Pharmacy Dispensing & Standalone Pharmacy Sync (UI -> Backend)', async () => {
    await switchRole('pharmacist');
    await page.getByRole('button', { name: 'Pharmacy POS' }).click();
    await expect(page.getByRole('heading', { name: /Pharmacy POS & Dispensing Counter/i })).toBeVisible();

    // Look up Lakshmi Devi by UHID
    await page.getByPlaceholder('Filter by Mobile or UHID...').fill(lakshmiUhid);
    const doloTableRow = page.locator('tbody tr', { hasText: 'Tab. Dolo 650mg' });
    await expect(doloTableRow).toBeVisible();
    await expect(page.locator('tbody tr', { hasText: 'Tab. Telma 40mg' })).toBeVisible();

    // Adjust Dolo 650mg to 1 Strip + 5 Loose Tablets (1S + 5T)
    const incLooseBtn = doloTableRow.getByRole('button', { name: 'Increase loose tablets' });
    for (let i = 0; i < 5; i++) {
      await incLooseBtn.click();
      await expect(doloTableRow).toContainText(`${i + 1}T`);
    }
    await expect(doloTableRow).toContainText('1S');
    await expect(doloTableRow).toContainText('5T');
    // Verify GST + Grand Total present
    await expect(page.getByText('CGST (6%)')).toBeVisible();
    await expect(page.getByText('SGST (6%)')).toBeVisible();

    // Complete Hospital A Pharmacy Checkout
    await page.getByRole('button', { name: 'Collect Payment Now' }).click();
    await expect(page.getByText(/GST Invoice PHM-GST-/i)).toBeVisible();

    // Switch tenant to Standalone Pharmacy C (MedPlus Express)
    await switchFacilityByName(pharmacyCName);

    // Search +91 98765 43210 in TopHeader Family Lookup and select Lakshmi Devi
    const headerSearch = page.getByLabel(/Search patient by Mobile, Name, UHID, or ABHA/i);
    await headerSearch.fill(FAMILY_PHONE);
    await page.getByRole('button', { name: /Lakshmi Devi/i }).first().click();

    // Dispense Telma 40mg at MedPlus Express linked to Lakshmi Devi's UHID
    const otcSelect = page.locator('select').filter({ has: page.locator('option', { hasText: 'Tab. Telma 40mg' }) }).first();
    await otcSelect.selectOption('Tab. Telma 40mg');
    await page.getByRole('button', { name: 'Add Medicine' }).click();
    const phmCRow = page.locator('tbody tr', { hasText: 'Tab. Telma 40mg' });
    await expect(phmCRow).toBeVisible();
    await expect(phmCRow).toContainText('TM26-088'); // Earliest FEFO batch (07/27 before 05/28)

    await page.getByRole('button', { name: 'Collect Payment Now' }).click();
    await expect(page.getByText(/GST Invoice PHM-GST-/i)).toBeVisible();
  });

  test('Step 5 — Lab Report Upload & Patient Mobile Companion Check (UI -> Backend)', async () => {
    // Switch back to Hospital A (Apollo City Care) & Lab Technician role
    await switchFacilityByName(hospitalAName);
    await switchRole('lab_tech');
    await page.getByRole('button', { name: 'Lab & Radiology', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Lab & Radiology Diagnostics Portal/i })).toBeVisible();

    // Locate Lakshmi Devi's CBC order
    const cbcOrderCard = page.getByRole('button', { name: /Lakshmi Devi.*CBC Complete Blood Count/i });
    await expect(cbcOrderCard).toBeVisible();
    await cbcOrderCard.click();

    // Enter WBC/CRP and upload a real PDF buffer
    await page.locator('#wbc-val').fill('11,200 /µL');
    await page.locator('#crp-val').fill('14.5 mg/L');
    const pdfInput = page.locator('input[type="file"][accept*=".pdf"]');
    await pdfInput.setInputFiles({
      name: 'lakshmi-cbc-report.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF'),
    });
    await expect(page.getByText('lakshmi-cbc-report.pdf', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Publish & Sync to Patient Record' }).click();
    await expect(page.getByText('Published to UHID').first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open Report PDF' })).toBeVisible();

    // Open [10] Patient Mobile App Companion & verify unified cross-facility timeline
    await switchRole('saas_super_admin');
    await page.getByRole('button', { name: 'Patient Mobile', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Patient Mobile App Preview/i })).toBeVisible();

    // Switch family card to Lakshmi Devi
    const mobileMain = page.getByRole('main');
    await mobileMain.getByRole('button', { name: 'Lakshmi', exact: true }).click();
    await expect(mobileMain.getByText(lakshmiUhid).first()).toBeVisible();
    await expect(mobileMain.getByText(`ABHA: ${LAKSHMI_ABHA}`).first()).toBeVisible();
    await expect(mobileMain.locator('svg[aria-label="QR Code"]').first()).toBeVisible();

    // Verify Hospital A prescription, Hospital A pharmacy bill, Pharmacy C bill, and CBC lab report
    await expect(mobileMain.getByText(/Viral Fever & Hypertension/).first()).toBeVisible();
    await expect(mobileMain.getByText(new RegExp(`Today · ${hospitalAName}`)).first()).toBeVisible();
    await expect(mobileMain.getByText(new RegExp(`Today · ${pharmacyCName}`)).first()).toBeVisible();
    await expect(mobileMain.getByText(/lakshmi-cbc-report\.pdf/).first()).toBeVisible();
  });

  test('Step 6 — Cross-Hospital Transfer & 6-Digit OTP Consent (Hospital B UI)', async () => {
    // Switch active facility to Hospital B (Sunshine Multispecialty) and role to RECEPTIONIST
    await switchFacilityByName(hospitalBName);
    await switchRole('receptionist');
    await page.getByRole('button', { name: 'Reception & Queue', exact: true }).click();

    // Search +91 98765 43210 in TopHeader Family Lookup -> select Lakshmi Devi
    const headerSearch = page.getByLabel(/Search patient by Mobile, Name, UHID, or ABHA/i);
    await headerSearch.fill(FAMILY_PHONE);
    await page.getByRole('button', { name: /Lakshmi Devi/i }).first().click();

    // Link existing UHID to Hospital B by issuing an OPD Token at Sunshine Multispecialty
    const doctorInput = page.getByPlaceholder('Enter Doctor Name');
    if (await doctorInput.isVisible()) {
      await doctorInput.fill('Dr. Rajesh Sharma');
    }
    await page.getByRole('button', { name: 'Issue OPD Token' }).click();
    await expect(page.getByText(/#1\s+Lakshmi Devi \(72F\)/)).toBeVisible();

    // Switch role to DOCTOR at Hospital B -> verify Hospital A history is LOCKED before OTP
    await switchRole('doctor');
    await page.getByRole('button', { name: 'Doctor Console', exact: true }).click();
    await page.getByRole('button', { name: /Lakshmi Devi \(72F\)/ }).click();

    const docMain = page.getByRole('main');
    await expect(docMain.getByText(/Cross-Hospital History Locked/i)).toBeVisible();
    await expect(docMain.getByText(/Viral Fever & Hypertension/)).toHaveCount(0);
    await expect(docMain.getByText(/lakshmi-cbc-report\.pdf/)).toHaveCount(0);
    await expect(docMain.getByText(new RegExp(pharmacyCName))).toHaveCount(0);

    // Request 6-digit Consent OTP -> read OTP -> verify OTP
    await docMain.getByRole('button', { name: 'Request 6-Digit Consent OTP' }).click();
    const otpPreviewEl = page.getByTestId('dev-otp-preview');
    await expect(otpPreviewEl).toBeVisible();
    const otpText = await otpPreviewEl.innerText();
    const otpDigits = otpText.replace(/\D/g, '').slice(-6);
    expect(otpDigits).toMatch(/^\d{6}$/);

    await docMain.getByPlaceholder('6-digit Consent OTP').fill(otpDigits);
    await docMain.getByRole('button', { name: 'Verify OTP' }).click();

    // Verify lock lifts and Hospital A diagnosis, vitals, CBC lab PDF, and Pharmacy C bill ALL render!
    await expect(docMain.getByText(/Cross-Hospital History Locked/i)).toHaveCount(0);
    await expect(docMain.getByText(/Consultation: Viral Fever & Hypertension/).first()).toBeVisible();
    await expect(docMain.getByText(/BP: 140\/90/).first()).toBeVisible();
    await expect(docMain.getByText(/SpO2: 97%/).first()).toBeVisible();
    await expect(docMain.getByText(/lakshmi-cbc-report\.pdf/).first()).toBeVisible();
    await expect(docMain.getByText(new RegExp(pharmacyCName)).first()).toBeVisible();
  });

  test('Step 7 — Offline-First Sync Queue (Browser Offline Simulation)', async () => {
    await switchRole('receptionist');
    await page.getByRole('button', { name: 'Reception & Queue', exact: true }).click();

    // Select Ramesh Kumar (+91 98765 43210)
    const recMain = page.getByRole('main');
    await recMain.getByRole('button', { name: /Ramesh/i }).first().click();
    await expect(recMain.getByText('Ramesh Kumar (45M)').first()).toBeVisible();
    const doctorInput = page.getByPlaceholder('Enter Doctor Name');
    if (await doctorInput.isVisible()) {
      await doctorInput.fill('Dr. Rajesh Sharma');
    }

    // Go offline in Chromium context
    await context.setOffline(true);

    // Issue OPD token for Ramesh Kumar while offline
    await page.getByRole('button', { name: 'Issue OPD Token' }).click();

    // Assert TopHeader displays Offline Mode • 1 Pending and optimistic local token succeeds
    await expect(page.getByText('Offline Mode • 1 Pending')).toBeVisible();
    await expect(recMain.getByText(/#.*Ramesh Kumar \(45M\)/).first()).toBeVisible();

    // Restore connectivity -> assert auto-sync completes (Online • Synced)
    await context.setOffline(false);
    await expect(page.getByText('Online • Synced')).toBeVisible({ timeout: 15_000 });

    // Full page reload -> assert Ramesh Kumar's synced token persists in backend DB
    await page.reload();
    await switchRole('receptionist');
    await page.getByRole('button', { name: 'Reception & Queue', exact: true }).click();
    await expect(page.getByText(/#2\s+Ramesh Kumar \(45M\)/)).toBeVisible();
  });

  test('Step 8 — RBAC Security & Admin-Exclusive Expenses + 1-Click Export', async () => {
    // Switch back to Hospital A (Apollo City Care)
    await switchFacilityByName(hospitalAName);

    // 8a. DOCTOR cannot see Expenses & P&L in sidebar (hidden by RBAC)
    await switchRole('doctor');
    await expect(page.getByRole('button', { name: 'Expenses & P&L' })).toHaveCount(0);

    // 8b. PHARMACIST cannot see Expenses & P&L in sidebar (hidden by RBAC)
    await switchRole('pharmacist');
    await expect(page.getByRole('button', { name: 'Expenses & P&L' })).toHaveCount(0);

    // Verify backend also enforces 403 Forbidden for Doctor/Pharmacist on Expenses API
    const token = await page.evaluate(() => window.sessionStorage.getItem('medos_session_token'));
    const activeTenant = await page.evaluate(() => window.sessionStorage.getItem('medos_active_tenant'));
    const exp403Res = await page.request.get(`/api/v1/tenants/${activeTenant}/expenses/analytics`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'x-medos-role': 'pharmacist',
        'x-medos-tenant': activeTenant || 'citycare',
      },
    });
    expect(exp403Res.status()).toBe(403);

    // 8c. Switch role to HOSPITAL_ADMIN -> open Expenses & P&L and log ₹12,500 Medical Supplies
    await switchRole('hospital_admin');
    await page.getByRole('button', { name: 'Expenses & P&L', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Hospital Expenses & Profit \/ Loss/i })).toBeVisible();

    await page.getByPlaceholder('Vendor Name').fill('Medical Supplies Vendor');
    await page.getByPlaceholder('Amount (₹)').fill('12500');
    await page.getByRole('button', { name: 'Record Expense' }).click();

    await expect(page.getByRole('cell', { name: /Medical Supplies Vendor/i }).first()).toBeVisible();
    await expect(page.getByRole('main').getByText('₹12,500').first()).toBeVisible();

    // 8d. Open [9] Hospital Settings -> Data Export & Activity Log -> 1-Click Full Hospital Export
    await page.getByRole('button', { name: 'Settings & Import', exact: true }).click();
    await page.getByRole('button', { name: 'Data Export & Activity Log' }).click();
    await expect(page.getByRole('heading', { name: /Download Complete Hospital Backup/i })).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download Hospital Backup' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.zip$/i);

    // Verify Activity Log records FULL_TENANT_EXPORT
    await expect(page.getByText(/FULL_TENANT_EXPORT/i).first()).toBeVisible();
  });
});
