import React from 'react';
import { Download, FileSpreadsheet, FileText, Trophy } from 'lucide-react';
import type { DrawWinner, RoundTargets } from '../types/chit';
import {
  exportMonthlyReportCsv,
  exportMonthlyReportExcel,
  exportMonthlyReportPdf,
  getRoundSummaryCounts,
} from '../utils/excelParser';

interface MonthlyReportPanelProps {
  winners: DrawWinner[];
  monthLabel: string;
  targets: RoundTargets;
}

export const MonthlyReportPanel: React.FC<MonthlyReportPanelProps> = ({
  winners,
  monthLabel,
  targets,
}) => {
  const counts = getRoundSummaryCounts(winners, targets);

  return (
    <section
      id="monthly-report"
      className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs"
    >
      {/* Report Header & Exports */}
      <div className="p-5 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Monthly Winners Report · {monthLabel}
          </h2>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 mt-1.5 tabular-nums">
            <span>
              Prize winners: <strong className="text-slate-900">{counts.prizeCount}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Consolation — non-comers: <strong className="text-slate-900">{counts.nonComerCount}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span>
              Consolation — present members: <strong className="text-slate-900">{counts.presentCount}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="font-semibold text-emerald-800">
              Total winners: {counts.totalCount}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={winners.length === 0}
            onClick={() => exportMonthlyReportExcel(winners, monthLabel, targets)}
            className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            disabled={winners.length === 0}
            onClick={() => exportMonthlyReportCsv(winners, monthLabel)}
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={winners.length === 0}
            onClick={() => exportMonthlyReportPdf(winners, monthLabel, targets)}
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-rose-700" />
            Export PDF
          </button>
        </div>
      </div>

      {/* Report Table */}
      {winners.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 px-4 text-center text-slate-500">
          <Trophy className="w-8 h-8 text-slate-300 mb-2" />
          <p className="text-sm font-semibold text-slate-700">
            No winners recorded for {monthLabel} yet
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md">
            Run any of the three draw rounds above using Hold to Shuffle or the Strike Bar. All results are saved automatically under {monthLabel}.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto max-h-[380px]">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Month / Lot Date</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Member Number</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Member Name</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Paid Status</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Present / Non-Present</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Prize Category</th>
                <th className="py-3 px-4 font-semibold whitespace-nowrap">Round Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {winners.map((w) => (
                <tr key={w.id} className="hover:bg-slate-50/80">
                  <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap tabular-nums">
                    {w.monthLabel}
                  </td>
                  <td className="py-2.5 px-4 font-mono font-bold text-slate-900 whitespace-nowrap tabular-nums">
                    {w.chitNo}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-slate-800 whitespace-nowrap">
                    {w.name}
                  </td>
                  <td className="py-2.5 px-4 text-emerald-700 font-semibold whitespace-nowrap">
                    {w.paid ? 'Paid' : 'Not Paid'}
                  </td>
                  <td className="py-2.5 px-4 text-slate-700 whitespace-nowrap">
                    {w.present ? 'Present' : 'Not Present'}
                  </td>
                  <td className="py-2.5 px-4 font-semibold text-slate-800 whitespace-nowrap">
                    {w.prizeCategoryLabel}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap tabular-nums">
                    {w.roundResult}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
