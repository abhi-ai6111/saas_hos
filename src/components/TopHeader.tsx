import { useEffect, useState } from 'react';
import { ShieldCheck, Users, Verified, X } from 'lucide-react';
import { DESIGN_IMAGES, ROLE_CONFIGS } from '../data/initialData';
import { medosApi } from '../services/apiClient';
import type { FamilyMember, RoleKey, WhiteLabelConfig } from '../types/medos';
import { ResilientImage } from './ResilientImage';

interface TopHeaderProps {
  whiteLabel: WhiteLabelConfig;
  activeRole: RoleKey;
  familyMembers: FamilyMember[];
  activeMember: FamilyMember;
  onFamilyMembersLoaded: (members: FamilyMember[]) => void;
  onSelectFamilyMember: (memberId: string) => void;
  onJumpToAddMember: () => void;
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
  const [searchQuery, setSearchQuery] = useState('+91 98765 43210');
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<FamilyMember[]>(familyMembers);

  const roleCfg = ROLE_CONFIGS[activeRole];

  useEffect(() => {
    setResults(familyMembers);
  }, [familyMembers]);

  // Live debounced blind-index lookup against GET /api/v1/patients/family-lookup
  useEffect(() => {
    if (!popoverOpen) return;
    const trimmed = searchQuery.trim();
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await medosApi.familyLookup(trimmed || '+91 98765 43210');
        setResults(res.members);
        if (trimmed === '+91 98765 43210' && res.members.length > 0) {
          onFamilyMembersLoaded(res.members);
        }
      } catch {
        // Error toast handled centrally in apiClient
      } finally {
        setSearching(false);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchQuery, popoverOpen, activeRole, onFamilyMembersLoaded]);

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-[#E2E8F0] px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
      {/* Zone 1: White-Label Hospital Brand */}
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
            <span className="font-mono text-[11px] text-[#64748B] whitespace-nowrap">
              GSTIN: {whiteLabel.gstin}
            </span>
            <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
            <span className="font-mono text-[11px] text-[#64748B] whitespace-nowrap">
              DL: {whiteLabel.drugLicense}
            </span>
          </div>
          <p className="font-mono text-[11px] text-[#64748B] truncate">
            {whiteLabel.subdomain} · Universal Family UHID Enabled
          </p>
        </div>
      </div>

      {/* Zone 2: Universal Mobile / UHID Family Lookup Bar */}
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
          placeholder="Enter Mobile (+91 98765 43210) or UHID for Family Lookup..."
          aria-label="Universal Mobile or UHID Family Lookup"
          className="w-full pl-9 pr-24 py-2 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A] font-mono text-[12px] placeholder:text-[#64748B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]/25 focus:border-[#0F766E]"
        />
        <button
          type="button"
          onClick={() => setPopoverOpen((prev) => !prev)}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded wl-soft-bg wl-text font-semibold text-[11px] whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
        >
          {results.length} Linked
        </button>

        {/* Family Member Selector Popover */}
        {popoverOpen && (
          <div className="absolute left-0 right-0 top-full mt-1.5 bg-white border border-[#E2E8F0] rounded-lg shadow-lg z-50 p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
              <span className="text-[11px] font-semibold text-[#475569] uppercase tracking-wider">
                Family Members for {searchQuery || '+91 98765 43210'}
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
              <p className="text-[12px] text-[#64748B] py-2 text-center font-mono">
                Querying encrypted blind index...
              </p>
            ) : results.length === 0 ? (
              <p className="text-[12px] text-[#64748B] py-2 text-center">
                No linked family member matches &ldquo;{searchQuery}&rdquo;.
              </p>
            ) : (
              results.map((member) => {
                const isSelected = member.id === activeMember.id;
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
                      <p className="font-mono text-[11px] wl-text">{member.uhid}</p>
                    </div>
                    <span
                      className={`text-[11px] font-semibold whitespace-nowrap ${
                        isSelected ? 'wl-text' : 'text-[#475569]'
                      }`}
                    >
                      {isSelected
                        ? member.wardBed
                          ? `Active · ${member.wardBed}`
                          : 'Active'
                        : 'Select'}
                    </span>
                  </button>
                );
              })
            )}

            <button
              type="button"
              onClick={() => {
                setPopoverOpen(false);
                onJumpToAddMember();
              }}
              className="w-full py-2 rounded-md border border-dashed wl-border wl-text font-semibold text-[12px] hover:bg-[#F0FDFA] transition-colors"
            >
              + Add New Family Member to +91 98765 43210
            </button>
          </div>
        )}
      </div>

      {/* Zone 3: Live Role & ABHA Vault Indicators */}
      <div className="flex items-center gap-3 shrink-0">
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold wl-text whitespace-nowrap">
          <Verified className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Role: {roleCfg.label}</span>
        </span>
        <span className="text-[#CBD5E1]" aria-hidden="true">|</span>
        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#065F46] whitespace-nowrap">
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>ABHA Vault</span>
        </span>
      </div>
    </header>
  );
}
