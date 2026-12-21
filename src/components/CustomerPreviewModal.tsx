import React, { useState } from 'react';
import { Monitor, Trophy, Users, X } from 'lucide-react';
import type { ChitMember, DrawRoundType, DrawWinner, RoundTargets } from '../types/chit';
import { getRoundSummaryCounts } from '../utils/excelParser';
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
  counts,
  eligibleCounts,
}) => {
  const [tab, setTab] = useState<'overview' | 'bubbles'>('overview');

  if (!isOpen) return null;

  const summaryCounts = getRoundSummaryCounts(winners, roundTargets);

  const rounds = [
    {
      key: 'prize' as DrawRoundType,
      title: '1. Prize Winner',
      count: summaryCounts.prizeCount,
      target: roundTargets.prize,
      available: eligibleCounts.paidEligible,
      hint: 'Eligible paid members',
    },
    {
      key: 'consolation_non_comers' as DrawRoundType,
      title: '2. Consolation — Non-Comers',
      count: summaryCounts.nonComerCount,
      target: roundTargets.consolation_non_comers,
      available: eligibleCounts.nonComersEligible,
      hint: 'Paid & Not Present',
    },
    {
      key: 'consolation_present' as DrawRoundType,
      title: '3. Consolation — Present (Max 100)',
      count: summaryCounts.presentCount,
      target: roundTargets.consolation_present,
      available: Math.max(0, (roundTargets.presentWheelLimit || 50) - summaryCounts.presentCount),
      hint: `Present Wheel: 1 to ${roundTargets.presentWheelLimit || 50}`,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="customer-preview-title"
    >
      <div className="bg-[#F6F7F9] border border-slate-200 rounded-2xl max-w-6xl w-full max-h-[94vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Preview Header */}
        <div className="bg-white px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <PanasunaLogo size="md" />
            <div className="hidden sm:block h-7 w-px bg-slate-200" />
            <div className="hidden sm:flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
              <Monitor className="w-4 h-4" />
              <span id="customer-preview-title">Customer Preview Screen</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setTab('overview')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                  tab === 'overview'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Trophy className="w-3.5 h-3.5 text-amber-600" />
                Summary &amp; Winners ({winners.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('bubbles')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                  tab === 'bubbles'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-emerald-700" />
                Number Bubbles ({counts.paid} Paid)
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
              aria-label="Close Preview Screen"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Preview Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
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
                <span>Prize winners: <strong className="text-slate-900">{summaryCounts.prizeCount}</strong></span>
                <span aria-hidden="true" className="mx-2 text-slate-300">·</span>
                <span>Non-comers: <strong className="text-slate-900">{summaryCounts.nonComerCount}</strong></span>
                <span aria-hidden="true" className="mx-2 text-slate-300">·</span>
                <span>Present: <strong className="text-slate-900">{summaryCounts.presentCount}</strong></span>
                <span aria-hidden="true" className="mx-2 text-slate-300">·</span>
                <span className="font-semibold text-emerald-800">Total: {summaryCounts.totalCount}</span>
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
                    Spin the wheel on the main screen to announce winners.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto max-h-[380px]">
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
      </div>
    </div>
  );
};
