import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlaskConical,
  LayoutGrid,
  Loader2,
  Monitor,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AdminPanelModal } from './components/AdminPanelModal';
import { CustomerPreviewModal } from './components/CustomerPreviewModal';
import {
  DrawSpinnerStage,
  type DrawSpinnerActions,
  type DrawSpinnerActivityState,
  type SpinResultStats,
} from './components/DrawSpinnerStage';
import { ExcelUploadModal } from './components/ExcelUploadModal';
import { PaidNumbersDisplayModal } from './components/PaidNumbersDisplayModal';
import { PanasunaLogo } from './components/PanasunaLogo';
import { WinnerModal } from './components/WinnerModal';
import { DEFAULT_CONFIG, DEFAULT_MEMBERS, DEFAULT_ROUND_TARGETS } from './data/defaultMembers';
import type {
  ChitConfig,
  ChitMember,
  DrawRoundType,
  DrawWinner,
  MonthlyLotData,
  RoundTargets,
} from './types/chit';
import { getRoundSummaryCounts } from './utils/excelParser';
import { soundEngine } from './utils/sound';

const LOTS_STORAGE_KEY = 'finance_monthly_lots_v2';
const CONFIG_STORAGE_KEY = 'finance_config_v5';
const ACTIVE_MONTH_KEY = 'finance_active_month_v2';
const SYNC_CHANNEL_NAME = 'finance_lot_sync_v1';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatMonthLabel(monthKey: string): string {
  const [yr, mo] = monthKey.split('-');
  const idx = Number(mo) - 1;
  return idx >= 0 && idx < 12 ? `${MONTH_NAMES[idx]} ${yr}` : monthKey;
}

function getInitialMonthKey(): string {
  try {
    const saved = localStorage.getItem(ACTIVE_MONTH_KEY);
    if (saved && /^\d{4}-\d{2}$/.test(saved)) return saved;
  } catch {
    // ignore
  }
  const now = new Date();
  const yr = now.getFullYear();
  const mo = String(now.getMonth() + 1).padStart(2, '0');
  return `${yr}-${mo}`;
}

function createEmptyLot(monthKey: string): MonthlyLotData {
  return {
    monthKey,
    members: DEFAULT_MEMBERS,
    winners: [],
    roundTargets: { ...DEFAULT_ROUND_TARGETS },
    sourceFileName: '1,400 Member Batch',
  };
}

function normalizeLotTargets(targets?: Partial<RoundTargets>): RoundTargets {
  return {
    prize: Math.max(1, targets?.prize ?? DEFAULT_ROUND_TARGETS.prize),
    consolation_non_comers: Math.max(
      0,
      targets?.consolation_non_comers ?? DEFAULT_ROUND_TARGETS.consolation_non_comers
    ),
    consolation_present: Math.min(
      100,
      Math.max(0, targets?.consolation_present ?? DEFAULT_ROUND_TARGETS.consolation_present)
    ),
    presentWheelLimit: Math.min(
      100,
      Math.max(1, targets?.presentWheelLimit ?? DEFAULT_ROUND_TARGETS.presentWheelLimit)
    ),
  };
}

