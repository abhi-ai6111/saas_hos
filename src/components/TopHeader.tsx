import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  RefreshCw,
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
import type { FamilyMember, RoleKey, WhiteLabelConfig } from '../types/medos';
import { ResilientImage } from './ResilientImage';

interface TopHeaderProps {
  whiteLabel: WhiteLabelConfig;
  activeRole: RoleKey;
  familyMembers: FamilyMember[];
  activeMember: FamilyMember | null;
  onFamilyMembersLoaded: (members: FamilyMember[]) => void;
  onSelectFamilyMember: (memberId: string) => void;
  onJumpToAddMember: () => void;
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
  activeRole,
  familyMembers,
  activeMember,
  onFamilyMembersLoaded,
  onSelectFamilyMember,
  onJumpToAddMember,
}: TopHeaderProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [popoverOpen, setPopoverOpen] = useState(false);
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

  useEffect(() => {
    setResults(familyMembers);
  }, [familyMembers]);

  useEffect(() => {
    return subscribeOfflineQueue((snap) => setSyncSnap(snap));
  }, []);

  useEffect(() => {
    if (!popoverOpen) return;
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
  }, [searchQuery, popoverOpen, activeRole, onFamilyMembersLoaded]);

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-[#E2E8F0] px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
      {/* Zone 1: Hospital Brand */}
      <div className="flex items-center gap-3 min-w-0">
        <ResilientImage
          src={DESIGN_IMAGES.hospitalLogo}
          alt={`${whiteLabel.hospitalName} logo`}
          fallbackType="logo"
          className="w-10 h-10 rounded object-cover border border-[#E2E8F0] shrink-0"
        />
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
            <h1 className="font-semibold text-[15px] text-[#0F172A] truncate">
              {whiteLabel.hospitalName}
            </h1>
            {whiteLabel.gstin && (
              <span className="font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                GSTIN: {whiteLabel.gstin}
              </span>
            )}
            {whiteLabel.gstin && whiteLabel.drugLicense && (
              <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
            )}
            {whiteLabel.drugLicense && (
              <span className="font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                DL: {whiteLabel.drugLicense}
              </span>
            )}
          </div>
          <p className="font-mono text-[11px] text-[#64748B] truncate">
            {whiteLabel.subdomain}
            {whiteLabel.hfrFacilityId ? ` · HFR: ${whiteLabel.hfrFacilityId}` : ''}
          </p>
        </div>
      </div>

      {/* Zone 2: Patient Search Bar */}
      <div className="relative flex-1 max-w-lg min-w-[260px]">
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

        {/* Patient Selector Popover */}
        {popoverOpen && (
          <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-[#E2E8F0] rounded-lg shadow-lg z-50 p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
              <span className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                {searchQuery.trim() ? `Matches for "${searchQuery.trim()}"` : 'Registered Patients'}
              </span>
              <button
                type="button"
                onClick={() => setPopoverOpen(false)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#64748B] hover:text-[#0F172A]"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>

            {searching ? (
              <p className="text-[12px] text-[#64748B] py-2 text-center">
                Searching patient records...
              </p>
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
                      }}
                      className={`w-full text-left px-3 py-2 rounded-md border flex items-center justify-between gap-3 transition-colors ${
                        isSelected
                          ? 'wl-soft-bg wl-border'
                          : 'border-[#E2E8F0] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div>
                        <p className="font-semibold text-[13px] text-[#0F172A]">
                          {member.name}{' '}
                          <span className="font-normal text-[12px] text-[#64748B]">
                            ({member.ageGender} · {member.relation})
                          </span>
                        </p>
                        <p className="font-mono text-[11px] wl-text">
                          {member.uhid} {member.phone ? `· ${member.phone}` : ''}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-semibold whitespace-nowrap ${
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
                onJumpToAddMember();
              }}
              className="w-full py-2 rounded-md border border-dashed wl-border wl-text font-semibold text-[12px] hover:bg-[#F0FDFA] transition-colors"
            >
              + Register New Patient / Family Member
            </button>
          </div>
        )}
      </div>

      {/* Zone 3: Connectivity Status, Active Role & ABHA */}
      <div className="relative flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={() => setSyncDrawerOpen((prev) => !prev)}
          title="Connection & Sync Status"
          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap transition-colors ${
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
          <span>
            {!syncSnap.online
              ? `Offline • ${syncSnap.pendingCount} Pending`
              : syncSnap.syncing
              ? 'Syncing...'
              : syncSnap.pendingCount > 0
              ? `Pending Sync • ${syncSnap.pendingCount}`
              : 'Online • Synced'}
          </span>
        </button>

        {syncDrawerOpen && (
          <div className="absolute right-0 top-full mt-2 w-80 bg-white border border-[#E2E8F0] rounded-lg shadow-lg z-50 p-3 flex flex-col gap-2.5">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
              <span className="text-[11px] font-semibold text-[#0F172A] uppercase tracking-wider">
                Pending Offline Updates
              </span>
              <button
                type="button"
                onClick={() => setSyncDrawerOpen(false)}
                className="text-[#64748B] hover:text-[#0F172A]"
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
                        className="text-[#64748B] hover:text-[#991B1B]"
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
              className="w-full py-1.5 px-3 rounded wl-bg text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncSnap.syncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{syncSnap.syncing ? 'Syncing...' : 'Sync Now'}</span>
            </button>
          </div>
        )}

        <span className="text-[#CBD5E1]" aria-hidden="true">|</span>
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold wl-text whitespace-nowrap">
          <Verified className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{roleCfg.label}</span>
        </span>
        <span className="text-[#CBD5E1]" aria-hidden="true">|</span>
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#065F46] whitespace-nowrap">
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>ABHA Ready</span>
        </span>
      </div>
    </header>
  );
}
