import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { LoginScreen } from './components/LoginScreen';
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
import type {
  AuthUserSession,
  FamilyMember,
  ModuleId,
  RoleKey,
  StaffMember,
  WhiteLabelConfig,
} from './types/medos';

const SESSION_STORAGE_KEY = 'medos_session_token';
const ACTIVE_TENANT_STORAGE_KEY = 'medos_active_tenant';

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [authSession, setAuthSession] = useState<AuthUserSession | null>(null);
  const [activeRole, setActiveRole] = useState<RoleKey>('hospital_admin');
  const [activeTenantId, setActiveTenantId] = useState<string>(() => {
    if (typeof window === 'undefined') return 'citycare';
    return window.sessionStorage.getItem(ACTIVE_TENANT_STORAGE_KEY) || 'citycare';
  });
  const [tenantsList, setTenantsList] = useState<Array<WhiteLabelConfig & { id: string }>>([]);
  const [activeModule, setActiveModule] = useState<ModuleId>(3);
  const [settingsTab, setSettingsTab] = useState<
    'migration' | 'rbac' | 'upgrade' | 'branding' | 'print' | 'audit'
  >('branding');

  const [whiteLabel, setWhiteLabel] = useState<WhiteLabelConfig>(INITIAL_WHITE_LABEL);
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [activeMemberId, setActiveMemberId] = useState<string>('');
  const [runningToken, setRunningToken] = useState<number>(0);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3500);
  }, []);

  // Restore existing signed session on page reload
  useEffect(() => {
    const restoreSession = async () => {
      try {
        const storedToken = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
        if (storedToken) {
          const me = await medosApi.getMe(storedToken);
          const user = me.user;
          const storedTenant = user.canSwitchRoles
            ? window.sessionStorage.getItem(ACTIVE_TENANT_STORAGE_KEY) || user.tenantId || 'citycare'
            : user.tenantId || 'citycare';
          setSessionToken(storedToken);
          setAuthSession(user);
          setActiveRole(user.role);
          setActiveTenantId(storedTenant);
          setActiveModule(ROLE_CONFIGS[user.role].defaultMod);
          setApiContext({
            role: user.role,
            tenantId: storedTenant,
            idToken: storedToken,
            canSwitchRoles: user.canSwitchRoles,
            onError: showToast,
          });
        }
      } catch {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      } finally {
        setAuthChecking(false);
      }
    };
    void restoreSession();
  }, [showToast]);

  const effectiveTenantId = authSession?.canSwitchRoles
    ? activeTenantId
    : authSession?.tenantId || 'citycare';

  // Keep API context synced with authenticated session & active tenant
  setApiContext({
    role: authSession?.canSwitchRoles ? activeRole : authSession?.role || 'hospital_admin',
    tenantId: effectiveTenantId,
    idToken: sessionToken,
    canSwitchRoles: Boolean(authSession?.canSwitchRoles),
    onError: showToast,
  });

  const refreshTenantsList = useCallback(async () => {
    if (!authSession?.canSwitchRoles) return;
    try {
      const overview = await medosApi.getPlatformOverview();
      setTenantsList(overview.tenants as Array<WhiteLabelConfig & { id: string }>);
    } catch {
      // Ignore if currently previewing a non-platform role
    }
  }, [authSession?.canSwitchRoles]);

  const handleAuthenticated = useCallback(
    (token: string, user: AuthUserSession) => {
      const initialTenant = user.tenantId || 'citycare';
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, token);
      window.sessionStorage.setItem(ACTIVE_TENANT_STORAGE_KEY, initialTenant);
      setApiContext({
        role: user.role,
        tenantId: initialTenant,
        idToken: token,
        canSwitchRoles: user.canSwitchRoles,
        onError: showToast,
      });
      setSessionToken(token);
      setAuthSession(user);
      setActiveRole(user.role);
      setActiveTenantId(initialTenant);
      setActiveModule(ROLE_CONFIGS[user.role].defaultMod);
    },
    [showToast]
  );

  const handleSignOut = useCallback(() => {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    window.sessionStorage.removeItem(ACTIVE_TENANT_STORAGE_KEY);
    setSessionToken(null);
    setAuthSession(null);
    setFamilyMembers([]);
    setTenantsList([]);
    setActiveMemberId('');
    setApiContext({
      role: 'hospital_admin',
      tenantId: 'citycare',
      idToken: null,
      canSwitchRoles: false,
      onError: showToast,
    });
    showToast('Signed out successfully.');
  }, [showToast]);

  const refreshFamilyMembers = useCallback(async (query = '') => {
    if (activeRole === 'saas_support') return;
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
  }, [activeRole]);

  useEffect(() => {
    if (!authSession || !sessionToken) return;
    const hydrateWorkspace = async () => {
      try {
        const tenantRes = await medosApi.getTenantDetails(effectiveTenantId);
        if (tenantRes.tenant) {
          setWhiteLabel((prev) => ({ ...prev, ...tenantRes.tenant }));
        }
        setStaffList(tenantRes.staff || []);

        if (authSession.canSwitchRoles && activeRole === 'saas_super_admin') {
          const overview = await medosApi.getPlatformOverview();
          setTenantsList(overview.tenants as Array<WhiteLabelConfig & { id: string }>);
        }

        // Zero-PII Support does not fetch clinical family records
        if (activeRole !== 'saas_support') {
          const famRes = await medosApi.familyLookup('');
          setFamilyMembers(famRes.members);
          if (famRes.members.length > 0) {
            setActiveMemberId((prev) =>
              famRes.members.some((m) => m.id === prev) ? prev : famRes.members[0].id
            );
          }
        } else {
          setFamilyMembers([]);
          setActiveMemberId('');
        }
      } catch {
        // Handled centrally
      }
    };
    void hydrateWorkspace();
  }, [authSession, sessionToken, activeRole, effectiveTenantId]);

  useEffect(() => {
    document.documentElement.style.setProperty('--wl-primary', whiteLabel.primaryColor || '#0F766E');
  }, [whiteLabel.primaryColor]);

  const activeMember =
    familyMembers.find((m) => m.id === activeMemberId) || familyMembers[0] || null;

  const handleSwitchTenant = (nextTenantId: string) => {
    if (!authSession?.canSwitchRoles) return;
    window.sessionStorage.setItem(ACTIVE_TENANT_STORAGE_KEY, nextTenantId);
    setApiContext({
      role: activeRole,
      tenantId: nextTenantId,
      idToken: sessionToken,
      canSwitchRoles: true,
      onError: showToast,
    });
    setActiveTenantId(nextTenantId);
    const matched = tenantsList.find((t) => t.id === nextTenantId);
    if (matched) {
      setWhiteLabel((prev) => ({ ...prev, ...matched }));
      showToast(`Switched active facility to ${matched.hospitalName}`);
    } else {
      showToast(`Switched active facility to ${nextTenantId}`);
    }
  };

  const handleChangeRole = (role: RoleKey) => {
    // Strictly lock role switching to SaaS Super Admin only
    if (!authSession?.canSwitchRoles) {
      showToast('Role switching is restricted to SaaS Super Admin only.');
      return;
    }
    setApiContext({
      role,
      tenantId: effectiveTenantId,
      idToken: sessionToken,
      canSwitchRoles: true,
      onError: showToast,
    });
    setActiveRole(role);
    const cfg = ROLE_CONFIGS[role];
    if (!cfg.allowed.includes(activeModule)) {
      setActiveModule(cfg.defaultMod);
    }
    showToast(`Previewing ${cfg.label} (${cfg.allowed.length}/${MODULE_LIST.length} sections)`);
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
    setMobileNavOpen(false);
    if (modId === 9 && targetSettingsTab) {
      setSettingsTab(targetSettingsTab);
    }
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-[#475569] text-[13px] font-medium">
        Loading MedOS workspace...
      </div>
    );
  }

  if (!authSession) {
    return (
      <>
        <LoginScreen
          hospitalName={whiteLabel.hospitalName}
          onAuthenticated={handleAuthenticated}
          onToast={showToast}
        />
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
      </>
    );
  }

  const moduleKeySuffix = `${activeRole}-${effectiveTenantId}`;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F8FAFC] text-[#0F172A] overflow-x-hidden">
      <Sidebar
        authSession={authSession}
        activeRole={activeRole}
        onChangeRole={(role) => {
          handleChangeRole(role);
          setMobileNavOpen(false);
        }}
        onSignOut={() => {
          setMobileNavOpen(false);
          handleSignOut();
        }}
        activeModule={activeModule}
        onSelectModule={(modId) => handleNavigateModule(modId)}
        activeMember={activeMember}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 w-full overflow-x-hidden">
        <TopHeader
          whiteLabel={whiteLabel}
          authSession={authSession}
          activeRole={activeRole}
          activeTenantId={effectiveTenantId}
          tenantsList={tenantsList}
          onSwitchTenant={handleSwitchTenant}
          familyMembers={familyMembers}
          activeMember={activeMember}
          onFamilyMembersLoaded={setFamilyMembers}
          onSelectFamilyMember={handleSelectFamilyMember}
          onJumpToAddMember={() => {
            handleNavigateModule(3);
            showToast('Use Reception to register a new patient or family member.');
          }}
          onExitPreview={() => handleChangeRole('saas_super_admin')}
          onSignOut={handleSignOut}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />

        {/* Toast Notification */}
        {toastMsg && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-4 left-4 right-4 sm:bottom-5 sm:left-auto sm:right-5 z-50 bg-[#0F172A] text-white px-4 py-3 rounded-lg shadow-lg flex items-center gap-2.5 sm:max-w-md"
          >
            <CheckCircle2 className="w-4 h-4 text-[#5EEAD4] shrink-0" aria-hidden="true" />
            <span className="text-[13px] font-medium">{toastMsg}</span>
          </div>
        )}

        <main className="flex-1 p-3 sm:p-4 lg:p-6 min-w-0 w-full">
          {activeModule === 1 && (
            <SuperAdminModule
              key={`m1-${moduleKeySuffix}`}
              activeTenantId={effectiveTenantId}
              onSwitchTenant={handleSwitchTenant}
              onTenantsUpdated={setTenantsList}
              onToast={showToast}
            />
          )}

          {activeModule === 2 && (
            <AdminBillingModule
              key={`m2-${moduleKeySuffix}`}
              onNavigateModule={handleNavigateModule}
              onToast={showToast}
            />
          )}

          {activeModule === 3 && (
            <ReceptionQueueModule
              key={`m3-${moduleKeySuffix}`}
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
              key={`m4-${moduleKeySuffix}`}
              runningToken={runningToken}
              onRunningTokenSync={setRunningToken}
              onNavigateModule={(modId) => handleNavigateModule(modId)}
              onToast={showToast}
            />
          )}

          {activeModule === 5 && (
            <PharmacyPosModule
              key={`m5-${moduleKeySuffix}`}
              activeMember={activeMember}
              onToast={showToast}
            />
          )}

          {activeModule === 6 && (
            <LabDiagnosticsModule key={`m6-${moduleKeySuffix}`} onToast={showToast} />
          )}

          {activeModule === 7 && (
            <IpdWardVaultModule
              key={`m7-${moduleKeySuffix}`}
              activeMember={activeMember}
              staffList={staffList}
              onNavigateToDischarge={() => handleNavigateModule(11)}
              onToast={showToast}
            />
          )}

          {activeModule === 11 && (
            <DischargeModule
              key={`m11-${moduleKeySuffix}`}
              hospitalName={whiteLabel.hospitalName}
              onNavigateToBilling={() => handleNavigateModule(2)}
              onNavigateToIpd={() => handleNavigateModule(7)}
              onToast={showToast}
            />
          )}

          {activeModule === 8 && (
            <ExpensesPnlModule
              key={`m8-${moduleKeySuffix}`}
              activeTenantId={effectiveTenantId}
              onToast={showToast}
            />
          )}

          {activeModule === 9 && (
            <SettingsMigrationModule
              key={`m9-${moduleKeySuffix}`}
              activeTenantId={effectiveTenantId}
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
              key={`m10-${moduleKeySuffix}`}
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
