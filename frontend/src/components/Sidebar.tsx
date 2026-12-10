import { useEffect } from 'react';
import {
  Activity,
  BedDouble,
  ClipboardCheck,
  FlaskConical,
  Lock,
  LogOut,
  Pill,
  ReceiptText,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Smartphone,
  Stethoscope,
  UserCheck,
  X,
} from 'lucide-react';
import { MODULE_LIST, ROLE_CONFIGS } from '../data/initialData';
import type { AuthUserSession, FamilyMember, ModuleId, RoleKey } from '../types/medos';

interface SidebarProps {
  authSession: AuthUserSession;
  activeRole: RoleKey;
  onChangeRole: (role: RoleKey) => void;
  onSignOut: () => void;
  activeModule: ModuleId;
  onSelectModule: (modId: ModuleId) => void;
  activeMember: FamilyMember | null;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

const MODULE_ICONS: Record<ModuleId, typeof ShieldCheck> = {
  1: ShieldCheck,
  2: ReceiptText,
  3: UserCheck,
  4: Stethoscope,
  5: Pill,
  6: FlaskConical,
  7: BedDouble,
  8: Activity,
  9: Settings2,
  10: Smartphone,
  11: ClipboardCheck,
};

export function Sidebar({
  authSession,
  activeRole,
  onChangeRole,
  onSignOut,
  activeModule,
  onSelectModule,
  activeMember,
  mobileOpen = false,
  onCloseMobile,
}: SidebarProps) {
  const canSwitchRoles = authSession.canSwitchRoles;
  const isPreviewingOtherRole = canSwitchRoles && activeRole !== 'saas_super_admin';
  const roleCfg = ROLE_CONFIGS[activeRole];
  const allowedModules = MODULE_LIST.filter((m) => roleCfg.allowed.includes(m.id));
  const restrictedModules = MODULE_LIST.filter((m) => !roleCfg.allowed.includes(m.id));
  const showSelectedPatient = activeRole !== 'saas_support' && activeRole !== 'patient';

  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const renderSidebarInner = (isMobileDrawer: boolean) => (
    <>
      <div className="p-4 border-b border-[#E2E8F0] flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded wl-bg text-white flex items-center justify-center font-bold text-[15px] shrink-0">
              M
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-[15px] text-[#0F172A] leading-none truncate">
                MedOS Cloud
              </p>
              <p className="text-[11px] font-medium text-[#64748B] mt-1 truncate">
                {activeRole === 'patient' ? 'Patient Health Portal' : 'Hospital Workspace'}
              </p>
            </div>
          </div>

          {isMobileDrawer && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="min-h-[42px] min-w-[42px] rounded-md border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC] inline-flex items-center justify-center shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* ONLY SaaS Super Admin (Developer) gets the Role Preview Switcher */}
        {canSwitchRoles ? (
          <div className="bg-[#F0FDFA] border border-[#99F6E4] rounded-lg p-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={isMobileDrawer ? 'role-switcher-mobile' : 'role-switcher'}
                className="text-[10px] font-semibold wl-text uppercase tracking-wider"
              >
                Developer Role Switcher
              </label>
              <span className="font-mono text-[11px] font-semibold wl-text tabular-nums">
                {roleCfg.allowed.length}/{MODULE_LIST.length}
              </span>
            </div>
            <select
              id={isMobileDrawer ? 'role-switcher-mobile' : 'role-switcher'}
              value={activeRole}
              onChange={(e) => onChangeRole(e.target.value as RoleKey)}
              className="w-full min-h-[42px] lg:min-h-0 rounded border border-[#CBD5E1] bg-white text-[#0F172A] font-semibold text-base sm:text-[13px] py-1.5 px-2 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
            >
              {Object.values(ROLE_CONFIGS).map((cfg) => (
                <option key={cfg.key} value={cfg.key}>
                  {cfg.selectLabel}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-[#475569] leading-snug">{roleCfg.hint}</p>
            {isPreviewingOtherRole && (
              <button
                type="button"
                onClick={() => onChangeRole('saas_super_admin')}
                className="mt-0.5 w-full min-h-[38px] lg:min-h-0 py-1.5 lg:py-1 px-2 rounded bg-white border wl-border wl-text font-semibold text-[11px] inline-flex items-center justify-center gap-1 hover:bg-[#F8FAFC]"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Return to Super Admin</span>
              </button>
            )}
          </div>
        ) : (
          /* All Other Users: Locked Profile Card (No Role Switcher) */
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-2.5 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold text-[#64748B] uppercase tracking-wider">
                Signed-In Role
              </span>
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded wl-soft-bg wl-text">
                {roleCfg.label}
              </span>
            </div>
            <p className="font-semibold text-[13px] text-[#0F172A] truncate">{authSession.name}</p>
            <p className="text-[11px] text-[#64748B] leading-snug">{roleCfg.hint}</p>
          </div>
        )}
      </div>

      {/* Role-Scoped Workspace Navigation */}
      <nav aria-label="Hospital Sections" className="p-3 flex-1 flex flex-col gap-1 overflow-y-auto">
        <p className="px-2 py-1 text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
          {activeRole === 'patient' ? 'My Health' : 'My Workspaces'}
        </p>

        {allowedModules.map((mod) => {
          const Icon = MODULE_ICONS[mod.id];
          const isActive = activeModule === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => onSelectModule(mod.id)}
              className={`w-full min-h-[42px] lg:min-h-0 flex items-center gap-2.5 px-3 py-2 rounded-md text-left transition-colors duration-100 whitespace-nowrap shrink-0 ${
                isActive
                  ? 'wl-soft-bg wl-text font-semibold'
                  : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A] font-medium'
              }`}
            >
              <Icon className="w-[17px] h-[17px] shrink-0" aria-hidden="true" />
              <span className="text-[13px] truncate flex-1">{mod.name}</span>
            </button>
          );
        })}

        {/* Show Restricted Sections preview info ONLY to Super Admin when previewing another role */}
        {isPreviewingOtherRole && restrictedModules.length > 0 && (
          <div className="mt-3 p-2.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A]">
            <div className="flex items-center gap-1.5 text-[#92400E] mb-1">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-semibold">Hidden for {roleCfg.label}</span>
            </div>
            <p className="text-[11px] text-[#92400E] leading-snug">
              {restrictedModules.map((m) => m.name).join(', ')}
            </p>
          </div>
        )}
      </nav>

      {/* Active Selected Patient (hidden for Zero-PII Support and Patient Portal) */}
      {showSelectedPatient && (
        <div className="p-3 border-t border-[#E2E8F0] bg-[#F8FAFC] flex flex-col gap-1">
          <span className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wide">
            Selected Patient
          </span>
          {activeMember ? (
            <>
              <p className="text-[13px] font-semibold text-[#0F172A] truncate">
                {activeMember.name} ({activeMember.ageGender})
              </p>
              <p className="font-mono text-[11px] wl-text truncate">
                {activeMember.uhid} · {activeMember.relation}
              </p>
            </>
          ) : (
            <p className="text-[12px] text-[#64748B]">No patient selected yet</p>
          )}
        </div>
      )}

      {/* Sign Out / Switch Account */}
      <div className="p-3 border-t border-[#E2E8F0] bg-white">
        <button
          type="button"
          onClick={onSignOut}
          className="w-full min-h-[42px] lg:min-h-0 py-2 px-3 rounded-md border border-[#E2E8F0] text-[#475569] hover:text-[#991B1B] hover:border-[#FECACA] hover:bg-[#FEF2F2] text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop Fixed Left Sidebar (lg and up) */}
      <aside className="hidden lg:flex lg:w-64 shrink-0 bg-white border-r border-[#E2E8F0] flex-col min-h-screen">
        {renderSidebarInner(false)}
      </aside>

      {/* Mobile / Tablet Slide-Over Navigation Drawer (< lg) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true" aria-label="Navigation Menu">
          <button
            type="button"
            aria-label="Close navigation backdrop"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-[#0F172A]/45 backdrop-blur-xs cursor-default"
          />
          <aside className="relative z-10 w-[288px] max-w-[85vw] bg-white h-full border-r border-[#E2E8F0] shadow-2xl flex flex-col">
            {renderSidebarInner(true)}
          </aside>
        </div>
      )}
    </>
  );
}
