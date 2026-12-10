import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  LogOut,
  Menu,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  Verified,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { DESIGN_IMAGES, ROLE_CONFIGS } from '../data/initialData';
import { medosApi } from '../services/apiClient';
import {
  type OfflineMutation,
  type OfflineQueueSnapshot,
  removeOfflineMutation,
  subscribeOfflineQueue,
} from '../services/offlineSyncQueue';
import type { AuthUserSession, FamilyMember, RoleKey, WhiteLabelConfig } from '../types/medos';
import { ResilientImage } from './ResilientImage';

interface TopHeaderProps {
  whiteLabel: WhiteLabelConfig;
  authSession: AuthUserSession;
  activeRole: RoleKey;
  activeTenantId: string;
  tenantsList: Array<WhiteLabelConfig & { id: string }>;
  onSwitchTenant: (tenantId: string) => void;
  familyMembers: FamilyMember[];
  activeMember: FamilyMember | null;
  onFamilyMembersLoaded: (members: FamilyMember[]) => void;
  onSelectFamilyMember: (memberId: string) => void;
  onJumpToAddMember: () => void;
  onExitPreview: () => void;
  onSignOut: () => void;
  onOpenMobileNav?: () => void;
}

function getFriendlyActionLabel(item: OfflineMutation): string {
  const path = item.endpoint.replace('/api/v1', '');
  if (path.startsWith('/opd/tokens') && !path.includes('vitals')) return 'OPD Token Registration';
  if (path.includes('vitals')) return 'Patient Vitals Update';
  if (path.includes('pharmacy')) return 'Pharmacy Dispense';
  return 'Pending Update';
}

