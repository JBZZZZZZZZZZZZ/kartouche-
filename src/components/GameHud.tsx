import React, { useCallback, useEffect, useState } from 'react';
import {
  Bomb,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Coins,
  CornerUpLeft,
  Feather,
  Flame,
  Gauge,
  Gem,
  Magnet,
  Pause,
  Radio,
  RotateCcw,
  Shield,
  Skull,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CameraMode,
  GameMode,
  ItemThrowDirection,
  ItemType,
  MinimapPoint,
  MinimapRacer,
  PlayerHudSnapshot,
  SplitOrientation,
} from '../game/types';

interface GameHudProps {
  mode: GameMode;
  huds: PlayerHudSnapshot[];
  circuitName: string;
  minimapTrack: MinimapPoint[];
  minimapRacers: MinimapRacer[];
  splitOrientation: SplitOrientation;
  cameraMode: CameraMode;
  audioEnabled: boolean;
  autoThrottle: boolean;
  onPause: () => void;
  onRestart: () => void;
  onToggleAudio: () => void;
  onToggleAutoThrottle: () => void;
  onCycleCamera: () => void;
  onRecover: (localIdx: number) => void;
  onTouch: (
    localIdx: number,
    ctrl: 'left' | 'right' | 'throttle' | 'brake' | 'drift' | 'item',
    active: boolean,
    throwDir?: ItemThrowDirection
  ) => void;
  onTouchJoystick: (localIdx: number, steerAnalog: number, driveAnalog: number) => void;
}

const MushroomIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M4 13c0-5 3.6-9 8-9s8 4 8 9z" fill="#ef4444" stroke="#ffffff" strokeWidth="1.2" />
    <circle cx="9" cy="8.5" r="1.8" fill="#fef9c3" />
    <circle cx="15" cy="9.5" r="1.5" fill="#fef9c3" />
    <rect x="8.2" y="13" width="7.6" height="6.8" rx="2.5" fill="#fef3c7" stroke="#b45309" strokeWidth="1.1" />
    <circle cx="10.6" cy="16" r="0.9" fill="#0f172a" />
    <circle cx="13.4" cy="16" r="0.9" fill="#0f172a" />
  </svg>
);

const BananaIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <rect x="11" y="2.8" width="2.2" height="3.2" rx="0.8" fill="#78350f" />
    <path d="M12 5.5c1.8 4 4.8 9.2 8.2 12.2-2.6 1.2-4.8.4-6.4-1.6-1 1.4-2.6 1.4-3.6 0-1.6 2-3.8 2.8-6.4 1.6 3.4-3 6.4-8.2 8.2-12.2z" fill="#facc15" stroke="#a16207" strokeWidth="1.2" strokeLinejoin="round" />
  </svg>
);

const makeShellIcon = (domeHex: string, patchHex: string, edgeHex: string): React.FC<{ className?: string }> =>
  ({ className }) => (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M4.5 14.5C4.5 8.8 7.8 5 12 5s7.5 3.8 7.5 9.5z" fill={domeHex} stroke={edgeHex} strokeWidth="1.2" />
      <polygon points="12,6.8 15.2,9.2 14.2,13 9.8,13 8.8,9.2" fill={patchHex} stroke="#0f172a" strokeWidth="1" />
      <rect x="3.5" y="14" width="17" height="4.2" rx="2.1" fill="#f8fafc" stroke="#1e293b" strokeWidth="1.1" />
    </svg>
  );

const GreenShellIcon = makeShellIcon('#16a34a', '#4ade80', '#dcfce7');
const RedShellIcon = makeShellIcon('#dc2626', '#fca5a5', '#fee2e2');
const BlueShellIcon = makeShellIcon('#2563eb', '#93c5fd', '#dbeafe');

