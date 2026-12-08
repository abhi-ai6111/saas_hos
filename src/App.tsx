import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { AdminBillingModule } from './components/modules/AdminBillingModule';
import { DischargeModule } from './components/modules/DischargeModule';
import { DoctorConsoleModule } from './components/modules/DoctorConsoleModule';
import { ExpensesPnlModule } from './components/modules/ExpensesPnlModule';
import { IpdWardVaultModule } from './components/modules/IpdWardVaultModule';
import { LabDiagnosticsModule } from './components/modules/LabDiagnosticsModule';
import { PatientMobileModule } from './components/modules/PatientMobileModule';
import { PharmacyPosModule } from './components/modules/PharmacyPosModule';
import { ReceptionQueueModule } from './components/modules/ReceptionQueueModule';
import { SettingsMigrationModule } from './components/modules/SettingsMigrationModule';
import { SuperAdminModule } from './components/modules/SuperAdminModule';
import { INITIAL_WHITE_LABEL, MODULE_LIST, ROLE_CONFIGS } from './data/initialData';
import { medosApi, setApiContext } from './services/apiClient';
import type { FamilyMember, ModuleId, RoleKey, StaffMember, WhiteLabelConfig } from './types/medos';

export default function App() {
  const [activeRole, setActiveRole] = useState<RoleKey>('hospital_admin');
  const [activeModule, setActiveModule] = useState<ModuleId>(3);
  const [settingsTab, setSettingsTab] = useState<
    'migration' | 'rbac' | 'upgrade' | 'branding' | 'print' | 'audit'
  >('branding');

  const [whiteLabel, setWhiteLabel] = useState<WhiteLabelConfig>(INITIAL_WHITE_LABEL);
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [activeMemberId, setActiveMemberId] = useState<string>('');
  const [runningToken, setRunningToken] = useState<number>(0);

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3500);
  }, []);

  setApiContext({
    role: activeRole,
    tenantId: 'citycare',
    onError: showToast,
  });

  const refreshFamilyMembers = useCallback(async (query = '') => {
    try {
      const res = await medosApi.familyLookup(query);
      setFamilyMembers(res.members);
      if (res.members.length > 0) {
        setActiveMemberId((prev) =>
          res.members.some((m) => m.id === prev) ? prev : res.members[0].id
        );
      } else {
        setActiveMemberId('');
      }
    } catch {
      // Handled centrally
    }
  }, []);

  useEffect(() => {
    const hydrateWorkspace = async () => {
      try {
        const [tenantRes, famRes] = await Promise.all([
          medosApi.getTenantDetails('citycare'),
          medosApi.familyLookup(''),
        ]);
        if (tenantRes.tenant) {
          setWhiteLabel((prev) => ({ ...prev, ...tenantRes.tenant }));
        }
        setStaffList(tenantRes.staff || []);
        setFamilyMembers(famRes.members);
        if (famRes.members.length > 0) {
          setActiveMemberId((prev) =>
            famRes.members.some((m) => m.id === prev) ? prev : famRes.members[0].id
          );
        }
      } catch {
        // Handled centrally
      }
    };
    void hydrateWorkspace();
  }, [activeRole]);

  useEffect(() => {
    document.documentElement.style.setProperty('--wl-primary', whiteLabel.primaryColor || '#0F766E');
  }, [whiteLabel.primaryColor]);

  const activeMember =
    familyMembers.find((m) => m.id === activeMemberId) || familyMembers[0] || null;

  const handleChangeRole = (role: RoleKey) => {
    setApiContext({ role, tenantId: 'citycare', onError: showToast });
    setActiveRole(role);
    const cfg = ROLE_CONFIGS[role];
    if (!cfg.allowed.includes(activeModule)) {
      setActiveModule(cfg.defaultMod);
    }
    showToast(`Switched view to ${cfg.label} (${cfg.allowed.length}/${MODULE_LIST.length} sections)`);
  };

  const handleSelectFamilyMember = (memberId: string) => {
    setActiveMemberId(memberId);
    const found = familyMembers.find((m) => m.id === memberId);
    if (found) {
      showToast(`Selected patient ${found.name} (${found.uhid})`);
    }
  };

  const handleNavigateModule = (
    modId: ModuleId,
    targetSettingsTab?: 'migration' | 'rbac' | 'upgrade'
  ) => {
    const cfg = ROLE_CONFIGS[activeRole];
    if (!cfg.allowed.includes(modId)) {
      showToast(`This section is restricted for ${cfg.label}.`);
      return;
    }
    setActiveModule(modId);
    if (modId === 9 && targetSettingsTab) {
      setSettingsTab(targetSettingsTab);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F8FAFC] text-[#0F172A]">
      <Sidebar
        activeRole={activeRole}
        onChangeRole={handleChangeRole}
        activeModule={activeModule}
        onSelectModule={(modId) => handleNavigateModule(modId)}
        activeMember={activeMember}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopHeader
          whiteLabel={whiteLabel}
          activeRole={activeRole}
          familyMembers={familyMembers}
          activeMember={activeMember}
          onFamilyMembersLoaded={setFamilyMembers}
          onSelectFamilyMember={handleSelectFamilyMember}
          onJumpToAddMember={() => {
            handleNavigateModule(3);
            showToast('Use Reception to register a new patient or family member.');
          }}
        />

        {/* Toast Notification */}
        {toastMsg && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 bg-[#0F172A] text-white px-4 py-3 rounded-lg shadow-lg flex items-center gap-2.5 max-w-md"
          >
            <CheckCircle2 className="w-4 h-4 text-[#5EEAD4] shrink-0" aria-hidden="true" />
            <span className="text-[13px] font-medium">{toastMsg}</span>
          </div>
        )}

        <main className="flex-1 p-4 lg:p-6">
          {activeModule === 1 && (
            <SuperAdminModule
              key={`m1-${activeRole}`}
              whiteLabel={whiteLabel}
              onUpdateWhiteLabel={setWhiteLabel}
              onToast={showToast}
            />
          )}

          {activeModule === 2 && (
            <AdminBillingModule
              key={`m2-${activeRole}`}
              onNavigateModule={handleNavigateModule}
              onToast={showToast}
            />
          )}

          {activeModule === 3 && (
            <ReceptionQueueModule
              key={`m3-${activeRole}`}
              familyMembers={familyMembers}
              activeMember={activeMember}
              staffList={staffList}
              onSelectFamilyMember={handleSelectFamilyMember}
              onRefreshFamily={refreshFamilyMembers}
              runningToken={runningToken}
              onRunningTokenSync={setRunningToken}
              onToast={showToast}
            />
          )}

          {activeModule === 4 && (
            <DoctorConsoleModule
              key={`m4-${activeRole}`}
              runningToken={runningToken}
              onRunningTokenSync={setRunningToken}
              onNavigateModule={(modId) => handleNavigateModule(modId)}
              onToast={showToast}
            />
          )}

          {activeModule === 5 && (
            <PharmacyPosModule
              key={`m5-${activeRole}`}
              activeMember={activeMember}
              onToast={showToast}
            />
          )}

          {activeModule === 6 && (
            <LabDiagnosticsModule key={`m6-${activeRole}`} onToast={showToast} />
          )}

          {activeModule === 7 && (
            <IpdWardVaultModule
              key={`m7-${activeRole}`}
              activeMember={activeMember}
              staffList={staffList}
              onNavigateToDischarge={() => handleNavigateModule(11)}
              onToast={showToast}
            />
          )}

          {activeModule === 11 && (
            <DischargeModule
              key={`m11-${activeRole}`}
              hospitalName={whiteLabel.hospitalName}
              onNavigateToBilling={() => handleNavigateModule(2)}
              onNavigateToIpd={() => handleNavigateModule(7)}
              onToast={showToast}
            />
          )}

          {activeModule === 8 && (
            <ExpensesPnlModule key={`m8-${activeRole}`} onToast={showToast} />
          )}

          {activeModule === 9 && (
            <SettingsMigrationModule
              key={`m9-${activeRole}`}
              activeTab={settingsTab}
              onChangeTab={setSettingsTab}
              whiteLabel={whiteLabel}
              onUpdateWhiteLabel={setWhiteLabel}
              onStaffUpdated={setStaffList}
              onToast={showToast}
            />
          )}

          {activeModule === 10 && (
            <PatientMobileModule
              key={`m10-${activeRole}`}
              hospitalName={whiteLabel.hospitalName}
              familyMembers={familyMembers}
              runningToken={runningToken}
              onToast={showToast}
            />
          )}
        </main>
      </div>
    </div>
  );
}
