import {
  Activity,
  BedDouble,
  ClipboardCheck,
  FlaskConical,
  Lock,
  Pill,
  ReceiptText,
  Settings2,
  ShieldCheck,
  Smartphone,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import { MODULE_LIST, ROLE_CONFIGS } from '../data/initialData';
import type { FamilyMember, ModuleId, RoleKey } from '../types/medos';

interface SidebarProps {
  activeRole: RoleKey;
  onChangeRole: (role: RoleKey) => void;
  activeModule: ModuleId;
  onSelectModule: (modId: ModuleId) => void;
  activeMember: FamilyMember | null;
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
  activeRole,
  onChangeRole,
  activeModule,
  onSelectModule,
  activeMember,
}: SidebarProps) {
  const roleCfg = ROLE_CONFIGS[activeRole];
  const allowedModules = MODULE_LIST.filter((m) => roleCfg.allowed.includes(m.id));
  const restrictedModules = MODULE_LIST.filter((m) => !roleCfg.allowed.includes(m.id));

  return (
    <aside className="w-full lg:w-64 shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-[#E2E8F0] flex flex-col min-h-0 lg:min-h-screen">
      <div className="p-4 border-b border-[#E2E8F0] flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded wl-bg text-white flex items-center justify-center font-bold text-[15px] shrink-0">
              M
            </div>
            <div>
              <p className="font-semibold text-[15px] text-[#0F172A] leading-none">MedOS Cloud</p>
              <p className="text-[11px] font-medium text-[#64748B] mt-1">Hospital Workspace</p>
            </div>
          </div>
        </div>

        {/* Role Switcher */}
        <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="role-switcher"
              className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider"
            >
              Active Role
            </label>
            <span className="font-mono text-[11px] font-semibold wl-text tabular-nums">
              {roleCfg.allowed.length}/{MODULE_LIST.length}
            </span>
          </div>
          <select
            id="role-switcher"
            value={activeRole}
            onChange={(e) => onChangeRole(e.target.value as RoleKey)}
            className="w-full rounded border border-[#E2E8F0] bg-white text-[#0F172A] font-semibold text-[13px] py-1.5 px-2 focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30 focus:border-[#0F766E]"
          >
            {Object.values(ROLE_CONFIGS).map((cfg) => (
              <option key={cfg.key} value={cfg.key}>
                {cfg.selectLabel}
              </option>
            ))}
          </select>
          <p className="text-[12px] text-[#64748B] leading-snug">{roleCfg.hint}</p>
        </div>
      </div>

      {/* Dynamic Module Navigation */}
      <nav aria-label="Hospital Sections" className="p-3 flex-1 flex flex-col gap-1 overflow-y-auto">
        <p className="px-2 py-1 text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
          Workspaces
        </p>

        {allowedModules.map((mod) => {
          const Icon = MODULE_ICONS[mod.id];
          const isActive = activeModule === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => onSelectModule(mod.id)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-left transition-colors duration-100 whitespace-nowrap shrink-0 ${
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

        {/* Restricted Modules Notice */}
        {restrictedModules.length > 0 && (
          <div className="mt-3 p-2.5 rounded-lg bg-[#FFFBEB] border border-[#FDE68A]">
            <div className="flex items-center gap-1.5 text-[#92400E] mb-1">
              <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-semibold">Restricted Sections</span>
            </div>
            <p className="text-[12px] text-[#92400E] leading-snug">
              {restrictedModules.map((m) => m.name).join(', ')}
            </p>
          </div>
        )}
      </nav>

      {/* Active Selected Patient */}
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
    </aside>
  );
}
