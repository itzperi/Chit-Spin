import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Lock,
  LogOut,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Undo2,
  Upload,
  UserCheck,
  UserMinus,
  X,
} from 'lucide-react';
import type { ChitConfig, ChitMember, DrawWinner, RoundTargets } from '../types/chit';
import { downloadSampleExcel } from '../utils/excelParser';
import { MonthlyReportPanel } from './MonthlyReportPanel';
import { PanasunaLogo } from './PanasunaLogo';

type AdminTab = 'setup' | 'members' | 'report';

const MONTHS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

const YEARS = ['2024', '2025', '2026', '2027', '2028', '2029', '2030'];

interface AdminPanelModalProps {
  isOpen: boolean;
  isAuthenticated: boolean;
  onAuthenticate: () => void;
  onLogout: () => void;
  onClose: () => void;
  config: ChitConfig;
  activeMonthKey: string;
  onChangeMonthKey: (monthKey: string) => void;
  monthLabel: string;
  roundTargets: RoundTargets;
  allMembers: ChitMember[];
  winners: DrawWinner[];
  stagedExcelBatch: { members: ChitMember[]; fileName: string } | null;
  onClearStagedExcel: () => void;
  onOpenExcelUpload: () => void;
  onResetToSampleDraft: () => ChitMember[];
  onSaveAdminChanges: (payload: {
    config: ChitConfig;
    roundTargets: RoundTargets;
    members: ChitMember[];
    uploadedFileName?: string;
  }) => void;
  onToggleMemberPaidLive?: (memberId: string, nextPaid: boolean) => void;
  onUpsertMemberLive?: (member: ChitMember) => { updatedExisting: boolean; member: ChitMember };
  onDeleteLastDraw: () => void;
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  isOpen,
  isAuthenticated,
  onAuthenticate,
  onLogout,
  onClose,
  config,
  activeMonthKey,
  onChangeMonthKey,
  monthLabel,
  roundTargets,
  allMembers,
  winners,
  stagedExcelBatch,
  onClearStagedExcel,
  onOpenExcelUpload,
  onResetToSampleDraft,
  onSaveAdminChanges,
  onToggleMemberPaidLive,
  onUpsertMemberLive,
  onDeleteLastDraw,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [adminTab, setAdminTab] = useState<AdminTab>('setup');

  // Draft states: edits & Excel uploads only push to the live spinning wheel when Save is clicked!
  const [draftConfig, setDraftConfig] = useState<ChitConfig>(config);
  const [draftTargets, setDraftTargets] = useState<RoundTargets>(roundTargets);
  const [targetInputs, setTargetInputs] = useState<{
    prize: string;
    consolation_non_comers: string;
    consolation_present: string;
    presentWheelLimit: string;
  }>({
    prize: String(roundTargets.prize),
    consolation_non_comers: String(roundTargets.consolation_non_comers),
    consolation_present: String(roundTargets.consolation_present),
    presentWheelLimit: String(roundTargets.presentWheelLimit || 50),
  });
  const [draftMembers, setDraftMembers] = useState<ChitMember[]>(allMembers);
  const [draftFileName, setDraftFileName] = useState<string | undefined>(undefined);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [justSavedBanner, setJustSavedBanner] = useState(false);

  const [newChitNo, setNewChitNo] = useState('');
  const [newName, setNewName] = useState('');
  const [newPaid, setNewPaid] = useState(true);
  const [newPresent, setNewPresent] = useState(false);
  const [bulkPresentInput, setBulkPresentInput] = useState('');
  const [filterText, setFilterText] = useState('');
  const [memberFilterMode, setMemberFilterMode] = useState<
    'all' | 'paid' | 'not_paid' | 'present' | 'not_present'
  >('all');
  const [visibleRows, setVisibleRows] = useState(100);
  const [livePaymentNotice, setLivePaymentNotice] = useState<string | null>(null);