export function TopHeader({
  whiteLabel,
  authSession,
  activeRole,
  activeTenantId,
  tenantsList,
  onSwitchTenant,
  familyMembers,
  activeMember,
  onFamilyMembersLoaded,
  onSelectFamilyMember,
  onJumpToAddMember,
  onExitPreview,
  onSignOut,
  onOpenMobileNav,
}: TopHeaderProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<FamilyMember[]>(familyMembers);
  const [syncDrawerOpen, setSyncDrawerOpen] = useState(false);
  const [syncSnap, setSyncSnap] = useState<OfflineQueueSnapshot>({
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    syncing: false,
    items: [],
    pendingCount: 0,
    conflictCount: 0,
    lastSyncedAt: null,
  });

  const roleCfg = ROLE_CONFIGS[activeRole];
  const canSearchPatients = activeRole !== 'saas_support' && activeRole !== 'patient';
  const showSyncBadge = activeRole !== 'saas_support' && activeRole !== 'patient';
  const isPreviewingOtherRole = authSession.canSwitchRoles && activeRole !== 'saas_super_admin';

  useEffect(() => {
    setResults(familyMembers);
  }, [familyMembers]);

  useEffect(() => {
    return subscribeOfflineQueue((snap) => setSyncSnap(snap));
  }, []);

  useEffect(() => {
    if (!popoverOpen && !mobileSearchOpen) return;
    const trimmed = searchQuery.trim();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await medosApi.familyLookup(trimmed);
        setResults(res.members);
        if (!trimmed) {
          onFamilyMembersLoaded(res.members);
        }
      } catch {
        // Handled centrally
      } finally {
        setSearching(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchQuery, popoverOpen, mobileSearchOpen, activeRole, onFamilyMembersLoaded]);

  const renderSearchPopover = () => (
    <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-[#E2E8F0] rounded-lg shadow-lg z-50 p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
        <span className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider truncate">
          {searchQuery.trim() ? `Matches for "${searchQuery.trim()}"` : 'Registered Patients'}
        </span>
        <button
          type="button"
          onClick={() => {
            setPopoverOpen(false);
            setMobileSearchOpen(false);
          }}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#64748B] hover:text-[#0F172A] shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          <span>Close</span>
        </button>
      </div>

      {searching ? (
        <p className="text-[12px] text-[#64748B] py-2 text-center">Searching patient records...</p>
      ) : results.length === 0 ? (
        <p className="text-[12px] text-[#64748B] py-2 text-center">
          {searchQuery.trim()
            ? `No patient found for "${searchQuery.trim()}".`
            : 'No patients registered yet. Add your first patient at Reception.'}
        </p>
      ) : (
        <div className="max-h-56 overflow-y-auto flex flex-col gap-1.5">
          {results.map((member) => {
            const isSelected = activeMember?.id === member.id;
            return (
              <button
                key={member.uhid}
                type="button"
                onClick={() => {
                  onSelectFamilyMember(member.id);
                  setPopoverOpen(false);
                  setMobileSearchOpen(false);
                }}
                className={`w-full min-h-[42px] text-left px-3 py-2 rounded-md border flex items-center justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'wl-soft-bg wl-border'
                    : 'border-[#E2E8F0] hover:bg-[#F8FAFC]'
                }`}
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[13px] text-[#0F172A] truncate">
                    {member.name}{' '}
                    <span className="font-normal text-[12px] text-[#64748B]">
                      ({member.ageGender} · {member.relation})
                    </span>
                  </p>
                  <p className="font-mono text-[11px] wl-text truncate">
                    {member.uhid} {member.phone ? `· ${member.phone}` : ''}
                  </p>
                </div>
                <span
                  className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                    isSelected ? 'wl-text' : 'text-[#475569]'
                  }`}
                >
                  {isSelected
                    ? member.wardBed
                      ? `Selected · ${member.wardBed}`
                      : 'Selected'
                    : 'Select'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          setPopoverOpen(false);
          setMobileSearchOpen(false);
          onJumpToAddMember();
        }}
        className="w-full min-h-[42px] lg:min-h-0 py-2 rounded-md border border-dashed wl-border wl-text font-semibold text-[12px] hover:bg-[#F0FDFA] transition-colors"
      >
        + Register New Patient / Family Member
      </button>
    </div>
  );

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-[#E2E8F0] px-3 sm:px-4 lg:px-6 py-2.5 lg:py-3 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2 sm:gap-3 lg:gap-4 min-w-0">
        {/* Zone 1: Mobile Hamburger + Hospital Brand */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 sm:flex-initial">
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
            className="lg:hidden min-h-[40px] min-w-[40px] rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] hover:bg-[#F1F5F9] inline-flex items-center justify-center shrink-0"
          >
            <Menu className="w-5 h-5" aria-hidden="true" />
          </button>

          <ResilientImage
            src={DESIGN_IMAGES.hospitalLogo}
            alt={`${whiteLabel.hospitalName} logo`}
            fallbackType="logo"
            className="w-8 h-8 sm:w-10 sm:h-10 rounded object-cover border border-[#E2E8F0] shrink-0"
          />

          <div className="min-w-0 flex-1 sm:flex-initial">
            <div className="flex items-center gap-x-2.5 gap-y-0.5 min-w-0">
              <h1 className="font-semibold text-[14px] sm:text-[15px] text-[#0F172A] truncate">
                {whiteLabel.hospitalName}
              </h1>
              {whiteLabel.gstin && (
                <span className="hidden xl:inline font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                  GSTIN: {whiteLabel.gstin}
                </span>
              )}
              {whiteLabel.gstin && whiteLabel.drugLicense && (
                <span className="hidden xl:inline text-[#CBD5E1]" aria-hidden="true">
                  ·
                </span>
              )}
              {whiteLabel.drugLicense && (
                <span className="hidden xl:inline font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                  DL: {whiteLabel.drugLicense}
                </span>
              )}
            </div>
            <p className="hidden sm:block font-mono text-[11px] text-[#64748B] truncate">
              {whiteLabel.subdomain}
              {whiteLabel.hfrFacilityId ? ` · HFR: ${whiteLabel.hfrFacilityId}` : ''}
            </p>
          </div>

          {authSession.canSwitchRoles && tenantsList.length > 0 && (
            <select
              aria-label="Active Facility"
              value={activeTenantId}
              onChange={(e) => onSwitchTenant(e.target.value)}
              className="hidden sm:block ml-1 lg:ml-2 rounded border border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A] font-semibold text-xs py-1.5 px-2 max-w-[150px] lg:max-w-[200px] truncate focus:outline-none focus:border-[#0F766E]"
            >
              {tenantsList.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.hospitalName}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Zone 2: Desktop / Tablet Inline Patient Search Bar */}
        {canSearchPatients ? (
          <div className="hidden md:block relative flex-1 max-w-lg min-w-[220px]">
            <Users
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 wl-text pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setPopoverOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPopoverOpen(true);
              }}
              placeholder="Search patient by Mobile, Name, UHID, or ABHA..."
              aria-label="Search patient by Mobile, Name, UHID, or ABHA"
              className="w-full pl-9 pr-24 py-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] text-[12px] placeholder:text-[#64748B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
            />
            <button
              type="button"
              onClick={() => setPopoverOpen((prev) => !prev)}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded wl-soft-bg wl-text font-semibold text-[11px] whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
            >
              {results.length} {results.length === 1 ? 'Patient' : 'Patients'}
            </button>

            {popoverOpen && renderSearchPopover()}
          </div>
        ) : (
          <div className="hidden md:block flex-1" />
        )}

        {/* Zone 3: Compact Mobile Actions + Desktop Controls */}
        <div className="relative flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {/* Mobile Expandable Search Trigger (< md) */}
          {canSearchPatients && (
            <button
              type="button"
              onClick={() => {
                setMobileSearchOpen((prev) => !prev);
                setPopoverOpen(false);
              }}
              aria-label="Toggle patient search"
              aria-expanded={mobileSearchOpen}
              className={`md:hidden min-h-[40px] min-w-[40px] rounded-md border inline-flex items-center justify-center shrink-0 transition-colors ${
                mobileSearchOpen
                  ? 'wl-soft-bg wl-border wl-text'
                  : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]'
              }`}
            >
              {mobileSearchOpen ? (
                <X className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Search className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          )}

          {isPreviewingOtherRole && (
            <button
              type="button"
              onClick={onExitPreview}
              className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-full bg-[#FEF3C7] border border-[#FCD34D] text-[#92400E] text-[11px] font-semibold whitespace-nowrap hover:bg-[#FDE68A] transition-colors max-w-[130px] sm:max-w-none"
            >
              <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span className="truncate">
                <span className="hidden sm:inline">Previewing {roleCfg.label} · </span>Exit
              </span>
            </button>
          )}

          {showSyncBadge && (
            <button
              type="button"
              onClick={() => setSyncDrawerOpen((prev) => !prev)}
              title="Connection & Sync Status"
              className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 py-1 sm:py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap transition-colors max-w-[130px] sm:max-w-none ${
                !syncSnap.online || syncSnap.pendingCount > 0 || syncSnap.conflictCount > 0
                  ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                  : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
              }`}
            >
              {!syncSnap.online ? (
                <WifiOff className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : (
                <Wifi className="w-3 h-3 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">
                {!syncSnap.online
                  ? `Offline Mode • ${syncSnap.pendingCount} Pending`
                  : syncSnap.syncing
                  ? 'Syncing...'
                  : syncSnap.pendingCount > 0
                  ? `Pending Sync • ${syncSnap.pendingCount}`
                  : 'Online • Synced'}
              </span>
            </button>
          )}

          {showSyncBadge && syncDrawerOpen && (
            <div className="absolute right-0 top-full mt-2 w-[calc(100vw-1.5rem)] max-w-xs sm:w-80 bg-white border border-[#E2E8F0] rounded-lg shadow-lg z-50 p-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                <span className="text-[11px] font-semibold text-[#0F172A] uppercase tracking-wider">
                  Pending Offline Updates
                </span>
                <button
                  type="button"
                  onClick={() => setSyncDrawerOpen(false)}
                  className="text-[#64748B] hover:text-[#0F172A] p-1"
                  aria-label="Close sync panel"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#475569]">
                <span>
                  Connection:{' '}
                  <strong className={syncSnap.online ? 'text-[#065F46]' : 'text-[#92400E]'}>
                    {syncSnap.online ? 'Online' : 'Offline'}
                  </strong>
                </span>
                {syncSnap.lastSyncedAt && (
                  <span className="font-mono text-[10px]">
                    Synced {new Date(syncSnap.lastSyncedAt).toLocaleTimeString()}
                  </span>
                )}
              </div>

              {syncSnap.items.length === 0 ? (
                <p className="text-[12px] text-[#64748B] py-2 text-center bg-[#F8FAFC] rounded border border-[#E2E8F0]">
                  All patient tokens, vitals, and pharmacy bills are up to date.
                </p>
              ) : (
                <div className="max-h-48 overflow-y-auto flex flex-col gap-1.5">
                  {syncSnap.items.map((item) => (
                    <div
                      key={item.id}
                      className={`p-2 rounded border text-[11px] flex flex-col gap-1 ${
                        item.status === 'conflict'
                          ? 'bg-[#FEF2F2] border-[#FECACA]'
                          : 'bg-[#F8FAFC] border-[#E2E8F0]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#0F172A] truncate">
                          {getFriendlyActionLabel(item)}
                        </span>
                        <button
                          type="button"
                          onClick={() => void removeOfflineMutation(item.id)}
                          className="text-[#64748B] hover:text-[#991B1B] p-1"
                          title="Remove pending item"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-[#64748B]">
                        <span>{new Date(item.createdAt).toLocaleTimeString()}</span>
                        <span
                          className={`font-semibold uppercase ${
                            item.status === 'conflict' ? 'text-[#991B1B]' : 'text-[#92400E]'
                          }`}
                        >
                          {item.status === 'conflict' ? 'Needs Review' : 'Waiting'}
                        </span>
                      </div>
                      {item.conflictReason && (
                        <p className="text-[10px] text-[#991B1B] inline-flex items-start gap-1">
                          <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                          <span>{item.conflictReason}</span>
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={syncSnap.syncing || !syncSnap.online || syncSnap.pendingCount === 0}
                onClick={() => void medosApi.triggerOfflineSync()}
                className="w-full min-h-[40px] lg:min-h-0 py-1.5 px-3 rounded wl-bg text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncSnap.syncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{syncSnap.syncing ? 'Syncing...' : 'Sync Now'}</span>
              </button>
            </div>
          )}

          <span className="text-[#CBD5E1] hidden sm:inline" aria-hidden="true">
            |
          </span>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[12px] font-semibold wl-text whitespace-nowrap max-w-[140px] lg:max-w-none truncate">
            <Verified className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{roleCfg.label}</span>
          </span>
          <span className="text-[#CBD5E1] hidden xl:inline" aria-hidden="true">
            |
          </span>
          <span className="hidden xl:inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#065F46] whitespace-nowrap">
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>ABHA Ready</span>
          </span>
          <button
            type="button"
            onClick={onSignOut}
            title="Sign Out"
            aria-label="Sign Out"
            className="hidden sm:inline-flex ml-1 items-center gap-1 px-2.5 py-1 rounded border border-[#E2E8F0] text-[11px] font-semibold text-[#475569] hover:text-[#991B1B] hover:border-[#FECACA] hover:bg-[#FEF2F2] transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Mobile Expandable Search Row & Facility Switcher (< md) */}
      {canSearchPatients && mobileSearchOpen && (
        <div className="md:hidden relative w-full pt-1 flex flex-col gap-2">
          {authSession.canSwitchRoles && tenantsList.length > 0 && (
            <select
              aria-label="Active Facility (Mobile)"
              value={activeTenantId}
              onChange={(e) => onSwitchTenant(e.target.value)}
              className="sm:hidden w-full min-h-[42px] rounded-md border border-[#CBD5E1] bg-[#F8FAFC] text-[#0F172A] font-semibold text-base px-3 py-2 focus:outline-none focus:border-[#0F766E]"
            >
              {tenantsList.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.hospitalName}
                </option>
              ))}
            </select>
          )}
          <div className="relative w-full">
            <Users
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 wl-text pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPopoverOpen(true);
              }}
              placeholder="Search Mobile, Name, UHID, ABHA..."
              aria-label="Mobile search patient by Mobile, Name, UHID, or ABHA"
              className="w-full min-h-[42px] pl-9 pr-24 py-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] text-base sm:text-sm placeholder:text-[#64748B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
            />
            <span className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 rounded wl-soft-bg wl-text font-semibold text-[11px] whitespace-nowrap">
              {results.length} {results.length === 1 ? 'Patient' : 'Patients'}
            </span>
            {renderSearchPopover()}
          </div>
        </div>
      )}
    </header>
  );
}
