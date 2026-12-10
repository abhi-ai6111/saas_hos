import { useEffect, useState } from 'react';
import { BellRing, CalendarPlus, Check, MessageSquare, Printer, UserPlus } from 'lucide-react';
import { medosApi } from '../../services/apiClient';
import type { AppointmentItem, FamilyMember, QueueToken, StaffMember } from '../../types/medos';

interface ReceptionQueueModuleProps {
  familyMembers: FamilyMember[];
  activeMember: FamilyMember | null;
  staffList: StaffMember[];
  onSelectFamilyMember: (memberId: string) => void;
  onRefreshFamily: (phone?: string) => Promise<void>;
  runningToken: number;
  onRunningTokenSync: (token: number) => void;
  onToast: (msg: string) => void;
}

export function ReceptionQueueModule({
  familyMembers,
  activeMember,
  staffList,
  onSelectFamilyMember,
  onRefreshFamily,
  runningToken,
  onRunningTokenSync,
  onToast,
}: ReceptionQueueModuleProps) {
  const doctorOptions = staffList
    .filter((s) => s.role.toLowerCase().includes('doctor'))
    .map((s) => s.name);

  const [phoneInput, setPhoneInput] = useState('');
  const [department, setDepartment] = useState('General Medicine');
  const [doctor, setDoctor] = useState('');
  const [feeInput, setFeeInput] = useState('500');
  const [paymentMode, setPaymentMode] = useState('UPI QR');
  const [latestIssuedToken, setLatestIssuedToken] = useState<number | null>(null);
  const [avgSpeed, setAvgSpeed] = useState<number>(8);
  const [queueTokens, setQueueTokens] = useState<QueueToken[]>([]);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);

  // Add New Family Member Inline Form
  const [showAddMember, setShowAddMember] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAgeGender, setNewAgeGender] = useState('');
  const [newRelation, setNewRelation] = useState('Self');
  const [newBlood, setNewBlood] = useState('O+');
  const [newAllergy, setNewAllergy] = useState('');
  const [newAbhaNumber, setNewAbhaNumber] = useState('');
  const [newAbhaAddress, setNewAbhaAddress] = useState('');

  // Book Appointment Inline Form
  const [showBookApt, setShowBookApt] = useState(false);
  const [aptPatientName, setAptPatientName] = useState('');
  const [aptTime, setAptTime] = useState('10:30 AM');
  const [aptChannel, setAptChannel] = useState('Walk-in');

  // Mobile sub-tab switcher (< lg)
  const [mobilePane, setMobilePane] = useState<'lookup' | 'queue' | 'appointments'>('lookup');

  // Inline Vitals Capture State keyed by tokenNumber
  const [vitalsDraft, setVitalsDraft] = useState<
    Record<number, { bp: string; temp: string; spo2: string }>
  >({});

  useEffect(() => {
    if (!doctor && doctorOptions.length > 0) {
      setDoctor(doctorOptions[0]);
    }
  }, [doctorOptions.join('|')]);

  const loadQueue = async () => {
    try {
      const res = await medosApi.getOpdQueue();
      onRunningTokenSync(res.queueState.runningToken);
      setAvgSpeed(res.queueState.avgMinutesPerPatient);
      setQueueTokens(res.tokens);
      setAppointments(res.appointments);
    } catch {
      // Handled by apiClient
    }
  };

  useEffect(() => {
    void loadQueue();
  }, []);

  const handleSaveNewMember = async () => {
    const cleanPhone = phoneInput.trim();
    if (cleanPhone.length < 8) {
      onToast('Enter a valid patient mobile number first (e.g., +91 98765 00001).');
      return;
    }
    if (!newName.trim() || !newAgeGender.trim()) {
      onToast('Enter both full name and age/sex (e.g., 42F) to register.');
      return;
    }
    try {
      const res = await medosApi.registerPatient({
        phone: cleanPhone,
        name: newName.trim(),
        ageGender: newAgeGender.trim(),
        relation: newRelation,
        bloodGroup: newBlood,
        allergy: newAllergy.trim() || undefined,
        abhaNumber: newAbhaNumber.trim() || undefined,
        abhaAddress: newAbhaAddress.trim() || undefined,
      });
      await onRefreshFamily(cleanPhone);
      onSelectFamilyMember(res.member.id);
      setShowAddMember(false);
      setNewName('');
      setNewAgeGender('');
      setNewAllergy('');
      setNewAbhaNumber('');
      setNewAbhaAddress('');
      onToast(
        `Registered ${res.member.name} (${res.member.uhid})${
          res.member.abdmVerified ? ' · ABDM Verified' : ''
        }`
      );
    } catch {
      // Handled by apiClient
    }
  };

  const handleIssueToken = async () => {
    if (!activeMember) {
      onToast('Register or select a patient first to issue an OPD token.');
      return;
    }
    const chosenDoctor = doctor.trim() || 'Duty Medical Officer';
    const feeAmount = Math.max(0, Number(feeInput) || 500);
    try {
      const res = await medosApi.issueOpdToken({
        uhid: activeMember.uhid,
        patientName: activeMember.name,
        ageGender: activeMember.ageGender,
        phone: activeMember.phone || phoneInput.trim(),
        doctor: chosenDoctor,
        department,
        paymentMode,
        fee: feeAmount,
      });
      setLatestIssuedToken(res.token.tokenNumber);
      if (res.offlineQueued) {
        setQueueTokens((prev) => [...prev, res.token]);
        onToast(
          `Saved offline: Token #${res.token.tokenNumber} will sync automatically once connected.`
        );
        return;
      }
      await loadQueue();
      onToast(
        `Issued Token #${res.token.tokenNumber} for ${activeMember.name} (${activeMember.uhid})`
      );
    } catch {
      // Handled by apiClient
    }
  };

  const handleRecordVitals = async (tokenNumber: number) => {
    const draft = vitalsDraft[tokenNumber] || { bp: '', temp: '', spo2: '' };
    const bpVal = draft.bp.trim();
    const tempVal = draft.temp.trim();
    const spo2Val = draft.spo2.trim();
    if (!bpVal && !tempVal && !spo2Val) {
      onToast('Enter at least one vital reading (BP, Temp, or SpO2).');
      return;
    }
    try {
      const res = await medosApi.recordTokenVitals(tokenNumber, {
        bp: bpVal || '—',
        temp: tempVal || '—',
        spo2: spo2Val || '—',
      });
      if (res.offlineQueued) {
        setQueueTokens((prev) =>
          prev.map((qt) =>
            qt.tokenNumber === tokenNumber
              ? { ...qt, bp: bpVal || '—', temp: tempVal || '—', spo2: spo2Val || '—' }
              : qt
          )
        );
        onToast(`Saved offline: Vitals for Token #${tokenNumber} will sync automatically.`);
        return;
      }
      await loadQueue();
      onToast(`Vitals saved for Token #${tokenNumber}`);
    } catch {
      // Handled by apiClient
    }
  };

  const handleBookAppointment = async () => {
    const name = aptPatientName.trim() || activeMember?.name || '';
    if (!name) {
      onToast('Enter a patient name to book an appointment.');
      return;
    }
    try {
      const res = await medosApi.createAppointment({
        patientName: name,
        uhid: activeMember?.uhid,
        time: aptTime.trim() || '10:30 AM',
        channel: aptChannel,
      });
      setAppointments((prev) => [res.appointment, ...prev]);
      setAptPatientName('');
      setShowBookApt(false);
      onToast(`Appointment booked for ${res.appointment.patientName} at ${res.appointment.time}`);
    } catch {
      // Handled by apiClient
    }
  };

  const handleToggleCheckIn = async (apt: AppointmentItem) => {
    try {
      const res = await medosApi.toggleAppointmentCheckIn(apt.id);
      setAppointments((prev) => prev.map((a) => (a.id === apt.id ? res.appointment : a)));
      onToast(
        res.appointment.checkedIn
          ? `${apt.patientName} checked in!`
          : `Reverted check-in for ${apt.patientName}`
      );
    } catch {
      // Handled by apiClient
    }
  };

  return (
    <section className="flex flex-col gap-4 lg:gap-5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3 lg:gap-4">
        <div className="min-w-0">
          <h2 className="font-bold text-[20px] sm:text-[24px] leading-tight text-[#0F172A] tracking-tight">
            Reception, Family Registration &amp; Queue Desk
          </h2>
          <p className="text-[13px] sm:text-[14px] text-[#475569] mt-0.5">
            Register patients by mobile number, issue OPD consultation tokens, record nurse vitals, and manage today&apos;s appointments.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] sm:text-[12px] font-semibold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-1 rounded-md whitespace-nowrap">
          <BellRing className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>WhatsApp Turn Alerts Active</span>
        </span>
      </div>

      {/* Mobile Sub-Tab Switcher (< lg) */}
      <div
        role="tablist"
        aria-label="Reception workspace panes"
        className="lg:hidden grid grid-cols-3 p-1 rounded-lg bg-[#F1F5F9] border border-[#E2E8F0] gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'lookup'}
          onClick={() => setMobilePane('lookup')}
          className={`min-h-[42px] px-2 py-1.5 rounded-md text-xs font-semibold transition-colors truncate ${
            mobilePane === 'lookup'
              ? 'bg-white wl-text shadow-xs'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Lookup &amp; Token
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'queue'}
          onClick={() => setMobilePane('queue')}
          className={`min-h-[42px] px-2 py-1.5 rounded-md text-xs font-semibold transition-colors truncate ${
            mobilePane === 'queue'
              ? 'bg-white wl-text shadow-xs'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Live Queue ({queueTokens.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'appointments'}
          onClick={() => setMobilePane('appointments')}
          className={`min-h-[42px] px-2 py-1.5 rounded-md text-xs font-semibold transition-colors truncate ${
            mobilePane === 'appointments'
              ? 'bg-white wl-text shadow-xs'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Appts ({appointments.length})
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
        {/* LEFT PANE: Family Mobile Lookup & Token Issue */}
        <div
          className={`${
            mobilePane === 'lookup' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-4 bg-white border border-[#E2E8F0] rounded-lg p-4 flex-col gap-3.5 min-w-0`}
        >
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
            <h3 className="font-semibold text-[16px] text-[#0F172A]">Patient Lookup &amp; Token</h3>
            <button
              type="button"
              onClick={() => setShowAddMember((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[12px] font-semibold wl-text hover:underline min-h-[36px] lg:min-h-0"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{showAddMember ? 'Cancel' : '+ Register Patient'}</span>
            </button>
          </div>

          <div className="flex gap-2 items-end">
            <div className="flex-1 min-w-0">
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                Mobile Number / UHID
              </label>
              <input
                type="text"
                placeholder="+91 98765 00001"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                className="w-full min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] font-mono text-base sm:text-[13px] px-3 py-1.5"
              />
            </div>
            <button
              type="button"
              onClick={() => void onRefreshFamily(phoneInput)}
              className="min-h-[42px] lg:min-h-0 px-3 py-1.5 rounded border border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-semibold text-[#0F172A] hover:bg-[#F1F5F9] shrink-0"
            >
              Search
            </button>
          </div>

          {showAddMember && (
            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] flex flex-col gap-2">
              <p className="text-[11px] font-semibold wl-text uppercase tracking-wider">
                New Patient / Family Member
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Full Name *"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] px-2.5 py-1.5"
                />
                <input
                  type="text"
                  placeholder="Age/Sex (e.g. 42F) *"
                  value={newAgeGender}
                  onChange={(e) => setNewAgeGender(e.target.value)}
                  className="min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] px-2.5 py-1.5"
                />
                <select
                  value={newRelation}
                  onChange={(e) => setNewRelation(e.target.value)}
                  className="min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] px-2.5 py-1.5"
                >
                  <option>Self</option>
                  <option>Spouse</option>
                  <option>Father</option>
                  <option>Mother</option>
                  <option>Son</option>
                  <option>Daughter</option>
                  <option>Sibling</option>
                </select>
                <select
                  value={newBlood}
                  onChange={(e) => setNewBlood(e.target.value)}
                  className="min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] px-2.5 py-1.5"
                >
                  <option>O+</option>
                  <option>O-</option>
                  <option>A+</option>
                  <option>A-</option>
                  <option>B+</option>
                  <option>B-</option>
                  <option>AB+</option>
                  <option>AB-</option>
                </select>
                <input
                  type="text"
                  placeholder="Known Allergies (Opt)"
                  value={newAllergy}
                  onChange={(e) => setNewAllergy(e.target.value)}
                  className="sm:col-span-2 min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] px-2.5 py-1.5"
                />
                <input
                  type="text"
                  placeholder="14-Digit ABHA (Opt)"
                  value={newAbhaNumber}
                  onChange={(e) => setNewAbhaNumber(e.target.value)}
                  className="min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] bg-white font-mono text-base sm:text-[11px] px-2.5 py-1.5"
                />
                <input
                  type="text"
                  placeholder="name@abdm (Opt)"
                  value={newAbhaAddress}
                  onChange={(e) => setNewAbhaAddress(e.target.value)}
                  className="min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] bg-white font-mono text-base sm:text-[11px] px-2.5 py-1.5"
                />
              </div>
              <button
                type="button"
                onClick={handleSaveNewMember}
                className="w-full min-h-[42px] lg:min-h-0 py-2 lg:py-1.5 rounded wl-bg text-white text-[13px] lg:text-[12px] font-semibold"
              >
                Register &amp; Generate UHID
              </button>
            </div>
          )}

          {/* Registered Family Members */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold text-[#64748B]">
              Registered Patients ({familyMembers.length})
            </span>
            {familyMembers.length === 0 ? (
              <div className="p-3 rounded border border-dashed border-[#CBD5E1] bg-[#F8FAFC] text-center">
                <p className="text-[12px] text-[#475569]">No patients registered yet.</p>
                <button
                  type="button"
                  onClick={() => setShowAddMember(true)}
                  className="mt-1.5 text-[12px] font-semibold wl-text hover:underline"
                >
                  + Register your first patient
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto">
                {familyMembers.map((member) => {
                  const isSelected = member.id === activeMember?.id;
                  return (
                    <button
                      key={member.uhid}
                      type="button"
                      onClick={() => {
                        onSelectFamilyMember(member.id);
                        if (member.phone) setPhoneInput(member.phone);
                      }}
                      className={`p-2 rounded border text-left transition-colors ${
                        isSelected
                          ? 'wl-border wl-soft-bg'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9]'
                      }`}
                    >
                      <p
                        className={`font-semibold text-[12px] truncate ${
                          isSelected ? 'wl-text' : 'text-[#0F172A]'
                        }`}
                      >
                        {member.shortName}
                      </p>
                      <p
                        className={`font-mono text-[11px] truncate ${
                          isSelected ? 'wl-text' : 'text-[#64748B]'
                        }`}
                      >
                        {member.ageGender} · {member.relation}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Department</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] px-2 py-1.5"
              >
                <option>General Medicine</option>
                <option>Cardiology</option>
                <option>Pulmonology</option>
                <option>Orthopedics</option>
                <option>Pediatrics</option>
                <option>Gynecology</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Doctor</label>
              {doctorOptions.length > 0 ? (
                <select
                  value={doctor}
                  onChange={(e) => setDoctor(e.target.value)}
                  className="w-full min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] px-2 py-1.5"
                >
                  {doctorOptions.map((docName) => (
                    <option key={docName} value={docName}>
                      {docName}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  placeholder="Enter Doctor Name"
                  value={doctor}
                  onChange={(e) => setDoctor(e.target.value)}
                  className="w-full min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] px-2.5 py-1.5"
                />
              )}
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">
                Consultation Fee (₹)
              </label>
              <input
                type="number"
                min={0}
                value={feeInput}
                onChange={(e) => setFeeInput(e.target.value)}
                className="w-full min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] bg-white font-mono text-base sm:text-[12px] px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Payment</label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value)}
                className="w-full min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] bg-white text-base sm:text-[12px] px-2 py-1.5"
              >
                <option>UPI QR</option>
                <option>Cash</option>
                <option>Card</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            disabled={!activeMember}
            onClick={handleIssueToken}
            className="w-full min-h-[44px] lg:min-h-0 py-2.5 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95 transition-opacity disabled:opacity-50"
          >
            Issue OPD Token
          </button>

          {/* Patient Smart Pass */}
          {activeMember && (
            <>
              <div className="border border-[#E2E8F0] rounded-lg p-3 bg-[#F8FAFC] flex items-center justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold wl-text uppercase tracking-wider">
                      Patient Smart Pass
                    </span>
                    {(activeMember.abdmVerified ||
                      activeMember.abhaNumber ||
                      activeMember.abhaAddress) && (
                      <span className="px-1.5 py-0.5 rounded bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] font-semibold text-[10px]">
                        ABDM Verified
                      </span>
                    )}
                  </div>
                  <p className="font-semibold text-[14px] text-[#0F172A]">
                    {activeMember.name} ({activeMember.ageGender})
                  </p>
                  <p className="font-mono text-[11px] text-[#475569]">UHID: {activeMember.uhid}</p>
                  {activeMember.abhaNumber && (
                    <p className="font-mono text-[10px] text-[#065F46]">
                      ABHA: {activeMember.abhaNumber}
                      {activeMember.abhaAddress ? ` · ${activeMember.abhaAddress}` : ''}
                    </p>
                  )}
                  {latestIssuedToken !== null && (
                    <span className="inline-block w-fit px-2 py-0.5 rounded wl-bg text-white font-mono text-[11px] tabular-nums">
                      Token #{latestIssuedToken} · Est{' '}
                      {Math.max(avgSpeed, Math.round((latestIssuedToken - runningToken) * avgSpeed))}m
                    </span>
                  )}
                </div>
                <svg
                  width="60"
                  height="60"
                  viewBox="0 0 64 64"
                  className="border border-[#E2E8F0] rounded bg-white p-1 shrink-0"
                  aria-label="Patient UHID QR Code"
                >
                  <rect x="4" y="4" width="18" height="18" fill="#0F172A" />
                  <rect x="42" y="4" width="18" height="18" fill="#0F172A" />
                  <rect x="4" y="42" width="18" height="18" fill="#0F172A" />
                  <rect x="28" y="28" width="12" height="12" fill="#0F766E" />
                  <rect x="44" y="44" width="10" height="10" fill="#0F172A" />
                </svg>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    window.print();
                    onToast(`Print slip opened for ${activeMember.name} (${activeMember.uhid})`);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-2 rounded border border-[#E2E8F0] bg-white font-semibold text-[12px] text-[#0F172A] hover:bg-[#F8FAFC]"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Print Token Slip</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await medosApi.requestPatientOtp(activeMember.uhid);
                      onToast(
                        `WhatsApp Smart Pass sent to ${activeMember.phone || phoneInput || activeMember.name}`
                      );
                    } catch {
                      // Handled by apiClient
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-2 rounded bg-[#ECFDF5] border border-[#A7F3D0] text-[#065F46] font-semibold text-[12px] hover:opacity-90"
                >
                  <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Send WhatsApp</span>
                </button>
              </div>
            </>
          )}
        </div>

        {/* CENTER PANE: Live Rolling Queue & Vitals */}
        <div
          className={`${
            mobilePane === 'queue' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-4 flex-col gap-3 min-w-0`}
        >
          <div className="p-3 rounded-lg wl-soft-bg border wl-border flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold wl-text uppercase tracking-wider">
                Live OPD Queue{doctor ? ` · ${doctor}` : ''}
              </span>
              <p className="font-semibold text-[15px] text-[#0F172A]">
                Current Running Token:{' '}
                <span className="font-mono text-[18px] font-bold wl-text tabular-nums">
                  {runningToken > 0 ? `#${runningToken}` : '—'}
                </span>
              </p>
            </div>
            <span className="px-2.5 py-1 rounded bg-white border border-[#E2E8F0] font-mono text-[11px] text-[#0F172A] whitespace-nowrap">
              Avg: {avgSpeed} mins/pt
            </span>
          </div>

          <div className="flex flex-col gap-2.5">
            {queueTokens.length === 0 ? (
              <div className="p-6 rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] text-center">
                <p className="text-[13px] font-semibold text-[#0F172A]">No OPD tokens issued yet</p>
                <p className="text-[12px] text-[#64748B] mt-1">
                  Register a patient on the left and click &ldquo;Issue OPD Token&rdquo; to start today&apos;s queue.
                </p>
              </div>
            ) : (
              queueTokens.map((qt) => {
                const draft = vitalsDraft[qt.tokenNumber] || { bp: '', temp: '', spo2: '' };
                return (
                  <div
                    key={qt.tokenNumber}
                    className={`p-3 rounded-lg border flex flex-col gap-2 ${
                      qt.bp ? 'border-[#E2E8F0] bg-[#F8FAFC]' : 'border-[#E2E8F0] bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[14px] text-[#0F172A]">
                        <span className="font-mono wl-text tabular-nums">#{qt.tokenNumber}</span>{' '}
                        {qt.patientName} ({qt.ageGender})
                      </span>
                      <span
                        className={`text-[11px] font-semibold whitespace-nowrap ${
                          qt.alertStatus === '1-Hr Alert Sent' ? 'text-[#065F46]' : 'text-[#475569]'
                        }`}
                      >
                        {qt.alertStatus} · Est {qt.estMinutes}m
                      </span>
                    </div>

                    {qt.bp ? (
                      <div className="flex flex-wrap gap-2 font-mono text-[11px] text-[#334155]">
                        <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0]">
                          BP: {qt.bp}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0]">
                          Temp: {qt.temp}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0]">
                          SpO2: {qt.spo2}
                        </span>
                        {qt.wt && (
                          <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0]">
                            Wt: {qt.wt}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-1.5">
                        <input
                          type="text"
                          placeholder="BP (120/80)"
                          value={draft.bp}
                          onChange={(e) =>
                            setVitalsDraft((prev) => ({
                              ...prev,
                              [qt.tokenNumber]: { ...draft, bp: e.target.value },
                            }))
                          }
                          className="min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] font-mono text-base sm:text-[11px] px-2 py-1"
                        />
                        <input
                          type="text"
                          placeholder="Temp (98.6°F)"
                          value={draft.temp}
                          onChange={(e) =>
                            setVitalsDraft((prev) => ({
                              ...prev,
                              [qt.tokenNumber]: { ...draft, temp: e.target.value },
                            }))
                          }
                          className="min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] font-mono text-base sm:text-[11px] px-2 py-1"
                        />
                        <input
                          type="text"
                          placeholder="SpO2 (99%)"
                          value={draft.spo2}
                          onChange={(e) =>
                            setVitalsDraft((prev) => ({
                              ...prev,
                              [qt.tokenNumber]: { ...draft, spo2: e.target.value },
                            }))
                          }
                          className="min-h-[42px] lg:min-h-0 rounded border border-[#E2E8F0] font-mono text-base sm:text-[11px] px-2 py-1"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRecordVitals(qt.tokenNumber)}
                          className="min-h-[42px] lg:min-h-0 rounded wl-bg text-white font-semibold text-[12px] sm:text-[11px] hover:opacity-95"
                        >
                          Save Vitals
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT PANE: Today's Appointments */}
        <div
          className={`${
            mobilePane === 'appointments' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-3 bg-white border border-[#E2E8F0] rounded-lg p-4 flex-col gap-3 min-w-0`}
        >
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
            <h3 className="font-semibold text-[16px] text-[#0F172A]">Today&apos;s Appointments</h3>
            <button
              type="button"
              onClick={() => setShowBookApt((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold wl-text hover:underline"
            >
              <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{showBookApt ? 'Close' : '+ Book'}</span>
            </button>
          </div>

          {showBookApt && (
            <div className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] flex flex-col gap-2">
              <input
                type="text"
                placeholder={activeMember ? activeMember.name : 'Patient Name'}
                value={aptPatientName}
                onChange={(e) => setAptPatientName(e.target.value)}
                className="rounded border border-[#E2E8F0] bg-white text-[12px] px-2.5 py-1.5"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  placeholder="10:30 AM"
                  value={aptTime}
                  onChange={(e) => setAptTime(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white font-mono text-[11px] px-2 py-1.5"
                />
                <select
                  value={aptChannel}
                  onChange={(e) => setAptChannel(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white text-[11px] px-2 py-1.5"
                >
                  <option>Walk-in</option>
                  <option>WhatsApp</option>
                  <option>Phone</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleBookAppointment}
                className="w-full py-1.5 rounded wl-bg text-white text-[12px] font-semibold"
              >
                Save Appointment
              </button>
            </div>
          )}

          <div className="flex flex-col gap-2.5">
            {appointments.length === 0 ? (
              <p className="text-[12px] text-[#64748B] text-center py-4">
                No appointments scheduled yet. Click &ldquo;+ Book&rdquo; to add one.
              </p>
            ) : (
              appointments.map((apt) => (
                <div
                  key={apt.id}
                  className="p-2.5 rounded-md border border-[#E2E8F0] flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-semibold text-[13px] text-[#0F172A]">{apt.patientName}</p>
                    <p className="font-mono text-[11px] text-[#64748B]">
                      {apt.time} · {apt.channel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleToggleCheckIn(apt)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      apt.checkedIn
                        ? 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
                        : 'wl-bg text-white hover:opacity-95'
                    }`}
                  >
                    {apt.checkedIn && <Check className="w-3 h-3" aria-hidden="true" />}
                    <span>{apt.checkedIn ? 'Checked-In' : 'Check-In'}</span>
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