  const wasOpenRef = React.useRef(false);
  const prevMonthRef = React.useRef(activeMonthKey);

  // Sync draft only when modal opens or active month changes (never clobber edits while open)
  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    const monthChanged = isOpen && prevMonthRef.current !== activeMonthKey;
    wasOpenRef.current = isOpen;
    prevMonthRef.current = activeMonthKey;

    if (justOpened || monthChanged) {
      setDraftConfig(config);
      const nextT: RoundTargets = {
        prize: roundTargets.prize,
        consolation_non_comers: roundTargets.consolation_non_comers,
        consolation_present: Math.min(100, roundTargets.consolation_present),
        presentWheelLimit: Math.min(100, roundTargets.presentWheelLimit || 50),
      };
      setDraftTargets(nextT);
      setTargetInputs({
        prize: String(nextT.prize),
        consolation_non_comers: String(nextT.consolation_non_comers),
        consolation_present: String(nextT.consolation_present),
        presentWheelLimit: String(nextT.presentWheelLimit),
      });
      setDraftMembers(allMembers);
      setDraftFileName(undefined);
      setHasUnsavedChanges(false);
      setJustSavedBanner(false);
    }
  }, [isOpen, activeMonthKey, config, roundTargets, allMembers]);

  // Load staged Excel upload into draft (awaiting explicit Save click!)
  useEffect(() => {
    if (stagedExcelBatch) {
      setDraftMembers(stagedExcelBatch.members);
      setDraftFileName(stagedExcelBatch.fileName);
      setHasUnsavedChanges(true);
      setJustSavedBanner(false);
    }
  }, [stagedExcelBatch]);

  const paidMembersDraft = useMemo(
    () => draftMembers.filter((m) => m.paid),
    [draftMembers]
  );
  const unpaidCountDraft = draftMembers.length - paidMembersDraft.length;
  const presentCountDraft = useMemo(
    () => draftMembers.filter((m) => m.present).length,
    [draftMembers]
  );
  const notPresentCountDraft = draftMembers.length - presentCountDraft;
  const presentPaidDraftCount = useMemo(
    () => draftMembers.filter((m) => m.paid && m.present).length,
    [draftMembers]
  );

  const filteredMembers = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return draftMembers.filter((m) => {
      if (memberFilterMode === 'paid' && !m.paid) return false;
      if (memberFilterMode === 'not_paid' && m.paid) return false;
      if (memberFilterMode === 'present' && !m.present) return false;
      if (memberFilterMode === 'not_present' && m.present) return false;
      if (!q) return true;
      return (
        m.chitNo.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.rawStatus.toLowerCase().includes(q)
      );
    });
  }, [draftMembers, filterText, memberFilterMode]);

  if (!isOpen) return null;

  const [selectedYear, selectedMonth] = activeMonthKey.split('-');

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (username.trim() === 'Pcpl' && password === 'Pcpl@123') {
      setAuthError('');
      setUsername('');
      setPassword('');
      onAuthenticate();
    } else {
      setAuthError('Invalid username or password. Please check your credentials.');
    }
  };

  const parseClampedTargets = (): RoundTargets => {
    const p = Math.max(1, Math.min(200, Number.parseInt(targetInputs.prize, 10) || 1));
    const nc = Math.max(0, Math.min(500, Number.parseInt(targetInputs.consolation_non_comers, 10) || 0));
    const pr = Math.max(0, Math.min(100, Number.parseInt(targetInputs.consolation_present, 10) || 0));
    const pwl = Math.max(1, Math.min(100, Number.parseInt(targetInputs.presentWheelLimit, 10) || 50));
    return {
      prize: p,
      consolation_non_comers: nc,
      consolation_present: pr,
      presentWheelLimit: pwl,
    };
  };

  const handleSaveNow = (closeAfter = true) => {
    const parsedTargets = parseClampedTargets();
    setDraftTargets(parsedTargets);
    setTargetInputs({
      prize: String(parsedTargets.prize),
      consolation_non_comers: String(parsedTargets.consolation_non_comers),
      consolation_present: String(parsedTargets.consolation_present),
      presentWheelLimit: String(parsedTargets.presentWheelLimit),
    });
    onSaveAdminChanges({
      config: draftConfig,
      roundTargets: parsedTargets,
      members: draftMembers,
      uploadedFileName: draftFileName,
    });
    onClearStagedExcel();
    setDraftFileName(undefined);
    setHasUnsavedChanges(false);
    setJustSavedBanner(true);
    if (closeAfter) {
      onClose();
    }
  };

  const handleTogglePaidDraft = (memberId: string) => {
    const target = draftMembers.find((m) => m.id === memberId);
    if (!target) return;
    const nextPaid = !target.paid;

    setDraftMembers((prev) =>
      prev.map((m) =>
        m.id === memberId
          ? {
              ...m,
              paid: nextPaid,
              rawStatus: nextPaid ? 'Paid' : 'Unpaid',
              excludedManually: false,
            }
          : m
      )
    );

    if (!draftFileName && onToggleMemberPaidLive) {
      onToggleMemberPaidLive(memberId, nextPaid);
      setLivePaymentNotice(
        `#${target.chitNo} marked as ${nextPaid ? 'Paid' : 'Unpaid'} — synced live to Paid Pool, 3D bubbles & Display.`
      );
      setJustSavedBanner(false);
    } else {
      setHasUnsavedChanges(true);
      setJustSavedBanner(false);
    }
  };

  const handleTogglePresentDraft = (memberId: string) => {
    setDraftMembers((prev) =>
      prev.map((m) => (m.id === memberId ? { ...m, present: !m.present } : m))
    );
    setHasUnsavedChanges(true);
    setJustSavedBanner(false);
  };

  const handleBulkMarkPresentDraft = (chitNumbers: string[]) => {
    const targetSet = new Set(chitNumbers.map((n) => n.toLowerCase()));
    setDraftMembers((prev) =>
      prev.map((m) =>
        targetSet.has(m.chitNo.toLowerCase()) ? { ...m, present: true } : m
      )
    );
    setHasUnsavedChanges(true);
    setJustSavedBanner(false);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedNo = newChitNo.trim();
    if (!trimmedNo) return;
    const normalizedNo = trimmedNo.toLowerCase();

    const existing = draftMembers.find(
      (m) => m.chitNo.trim().toLowerCase() === normalizedNo
    );

    if (existing) {
      const updatedMember: ChitMember = {
        ...existing,
        name: newName.trim() || existing.name,
        paid: newPaid,
        present: newPresent || existing.present,
        rawStatus: newPaid ? 'Paid' : 'Unpaid',
        excludedManually: newPaid ? false : existing.excludedManually,
      };
      setDraftMembers((prev) =>
        prev.map((m) => (m.id === existing.id ? updatedMember : m))
      );

      if (!draftFileName && onUpsertMemberLive) {
        onUpsertMemberLive(updatedMember);
        setLivePaymentNotice(
          `#${existing.chitNo} already exists — updated to ${newPaid ? 'Paid' : 'Unpaid'} (no duplicate created) and synced live.`
        );
      } else {
        setHasUnsavedChanges(true);
        setLivePaymentNotice(
          `#${existing.chitNo} already exists — updated in draft (no duplicate created).`
        );
      }
      setJustSavedBanner(false);
      setNewChitNo('');
      setNewName('');
      return;
    }

    const newMember: ChitMember = {
      id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      chitNo: trimmedNo,
      name: newName.trim() || `Member ${trimmedNo}`,
      paid: newPaid,
      present: newPresent,
      rawStatus: newPaid ? 'Paid' : 'Unpaid',
      excludedManually: false,
    };
    setDraftMembers((prev) => [newMember, ...prev]);

    if (!draftFileName && onUpsertMemberLive) {
      onUpsertMemberLive(newMember);
      setLivePaymentNotice(
        `#${newMember.chitNo} added as ${newPaid ? 'Paid' : 'Unpaid'} — synced live to Paid Pool, 3D bubbles & Display.`
      );
    } else {
      setHasUnsavedChanges(true);
    }
    setJustSavedBanner(false);
    setNewChitNo('');
    setNewName('');
  };

  const handleDeleteMemberDraft = (memberId: string) => {
    setDraftMembers((prev) => prev.filter((m) => m.id !== memberId));
    setHasUnsavedChanges(true);
    setJustSavedBanner(false);
  };

  if (!isAuthenticated) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-login-title"
      >
        <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-700" />
              <h2 id="admin-login-title" className="font-display text-base font-bold text-slate-900">
                Admin Panel Login
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label="Close login"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleLoginSubmit} className="p-6 space-y-4">
            <div className="pb-1">
              <PanasunaLogo size="sm" />
            </div>
            <p className="text-xs text-slate-500">
              Sign in as administrator for Chakkaravarthy Finance, Maharaaja Finance &amp; Prince Finance to upload Excel sheets, configure round limits, update late arrivals, and export reports.
            </p>

            <div>
              <label htmlFor="admin-username" className="block text-xs font-medium text-slate-700 mb-1">
                Username
              </label>
              <input
                id="admin-username"
                type="text"
                autoFocus
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-medium text-slate-700 mb-1">
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            {authError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                {authError}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors"
            >
              Sign In to Admin Panel
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-panel-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Admin Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-700" />
            <div>
              <h2 id="admin-panel-title" className="font-display text-base sm:text-lg font-bold text-slate-900">
                Chakkaravarthy · Maharaaja · Prince Finance — Admin Panel
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                Lot: {monthLabel} · Master: {paidMembersDraft.length} Paid · {draftMembers.length - paidMembersDraft.length} Not Paid · {draftMembers.length} Total (Only Paid enter wheel)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Lock Admin
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              aria-label="Close admin panel"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Admin Navigation Tabs */}
        <div className="px-6 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAdminTab('setup')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                adminTab === 'setup'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Excel Upload, Monthly Lot &amp; Rounds
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('members')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                adminTab === 'members'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Edit Members &amp; Attendance ({draftMembers.length})
            </button>
            <button
              type="button"
              onClick={() => setAdminTab('report')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
                adminTab === 'report'
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Monthly Report &amp; Exports ({winners.length})
            </button>
          </div>

          {winners.length > 0 && (
            <button
              type="button"
              onClick={onDeleteLastDraw}
              className="px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Delete Last Draw (#{winners[0].chitNo})
            </button>
          )}
        </div>

        {/* Unsaved Draft / Saved Banner */}
        {(hasUnsavedChanges || justSavedBanner) && (
          <div
            className={`px-6 py-2.5 border-b text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
              hasUnsavedChanges
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {hasUnsavedChanges ? (
                <span>
                  {draftFileName
                    ? `Excel "${draftFileName}" loaded (${paidMembersDraft.length} Paid eligible). Click "Save" below to update the spinning wheel.`
                    : 'You have unsaved edits. Click "Save" below to update the live spinning wheel.'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Check className="w-4 h-4 text-emerald-700" />
                  Saved! Spinning wheel updated with {paidMembersDraft.length} Paid eligible numbers.
                </span>
              )}
            </div>
          </div>
        )}

        {/* Admin Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {adminTab === 'setup' && (
            <>
              {/* Monthly Lot Selector */}
              <div className="p-4 border border-slate-200 rounded-xl bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <Calendar className="w-5 h-5 text-emerald-700 shrink-0" />
                  <div>
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Monthly Chit Lot Selection
                    </h3>
                    <p className="text-xs text-slate-500">
                      All uploaded members and drawn winners are saved separately under the selected month and year.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <select
                    aria-label="Lot Month"
                    value={selectedMonth}
                    onChange={(e) => onChangeMonthKey(`${selectedYear}-${e.target.value}`)}
                    className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-900"
                  >
                    {MONTHS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Lot Year"
                    value={selectedYear}
                    onChange={(e) => onChangeMonthKey(`${e.target.value}-${selectedMonth}`)}
                    className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-900 font-mono"
                  >
                    {YEARS.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Excel Upload & Round Target Counts */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-4 border border-slate-200 rounded-xl bg-slate-50/50 space-y-3">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      Excel Roster Import (Col A / C / Q)
                    </h3>
                  </div>
                  <p className="text-xs text-slate-600">
                    Reads Column A (RD / Chit No), Column C (Member Name), and Column Q (Paid / Not Paid). Only Paid members enter the spinning wheel after you click Save.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={onOpenExcelUpload}
                      className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Upload Excel Sheet
                    </button>
                    <button
                      type="button"
                      onClick={downloadSampleExcel}
                      className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      1,400-Row Template
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const demo = onResetToSampleDraft();
                        setDraftMembers(demo);
                        setDraftFileName('1,400 Member Batch');
                        setHasUnsavedChanges(true);
                        setJustSavedBanner(false);
                      }}
                      className="px-3 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Load 1,400 Demo
                    </button>
                  </div>
                </div>

                {/* 3-Round Winner Counts, Present Wheel Limit (N) & Title */}
                <div className="p-4 border border-slate-200 rounded-xl bg-slate-50/50 space-y-3">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Auction Round Winner Counts &amp; Title
                  </h3>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Company / Group Title
                    </label>
                    <input
                      type="text"
                      value={draftConfig.chitGroupName}
                      onChange={(e) => {
                        setDraftConfig({ ...draftConfig, chitGroupName: e.target.value });
                        setHasUnsavedChanges(true);
                        setJustSavedBanner(false);
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        1. Prize Winners
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={targetInputs.prize}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9]/g, '');
                          setTargetInputs((prev) => ({ ...prev, prize: raw }));
                          if (raw !== '') {
                            setDraftTargets((prev) => ({ ...prev, prize: Math.max(1, Number(raw)) }));
                          }
                          setHasUnsavedChanges(true);
                          setJustSavedBanner(false);
                        }}
                        onBlur={() => {
                          const val = Math.max(1, Math.min(200, Number.parseInt(targetInputs.prize, 10) || 1));
                          setTargetInputs((prev) => ({ ...prev, prize: String(val) }));
                          setDraftTargets((prev) => ({ ...prev, prize: val }));
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        2. Non-Comers
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={targetInputs.consolation_non_comers}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9]/g, '');
                          setTargetInputs((prev) => ({ ...prev, consolation_non_comers: raw }));
                          if (raw !== '') {
                            setDraftTargets((prev) => ({
                              ...prev,
                              consolation_non_comers: Math.max(0, Number(raw)),
                            }));
                          }
                          setHasUnsavedChanges(true);
                          setJustSavedBanner(false);
                        }}
                        onBlur={() => {
                          const val = Math.max(0, Math.min(500, Number.parseInt(targetInputs.consolation_non_comers, 10) || 0));
                          setTargetInputs((prev) => ({ ...prev, consolation_non_comers: String(val) }));
                          setDraftTargets((prev) => ({ ...prev, consolation_non_comers: val }));
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        3. Present Winners
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={targetInputs.consolation_present}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9]/g, '');
                          setTargetInputs((prev) => ({ ...prev, consolation_present: raw }));
                          if (raw !== '') {
                            setDraftTargets((prev) => ({
                              ...prev,
                              consolation_present: Math.min(100, Math.max(0, Number(raw))),
                            }));
                          }
                          setHasUnsavedChanges(true);
                          setJustSavedBanner(false);
                        }}
                        onBlur={() => {
                          const val = Math.max(0, Math.min(100, Number.parseInt(targetInputs.consolation_present, 10) || 0));
                          setTargetInputs((prev) => ({ ...prev, consolation_present: String(val) }));
                          setDraftTargets((prev) => ({ ...prev, consolation_present: val }));
                        }}
                        className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-amber-800 mb-1">
                        Present Wheel (N)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={targetInputs.presentWheelLimit}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9]/g, '');
                          setTargetInputs((prev) => ({ ...prev, presentWheelLimit: raw }));
                          if (raw !== '') {
                            setDraftTargets((prev) => ({
                              ...prev,
                              presentWheelLimit: Math.min(100, Math.max(1, Number(raw))),
                            }));
                          }
                          setHasUnsavedChanges(true);
                          setJustSavedBanner(false);
                        }}
                        onBlur={() => {
                          const val = Math.max(1, Math.min(100, Number.parseInt(targetInputs.presentWheelLimit, 10) || 50));
                          setTargetInputs((prev) => ({ ...prev, presentWheelLimit: String(val) }));
                          setDraftTargets((prev) => ({ ...prev, presentWheelLimit: val }));
                        }}
                        placeholder="1 - 100"
                        className="w-full px-2.5 py-1.5 text-xs bg-amber-50/70 border border-amber-300 rounded-lg font-mono font-bold text-amber-900 tabular-nums"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Present Wheel (N): type e.g. <strong>19</strong> or <strong>100</strong> (Max 100) to display numbers <strong>1 to N</strong> on Round 3&apos;s big spinning wheel.
                  </p>
                </div>
              </div>
            </>
          )}

          {adminTab === 'members' && (
            <>
              {/* Quick Bulk Present Attendance Marker (for late arrivals mid-auction) */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const nums = bulkPresentInput
                    .split(/[\s,;]+/)
                    .map((s) => s.trim())
                    .filter(Boolean);
                  if (nums.length > 0) {
                    handleBulkMarkPresentDraft(nums);
                    setBulkPresentInput('');
                  }
                }}
                className="flex flex-wrap items-end gap-2.5 p-4 border border-slate-200 rounded-xl bg-amber-50/40"
              >
                <div className="flex-1 min-w-[220px]">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Mid-Auction Arrival: Quick Mark Present by RD / Chit Numbers (comma or space separated)
                  </label>
                  <input
                    type="text"
                    value={bulkPresentInput}
                    onChange={(e) => setBulkPresentInput(e.target.value)}
                    placeholder="e.g. 12, 45, 108, 320"
                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg h-[30px] whitespace-nowrap"
                >
                  Mark Present
                </button>
              </form>

              {/* Add Single Member Manually */}
              <form
                onSubmit={handleAddSubmit}
                className="flex flex-wrap items-end gap-2.5 p-4 border border-slate-200 rounded-xl bg-white"
              >
                <div className="w-28">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    RD / Chit No *
                  </label>
                  <input
                    type="text"
                    required
                    value={newChitNo}
                    onChange={(e) => setNewChitNo(e.target.value)}
                    placeholder="e.g. 1401"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div className="flex-1 min-w-[150px]">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Member Name
                  </label>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Subscriber name"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="w-28">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Payment
                  </label>
                  <select
                    value={newPaid ? 'paid' : 'unpaid'}
                    onChange={(e) => setNewPaid(e.target.value === 'paid')}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="paid">Paid</option>
                    <option value="unpaid">Unpaid</option>
                  </select>
                </div>
                <div className="w-32">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Attendance
                  </label>
                  <select
                    value={newPresent ? 'present' : 'absent'}
                    onChange={(e) => setNewPresent(e.target.value === 'present')}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="absent">Not Present</option>
                    <option value="present">Present</option>
                  </select>
                </div>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1 whitespace-nowrap h-[30px]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Member
                </button>
              </form>

              {livePaymentNotice && (
                <div className="px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    {livePaymentNotice}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLivePaymentNotice(null)}
                    className="text-emerald-700 hover:text-emerald-950 p-0.5 rounded"
                    aria-label="Dismiss payment notice"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* All Numbers Management Table with Filters */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50 border-b border-slate-200">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: `All (${draftMembers.length})` },
                        { id: 'paid', label: `Paid (${paidMembersDraft.length})` },
                        { id: 'not_paid', label: `Unpaid (${unpaidCountDraft})` },
                        { id: 'present', label: `Present (${presentCountDraft})` },
                        { id: 'not_present', label: `Not present (${notPresentCountDraft})` },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => {
                          setMemberFilterMode(f.id);
                          setVisibleRows(100);
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors tabular-nums ${
                          memberFilterMode === f.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={filterText}
                    onChange={(e) => {
                      setFilterText(e.target.value);
                      setVisibleRows(100);
                    }}
                    placeholder="Search RD no or name..."
                    className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white w-56"
                  />
                </div>

                <div className="overflow-x-auto max-h-96">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50/70 text-slate-600 border-b border-slate-200 sticky top-0">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold">RD / Chit No</th>
                        <th className="py-2.5 px-4 font-semibold">Name</th>
                        <th className="py-2.5 px-4 font-semibold">Payment Status</th>
                        <th className="py-2.5 px-4 font-semibold">Attendance</th>
                        <th className="py-2.5 px-4 font-semibold text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredMembers.slice(0, visibleRows).map((m) => (
                        <tr key={m.id} className="hover:bg-slate-50/80">
                          <td className="py-2 px-4 font-mono font-bold text-slate-900 tabular-nums">
                            {m.chitNo}
                          </td>
                          <td className="py-2 px-4 text-slate-700">{m.name}</td>
                          <td className="py-2 px-4">
                            <button
                              type="button"
                              onClick={() => handleTogglePaidDraft(m.id)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                                m.paid
                                  ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                              }`}
                            >
                              {m.paid ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Paid
                                </>
                              ) : (
                                <>
                                  <Clock className="w-3.5 h-3.5" />
                                  Unpaid
                                </>
                              )}
                            </button>
                          </td>
                          <td className="py-2 px-4">
                            <button
                              type="button"
                              onClick={() => handleTogglePresentDraft(m.id)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors ${
                                m.present
                                  ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {m.present ? (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" />
                                  Present
                                </>
                              ) : (
                                <>
                                  <UserMinus className="w-3.5 h-3.5" />
                                  Not Present
                                </>
                              )}
                            </button>
                          </td>
                          <td className="py-2 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => handleDeleteMemberDraft(m.id)}
                              className="p-1 text-slate-400 hover:text-rose-700 rounded"
                              aria-label={`Remove ${m.chitNo}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {filteredMembers.length > visibleRows && (
                    <div className="p-3 text-center bg-slate-50 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setVisibleRows((r) => r + 150)}
                        className="text-xs font-semibold text-emerald-700 hover:underline tabular-nums"
                      >
                        Show more ({filteredMembers.length - visibleRows} remaining)
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {adminTab === 'report' && (
            <MonthlyReportPanel
              winners={winners}
              monthLabel={monthLabel}
              targets={draftTargets}
            />
          )}
        </div>

        {/* Sticky Admin Save Footer (Explicit Save updates spinning wheel with Paid members & round settings) */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-600 tabular-nums">
            {hasUnsavedChanges ? (
              <span className="font-semibold text-amber-800">
                Pending changes ready — click Save to update spinning wheel
              </span>
            ) : (
              <span>
                Live wheel synced · {paidMembersDraft.length} Paid eligible · Round 3 wheel limit: {draftTargets.presentWheelLimit}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => handleSaveNow(true)}
              className={`px-5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                hasUnsavedChanges
                  ? 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm'
                  : 'bg-slate-900 hover:bg-slate-800 text-white'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
