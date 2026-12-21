import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minimize2, Search, Users, X } from 'lucide-react';
import type { ChitMember } from '../types/chit';
import { PanasunaLogo } from './PanasunaLogo';

interface PaidNumbersDisplayModalProps {
  isOpen: boolean;
  onClose: () => void;
  monthLabel: string;
  companyName: string;
  allMembers: ChitMember[];
}

function parseNumericChitNo(chitNo: string): number {
  const digits = chitNo.replace(/[^0-9]/g, '');
  if (!digits) return Number.NaN;
  return Number.parseInt(digits, 10);
}

export const PaidNumbersDisplayModal: React.FC<PaidNumbersDisplayModalProps> = ({
  isOpen,
  onClose,
  monthLabel,
  companyName,
  allMembers,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const gridViewportRef = useRef<HTMLDivElement | null>(null);

  const [viewMode, setViewMode] = useState<'fit' | 'large'>('fit');
  const [searchQuery, setSearchQuery] = useState('');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({
    w: 1280,
    h: 640,
  });

  // Deduplicated, ascending-sorted list of ALL Paid subscriber numbers
  const paidMembers = useMemo(() => {
    const seen = new Set<string>();
    const unique: ChitMember[] = [];
    for (let i = 0; i < allMembers.length; i++) {
      const m = allMembers[i];
      if (!m.paid) continue;
      const key = m.chitNo.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      unique.push(m);
    }
    unique.sort((a, b) => {
      const numA = parseNumericChitNo(a.chitNo);
      const numB = parseNumericChitNo(b.chitNo);
      const validA = !Number.isNaN(numA);
      const validB = !Number.isNaN(numB);
      if (validA && validB) {
        if (numA !== numB) return numA - numB;
        return a.chitNo.localeCompare(b.chitNo);
      }
      if (validA) return -1;
      if (validB) return 1;
      return a.chitNo.localeCompare(b.chitNo);
    });
    return unique;
  }, [allMembers]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchingCount = useMemo(() => {
    if (!normalizedQuery) return 0;
    return paidMembers.filter(
      (m) =>
        m.chitNo.toLowerCase().includes(normalizedQuery) ||
        m.name.toLowerCase().includes(normalizedQuery)
    ).length;
  }, [paidMembers, normalizedQuery]);

  // Measure the available grid area so Fit Screen scales all 1,000–2,000+ numbers onto a single screen
  useEffect(() => {
    if (!isOpen) return;
    const el = gridViewportRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ w: rect.width, h: rect.height });
      }
    };

    updateSize();
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
    ro?.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, [isOpen, isFullscreen, viewMode]);

  // Track browser fullscreen state safely
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  // Close on Escape when not in native fullscreen
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else {
        setIsFullscreen((prev) => !prev);
      }
    } catch {
      // Fallback maximized layout if iframe blocks native Fullscreen API
      setIsFullscreen((prev) => !prev);
    }
  };

  // Compute balanced column count and readable font size for single-screen display
  const fitLayout = useMemo(() => {
    const count = Math.max(1, paidMembers.length);
    const padX = 16;
    const padY = 12;
    const availW = Math.max(280, viewportSize.w - padX * 2);
    const availH = Math.max(200, viewportSize.h - padY * 2);
    const gap = count > 900 ? 2 : count > 400 ? 3 : 5;

    // Pick cols so each cell keeps ~2.0–2.4 width:height ratio for 4-digit RD numbers
    const targetAspect = 2.15;
    let bestCols = Math.ceil(Math.sqrt((count * availW) / (availH * targetAspect)));
    bestCols = Math.max(4, Math.min(48, bestCols));

    const maxChars = paidMembers.reduce(
      (max, m) => Math.max(max, m.chitNo.length),
      3
    );
    const rows = Math.ceil(count / bestCols);
    const cellW = (availW - gap * (bestCols - 1)) / bestCols;
    const cellH = (availH - gap * (rows - 1)) / rows;

    const fontByH = cellH * 0.64;
    const fontByW = (cellW * 0.88) / Math.max(2.6, maxChars * 0.62);
    const computedFont = Math.floor(Math.min(fontByH, fontByW) * 10) / 10;

    // Keep readable minimum: if viewport is too small to fit 100% comfortably, allow smooth scroll
    const minReadable = 9;
    const needsScroll = computedFont < minReadable;
    const fontSize = needsScroll ? Math.max(11, Math.min(18, fontByW)) : Math.max(minReadable, Math.min(24, computedFont));

    return {
      cols: needsScroll ? Math.max(4, Math.floor(availW / 54)) : bestCols,
      rows,
      gap,
      fontSize,
      needsScroll,
    };
  }, [paidMembers, viewportSize.w, viewportSize.h]);

  if (!isOpen) return null;

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 flex flex-col bg-[#F6F7F9] text-slate-900 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="paid-numbers-display-title"
    >
      {/* Clean Display Header */}
      <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="hidden md:block shrink-0">
            <PanasunaLogo size="sm" />
          </div>
          <div className="hidden md:block h-7 w-px bg-slate-200 shrink-0" />
          <div className="min-w-0">
            <h1
              id="paid-numbers-display-title"
              className="font-display text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight leading-tight truncate"
            >
              Paid Numbers
            </h1>
            <p className="text-[11px] sm:text-xs text-slate-500 tabular-nums truncate">
              {companyName} · {monthLabel} ·{' '}
              <strong className="text-emerald-700 font-bold">
                {paidMembers.length.toLocaleString()} Total Paid
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Quick highlight search (never hides or omits any paid number) */}
          <div className="relative w-40 sm:w-52">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find number..."
              aria-label="Find and highlight a paid number"
              className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            />
          </div>

          {normalizedQuery && (
            <span className="text-xs font-semibold tabular-nums text-emerald-800 whitespace-nowrap">
              {matchingCount > 0 ? `${matchingCount} found` : 'Not in paid list'}
            </span>
          )}

          {/* Density Mode Toggle */}
          <div className="flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => setViewMode('fit')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'fit'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Fit Screen
            </button>
            <button
              type="button"
              onClick={() => setViewMode('large')}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'large'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Large Print
            </button>
          </div>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5 text-slate-600" />
                Exit Full Screen
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5 text-emerald-700" />
                Full Screen
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Close Paid Numbers Display"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Paid Numbers Grid */}
      <div
        ref={gridViewportRef}
        className={`flex-1 w-full px-3 sm:px-4 py-2 sm:py-3 ${
          viewMode === 'large' || fitLayout.needsScroll ? 'overflow-y-auto' : 'overflow-hidden'
        }`}
      >
        {paidMembers.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-slate-500">
            <Users className="w-10 h-10 text-slate-300 mb-2" />
            <p className="font-display text-base font-bold text-slate-700">
              No paid numbers available yet
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Mark subscribers as Paid or upload an Excel sheet in the Admin Panel.
            </p>
          </div>
        ) : viewMode === 'fit' ? (
          <div
            className="grid w-full"
            style={{
              height: fitLayout.needsScroll ? 'auto' : '100%',
              gridTemplateColumns: `repeat(${fitLayout.cols}, minmax(0, 1fr))`,
              gridTemplateRows: fitLayout.needsScroll
                ? undefined
                : `repeat(${fitLayout.rows}, minmax(0, 1fr))`,
              gap: `${fitLayout.gap}px`,
            }}
          >
            {paidMembers.map((m) => {
              const isMatch =
                normalizedQuery.length > 0 &&
                (m.chitNo.toLowerCase().includes(normalizedQuery) ||
                  m.name.toLowerCase().includes(normalizedQuery));
              const isDimmed = normalizedQuery.length > 0 && !isMatch;

              return (
                <div
                  key={m.id}
                  title={`#${m.chitNo} · ${m.name} · Paid`}
                  className={`flex items-center justify-center rounded border font-mono font-bold tabular-nums leading-none select-text transition-colors overflow-hidden ${
                    isMatch
                      ? 'bg-amber-400 border-amber-600 text-slate-950 ring-2 ring-amber-500/60 z-10'
                      : isDimmed
                      ? 'bg-white/60 border-slate-200/70 text-slate-400 opacity-45'
                      : 'bg-white border-emerald-200/85 text-slate-900'
                  }`}
                  style={{
                    fontSize: `${fitLayout.fontSize}px`,
                    minHeight: fitLayout.needsScroll ? '28px' : undefined,
                  }}
                >
                  {m.chitNo}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 xl:grid-cols-12 gap-2.5">
            {paidMembers.map((m) => {
              const isMatch =
                normalizedQuery.length > 0 &&
                (m.chitNo.toLowerCase().includes(normalizedQuery) ||
                  m.name.toLowerCase().includes(normalizedQuery));
              const isDimmed = normalizedQuery.length > 0 && !isMatch;

              return (
                <div
                  key={m.id}
                  title={`#${m.chitNo} · ${m.name} · Paid`}
                  className={`flex flex-col items-center justify-center py-2.5 px-2 rounded-xl border text-center transition-colors ${
                    isMatch
                      ? 'bg-amber-400 border-amber-600 text-slate-950 ring-2 ring-amber-500/60'
                      : isDimmed
                      ? 'bg-white/60 border-slate-200 text-slate-400 opacity-45'
                      : 'bg-white border-emerald-200 text-slate-900 shadow-xs'
                  }`}
                >
                  <span className="font-mono text-base sm:text-lg font-extrabold tabular-nums leading-tight">
                    {m.chitNo}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Slim Read-Only Footer */}
      <footer className="bg-white border-t border-slate-200 px-4 sm:px-6 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 shrink-0 tabular-nums">
        <span>
          Showing all <strong className="text-slate-900">{paidMembers.length.toLocaleString()}</strong> paid numbers in ascending order · Read-only verification display
        </span>
        <span>
          {viewMode === 'fit' && fitLayout.needsScroll
            ? 'Scroll down to inspect all numbers cleanly at readable size'
            : 'Auto-synced live with latest payment updates'}
        </span>
      </footer>
    </div>
  );
};
