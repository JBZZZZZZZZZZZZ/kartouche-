import React, { useEffect, useRef } from 'react';

interface SpeedStreak {
  angle: number;
  cosA: number;
  sinA: number;
  dist: number; // normalized radius from vanishing center (0..1.4)
  speed: number;
  length: number;
  width: number;
  alpha: number;
  hueShift: number;
  layer: 0 | 1;
}

interface SpeedLinesOverlayProps {
  intensity: number; // 0..1
  mode: 'wind' | 'slipstream' | 'boost' | 'star' | 'bullet';
}

const STREAK_COUNT = 52;

function createStreak(randomDist: boolean, existing?: SpeedStreak): SpeedStreak {
  const angle = Math.random() * Math.PI * 2;
  const layer: 0 | 1 = Math.random() < 0.35 ? 1 : 0;
  const target: SpeedStreak = existing ?? {
    angle: 0,
    cosA: 1,
    sinA: 0,
    dist: 0,
    speed: 1,
    length: 0.2,
    width: 1,
    alpha: 0.5,
    hueShift: 0,
    layer: 0,
  };
  target.angle = angle;
  target.cosA = Math.cos(angle);
  target.sinA = Math.sin(angle);
  target.dist = randomDist ? 0.22 + Math.random() * 1.05 : 0.18 + Math.random() * 0.22;
  target.speed = (layer === 1 ? 1.85 : 1.15) + Math.random() * 0.9;
  target.length = (layer === 1 ? 0.28 : 0.16) + Math.random() * 0.2;
  target.width = layer === 1 ? 1.9 + Math.random() * 1.5 : 0.9 + Math.random() * 1.05;
  target.alpha = (layer === 1 ? 0.68 : 0.42) + Math.random() * 0.26;
  target.hueShift = Math.random() * 360;
  target.layer = layer;
  return target;
}

function getEdgeGlowColor(mode: SpeedLinesOverlayProps['mode']): string {
  if (mode === 'star') return 'rgba(192, 132, 252, 0.26)';
  if (mode === 'bullet') return 'rgba(244, 63, 94, 0.3)';
  if (mode === 'boost') return 'rgba(251, 146, 60, 0.26)';
  if (mode === 'slipstream') return 'rgba(34, 211, 238, 0.22)';
  return 'rgba(125, 211, 252, 0.16)';
}

function getAccentColor(mode: SpeedLinesOverlayProps['mode'], time: number): string {
  if (mode === 'star') return `hsl(${Math.floor((time * 280) % 360)}, 100%, 70%)`;
  if (mode === 'bullet') return '#fb7185';
  if (mode === 'boost') return '#fb923c';
  if (mode === 'slipstream') return '#38bdf8';
  return '#bae6fd';
}

function getSecondaryColor(mode: SpeedLinesOverlayProps['mode'], time: number): string {
  if (mode === 'star') return `hsl(${Math.floor((time * 280 + 140) % 360)}, 100%, 72%)`;
  if (mode === 'bullet') return '#fdba74';
  if (mode === 'boost') return '#fde047';
  if (mode === 'slipstream') return '#a5f3fc';
  return '#e0f2fe';
}

/**
 * Lightweight, GC-free radial speed-lines canvas overlay.
 * Sleeps automatically when idle, caches edge gradients, and draws tapered streaks
 * with zero per-streak gradient allocations.
 */
