import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, Flame, Gauge, Zap } from 'lucide-react';
import { soundEngine } from '../utils/sound';

interface PowerStrikeBarProps {
  disabled: boolean;
  memberCount: number;
  currentRpm: number;
  externalPower01?: number;
  isExternalHolding?: boolean;
  onStrike: (power01: number) => void;
}

const LED_SEGMENTS = 12;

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
  const [launchFlash, setLaunchFlash] = useState<number>(0); // 0..1 flash pulse after release
  const [recoilOffset, setRecoilOffset] = useState<number>(0); // springy bounce on release
  const [shakeTick, setShakeTick] = useState<number>(0);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const recoilRafRef = useRef<number | null>(null);
  const holdStartRef = useRef<number>(0);
  const lastRatchetStepRef = useRef<number>(-1);
  const shakeRafRef = useRef<number | null>(null);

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
  const displayPower = isExternalHolding ? externalPower01 : power;
  const isChargingActive = isHolding || isDraggingBar || isExternalHolding;

  const isHighTension = isChargingActive && displayPower >= 0.68;

  // Game-style micro-shake vibration when tension builds high (> 68%)
  useEffect(() => {
    if (!isHighTension) {
      if (shakeRafRef.current !== null) {
        cancelAnimationFrame(shakeRafRef.current);
        shakeRafRef.current = null;
      }
      setShakeTick(0);
      return;
    }

    let frame = 0;
    const vibrate = () => {
      frame += 1;
      setShakeTick(frame);
      shakeRafRef.current = requestAnimationFrame(vibrate);
    };
    shakeRafRef.current = requestAnimationFrame(vibrate);
    return () => {
      if (shakeRafRef.current !== null) {
        cancelAnimationFrame(shakeRafRef.current);
        shakeRafRef.current = null;
      }
    };
  }, [isHighTension]);

  const triggerRatchetSound = useCallback((p: number) => {
    const step = Math.floor(p * 18);
    if (step !== lastRatchetStepRef.current && step > 0) {
      lastRatchetStepRef.current = step;
      soundEngine.playRatchetClick(p);
    }
  }, []);

  // Elastic snap-back recoil + flash effect when lever releases
  const playLaunchEffect = useCallback((launchedPower: number) => {
    if (recoilRafRef.current !== null) cancelAnimationFrame(recoilRafRef.current);
    const startTime = performance.now();
    const duration = 520;
    setLaunchFlash(1);

    const animateRecoil = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      // Damped harmonic bounce (overshoots below 0, then settles cleanly at 0)
      const bounce =
        Math.sin(t * Math.PI * 3.5) * Math.exp(-5.2 * t) * launchedPower * 18;
      setRecoilOffset(bounce);
      setLaunchFlash(Math.max(0, 1 - t * 2.2));

      if (t < 1) {
        recoilRafRef.current = requestAnimationFrame(animateRecoil);
      } else {
        setRecoilOffset(0);
        setLaunchFlash(0);
        recoilRafRef.current = null;
      }
    };

    recoilRafRef.current = requestAnimationFrame(animateRecoil);
  }, []);

  const launchStrike = useCallback(
    (finalPower: number) => {
      const clamped = Math.max(0.12, Math.min(1, finalPower));
      setLastPower(Math.round(clamped * 100));
      setPower(0);
      lastRatchetStepRef.current = -1;
      playLaunchEffect(clamped);
      onStrike(clamped);
    },
    [onStrike, playLaunchEffect]
  );

  // Hold-to-charge loop (effort duration -> power)
  const startHoldCharge = useCallback(() => {
    if (!canInteract) return;
    setIsHolding(true);
    holdStartRef.current = performance.now();
    lastRatchetStepRef.current = -1;

    const tick = (now: number) => {
      const elapsedSec = (now - holdStartRef.current) / 1000;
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
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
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
      if (recoilRafRef.current !== null) cancelAnimationFrame(recoilRafRef.current);
      if (shakeRafRef.current !== null) cancelAnimationFrame(shakeRafRef.current);
    };
  }, []);

  // Interactive Drag & Strike on the Tall Lever Slot
  const computeTrackPower = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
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

    dragMetaRef.current.upwardVelocity =
      dragMetaRef.current.upwardVelocity * 0.5 + vel * 0.5;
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

    const flickBonus = Math.max(
      0,
      Math.min(0.25, dragMetaRef.current.upwardVelocity * 0.08)
    );
    const effectivePower = Math.min(
      1,
      Math.max(powerRef.current, dragMetaRef.current.peakPower * 0.85) + flickBonus
    );
    launchStrike(effectivePower);
  };

  const powerPercent = Math.round(displayPower * 100);
  const estRpm = Math.round(
    ((7 + Math.pow(Math.max(0.12, displayPower), 1.25) * 48) * 60) / (Math.PI * 2)
  );
  const litSegments = Math.round(displayPower * LED_SEGMENTS);

  const getTierLabel = (pct: number) => {
    if (pct >= 88) return 'MAX TORQUE!';
    if (pct >= 60) return 'High Velocity';
    if (pct >= 30) return 'Steady Spin';
    return 'Light Toss';
  };

  // Subtle high-tension game shake when > 68%
  const shakeAmp = isChargingActive && displayPower >= 0.68 ? (displayPower - 0.65) * 9 : 0;
  const shakeX = shakeAmp > 0 ? Math.sin(shakeTick * 1.9) * shakeAmp : 0;
  const shakeY = shakeAmp > 0 ? Math.cos(shakeTick * 2.5) * (shakeAmp * 0.45) : 0;

  // Dynamic lever handle gradient & glow by charge tier
  const handleGradient =
    displayPower >= 0.82
      ? 'linear-gradient(135deg, #EF4444 0%, #B91C1C 60%, #7F1D1D 100%)'
      : displayPower >= 0.45
      ? 'linear-gradient(135deg, #FBBF24 0%, #D97706 60%, #92400E 100%)'
      : 'linear-gradient(135deg, #10B981 0%, #047857 65%, #064E3B 100%)';

  const handleGlow =
    displayPower >= 0.82
      ? '0 10px 28px rgba(239, 68, 68, 0.55), inset 0 2px 4px rgba(255,255,255,0.45)'
      : displayPower >= 0.45
      ? '0 10px 26px rgba(245, 158, 11, 0.48), inset 0 2px 4px rgba(255,255,255,0.45)'
      : '0 8px 20px rgba(16, 185, 129, 0.35), inset 0 2px 4px rgba(255,255,255,0.45)';

  return (
    <div
      className={`relative overflow-hidden flex flex-col items-center justify-between bg-white border-2 rounded-3xl p-4 sm:p-5 w-full lg:w-[340px] xl:w-[360px] min-h-[540px] sm:min-h-[590px] lg:h-[640px] shrink-0 shadow-lg transition-colors ${
        launchFlash > 0.1
          ? 'border-amber-400 ring-4 ring-amber-400/35'
          : isChargingActive && displayPower >= 0.82
          ? 'border-rose-400 ring-4 ring-rose-400/25'
          : isChargingActive
          ? 'border-emerald-500 ring-4 ring-emerald-500/15'
          : 'border-slate-200'
      }`}
      style={{
        transform: `translate3d(${shakeX.toFixed(1)}px, ${(shakeY + recoilOffset * 0.25).toFixed(1)}px, 0)`,
      }}
    >
      {/* Release Flash Burst Effect */}
      {launchFlash > 0.02 && (
        <div
          className="pointer-events-none absolute inset-0 bg-radial from-amber-300/45 via-emerald-300/20 to-transparent"
          style={{ opacity: launchFlash }}
        />
      )}

      {/* Top Power Readout Header */}
      <div className="relative z-10 w-full flex items-center justify-between border-b border-slate-200 pb-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Strike Force Lever
          </div>
          <div className="font-mono text-4xl font-extrabold text-slate-900 tabular-nums leading-none mt-1">
            {disabled && !isChargingActive ? `${currentRpm}` : `${powerPercent}%`}
            <span className="text-sm font-sans font-bold text-slate-500 ml-1.5">
              {disabled && !isChargingActive ? 'RPM' : 'PWR'}
            </span>
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs font-semibold text-slate-500">
            {disabled && !isChargingActive ? 'Wheel Speed' : 'Target'}
          </div>
          <div
            className={`font-mono text-base font-extrabold tabular-nums mt-0.5 ${
              displayPower >= 0.82
                ? 'text-rose-600'
                : displayPower >= 0.45
                ? 'text-amber-600'
                : 'text-emerald-700'
            }`}
          >
            {disabled && !isChargingActive
              ? 'Spinning!'
              : displayPower > 0
              ? `${estRpm} RPM`
              : lastPower !== null
              ? `Last ${lastPower}%`
              : 'Pull Up'}
          </div>
        </div>
      </div>

      {/* Center Tall Arcade Pulling Lever Assembly */}
      <div className="relative z-10 flex-1 w-full flex items-center justify-center gap-4 sm:gap-5 my-3 min-h-[340px]">
        {/* Left Calibrated Scale Markers */}
        <div className="h-[340px] sm:h-[380px] flex flex-col justify-between py-3 text-xs font-mono font-bold text-slate-500 tabular-nums select-none text-right">
          <span className={displayPower >= 0.9 ? 'text-rose-600 scale-110 transition-transform' : ''}>
            100%
          </span>
          <span className={displayPower >= 0.7 ? 'text-amber-600' : ''}>75%</span>
          <span className={displayPower >= 0.45 ? 'text-emerald-700' : ''}>50%</span>
          <span>25%</span>
          <span>0%</span>
        </div>

        {/* Main Draggable Mechanical Lever Housing */}
        <div
          ref={trackRef}
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={handleTrackPointerUp}
          onPointerCancel={handleTrackPointerUp}
          role="slider"
          aria-label="Pulling power lever — drag upward and release to strike"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={powerPercent}
          tabIndex={canInteract ? 0 : -1}
          className={`relative w-28 sm:w-32 h-[340px] sm:h-[380px] rounded-3xl bg-linear-to-b from-slate-900 via-slate-800 to-slate-900 border-[3px] border-slate-700 shadow-[inset_0_8px_24px_rgba(0,0,0,0.65)] overflow-visible touch-none select-none flex items-center justify-center ${
            canInteract
              ? 'cursor-ns-resize hover:border-emerald-500'
              : 'opacity-70 cursor-not-allowed'
          }`}
        >
          {/* Inner Recessed Slot Channel */}
          <div className="absolute inset-y-4 w-5 rounded-full bg-slate-950 border border-slate-700/80 shadow-inner overflow-hidden">
            {/* Glowing Liquid-Power Charge Fill inside the slot */}
            <div
              className="absolute bottom-0 left-0 right-0 rounded-full transition-none"
              style={{
                height: `${Math.max(5, displayPower * 100)}%`,
                background:
                  displayPower >= 0.82
                    ? 'linear-gradient(to top, #059669, #F59E0B, #EF4444)'
                    : displayPower >= 0.45
                    ? 'linear-gradient(to top, #059669, #FBBF24)'
                    : 'linear-gradient(to top, #047857, #34D399)',
                boxShadow:
                  displayPower > 0.1
                    ? '0 0 18px rgba(245, 158, 11, 0.7)'
                    : undefined,
              }}
            />
          </div>

          {/* Dynamic Coiled Steel Spring Shaft from Bottom Base to Handle */}
          <div
            className="absolute bottom-4 w-8 pointer-events-none flex flex-col justify-between items-center transition-none"
            style={{
              height: `${Math.max(12, Math.min(82, displayPower * 80) + 10)}%`,
            }}
          >
            {Array.from({ length: 7 }).map((_, idx) => (
              <div
                key={idx}
                className="w-7 h-1.5 rounded-full border border-slate-400/70"
                style={{
                  background:
                    displayPower > 0.75
                      ? 'linear-gradient(90deg, #64748B, #FEF3C7, #64748B)'
                      : 'linear-gradient(90deg, #475569, #CBD5E1, #475569)',
                  opacity: 0.75,
                }}
              />
            ))}
          </div>

          {/* Guide Lines inside Lever Track */}
          <div className="absolute inset-y-6 inset-x-3 flex flex-col justify-between pointer-events-none">
            {[0, 1, 2, 3, 4].map((tick) => (
              <div key={tick} className="flex items-center justify-between">
                <div className="w-3 h-0.5 rounded-full bg-slate-600/80" />
                <div className="w-3 h-0.5 rounded-full bg-slate-600/80" />
              </div>
            ))}
          </div>

          {/* Base Anchor Socket */}
          <div className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 w-16 h-5 rounded-full bg-linear-to-b from-slate-600 to-slate-900 border border-slate-500 shadow-md pointer-events-none" />

          {/* Big Tactile Arcade Pull Handle Grip */}
          <div
            className="absolute -left-5 -right-5 h-16 sm:h-[70px] rounded-2xl border-2 border-white/85 flex items-center justify-between px-3 pointer-events-none transition-none"
            style={{
              bottom: `calc(${Math.min(82, Math.max(0, displayPower * 82))}% + ${(-recoilOffset).toFixed(1)}px)`,
              background: handleGradient,
              boxShadow: handleGlow,
            }}
          >
            {/* Metallic left & right end-caps */}
            <div className="w-3 h-9 rounded-full bg-linear-to-b from-white/70 via-slate-200/40 to-black/30" />

            <div className="flex flex-col items-center justify-center text-white">
              <ArrowUp className={`w-6 h-6 drop-shadow ${isChargingActive ? 'animate-bounce' : ''}`} />
              <span className="font-display text-[11px] font-extrabold uppercase tracking-wider leading-none mt-0.5">
                {isChargingActive ? `${powerPercent}%` : 'PULL'}
              </span>
            </div>

            <div className="w-3 h-9 rounded-full bg-linear-to-b from-white/70 via-slate-200/40 to-black/30" />
          </div>
        </div>

        {/* Right Illuminated Arcade LED Power Stack */}
        <div className="h-[340px] sm:h-[380px] flex flex-col-reverse justify-between py-2 gap-1.5 select-none">
          {Array.from({ length: LED_SEGMENTS }).map((_, i) => {
            const lit = i < litSegments || (launchFlash > 0.25 && i < Math.round((lastPower ?? 0) / 100 * LED_SEGMENTS));
            const colorClass =
              i >= 9
                ? 'bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.85)]'
                : i >= 5
                ? 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.75)]'
                : 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.7)]';

            return (
              <div
                key={i}
                className={`w-5 sm:w-6 h-full rounded-sm transition-colors duration-75 ${
                  lit ? colorClass : 'bg-slate-200/90 border border-slate-300/60'
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* Live Power Tier Callout */}
      <div className="relative z-10 w-full text-center text-sm font-bold text-slate-600 mb-3 h-6 flex items-center justify-center">
        {disabled && !isChargingActive ? (
          <span className="inline-flex items-center gap-1.5 text-emerald-700">
            <Gauge className="w-4 h-4 animate-spin" />
            Wheel spinning live...
          </span>
        ) : launchFlash > 0.15 ? (
          <span className="inline-flex items-center gap-1.5 text-amber-600 font-extrabold tracking-wide">
            <Flame className="w-4 h-4" />
            STRIKE LAUNCHED ({lastPower}%)!
          </span>
        ) : displayPower > 0 ? (
          <span
            className={`inline-flex items-center gap-1.5 font-extrabold ${
              displayPower >= 0.85 ? 'text-rose-600' : 'text-amber-700'
            }`}
          >
            <Flame className="w-4 h-4" />
            {getTierLabel(powerPercent)} — release!
          </span>
        ) : (
          <span className="text-xs font-semibold text-slate-500">
            Drag lever up or hold button / Spacebar
          </span>
        )}
      </div>

      {/* Big Hold & Strike Button at Base of Lever */}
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
        className={`relative overflow-hidden z-10 w-full min-h-[60px] py-3.5 px-5 rounded-2xl font-display font-extrabold text-base sm:text-lg flex items-center justify-center gap-2.5 transition-all select-none touch-none shadow-md cursor-pointer ${
          !canInteract
            ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
            : isHolding || isExternalHolding
            ? 'bg-amber-600 text-white scale-[0.98] ring-4 ring-amber-400/35'
            : 'bg-emerald-700 hover:bg-emerald-800 text-white active:scale-[0.98]'
        }`}
      >
        {(isHolding || isExternalHolding) && (
          <div
            className="pointer-events-none absolute inset-y-0 left-0 bg-linear-to-r from-amber-500 via-orange-500 to-rose-500 opacity-75 transition-none"
            style={{ width: `${powerPercent}%` }}
          />
        )}
        <span className="relative z-10 inline-flex items-center gap-2.5 whitespace-nowrap">
          <Zap className="w-5 h-5 shrink-0 fill-current" />
          <span>
            {disabled && !isChargingActive
              ? 'Spinning...'
              : isHolding || isExternalHolding
              ? `Release! (${powerPercent}%)`
              : 'Hold & Strike'}
          </span>
        </span>
      </button>
    </div>
  );
};
