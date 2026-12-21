import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, Award, FlaskConical } from 'lucide-react';
import type { DrawWinner } from '../types/chit';
import { soundEngine } from '../utils/sound';

interface WinnerModalProps {
  winnerRecord: DrawWinner | null;
  onRemoveAndContinue: (chitMemberId: string) => void;
  winnerMemberId: string | null;
  isTrial?: boolean;
}

export const WinnerModal: React.FC<WinnerModalProps> = ({
  winnerRecord,
  winnerMemberId,
  onRemoveAndContinue,
  isTrial = false,
}) => {
  useEffect(() => {
    if (!winnerRecord) return;

    if (isTrial) {
      soundEngine.playTrialChime();
      return;
    }

    soundEngine.playWinnerFanfare();

    try {
      confetti({
        particleCount: 120,
        spread: 85,
        origin: { y: 0.55 },
        colors: ['#10B981', '#F59E0B', '#FFFFFF', '#047857', '#FBBF24'],
      });
      const t1 = setTimeout(() => {
        confetti({
          particleCount: 70,
          angle: 60,
          spread: 60,
          origin: { x: 0.08, y: 0.65 },
        });
        confetti({
          particleCount: 70,
          angle: 120,
          spread: 60,
          origin: { x: 0.92, y: 0.65 },
        });
      }, 240);
      return () => clearTimeout(t1);
    } catch {
      // ignore confetti errors
    }
  }, [winnerRecord, isTrial]);

  return (
    <AnimatePresence>
      {winnerRecord && winnerMemberId && (
        <motion.div
          key={winnerRecord.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/92 backdrop-blur-md p-4 sm:p-8 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="winner-dialog-title"
        >
          {/* Big Screen Theater Container */}
          <motion.div
            initial={{ scale: 0.88, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.94, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className={`relative max-w-4xl w-full rounded-3xl border text-white shadow-2xl overflow-hidden ${
              isTrial
                ? 'border-sky-400/45 bg-linear-to-b from-slate-900 via-slate-900 to-sky-950'
                : 'border-emerald-500/35 bg-linear-to-b from-slate-900 via-slate-900 to-emerald-950'
            }`}
          >
            {/* Spotlight Glow */}
            <div
              className="pointer-events-none absolute -top-28 left-1/2 -translate-x-1/2 w-[540px] h-[340px] rounded-full opacity-40 blur-3xl"
              style={{
                background: isTrial
                  ? 'radial-gradient(circle, rgba(56,189,248,0.65) 0%, rgba(99,102,241,0.28) 55%, transparent 100%)'
                  : 'radial-gradient(circle, rgba(16,185,129,0.7) 0%, rgba(245,158,11,0.3) 55%, transparent 100%)',
              }}
            />

            {/* Top Brand Strip */}
            <div className="relative flex flex-wrap items-center justify-between gap-2 px-6 sm:px-10 py-5 border-b border-white/10">
              <div className="flex items-center gap-3">
                {isTrial ? (
                  <FlaskConical className="w-6 h-6 text-sky-400 shrink-0" />
                ) : (
                  <Award className="w-6 h-6 text-amber-400 shrink-0" />
                )}
                <div>
                  <div
                    className={`text-xs sm:text-sm font-semibold ${
                      isTrial ? 'text-sky-300' : 'text-emerald-300'
                    }`}
                  >
                    {isTrial
                      ? 'TRIAL SHUFFLE — Practice Draw (Not Saved · Not Counted)'
                      : 'Chakkaravarthy Finance · Maharaaja Finance · Prince Finance'}
                  </div>
                  <h2 id="winner-dialog-title" className="font-display text-base sm:text-lg font-bold text-white">
                    {isTrial ? `${winnerRecord.prizeCategoryLabel} (Trial)` : winnerRecord.prizeCategoryLabel}
                  </h2>
                </div>
              </div>
              {isTrial && (
                <span className="text-xs font-bold tracking-wide text-sky-200 border border-sky-400/40 px-3 py-1 rounded-lg">
                  Trial Only
                </span>
              )}
            </div>

            {/* Big Projector-Ready Winner Stage */}
            <div className="relative px-6 sm:px-12 py-10 sm:py-14 text-center flex flex-col items-center">
              {/* RD / Chit Number popping big from small */}
              <div
                className={`text-xs sm:text-sm font-semibold tracking-wide mb-2 ${
                  isTrial ? 'text-sky-300' : 'text-amber-300'
                }`}
              >
                {isTrial ? 'Trial RD / Chit Number' : 'Chit / RD Number'}
              </div>
              <motion.div
                initial={{ scale: 0.08, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{
                  type: 'spring',
                  stiffness: 230,
                  damping: 14,
                  mass: 0.9,
                  delay: 0.08,
                }}
                className={`font-mono font-extrabold text-6xl sm:text-8xl md:text-9xl tracking-tight tabular-nums leading-none ${
                  isTrial
                    ? 'text-sky-300 drop-shadow-[0_12px_35px_rgba(56,189,248,0.35)]'
                    : 'text-amber-400 drop-shadow-[0_12px_35px_rgba(245,158,11,0.35)]'
                }`}
              >
                {winnerRecord.chitNo}
              </motion.div>

              {/* Very Large Member Name Display */}
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.24, duration: 0.32 }}
                className="mt-6 w-full"
              >
                <div
                  className={`text-xs sm:text-sm font-medium mb-1 ${
                    isTrial ? 'text-sky-300' : 'text-emerald-300'
                  }`}
                >
                  {isTrial ? 'Sample Member Name' : 'Winner Name'}
                </div>
                <div className="font-display text-4xl sm:text-6xl md:text-7xl font-extrabold text-white tracking-tight text-balance leading-tight">
                  {winnerRecord.name}
                </div>
              </motion.div>

              {/* Show ONLY Month and Paid Status after result */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.36, duration: 0.25 }}
                className="flex flex-wrap items-center justify-center gap-4 text-sm sm:text-base text-slate-200 mt-6 tabular-nums"
              >
                <span>
                  Month: <strong className="text-white">{winnerRecord.monthLabel}</strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span>
                  Paid Status:{' '}
                  <strong className={winnerRecord.paid ? 'text-emerald-300' : 'text-rose-300'}>
                    {winnerRecord.paid ? 'Paid' : 'Not Paid'}
                  </strong>
                </span>
              </motion.div>

              {isTrial && (
                <p className="mt-3 text-xs sm:text-sm text-sky-200/90">
                  This member was NOT removed and this result is NOT saved to the auction report.
                </p>
              )}

              {/* Remove & Continue / Close Trial */}
              <div className="mt-10 w-full max-w-sm">
                <button
                  type="button"
                  onClick={() => onRemoveAndContinue(winnerMemberId)}
                  className={`w-full py-4 px-6 rounded-2xl text-white font-display font-bold text-base sm:text-lg inline-flex items-center justify-center gap-2.5 transition-colors shadow-xl whitespace-nowrap ${
                    isTrial
                      ? 'bg-sky-600 hover:bg-sky-500'
                      : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  <span>{isTrial ? 'Close Trial & Return' : 'Remove & Continue'}</span>
                  <ArrowRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