function loadLotsFromStorage(initialMonthKey: string): Record<string, MonthlyLotData> {
  try {
    const raw = localStorage.getItem(LOTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, MonthlyLotData>;
      if (parsed && typeof parsed === 'object') {
        Object.keys(parsed).forEach((k) => {
          parsed[k].roundTargets = normalizeLotTargets(parsed[k].roundTargets);
        });
        if (!parsed[initialMonthKey]) {
          parsed[initialMonthKey] = createEmptyLot(initialMonthKey);
        }
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return { [initialMonthKey]: createEmptyLot(initialMonthKey) };
}

function loadConfigFromStorage(): ChitConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as ChitConfig;
  } catch {
    // ignore
  }
  return DEFAULT_CONFIG;
}

const ROUND_META: Record<DrawRoundType, { title: string; shortLabel: string }> = {
  prize: { title: 'Prize Winner', shortLabel: '1. Prize Winner' },
  consolation_non_comers: {
    title: 'Consolation Prize — Non-Comers',
    shortLabel: '2. Consolation — Non-Comers',
  },
  consolation_present: {
    title: 'Consolation Prize — Present Members',
    shortLabel: '3. Consolation — Present (Max 100)',
  },
};

export default function App() {
  const [activeMonthKey, setActiveMonthKey] = useState<string>(() => getInitialMonthKey());
  const [lotsByMonth, setLotsByMonth] = useState<Record<string, MonthlyLotData>>(() =>
    loadLotsFromStorage(getInitialMonthKey())
  );
  const [config, setConfig] = useState<ChitConfig>(() => loadConfigFromStorage());
  const [activeRound, setActiveRound] = useState<DrawRoundType>('prize');

  // Background batch allotment progress state
  const [allotmentProgress, setAllotmentProgress] = useState<{
    processed: number;
    total: number;
    fileName: string;
  } | null>(null);
  const batchTimerRef = useRef<number | null>(null);

  // Modal, Preview Screen & Admin auth state
  const [activeWinnerModal, setActiveWinnerModal] = useState<{
    record: DrawWinner;
    memberId: string;
    isTrial?: boolean;
  } | null>(null);
  const [isPreviewScreenOpen, setIsPreviewScreenOpen] = useState(false);
  const [isDisplayModalOpen, setIsDisplayModalOpen] = useState(false);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);
  const [isExcelModalOpen, setIsExcelModalOpen] = useState(false);
  const [stagedExcelBatch, setStagedExcelBatch] = useState<{
    members: ChitMember[];
    fileName: string;
  } | null>(null);
  const tabIdRef = useRef<string>(`tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const syncChannelRef = useRef<BroadcastChannel | null>(null);
  const suppressBroadcastRef = useRef<boolean>(false);
  const spinnerActionsRef = useRef<DrawSpinnerActions | null>(null);
  const [stageActivity, setStageActivity] = useState<DrawSpinnerActivityState>({
    isSpinning: false,
    isHoldShuffling: false,
    isTrialSpin: false,
  });

  const currentLot = useMemo<MonthlyLotData>(() => {
    return lotsByMonth[activeMonthKey] || createEmptyLot(activeMonthKey);
  }, [lotsByMonth, activeMonthKey]);

  const monthLabel = useMemo(() => formatMonthLabel(activeMonthKey), [activeMonthKey]);

  const updateCurrentLot = useCallback(
    (updater: (lot: MonthlyLotData) => MonthlyLotData) => {
      setLotsByMonth((prev) => {
        const existing = prev[activeMonthKey] || createEmptyLot(activeMonthKey);
        return {
          ...prev,
          [activeMonthKey]: updater(existing),
        };
      });
    },
    [activeMonthKey]
  );

  useEffect(() => {
    soundEngine.setEnabled(config.soundEnabled);
  }, [config.soundEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(LOTS_STORAGE_KEY, JSON.stringify(lotsByMonth));
      localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
      localStorage.setItem(ACTIVE_MONTH_KEY, activeMonthKey);
    } catch {
      // ignore storage quota errors
    }

    if (suppressBroadcastRef.current) {
      suppressBroadcastRef.current = false;
      return;
    }

    try {
      syncChannelRef.current?.postMessage({
        type: 'LOTS_UPDATED',
        senderId: tabIdRef.current,
        activeMonthKey,
        lotsByMonth,
      });
    } catch {
      // ignore BroadcastChannel errors
    }
  }, [lotsByMonth, config, activeMonthKey]);

  // Real-time cross-tab synchronization (BroadcastChannel + localStorage storage event)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const applyExternalLots = (rawLots: Record<string, MonthlyLotData>, nextMonthKey?: string) => {
      if (!rawLots || typeof rawLots !== 'object') return;
      const normalized: Record<string, MonthlyLotData> = {};
      Object.keys(rawLots).forEach((k) => {
        normalized[k] = {
          ...rawLots[k],
          roundTargets: normalizeLotTargets(rawLots[k].roundTargets),
        };
      });
      suppressBroadcastRef.current = true;
      setLotsByMonth(normalized);
      if (nextMonthKey && /^\d{4}-\d{2}$/.test(nextMonthKey)) {
        setActiveMonthKey(nextMonthKey);
      }
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
        syncChannelRef.current = channel;
        channel.onmessage = (event) => {
          const data = event.data as
            | {
                type?: string;
                senderId?: string;
                lotsByMonth?: Record<string, MonthlyLotData>;
                activeMonthKey?: string;
              }
            | undefined;
          if (!data || data.senderId === tabIdRef.current) return;
          if (data.type === 'LOTS_UPDATED' && data.lotsByMonth) {
            applyExternalLots(data.lotsByMonth, data.activeMonthKey);
          }
        };
      } catch {
        // ignore unsupported BroadcastChannel
      }
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key === LOTS_STORAGE_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue) as Record<string, MonthlyLotData>;
          applyExternalLots(parsed);
        } catch {
          // ignore malformed storage JSON
        }
      }
    };
    window.addEventListener('storage', handleStorage);

    return () => {
      window.removeEventListener('storage', handleStorage);
      try {
        channel?.close();
      } catch {
        // ignore
      }
      syncChannelRef.current = null;
    };
  }, []);

  // Pre-indexed pools: ONLY unique Paid members enter Rounds 1 & 2 bubbles & draw eligibility
  const indexedPools = useMemo(() => {
    const members = currentLot.members;
    const seenPaid = new Set<string>();
    const paidAll: ChitMember[] = [];
    const paidEligible: ChitMember[] = [];
    const nonComersEligible: ChitMember[] = [];
    const presentEligible: ChitMember[] = [];

    let notPaidCount = 0;
    let presentCount = 0;
    let notPresentCount = 0;

    for (let i = 0; i < members.length; i++) {
      const m = members[i];
      if (m.present) presentCount++;
      else notPresentCount++;

      if (m.paid) {
        const key = m.chitNo.trim().toLowerCase();
        if (!key || seenPaid.has(key)) continue;
        seenPaid.add(key);
        paidAll.push(m);
        if (!m.excludedManually) {
          paidEligible.push(m);
          if (m.present) presentEligible.push(m);
          else nonComersEligible.push(m);
        }
      } else {
        notPaidCount++;
      }
    }

    return {
      paidEligible,
      nonComersEligible,
      presentEligible,
      counts: {
        all: members.length,
        paid: paidAll.length,
        notPaid: notPaidCount,
        present: presentCount,
        notPresent: notPresentCount,
      },
    };
  }, [currentLot.members]);

  const presentWheelLimit = currentLot.roundTargets.presentWheelLimit || 50;

  // Round 3 Wheel Pool: explicit 1..N numbers (e.g. if 19 is typed, numbers 1 to 19 appear on wheel)
  const presentWheelTokens = useMemo<ChitMember[]>(() => {
    const wonNumbers = new Set(
      currentLot.winners
        .filter(
          (w) =>
            w.prizeCategory === 'consolation_present' &&
            w.id !== activeWinnerModal?.record.id
        )
        .map((w) => w.chitNo)
    );
    const tokens: ChitMember[] = [];
    for (let i = 1; i <= presentWheelLimit; i++) {
      const numStr = String(i);
      if (!wonNumbers.has(numStr)) {
        tokens.push({
          id: `present-token-${i}`,
          chitNo: numStr,
          name: `Present Member #${i}`,
          paid: true,
          present: true,
          rawStatus: 'Paid',
          excludedManually: false,
        });
      }
    }
    return tokens;
  }, [presentWheelLimit, currentLot.winners, activeWinnerModal?.record.id]);

  const summaryCounts = useMemo(
    () => getRoundSummaryCounts(currentLot.winners, currentLot.roundTargets),
    [currentLot.winners, currentLot.roundTargets]
  );

  const activeRoundPool = useMemo(() => {
    if (activeRound === 'prize') return indexedPools.paidEligible;
    if (activeRound === 'consolation_non_comers') return indexedPools.nonComersEligible;
    return presentWheelTokens;
  }, [activeRound, indexedPools, presentWheelTokens]);

  const activeRoundWinnersCount = useMemo(() => {
    if (activeRound === 'prize') return summaryCounts.prizeCount;
    if (activeRound === 'consolation_non_comers') return summaryCounts.nonComerCount;
    return summaryCounts.presentCount;
  }, [activeRound, summaryCounts]);

  const activeRoundTarget = currentLot.roundTargets[activeRound];
  const isActiveRoundComplete =
    activeRoundTarget > 0 && activeRoundWinnersCount >= activeRoundTarget;

  const recentRoundWinners = useMemo(
    () => currentLot.winners.filter((w) => w.prizeCategory === activeRound),
    [currentLot.winners, activeRound]
  );

  const handleSpinEnd = useCallback(
    (winner: ChitMember, stats: SpinResultStats) => {
      const nextRoundPos = activeRoundWinnersCount + 1;
      const target = currentLot.roundTargets[activeRound];
      const categoryLabel = ROUND_META[activeRound].title;
      const isTrial = Boolean(stats.isTrial);

      const record: DrawWinner = {
        id: `${isTrial ? 'trial-' : ''}${winner.id}-${Date.now()}`,
        chitNo: winner.chitNo,
        name: winner.name,
        paid: winner.paid,
        present: winner.present,
        prizeCategory: activeRound,
        prizeCategoryLabel: categoryLabel,
        roundResult: isTrial ? 'Trial Shuffle' : `Winner #${nextRoundPos} of ${target}`,
        monthKey: activeMonthKey,
        monthLabel,
        amount: winner.amount,
        powerPercent: stats.powerPercent,
        peakRpm: stats.peakRpm,
        timestamp: new Date().toISOString(),
        roundNumber: isTrial ? 0 : currentLot.winners.length + 1,
      };

      if (!isTrial) {
        updateCurrentLot((lot) => ({
          ...lot,
          winners: [record, ...lot.winners],
        }));
      }

      setActiveWinnerModal({ record, memberId: winner.id, isTrial });
    },
    [
      activeMonthKey,
      activeRound,
      activeRoundWinnersCount,
      currentLot.roundTargets,
      currentLot.winners.length,
      monthLabel,
      updateCurrentLot,
    ]
  );

  const handleRemoveAndContinue = useCallback(
    (memberId: string) => {
      if (activeWinnerModal?.isTrial) {
        setActiveWinnerModal(null);
        return;
      }
      if (!memberId.startsWith('present-token-')) {
        updateCurrentLot((lot) => ({
          ...lot,
          members: lot.members.map((m) =>
            m.id === memberId ? { ...m, excludedManually: true } : m
          ),
        }));
      }
      setActiveWinnerModal(null);
    },
    [activeWinnerModal?.isTrial, updateCurrentLot]
  );

  const handleDeleteLastDraw = useCallback(() => {
    updateCurrentLot((lot) => {
      if (lot.winners.length === 0) return lot;
      const [removedWinner, ...remainingWinners] = lot.winners;
      return {
        ...lot,
        winners: remainingWinners,
        members: lot.members.map((m) =>
          m.chitNo === removedWinner.chitNo && m.name === removedWinner.name
            ? { ...m, excludedManually: false }
            : m
        ),
      };
    });
    setActiveWinnerModal(null);
  }, [updateCurrentLot]);

  const handleBackgroundBatchImport = useCallback(
    (importedMembers: ChitMember[], fileName: string) => {
      if (batchTimerRef.current !== null) {
        window.clearTimeout(batchTimerRef.current);
      }

      const total = importedMembers.length;
      if (total <= 250) {
        updateCurrentLot((lot) => ({
          ...lot,
          members: importedMembers,
          sourceFileName: fileName,
        }));
        setAllotmentProgress(null);
        return;
      }

      const CHUNK_SIZE = 200;
      let cursor = 0;
      const accumulated: ChitMember[] = [];

      setAllotmentProgress({ processed: 0, total, fileName });

      const processNextChunk = () => {
        const end = Math.min(cursor + CHUNK_SIZE, total);
        for (let i = cursor; i < end; i++) {
          accumulated.push(importedMembers[i]);
        }
        cursor = end;

        setAllotmentProgress({ processed: cursor, total, fileName });

        if (cursor < total) {
          batchTimerRef.current = window.setTimeout(processNextChunk, 24);
        } else {
          updateCurrentLot((lot) => ({
            ...lot,
            members: accumulated,
            sourceFileName: fileName,
          }));
          batchTimerRef.current = window.setTimeout(() => {
            setAllotmentProgress(null);
          }, 900);
        }
      };

      batchTimerRef.current = window.setTimeout(processNextChunk, 20);
    },
    [updateCurrentLot]
  );

  useEffect(() => {
    return () => {
      if (batchTimerRef.current !== null) window.clearTimeout(batchTimerRef.current);
    };
  }, []);

  const handleToggleMemberPaidLive = useCallback(
    (memberId: string, nextPaid: boolean) => {
      updateCurrentLot((lot) => {
        const wonChitNos = new Set(
          lot.winners
            .filter((w) => w.prizeCategory !== 'consolation_present')
            .map((w) => w.chitNo.trim().toLowerCase())
        );
        return {
          ...lot,
          members: lot.members.map((m) => {
            if (m.id !== memberId) return m;
            const alreadyWon = wonChitNos.has(m.chitNo.trim().toLowerCase());
            return {
              ...m,
              paid: nextPaid,
              rawStatus: nextPaid ? 'Paid' : 'Unpaid',
              excludedManually: alreadyWon ? true : nextPaid ? false : m.excludedManually,
            };
          }),
        };
      });
    },
    [updateCurrentLot]
  );

  const handleUpsertMemberLive = useCallback(
    (incoming: ChitMember): { updatedExisting: boolean; member: ChitMember } => {
      const normalizedNo = incoming.chitNo.trim().toLowerCase();
      let updatedExisting = false;
      let savedMember = incoming;

      updateCurrentLot((lot) => {
        const wonChitNos = new Set(
          lot.winners
            .filter((w) => w.prizeCategory !== 'consolation_present')
            .map((w) => w.chitNo.trim().toLowerCase())
        );
        const alreadyWon = wonChitNos.has(normalizedNo);
        const existingIdx = lot.members.findIndex(
          (m) => m.chitNo.trim().toLowerCase() === normalizedNo
        );
        if (existingIdx !== -1) {
          updatedExisting = true;
          const existing = lot.members[existingIdx];
          savedMember = {
            ...existing,
            name: incoming.name || existing.name,
            paid: incoming.paid,
            present: incoming.present || existing.present,
            rawStatus: incoming.paid ? 'Paid' : 'Unpaid',
            excludedManually: alreadyWon ? true : incoming.paid ? false : existing.excludedManually,
          };
          const next = lot.members.slice();
          next[existingIdx] = savedMember;
          return { ...lot, members: next };
        }
        return {
          ...lot,
          members: [incoming, ...lot.members],
        };
      });

      return { updatedExisting, member: savedMember };
    },
    [updateCurrentLot]
  );

  const handleSaveAdminChanges = useCallback(
    (payload: {
      config: ChitConfig;
      roundTargets: RoundTargets;
      members: ChitMember[];
      uploadedFileName?: string;
    }) => {
      setConfig(payload.config);
      updateCurrentLot((lot) => ({
        ...lot,
        roundTargets: normalizeLotTargets(payload.roundTargets),
      }));

      if (payload.uploadedFileName) {
        handleBackgroundBatchImport(payload.members, payload.uploadedFileName);
      } else {
        updateCurrentLot((lot) => ({
          ...lot,
          members: payload.members,
        }));
      }
    },
    [handleBackgroundBatchImport, updateCurrentLot]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-slate-900">
      {/* Compact Top Bar (48px) */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1580px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-6">
          <a
            href="#draw-stage"
            className="font-display text-sm sm:text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 truncate max-w-[230px] sm:max-w-none"
          >
            Chakkaravarthy · Maharaaja · Prince Finance
          </a>

          <nav className="hidden lg:flex items-center gap-6 text-xs font-semibold text-slate-600">
            <a
              href="#round-boxes"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Draw Rounds
            </a>
            <a
              href="#draw-stage"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Spinning Wheel
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsDisplayModalOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Display
            </button>
            <button
              type="button"
              onClick={() => setIsPreviewScreenOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Monitor className="w-3.5 h-3.5 text-amber-400" />
              Preview Screen
            </button>
            <button
              type="button"
              onClick={() =>
                setConfig((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
              }
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              aria-label={config.soundEnabled ? 'Mute sound' : 'Enable sound'}
            >
              {config.soundEnabled ? (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-emerald-700" />
                  <span className="hidden sm:inline">Sound On</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                  <span className="hidden sm:inline">Muted</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Non-Blocking Background Allotment Progress Banner */}
      {allotmentProgress && (
        <div className="bg-emerald-900 text-white border-b border-emerald-800 shrink-0">
          <div className="max-w-[1580px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 font-medium tabular-nums">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300" />
              <span>
                Allotting numbers… {allotmentProgress.processed.toLocaleString()}/
                {allotmentProgress.total.toLocaleString()} completed ({allotmentProgress.fileName})
              </span>
            </div>
            <div className="w-44 h-1.5 bg-emerald-950 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-400 transition-all duration-150"
                style={{
                  width: `${Math.round(
                    (allotmentProgress.processed / Math.max(1, allotmentProgress.total)) * 100
                  )}%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Main Workspace: Company Details + 3 Round Boxes + Bigger Full-View Spinning Wheel */}
      <main className="flex-1 max-w-[1580px] w-full mx-auto px-4 sm:px-6 py-4 flex flex-col xl:flex-row items-start gap-4">
        <div className="flex-1 min-w-0 w-full space-y-4">
        {/* Company Details & 3 Round Boxes */}
        <section
          id="round-boxes"
          className="bg-white border border-slate-200 rounded-2xl px-4 sm:px-5 py-3.5 shadow-xs space-y-3"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h1 className="font-display text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                {config.chitGroupName}
              </h1>
              <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                <span className="font-semibold text-slate-700">{monthLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-emerald-700">
                  {indexedPools.paidEligible.length} Paid Eligible
                </span>
                <span aria-hidden="true">·</span>
                <span>{indexedPools.counts.all} Total</span>
              </div>
            </div>

            <div className="text-xs text-slate-500 tabular-nums">
              <span>Prize winners: <strong className="text-slate-900">{summaryCounts.prizeCount}</strong></span>
              <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
              <span>Non-comers: <strong className="text-slate-900">{summaryCounts.nonComerCount}</strong></span>
              <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
              <span>Present: <strong className="text-slate-900">{summaryCounts.presentCount}</strong></span>
              <span aria-hidden="true" className="mx-1.5 text-slate-300">·</span>
              <span className="font-semibold text-emerald-800">Total: {summaryCounts.totalCount}</span>
            </div>
          </div>

          {/* 3 Compact Round Boxes */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1.5 border-t border-slate-100">
            {(
              [
                {
                  key: 'prize' as DrawRoundType,
                  count: summaryCounts.prizeCount,
                  target: currentLot.roundTargets.prize,
                  poolSize: indexedPools.paidEligible.length,
                  hint: '40 3D Bubbles · Paid RD Nos',
                },
                {
                  key: 'consolation_non_comers' as DrawRoundType,
                  count: summaryCounts.nonComerCount,
                  target: currentLot.roundTargets.consolation_non_comers,
                  poolSize: indexedPools.nonComersEligible.length,
                  hint: '40 3D Bubbles · Not Present Paid',
                },
                {
                  key: 'consolation_present' as DrawRoundType,
                  count: summaryCounts.presentCount,
                  target: currentLot.roundTargets.consolation_present,
                  poolSize: presentWheelTokens.length,
                  hint: `Big Wheel · 1 to ${presentWheelLimit}`,
                },
              ]
            ).map((r) => {
              const selected = activeRound === r.key;
              return (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => setActiveRound(r.key)}
                  className={`px-3 py-2 rounded-xl border text-left transition-all ${
                    selected
                      ? r.key === 'consolation_present'
                        ? 'bg-amber-50/70 border-amber-500 ring-2 ring-amber-400/25'
                        : 'bg-emerald-50/70 border-emerald-600 ring-2 ring-emerald-500/20'
                      : 'bg-slate-50/60 border-slate-200 hover:bg-slate-100/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-xs font-bold text-slate-900 truncate">
                      {ROUND_META[r.key].shortLabel}
                    </span>
                    <span className="font-mono text-xs font-bold text-emerald-800 tabular-nums shrink-0">
                      {r.count}/{r.target}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums truncate">
                    {r.hint} · {r.poolSize} available
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Spinning Wheel Stage (Fills remaining height cleanly so zero scroll is needed) */}
        <section id="draw-stage" className="flex-1 min-h-0">
          {!isPreviewScreenOpen && (
            <DrawSpinnerStage
              key={activeRound === 'consolation_present' ? 'present-big-wheel' : 'bubble-wheel'}
              roundType={activeRound}
              roundTitle={ROUND_META[activeRound].title}
              eligiblePool={activeRoundPool}
              presentWheelLimit={presentWheelLimit}
              roundTarget={activeRoundTarget}
              roundWinnersCount={activeRoundWinnersCount}
              isRoundComplete={isActiveRoundComplete}
              lastWinner={currentLot.winners[0] || null}
              recentRoundWinners={recentRoundWinners}
              onDeleteLastDraw={handleDeleteLastDraw}
              nextRoundLabel={
                activeRound === 'prize'
                  ? 'Consolation — Non-Comers'
                  : activeRound === 'consolation_non_comers'
                  ? 'Consolation — Present Members'
                  : undefined
              }
              onNextRound={() => {
                if (activeRound === 'prize') setActiveRound('consolation_non_comers');
                else if (activeRound === 'consolation_non_comers') setActiveRound('consolation_present');
              }}
              onSpinEnd={handleSpinEnd}
              actionsRef={spinnerActionsRef}
              onActivityChange={setStageActivity}
            />
          )}
        </section>
        </div>

        {/* Top-Right Corner Quick Controls: Trial Shuffle & Quick Shuffle */}
        <aside
          aria-label="Quick shuffle controls"
          className="w-full xl:w-[196px] shrink-0 xl:sticky xl:top-[72px] grid grid-cols-2 xl:grid-cols-1 gap-2.5"
        >
          <button
            type="button"
            disabled={
              stageActivity.isSpinning ||
              stageActivity.isHoldShuffling ||
              activeRoundPool.length === 0
            }
            onClick={() => spinnerActionsRef.current?.trialShuffle()}
            className="min-h-[60px] px-4 py-3 rounded-2xl border border-sky-300 bg-sky-50 hover:bg-sky-100 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed text-sky-900 font-display font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-xs transition-all whitespace-nowrap cursor-pointer"
          >
            <FlaskConical className="w-4 h-4 text-sky-700 shrink-0" />
            <span>
              {stageActivity.isTrialSpin && stageActivity.isSpinning
                ? 'Running Trial...'
                : 'Trial Shuffle'}
            </span>
          </button>

          <button
            type="button"
            disabled={
              isActiveRoundComplete ||
              activeRoundPool.length === 0 ||
              stageActivity.isSpinning ||
              stageActivity.isHoldShuffling
            }
            onClick={() => spinnerActionsRef.current?.quickShuffle()}
            className="min-h-[64px] px-4 py-3 rounded-2xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-display font-extrabold text-sm inline-flex items-center justify-center gap-2 shadow-md transition-all whitespace-nowrap cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current shrink-0" />
            <span>
              {stageActivity.isSpinning && !stageActivity.isTrialSpin
                ? 'Shuffling...'
                : 'Quick Shuffle'}
            </span>
          </button>
        </aside>
      </main>

      {/* Compact Footer with Clickable Finance Group Logo -> Admin Panel */}
      <footer className="bg-white border-t border-slate-200 shrink-0">
        <div className="max-w-[1580px] mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setIsAdminModalOpen(true)}
            className="group rounded-xl p-1 -ml-1 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            aria-label="Chakkaravarthy Finance, Maharaaja Finance, Prince Finance — Open Admin Panel"
            title="Open Admin Panel"
          >
            <PanasunaLogo size="sm" />
          </button>

          <div className="text-xs text-slate-500 text-right hidden sm:block">
            <span>Only Paid members are eligible for draw rounds</span>
            <span aria-hidden="true" className="mx-2 text-slate-300">·</span>
            <span>{monthLabel}</span>
          </div>
        </div>
      </footer>

      {/* Larger Winner Display (Shows only Month & Paid Status after result) */}
      <WinnerModal
        winnerRecord={activeWinnerModal?.record || null}
        winnerMemberId={activeWinnerModal?.memberId || null}
        isTrial={Boolean(activeWinnerModal?.isTrial)}
        onRemoveAndContinue={handleRemoveAndContinue}
      />

      {/* Customer Preview Screen Modal */}
      <CustomerPreviewModal
        isOpen={isPreviewScreenOpen}
        onClose={() => setIsPreviewScreenOpen(false)}
        monthLabel={monthLabel}
        allMembers={currentLot.members}
        winners={currentLot.winners}
        roundTargets={currentLot.roundTargets}
        activeRound={activeRound}
        roundTitle={ROUND_META[activeRound].title}
        eligiblePool={activeRoundPool}
        presentWheelLimit={presentWheelLimit}
        roundTarget={activeRoundTarget}
        roundWinnersCount={activeRoundWinnersCount}
        isRoundComplete={isActiveRoundComplete}
        lastWinner={currentLot.winners[0] || null}
        recentRoundWinners={recentRoundWinners}
        onDeleteLastDraw={handleDeleteLastDraw}
        onSelectRound={setActiveRound}
        nextRoundLabel={
          activeRound === 'prize'
            ? 'Consolation — Non-Comers'
            : activeRound === 'consolation_non_comers'
            ? 'Consolation — Present Members'
            : undefined
        }
        onNextRound={() => {
          if (activeRound === 'prize') setActiveRound('consolation_non_comers');
          else if (activeRound === 'consolation_non_comers') setActiveRound('consolation_present');
        }}
        onSpinEnd={handleSpinEnd}
        counts={indexedPools.counts}
        eligibleCounts={{
          paidEligible: indexedPools.paidEligible.length,
          nonComersEligible: indexedPools.nonComersEligible.length,
          presentEligible: presentWheelTokens.length,
        }}
      />

      {/* Paid Numbers Display Modal (Read-only single-screen verification view) */}
      <PaidNumbersDisplayModal
        isOpen={isDisplayModalOpen}
        onClose={() => setIsDisplayModalOpen(false)}
        monthLabel={monthLabel}
        companyName={config.chitGroupName}
        allMembers={currentLot.members}
      />

      {/* Admin Panel Modal (Pcpl / Pcpl@123) — Houses ALL Admin Operations + Save */}
      <AdminPanelModal
        isOpen={isAdminModalOpen}
        isAuthenticated={isAdminAuthenticated}
        onAuthenticate={() => setIsAdminAuthenticated(true)}
        onLogout={() => {
          setIsExcelModalOpen(false);
          setIsAdminAuthenticated(false);
        }}
        onClose={() => setIsAdminModalOpen(false)}
        config={config}
        activeMonthKey={activeMonthKey}
        onChangeMonthKey={setActiveMonthKey}
        monthLabel={monthLabel}
        roundTargets={currentLot.roundTargets}
        allMembers={currentLot.members}
        winners={currentLot.winners}
        stagedExcelBatch={stagedExcelBatch}
        onClearStagedExcel={() => setStagedExcelBatch(null)}
        onOpenExcelUpload={() => setIsExcelModalOpen(true)}
        onResetToSampleDraft={() => DEFAULT_MEMBERS}
        onSaveAdminChanges={handleSaveAdminChanges}
        onToggleMemberPaidLive={handleToggleMemberPaidLive}
        onUpsertMemberLive={handleUpsertMemberLive}
        onDeleteLastDraw={handleDeleteLastDraw}
      />

      {/* Excel Upload Modal (Stages file into Admin Panel; requires explicit Save to update wheel) */}
      {isAdminAuthenticated && (
        <ExcelUploadModal
          isOpen={isExcelModalOpen}
          onClose={() => setIsExcelModalOpen(false)}
          onImportMembers={(imported, fileName) => {
            setStagedExcelBatch({ members: imported, fileName });
            setIsExcelModalOpen(false);
          }}
        />
      )}
    </div>
  );
}