const ITEM_META: Record<
  ItemType,
  { label: string; color: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  mushroom: { label: 'CHAMP.', color: 'text-red-300', Icon: MushroomIcon },
  banana: { label: 'BANANE', color: 'text-yellow-300', Icon: BananaIcon },
  shell: { label: 'VERTE', color: 'text-emerald-300', Icon: GreenShellIcon },
  'red-shell': { label: 'ROUGE', color: 'text-rose-300', Icon: RedShellIcon },
  'blue-shell': { label: 'BLEUE', color: 'text-blue-300', Icon: BlueShellIcon },
  star: { label: 'ÉTOILE', color: 'text-amber-300', Icon: Star },
  'bullet-bill': { label: 'BALLE', color: 'text-slate-100', Icon: Flame },
  'bob-omb': { label: 'BOMBE', color: 'text-orange-300', Icon: Bomb },
  feather: { label: 'PLUME', color: 'text-sky-200', Icon: Feather },
  'ice-flower': { label: 'GLACE', color: 'text-cyan-300', Icon: Snowflake },
  kamek: { label: 'KAMEK', color: 'text-purple-300', Icon: Gem },
  'mega-turbo': { label: 'TRIPLE', color: 'text-orange-300', Icon: Sparkles },
  shield: { label: 'ÉGIDE', color: 'text-emerald-300', Icon: Shield },
  magnet: { label: 'AIMANT', color: 'text-yellow-300', Icon: Magnet },
  emp: { label: 'IEM', color: 'text-sky-300', Icon: Radio },
  curse: { label: 'MALUS', color: 'text-purple-300', Icon: Skull },
};

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec % 1) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${d}`;
}

function rankColorClass(rank: number): string {
  if (rank === 1) return 'text-amber-300';
  if (rank === 2) return 'text-slate-100';
  if (rank === 3) return 'text-orange-300';
  return 'text-white';
}

function rankSuffix(rank: number): string {
  return rank === 1 ? 'er' : 'e';
}

const THROWABLE_ITEMS = new Set<ItemType>(['shell', 'red-shell', 'banana', 'ice-flower', 'bob-omb']);
const ROULETTE_CYCLE: ItemType[] = ['mushroom', 'shell', 'red-shell', 'banana', 'star', 'bob-omb', 'ice-flower', 'feather'];

interface SwipeItemButtonProps {
  hud: PlayerHudSnapshot;
  localIdx: number;
  compact?: boolean;
  rotated?: boolean;
  showKeyHint?: boolean;
  onTrigger: (localIdx: number, dir: ItemThrowDirection) => void;
}

const SwipeItemButton: React.FC<SwipeItemButtonProps> = ({
  hud,
  localIdx,
  compact = false,
  rotated = false,
  showKeyHint = false,
  onTrigger,
}) => {
  const [dragDir, setDragDir] = useState<'none' | 'forward' | 'backward'>('none');
  const [rouletteIdx, setRouletteIdx] = useState(0);
  const startRef = React.useRef<{ y: number; active: boolean }>({ y: 0, active: false });

  useEffect(() => {
    if (!hud.itemSpinning) return;
    const id = window.setInterval(() => {
      setRouletteIdx((prev) => (prev + 1) % ROULETTE_CYCLE.length);
    }, 85);
    return () => window.clearInterval(id);
  }, [hud.itemSpinning]);

  const canUse = Boolean(hud.item && !hud.itemSpinning);
  const isThrowable = Boolean(hud.item && THROWABLE_ITEMS.has(hud.item));
  const displayedType = hud.itemSpinning ? ROULETTE_CYCLE[rouletteIdx] : hud.item;
  const meta = displayedType ? ITEM_META[displayedType] : null;
  const Icon = meta?.Icon;

  const sizeClass = compact ? 'h-14 w-14' : 'h-[74px] w-[74px]';
  const iconClass = compact ? 'h-6 w-6' : 'h-8 w-8';

  const ringStyle = hud.itemSpinning
    ? 'border-amber-300/90 bg-slate-950/35 shadow-[0_0_22px_rgba(251,191,36,0.55)] animate-pulse'
    : canUse
    ? hud.rearGuardActive
      ? 'border-emerald-300 bg-emerald-950/30 shadow-[0_0_24px_rgba(52,211,153,0.65)]'
      : 'border-amber-300 bg-amber-950/28 shadow-[0_0_24px_rgba(251,191,36,0.72)]'
    : 'border-white/30 bg-slate-950/24';

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.blur();
    if (!canUse) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors on synthetic events
    }
    startRef.current = { y: e.clientY, active: true };
    setDragDir('none');
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!startRef.current.active) return;
    let dy = e.clientY - startRef.current.y;
    if (rotated) dy = -dy;
    if (isThrowable && dy < -11) {
      setDragDir('forward');
    } else if (isThrowable && dy > 11) {
      setDragDir('backward');
    } else {
      setDragDir('none');
    }
  };

  const finishPointer = (clientY: number) => {
    if (!startRef.current.active) return;
    startRef.current.active = false;
    let dy = clientY - startRef.current.y;
    if (rotated) dy = -dy;
    const chosenDir: ItemThrowDirection =
      isThrowable && dy < -11 ? 'forward' : isThrowable && dy > 11 ? 'backward' : 'auto';
    setDragDir('none');
    if (canUse) onTrigger(localIdx, chosenDir);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    finishPointer(e.clientY);
  };

  const handleQuickThrow = (dir: ItemThrowDirection) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.blur();
    if (!canUse) return;
    startRef.current.active = false;
    setDragDir('none');
    onTrigger(localIdx, dir);
  };

  return (
    <div className="relative flex flex-col items-center justify-center">
      {/* Tappable + swipe-responsive forward throw button */}
      {isThrowable && canUse && (
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={handleQuickThrow('forward')}
          aria-label="Lancer vers l'avant"
          title="Lancer vers l'avant (↑ + E)"
          className={`touch-game pointer-events-auto absolute -top-7 z-10 inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[9px] font-black tracking-wider transition-all cursor-pointer ${
            dragDir === 'forward'
              ? 'scale-110 border-amber-300 bg-amber-400 text-slate-950 shadow'
              : 'border-white/35 bg-slate-950/65 text-amber-200 hover:border-amber-300 hover:bg-amber-400 hover:text-slate-950'
          }`}
        >
          <ChevronUp className="h-3 w-3 shrink-0" />
          <span>{dragDir === 'forward' || !compact ? 'AV' : '▲'}</span>
        </button>
      )}

      <button
        type="button"
        tabIndex={-1}
        disabled={!canUse && !hud.itemSpinning}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onLostPointerCapture={handlePointerEnd}
        onPointerCancel={() => {
          startRef.current.active = false;
          setDragDir('none');
        }}
        aria-label={meta && canUse ? `Utiliser ${meta.label} (glisser haut avant, bas arrière)` : 'Objet'}
        className={`touch-game pointer-events-auto relative flex ${sizeClass} flex-col items-center justify-center rounded-full border-[3px] transition-transform cursor-pointer ${ringStyle} ${
          dragDir === 'forward'
            ? '-translate-y-1.5 scale-105'
            : dragDir === 'backward'
            ? 'translate-y-1.5 scale-105'
            : canUse
            ? 'active:scale-95'
            : ''
        }`}
      >
        {meta && Icon ? (
          <>
            <Icon
              className={`${iconClass} drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)] ${
                hud.itemSpinning ? 'opacity-85 scale-90 transition-transform' : meta.color
              }`}
            />
            {!compact && !hud.itemSpinning && (
              <span className="mt-0.5 text-[8px] font-extrabold tracking-wider text-white hud-stroke-sm">
                {meta.label}
              </span>
            )}
            {hud.itemCharges > 1 && !hud.itemSpinning && (
              <span className="absolute -right-1 -top-1 rounded-full border border-slate-950 bg-orange-400 px-1.5 py-0.5 font-mono-num text-[9px] font-black text-slate-950 shadow">
                x{hud.itemCharges}
              </span>
            )}
            {hud.rearGuardActive && !hud.itemSpinning && (
              <span
                className="absolute -left-1 -top-1 rounded-full border border-slate-950 bg-emerald-400 p-0.5 text-slate-950 shadow"
                title="Protection arrière active"
              >
                <Shield className="h-2.5 w-2.5" />
              </span>
            )}
          </>
        ) : (
          <span className="font-display text-xs font-extrabold italic tracking-wide text-white/75 hud-stroke-sm">
            OBJET
          </span>
        )}
        {showKeyHint && canUse && (
          <span className="absolute -bottom-2 rounded-full bg-amber-400 px-1.5 font-mono-num text-[8px] font-black text-slate-950 shadow">
            {localIdx === 0 ? 'E' : 'F'}
          </span>
        )}
      </button>

      {/* Tappable + swipe-responsive backward throw button */}
      {isThrowable && canUse && (
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={handleQuickThrow('backward')}
          aria-label="Lancer vers l'arrière"
          title="Lancer vers l'arrière (↓ + E)"
          className={`touch-game pointer-events-auto absolute -bottom-7 z-10 inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[9px] font-black tracking-wider transition-all cursor-pointer ${
            dragDir === 'backward'
              ? 'scale-110 border-rose-300 bg-rose-500 text-white shadow'
              : 'border-white/35 bg-slate-950/65 text-rose-200 hover:border-rose-300 hover:bg-rose-500 hover:text-white'
          }`}
        >
          <ChevronDown className="h-3 w-3 shrink-0" />
          <span>{dragDir === 'backward' || !compact ? 'AR' : '▼'}</span>
        </button>
      )}
    </div>
  );
};

export const GameHud: React.FC<GameHudProps> = React.memo(({
  mode,
  huds,
  circuitName,
  minimapTrack,
  minimapRacers,
  splitOrientation,
  cameraMode,
  audioEnabled,
  autoThrottle,
  onPause,
  onRestart,
  onToggleAudio,
  onToggleAutoThrottle,
  onCycleCamera,
  onRecover,
  onTouch,
  onTouchJoystick,
}) => {
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [isShortLandscape, setIsShortLandscape] = useState(false);
  const [activeBtns, setActiveBtns] = useState<Record<string, boolean>>({});
  const [joystickPos, setJoystickPos] = useState<Record<number, { x: number; y: number }>>({});

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia?.('(pointer: coarse)');
    const sync = () => {
      setIsTouchDevice(Boolean(mq?.matches || window.innerWidth < 1024));
      setIsShortLandscape(window.innerHeight < 520 && window.innerWidth >= 600);
    };
    sync();
    window.addEventListener('resize', sync);
    mq?.addEventListener?.('change', sync);
    return () => {
      window.removeEventListener('resize', sync);
      mq?.removeEventListener?.('change', sync);
    };
  }, []);

  const setCtrl = useCallback(
    (
      localIdx: number,
      ctrl: 'left' | 'right' | 'throttle' | 'brake' | 'drift' | 'item',
      active: boolean,
      throwDir?: ItemThrowDirection
    ) => {
      const key = `${localIdx}:${ctrl}`;
      setActiveBtns((prev) => (prev[key] === active ? prev : { ...prev, [key]: active }));
      onTouch(localIdx, ctrl, active, throwDir);
    },
    [onTouch]
  );

  const handleItemTrigger = useCallback(
    (localIdx: number, dir: ItemThrowDirection) => {
      onTouch(localIdx, 'item', true, dir);
      onTouch(localIdx, 'item', false);
    },
    [onTouch]
  );

  // Central 360° analog thumb joystick:
  // drag UP => driveAnalog +1 (accelerate), DOWN => -1 (brake/reverse), LEFT => steerAnalog +1, RIGHT => -1
  // When rotated (top split-screen face-to-face cell with CSS rotate-180), viewport dx/dy are inverted.
  const handleJoystickPointer = useCallback(
    (localIdx: number, e: React.PointerEvent<HTMLDivElement>, rotated = false) => {
      if (e.type === 'pointerdown') {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      if (e.type === 'pointerup' || e.type === 'pointercancel' || e.type === 'lostpointercapture') {
        setJoystickPos((prev) => ({ ...prev, [localIdx]: { x: 0, y: 0 } }));
        onTouchJoystick(localIdx, 0, 0);
        return;
      }
      if (e.buttons === 0 && e.pointerType === 'mouse') return;
      const rect = e.currentTarget.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxR = Math.max(22, rect.width * 0.36);
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      if (rotated) {
        dx = -dx;
        dy = -dy;
      }
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      const nx = dx / maxR;
      const ny = dy / maxR;
      setJoystickPos((prev) => ({ ...prev, [localIdx]: { x: nx, y: ny } }));
      // Physics convention: +1 = left, -1 = right; driveAnalog: +1 = forward, -1 = reverse
      const distNorm = Math.hypot(nx, ny);
      const steerOut = Math.abs(nx) < 0.08 ? 0 : -nx;
      let driveOut = 0;
      if (distNorm >= 0.14) {
        if (ny <= 0.18) {
          // Maintain smooth forward momentum while turning left/right so cornering never stalls the kart
          driveOut = Math.min(1, Math.max(-ny, Math.abs(nx) * 0.78));
        } else {
          driveOut = -Math.min(1, (ny - 0.14) / 0.86);
        }
      }
      onTouchJoystick(localIdx, steerOut, driveOut);
    },
    [onTouchJoystick]
  );

  const p1 = huds[0];
  if (!p1) return null;

  const viewCount = huds.length;
  const trackPath =
    minimapTrack.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') + ' Z';

  const renderItemSlot = (hud: PlayerHudSnapshot, localIdx: number, compact = false, rotated = false) => (
    <SwipeItemButton
      hud={hud}
      localIdx={localIdx}
      compact={compact}
      rotated={rotated}
      showKeyHint={!compact && !isTouchDevice}
      onTrigger={handleItemTrigger}
    />
  );

  // Pure floating translucent track minimap — ZERO opaque dark box!
  const renderMinimapBox = (sizeClass: string) => (
    <div className={`${sizeClass} pointer-events-none select-none`}>
      <svg viewBox="0 0 100 100" className="h-full w-full overflow-visible drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]" aria-label="Mini-carte du circuit">
        {/* Crisp thin dark casing stroke for readability on bright desert/snow skies */}
        <path d={trackPath} fill="none" stroke="rgba(8,12,20,0.72)" strokeWidth="8.2" strokeLinejoin="round" strokeLinecap="round" />
        {/* Clean translucent white/racing track stroke */}
        <path d={trackPath} fill="none" stroke="rgba(255,255,255,0.88)" strokeWidth="3.4" strokeLinejoin="round" strokeLinecap="round" />
        {/* Draw AI first, then remote/local humans on top so players are never hidden */}
        {[...minimapRacers]
          .sort((a, b) => Number(Boolean(a.isHuman || a.isLocal)) - Number(Boolean(b.isHuman || b.isLocal)) || Number(a.isPrimary) - Number(b.isPrimary))
          .map((r) => {
            const isHuman = Boolean(r.isHuman || r.isLocal);
            if (isHuman && !r.isPrimary) {
              return (
                <g key={r.id}>
                  <polygon
                    points={`${r.x},${r.y - 6.8} ${r.x + 6.8},${r.y} ${r.x},${r.y + 6.8} ${r.x - 6.8},${r.y}`}
                    fill={r.color}
                    stroke="#fde047"
                    strokeWidth="2.1"
                    strokeLinejoin="round"
                  />
                  {r.humanLabel && (
                    <text
                      x={r.x}
                      y={r.y - 9.5}
                      textAnchor="middle"
                      fontSize="8.8"
                      fontWeight="900"
                      fill="#fde047"
                      stroke="#080c14"
                      strokeWidth="2.4"
                      paintOrder="stroke"
                    >
                      {r.humanLabel}
                    </text>
                  )}
                </g>
              );
            }
            if (r.isPrimary) {
              return (
                <g key={r.id}>
                  <circle cx={r.x} cy={r.y} r="8.6" fill="none" stroke="#080c14" strokeWidth="3.4" />
                  <circle cx={r.x} cy={r.y} r="8.6" fill="none" stroke="#fde047" strokeWidth="1.9" />
                  <circle cx={r.x} cy={r.y} r="5.6" fill={r.color} stroke="#ffffff" strokeWidth="2" />
                </g>
              );
            }
            return (
              <circle
                key={r.id}
                cx={r.x}
                cy={r.y}
                r={3.5}
                fill={r.color}
                stroke="#080c14"
                strokeWidth="1.2"
              />
            );
          })}
      </svg>
    </div>
  );

  const renderTouchControls = (
    localIdx: number,
    colorHex: string,
    compact = false,
    showItemButton = false,
    hud?: PlayerHudSnapshot,
    rotated = false,
    splitLayout = false
  ) => {
    const brakeOn = Boolean(activeBtns[`${localIdx}:brake`]);
    const joy = joystickPos[localIdx] ?? { x: 0, y: 0 };
    const joySize = compact ? 'h-[92px] w-[92px]' : 'h-[132px] w-[132px]';
    const knobSize = compact ? 'h-9 w-9' : 'h-12 w-12';
    const knobShiftPx = compact ? 25 : 38;
    const driftTier = hud?.driftTier ?? 0;
    const pushingUp = joy.y < -0.18;
    const pushingDown = joy.y > 0.22;
    const pushingLeft = joy.x < -0.2;
    const pushingRight = joy.x > 0.2;

    const joyRingClass =
      driftTier === 3
        ? 'border-fuchsia-400 shadow-[0_0_20px_rgba(232,121,249,0.7)]'
        : driftTier === 2
        ? 'border-amber-400 shadow-[0_0_18px_rgba(251,191,36,0.65)]'
        : driftTier === 1
        ? 'border-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.6)]'
        : pushingUp
        ? 'border-emerald-400/80 shadow-[0_0_14px_rgba(52,211,153,0.45)]'
        : pushingDown
        ? 'border-rose-400/80 shadow-[0_0_14px_rgba(251,113,133,0.45)]'
        : 'border-white/30';

    const joystickEl = (
      <div
        role="application"
        aria-label={`Joystick 360° de conduite joueur ${localIdx + 1}`}
        onPointerDown={(e) => handleJoystickPointer(localIdx, e, rotated)}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) handleJoystickPointer(localIdx, e, rotated);
        }}
        onPointerUp={(e) => handleJoystickPointer(localIdx, e, rotated)}
        onPointerCancel={(e) => handleJoystickPointer(localIdx, e, rotated)}
        onLostPointerCapture={(e) => handleJoystickPointer(localIdx, e, rotated)}
        className={`touch-game relative flex ${joySize} items-center justify-center rounded-full border-2 bg-[#0b1018]/72 transition-shadow ${joyRingClass}`}
      >
        {/* Crosshair axes */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-4 h-[1.5px] bg-white/10" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-4 w-[1.5px] bg-white/10" />
        {/* 4 directional ring guides */}
        <ChevronUp
          aria-hidden="true"
          className={`pointer-events-none absolute top-1.5 h-4 w-4 transition-colors ${
            pushingUp ? 'text-emerald-300' : 'text-white/40'
          }`}
        />
        <ChevronDown
          aria-hidden="true"
          className={`pointer-events-none absolute bottom-1.5 h-4 w-4 transition-colors ${
            pushingDown ? 'text-rose-300' : 'text-white/40'
          }`}
        />
        <ChevronLeft
          aria-hidden="true"
          className={`pointer-events-none absolute left-1.5 h-4 w-4 transition-colors ${
            pushingLeft ? 'text-cyan-300' : 'text-white/40'
          }`}
        />
        <ChevronRight
          aria-hidden="true"
          className={`pointer-events-none absolute right-1.5 h-4 w-4 transition-colors ${
            pushingRight ? 'text-cyan-300' : 'text-white/40'
          }`}
        />
        {/* Movable 2D thumb knob */}
        <div
          aria-hidden="true"
          style={{
            transform: `translate(${(joy.x * knobShiftPx).toFixed(1)}px, ${(joy.y * knobShiftPx).toFixed(1)}px)`,
            borderColor: driftTier > 0 ? undefined : pushingUp ? '#6ee7b7' : pushingDown ? '#fda4af' : colorHex,
          }}
          className={`pointer-events-none flex ${knobSize} items-center justify-center rounded-full border-2 shadow-lg transition-transform duration-75 ${
            driftTier === 3
              ? 'border-fuchsia-300 bg-fuchsia-400/85'
              : driftTier === 2
              ? 'border-amber-200 bg-amber-400/85'
              : driftTier === 1
              ? 'border-cyan-200 bg-cyan-400/85'
              : 'bg-slate-900/92'
          }`}
        >
          <span className="h-3 w-3 rounded-full bg-white/90" />
        </div>
      </div>
    );

    const brakeBtnEl = autoThrottle ? (
      <button
        type="button"
        tabIndex={-1}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          setCtrl(localIdx, 'brake', true);
        }}
        onPointerUp={() => setCtrl(localIdx, 'brake', false)}
        onPointerCancel={() => setCtrl(localIdx, 'brake', false)}
        onLostPointerCapture={() => setCtrl(localIdx, 'brake', false)}
        aria-label={`Freiner ou reculer joueur ${localIdx + 1}`}
        className={`touch-game flex ${compact ? 'h-10 px-2.5 text-[10px]' : 'h-[54px] px-4 text-xs'} items-center justify-center gap-1 rounded-xl border-2 font-bold transition-transform cursor-pointer ${
          brakeOn
            ? 'scale-95 border-rose-300 bg-rose-500 text-white'
            : 'border-rose-400/65 bg-[#0b1018]/88 text-rose-200'
        }`}
      >
        <ChevronDown className="h-3.5 w-3.5" />
        <span>FREIN</span>
      </button>
    ) : null;

    const itemBtnEl =
      showItemButton && hud ? (
        <SwipeItemButton
          hud={hud}
          localIdx={localIdx}
          compact={compact}
          rotated={rotated}
          onTrigger={handleItemTrigger}
        />
      ) : null;

    if (splitLayout) {
      // Split-screen: keep center 100% open over the kart — joystick left thumb, item (+ optional brake) right thumb!
      return (
        <div className="touch-game pointer-events-none flex w-full items-end justify-between gap-2 select-none">
          <div className="pointer-events-auto flex flex-col items-start">{joystickEl}</div>
          <div className="pointer-events-auto flex flex-col items-end gap-1.5 pb-1">
            {brakeBtnEl}
            {itemBtnEl}
          </div>
        </div>
      );
    }

    return (
      <div className="touch-game pointer-events-auto grid w-full grid-cols-[1fr_auto_1fr] items-end gap-2 select-none">
        {/* Left: compact FREIN button only when optional Auto-gaz mode is enabled */}
        <div className="flex justify-start">{brakeBtnEl}</div>

        {/* Center 360° analog driving joystick */}
        <div className="flex flex-col items-center">{joystickEl}</div>

        {/* Right: Single clean OBJET button aligned cleanly with right thumb */}
        <div className="flex flex-col items-end justify-end pb-1">{itemBtnEl}</div>
      </div>
    );
  };

  const renderUtilityButtons = (includeRecover = false) => (
    <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5">
      {includeRecover && (
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onRecover(0);
          }}
          aria-label="Remonter sur la route"
          title="Remonter sur la route"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-400/40 bg-[#0b1018]/85 text-cyan-300 cursor-pointer sm:h-10 sm:w-10"
        >
          <CornerUpLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
        </button>
      )}
      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleAutoThrottle();
        }}
        aria-label={`Auto-gaz ${autoThrottle ? 'actif' : 'désactivé'}`}
        title={`Auto-gaz : ${autoThrottle ? 'ON' : 'OFF'}`}
        className={`flex h-8 w-8 items-center justify-center rounded-full border bg-slate-950/32 cursor-pointer sm:h-9 sm:w-9 ${
          autoThrottle
            ? 'border-emerald-400/75 text-emerald-300'
            : 'border-white/25 text-white/75'
        }`}
      >
        <Gauge className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          onCycleCamera();
        }}
        aria-label={`Changer caméra (${cameraMode})`}
        title={`Caméra : ${cameraMode}`}
        className="flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-slate-950/32 text-white/85 hover:border-amber-400 hover:text-amber-300 cursor-pointer sm:h-9 sm:w-9"
      >
        <Camera className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          onToggleAudio();
        }}
        aria-label={audioEnabled ? 'Couper le son' : 'Activer le son'}
        className="flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-slate-950/32 text-white/85 hover:border-amber-400 hover:text-amber-300 cursor-pointer sm:h-9 sm:w-9"
      >
        {audioEnabled ? <Volume2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <VolumeX className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
      </button>
      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          onRestart();
        }}
        aria-label="Recommencer la course"
        className="flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-slate-950/32 text-white/85 hover:border-amber-400 hover:text-amber-300 cursor-pointer sm:h-9 sm:w-9"
      >
        <RotateCcw className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
      </button>
      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => {
          e.currentTarget.blur();
          onPause();
        }}
        aria-label="Pause"
        className="flex h-8 w-8 items-center justify-center rounded-full border border-white/25 bg-slate-950/32 text-white/85 hover:border-amber-400 hover:text-amber-300 cursor-pointer sm:h-9 sm:w-9"
      >
        <Pause className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
      </button>
    </div>
  );

  const renderStatusBadges = (hud: PlayerHudSnapshot) => (
    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
      {hud.starActive && <span className="rounded bg-amber-400 px-1.5 py-0.5 text-slate-950">ÉTOILE !</span>}
      {hud.bulletActive && <span className="rounded bg-rose-500 px-1.5 py-0.5 text-white">BILL BALLE</span>}
      {hud.frozen && <span className="rounded bg-cyan-400 px-1.5 py-0.5 text-slate-950">GELÉ !</span>}
      {hud.rearGuardActive && <span className="rounded bg-emerald-500/30 px-1.5 py-0.5 text-emerald-200">GARDE AR.</span>}
      {hud.slipstream && <span className="rounded bg-cyan-500/25 px-1.5 py-0.5 text-cyan-200">ASPIRATION</span>}
      {hud.shielded && <span className="rounded bg-emerald-500/25 px-1.5 py-0.5 text-emerald-200">ÉGIDE</span>}
      {hud.magnetActive && <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-amber-200">AIMANT</span>}
      {hud.malusLabel && !hud.frozen && <span className="rounded bg-purple-600/80 px-1.5 py-0.5 text-white">{hud.malusLabel}</span>}
      {hud.fallen && <span className="rounded bg-red-600/85 px-1.5 py-0.5 text-white">CHUTE !</span>}
      {hud.recovering && <span className="rounded bg-sky-500/85 px-1.5 py-0.5 text-slate-950">RETOUR PISTE…</span>}
    </div>
  );

  // --- MULTI-VIEWPORT SPLIT MODE (2, 3, or 4 local players) ---
  if (viewCount >= 2) {
    const renderSplitCell = (hud: PlayerHudSnapshot, localIdx: number, rotateTop = false, compact = false) => {
      const driftBarColor =
        hud.driftTier === 3 ? 'bg-violet-400' : hud.driftTier === 2 ? 'bg-orange-400' : hud.driftTier === 1 ? 'bg-cyan-400' : 'bg-slate-400';

      return (
        <div className={`relative flex h-full w-full flex-col justify-between p-2.5 sm:p-3 ${rotateTop ? 'rotate-180' : ''}`}>
          {/* Top bar — pure floating outlined counters, NO opaque box! */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div>
                <div
                  className="font-display text-3xl font-extrabold italic leading-none tabular-nums hud-stroke"
                  style={{ color: hud.paintHex }}
                >
                  {hud.rank}
                  <sup className="ml-0.5 text-xs font-bold not-italic text-white hud-stroke-sm">{rankSuffix(hud.rank)}</sup>
                  <span className="ml-0.5 text-xs font-bold text-slate-100 hud-stroke-sm">/{hud.totalRacers}</span>
                </div>
                <div className="mt-0.5 font-mono-num text-[10px] font-bold text-amber-200 hud-stroke-sm">
                  {hud.name} ·{' '}
                  {hud.battleVariant === 'balloon'
                    ? `${hud.battleBalloons ?? 0} bal. · ${hud.battleTimeLeft ?? 0}s`
                    : hud.battleVariant === 'shine'
                    ? hud.hasShine
                      ? `SOLEIL ${hud.shineCountdown}s`
                      : 'Soleil'
                    : hud.battleVariant === 'bob-omb'
                    ? `${hud.battleScore ?? 0} KO · ${hud.battleTimeLeft ?? 0}s`
                    : hud.battleVariant === 'coins'
                    ? `${hud.coins} pc. · ${hud.battleTimeLeft ?? 0}s`
                    : `T${hud.lap}/${hud.totalLaps}`}
                </div>
              </div>
              {!isTouchDevice && renderItemSlot(hud, localIdx, true, rotateTop)}
            </div>

            <div className="flex flex-col items-end gap-0.5">
              {renderStatusBadges(hud)}
              <div className="flex items-baseline gap-1.5">
                <span className="inline-flex items-center gap-0.5 font-mono-num text-[11px] font-extrabold text-amber-300 hud-stroke-sm">
                  <Coins className="h-3 w-3 drop-shadow" /> {hud.coins}
                </span>
                <span className="font-display text-2xl font-extrabold italic leading-none text-white hud-stroke tabular-nums">
                  {hud.speedKmh}
                </span>
                <span className="text-[10px] font-bold text-slate-100 hud-stroke-sm">KM/H</span>
              </div>
              <div className="h-1.5 w-20 overflow-hidden rounded-full border border-black/60 bg-black/35">
                <div
                  className={`h-full w-full origin-left ${driftBarColor}`}
                  style={{ transform: `scaleX(${(hud.boosting ? 1 : hud.driftPct).toFixed(3)})` }}
                />
              </div>
            </div>
          </div>

          {/* Center mini banner */}
          {(hud.wrongWay || hud.eventBanner || hud.lapBanner) && (
            <div className="pointer-events-none flex flex-col items-center gap-1 text-center">
              {hud.wrongWay && (
                <span className="rounded bg-red-600/90 px-2.5 py-0.5 font-display text-sm font-bold text-white">
                  CONTRE-SENS
                </span>
              )}
              {hud.lapBanner && (
                <span className="font-display text-xl font-bold italic text-white hud-stroke">{hud.lapBanner}</span>
              )}
              {hud.eventBanner && (
                <span className="font-display text-base font-bold italic text-amber-300 hud-stroke">{hud.eventBanner}</span>
              )}
            </div>
          )}

          {/* Bottom touch bar (side-mounted joystick so kart center view stays 100% clear) */}
          <div className="flex w-full items-end">
            {renderTouchControls(localIdx, hud.paintHex, compact, isTouchDevice, hud, rotateTop, true)}
          </div>
        </div>
      );
    };

    return (
      <div className="pointer-events-none fixed inset-0 z-20">
        {viewCount === 2 && (
          <>
            <div className="fixed inset-x-0 top-0 h-1/2 border-b-[3px] border-white/40">
              {renderSplitCell(huds[1], 1, splitOrientation === 'face-to-face', true)}
            </div>
            <div className="fixed inset-x-0 bottom-0 h-1/2">
              {renderSplitCell(huds[0], 0, false, false)}
            </div>
          </>
        )}

        {viewCount === 3 && (
          <>
            <div className="fixed inset-x-0 top-0 h-1/2 border-b-[3px] border-white/40">
              {renderSplitCell(huds[0], 0, false, true)}
            </div>
            <div className="fixed bottom-0 left-0 h-1/2 w-1/2 border-r-[2px] border-white/40">
              {renderSplitCell(huds[1], 1, false, true)}
            </div>
            <div className="fixed bottom-0 right-0 h-1/2 w-1/2">
              {renderSplitCell(huds[2], 2, false, true)}
            </div>
          </>
        )}

        {viewCount >= 4 && (
          <div className="fixed inset-0 grid grid-cols-2 grid-rows-2">
            <div className="border-b-[2px] border-r-[2px] border-white/40">{renderSplitCell(huds[0], 0, false, true)}</div>
            <div className="border-b-[2px] border-white/40">{renderSplitCell(huds[1], 1, false, true)}</div>
            <div className="border-r-[2px] border-white/40">{renderSplitCell(huds[2], 2, false, true)}</div>
            <div>{renderSplitCell(huds[3], 3, false, true)}</div>
          </div>
        )}

        {/* Shared floating utility bar (and compact minimap for 2P) centered directly on the split divider line */}
        <div className="fixed left-1/2 top-1/2 z-30 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2">
          {viewCount === 2 && (
            <div className="hidden sm:block">
              {renderMinimapBox('h-12 w-12')}
            </div>
          )}
          {renderUtilityButtons()}
        </div>

        {/* Per-player Countdown in 2P split-screen (oriented for face-to-face play), shared center for 3-4P */}
        {p1.countdown !== null && viewCount === 2 ? (
          <>
            <div
              className={`pointer-events-none fixed inset-x-0 top-[21%] z-30 text-center ${
                splitOrientation === 'face-to-face' ? 'rotate-180' : ''
              }`}
            >
              <div
                key={`cd-top-${p1.countdown}`}
                className={`animate-hud-pop font-display text-6xl font-bold italic hud-stroke ${
                  p1.countdown === 0 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {p1.countdown === 0 ? 'GO !' : p1.countdown}
              </div>
            </div>
            <div className="pointer-events-none fixed inset-x-0 top-[71%] z-30 text-center">
              <div
                key={`cd-bot-${p1.countdown}`}
                className={`animate-hud-pop font-display text-6xl font-bold italic hud-stroke ${
                  p1.countdown === 0 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {p1.countdown === 0 ? 'GO !' : p1.countdown}
              </div>
            </div>
          </>
        ) : (
          p1.countdown !== null && (
            <div className="pointer-events-none fixed inset-x-0 top-1/2 z-30 -translate-y-1/2 text-center">
              <div
                key={p1.countdown}
                className={`animate-hud-pop font-display text-7xl font-bold italic hud-stroke ${
                  p1.countdown === 0 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {p1.countdown === 0 ? 'GO !' : p1.countdown}
              </div>
            </div>
          )
        )}
      </div>
    );
  }

  // --- SINGLE FULLSCREEN VIEWPORT ---
  const driftBarColor =
    p1.driftTier === 3 ? 'bg-violet-400' : p1.driftTier === 2 ? 'bg-orange-400' : p1.driftTier === 1 ? 'bg-cyan-400' : 'bg-slate-400';

  const speedFxIntensity =
    p1.starActive || p1.bulletActive
      ? 1
      : p1.boosting
        ? 0.85
        : p1.slipstream
          ? 0.55
          : p1.speedKmh > 125
            ? Math.min(0.6, (p1.speedKmh - 125) / 75)
            : 0;
  const speedFxColor = p1.starActive
    ? '#fde047'
    : p1.bulletActive
      ? '#fb7185'
      : p1.boosting
        ? '#fb923c'
        : '#7dd3fc';
  const speedLines = [
    [6, 10, 26, 28], [16, 4, 31, 25], [30, 2, 39, 22], [44, 0, 47, 20],
    [58, 0, 54, 20], [72, 2, 62, 22], [86, 5, 70, 26], [96, 12, 76, 30],
    [99, 26, 79, 38], [100, 44, 80, 47], [99, 62, 79, 57], [94, 78, 74, 66],
    [84, 92, 68, 73], [70, 99, 60, 77], [54, 100, 52, 79], [36, 99, 44, 77],
    [20, 94, 35, 72], [8, 84, 27, 67], [2, 68, 22, 59], [0, 50, 20, 50],
    [1, 32, 21, 41], [4, 20, 24, 34],
  ];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between">
      {/* Radial wind streaks & boost edge glow */}
      {speedFxIntensity > 0.02 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-150"
          style={{
            opacity: speedFxIntensity,
            background: `radial-gradient(ellipse at center, transparent 58%, ${speedFxColor}24 100%)`,
          }}
        >
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full">
            {speedLines.map(([x1, y1, x2, y2], idx) => (
              <line
                key={idx}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={idx % 3 === 0 ? '#ffffff' : speedFxColor}
                strokeWidth={idx % 2 === 0 ? '0.45' : '0.28'}
                strokeOpacity={idx % 3 === 0 ? 0.55 : 0.42}
                strokeLinecap="round"
              />
            ))}
          </svg>
        </div>
      )}

      {/* Top Row — pure floating bold italic outlined HUD, NO opaque boxes! */}
      <div className="relative z-20 flex items-start justify-between gap-2 px-3 pb-1 sm:gap-3 sm:p-5 pt-safe">
        <div className="flex items-start gap-2.5 sm:gap-4">
          <div className="flex items-baseline gap-1.5">
            <span className={`font-display text-5xl font-extrabold italic leading-none hud-stroke tabular-nums sm:text-6xl ${rankColorClass(p1.rank)}`}>
              {p1.rank}
              <sup className="ml-0.5 text-lg font-extrabold not-italic sm:text-2xl">{rankSuffix(p1.rank)}</sup>
            </span>
            <div className="text-left">
              <div className="text-xs font-extrabold tracking-wider text-white hud-stroke-sm">
                /{p1.totalRacers}
              </div>
              <div className="font-mono-num text-[11px] font-extrabold text-amber-300 hud-stroke-sm whitespace-nowrap sm:text-xs">
                {p1.battleVariant ? (
                  p1.battleVariant === 'balloon' ? (
                    <span className="inline-flex items-center gap-1">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <span
                          key={i}
                          className={`inline-block h-2.5 w-2.5 rounded-full border border-white/60 ${
                            i < (p1.battleBalloons ?? 0) ? 'bg-rose-500' : 'bg-slate-700/60'
                          }`}
                        />
                      ))}
                      <span className="ml-1 text-slate-200">{p1.battleTimeLeft ?? 0}s</span>
                    </span>
                  ) : p1.battleVariant === 'shine' ? (
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <Sun className="h-3.5 w-3.5" />
                      {p1.hasShine ? `${p1.shineCountdown}s !` : 'Capturez le Soleil'}
                    </span>
                  ) : p1.battleVariant === 'bob-omb' ? (
                    <span>{p1.battleScore ?? 0} KO · {p1.battleTimeLeft ?? 0}s</span>
                  ) : (
                    <span>{p1.coins} pc. · {p1.battleTimeLeft ?? 0}s</span>
                  )
                ) : (
                  `T${p1.lap}/${p1.totalLaps}`
                )}
              </div>
            </div>
          </div>

          {!isTouchDevice && renderItemSlot(p1, 0, false)}

          <div className="hidden pt-1 sm:block">
            <div className="font-mono-num text-lg font-bold text-white hud-stroke">
              {p1.battleVariant ? `${p1.battleTimeLeft !== undefined && p1.battleVariant !== 'shine' ? `${p1.battleTimeLeft}s` : formatTime(p1.raceTimeSec)}` : formatTime(p1.raceTimeSec)}
            </div>
            <div className="text-[11px] text-slate-300 hud-stroke">
              {p1.battleVariant ? 'Arène Bataille' : circuitName}
              {!p1.battleVariant && p1.bestLapSec !== null ? ` · M. ${formatTime(p1.bestLapSec)}` : ''}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          {renderUtilityButtons(isTouchDevice)}
          {isTouchDevice && renderMinimapBox(isShortLandscape ? 'h-16 w-16' : 'h-20 w-20')}
          {renderStatusBadges(p1)}
        </div>
      </div>

      {/* Center Countdown / Lap / Event / Wrong-Way Flash Banners */}
      <div
        className={`pointer-events-none fixed inset-x-0 z-20 flex flex-col items-center gap-1 text-center ${
          isShortLandscape ? 'top-2.5' : 'top-[13%] sm:top-[3.5%]'
        }`}
      >
        {p1.countdown !== null && (
          <>
            <div
              key={p1.countdown}
              className={`animate-hud-pop font-display font-bold italic hud-stroke ${
                isShortLandscape ? 'text-6xl leading-none' : 'text-7xl sm:text-8xl'
              } ${p1.countdown === 0 ? 'text-emerald-400' : 'text-amber-400'}`}
            >
              {p1.countdown === 0 ? 'GO !' : p1.countdown}
            </div>
            {p1.countdownHint && (
              <div className="rounded-md bg-[#0b1018]/78 px-3 py-1 text-xs font-semibold text-amber-200">
                {p1.countdownHint}
              </div>
            )}
          </>
        )}
        {p1.wrongWay && (
          <div className="rounded-lg bg-red-600/90 px-4 py-1.5 font-display text-xl font-bold tracking-wider text-white">
            CONTRE-SENS
          </div>
        )}
        {p1.lapBanner && (
          <div className="animate-hud-pop font-display text-4xl font-bold italic text-white hud-stroke">
            {p1.lapBanner}
          </div>
        )}
        {p1.eventBanner && (
          <div className="animate-hud-pop font-display text-2xl font-bold italic text-amber-300 hud-stroke">
            {p1.eventBanner}
          </div>
        )}
      </div>

      {/* Bottom Row: Touch Layout (portrait & landscape) vs Desktop Layout */}
      {isTouchDevice ? (
        <div
          className={`relative z-20 flex w-full flex-col ${
            isShortLandscape ? 'gap-1.5 px-3 pb-2.5 pt-1' : 'gap-2.5 px-3 pt-1'
          } pb-safe`}
        >
          {/* Compact status strip above thumb controls: auto-drift hint on left, coins + speed + drift bar on right */}
          <div className="flex items-end justify-between gap-2">
            <div className="flex items-center gap-2">
              {p1.driftTier > 0 && (
                <div
                  className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold uppercase ${
                    p1.driftTier === 3
                      ? 'border-fuchsia-400 bg-fuchsia-500/25 text-fuchsia-200'
                      : p1.driftTier === 2
                      ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                      : 'border-cyan-400 bg-cyan-500/25 text-cyan-200'
                  }`}
                >
                  {p1.driftTier === 3 ? 'Ultra!' : p1.driftTier === 2 ? 'Super!' : 'Drift!'}
                </div>
              )}
            </div>

            <div className="flex flex-col items-end gap-1">
              <div className="flex items-center gap-3 text-xs font-bold text-amber-300 hud-stroke tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Coins className="h-3.5 w-3.5" />
                  <span className="font-mono-num">
                    {p1.battleVariant === 'coins' ? p1.coins : `${p1.coins}/${p1.maxCoins}`}
                  </span>
                </span>
              </div>

              <div className="flex items-baseline gap-1.5">
                <span
                  className={`font-display font-extrabold italic leading-none hud-stroke tabular-nums ${
                    isShortLandscape ? 'text-3xl' : 'text-4xl'
                  } ${p1.boosting ? 'text-amber-300' : 'text-white'}`}
                >
                  {p1.speedKmh}
                </span>
                <span className="text-[11px] font-extrabold text-white hud-stroke-sm">KM/H</span>
              </div>

              <div className="h-1.5 w-24 overflow-hidden rounded-full border border-black/60 bg-black/35 sm:h-2 sm:w-28">
                <div
                  className={`h-full w-full origin-left ${driftBarColor}`}
                  style={{ transform: `scaleX(${(p1.boosting ? 1 : p1.driftPct).toFixed(3)})` }}
                />
              </div>
            </div>
          </div>

          {/* Full-width two-thumb driving bar: ◄ ► on bottom-left, OBJET/DRIFT/FREIN/GAZ on bottom-right */}
          <div className="w-full">
            {renderTouchControls(0, p1.paintHex, isShortLandscape, true, p1)}
          </div>
        </div>
      ) : (
        <div className="relative z-20 flex flex-row items-end justify-between p-5 pb-safe">
          {/* Desktop minimap + recover button */}
          <div className="flex items-end gap-3">
            {renderMinimapBox('h-28 w-28 lg:h-32 lg:w-32')}

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onRecover(0);
              }}
              aria-label="Remonter sur la route"
              className="pointer-events-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/20 bg-[#0b1018]/80 px-3 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-cyan-400 hover:text-cyan-300 cursor-pointer"
            >
              <CornerUpLeft className="h-3.5 w-3.5" />
              <span>Route (R)</span>
            </button>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            <div className="flex items-center gap-3 text-xs font-bold text-amber-300 hud-stroke tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Coins className="h-3.5 w-3.5" />
                <span className="font-mono-num">
                  {p1.battleVariant === 'coins' ? p1.coins : `${p1.coins}/${p1.maxCoins}`}
                </span>
              </span>
            </div>

              <div className="flex items-baseline gap-1.5">
                <span
                  className={`font-display text-5xl font-extrabold italic leading-none hud-stroke tabular-nums ${
                    p1.boosting ? 'text-amber-300' : 'text-white'
                  }`}
                >
                  {p1.speedKmh}
                </span>
                <span className="text-xs font-extrabold text-white hud-stroke-sm">KM/H</span>
              </div>

              <div className="h-2 w-32 overflow-hidden rounded-full border border-black/60 bg-black/35">
                <div
                  className={`h-full w-full origin-left ${driftBarColor}`}
                  style={{ transform: `scaleX(${(p1.boosting ? 1 : p1.driftPct).toFixed(3)})` }}
                />
              </div>
          </div>
        </div>
      )}
    </div>
  );
});
