import { useEffect, useState } from 'react';
import { BellRing, Check, MessageSquare, Printer, UserPlus } from 'lucide-react';
import { medosApi } from '../../services/apiClient';
import type { AppointmentItem, FamilyMember, QueueToken } from '../../types/medos';

interface ReceptionQueueModuleProps {
  familyMembers: FamilyMember[];
  activeMember: FamilyMember;
  onSelectFamilyMember: (memberId: string) => void;
  onRefreshFamily: (phone?: string) => Promise<void>;
  runningToken: number;
  onRunningTokenSync: (token: number) => void;
  onToast: (msg: string) => void;
}

export function ReceptionQueueModule({
  familyMembers,
  activeMember,
  onSelectFamilyMember,
  onRefreshFamily,
  runningToken,
  onRunningTokenSync,
  onToast,
}: ReceptionQueueModuleProps) {
  const [phoneInput, setPhoneInput] = useState('+91 98765 43210');
  const [department, setDepartment] = useState('General Medicine');
  const [doctor, setDoctor] = useState('Dr. Rajesh Sharma');
  const [paymentMode, setPaymentMode] = useState('UPI QR');
  const [latestIssuedToken, setLatestIssuedToken] = useState<number>(18);
  const [avgSpeed, setAvgSpeed] = useState<number>(8);
  const [queueTokens, setQueueTokens] = useState<QueueToken[]>([]);
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);

  // Add New Family Member Inline Form
  const [showAddMember, setShowAddMember] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAgeGender, setNewAgeGender] = useState('');
  const [newRelation, setNewRelation] = useState('Spouse');
  const [newBlood, setNewBlood] = useState('A+');

  // Inline Vitals Capture State keyed by tokenNumber
  const [vitalsDraft, setVitalsDraft] = useState<
    Record<number, { bp: string; temp: string; spo2: string }>
  >({});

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
    if (!newName.trim() || !newAgeGender.trim()) {
      onToast('Enter both name and age/gender (e.g., 42F) to link member.');
      return;
    }
    try {
      const res = await medosApi.registerPatient({
        phone: phoneInput,
        name: newName.trim(),
        ageGender: newAgeGender.trim(),
        relation: newRelation,
        bloodGroup: newBlood,
      });
      await onRefreshFamily(phoneInput);
      onSelectFamilyMember(res.member.id);
      setShowAddMember(false);
      setNewName('');
      setNewAgeGender('');
      onToast(`Linked ${res.member.name} (${res.member.uhid}) to ${phoneInput}`);
    } catch {
      // Handled by apiClient
    }
  };

  const handleIssueToken = async () => {
    try {
      const res = await medosApi.issueOpdToken({
        uhid: activeMember.uhid,
        patientName: activeMember.name,
        ageGender: activeMember.ageGender,
        phone: phoneInput,
        doctor,
        department,
        paymentMode,
        fee: 500,
      });
      setLatestIssuedToken(res.token.tokenNumber);
      await loadQueue();
      onToast(
        `Linked UHID ${activeMember.uhid} & Issued Token #${res.token.tokenNumber} (Est. ${res.token.estMinutes} mins)!`
      );
    } catch {
      // Handled by apiClient
    }
  };

  const handleRecordVitals = async (tokenNumber: number) => {
    const draft = vitalsDraft[tokenNumber] || { bp: '', temp: '', spo2: '' };
    try {
      await medosApi.recordTokenVitals(tokenNumber, {
        bp: draft.bp || '128/82',
        temp: draft.temp || '98.6°F',
        spo2: draft.spo2 || '98%',
      });
      await loadQueue();
      onToast(`Vitals persisted for Token #${tokenNumber}`);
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
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-bold text-[24px] leading-tight text-[#0F172A] tracking-tight">
            Reception, Family Lookup &amp; Smart 1-Hour Queue Center
          </h2>
          <p className="text-[14px] text-[#475569] mt-0.5">
            Link family members by mobile number, issue UHID tokens, and auto-trigger 1-hour advance WhatsApp turn
            alerts.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 font-mono text-[12px] font-semibold text-[#065F46] bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-1 rounded-md">
          <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
          <span>1-Hr Queue Alert Engine: ACTIVE</span>
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT PANE: Family Mobile Lookup & Token Issue */}
        <div className="xl:col-span-4 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-3.5">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
            <h3 className="font-semibold text-[16px] text-[#0F172A]">Family Mobile Lookup &amp; Token</h3>
            <button
              type="button"
              onClick={() => setShowAddMember((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[12px] font-semibold wl-text hover:underline"
            >
              <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{showAddMember ? 'Cancel' : '+ Add Member'}</span>
            </button>
          </div>

          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Family Mobile Number</label>
              <input
                type="text"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                className="w-full rounded border border-[#E2E8F0] font-mono text-[13px] px-3 py-1.5"
              />
            </div>
            <button
              type="button"
              onClick={() => void onRefreshFamily(phoneInput)}
              className="px-3 py-1.5 rounded border border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-semibold text-[#0F172A] hover:bg-[#F1F5F9]"
            >
              Lookup
            </button>
          </div>

          {showAddMember && (
            <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#CBD5E1] flex flex-col gap-2">
              <p className="text-[11px] font-semibold wl-text uppercase tracking-wider">Link New Family Member</p>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Full Name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white text-[12px] px-2.5 py-1.5"
                />
                <input
                  type="text"
                  placeholder="Age/Sex (e.g. 42F)"
                  value={newAgeGender}
                  onChange={(e) => setNewAgeGender(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white text-[12px] px-2.5 py-1.5"
                />
                <select
                  value={newRelation}
                  onChange={(e) => setNewRelation(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white text-[12px] px-2.5 py-1.5"
                >
                  <option>Spouse</option>
                  <option>Father</option>
                  <option>Daughter</option>
                  <option>Brother</option>
                </select>
                <select
                  value={newBlood}
                  onChange={(e) => setNewBlood(e.target.value)}
                  className="rounded border border-[#E2E8F0] bg-white text-[12px] px-2.5 py-1.5"
                >
                  <option>A+</option>
                  <option>B+</option>
                  <option>O+</option>
                  <option>AB+</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleSaveNewMember}
                className="w-full py-1.5 rounded wl-bg text-white text-[12px] font-semibold"
              >
                Save &amp; Link UHID
              </button>
            </div>
          )}

          {/* Quick Family Member Picker */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold text-[#64748B]">
              Linked Family Members ({familyMembers.length})
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {familyMembers.map((member) => {
                const isSelected = member.id === activeMember.id;
                return (
                  <button
                    key={member.uhid}
                    type="button"
                    onClick={() => onSelectFamilyMember(member.id)}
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
                    <p className={`font-mono text-[11px] truncate ${isSelected ? 'wl-text' : 'text-[#64748B]'}`}>
                      {member.ageGender} · {member.relation}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Department</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded border border-[#E2E8F0] bg-white text-[12px] px-2 py-1.5"
              >
                <option>General Medicine</option>
                <option>Pulmonology</option>
                <option>Pediatrics</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Doctor</label>
              <select
                value={doctor}
                onChange={(e) => setDoctor(e.target.value)}
                className="w-full rounded border border-[#E2E8F0] bg-white text-[12px] px-2 py-1.5"
              >
                <option>Dr. Rajesh Sharma</option>
                <option>Dr. Meera Iyer</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Fee</label>
              <input
                type="text"
                value="₹500"
                readOnly
                className="w-full rounded border border-[#E2E8F0] bg-[#F8FAFC] font-mono text-[12px] px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Payment</label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value)}
                className="w-full rounded border border-[#E2E8F0] bg-white text-[12px] px-2 py-1.5"
              >
                <option>UPI QR</option>
                <option>Cash</option>
                <option>Card</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={handleIssueToken}
            className="w-full py-2.5 rounded-md wl-bg text-white font-semibold text-[13px] hover:opacity-95 transition-opacity"
          >
            Link UHID &amp; Issue Token
          </button>

          {/* Patient Smart Pass */}
          <div className="border border-[#E2E8F0] rounded-lg p-3 bg-[#F8FAFC] flex items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold wl-text uppercase tracking-wider">Patient Smart Pass</span>
              <p className="font-semibold text-[14px] text-[#0F172A]">
                {activeMember.name} ({activeMember.ageGender})
              </p>
              <p className="font-mono text-[11px] text-[#475569]">UHID: {activeMember.uhid}</p>
              <span className="inline-block w-fit px-2 py-0.5 rounded wl-bg text-white font-mono text-[11px] tabular-nums">
                Token #{latestIssuedToken} · Est {Math.max(avgSpeed, Math.round((latestIssuedToken - runningToken) * avgSpeed))}m
              </span>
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
              onClick={() => onToast(`80mm Thermal Slip queued for ${activeMember.name} (${activeMember.uhid})`)}
              className="inline-flex items-center justify-center gap-1.5 py-2 rounded border border-[#E2E8F0] bg-white font-semibold text-[12px] text-[#0F172A] hover:bg-[#F8FAFC]"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Print Thermal Slip</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                try {
                  await medosApi.requestPatientOtp(activeMember.uhid);
                  onToast(`WhatsApp Smart Pass & OTP sent to ${phoneInput}`);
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
        </div>

        {/* CENTER PANE: Live Rolling Queue & Auto 1-Hour Notification Monitor */}
        <div className="xl:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-3">
          <div className="p-3 rounded-lg wl-soft-bg border wl-border flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold wl-text uppercase tracking-wider">
                Live Rolling Queue · {doctor}
              </span>
              <p className="font-semibold text-[15px] text-[#0F172A]">
                Current Running Token:{' '}
                <span className="font-mono text-[18px] font-bold wl-text tabular-nums">#{runningToken}</span>
              </p>
            </div>
            <span className="px-2.5 py-1 rounded bg-white border border-[#E2E8F0] font-mono text-[11px] text-[#0F172A] whitespace-nowrap">
              Speed: {avgSpeed} mins/pt
            </span>
          </div>

          <div className="flex flex-col gap-2.5">
            {queueTokens.map((qt) => {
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
                      <span className="font-mono wl-text tabular-nums">#{qt.tokenNumber}</span> {qt.patientName} (
                      {qt.ageGender})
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
                      <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0]">BP: {qt.bp}</span>
                      <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0]">Temp: {qt.temp}</span>
                      <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0]">SpO2: {qt.spo2}</span>
                      {qt.wt && (
                        <span className="px-2 py-0.5 rounded bg-white border border-[#E2E8F0]">Wt: {qt.wt}</span>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 gap-1.5">
                      <input
                        type="text"
                        placeholder="BP"
                        value={draft.bp}
                        onChange={(e) =>
                          setVitalsDraft((prev) => ({
                            ...prev,
                            [qt.tokenNumber]: { ...draft, bp: e.target.value },
                          }))
                        }
                        className="rounded border border-[#E2E8F0] font-mono text-[11px] px-2 py-1"
                      />
                      <input
                        type="text"
                        placeholder="Temp"
                        value={draft.temp}
                        onChange={(e) =>
                          setVitalsDraft((prev) => ({
                            ...prev,
                            [qt.tokenNumber]: { ...draft, temp: e.target.value },
                          }))
                        }
                        className="rounded border border-[#E2E8F0] font-mono text-[11px] px-2 py-1"
                      />
                      <input
                        type="text"
                        placeholder="SpO2"
                        value={draft.spo2}
                        onChange={(e) =>
                          setVitalsDraft((prev) => ({
                            ...prev,
                            [qt.tokenNumber]: { ...draft, spo2: e.target.value },
                          }))
                        }
                        className="rounded border border-[#E2E8F0] font-mono text-[11px] px-2 py-1"
                      />
                      <button
                        type="button"
                        onClick={() => void handleRecordVitals(qt.tokenNumber)}
                        className="rounded wl-bg text-white font-semibold text-[11px] hover:opacity-95"
                      >
                        + Vitals
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* RIGHT PANE: Today's Appointments */}
        <div className="xl:col-span-3 bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-col gap-3">
          <h3 className="font-semibold text-[16px] text-[#0F172A] border-b border-[#E2E8F0] pb-2">
            Today&apos;s Appointments
          </h3>
          <div className="flex flex-col gap-2.5">
            {appointments.map((apt) => (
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
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
