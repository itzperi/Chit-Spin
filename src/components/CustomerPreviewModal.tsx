import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Disc,
  Maximize2,
  Minimize2,
  Monitor,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { ChitMember, DrawRoundType, DrawWinner, RoundTargets } from '../types/chit';
import { getRoundSummaryCounts } from '../utils/excelParser';
import { DrawSpinnerStage, type SpinResultStats } from './DrawSpinnerStage';
import { MemberBubbleGrid } from './MemberBubbleGrid';
import { PanasunaLogo } from './PanasunaLogo';

interface CustomerPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  monthLabel: string;
  allMembers: ChitMember[];
  winners: DrawWinner[];
  roundTargets: RoundTargets;
  activeRound: DrawRoundType;
  roundTitle: string;
  eligiblePool: ChitMember[];
  presentWheelLimit: number;
  roundTarget: number;
  roundWinnersCount: number;
  isRoundComplete: boolean;
  lastWinner: DrawWinner | null;
  recentRoundWinners: DrawWinner[];
  onDeleteLastDraw: () => void;
  onSelectRound: (round: DrawRoundType) => void;
  nextRoundLabel?: string;
  onNextRound?: () => void;
  onSpinEnd: (winner: ChitMember, stats: SpinResultStats) => void;
  counts: {
    all: number;
    paid: number;
    notPaid: number;
    present: number;
    notPresent: number;
  };
  eligibleCounts: {
    paidEligible: number;
    nonComersEligible: number;
    presentEligible: number;
  };
}

