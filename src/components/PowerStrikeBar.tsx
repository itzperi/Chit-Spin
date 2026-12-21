import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Flame, Gauge, ArrowUp, Zap } from 'lucide-react';
import { soundEngine } from '../utils/sound';

interface PowerStrikeBarProps {
  disabled: boolean;
  memberCount: number;
  currentRpm: number;
  externalPower01?: number;
  isExternalHolding?: boolean;
  onStrike: (power01: number) => void;
}

export const PowerStrikeBar: React.FC<PowerStrikeBarProps> = ({
  disabled,
  memberCount,
  currentRpm,
  externalPower01 = 0,
  isExternalHolding = false,
  onStrike,
}) => {
  const [power, setPower] = useState<number>(0); // 0..1
  const [isHolding, setIsHolding] = useState<boolean>(false);
  const [isDraggingBar, setIsDraggingBar] = useState<boolean>(false);
  const [lastPower, setLastPower] = useState<number | null>(null);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);
  const lastRatchetStepRef = useRef<number>(-1);

  const dragMetaRef = useRef<{
    lastPower: number;
    lastTime: number;
    upwardVelocity: number;
    peakPower: number;
  }>({
    lastPower: 0,
    lastTime: 0,
    upwardVelocity: 0,
    peakPower: 0,
  });

  const powerRef = useRef<number>(0);
  powerRef.current = power;

  const canInteract = !disabled && memberCount > 0;

  const triggerRatchetSound = useCallback((p: number) => {
    const step = Math.floor(p * 18);
    if (step !== lastRatchetStepRef.current && step > 0) {
      lastRatchetStepRef.current = step;
      soundEngine.playRatchetClick(p);
    }
  }, []);

  const launchStrike = useCallback(
    (finalPower: number) => {
      const clamped = Math.max(0.12, Math.min(1, finalPower));
      setLastPower(Math.round(clamped * 100));
      setPower(0);
      lastRatchetStepRef.current = -1;
      onStrike(clamped);
    },
    [onStrike]
  );

  // Hold-to-charge loop (effort duration -> power)
  const startHoldCharge = useCallback(() => {
    if (!canInteract) return;
    setIsHolding(true);
    holdStartRef.current = performance.now();
    lastRatchetStepRef.current = -1;

    const tick = (now: number) => {
      const elapsedSec = (now - holdStartRef.current) / 1000;
      // Takes 2.0 seconds of continuous effort to reach 100% max torque
      const nextPower = Math.min(1, 0.1 + (elapsedSec / 2.0) * 0.9);
      setPower(nextPower);
      triggerRatchetSound(nextPower);
      holdRafRef.current = requestAnimationFrame(tick);
    };

    holdRafRef.current = requestAnimationFrame(tick);
  }, [canInteract, triggerRatchetSound]);

  const releaseHoldCharge = useCallback(() => {
    if (!isHolding) return;
    setIsHolding(false);
    if (holdRafRef.current !== null) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    if (canInteract) {
      launchStrike(powerRef.current);
    } else {
      setPower(0);
    }
  }, [canInteract, isHolding, launchStrike]);

  // Keyboard Spacebar support for hold & release
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (!canInteract) return;
      e.preventDefault();
      startHoldCharge();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      if (isHolding) {
        e.preventDefault();
        releaseHoldCharge();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [canInteract, isHolding, releaseHoldCharge, startHoldCharge]);

  useEffect(() => {
    return () => {
      if (holdRafRef.current !== null) cancelAnimationFrame(holdRafRef.current);
    };
  }, []);

  // Interactive Drag & Strike on the Force Bar Track
  const computeTrackPower = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    // Bottom of track = 0%, Top of track = 100%
    const ratio = (rect.bottom - clientY) / rect.height;
    return Math.max(0.05, Math.min(1, ratio));
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canInteract) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = computeTrackPower(e.clientY);
    setIsDraggingBar(true);
    setPower(p);
    triggerRatchetSound(p);
    dragMetaRef.current = {
      lastPower: p,
      lastTime: performance.now(),
      upwardVelocity: 0,
      peakPower: p,
    };
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingBar) return;
    const now = performance.now();
    const p = computeTrackPower(e.clientY);
    const dt = Math.max(0.005, (now - dragMetaRef.current.lastTime) / 1000);
    const vel = (p - dragMetaRef.current.lastPower) / dt;

    dragMetaRef.current.upwardVelocity = dragMetaRef.current.upwardVelocity * 0.5 + vel * 0.5;
    dragMetaRef.current.lastPower = p;
    dragMetaRef.current.lastTime = now;
    if (p > dragMetaRef.current.peakPower) {
      dragMetaRef.current.peakPower = p;
    }

    setPower(p);
    triggerRatchetSound(p);
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingBar) return;
    setIsDraggingBar(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    if (!canInteract) {
      setPower(0);
      return;
    }

    // Strike force = carried power (or peak dragged) + kinetic flick velocity bonus
    const flickBonus = Math.max(0, Math.min(0.25, dragMetaRef.current.upwardVelocity * 0.08));
    const effectivePower = Math.min(1, Math.max(powerRef.current, dragMetaRef.current.peakPower * 0.85) + flickBonus);
    launchStrike(effectivePower);
  };

  const displayPower = isExternalHolding ? externalPower01 : power;
  const powerPercent = Math.round(displayPower * 100);
  const estRpm = Math.round(((7 + Math.pow(Math.max(0.12, displayPower), 1.25) * 48) * 60) / (Math.PI * 2));

  const getTierLabel = (pct: number) => {
    if (pct >= 85) return 'Maximum Torque';
    if (pct >= 55) return 'High Velocity';
    if (pct >= 30) return 'Steady Spin';
    return 'Light Toss';
  };

  return (
    <div className="flex flex-col items-center justify-between bg-white border border-slate-200 rounded-xl p-3.5 w-full lg:w-[212px] shrink-0 shadow-xs">
      {/* Header Metric */}
      <div className="w-full flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
        <div>
          <div className="text-xs font-medium text-slate-500">Strike Force</div>
          <div className="font-mono text-2xl font-bold text-slate-900 tabular-nums">
            {disabled ? `${currentRpm}` : `${powerPercent}%`}
            <span className="text-xs font-sans font-medium text-slate-500 ml-1">
              {disabled ? 'RPM' : 'PWR'}
            </span>
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs font-medium text-slate-500">
            {disabled ? 'Spinning' : 'Target'}
          </div>
          <div className="font-mono text-sm font-semibold text-emerald-700 tabular-nums">
            {disabled ? 'Active' : displayPower > 0 ? `${estRpm} RPM` : lastPower !== null ? `Last ${lastPower}%` : 'Drag / Hold'}
          </div>
        </div>
      </div>

      {/* Interactive Vertical Force Bar Track */}
      <div className="flex items-stretch gap-3 w-full justify-center my-1">
        {/* Calibrated Scale Markers */}
        <div className="flex flex-col justify-between py-2 text-[11px] font-mono text-slate-400 tabular-nums select-none text-right">
          <span>100%</span>
          <span>75%</span>
          <span>50%</span>
          <span>25%</span>
          <span>0%</span>
        </div>

        {/* Draggable Strike Track */}
        <div
          ref={trackRef}
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={handleTrackPointerUp}
          onPointerCancel={handleTrackPointerUp}
          role="slider"
          aria-label="Spin power bar — drag upward and release to strike"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={powerPercent}
          tabIndex={canInteract ? 0 : -1}
          className={`relative w-14 h-[156px] rounded-xl bg-slate-100 border border-slate-200 overflow-hidden touch-none select-none transition-shadow ${
            canInteract
              ? 'cursor-ns-resize hover:border-emerald-500/60 hover:shadow-inner'
              : 'opacity-60 cursor-not-allowed'
          }`}
        >
          {/* Guide grid lines */}
          <div className="absolute inset-0 flex flex-col justify-between py-3 px-2 pointer-events-none">
            {[0, 1, 2, 3, 4].map((tick) => (
              <div key={tick} className="w-full h-px bg-slate-200/80" />
            ))}
          </div>

          {/* Dynamic Power Fill */}
          <div
            className="absolute bottom-0 left-0 right-0 transition-none pointer-events-none"
            style={{
              height: `${Math.max(4, displayPower * 100)}%`,
              background:
                displayPower > 0.8
                  ? 'linear-gradient(to top, #059669, #F59E0B, #DC2626)'
                  : displayPower > 0.45
                  ? 'linear-gradient(to top, #059669, #F59E0B)'
                  : 'linear-gradient(to top, #047857, #10B981)',
            }}
          />

          {/* Tactile Strike Handle */}
          <div
            className="absolute left-1 right-1 h-9 rounded-lg bg-white border border-slate-300 shadow-md flex items-center justify-center pointer-events-none"
            style={{
              bottom: `calc(${Math.min(86, Math.max(2, displayPower * 86))}% )`,
            }}
          >
            <div className="flex flex-col items-center gap-0.5">
              <ArrowUp className="w-3.5 h-3.5 text-slate-700" />
              <div className="w-5 h-0.5 rounded-full bg-slate-300" />
            </div>
          </div>
        </div>
      </div>

      {/* Power Tier Caption */}
      <div className="w-full text-center text-xs font-medium text-slate-600 mt-2 mb-3 h-4">
        {disabled ? (
          <span className="inline-flex items-center gap-1 text-emerald-700">
            <Gauge className="w-3.5 h-3.5" />
            Wheel in motion
          </span>
        ) : displayPower > 0 ? (
          <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
            <Flame className="w-3.5 h-3.5" />
            {getTierLabel(powerPercent)} — release!
          </span>
        ) : (
          <span>Drag bar up or hold button</span>
        )}
      </div>

      {/* Hold-to-Charge & Strike Button */}
      <button
        type="button"
        disabled={!canInteract}
        onPointerDown={(e) => {
          if (!canInteract) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          startHoldCharge();
        }}
        onPointerUp={(e) => {
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          releaseHoldCharge();
        }}
        onPointerCancel={releaseHoldCharge}
        className={`w-full py-3 px-4 rounded-lg font-display font-semibold text-sm flex items-center justify-center gap-2 transition-all select-none touch-none ${
          !canInteract
            ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
            : isHolding
            ? 'bg-amber-600 text-white scale-[0.98] shadow-inner'
            : 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm active:scale-[0.98]'
        }`}
      >
        <Zap className="w-4 h-4 shrink-0" />
        <span className="whitespace-nowrap">
          {disabled ? 'Spinning...' : isHolding ? `Release (${powerPercent}%)` : 'Hold & Strike'}
        </span>
      </button>

      <p className="text-[11px] text-slate-500 text-center mt-1.5 leading-snug">
        Drag up or hold Spacebar.
      </p>
    </div>
  );
};