export const SpeedLinesOverlay: React.FC<SpeedLinesOverlayProps> = ({ intensity, mode }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const intensityRef = useRef(intensity);
  const modeRef = useRef(mode);
  const wakeRef = useRef<(() => void) | null>(null);
  const streaksRef = useRef<SpeedStreak[]>([]);

  intensityRef.current = intensity;
  modeRef.current = mode;

  useEffect(() => {
    if (intensity > 0.01 && wakeRef.current) {
      wakeRef.current();
    }
  }, [intensity]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (streaksRef.current.length === 0) {
      streaksRef.current = Array.from({ length: STREAK_COUNT }, () => createStreak(true));
    }

    let width = 0;
    let height = 0;
    let cachedVig: CanvasGradient | null = null;
    let cachedVigMode: SpeedLinesOverlayProps['mode'] | '' = '';

    const rebuildVignette = (activeMode: SpeedLinesOverlayProps['mode']) => {
      if (width <= 0 || height <= 0) return;
      const cx = width * 0.5;
      const cy = height * 0.44;
      const maxR = Math.hypot(width, height) * 0.64;
      const vig = ctx.createRadialGradient(cx, cy, maxR * 0.44, cx, cy, maxR * 1.04);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(0.68, 'rgba(0,0,0,0)');
      vig.addColorStop(1, getEdgeGlowColor(activeMode));
      cachedVig = vig;
      cachedVigMode = activeMode;
    };

    const resize = () => {
      // 1x backing resolution keeps radial motion streaks razor-soft while cutting fill rate by >55%
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width));
      canvas.height = Math.max(1, Math.floor(height));
      cachedVig = null;
      cachedVigMode = '';
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let running = false;
    let lastTs = performance.now();
    let elapsed = 0;
    let smoothedIntensity = 0;
    let hasDrawn = false;

    const tick = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      elapsed += dt;

      const target = Math.max(0, Math.min(1, intensityRef.current));
      smoothedIntensity += (target - smoothedIntensity) * (1 - Math.exp(-10 * dt));

      if (smoothedIntensity <= 0.015 && target <= 0.01) {
        smoothedIntensity = 0;
        if (hasDrawn) {
          ctx.clearRect(0, 0, width, height);
          hasDrawn = false;
        }
        // Sleep loop completely while driving below speed-FX threshold
        running = false;
        rafId = 0;
        return;
      }

      hasDrawn = true;
      ctx.clearRect(0, 0, width, height);

      if (width > 0 && height > 0) {
        const activeMode = modeRef.current;
        const cx = width * 0.5;
        const cy = height * 0.44;
        const maxR = Math.hypot(width, height) * 0.64;

        if (!cachedVig || cachedVigMode !== activeMode) {
          rebuildVignette(activeMode);
        }

        const pulse =
          0.88 + Math.sin(elapsed * (activeMode === 'bullet' ? 22 : activeMode === 'boost' ? 14 : 8)) * 0.12;

        if (cachedVig) {
          ctx.globalAlpha = Math.min(1, smoothedIntensity * pulse);
          ctx.fillStyle = cachedVig;
          ctx.fillRect(0, 0, width, height);
        }

        const speedMult =
          activeMode === 'bullet'
            ? 2.65
            : activeMode === 'star'
            ? 2.2
            : activeMode === 'boost'
            ? 1.9
            : activeMode === 'slipstream'
            ? 1.4
            : 1.0;

        const activeCount = Math.max(12, Math.floor(STREAK_COUNT * (0.35 + smoothedIntensity * 0.65)));
        const streaks = streaksRef.current;
        const moveStep = speedMult * (0.7 + smoothedIntensity * 0.9) * dt;
        const lenScale = speedMult * (0.55 + smoothedIntensity * 0.65) * maxR;
        const minInnerR = maxR * 0.28;
        const widthScale = 0.75 + smoothedIntensity * 0.75;

        const accentColor = getAccentColor(activeMode, elapsed);
        const secondaryColor = getSecondaryColor(activeMode, elapsed);

        // Update streak positions in place (zero object allocations per frame!)
        for (let i = 0; i < streaks.length; i++) {
          const s = streaks[i];
          s.dist += s.speed * moveStep;
          if (s.dist > 1.38) {
            createStreak(false, s);
          }
        }

        ctx.lineCap = 'round';

        // Pass 1: Soft outer tail glow (single batched stroke per color bucket)
        ctx.globalAlpha = Math.min(0.36, 0.34 * smoothedIntensity * pulse);
        ctx.strokeStyle = accentColor;
        ctx.lineWidth = 2.6 * widthScale;
        ctx.beginPath();
        for (let i = 0; i < activeCount; i++) {
          const s = streaks[i];
          if (s.dist <= 0.36) continue;
          const rInner = Math.max(minInnerR, s.dist * maxR);
          const rOuter = s.dist * maxR + s.length * lenScale;
          ctx.moveTo(cx + s.cosA * rInner, cy + s.sinA * rInner);
          ctx.lineTo(cx + s.cosA * rOuter, cy + s.sinA * rOuter);
        }
        ctx.stroke();

        // Pass 2: Bright secondary leading streaks
        ctx.globalAlpha = Math.min(0.76, 0.72 * smoothedIntensity * pulse);
        ctx.strokeStyle = secondaryColor;
        ctx.lineWidth = 1.65 * widthScale;
        ctx.beginPath();
        for (let i = 0; i < activeCount; i += 2) {
          const s = streaks[i];
          if (s.dist <= 0.38) continue;
          const rOuter = s.dist * maxR + s.length * lenScale;
          const rMid = Math.max(minInnerR, rOuter - s.length * lenScale * 0.62);
          ctx.moveTo(cx + s.cosA * rMid, cy + s.sinA * rMid);
          ctx.lineTo(cx + s.cosA * rOuter, cy + s.sinA * rOuter);
        }
        ctx.stroke();

        // Pass 3: Razor-crisp white core tips
        ctx.globalAlpha = Math.min(0.92, 0.85 * smoothedIntensity * pulse);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.3 * widthScale;
        ctx.beginPath();
        for (let i = 0; i < activeCount; i += 3) {
          const s = streaks[i];
          if (s.dist <= 0.4) continue;
          const rOuter = s.dist * maxR + s.length * lenScale;
          const rTip = Math.max(minInnerR, rOuter - s.length * lenScale * 0.42);
          ctx.moveTo(cx + s.cosA * rTip, cy + s.sinA * rTip);
          ctx.lineTo(cx + s.cosA * rOuter, cy + s.sinA * rOuter);
        }
        ctx.stroke();

        ctx.globalAlpha = 1;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const wake = () => {
      if (running) return;
      running = true;
      lastTs = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };
    wakeRef.current = wake;
    if (intensityRef.current > 0.01) wake();

    return () => {
      wakeRef.current = null;
      running = false;
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
};
