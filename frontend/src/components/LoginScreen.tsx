import { useState, type FormEvent } from 'react';
import {
  BedDouble,
  FlaskConical,
  KeyRound,
  Lock,
  Pill,
  ReceiptText,
  ShieldCheck,
  Smartphone,
  Stethoscope,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { medosApi } from '../services/apiClient';
import type { AuthUserSession } from '../types/medos';

interface LoginScreenProps {
  hospitalName: string;
  onAuthenticated: (token: string, user: AuthUserSession) => void;
  onToast: (msg: string) => void;
}

interface QuickRoleAccount {
  label: string;
  subtitle: string;
  email: string;
  pin: string;
  icon: typeof ShieldCheck;
  category: 'developer' | 'hospital' | 'patient';
}

const WORKSPACE_ACCOUNTS: QuickRoleAccount[] = [
  {
    label: 'SaaS Super Admin (Developer)',
    subtitle: 'Full platform control + Role Preview Switcher',
    email: 'superadmin@medos.in',
    pin: '9999',
    icon: ShieldCheck,
    category: 'developer',
  },
  {
    label: 'Support Staff',
    subtitle: 'Setup & data migration only (Zero-PII)',
    email: 'support@medos.in',
    pin: '1001',
    icon: Wrench,
    category: 'hospital',
  },
  {
    label: 'Hospital Admin (Owner)',
    subtitle: 'Operations, billing, staff, discharge & P&L',
    email: 'admin@hospital.medos.in',
    pin: '2001',
    icon: ReceiptText,
    category: 'hospital',
  },
  {
    label: 'Doctor',
    subtitle: 'Assigned patients EMR, Lab, IPD & Discharge',
    email: 'doctor@hospital.medos.in',
    pin: '3001',
    icon: Stethoscope,
    category: 'hospital',
  },
  {
    label: 'Receptionist (Front Desk)',
    subtitle: 'Patient registration, OPD tokens & billing',
    email: 'reception@hospital.medos.in',
    pin: '4001',
    icon: UserCheck,
    category: 'hospital',
  },
  {
    label: 'Nurse (IPD Ward)',
    subtitle: 'Vitals capture, IPD beds, rounds & discharge',
    email: 'nurse@hospital.medos.in',
    pin: '5001',
    icon: BedDouble,
    category: 'hospital',
  },
  {
    label: 'Pharmacist (POS)',
    subtitle: 'OPD/IPD dispensing & Schedule H inventory',
    email: 'pharmacy@hospital.medos.in',
    pin: '6001',
    icon: Pill,
    category: 'hospital',
  },
  {
    label: 'Lab & Radiology Tech',
    subtitle: 'Diagnostic queue & report publishing',
    email: 'lab@hospital.medos.in',
    pin: '7001',
    icon: FlaskConical,
    category: 'hospital',
  },
  {
    label: 'Patient Portal',
    subtitle: 'Family health vault, live token & consent OTP',
    email: 'patient@hospital.medos.in',
    pin: '8001',
    icon: Smartphone,
    category: 'patient',
  },
];

export function LoginScreen({ hospitalName, onAuthenticated, onToast }: LoginScreenProps) {
  const [mode, setMode] = useState<'staff' | 'patient'>('staff');
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [patientLookup, setPatientLookup] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const performLogin = async (targetEmail: string, targetPin: string) => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await medosApi.login(targetEmail, targetPin);
      onAuthenticated(res.token, res.user);
      onToast(`Signed in as ${res.user.name}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStaffSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !pin.trim()) {
      setErrorMsg('Please enter both your email and PIN.');
      return;
    }
    await performLogin(email.trim(), pin.trim());
  };

  const handlePatientSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!patientLookup.trim()) {
      setErrorMsg('Please enter your registered mobile number or UHID.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await medosApi.patientLogin(patientLookup.trim());
      onAuthenticated(res.token, res.user);
      onToast('Signed in to Patient Family Vault');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to open Patient Portal');
    } finally {
      setSubmitting(false);
    }
  };

  const devAccount = WORKSPACE_ACCOUNTS.find((a) => a.category === 'developer')!;
  const staffAccounts = WORKSPACE_ACCOUNTS.filter((a) => a.category === 'hospital');
  const patientAccount = WORKSPACE_ACCOUNTS.find((a) => a.category === 'patient')!;

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col items-center justify-center p-3 sm:p-4 lg:p-8 overflow-x-hidden">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-stretch">
        {/* Left Panel: Credential Login Form */}
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-5 sm:p-6 lg:p-7 flex flex-col justify-between shadow-xs">
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg wl-bg text-white flex items-center justify-center font-bold text-[18px] shrink-0">
                M
              </div>
              <div>
                <h1 className="font-bold text-[19px] text-[#0F172A] leading-tight">
                  MedOS Cloud
                </h1>
                <p className="text-[12px] text-[#64748B]">{hospitalName} · Role-Scoped Access</p>
              </div>
            </div>

            <div className="inline-flex p-1 rounded-lg bg-[#F1F5F9] border border-[#E2E8F0] gap-1">
              <button
                type="button"
                onClick={() => {
                  setMode('staff');
                  setErrorMsg(null);
                }}
                className={`flex-1 py-1.5 px-3 rounded text-[12px] font-semibold transition-colors ${
                  mode === 'staff' ? 'bg-white wl-text shadow-xs' : 'text-[#475569]'
                }`}
              >
                Staff &amp; Admin Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('patient');
                  setErrorMsg(null);
                }}
                className={`flex-1 py-1.5 px-3 rounded text-[12px] font-semibold transition-colors ${
                  mode === 'patient' ? 'bg-white wl-text shadow-xs' : 'text-[#475569]'
                }`}
              >
                Patient Portal
              </button>
            </div>

            {mode === 'staff' ? (
              <form onSubmit={handleStaffSubmit} className="flex flex-col gap-3.5">
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-[12px] font-semibold text-[#334155] mb-1"
                  >
                    Work Email
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g. doctor@hospital.medos.in"
                    className="w-full min-h-[42px] rounded-md border border-[#E2E8F0] bg-[#F8FAFC] focus:bg-white text-base sm:text-sm px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="login-pin"
                    className="block text-[12px] font-semibold text-[#334155] mb-1"
                  >
                    Access PIN
                  </label>
                  <input
                    id="login-pin"
                    type="password"
                    inputMode="numeric"
                    required
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    placeholder="Enter 4-digit PIN"
                    className="w-full min-h-[42px] rounded-md border border-[#E2E8F0] bg-[#F8FAFC] focus:bg-white font-mono text-base sm:text-sm px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  />
                </div>

                {errorMsg && (
                  <p className="text-[12px] text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-1 w-full min-h-[44px] py-2.5 px-4 rounded-md wl-bg text-white font-semibold text-sm inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50"
                >
                  <KeyRound className="w-4 h-4" aria-hidden="true" />
                  <span>{submitting ? 'Signing In...' : 'Sign In to Workspace'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handlePatientSubmit} className="flex flex-col gap-3.5">
                <div>
                  <label
                    htmlFor="patient-mobile"
                    className="block text-[12px] font-semibold text-[#334155] mb-1"
                  >
                    Registered Mobile Number or UHID
                  </label>
                  <input
                    id="patient-mobile"
                    type="text"
                    required
                    value={patientLookup}
                    onChange={(e) => setPatientLookup(e.target.value)}
                    placeholder="e.g. +91 98765 43210 or MED-2026-..."
                    className="w-full min-h-[42px] rounded-md border border-[#E2E8F0] bg-[#F8FAFC] focus:bg-white text-base sm:text-sm px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
                  />
                </div>

                {errorMsg && (
                  <p className="text-[12px] text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-3 py-2">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-1 w-full min-h-[44px] py-2.5 px-4 rounded-md wl-bg text-white font-semibold text-sm inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50"
                >
                  <Smartphone className="w-4 h-4" aria-hidden="true" />
                  <span>{submitting ? 'Opening Vault...' : 'Open Patient Health Vault'}</span>
                </button>
              </form>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-[#E2E8F0] flex items-start gap-2 text-[11px] text-[#64748B]">
            <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 wl-text" aria-hidden="true" />
            <span>
              Each staff login opens only their assigned clinical or counter workspace. Only the
              SaaS Super Admin can switch and preview other roles.
            </span>
          </div>
        </div>

        {/* Right Panel: Role-Specific Workspace Entry */}
        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-6 flex flex-col gap-4 shadow-xs">
          <div>
            <h2 className="font-semibold text-[15px] text-[#0F172A]">
              Choose Your Role Workspace
            </h2>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Select a workspace below to sign in directly, or enter any hospital staff account added
              in Settings.
            </p>
          </div>

          {/* SaaS Developer (Super Admin) — Exclusive Role Switcher */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider wl-text">
              SaaS Developer (Role Switcher Enabled)
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void performLogin(devAccount.email, devAccount.pin)}
              className="w-full text-left p-3 rounded-lg border-2 wl-border wl-soft-bg hover:opacity-95 transition-opacity flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 disabled:opacity-50"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-md wl-bg text-white flex items-center justify-center shrink-0">
                  <devAccount.icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-[13px] text-[#0F172A]">{devAccount.label}</p>
                  <p className="text-[11px] text-[#475569]">{devAccount.subtitle}</p>
                </div>
              </div>
              <div className="sm:text-right pl-12 sm:pl-0 shrink-0">
                <p className="font-mono text-[11px] font-semibold wl-text">{devAccount.email}</p>
                <p className="font-mono text-[10px] text-[#64748B]">PIN: {devAccount.pin}</p>
              </div>
            </button>
          </div>

          {/* Hospital Staff & Support Roles — Strictly Scoped */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Hospital Staff &amp; Support (Locked to Own Workspace)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {staffAccounts.map((acc) => {
                const Icon = acc.icon;
                return (
                  <button
                    key={acc.email}
                    type="button"
                    disabled={submitting}
                    onClick={() => void performLogin(acc.email, acc.pin)}
                    className="text-left p-2.5 rounded-lg border border-[#E2E8F0] hover:border-[#0F766E] hover:bg-[#F8FAFC] transition-colors flex items-start gap-2.5 disabled:opacity-50"
                  >
                    <div className="w-8 h-8 rounded bg-[#F1F5F9] text-[#334155] flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[12px] text-[#0F172A] truncate">
                        {acc.label}
                      </p>
                      <p className="text-[11px] text-[#64748B] leading-snug line-clamp-1">
                        {acc.subtitle}
                      </p>
                      <p className="font-mono text-[10px] text-[#94A3B8] mt-0.5 truncate">
                        {acc.email} · PIN {acc.pin}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Patient Portal */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Patient Access
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void performLogin(patientAccount.email, patientAccount.pin)}
              className="w-full text-left p-2.5 rounded-lg border border-[#E2E8F0] hover:border-[#0F766E] hover:bg-[#F8FAFC] transition-colors flex items-center justify-between gap-3 disabled:opacity-50"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded bg-[#ECFDF5] text-[#065F46] flex items-center justify-center shrink-0">
                  <patientAccount.icon className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-[12px] text-[#0F172A]">{patientAccount.label}</p>
                  <p className="text-[11px] text-[#64748B]">{patientAccount.subtitle}</p>
                </div>
              </div>
              <span className="font-mono text-[10px] text-[#64748B] shrink-0">
                PIN {patientAccount.pin}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