export const CustomerPreviewModal: React.FC<CustomerPreviewModalProps> = ({
  isOpen,
  onClose,
  monthLabel,
  allMembers,
  winners,
  roundTargets,
  activeRound,
  roundTitle,
  eligiblePool,
  presentWheelLimit,
  roundTarget,
  roundWinnersCount,
  isRoundComplete,
  lastWinner,
  recentRoundWinners,
  onDeleteLastDraw,
  onSelectRound,
  nextRoundLabel,
  onNextRound,
  onSpinEnd,
  counts,
  eligibleCounts,
}) => {
  const [tab, setTab] = useState<'wheel' | 'overview' | 'bubbles'>('wheel');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Always land on the full-screen wheel when Preview Screen opens
  useEffect(() => {
    if (isOpen) {
      setTab('wheel');
      setFullscreenError(null);
    }
  }, [isOpen]);

  // Track browser fullscreen state safely
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const exitFullscreenIfActive = useCallback(async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore
      }
    }
  }, []);

  const handleClose = useCallback(async () => {
    await exitFullscreenIfActive();
    onClose();
  }, [exitFullscreenIfActive, onClose]);

  const handleToggleFullscreen = useCallback(async () => {
    setFullscreenError(null);
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else {
        setFullscreenError('Full screen is not supported in this browser window.');
      }
    } catch {
      setFullscreenError('Use your browser full-screen key (F11) if blocked here.');
    }
  }, []);

  if (!isOpen) return null;

  const summaryCounts = getRoundSummaryCounts(winners, roundTargets);

  const rounds = [
    {
      key: 'prize' as DrawRoundType,
      title: '1. Prize Winner',
      shortTitle: '1. Prize',
      count: summaryCounts.prizeCount,
      target: roundTargets.prize,
      available: eligibleCounts.paidEligible,
      hint: 'Eligible paid members',
    },
    {
      key: 'consolation_non_comers' as DrawRoundType,
      title: '2. Consolation — Non-Comers',
      shortTitle: '2. Non-Comers',
      count: summaryCounts.nonComerCount,
      target: roundTargets.consolation_non_comers,
      available: eligibleCounts.nonComersEligible,
      hint: 'Paid & Not Present',
    },
    {
      key: 'consolation_present' as DrawRoundType,
      title: '3. Consolation — Present (Max 100)',
      shortTitle: '3. Present',
      count: summaryCounts.presentCount,
      target: roundTargets.consolation_present,
      available: Math.max(0, (roundTargets.presentWheelLimit || 50) - summaryCounts.presentCount),
      hint: `Present Wheel: 1 to ${roundTargets.presentWheelLimit || 50}`,
    },
  ];

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 flex flex-col bg-[#F6F7F9] text-slate-900 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-preview-title"
    >
      {/* Compact Full-Viewport Preview Header */}
      <div
        className={`bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0 ${
          tab === 'wheel' ? 'px-3 sm:px-5 py-1.5' : 'px-4 sm:px-6 py-2.5'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <PanasunaLogo size="sm" />
          <div className="hidden md:block h-6 w-px bg-slate-200" />
          <div className="hidden md:flex items-center gap-1.5 text-xs font-semibold text-emerald-800 whitespace-nowrap">
            <Monitor className="w-4 h-4" />
            <span id="customer-preview-title">Preview Screen</span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-600">{monthLabel}</span>
          </div>
        </div>

        {/* Round switcher quick pills on Wheel tab */}
        {tab === 'wheel' && (
          <div className="hidden lg:flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
            {rounds.map((r) => {
              const selected = activeRound === r.key;
              return (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => onSelectRound(r.key)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                    selected
                      ? r.key === 'consolation_present'
                        ? 'bg-amber-500 text-white shadow-xs'
                        : 'bg-emerald-700 text-white shadow-xs'
                      : 'text-slate-700 hover:bg-white'
                  }`}
                >
                  {r.shortTitle} ({r.count}/{r.target})
                </button>
              );
            })}
          </div>
        )}

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('wheel')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'wheel'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Disc className="w-3.5 h-3.5 text-emerald-700" />
              Wheel
            </button>
            <button
              type="button"
              onClick={() => setTab('overview')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'overview'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Trophy className="w-3.5 h-3.5 text-amber-600" />
              Winners ({winners.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('bubbles')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'bubbles'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5 text-emerald-700" />
              Bubbles ({counts.paid})
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
            aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Exit Full</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Full Screen</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Close Preview Screen"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {fullscreenError && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-1.5 text-xs text-amber-900 text-center shrink-0">
          {fullscreenError}
        </div>
      )}

      {/* Preview Body */}
      {tab === 'wheel' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Compact round switcher for smaller screens */}
          <div className="lg:hidden flex items-center justify-center gap-1.5 px-3 py-1.5 bg-white border-b border-slate-100 shrink-0 overflow-x-auto">
            {rounds.map((r) => {
              const selected = activeRound === r.key;
              return (
                <button
                  key={r.key}
                  type="button"
                  onClick={() => onSelectRound(r.key)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                    selected
                      ? r.key === 'consolation_present'
                        ? 'bg-amber-500 text-white shadow-xs'
                        : 'bg-emerald-700 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {r.shortTitle} ({r.count}/{r.target})
                </button>
              );
            })}
          </div>

          <DrawSpinnerStage
            key={
              activeRound === 'consolation_present'
                ? 'preview-present-big-wheel'
                : 'preview-bubble-wheel'
            }
            roundType={activeRound}
            roundTitle={roundTitle}
            eligiblePool={eligiblePool}
            presentWheelLimit={presentWheelLimit}
            roundTarget={roundTarget}
            roundWinnersCount={roundWinnersCount}
            isRoundComplete={isRoundComplete}
            lastWinner={lastWinner}
            recentRoundWinners={recentRoundWinners}
            onDeleteLastDraw={onDeleteLastDraw}
            nextRoundLabel={nextRoundLabel}
            onNextRound={onNextRound}
            onSpinEnd={onSpinEnd}
            previewFullScreen
          />
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 max-w-6xl w-full mx-auto">
          {/* Company & Lot Summary + 3 Round Boxes */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
                  Chakkaravarthy Finance · Maharaaja Finance · Prince Finance
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1 tabular-nums">
                  <span className="font-semibold text-slate-700">{monthLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-emerald-700">
                    {eligibleCounts.paidEligible} Paid Eligible
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{counts.all} Total Numbers</span>
                </div>
              </div>

              <div className="text-xs text-slate-600 tabular-nums">
                <span>
                  Prize winners:{' '}
                  <strong className="text-slate-900">{summaryCounts.prizeCount}</strong>
                </span>
                <span aria-hidden="true" className="mx-2 text-slate-300">
                  ·
                </span>
                <span>
                  Non-comers:{' '}
                  <strong className="text-slate-900">{summaryCounts.nonComerCount}</strong>
                </span>
                <span aria-hidden="true" className="mx-2 text-slate-300">
                  ·
                </span>
                <span>
                  Present:{' '}
                  <strong className="text-slate-900">{summaryCounts.presentCount}</strong>
                </span>
                <span aria-hidden="true" className="mx-2 text-slate-300">
                  ·
                </span>
                <span className="font-semibold text-emerald-800">
                  Total: {summaryCounts.totalCount}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
              {rounds.map((r) => {
                const isCurrent = activeRound === r.key;
                return (
                  <div
                    key={r.key}
                    className={`p-4 rounded-xl border ${
                      isCurrent
                        ? r.key === 'consolation_present'
                          ? 'bg-amber-50/70 border-amber-400'
                          : 'bg-emerald-50/70 border-emerald-500'
                        : 'bg-slate-50/60 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-slate-900">
                        {r.title}
                      </span>
                      <span className="font-mono text-sm font-bold text-emerald-800 tabular-nums">
                        {r.count}/{r.target}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1.5 tabular-nums">
                      {r.hint} · {r.available} available
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {tab === 'overview' ? (
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70">
                <h3 className="font-display text-base font-bold text-slate-900">
                  Selected Winners · {monthLabel}
                </h3>
              </div>

              {winners.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 px-4 text-center text-slate-500">
                  <Trophy className="w-8 h-8 text-slate-300 mb-2" />
                  <p className="text-sm font-semibold text-slate-700">
                    No winners drawn yet for {monthLabel}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Switch to the Wheel tab or spin on the main screen to announce winners.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[420px]">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
                      <tr>
                        <th className="py-3 px-4 font-semibold">Member No</th>
                        <th className="py-3 px-4 font-semibold">Member Name</th>
                        <th className="py-3 px-4 font-semibold">Month</th>
                        <th className="py-3 px-4 font-semibold">Paid Status</th>
                        <th className="py-3 px-4 font-semibold">Prize Category</th>
                        <th className="py-3 px-4 font-semibold">Round Result</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {winners.map((w) => (
                        <tr key={w.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono font-bold text-slate-900 tabular-nums">
                            {w.chitNo}
                          </td>
                          <td className="py-3 px-4 font-semibold text-slate-800">{w.name}</td>
                          <td className="py-3 px-4 text-slate-600 tabular-nums">{w.monthLabel}</td>
                          <td className="py-3 px-4 font-semibold text-emerald-700">
                            {w.paid ? 'Paid' : 'Not Paid'}
                          </td>
                          <td className="py-3 px-4 text-slate-700">{w.prizeCategoryLabel}</td>
                          <td className="py-3 px-4 font-mono text-slate-600 tabular-nums">
                            {w.roundResult}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : (
            <MemberBubbleGrid allMembers={allMembers} counts={counts} />
          )}
        </div>
      )}
    </div>
  );
};
