import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flame, FlaskConical, Gauge, Hand, Play, Sparkles, Undo2, Zap } from 'lucide-react';
import type { ChitMember, DrawRoundType, DrawWinner } from '../types/chit';
import { soundEngine } from '../utils/sound';
import { PowerStrikeBar } from './PowerStrikeBar';

export interface SpinResultStats {
  powerPercent: number;
  peakRpm: number;
  isTrial?: boolean;
}

export interface DrawSpinnerActions {
  quickShuffle: () => void;
  trialShuffle: () => void;
}

export interface DrawSpinnerActivityState {
  isSpinning: boolean;
  isHoldShuffling: boolean;
  isTrialSpin: boolean;
}

interface DrawSpinnerStageProps {
  roundType: DrawRoundType;
  roundTitle: string;
  eligiblePool: ChitMember[];
  presentWheelLimit: number;
  roundTarget: number;
  roundWinnersCount: number;
  isRoundComplete: boolean;
  lastWinner: DrawWinner | null;
  recentRoundWinners: DrawWinner[];
  onDeleteLastDraw: () => void;
  nextRoundLabel?: string;
  onNextRound?: () => void;
  onSpinEnd: (winner: ChitMember, stats: SpinResultStats) => void;
  actionsRef?: React.MutableRefObject<DrawSpinnerActions | null>;
  onActivityChange?: (state: DrawSpinnerActivityState) => void;
  previewFullScreen?: boolean;
}

interface GroupedSoapBubble {
  orbitAngle: number;
  orbitRx: number;
  orbitRy: number;
  orbitSpeed: number;
  radius: number;
  jumpPhase: number;
  jumpSpeed: number;
  jumpHeight: number;
  spriteIdx: number;
  numbers: string[]; // Stratified Paid RD numbers cycling across low/mid/high ranges
  jumpOffset: number;
}

const MAIN_WEDGES = 24;

// Unbiased cryptographic random integer in [0, max) using rejection sampling
function getUnbiasedCryptoIndex(max: number): number {
  if (max <= 1) return 0;
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const range = 0x100000000;
    const limit = range - (range % max);
    const arr = new Uint32Array(1);
    let value = 0;
    do {
      crypto.getRandomValues(arr);
      value = arr[0];
    } while (value >= limit);
    return value % max;
  }
  return Math.floor(Math.random() * max);
}

function fisherYatesShuffle<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = getUnbiasedCryptoIndex(i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function parseNumericChit(chitNo: string): number {
  const digits = chitNo.replace(/[^0-9]/g, '');
  if (!digits) return Number.NaN;
  return Number.parseInt(digits, 10);
}

function getDigitLength(chitNo: string): number {
  const num = parseNumericChit(chitNo);
  if (!Number.isNaN(num)) return String(num).length;
  return chitNo.trim().length;
}

function sortPoolByNumber(pool: ChitMember[]): Array<{ member: ChitMember; originalIndex: number; num: number }> {
  const entries = pool.map((member, originalIndex) => ({
    member,
    originalIndex,
    num: parseNumericChit(member.chitNo),
  }));
  entries.sort((a, b) => {
    const aValid = !Number.isNaN(a.num);
    const bValid = !Number.isNaN(b.num);
    if (aValid && bValid) return a.num - b.num;
    if (aValid) return -1;
    if (bValid) return 1;
    return a.member.chitNo.localeCompare(b.member.chitNo);
  });
  return entries;
}

// Wide-jump unbiased picker: jumps cleanly from one end of the pool to the other across consecutive draws
function pickWideJumpWinner(
  pool: ChitMember[],
  recentWinners: DrawWinner[]
): { winner: ChitMember; originalIndex: number } {
  if (pool.length === 0) {
    throw new Error('Empty pool');
  }
  if (pool.length <= 6 || recentWinners.length === 0) {
    const idx = getUnbiasedCryptoIndex(pool.length);
    return { winner: pool[idx], originalIndex: idx };
  }

  const sorted = sortPoolByNumber(pool);
  const lastWin = recentWinners[0];
  const lastNum = parseNumericChit(lastWin.chitNo);

  // Find last winner's normalized position [0..1] in sorted range
  let lastRank = -1;
  if (!Number.isNaN(lastNum)) {
    const insertIdx = sorted.findIndex((e) => !Number.isNaN(e.num) && e.num >= lastNum);
    lastRank = insertIdx === -1 ? 1 : insertIdx / Math.max(1, sorted.length - 1);
  }

  // Keep consecutive winners jumping across distant ends (at least 30% of the spectrum apart)
  let candidates = sorted;
  if (lastRank >= 0) {
    const farCandidates = sorted.filter((_, idx) => {
      const rank = idx / Math.max(1, sorted.length - 1);
      return Math.abs(rank - lastRank) >= 0.3;
    });
    if (farCandidates.length >= 4) {
      candidates = farCandidates;
    }
  }

  // Avoid staying trapped in 3-digit numbers if the previous 2 winners were both 3-digit
  // and 1-2 digit or 4+ digit candidates are available in the far jump pool (or full pool)
  if (recentWinners.length >= 2) {
    const d0 = getDigitLength(recentWinners[0].chitNo);
    const d1 = getDigitLength(recentWinners[1].chitNo);
    if (d0 === 3 && d1 === 3) {
      const altDigitsFar = candidates.filter((e) => getDigitLength(e.member.chitNo) !== 3);
      if (altDigitsFar.length > 0) {
        candidates = altDigitsFar;
      } else {
        const altDigitsAll = sorted.filter((e) => getDigitLength(e.member.chitNo) !== 3);
        if (altDigitsAll.length > 0) {
          candidates = altDigitsAll;
        }
      }
    }
  }

  // Also avoid repeating exact same digit bucket if the immediately previous draw was 3-digit
  // and we still have plenty of spread options (fairly weighted across low 1-2 digit & high 4 digit)
  const pick = candidates[getUnbiasedCryptoIndex(candidates.length)];
  return { winner: pick.member, originalIndex: pick.originalIndex };
}

// Build 24 live wedge labels sampled uniformly across EVERY band (1-digit, 2-digit, 3-digit, 4-digit)
function buildLiveWedgeNumbers(pool: ChitMember[], count: number): string[] {
  if (pool.length === 0) {
    return Array.from({ length: count }, (_, i) => String(i + 1));
  }
  const sorted = sortPoolByNumber(pool);
  const picked: string[] = [];
  for (let b = 0; b < count; b++) {
    const start = Math.floor((b * sorted.length) / count);
    const end = Math.max(start + 1, Math.floor(((b + 1) * sorted.length) / count));
    const idx = start + getUnbiasedCryptoIndex(Math.min(end, sorted.length) - start);
    picked.push(sorted[idx].member.chitNo);
  }
  return fisherYatesShuffle(picked);
}

function getTopWedgeIndex(angle: number, sliceCount: number): number {
  const slice = (Math.PI * 2) / sliceCount;
  let rel = (-Math.PI / 2 - angle) % (Math.PI * 2);
  if (rel < 0) rel += Math.PI * 2;
  return Math.floor(rel / slice) % sliceCount;
}

const DIAL_COLORS_MAIN = ['#065F46', '#F8FAFC', '#D97706', '#1E293B'];
const DIAL_COLORS_PRESENT = ['#065F46', '#FEF3C7', '#0F766E', '#B45309', '#1E293B'];
const BUBBLE_HUES = [162, 196, 40, 275];

function createBubbleSprite(hue: number): HTMLCanvasElement {
  const size = 128;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - 5;

  // Deep iridescent 3D soap-film gradient
  const grad = ctx.createRadialGradient(
    cx - r * 0.3,
    cy - r * 0.3,
    r * 0.06,
    cx,
    cy,
    r
  );
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.45, `hsla(${hue}, 82%, 90%, 0.42)`);
  grad.addColorStop(0.78, `hsla(${(hue + 52) % 360}, 86%, 72%, 0.56)`);
  grad.addColorStop(0.93, `hsla(${(hue + 145) % 360}, 92%, 75%, 0.82)`);
  grad.addColorStop(1, 'rgba(255, 255, 255, 0.96)');

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.lineWidth = 2.6;
  ctx.strokeStyle = `hsla(${(hue + 120) % 360}, 88%, 64%, 0.88)`;
  ctx.stroke();

  // Inner bottom refraction crescent
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.84, 0.25 * Math.PI, 0.78 * Math.PI);
  ctx.strokeStyle = `hsla(${(hue + 200) % 360}, 90%, 82%, 0.55)`;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Primary glossy specular highlight arc (top-left)
  ctx.save();
  ctx.translate(cx - r * 0.35, cy - r * 0.35);
  ctx.rotate(-Math.PI / 4);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.3, r * 0.14, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.restore();

  // Secondary tiny bounce glint (bottom-right)
  ctx.beginPath();
  ctx.arc(cx + r * 0.38, cy + r * 0.38, r * 0.09, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.fill();

  return off;
}

export const DrawSpinnerStage: React.FC<DrawSpinnerStageProps> = ({
  roundType,
  roundTitle,
  eligiblePool,
  presentWheelLimit,
  roundTarget,
  roundWinnersCount,
  isRoundComplete,
  lastWinner,
  recentRoundWinners,
  onDeleteLastDraw,
  nextRoundLabel,
  onNextRound,
  onSpinEnd,
  actionsRef,
  onActivityChange,
  previewFullScreen = false,
}) => {
  const isPresentRound = roundType === 'consolation_present';
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bubbleSpritesRef = useRef<HTMLCanvasElement[] | null>(null);

  const wheelMembers = useMemo(() => eligiblePool, [eligiblePool]);
  const poolRef = useRef<ChitMember[]>(wheelMembers);
  const recentRoundWinnersRef = useRef<DrawWinner[]>(recentRoundWinners);
  recentRoundWinnersRef.current = recentRoundWinners;

  const angleRef = useRef<number>(0);
  const startAngleRef = useRef<number>(0);
  const targetAngleRef = useRef<number>(0);
  const spinStartTimeRef = useRef<number>(0);
  const spinDurationMsRef = useRef<number>(4500);

  const velocityRef = useRef<number>(0);
  const isSpinningRef = useRef<boolean>(false);
  const isTrialSpinRef = useRef<boolean>(false);
  const isHoldShufflingRef = useRef<boolean>(false);
  const holdStartRef = useRef<number>(0);
  const lastHoldRatchetStepRef = useRef<number>(-1);
  const chosenWinnerRef = useRef<ChitMember | null>(null);
  const landedWedgeIdxRef = useRef<number>(-1);
  const wheelWedgeNumbersRef = useRef<string[]>(
    buildLiveWedgeNumbers(wheelMembers, MAIN_WEDGES)
  );
  const lastWedgeUpdateRef = useRef<number>(0);
  const lastSoundRef = useRef<number>(0);
  const lastShuffleTickRef = useRef<number>(0);
  const lastPegIdxRef = useRef<number>(-1);
  const flapperAngleRef = useRef<number>(0);
  const spinMetaRef = useRef<SpinResultStats>({ powerPercent: 60, peakRpm: 0 });
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const clockRef = useRef<number>(0);
  const settleTimeoutRef = useRef<number | null>(null);
  const seqTickStepRef = useRef<number>(0);
  const lastSeqAdvanceRef = useRef<number>(0);

  // Max 40 large 3D soap bubbles flanking the big spinning wheel
  const bubblesRef = useRef<GroupedSoapBubble[]>([]);
  const prevPoolNumbersRef = useRef<Set<string> | null>(null);
  const prevRoundTypeRef = useRef<DrawRoundType>(roundType);
  const newlyPaidHighlightRef = useRef<Map<string, number>>(new Map());
  const pendingPoolAfterSpinRef = useRef<ChitMember[] | null>(null);
  const pendingNewPaidNosRef = useRef<string[]>([]);
  const lastBubbleHighlightTimerRef = useRef<number | null>(null);

  const [isSpinning, setIsSpinning] = useState(false);
  const [isTrialSpin, setIsTrialSpin] = useState(false);
  const [isHoldShuffling, setIsHoldShuffling] = useState(false);
  const [holdElapsedSec, setHoldElapsedSec] = useState(0);
  const [holdPower01, setHoldPower01] = useState(0);
  const [liveRpm, setLiveRpm] = useState(0);
  const [recentPaidNotice, setRecentPaidNotice] = useState<string[]>([]);
  const [rollingChitNo, setRollingChitNo] = useState<string>(
    () => wheelMembers[0]?.chitNo || '—'
  );

  useEffect(() => {
    if (!bubbleSpritesRef.current) {
      bubbleSpritesRef.current = BUBBLE_HUES.map((h) => createBubbleSprite(h));
    }
  }, []);

  // Partition ALL Paid members into up to 40 bubbles arranged 360° AROUND the spinning wheel
  // Distributed across a numerically-sorted round-robin + Fisher-Yates shuffle so every bubble
  // visibly jumps from one end of 1..1400 to the other end while keeping 100% Paid RD coverage.
  const initGroupedBubbles = useCallback((pool: ChitMember[]) => {
    const total = pool.length;
    if (total === 0) {
      bubblesRef.current = [];
      return;
    }

    const bubbleCount = Math.min(40, total);
    const innerCount = Math.ceil(bubbleCount / 2);
    const outerCount = bubbleCount - innerCount;
    const sorted = sortPoolByNumber(pool).map((e) => e.member.chitNo);
    const buckets: string[][] = Array.from({ length: bubbleCount }, () => []);

    // Interleave across the full sorted spectrum (low/mid/high) so every bubble spans all digit lengths
    for (let i = 0; i < sorted.length; i++) {
      buckets[i % bubbleCount].push(sorted[i]);
    }

    const list: GroupedSoapBubble[] = [];
    for (let b = 0; b < bubbleCount; b++) {
      const numbers = fisherYatesShuffle(buckets[b]);
      if (numbers.length === 0) numbers.push(pool[b % total].chitNo);

      const isInner = b < innerCount;
      const ringIdx = isInner ? b : b - innerCount;
      const ringTotal = isInner ? innerCount : Math.max(1, outerCount);
      const angleOffset = isInner ? -Math.PI / 2 : -Math.PI / 2 + Math.PI / ringTotal;
      const orbitAngle = angleOffset + (ringIdx / ringTotal) * Math.PI * 2;

      list.push({
        orbitAngle,
        orbitRx: isInner ? 214 : 264,
        orbitRy: isInner ? 214 : 264,
        orbitSpeed: isInner ? 0.14 : -0.1,
        radius: bubbleCount <= 20 ? 23 : 20,
        jumpPhase: (b * 0.65) % (Math.PI * 2),
        jumpSpeed: 4.5 + (b % 4) * 0.9,
        jumpHeight: 12 + (b % 3) * 4,
        spriteIdx: b % BUBBLE_HUES.length,
        numbers,
        jumpOffset: getUnbiasedCryptoIndex(Math.max(1, numbers.length)),
      });
    }

    bubblesRef.current = list;
  }, []);

  // Helper to visibly introduce newly paid RD numbers directly into existing 3D soap bubbles
  const introduceNewlyPaidInBubbles = useCallback(
    (pool: ChitMember[], newlyAddedNos: string[]) => {
      if (isPresentRound || newlyAddedNos.length === 0) return;

      const expiry = performance.now() + 10000;
      newlyAddedNos.forEach((no) => {
        newlyPaidHighlightRef.current.set(no, expiry);
      });

      setRecentPaidNotice(newlyAddedNos.slice(0, 4));
      if (lastBubbleHighlightTimerRef.current !== null) {
        window.clearTimeout(lastBubbleHighlightTimerRef.current);
      }
      lastBubbleHighlightTimerRef.current = window.setTimeout(() => {
        setRecentPaidNotice([]);
      }, 9000);

      // If bubble ring is empty or smaller than 40, rebuild cleanly first so new bubbles appear
      if (bubblesRef.current.length < Math.min(40, pool.length)) {
        initGroupedBubbles(pool);
      }

      const bubbles = bubblesRef.current;
      if (bubbles.length === 0) return;

      // Ensure each newly paid number is placed at the visible front slot of a bubble without duplicating
      newlyAddedNos.forEach((chitNo, idx) => {
        const targetBubble = bubbles[idx % bubbles.length];
        if (!targetBubble.numbers.includes(chitNo)) {
          targetBubble.numbers.push(chitNo);
        }
        const targetIdx = targetBubble.numbers.indexOf(chitNo);
        // Set jumpOffset so this exact bubble shows the newly paid number right now
        const curStep = seqTickStepRef.current;
        const len = Math.max(1, targetBubble.numbers.length);
        targetBubble.jumpOffset = ((targetIdx - curStep) % len + len) % len;
      });

      // Also show the newly paid number on the central roulette wheel when idle
      if (!isSpinningRef.current && !isHoldShufflingRef.current && landedWedgeIdxRef.current === -1) {
        const nextWedges = wheelWedgeNumbersRef.current.slice();
        newlyAddedNos.slice(0, 4).forEach((chitNo, i) => {
          if (!nextWedges.includes(chitNo)) {
            nextWedges[(i * 6) % nextWedges.length] = chitNo;
          }
        });
        wheelWedgeNumbersRef.current = nextWedges;
      }
    },
    [initGroupedBubbles, isPresentRound]
  );

  useEffect(() => {
    // Detect round switch so we initialize fresh without flashing fake "newly paid" highlights
    const switchedRound = prevRoundTypeRef.current !== roundType;
    prevRoundTypeRef.current = roundType;

    const currentSet = new Set(eligiblePool.map((m) => m.chitNo));
    let newlyAdded: string[] = [];
    if (!isPresentRound && !switchedRound && prevPoolNumbersRef.current !== null) {
      newlyAdded = eligiblePool
        .filter((m) => !prevPoolNumbersRef.current!.has(m.chitNo))
        .map((m) => m.chitNo);
    }
    prevPoolNumbersRef.current = currentSet;

    // Keep the eligible pool stable during an active draw; queue updates for the next draw
    if (isSpinningRef.current || isHoldShufflingRef.current) {
      pendingPoolAfterSpinRef.current = wheelMembers;
      if (newlyAdded.length > 0) {
        const merged = new Set([...pendingNewPaidNosRef.current, ...newlyAdded]);
        pendingNewPaidNosRef.current = Array.from(merged);
        introduceNewlyPaidInBubbles(eligiblePool, newlyAdded);
      }
      return;
    }

    poolRef.current = wheelMembers;

    if (!isPresentRound) {
      if (!switchedRound && newlyAdded.length > 0 && bubblesRef.current.length > 0) {
        // Keep existing orbit smoothly and visibly pop newly paid number(s) into the bubbles
        introduceNewlyPaidInBubbles(eligiblePool, newlyAdded);
      } else {
        initGroupedBubbles(eligiblePool);
        wheelWedgeNumbersRef.current = buildLiveWedgeNumbers(eligiblePool, MAIN_WEDGES);
        landedWedgeIdxRef.current = -1;
      }
    } else {
      bubblesRef.current = [];
    }

    setRollingChitNo(wheelMembers[0]?.chitNo || '—');
  }, [eligiblePool, wheelMembers, initGroupedBubbles, introduceNewlyPaidInBubbles, isPresentRound, roundType]);

  // Draw Round 1 & 2 Stage: BIG Spinning Wheel (small numbers) + 40 3D Soap Bubbles encircling 360° around the wheel
  const drawBubbleWheelStage = useCallback((now: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = previewFullScreen
      ? Math.max(2, window.devicePixelRatio || 1)
      : window.devicePixelRatio || 1;
    const width = canvas.width / dpr;
    const height = canvas.height / dpr;
    const cx = width / 2;
    const cy = height / 2;
    const outerRadius = 174;
    const wheelRadius = outerRadius - 11;
    const pool = poolRef.current;
    const t = clockRef.current;
    const sprites = bubbleSpritesRef.current;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    // Soft atmospheric spotlight behind big wheel & bubbles
    const bgGlow = ctx.createRadialGradient(cx, cy, 45, cx, cy, 300);
    bgGlow.addColorStop(0, 'rgba(16, 185, 129, 0.10)');
    bgGlow.addColorStop(0.6, 'rgba(14, 165, 233, 0.05)');
    bgGlow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = bgGlow;
    ctx.fillRect(0, 0, width, height);

    // 1) Draw BIG Central Spinning Wheel (ONLY very small numbers visible on wheel)
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.18)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
    ctx.fillStyle = '#0F172A';
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, wheelRadius + 3, 0, Math.PI * 2);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const wedges = MAIN_WEDGES;
    const slice = (Math.PI * 2) / wedges;
    const angle = angleRef.current;
    const wedgeLabels = wheelWedgeNumbersRef.current;
    const landedIdx = landedWedgeIdxRef.current;

    for (let i = 0; i < wedges; i++) {
      const start = angle + i * slice;
      const end = start + slice;
      const isLandedWedge = i === landedIdx && !isSpinningRef.current && !isHoldShufflingRef.current;
      const bgColor = isLandedWedge
        ? '#F59E0B'
        : DIAL_COLORS_MAIN[i % DIAL_COLORS_MAIN.length];
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, wheelRadius, start, end);
      ctx.closePath();
      ctx.fillStyle = bgColor;
      ctx.fill();
      ctx.strokeStyle = isLandedWedge ? '#FFFFFF' : 'rgba(255,255,255,0.24)';
      ctx.lineWidth = isLandedWedge ? 2 : 1;
      ctx.stroke();

      const wedgeNum = wedgeLabels[i] ?? String(i + 1);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(start + slice / 2);
      ctx.fillStyle = bgColor === '#F8FAFC' || isLandedWedge ? '#0F172A' : '#FFFFFF';
      ctx.font = isLandedWedge
        ? '800 10px "JetBrains Mono", monospace'
        : '700 8.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(wedgeNum, wheelRadius - 9, 0);
      ctx.restore();
    }

    // Gloss sheen on wheel
    const grad = ctx.createRadialGradient(cx, cy, wheelRadius * 0.12, cx, cy, wheelRadius);
    grad.addColorStop(0, 'rgba(255,255,255,0.14)');
    grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.beginPath();
    ctx.arc(cx, cy, wheelRadius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // Rim pegs
    for (let i = 0; i < wedges; i++) {
      const pAngle = angle + i * slice;
      const px = cx + Math.cos(pAngle) * (wheelRadius + 5);
      const py = cy + Math.sin(pAngle) * (wheelRadius + 5);
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#FBBF24';
      ctx.fill();
    }

    // Center hub
    const hubR = 32;
    ctx.beginPath();
    ctx.arc(cx, cy, hubR, 0, Math.PI * 2);
    ctx.fillStyle = '#047857';
    ctx.fill();
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 9.5px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('PAID POOL', cx, cy - 6);
    ctx.font = '700 11.5px "JetBrains Mono", monospace';
    ctx.fillStyle = '#FEF3C7';
    ctx.fillText(`${pool.length}`, cx, cy + 8);

    // Top spring flapper
    ctx.save();
    ctx.translate(cx, cy - outerRadius + 3);
    ctx.rotate(flapperAngleRef.current);
    ctx.beginPath();
    ctx.moveTo(-10, -9);
    ctx.lineTo(10, -9);
    ctx.lineTo(3, 18);
    ctx.lineTo(0, 24);
    ctx.lineTo(-3, 18);
    ctx.closePath();
    ctx.fillStyle = '#DC2626';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.restore();

    // 2) Draw 40 Large 3D Soap Bubbles in full 360° orbit AROUND the spinning wheel
    const activeMotion = isSpinningRef.current || isHoldShufflingRef.current;
    const speedIntensity = activeMotion ? Math.max(0.65, Math.min(1.5, velocityRef.current / 20)) : 0.2;
    const stepInterval = activeMotion ? 90 : 800;

    if (now - lastSeqAdvanceRef.current >= stepInterval) {
      lastSeqAdvanceRef.current = now;
      seqTickStepRef.current += 1;
    }

    const bubbles = bubblesRef.current;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < bubbles.length; i++) {
      const b = bubbles[i];
      const theta = b.orbitAngle + t * b.orbitSpeed * (activeMotion ? 3.2 : 0.65);
      const radialHop = activeMotion
        ? Math.abs(Math.sin(t * b.jumpSpeed + b.jumpPhase)) * b.jumpHeight * speedIntensity
        : Math.sin(t * 1.7 + b.jumpPhase) * 3.5;

      const rx = b.orbitRx + radialHop * 0.65;
      const ry = b.orbitRy + radialHop * 0.65;
      const verticalHop = activeMotion
        ? Math.abs(Math.sin(t * b.jumpSpeed + b.jumpPhase)) * (b.jumpHeight * 0.5)
        : Math.sin(t * 1.6 + b.jumpPhase) * 2.5;

      const bx = Math.max(b.radius + 6, Math.min(width - b.radius - 6, cx + Math.cos(theta) * rx));
      const by = Math.max(
        b.radius + 6,
        Math.min(height - b.radius - 6, cy + Math.sin(theta) * ry - verticalHop)
      );

      if (sprites && sprites[b.spriteIdx]) {
        ctx.save();
        ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
        ctx.shadowBlur = 7;
        ctx.shadowOffsetY = 3;
        ctx.drawImage(
          sprites[b.spriteIdx],
          bx - b.radius,
          by - b.radius,
          b.radius * 2,
          b.radius * 2
        );
        ctx.restore();
      }

      // Keep newly paid number visibly shown in its bubble for ~10s with gentle emerald/gold pulse
      let activeNumber = b.numbers[(seqTickStepRef.current + b.jumpOffset) % b.numbers.length];
      let isNewlyPaidVisible = false;
      const highlights = newlyPaidHighlightRef.current;
      if (highlights.size > 0) {
        for (let k = 0; k < b.numbers.length; k++) {
          const num = b.numbers[k];
          const exp = highlights.get(num);
          if (exp !== undefined) {
            if (exp > now) {
              activeNumber = num;
              isNewlyPaidVisible = true;
              break;
            } else {
              highlights.delete(num);
            }
          }
        }
      }

      if (isNewlyPaidVisible) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 7);
        ctx.save();
        ctx.beginPath();
        ctx.arc(bx, by, b.radius + 3 + pulse * 3, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(16, 185, 129, ${0.55 + pulse * 0.4})`;
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.restore();
      }

      ctx.font = `800 ${
        isNewlyPaidVisible ? (b.radius >= 21 ? 11 : 10) : b.radius >= 21 ? 10.5 : 9.5
      }px "JetBrains Mono", monospace`;
      ctx.fillStyle = isNewlyPaidVisible ? '#064E3B' : '#0F172A';
      ctx.fillText(activeNumber, bx, by + 0.5);
    }

    ctx.restore();
  }, [previewFullScreen]);

  // Draw Round 3 Stage: BIG Dedicated Present-Members Wheel showing 1..N numbers
  const drawPresentBigWheel = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = previewFullScreen
      ? Math.max(2, window.devicePixelRatio || 1)
      : window.devicePixelRatio || 1;
    const size = canvas.width / dpr;
    const cx = size / 2;
    const cy = size / 2;
    const outerRadius = size / 2 - 14;
    const wheelRadius = outerRadius - 12;
    const members = poolRef.current;
    const count = Math.max(1, members.length);

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.2)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius, 0, Math.PI * 2);
    ctx.fillStyle = '#0F172A';
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, outerRadius - 3, 0, Math.PI * 2);
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 3;
    ctx.stroke();

    const slice = (Math.PI * 2) / count;
    const angle = angleRef.current;

    for (let i = 0; i < count; i++) {
      const start = angle + i * slice;
      const end = start + slice;
      const fill = DIAL_COLORS_PRESENT[i % DIAL_COLORS_PRESENT.length];

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, wheelRadius, start, end);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = count > 40 ? 0.9 : 1.4;
      ctx.stroke();

      if (members[i]) {
        const isLightSlice = fill === '#FEF3C7';
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(start + slice / 2);
        ctx.fillStyle = isLightSlice ? '#0F172A' : '#FFFFFF';
        const fontSize =
          count <= 12
            ? 18
            : count <= 22
            ? 15
            : count <= 36
            ? 12
            : count <= 55
            ? 10
            : count <= 75
            ? 8.5
            : 7.5;
        ctx.font = `800 ${fontSize}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(members[i].chitNo, wheelRadius - 14, 0);
        ctx.restore();
      }
    }

    const grad = ctx.createRadialGradient(cx, cy, wheelRadius * 0.12, cx, cy, wheelRadius);
    grad.addColorStop(0, 'rgba(255,255,255,0.14)');
    grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.beginPath();
    ctx.arc(cx, cy, wheelRadius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    for (let i = 0; i < count; i++) {
      const pAngle = angle + i * slice;
      const px = cx + Math.cos(pAngle) * (wheelRadius + 6);
      const py = cy + Math.sin(pAngle) * (wheelRadius + 6);
      ctx.beginPath();
      ctx.arc(px, py, count > 45 ? 2.5 : 3.8, 0, Math.PI * 2);
      ctx.fillStyle = '#FBBF24';
      ctx.fill();
    }

    const hubR = 40;
    ctx.beginPath();
    ctx.arc(cx, cy, hubR, 0, Math.PI * 2);
    ctx.fillStyle = '#B45309';
    ctx.fill();
    ctx.strokeStyle = '#FEF3C7';
    ctx.lineWidth = 2.8;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 11px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('PRESENT', cx, cy - 7);
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillStyle = '#FEF3C7';
    ctx.fillText(`1 to ${presentWheelLimit}`, cx, cy + 9);

    ctx.save();
    ctx.translate(cx, cy - outerRadius + 3);
    ctx.rotate(flapperAngleRef.current);
    ctx.beginPath();
    ctx.moveTo(-13, -11);
    ctx.lineTo(13, -11);
    ctx.lineTo(3.5, 24);
    ctx.lineTo(0, 31);
    ctx.lineTo(-3.5, 24);
    ctx.closePath();
    ctx.fillStyle = '#DC2626';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }, [presentWheelLimit, previewFullScreen]);

  const drawFrame = useCallback(
    (now: number) => {
      if (isPresentRound) drawPresentBigWheel();
      else drawBubbleWheelStage(now);
    },
    [isPresentRound, drawPresentBigWheel, drawBubbleWheelStage]
  );

  // Configure HiDPI canvas for BIGGER full-circle wheel + 360° surrounding bubbles (entire view visible)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = previewFullScreen
      ? Math.max(2, window.devicePixelRatio || 1)
      : window.devicePixelRatio || 1;
    const w = previewFullScreen
      ? isPresentRound
        ? 588
        : 612
      : isPresentRound
      ? 600
      : 640;
    const h = previewFullScreen
      ? isPresentRound
        ? 588
        : 612
      : isPresentRound
      ? 600
      : 620;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.aspectRatio = `${w} / ${h}`;
    drawFrame(performance.now());
  }, [drawFrame, isPresentRound, previewFullScreen, roundType, wheelMembers]);

  const stepAnimation = useCallback(
    (now: number) => {
      if (!lastTimeRef.current) lastTimeRef.current = now;
      const dt = Math.min(0.05, (now - lastTimeRef.current) / 1000);
      lastTimeRef.current = now;
      clockRef.current += dt;

      const activePool = poolRef.current;

      if (isHoldShufflingRef.current) {
        const elapsed = (now - holdStartRef.current) / 1000;
        setHoldElapsedSec(elapsed);
        const chargedPower = Math.min(1, 0.12 + (elapsed / 2.2) * 0.88);
        setHoldPower01(chargedPower);
        const ratchetStep = Math.floor(chargedPower * 18);
        if (ratchetStep !== lastHoldRatchetStepRef.current && ratchetStep > 0) {
          lastHoldRatchetStepRef.current = ratchetStep;
          soundEngine.playRatchetClick(chargedPower);
        }

        const targetVel = Math.min(48, 22 + elapsed * 11);
        velocityRef.current += (targetVel - velocityRef.current) * (1 - Math.exp(-8 * dt));
        angleRef.current += velocityRef.current * dt;

        if (!isPresentRound && activePool.length > 0 && now - lastShuffleTickRef.current >= 70) {
          lastShuffleTickRef.current = now;
          const idx = getUnbiasedCryptoIndex(activePool.length);
          setRollingChitNo(activePool[idx].chitNo);
        }
        if (!isPresentRound && activePool.length > 0 && now - lastWedgeUpdateRef.current >= 75) {
          lastWedgeUpdateRef.current = now;
          wheelWedgeNumbersRef.current = buildLiveWedgeNumbers(activePool, MAIN_WEDGES);
        }
      } else if (isSpinningRef.current) {
        const elapsedMs = now - spinStartTimeRef.current;
        const durationMs = Math.max(1500, spinDurationMsRef.current);
        const t = Math.min(1, elapsedMs / durationMs);

        const ease = 1 - Math.pow(1 - t, 3.4);
        const prevAngle = angleRef.current;
        angleRef.current =
          startAngleRef.current + (targetAngleRef.current - startAngleRef.current) * ease;
        velocityRef.current = Math.max(0, (angleRef.current - prevAngle) / Math.max(0.001, dt));

        if (!isPresentRound && activePool.length > 0 && now - lastShuffleTickRef.current >= 85) {
          lastShuffleTickRef.current = now;
          const pick = activePool[getUnbiasedCryptoIndex(activePool.length)];
          setRollingChitNo(pick.chitNo);
        }
        // Keep central roulette wedge numbers changing live throughout the spin (no early winner spoiler!)
        if (!isPresentRound && activePool.length > 0) {
          const wedgeInterval = t < 0.7 ? 80 : t < 0.9 ? 140 : 210;
          if (now - lastWedgeUpdateRef.current >= wedgeInterval) {
            lastWedgeUpdateRef.current = now;
            const liveWedges = buildLiveWedgeNumbers(activePool, MAIN_WEDGES);
            const secretNo = chosenWinnerRef.current?.chitNo;
            if (secretNo) {
              const topIdx = getTopWedgeIndex(angleRef.current, MAIN_WEDGES);
              if (liveWedges[topIdx] === secretNo) {
                liveWedges[topIdx] =
                  activePool[getUnbiasedCryptoIndex(activePool.length)].chitNo;
              }
            }
            wheelWedgeNumbersRef.current = liveWedges;
          }
        }

        if (t >= 1) {
          velocityRef.current = 0;
          isSpinningRef.current = false;
          flapperAngleRef.current = 0;
          setIsSpinning(false);
          setLiveRpm(0);

          const winner =
            chosenWinnerRef.current || activePool[getUnbiasedCryptoIndex(activePool.length)];
          if (winner) {
            setRollingChitNo(winner.chitNo);
            if (!isPresentRound) {
              const finalWedges = buildLiveWedgeNumbers(activePool, MAIN_WEDGES);
              const topIdx = getTopWedgeIndex(angleRef.current, MAIN_WEDGES);
              finalWedges[topIdx] = winner.chitNo;
              wheelWedgeNumbersRef.current = finalWedges;
              landedWedgeIdxRef.current = topIdx;
            }
          }

          const wasTrial = isTrialSpinRef.current;
          drawFrame(now);

          // Apply any payment updates that arrived during this active spin for the NEXT draw
          if (pendingPoolAfterSpinRef.current) {
            const nextPool = pendingPoolAfterSpinRef.current;
            const queuedNewNos = pendingNewPaidNosRef.current;
            pendingPoolAfterSpinRef.current = null;
            pendingNewPaidNosRef.current = [];
            poolRef.current = nextPool;
            if (!isPresentRound) {
              initGroupedBubbles(nextPool);
              if (queuedNewNos.length > 0) {
                introduceNewlyPaidInBubbles(nextPool, queuedNewNos);
              }
            }
          }

          if (winner) {
            if (settleTimeoutRef.current !== null) window.clearTimeout(settleTimeoutRef.current);
            settleTimeoutRef.current = window.setTimeout(() => {
              isTrialSpinRef.current = false;
              setIsTrialSpin(false);
              onSpinEnd(winner, { ...spinMetaRef.current, isTrial: wasTrial });
            }, isPresentRound ? 220 : 380);
          } else {
            isTrialSpinRef.current = false;
            setIsTrialSpin(false);
          }
        }
      } else if (!isPresentRound && activePool.length > 0 && now - lastWedgeUpdateRef.current >= 1400 && landedWedgeIdxRef.current === -1) {
        // Gentle live shuffle of a couple roulette wedges while idle so pointer area feels alive
        lastWedgeUpdateRef.current = now;
        const fresh = buildLiveWedgeNumbers(activePool, MAIN_WEDGES);
        const topIdx = getTopWedgeIndex(angleRef.current, MAIN_WEDGES);
        const nextWedges = wheelWedgeNumbersRef.current.slice();
        nextWedges[topIdx] = fresh[topIdx];
        const randSlot = getUnbiasedCryptoIndex(MAIN_WEDGES);
        nextWedges[randSlot] = fresh[randSlot];
        wheelWedgeNumbersRef.current = nextWedges;
      }

      const sliceCount = isPresentRound ? Math.max(1, poolRef.current.length) : MAIN_WEDGES;
      const pegSlice = (Math.PI * 2) / sliceCount;
      let rel = (-Math.PI / 2 - angleRef.current) % (Math.PI * 2);
      if (rel < 0) rel += Math.PI * 2;
      const pegIdx = Math.floor(rel / pegSlice);
      if ((isSpinningRef.current || isHoldShufflingRef.current) && pegIdx !== lastPegIdxRef.current) {
        lastPegIdxRef.current = pegIdx;
        const speedNorm = Math.min(1, velocityRef.current / 36);
        flapperAngleRef.current = -(0.18 + speedNorm * 0.4);
        if (now - lastSoundRef.current >= 32) {
          lastSoundRef.current = now;
          soundEngine.playPegTick(speedNorm);
        }
      }
      flapperAngleRef.current += (0 - flapperAngleRef.current) * (1 - Math.exp(-22 * dt));

      const rpm = Math.round((velocityRef.current * 60) / (Math.PI * 2));
      if (rpm > spinMetaRef.current.peakRpm) {
        spinMetaRef.current.peakRpm = rpm;
      }
      if (isSpinningRef.current || isHoldShufflingRef.current) {
        setLiveRpm(rpm);
      }

      drawFrame(now);

      if (!isPresentRound || isSpinningRef.current || isHoldShufflingRef.current) {
        rafRef.current = requestAnimationFrame(stepAnimation);
      } else {
        rafRef.current = null;
      }
    },
    [drawFrame, isPresentRound, onSpinEnd]
  );

  useEffect(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    lastTimeRef.current = 0;
    if (!isPresentRound) {
      rafRef.current = requestAnimationFrame(stepAnimation);
    } else {
      drawFrame(performance.now());
    }
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPresentRound, stepAnimation, drawFrame]);

  const ensureLoopRunning = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    lastTimeRef.current = 0;
    rafRef.current = requestAnimationFrame(stepAnimation);
  }, [stepAnimation]);

  const startDeceleratingToRandomWinner = useCallback(
    (power01: number, isTrial = false) => {
      const activePool = poolRef.current;
      if (activePool.length === 0) return;

      const { winner, originalIndex: winnerIdx } = pickWideJumpWinner(
        activePool,
        isTrial ? [] : recentRoundWinnersRef.current
      );
      chosenWinnerRef.current = winner;
      landedWedgeIdxRef.current = -1;
      isTrialSpinRef.current = isTrial;
      setIsTrialSpin(isTrial);

      // Re-seed bubble jump offsets on every spin so bubbles visibly leap across 1..1400
      bubblesRef.current.forEach((b) => {
        b.jumpOffset = getUnbiasedCryptoIndex(Math.max(1, b.numbers.length));
      });

      const clampedPower = Math.max(0.15, Math.min(1, power01));
      const durationMs = isTrial
        ? 2800 + clampedPower * 1800
        : 3400 + clampedPower * 3200;
      const extraTurns = (isTrial ? 5 : 6) + Math.round(clampedPower * 8);

      const currentAngle = angleRef.current;
      let targetAngle = currentAngle + extraTurns * Math.PI * 2;

      if (isPresentRound) {
        const count = activePool.length;
        const slice = (Math.PI * 2) / count;
        const desiredMod =
          ((-Math.PI / 2 - (winnerIdx + 0.5) * slice) % (Math.PI * 2) + Math.PI * 2) %
          (Math.PI * 2);
        const curMod = ((currentAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const deltaMod = (desiredMod - curMod + Math.PI * 2) % (Math.PI * 2);
        targetAngle = currentAngle + extraTurns * Math.PI * 2 + deltaMod;
      } else {
        // Land centered on a fresh random wedge slot every spin in Rounds 1 & 2
        const targetSlot = getUnbiasedCryptoIndex(MAIN_WEDGES);
        const slice = (Math.PI * 2) / MAIN_WEDGES;
        const desiredMod =
          ((-Math.PI / 2 - (targetSlot + 0.5) * slice) % (Math.PI * 2) + Math.PI * 2) %
          (Math.PI * 2);
        const curMod = ((currentAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const deltaMod = (desiredMod - curMod + Math.PI * 2) % (Math.PI * 2);
        targetAngle = currentAngle + extraTurns * Math.PI * 2 + deltaMod;
      }

      startAngleRef.current = currentAngle;
      targetAngleRef.current = targetAngle;
      spinStartTimeRef.current = performance.now();
      spinDurationMsRef.current = durationMs;

      isSpinningRef.current = true;
      isHoldShufflingRef.current = false;
      setHoldPower01(0);

      const estInitialVel = ((targetAngle - currentAngle) * 3.4) / (durationMs / 1000);
      spinMetaRef.current = {
        powerPercent: Math.round(clampedPower * 100),
        peakRpm: Math.round((estInitialVel * 60) / (Math.PI * 2)),
        isTrial,
      };

      setIsSpinning(true);
      setIsHoldShuffling(false);
      soundEngine.playStrikeLaunch(clampedPower);
      ensureLoopRunning();
    },
    [ensureLoopRunning, isPresentRound]
  );

  const handleHoldStart = () => {
    if (isSpinning || isRoundComplete || wheelMembers.length === 0) return;
    isHoldShufflingRef.current = true;
    holdStartRef.current = performance.now();
    lastHoldRatchetStepRef.current = -1;
    landedWedgeIdxRef.current = -1;
    setHoldElapsedSec(0);
    setHoldPower01(0.12);
    setIsHoldShuffling(true);
    ensureLoopRunning();
  };

  const handleHoldRelease = () => {
    if (!isHoldShufflingRef.current) return;
    const heldSec = (performance.now() - holdStartRef.current) / 1000;
    const power01 = Math.min(1, Math.max(0.28, 0.12 + (heldSec / 2.2) * 0.88));
    setHoldElapsedSec(0);
    setHoldPower01(0);
    startDeceleratingToRandomWinner(power01, false);
  };

  const handlePowerBarStrike = (power01: number) => {
    if (isSpinning || isHoldShuffling || isRoundComplete || wheelMembers.length === 0) return;
    startDeceleratingToRandomWinner(power01, false);
  };

  const handleQuickShuffle = useCallback(() => {
    if (isSpinning || isHoldShuffling || isRoundComplete || wheelMembers.length === 0) return;
    const randPower = 0.62 + getUnbiasedCryptoIndex(32) / 100;
    startDeceleratingToRandomWinner(randPower, false);
  }, [isSpinning, isHoldShuffling, isRoundComplete, wheelMembers.length, startDeceleratingToRandomWinner]);

  const handleTrialShuffle = useCallback(() => {
    if (isSpinning || isHoldShuffling || wheelMembers.length === 0) return;
    const randPower = 0.58 + getUnbiasedCryptoIndex(30) / 100;
    startDeceleratingToRandomWinner(randPower, true);
  }, [isSpinning, isHoldShuffling, wheelMembers.length, startDeceleratingToRandomWinner]);

  // Expose Quick Shuffle & Trial Shuffle triggers to the top-right corner dock
  useEffect(() => {
    if (!actionsRef) return;
    actionsRef.current = {
      quickShuffle: handleQuickShuffle,
      trialShuffle: handleTrialShuffle,
    };
    return () => {
      actionsRef.current = null;
    };
  }, [actionsRef, handleQuickShuffle, handleTrialShuffle]);

  useEffect(() => {
    onActivityChange?.({ isSpinning, isHoldShuffling, isTrialSpin });
  }, [onActivityChange, isSpinning, isHoldShuffling, isTrialSpin]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (settleTimeoutRef.current !== null) window.clearTimeout(settleTimeoutRef.current);
      if (lastBubbleHighlightTimerRef.current !== null) {
        window.clearTimeout(lastBubbleHighlightTimerRef.current);
      }
    };
  }, []);

  const activeCount = wheelMembers.length;
  const bubbleCountDisplay = Math.min(40, activeCount);
  const perBubbleApprox = bubbleCountDisplay > 0 ? Math.ceil(activeCount / bubbleCountDisplay) : 0;
  const disabled = isSpinning || isRoundComplete || activeCount === 0;

  if (previewFullScreen) {
    return (
      <div
        className={`relative flex-1 min-h-0 w-full flex flex-col lg:flex-row items-center justify-center overflow-hidden ${
          isPresentRound
            ? 'bg-linear-to-br from-amber-50/70 via-white to-emerald-50/50'
            : 'bg-linear-to-br from-slate-50/60 via-white to-emerald-50/30'
        }`}
      >
        {/* Top-Left Floating Live Info Badge (keeps full screen height for the wheel) */}
        <div className="pointer-events-none absolute top-2.5 left-3 z-10 flex flex-col items-start gap-1.5 max-w-[260px]">
          <div className="bg-white/90 backdrop-blur-sm border border-slate-200/80 rounded-xl px-3 py-2 shadow-xs">
            <h2 className="font-display text-xs sm:text-sm font-extrabold text-slate-900 leading-tight">
              {roundTitle}
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] sm:text-xs tabular-nums mt-0.5">
              <span>
                <span className="text-slate-500">Pool: </span>
                <strong className="font-mono text-slate-900">{activeCount}</strong>
              </span>
              <span className="text-slate-300">·</span>
              <span>
                <strong className="font-mono text-emerald-700">
                  {roundWinnersCount}/{roundTarget}
                </strong>
              </span>
              <span className="text-slate-300">·</span>
              <span className="font-mono font-bold text-amber-700">
                {isSpinning || isHoldShuffling
                  ? `${liveRpm} RPM`
                  : isPresentRound
                  ? 'Ready'
                  : `Live: ${rollingChitNo}`}
              </span>
            </div>
          </div>

          {isTrialSpin && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-100/95 text-sky-900 border border-sky-300 text-[11px] font-bold shadow-xs">
              <FlaskConical className="w-3 h-3" />
              Trial Shuffle (Not Saved)
            </span>
          )}
          {!isPresentRound && recentPaidNotice.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100/95 text-emerald-900 border border-emerald-300 text-[11px] font-bold tabular-nums shadow-xs">
              Added: {recentPaidNotice.map((n) => `#${n}`).join(', ')}
            </span>
          )}
        </div>

        {/* Giant Edge-to-Edge Centered Wheel Canvas */}
        <div className="flex-1 min-h-0 h-full w-full flex items-center justify-center overflow-hidden p-0">
          <canvas
            ref={canvasRef}
            className="select-none block h-full w-auto max-h-full max-w-full"
            aria-label={`${roundTitle} full-screen wheel preview`}
          />
        </div>

        {/* Floating Bottom-Right Control Dock on Desktop / Compact Row on Mobile */}
        <div className="shrink-0 w-full lg:w-auto flex flex-row lg:flex-col items-stretch justify-center gap-2 px-3 pb-2.5 pt-1 lg:p-0 lg:absolute lg:bottom-4 lg:right-4 z-10">
          <button
            type="button"
            disabled={isSpinning || isHoldShuffling || activeCount === 0}
            onClick={handleTrialShuffle}
            className="min-h-[46px] px-4 py-2 rounded-xl border border-sky-300 bg-sky-50/95 hover:bg-sky-100 active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed text-sky-900 font-display font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-all whitespace-nowrap cursor-pointer"
          >
            <FlaskConical className="w-4 h-4 text-sky-700 shrink-0" />
            <span>{isTrialSpin && isSpinning ? 'Running Trial...' : 'Trial Shuffle'}</span>
          </button>

          <button
            type="button"
            disabled={disabled || isHoldShuffling}
            onClick={handleQuickShuffle}
            className="min-h-[50px] px-5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 active:scale-[0.98] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-display font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-md transition-all whitespace-nowrap cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current shrink-0" />
            <span>{isSpinning && !isTrialSpin ? 'Shuffling...' : 'Quick Shuffle'}</span>
          </button>

          <button
            type="button"
            disabled={disabled}
            onPointerDown={(e) => {
              if (disabled) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              handleHoldStart();
            }}
            onPointerUp={(e) => {
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              handleHoldRelease();
            }}
            onPointerCancel={handleHoldRelease}
            className={`relative overflow-hidden min-h-[50px] px-5 py-2.5 rounded-xl font-display font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-2 select-none touch-none shadow-md transition-all whitespace-nowrap cursor-pointer ${
              disabled
                ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                : isHoldShuffling
                ? 'bg-amber-700 text-white scale-[0.98] ring-4 ring-amber-400/35'
                : 'bg-amber-600 hover:bg-amber-700 text-white active:scale-[0.98]'
            }`}
          >
            {isHoldShuffling && (
              <div
                className="pointer-events-none absolute inset-y-0 left-0 bg-linear-to-r from-amber-500 via-orange-500 to-rose-500 opacity-75 transition-none"
                style={{ width: `${Math.round(holdPower01 * 100)}%` }}
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-2">
              {isHoldShuffling ? (
                <Zap className="w-4 h-4 shrink-0 fill-current" />
              ) : (
                <Hand className="w-4 h-4 shrink-0" />
              )}
              <span>
                {isHoldShuffling
                  ? `Release! ${Math.round(holdPower01 * 100)}%`
                  : isSpinning && !isTrialSpin
                  ? 'Picking Winner...'
                  : 'Hold & Strike'}
              </span>
            </span>
          </button>

          {isRoundComplete && nextRoundLabel && onNextRound && (
            <button
              type="button"
              onClick={onNextRound}
              className="min-h-[46px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Flame className="w-4 h-4 text-amber-400" />
              Next Round →
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`rounded-2xl border p-3 sm:p-4 shadow-xs transition-colors flex flex-col lg:h-full lg:min-h-0 ${
        isPresentRound
          ? 'bg-linear-to-br from-amber-50/70 via-white to-emerald-50/50 border-amber-300'
          : 'bg-linear-to-br from-slate-50/60 via-white to-emerald-50/30 border-slate-200'
      }`}
    >
      {/* Compact Round Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-200/80 shrink-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
            {roundTitle}
          </h2>
          {isTrialSpin && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-100 text-sky-800 border border-sky-300 text-[11px] font-bold">
              <FlaskConical className="w-3 h-3" />
              Trial Shuffle (Not Saved)
            </span>
          )}
          {!isPresentRound && recentPaidNotice.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-bold tabular-nums">
              Added to Bubbles: {recentPaidNotice.map((n) => `#${n}`).join(', ')}
            </span>
          )}
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            {isPresentRound
              ? `Big Wheel · Numbers 1 to ${presentWheelLimit} (${activeCount} left)`
              : `${bubbleCountDisplay} 3D Bubbles · Live Roulette · Wide-Range Shuffle (${activeCount} Paid)`}
          </span>
        </div>

        <div className="flex items-center gap-3 text-xs tabular-nums">
          <span>
            <span className="text-slate-500">Paid Pool: </span>
            <strong className="font-mono text-slate-900">{activeCount}</strong>
          </span>
          <span className="text-slate-300">·</span>
          <span>
            <span className="text-slate-500">Progress: </span>
            <strong className="font-mono text-emerald-700">
              {roundWinnersCount}/{roundTarget}
            </strong>
          </span>
          <span className="text-slate-300">·</span>
          <span className="font-mono font-semibold text-amber-700">
            {isSpinning || isHoldShuffling ? `${liveRpm} RPM` : isPresentRound ? 'Ready' : `Live: ${rollingChitNo}`}
          </span>
        </div>
      </div>

      {/* Main Stage Row: Big Wheel on Left + Tall Game-Style Pulling Lever Right Beside It */}
      <div className="flex flex-col lg:flex-row items-center lg:items-start justify-between gap-6 lg:gap-8 py-2">
        <div className="flex-1 min-w-0 flex flex-col items-center lg:items-center justify-center w-full">
          <div className="w-full flex items-center justify-center lg:justify-start">
            <canvas
              ref={canvasRef}
              className={`select-none rounded-2xl w-full h-auto ${
                isPresentRound ? 'max-w-[640px]' : 'max-w-[700px]'
              }`}
              aria-label={`${roundTitle} spinning wheel stage`}
            />
          </div>

          {/* Primary Big Button Row: Hold & Strike (Quick Shuffle & Trial Shuffle are in top-right corner) */}
          <div className="grid grid-cols-1 gap-3.5 mt-3.5 w-full max-w-[700px] lg:self-start shrink-0">

            <button
              type="button"
              disabled={disabled}
              onPointerDown={(e) => {
                if (disabled) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                handleHoldStart();
              }}
              onPointerUp={(e) => {
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // ignore
                }
                handleHoldRelease();
              }}
              onPointerCancel={handleHoldRelease}
              className={`relative overflow-hidden min-h-[76px] sm:min-h-[84px] py-4 px-6 rounded-2xl font-display font-extrabold text-lg sm:text-xl inline-flex items-center justify-center gap-3 select-none touch-none shadow-md transition-all whitespace-nowrap cursor-pointer ${
                disabled
                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                  : isHoldShuffling
                  ? 'bg-amber-700 text-white scale-[0.98] ring-4 ring-amber-400/35'
                  : 'bg-amber-600 hover:bg-amber-700 text-white active:scale-[0.98]'
              }`}
            >
              {/* Rising charge fill inside Hold & Strike button */}
              {isHoldShuffling && (
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 bg-linear-to-r from-amber-500 via-orange-500 to-rose-500 opacity-75 transition-none"
                  style={{ width: `${Math.round(holdPower01 * 100)}%` }}
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-3">
                {isHoldShuffling ? (
                  <Zap className="w-6 h-6 shrink-0 fill-current" />
                ) : (
                  <Hand className="w-6 h-6 shrink-0" />
                )}
                <span>
                  {isHoldShuffling
                    ? `Release! ${Math.round(holdPower01 * 100)}% (${holdElapsedSec.toFixed(1)}s)`
                    : isSpinning && !isTrialSpin
                    ? 'Picking Winner...'
                    : 'Hold & Strike'}
                </span>
              </span>
            </button>
          </div>

          {/* Secondary Utility Row: Delete Last Draw + Next Round */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 mt-2.5 w-full max-w-[700px] lg:self-start shrink-0">

            <button
              type="button"
              disabled={!lastWinner || isSpinning || isHoldShuffling}
              onClick={onDeleteLastDraw}
              title={
                lastWinner
                  ? `Undo and delete last drawn #${lastWinner.chitNo}`
                  : 'No draw to delete yet'
              }
              className="py-2.5 px-4 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed text-rose-800 font-display font-semibold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap tabular-nums"
            >
              <Undo2 className="w-3.5 h-3.5 text-rose-700" />
              {lastWinner ? `Delete Last Draw (#${lastWinner.chitNo})` : 'Delete Last Draw'}
            </button>

            {isRoundComplete && nextRoundLabel && onNextRound && (
              <button
                type="button"
                onClick={onNextRound}
                className="py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                Next: {nextRoundLabel} →
              </button>
            )}
          </div>

          {activeCount === 0 && !isRoundComplete && (
            <div className="mt-1.5 text-xs font-medium text-rose-700 flex items-center gap-1.5 shrink-0 lg:self-start">
              <Gauge className="w-3.5 h-3.5" />
              No eligible paid numbers left in this round. Open Admin Panel to update.
            </div>
          )}
        </div>

        {/* Right: Tall Big Game-Style Pulling Lever (fills the area right beside the wheel) */}
        <div className="flex items-start justify-center w-full lg:w-[340px] xl:w-[360px] shrink-0">
          <PowerStrikeBar
            disabled={disabled || isHoldShuffling}
            memberCount={activeCount}
            currentRpm={liveRpm}
            externalPower01={holdPower01}
            isExternalHolding={isHoldShuffling}
            onStrike={handlePowerBarStrike}
          />
        </div>
      </div>
    </div>
  );
};
