import * as THREE from 'three';
import type { CircuitDef } from './types';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

export type AsphaltTextureSet = PBRTextureSet;

function makeSeededRand(seedInit: number): () => number {
  let seed = seedInit >>> 0;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function configureTexture(
  tex: THREE.CanvasTexture,
  renderer: THREE.WebGLRenderer,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  wrapS: THREE.Wrapping = THREE.RepeatWrapping,
  wrapT: THREE.Wrapping = THREE.RepeatWrapping
): THREE.CanvasTexture {
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.repeat.set(repeatX, repeatY);
  // Preserve road and terrain detail when viewed at a shallow camera angle.
  // High-density desktop rendering can afford stronger anisotropic filtering; touch/low-DPR stays lighter.
  const anisotropyTarget = renderer.getPixelRatio() > 1.25 ? 8 : 6;
  tex.anisotropy = Math.min(anisotropyTarget, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function hexToRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)];
}

function mixHex(a: string, b: string, t: number): string {
  const ca = new THREE.Color(a);
  const cb = new THREE.Color(b);
  ca.lerp(cb, t);
  return `#${ca.getHexString()}`;
}

export function createAsphaltTextures(
  renderer: THREE.WebGLRenderer,
  roadHex: string,
  hasIceHint = false,
  isWetGloss = false,
  puddleStrength = isWetGloss ? 1.0 : 0.35
): AsphaltTextureSet {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const rand = makeSeededRand(1337);

  // Blend track tint toward readable grainy charcoal-anthracite asphalt
  const asphaltBase = mixHex(roadHex, hasIceHint ? '#44546a' : '#3a3f48', isWetGloss ? 0.32 : 0.56);
  ctx.fillStyle = asphaltBase;
  ctx.fillRect(0, 0, size, size);

  // Soft tonal mineral mottling to break flat banding along long straights
  for (let i = 0; i < 90; i++) {
    const mx = rand() * size;
    const my = rand() * size;
    const mr = 24 + rand() * 58;
    const dark = rand() > 0.45;
    for (const oy of [-size, 0, size]) {
      const grad = ctx.createRadialGradient(mx, my + oy, 2, mx, my + oy, mr);
      grad.addColorStop(0, dark ? 'rgba(10,12,16,0.12)' : 'rgba(220,226,236,0.065)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(mx, my + oy, mr, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Richer racing groove + dusty shoulder darkening for high visual speed contrast
  const groove = ctx.createLinearGradient(0, 0, size, 0);
  groove.addColorStop(0, 'rgba(12,10,8,0.38)');
  groove.addColorStop(0.08, 'rgba(14,16,20,0.16)');
  groove.addColorStop(0.24, 'rgba(8,10,14,0.22)');
  groove.addColorStop(0.38, 'rgba(255,255,255,0.035)');
  groove.addColorStop(0.5, 'rgba(255,255,255,0.065)');
  groove.addColorStop(0.62, 'rgba(255,255,255,0.035)');
  groove.addColorStop(0.76, 'rgba(8,10,14,0.22)');
  groove.addColorStop(0.92, 'rgba(14,16,20,0.16)');
  groove.addColorStop(1, 'rgba(12,10,8,0.38)');
  ctx.fillStyle = groove;
  ctx.fillRect(0, 0, size, size);

  // Layered subtle dark rubber tire tracks (soft feathered streaks, never harsh bars)
  const tireLanes = [104, 128, 168, 344, 384, 408];
  for (let i = 0; i < tireLanes.length; i++) {
    const tx = tireLanes[i];
    const w = i % 3 === 0 ? 18 : 12;
    const tg = ctx.createLinearGradient(tx - w, 0, tx + w, 0);
    tg.addColorStop(0, 'rgba(6,7,10,0)');
    tg.addColorStop(0.5, i % 2 === 0 ? 'rgba(6,7,10,0.24)' : 'rgba(8,10,14,0.14)');
    tg.addColorStop(1, 'rgba(6,7,10,0)');
    ctx.fillStyle = tg;
    ctx.fillRect(tx - w, 0, w * 2, size);
  }

  // Fine asphalt mineral aggregate & subtle natural micro-gravel flecks
  for (let i = 0; i < 16500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const p = rand();
    if (p > 0.965) {
      ctx.fillStyle = 'rgba(195,200,210,0.095)';
      ctx.fillRect(x, y, 1.8, 1.8);
    } else if (p > 0.45) {
      ctx.fillStyle = 'rgba(220,226,236,0.055)';
      ctx.fillRect(x, y, 1.6, 1.6);
    } else {
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.fillRect(x, y, 1.8, 1.8);
    }
  }

  // Subtle weathered hairline cracks & expansion joints
  ctx.strokeStyle = 'rgba(8,10,14,0.18)';
  ctx.lineWidth = 1.5;
  for (let c = 0; c < 4; c++) {
    let cx = rand() * size;
    let cy = rand() * size;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rand() - 0.5) * 28;
      cy += 10 + rand() * 22;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.12)';
  ctx.fillRect(0, 128, size, 2);
  ctx.fillRect(0, 384, size, 2);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fillRect(0, 130, size, 1);
  ctx.fillRect(0, 386, size, 1);

  // Deterministic organic longitudinal damp streaks (minimal on dry desert/canyon tracks)
  const puddleCount = puddleStrength > 0.1 ? Math.max(3, Math.round(2 + puddleStrength * 9)) : 0;
  interface PuddleLobe { dx: number; dy: number; rx: number; ry: number }
  const puddles: { x: number; y: number; rot: number; alpha: number; lobes: PuddleLobe[] }[] = [];
  for (let p = 0; p < puddleCount; p++) {
    const lane = rand();
    const px = lane < 0.42 ? 36 + rand() * 110 : lane < 0.84 ? 366 + rand() * 110 : 140 + rand() * 232;
    const py = rand() * size;
    const baseRx = (10 + rand() * 20) * (0.68 + puddleStrength * 0.52);
    const baseRy = (64 + rand() * 140) * (0.72 + puddleStrength * 0.4);
    const rot = (rand() - 0.5) * 0.14;
    const alpha = Math.min(0.92, 0.3 + puddleStrength * 0.58);
    const lobes: PuddleLobe[] = [{ dx: 0, dy: 0, rx: baseRx, ry: baseRy }];
    const extra = 2 + Math.floor(rand() * 3);
    for (let l = 0; l < extra; l++) {
      lobes.push({
        dx: (rand() - 0.5) * baseRx * 1.4,
        dy: (rand() - 0.5) * baseRy * 0.85,
        rx: baseRx * (0.45 + rand() * 0.55),
        ry: baseRy * (0.35 + rand() * 0.55),
      });
    }
    puddles.push({ x: px, y: py, rot, alpha, lobes });
  }

  const drawPuddleSet = (
    targetCtx: CanvasRenderingContext2D,
    scale: number,
    innerStyle: string,
    outerStyle: string,
    alphaScale: number
  ) => {
    for (const p of puddles) {
      for (const oy of [-size, 0, size]) {
        for (const l of p.lobes) {
          targetCtx.save();
          targetCtx.translate((p.x + l.dx) * scale, (p.y + l.dy + oy) * scale);
          targetCtx.rotate(p.rot);
          targetCtx.scale(l.rx * scale, l.ry * scale);
          const grad = targetCtx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
          grad.addColorStop(0, innerStyle);
          grad.addColorStop(0.52, innerStyle);
          grad.addColorStop(1, outerStyle);
          targetCtx.globalAlpha = p.alpha * alphaScale;
          targetCtx.fillStyle = grad;
          targetCtx.beginPath();
          targetCtx.arc(0, 0, 1, 0, Math.PI * 2);
          targetCtx.fill();
          targetCtx.restore();
        }
      }
    }
    targetCtx.globalAlpha = 1;
  };

  if (puddleStrength > 0.14) {
    drawPuddleSet(
      ctx,
      1,
      hasIceHint ? 'rgba(186,230,253,0.16)' : isWetGloss ? 'rgba(12,26,54,0.32)' : 'rgba(14,22,36,0.12)',
      'rgba(0,0,0,0)',
      Math.min(1, 0.42 + puddleStrength * 0.45)
    );
  }

  // Painted edge lines (slightly worn & chipped for authentic tarmac feel)
  const paintLine = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  paintLine(14, 0, 12, size, hasIceHint ? '#e0f2fe' : '#f1f5f9');
  paintLine(size - 26, 0, 12, size, hasIceHint ? '#e0f2fe' : '#f1f5f9');
  paintLine(30, 0, 5, size, isWetGloss ? 'rgba(56,189,248,0.86)' : hasIceHint ? 'rgba(125,211,252,0.84)' : 'rgba(250,204,21,0.82)');
  paintLine(size - 35, 0, 5, size, isWetGloss ? 'rgba(56,189,248,0.86)' : hasIceHint ? 'rgba(125,211,252,0.84)' : 'rgba(250,204,21,0.82)');

  // Dashed center line
  ctx.fillStyle = 'rgba(248,250,252,0.86)';
  for (let y = 18; y < size; y += 85) {
    ctx.fillRect(size / 2 - 5, y, 10, 44);
  }

  // Subtle asphalt grit & tire scuff wear chipping over painted lines
  for (let i = 0; i < 620; i++) {
    const side = rand();
    const wx = side < 0.38 ? 13 + rand() * 24 : side < 0.76 ? size - 37 + rand() * 24 : size / 2 - 6 + rand() * 12;
    const wy = rand() * size;
    ctx.fillStyle = asphaltBase;
    ctx.globalAlpha = 0.25 + rand() * 0.45;
    ctx.fillRect(wx, wy, 1.5 + rand() * 3.5, 2 + rand() * 5);
  }
  ctx.globalAlpha = 1;

  // Bump map: crisp micro-aggregate & gravel heightfield (flattened in standing water)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8200; i++) {
    const g = 68 + Math.floor(rand() * 122);
    bctx.fillStyle = `rgb(${g},${g},${g})`;
    bctx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  // Slightly raised paint stripes in bump map
  bctx.fillStyle = 'rgba(164,164,164,0.45)';
  bctx.fillRect(7, 0, 6, 256);
  bctx.fillRect(243, 0, 6, 256);
  if (puddleStrength > 0.14) {
    drawPuddleSet(bctx, 0.5, 'rgba(128,128,128,0.92)', 'rgba(128,128,128,0)', 1);
  }

  // Roughness map: matte aggregate (~0.84-0.94), slightly smoother worn rubber (~0.68), mirror puddles (~0.10)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = isWetGloss ? '#828282' : '#dadada';
  rctx.fillRect(0, 0, 256, 256);
  // Rubber tire tracks slightly smoother than coarse aggregate
  rctx.fillStyle = isWetGloss ? 'rgba(92,92,92,0.42)' : 'rgba(168,168,168,0.42)';
  [52, 64, 84, 172, 192, 204].forEach((tx) => rctx.fillRect(tx - 6, 0, 12, 256));
  for (let i = 0; i < 2400; i++) {
    const v = isWetGloss ? 110 + Math.floor(rand() * 62) : 196 + Math.floor(rand() * 52);
    rctx.fillStyle = `rgba(${v},${v},${v},0.38)`;
    rctx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  if (puddleStrength > 0.14) {
    const innerRough = isWetGloss ? 'rgba(18,18,18,0.95)' : hasIceHint ? 'rgba(26,26,26,0.92)' : 'rgba(38,38,38,0.88)';
    drawPuddleSet(rctx, 0.5, innerRough, 'rgba(128,128,128,0)', Math.min(1, 0.72 + puddleStrength * 0.28));
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(colorCanvas), renderer, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(bumpCanvas), renderer, false),
    roughnessMap: configureTexture(new THREE.CanvasTexture(roughCanvas), renderer, false),
  };
}

/**
 * Painted concrete kerb / rumble-strip PBR set (albedo + bump + roughness)
 * with subtle brush grain, bevel seams, and light edge dust/scuffing.
 */
export function createKerbTextures(
  renderer: THREE.WebGLRenderer,
  baseHex: string,
  dustHex = '#c89b6e'
): PBRTextureSet {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const rand = makeSeededRand(baseHex.charCodeAt(1) * 97 + baseHex.charCodeAt(3) * 31);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle concrete block shading & brushed longitudinal paint grain
  for (let i = 0; i < 64; i++) {
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.065)' : 'rgba(0,0,0,0.075)';
    ctx.fillRect(0, y, size, 1 + rand() * 3.5);
  }

  // Painted concrete pore & aggregate speckles
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.075)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  // Beveled rumble grooves across kerb face
  for (let y = 0; y < size; y += 64) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(0, y, size, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(0, y + 4, size, 2);
  }

  // Subtle rubber tire scuff marks on the inside road edge
  for (let i = 0; i < 9; i++) {
    const sy = rand() * size;
    const sw = 24 + rand() * 48;
    const sg = ctx.createLinearGradient(0, sy, sw, sy);
    sg.addColorStop(0, 'rgba(15,15,18,0.28)');
    sg.addColorStop(1, 'rgba(15,15,18,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, sy, sw, 6 + rand() * 12);
  }

  // Dusty/scuffed edge gradient along outer & bottom borders
  const [dr, dg, db] = hexToRgb(dustHex);
  const dustL = ctx.createLinearGradient(0, 0, size * 0.28, 0);
  dustL.addColorStop(0, `rgba(${dr},${dg},${db},0.34)`);
  dustL.addColorStop(1, `rgba(${dr},${dg},${db},0)`);
  ctx.fillStyle = dustL;
  ctx.fillRect(0, 0, size * 0.28, size);

  const dustR = ctx.createLinearGradient(size, 0, size * 0.72, 0);
  dustR.addColorStop(0, `rgba(${dr},${dg},${db},0.42)`);
  dustR.addColorStop(1, `rgba(${dr},${dg},${db},0)`);
  ctx.fillStyle = dustR;
  ctx.fillRect(size * 0.72, 0, size * 0.28, size);

  // Dust specks near edges
  for (let i = 0; i < 480; i++) {
    const nearEdge = rand() > 0.5 ? rand() * 58 : size - rand() * 58;
    ctx.fillStyle = `rgba(${dr},${dg},${db},${0.22 + rand() * 0.35})`;
    ctx.fillRect(nearEdge, rand() * size, 2 + rand() * 2, 2 + rand() * 2);
  }

  // Bump map for rumble bevels & gritty painted concrete
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 128;
  bumpCanvas.height = 128;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#848484';
  bctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 32) {
    bctx.fillStyle = '#383838';
    bctx.fillRect(0, y, 128, 3);
    bctx.fillStyle = '#bdbdbd';
    bctx.fillRect(0, y + 3, 128, 2);
  }
  for (let i = 0; i < 1600; i++) {
    const g = 90 + Math.floor(rand() * 76);
    bctx.fillStyle = `rgb(${g},${g},${g})`;
    bctx.fillRect(rand() * 128, rand() * 128, 2, 2);
  }

  // Roughness map: painted satin-matte top (~0.62) vs dusty gritty edges (~0.92)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 128;
  roughCanvas.height = 128;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#a4a4a4';
  rctx.fillRect(0, 0, 128, 128);
  const erL = rctx.createLinearGradient(0, 0, 34, 0);
  erL.addColorStop(0, '#eaeaea');
  erL.addColorStop(1, 'rgba(234,234,234,0)');
  rctx.fillStyle = erL;
  rctx.fillRect(0, 0, 34, 128);
  const erR = rctx.createLinearGradient(128, 0, 94, 0);
  erR.addColorStop(0, '#eaeaea');
  erR.addColorStop(1, 'rgba(234,234,234,0)');
  rctx.fillStyle = erR;
  rctx.fillRect(94, 0, 34, 128);
  for (let i = 0; i < 800; i++) {
    const v = 138 + Math.floor(rand() * 78);
    rctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    rctx.fillRect(rand() * 128, rand() * 128, 2, 2);
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(colorCanvas), renderer, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(bumpCanvas), renderer, false),
    roughnessMap: configureTexture(new THREE.CanvasTexture(roughCanvas), renderer, false),
  };
}

/**
 * Rich biome-authentic procedural ground PBR set (albedo + bump + roughness):
 * undulating wind-blown dunes, striations & pebbles for desert/canyon/beach,
 * wind-carved snow drifts for alpine, volcanic basalt ash ridges, urban stone pavers,
 * and layered meadow turf striations for grassy biomes.
 */
export function createGroundTextures(
  renderer: THREE.WebGLRenderer,
  baseHex: string,
  accentHex: string,
  biome: CircuitDef['biome'] = 'stadium',
  repeat = 38
): PBRTextureSet {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bctx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rctx = roughCanvas.getContext('2d')!;

  const rand = makeSeededRand(biome.charCodeAt(0) * 313 + baseHex.charCodeAt(2) * 19);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  rctx.fillStyle = biome === 'alpine' ? '#9c9c9c' : biome === 'city' ? '#b8b8b8' : '#e0e0e0';
  rctx.fillRect(0, 0, 256, 256);

  const isSandy = biome === 'canyon' || biome === 'desert' || biome === 'beach';

  if (isSandy) {
    // Undulating tileable dune waves + wind striations (sin/cos periodic over 2π!)
    const img = ctx.getImageData(0, 0, size, size);
    const bImg = bctx.getImageData(0, 0, 256, 256);
    const rImg = rctx.getImageData(0, 0, 256, 256);
    const [br, bg, bb] = hexToRgb(baseHex);
    const [ar, ag, ab] = hexToRgb(accentHex);

    const k = (Math.PI * 2) / size;
    for (let y = 0; y < size; y++) {
      const ty = y * k;
      for (let x = 0; x < size; x++) {
        const tx = x * k;
        // Macro dune swell
        const macro = Math.sin(tx * 2 + Math.sin(ty * 1) * 0.75) * 0.5 + 0.5;
        // Crisp wind-blown sand ripples (periodic!)
        const ripplePhase = ty * 14 + Math.sin(tx * 3 + ty * 2) * 1.45 + Math.cos(tx * 5 - ty * 1) * 0.45;
        const ripple = Math.sin(ripplePhase);
        const crest = Math.pow(Math.max(0, ripple), 1.4);
        const trough = Math.pow(Math.max(0, -ripple), 1.2);
        // Fine cross-striation wind streak
        const fine = Math.sin(ty * 34 + tx * 2 + Math.sin(tx * 6) * 0.9) * 0.5 + 0.5;

        const blend = Math.max(0, Math.min(1, macro * 0.55 + crest * 0.25 + fine * 0.12));
        const shade = 0.88 + macro * 0.14 + crest * 0.11 - trough * 0.13;
        const idx = (y * size + x) * 4;
        img.data[idx] = Math.max(0, Math.min(255, (br * (1 - blend * 0.48) + ar * (blend * 0.48)) * shade));
        img.data[idx + 1] = Math.max(0, Math.min(255, (bg * (1 - blend * 0.48) + ag * (blend * 0.48)) * shade));
        img.data[idx + 2] = Math.max(0, Math.min(255, (bb * (1 - blend * 0.48) + ab * (blend * 0.48)) * shade));
        img.data[idx + 3] = 255;

        if ((x & 1) === 0 && (y & 1) === 0) {
          const bIdx = ((y >> 1) * 256 + (x >> 1)) * 4;
          const bv = Math.max(0, Math.min(255, Math.round(128 + (macro - 0.5) * 46 + ripple * 48 + (fine - 0.5) * 16)));
          bImg.data[bIdx] = bv;
          bImg.data[bIdx + 1] = bv;
          bImg.data[bIdx + 2] = bv;
          bImg.data[bIdx + 3] = 255;

          // Sunlit dune crests slightly more satin (~0.72), troughs matte (~0.95)
          const rv = Math.max(155, Math.min(246, Math.round(230 - crest * 46 - macro * 14)));
          rImg.data[bIdx] = rv;
          rImg.data[bIdx + 1] = rv;
          rImg.data[bIdx + 2] = rv;
          rImg.data[bIdx + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    bctx.putImageData(bImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);

    // Scattered small desert pebbles, grit & occasional mineral flecks
    for (let i = 0; i < 680; i++) {
      const px = rand() * size;
      const py = rand() * size;
      const pr = 1.4 + rand() * 3.4;
      const isLight = rand() > 0.52;
      ctx.fillStyle = isLight ? 'rgba(255,244,218,0.48)' : 'rgba(62,34,14,0.44)';
      ctx.beginPath();
      ctx.ellipse(px, py, pr, pr * 0.68, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();

      bctx.fillStyle = isLight ? 'rgba(215,215,215,0.7)' : 'rgba(190,190,190,0.6)';
      bctx.beginPath();
      bctx.arc(px * 0.5, py * 0.5, Math.max(1, pr * 0.55), 0, Math.PI * 2);
      bctx.fill();

      rctx.fillStyle = 'rgba(210,210,210,0.6)';
      rctx.beginPath();
      rctx.arc(px * 0.5, py * 0.5, Math.max(1, pr * 0.5), 0, Math.PI * 2);
      rctx.fill();
    }
    for (let i = 0; i < 5500; i++) {
      const gx = rand() * size;
      const gy = rand() * size;
      ctx.fillStyle = rand() > 0.45 ? 'rgba(255,248,225,0.12)' : 'rgba(55,28,10,0.13)';
      ctx.fillRect(gx, gy, 2, 2);
    }
  } else if (biome === 'city') {
    // Sleek urban plaza stone pavers with damp sheen variation
    const tile = 64;
    for (let r = 0; r < size / tile; r++) {
      for (let c = 0; c < size / tile; c++) {
        const shade = (r + c) % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.10)';
        ctx.fillStyle = shade;
        ctx.fillRect(c * tile + 2, r * tile + 2, tile - 4, tile - 4);
        ctx.strokeStyle = 'rgba(8,14,28,0.45)';
        ctx.lineWidth = 3;
        ctx.strokeRect(c * tile + 1, r * tile + 1, tile - 2, tile - 2);
        const rv = 110 + Math.floor(rand() * 90);
        rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
        rctx.fillRect(c * (tile / 2) + 1, r * (tile / 2) + 1, tile / 2 - 2, tile / 2 - 2);
        bctx.strokeStyle = '#383838';
        bctx.lineWidth = 2;
        bctx.strokeRect(c * (tile / 2), r * (tile / 2), tile / 2, tile / 2);
      }
    }
    for (let i = 0; i < 3200; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.1)';
      ctx.fillRect(rand() * size, rand() * size, 2, 2);
    }
  } else if (biome === 'alpine') {
    // Wind-carved crystalline snow drifts + subtle sparkling facets
    const k = (Math.PI * 2) / size;
    const img = ctx.getImageData(0, 0, size, size);
    const bImg = bctx.getImageData(0, 0, 256, 256);
    const rImg = rctx.getImageData(0, 0, 256, 256);
    const [br, bg, bb] = hexToRgb(baseHex);
    const [ar, ag, ab] = hexToRgb(accentHex);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const d1 = Math.sin(x * k * 2 + Math.cos(y * k * 2) * 0.8);
        const d2 = Math.sin(y * k * 8 + x * k * 2) * 0.35;
        const w = (d1 + d2) * 0.5 + 0.5;
        const idx = (y * size + x) * 4;
        img.data[idx] = Math.round(br * (1 - w * 0.25) + ar * (w * 0.25));
        img.data[idx + 1] = Math.round(bg * (1 - w * 0.25) + ag * (w * 0.25));
        img.data[idx + 2] = Math.round(bb * (1 - w * 0.25) + ab * (w * 0.25));
        img.data[idx + 3] = 255;
        if ((x & 1) === 0 && (y & 1) === 0) {
          const bi = ((y >> 1) * 256 + (x >> 1)) * 4;
          const bv = Math.max(0, Math.min(255, Math.round(128 + (w - 0.5) * 90)));
          bImg.data[bi] = bImg.data[bi + 1] = bImg.data[bi + 2] = bv;
          bImg.data[bi + 3] = 255;
          const rv = Math.max(96, Math.min(210, Math.round(188 - w * 58)));
          rImg.data[bi] = rImg.data[bi + 1] = rImg.data[bi + 2] = rv;
          rImg.data[bi + 3] = 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    bctx.putImageData(bImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.fillRect(rand() * size, rand() * size, 2.5, 2.5);
    }
  } else if (biome === 'volcano') {
    // Cooled basalt crust striations + ash speckles + faint ember veins
    const k = (Math.PI * 2) / size;
    for (let i = 0; i < 110; i++) {
      const y = rand() * size;
      ctx.strokeStyle = rand() > 0.35 ? accentHex : 'rgba(20,14,12,0.55)';
      ctx.globalAlpha = 0.24 + rand() * 0.26;
      ctx.lineWidth = 4 + rand() * 14;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 24) {
        const wy = y + Math.sin(x * k * 2 + i) * 14;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
      bctx.strokeStyle = rand() > 0.5 ? '#c0c0c0' : '#404040';
      bctx.lineWidth = 3 + rand() * 6;
      bctx.beginPath();
      for (let x = 0; x <= 256; x += 16) {
        const wy = y * 0.5 + Math.sin(x * k * 4 + i) * 7;
        if (x === 0) bctx.moveTo(x, wy);
        else bctx.lineTo(x, wy);
      }
      bctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 4200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = rand() > 0.96 ? 'rgba(255,140,40,0.45)' : rand() > 0.45 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.28)';
      ctx.fillRect(x, y, 2, 2);
    }
  } else {
    // Lush directional meadow / autumn / sakura turf striations + scattered blades/pebbles
    const k = (Math.PI * 2) / size;
    for (let i = 0; i < 95; i++) {
      const y = rand() * size;
      ctx.strokeStyle = accentHex;
      ctx.globalAlpha = 0.14 + rand() * 0.18;
      ctx.lineWidth = 8 + rand() * 20;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 24) {
        const wy = y + Math.sin(x * k * 2 + i * 0.8) * 10;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();

      bctx.strokeStyle = i % 2 === 0 ? '#a8a8a8' : '#5e5e5e';
      bctx.lineWidth = 4 + rand() * 8;
      bctx.beginPath();
      for (let x = 0; x <= 256; x += 16) {
        const wy = y * 0.5 + Math.sin(x * k * 4 + i * 0.8) * 5;
        if (x === 0) bctx.moveTo(x, wy);
        else bctx.lineTo(x, wy);
      }
      bctx.stroke();
    }
    ctx.globalAlpha = 1;
    // Fine grass/leaf tufts & tiny pebbles
    for (let i = 0; i < 3600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const p = rand();
      ctx.fillStyle =
        biome === 'sakura' && p > 0.94
          ? 'rgba(255,190,210,0.65)'
          : biome === 'autumn' && p > 0.92
          ? 'rgba(250,204,21,0.52)'
          : p > 0.5
          ? 'rgba(255,255,255,0.08)'
          : 'rgba(0,0,0,0.09)';
      ctx.fillRect(x, y, 2, p > 0.85 ? 4 : 2);
      if (i < 1600) {
        const v = 185 + Math.floor(rand() * 58);
        rctx.fillStyle = `rgba(${v},${v},${v},0.4)`;
        rctx.fillRect(x * 0.5, y * 0.5, 2, 2);
      }
    }
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(colorCanvas), renderer, true, repeat, repeat),
    bumpMap: configureTexture(new THREE.CanvasTexture(bumpCanvas), renderer, false, repeat, repeat),
    roughnessMap: configureTexture(new THREE.CanvasTexture(roughCanvas), renderer, false, repeat, repeat),
  };
}

/**
 * Biome-matched embankment / road-shoulder PBR texture set so sloped track edges
 * blend organically into surrounding dunes, cliffs, snow, or meadows.
 */
export function createEmbankmentTextures(
  renderer: THREE.WebGLRenderer,
  baseHex: string,
  accentHex: string,
  biome: CircuitDef['biome']
): PBRTextureSet {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const rand = makeSeededRand(biome.charCodeAt(0) * 541 + 17);

  const topCol =
    biome === 'canyon' || biome === 'desert'
      ? mixHex(accentHex, baseHex, 0.35)
      : biome === 'alpine'
      ? mixHex(baseHex, '#cbd5e1', 0.25)
      : biome === 'volcano'
      ? '#3a2926'
      : mixHex(baseHex, accentHex, 0.35);

  const g = ctx.createLinearGradient(0, 0, size, 0);
  g.addColorStop(0, topCol);
  g.addColorStop(0.55, baseHex);
  g.addColorStop(1, accentHex);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Horizontal stratified erosion ribs running along the track shoulder
  for (let i = 0; i < 42; i++) {
    const x = rand() * size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.14)' : 'rgba(255,245,225,0.1)';
    ctx.fillRect(x, 0, 2 + rand() * 6, size);
  }
  for (let i = 0; i < 1900; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.16)';
    ctx.fillRect(rand() * size, rand() * size, 2.5, 2.5);
  }

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 128;
  bumpCanvas.height = 128;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 28; i++) {
    bctx.fillStyle = i % 2 === 0 ? '#a8a8a8' : '#585858';
    bctx.fillRect(rand() * 128, 0, 2 + rand() * 4, 128);
  }
  for (let i = 0; i < 1200; i++) {
    const v = 70 + Math.floor(rand() * 116);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(rand() * 128, rand() * 128, 2, 2);
  }

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 128;
  roughCanvas.height = 128;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#dfdfdf';
  rctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 600; i++) {
    const v = 195 + Math.floor(rand() * 55);
    rctx.fillStyle = `rgba(${v},${v},${v},0.45)`;
    rctx.fillRect(rand() * 128, rand() * 128, 2, 2);
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(colorCanvas), renderer, true, 1, 1),
    bumpMap: configureTexture(new THREE.CanvasTexture(bumpCanvas), renderer, false, 1, 1),
    roughnessMap: configureTexture(new THREE.CanvasTexture(roughCanvas), renderer, false, 1, 1),
  };
}

export function createGroundNoiseTexture(
  renderer: THREE.WebGLRenderer,
  baseHex: string,
  accentHex: string
): THREE.CanvasTexture {
  return createGroundTextures(renderer, baseHex, accentHex, 'stadium', 28).map;
}

export function createTireTreadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#404040';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#d4d4d4';
  ctx.lineWidth = 6;
  for (let y = -16; y < 144; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(64, y + 14);
    ctx.lineTo(128, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

export function createCheckeredTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const cell = 16;
  for (let y = 0; y < 64; y += cell) {
    for (let x = 0; x < 256; x += cell) {
      const dark = ((x / cell) + (y / cell)) % 2 === 0;
      ctx.fillStyle = dark ? '#0b1220' : '#ffffff';
      ctx.fillRect(x, y, cell, cell);
    }
  }
  // Crisp golden Mario Kart start-line border trim
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 256, 4);
  ctx.fillRect(0, 60, 256, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

export function createBoostPadTextures(renderer: THREE.WebGLRenderer): PBRTextureSet {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const ectx = emissiveCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 128;
  bumpCanvas.height = 128;
  const bctx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 128;
  roughCanvas.height = 128;
  const rctx = roughCanvas.getContext('2d')!;

  // Dark brushed metallic boost housing
  const bgGrad = ctx.createLinearGradient(0, 0, size, 0);
  bgGrad.addColorStop(0, '#091124');
  bgGrad.addColorStop(0.5, '#132145');
  bgGrad.addColorStop(1, '#091124');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal brushed louver grooves
  for (let y = 0; y < size; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.22)';
    ctx.fillRect(18, y, size - 36, 3);
  }

  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#505050';
  bctx.fillRect(0, 0, 128, 128);
  rctx.fillStyle = '#9a9a9a';
  rctx.fillRect(0, 0, 128, 128);

  // High-contrast hazard-striped outer borders (yellow/slate) + glowing cyan inner edge
  for (const bx of [0, size - 18]) {
    ctx.fillStyle = '#0b101d';
    ctx.fillRect(bx, 0, 18, size);
    ctx.fillStyle = '#ffd60a';
    for (let y = -24; y < size + 24; y += 32) {
      ctx.beginPath();
      ctx.moveTo(bx, y);
      ctx.lineTo(bx + 18, y + 14);
      ctx.lineTo(bx + 18, y + 28);
      ctx.lineTo(bx, y + 14);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.fillStyle = '#00f5ff';
  ctx.fillRect(18, 0, 5, size);
  ctx.fillRect(size - 23, 0, 5, size);
  ectx.fillStyle = '#00d8f5';
  ectx.fillRect(18, 0, 5, size);
  ectx.fillRect(size - 23, 0, 5, size);

  // Luminous triple chevrons tiled seamlessly vertically!
  const colors = ['#ff3b6b', '#ffd60a', '#00f5ff'];
  const drawChevron = (target: CanvasRenderingContext2D, y: number, color: string, sc: number, pad = 0) => {
    target.fillStyle = color;
    target.beginPath();
    target.moveTo((30 - pad) * sc, (y + 66 + pad) * sc);
    target.lineTo(128 * sc, (y + 2) * sc);
    target.lineTo((226 + pad) * sc, (y + 66 + pad) * sc);
    target.lineTo((226 + pad) * sc, (y + 38) * sc);
    target.lineTo(128 * sc, (y - 24) * sc);
    target.lineTo((30 - pad) * sc, (y + 38) * sc);
    target.closePath();
    target.fill();
  };

  for (let i = 0; i < 3; i++) {
    const baseY = 26 + i * 85;
    for (const oy of [-size, 0, size]) {
      const y = baseY + oy;
      ctx.shadowColor = colors[i];
      ctx.shadowBlur = 16;
      drawChevron(ctx, y, colors[i], 1);
      ctx.shadowBlur = 0;
      drawChevron(ctx, y + 6, 'rgba(255,255,255,0.68)', 1, -8);

      ectx.shadowColor = colors[i];
      ectx.shadowBlur = 14;
      drawChevron(ectx, y, colors[i], 1);
      ectx.shadowBlur = 0;

      // Raised glossy chevron relief in bump & low roughness
      drawChevron(bctx, y, '#dedede', 0.5);
      drawChevron(rctx, y, '#262626', 0.5);
    }
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(colorCanvas), renderer, true),
    emissiveMap: configureTexture(new THREE.CanvasTexture(emissiveCanvas), renderer, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(bumpCanvas), renderer, false),
    roughnessMap: configureTexture(new THREE.CanvasTexture(roughCanvas), renderer, false),
  };
}

export function createBoostPadTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  return createBoostPadTextures(renderer).map;
}

export function createHazardStripeTexture(renderer: THREE.WebGLRenderer, colorA = '#ffd60a', colorB = '#0f172a'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = colorB;
  ctx.fillRect(0, 0, 128, 32);
  ctx.fillStyle = colorA;
  for (let x = -32; x < 160; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 32);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 30, 0);
    ctx.lineTo(x + 14, 32);
    ctx.closePath();
    ctx.fill();
  }
  return configureTexture(new THREE.CanvasTexture(canvas), renderer, true, 3, 1);
}

export function createRampTextures(renderer: THREE.WebGLRenderer): PBRTextureSet {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const ectx = emissiveCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 128;
  bumpCanvas.height = 128;
  const bctx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 128;
  roughCanvas.height = 128;
  const rctx = roughCanvas.getContext('2d')!;

  ctx.fillStyle = '#0369a1';
  ctx.fillRect(0, 0, size, size);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, 128, 128);
  rctx.fillStyle = '#606060';
  rctx.fillRect(0, 0, 128, 128);

  // Bright gold/cyan side warning rails
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 18, size);
  ctx.fillRect(size - 18, 0, 18, size);

  for (let i = 0; i < 4; i++) {
    const y = i * 64 + 12;
    for (const oy of [-size, 0, size]) {
      const col = i % 2 === 0 ? '#00f5ff' : '#fde047';
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(28, y + oy + 46);
      ctx.lineTo(128, y + oy + 4);
      ctx.lineTo(228, y + oy + 46);
      ctx.lineTo(228, y + oy + 24);
      ctx.lineTo(128, y + oy - 18);
      ctx.lineTo(28, y + oy + 24);
      ctx.closePath();
      ctx.fill();

      ectx.fillStyle = col;
      ectx.beginPath();
      ectx.moveTo(28, y + oy + 46);
      ectx.lineTo(128, y + oy + 4);
      ectx.lineTo(228, y + oy + 46);
      ectx.lineTo(228, y + oy + 24);
      ectx.lineTo(128, y + oy - 18);
      ectx.lineTo(28, y + oy + 24);
      ectx.closePath();
      ectx.fill();

      bctx.fillStyle = '#d4d4d4';
      bctx.fillRect(14, (y + oy) * 0.5, 100, 10);
      rctx.fillStyle = '#303030';
      rctx.fillRect(14, (y + oy) * 0.5, 100, 10);
    }
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(colorCanvas), renderer, true),
    emissiveMap: configureTexture(new THREE.CanvasTexture(emissiveCanvas), renderer, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(bumpCanvas), renderer, false),
    roughnessMap: configureTexture(new THREE.CanvasTexture(roughCanvas), renderer, false),
  };
}

export function createMudTextures(renderer: THREE.WebGLRenderer): PBRTextureSet {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const rand = makeSeededRand(919);

  ctx.fillStyle = '#653a14';
  ctx.fillRect(0, 0, size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 128;
  bumpCanvas.height = 128;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 128, 128);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 128;
  roughCanvas.height = 128;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#b4b4b4';
  rctx.fillRect(0, 0, 128, 128);

  // Churned organic mud swells & wet puddles
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 10 + rand() * 26;
    const ry = 8 + rand() * 18;
    const wet = rand() > 0.58;
    ctx.fillStyle = wet ? 'rgba(56,30,10,0.58)' : 'rgba(138,84,34,0.42)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();

    bctx.fillStyle = wet ? 'rgba(65,65,65,0.6)' : 'rgba(195,195,195,0.55)';
    bctx.beginPath();
    bctx.ellipse(x * 0.5, y * 0.5, rx * 0.5, ry * 0.5, 0, 0, Math.PI * 2);
    bctx.fill();

    if (wet) {
      rctx.fillStyle = 'rgba(42,42,42,0.85)';
      rctx.beginPath();
      rctx.ellipse(x * 0.5, y * 0.5, rx * 0.45, ry * 0.45, 0, 0, Math.PI * 2);
      rctx.fill();
    }
  }
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(200,140,80,0.12)' : 'rgba(28,14,4,0.22)';
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  return {
    map: configureTexture(new THREE.CanvasTexture(colorCanvas), renderer, true),
    bumpMap: configureTexture(new THREE.CanvasTexture(bumpCanvas), renderer, false),
    roughnessMap: configureTexture(new THREE.CanvasTexture(roughCanvas), renderer, false),
  };
}

/**
 * Feathered transparent dual-tire rubber mark texture overlaid along the
 * curvature-shifted ideal racing line so corners visibly carry dark rubber tracks.
 */
export function createTireGrooveOverlayTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const rand = makeSeededRand(707);
  [size * 0.28, size * 0.72].forEach((cx) => {
    const grad = ctx.createLinearGradient(cx - 38, 0, cx + 38, 0);
    grad.addColorStop(0, 'rgba(10,10,14,0)');
    grad.addColorStop(0.3, 'rgba(10,10,14,0.26)');
    grad.addColorStop(0.5, 'rgba(6,6,10,0.38)');
    grad.addColorStop(0.7, 'rgba(10,10,14,0.26)');
    grad.addColorStop(1, 'rgba(10,10,14,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - 38, 0, 76, size);

    for (let i = 0; i < 120; i++) {
      const tx = cx + (rand() - 0.5) * 48;
      const ty = rand() * size;
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(tx, ty, 1.5 + rand() * 2, 12 + rand() * 28);
    }
  });

  return configureTexture(new THREE.CanvasTexture(canvas), renderer, true, 1, 1);
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 60);
  grad.addColorStop(0, 'rgba(8,18,38,0.62)');
  grad.addColorStop(0.55, 'rgba(12,24,48,0.28)');
  grad.addColorStop(1, 'rgba(12,24,48,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGlowSpriteTexture(innerHex = '#ffffff', midHex = '#ffd54f'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, innerHex);
  grad.addColorStop(0.32, midHex);
  grad.addColorStop(0.68, 'rgba(255,220,120,0.18)');
  grad.addColorStop(1, 'rgba(255,220,120,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSunFlareTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 124);
  g.addColorStop(0, 'rgba(255,255,245,0.95)');
  g.addColorStop(0.18, 'rgba(255,238,170,0.68)');
  g.addColorStop(0.45, 'rgba(255,205,110,0.2)');
  g.addColorStop(1, 'rgba(255,200,100,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle crisp horizontal & diagonal anamorphic flare rays
  ctx.save();
  ctx.translate(128, 128);
  const drawRay = (angle: number, len: number, thick: number, alpha: number) => {
    ctx.save();
    ctx.rotate(angle);
    const rg = ctx.createLinearGradient(-len, 0, len, 0);
    rg.addColorStop(0, 'rgba(255,245,200,0)');
    rg.addColorStop(0.5, `rgba(255,250,220,${alpha})`);
    rg.addColorStop(1, 'rgba(255,245,200,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(-len, -thick * 0.5, len * 2, thick);
    ctx.restore();
  };
  drawRay(0, 124, 10, 0.48);
  drawRay(Math.PI / 6, 92, 5, 0.25);
  drawRay(-Math.PI / 6, 92, 5, 0.25);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCityWindowTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1b2b5e';
  ctx.fillRect(0, 0, 128, 256);

  for (let y = 10; y < 248; y += 14) {
    for (let x = 8; x < 120; x += 14) {
      const lit = Math.random() > 0.25;
      if (lit) {
        const hue = Math.random();
        ctx.fillStyle = hue < 0.36 ? '#fde047' : hue < 0.7 ? '#38bdf8' : '#ff6ec7';
        ctx.globalAlpha = 0.75 + Math.random() * 0.25;
      } else {
        ctx.fillStyle = '#253978';
        ctx.globalAlpha = 0.7;
      }
      ctx.fillRect(x, y, 8, 8);
    }
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createSkyGradientMaterial(topHex: string, horizonHex: string, sunHex: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(topHex) },
      horizonColor: { value: new THREE.Color(horizonHex) },
      sunColor: { value: new THREE.Color(sunHex) },
      sunDir: { value: new THREE.Vector3(0.5, 0.35, -0.7).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 sunColor;
      uniform vec3 sunDir;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y * 1.35, 0.0, 1.0);
        vec3 col = mix(horizonColor, topColor, pow(h, 0.58));
        // Soft sunlit horizon ribbon
        float band = pow(1.0 - abs(dir.y), 6.0);
        col += sunColor * band * 0.14;
        float sunGlow = max(dot(dir, sunDir), 0.0);
        col += sunColor * pow(sunGlow, 14.0) * 0.55;
        col += vec3(1.0, 0.99, 0.95) * pow(sunGlow, 180.0) * 1.15;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createBannerTexture(renderer: THREE.WebGLRenderer, text: string, bg: string, fg: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.2, bg);
  grad.addColorStop(0.5, '#1d4ed8');
  grad.addColorStop(0.8, bg);
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 112);

  // Checkered racing ends (authentic Mario Kart grand-prix gantry!)
  const cell = 14;
  for (const xStart of [0, 512 - cell * 4]) {
    for (let y = 0; y < 112; y += cell) {
      for (let x = 0; x < cell * 4; x += cell) {
        const dark = ((x / cell) + (y / cell)) % 2 === 0;
        ctx.fillStyle = dark ? '#0b1220' : '#f8fafc';
        ctx.fillRect(xStart + x, y, cell, cell);
      }
    }
  }

  // Subtle diagonal sunlit speed stripes
  ctx.fillStyle = fg;
  ctx.globalAlpha = 0.22;
  for (let x = 40; x < 480; x += 52) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 22, 0);
    ctx.lineTo(x - 16, 112);
    ctx.lineTo(x - 38, 112);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Glossy golden top & bottom rails
  ctx.fillStyle = fg;
  ctx.fillRect(0, 0, 512, 8);
  ctx.fillRect(0, 104, 512, 8);
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.35;
  ctx.fillRect(0, 8, 512, 3);
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#090d16';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.font = '800 40px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText(text, 256, 58, 384);
  ctx.fillText(text, 256, 58, 384);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
}

export function createRockStrataTexture(
  renderer: THREE.WebGLRenderer,
  bands: string[] = ['#b84f24', '#d96b34', '#e88b48', '#a13f1c', '#f0b27a', '#c95c2c']
): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bands[0];
  ctx.fillRect(0, 0, w, h);

  // Horizontal geological sandstone bands with soft wave distortion
  let y = 0;
  let bi = 0;
  while (y < h) {
    const bandH = 12 + ((bi * 19) % 24);
    ctx.fillStyle = bands[bi % bands.length];
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= w; x += 16) {
      const wave = Math.sin(x * 0.049 + bi * 1.3) * 3.5 + Math.cos(x * 0.098 - bi) * 1.8;
      ctx.lineTo(x, y + wave);
    }
    ctx.lineTo(w, y + bandH + 8);
    ctx.lineTo(0, y + bandH + 8);
    ctx.closePath();
    ctx.fill();

    // Crisp recessed dark crevice seam between strata
    ctx.strokeStyle = 'rgba(42,16,8,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 16) {
      const wave = Math.sin(x * 0.049 + bi * 1.3) * 3.5 + Math.cos(x * 0.098 - bi) * 1.8;
      if (x === 0) ctx.moveTo(x, y + wave);
      else ctx.lineTo(x, y + wave);
    }
    ctx.stroke();

    y += bandH;
    bi++;
  }

  // Subtle vertical erosion cracks & grit speckles
  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,240,220,0.08)' : 'rgba(30,12,6,0.1)';
    ctx.fillRect(Math.random() * w, Math.random() * h, 2 + (i % 3), 2);
  }
  ctx.strokeStyle = 'rgba(40,14,6,0.18)';
  ctx.lineWidth = 1.5;
  for (let c = 0; c < 18; c++) {
    const cx = Math.random() * w;
    const cy = Math.random() * h;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + (Math.random() - 0.5) * 14, cy + 16 + Math.random() * 28);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.68, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFlamePlumeTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Multi-layered teardrop flame aura with bright white-hot core
  const outer = ctx.createRadialGradient(64, 72, 4, 64, 64, 58);
  outer.addColorStop(0, 'rgba(255,255,245,1)');
  outer.addColorStop(0.22, 'rgba(255,230,110,0.92)');
  outer.addColorStop(0.5, 'rgba(255,130,30,0.62)');
  outer.addColorStop(0.78, 'rgba(239,68,68,0.22)');
  outer.addColorStop(1, 'rgba(239,68,68,0)');
  ctx.fillStyle = outer;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSparkStreakTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,248,200,0.95)');
  g.addColorStop(0.42, 'rgba(255,190,80,0.55)');
  g.addColorStop(0.75, 'rgba(255,100,20,0.14)');
  g.addColorStop(1, 'rgba(255,80,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDustCloudTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  // Soft layered puffy cloud silhouette so dust never looks like a flat dot or square
  const puffs = [
    [32, 32, 22, 0.72],
    [22, 36, 15, 0.45],
    [42, 34, 16, 0.48],
    [31, 22, 14, 0.4],
  ];
  for (const [cx, cy, r, a] of puffs) {
    const g = ctx.createRadialGradient(cx, cy, 1, cx, cy, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.55, `rgba(245,240,230,${a * 0.42})`);
    g.addColorStop(1, 'rgba(240,232,218,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCheckeredTurntableTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 128);
  grad.addColorStop(0, '#1e293b');
  grad.addColorStop(0.7, '#0f172a');
  grad.addColorStop(1, '#090f1d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Crisp subtle concentric tech rings + radial ticks for showroom turntable
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 2;
  [44, 78, 108].forEach((r) => {
    ctx.beginPath();
    ctx.arc(128, 128, r, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 44, 128 + Math.sin(a) * 44);
    ctx.lineTo(128 + Math.cos(a) * 124, 128 + Math.sin(a) * 124);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMysteryBoxTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Vibrant rainbow iridescent Mario Kart 8 Deluxe glass cube
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#ffe600');
  grad.addColorStop(0.28, '#ff4d94');
  grad.addColorStop(0.58, '#00e5ff');
  grad.addColorStop(0.84, '#4ade80');
  grad.addColorStop(1, '#ffe600');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Glossy specular sheen corner
  ctx.fillStyle = 'rgba(255,255,255,0.34)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(size * 0.72, 0);
  ctx.lineTo(0, size * 0.72);
  ctx.closePath();
  ctx.fill();

  // Crisp glowing rainbow edge border
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 20;
  ctx.strokeRect(10, 10, size - 20, size - 20);
  ctx.strokeStyle = 'rgba(15,23,42,0.28)';
  ctx.lineWidth = 5;
  ctx.strokeRect(21, 21, size - 42, size - 42);

  // Bold classic "?" emblem
  ctx.font = '800 176px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 22;
  ctx.strokeStyle = '#1e1b4b';
  ctx.strokeText('?', size / 2, size / 2 + 8);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('?', size / 2, size / 2 + 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createNameTagSprite(
  name: string,
  accentHex: string,
  options?: { isHuman?: boolean; badgeLabel?: string }
): THREE.Sprite {
  const isHuman = Boolean(options?.isHuman);
  const badge = (options?.badgeLabel ?? '').toUpperCase().slice(0, 3);
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 76;
  const ctx = canvas.getContext('2d')!;
  const label = (name.trim() || 'PILOTE').slice(0, 11).toUpperCase();

  ctx.font = '700 28px "Chakra Petch", sans-serif';
  const textW = ctx.measureText(label).width;
  const padX = 18;
  const badgeW = isHuman ? 54 : 24;
  const boxW = Math.min(308, Math.max(120, textW + padX * 2 + badgeW + 10));
  const boxH = 48;
  const x0 = (320 - boxW) / 2;
  const y0 = (76 - boxH) / 2;

  ctx.fillStyle = isHuman ? 'rgba(11, 18, 30, 0.92)' : 'rgba(11, 16, 24, 0.72)';
  ctx.strokeStyle = isHuman ? '#fde047' : accentHex;
  ctx.lineWidth = isHuman ? 4 : 2.8;
  ctx.beginPath();
  ctx.roundRect(x0, y0, boxW, boxH, 12);
  ctx.fill();
  ctx.stroke();

  if (isHuman) {
    // Distinct human-player emblem pill (star/user icon + J1/J2)
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.roundRect(x0 + 7, y0 + 7, 48, boxH - 14, 8);
    ctx.fill();

    // Small crisp player silhouette head+shoulders inside pill or badge text
    if (badge) {
      ctx.fillStyle = '#0b1018';
      ctx.font = '800 22px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, x0 + 31, 39);
    } else {
      ctx.fillStyle = '#0b1018';
      ctx.beginPath();
      ctx.arc(x0 + 31, 30, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x0 + 31, 46, 10, Math.PI, 0);
      ctx.fill();
    }

    ctx.fillStyle = '#fef08a';
    ctx.font = '700 28px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x0 + 66, 39, boxW - 80);
  } else {
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.arc(x0 + 18, 38, 6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x0 + 34, 39, boxW - 48);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(isHuman ? 2.9 : 2.25, isHuman ? 0.69 : 0.54, 1);
  sprite.renderOrder = isHuman ? 12 : 9;
  return sprite;
}

export function createGroundBumpTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  // Rolling micro-ridges + pebbles for sunlight specular variation across ground
  for (let i = 0; i < 480; i++) {
    const v = 90 + Math.floor(Math.random() * 76);
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    ctx.beginPath();
    ctx.ellipse(Math.random() * size, Math.random() * size, 6 + Math.random() * 14, 3 + Math.random() * 8, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 4200; i++) {
    const v = 64 + Math.floor(Math.random() * 128);
    ctx.fillStyle = `rgba(${v},${v},${v},0.45)`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(28, 28);
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createFoliageTexture(
  renderer: THREE.WebGLRenderer,
  baseHex: string,
  highlightHex: string,
  darkHex: string
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Overlapping painted leaf tufts for lush tactile canopy depth
  for (let i = 0; i < 320; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 7 + Math.random() * 14;
    ctx.fillStyle = i % 3 === 0 ? darkHex : i % 3 === 1 ? baseHex : highlightHex;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.72, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Crisp sunlit rim flecks
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = highlightHex;
  for (let i = 0; i < 160; i++) {
    ctx.beginPath();
    ctx.arc(Math.random() * size, Math.random() * size, 2.5 + Math.random() * 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createBarkTexture(
  renderer: THREE.WebGLRenderer,
  baseHex = '#6e4328',
  darkHex = '#3c2112'
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 6) {
    ctx.fillStyle = x % 12 === 0 ? darkHex : 'rgba(255,220,185,0.12)';
    ctx.globalAlpha = x % 12 === 0 ? 0.52 : 0.3;
    ctx.fillRect(x, 0, 2 + (x % 3), size);
  }
  ctx.globalAlpha = 0.25;
  ctx.strokeStyle = darkHex;
  ctx.lineWidth = 2;
  for (let y = 10; y < size; y += 22) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + 6);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createCactusRibTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#25b54b';
  ctx.fillRect(0, 0, size, size);
  // Vertical ribbed shadow/highlight bands + pale needle specks
  for (let x = 0; x < size; x += 16) {
    const g = ctx.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, '#167532');
    g.addColorStop(0.45, '#3fe067');
    g.addColorStop(1, '#167532');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 16, size);
    ctx.fillStyle = 'rgba(255,250,210,0.68)';
    for (let y = 8; y < size; y += 18) {
      ctx.fillRect(x + 7, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createSandstoneBlockTexture(
  renderer: THREE.WebGLRenderer,
  baseHex = '#dca64b',
  mortarHex = '#7c531e'
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  const rows = 8;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * 32;
    for (let c = -1; c < 5; c++) {
      const x = c * 64 + off;
      const y = r * rh;
      ctx.fillStyle = ((r * 3 + c) & 1) === 0 ? 'rgba(255,245,210,0.12)' : 'rgba(60,30,10,0.12)';
      ctx.fillRect(x + 2, y + 2, 60, rh - 4);
      ctx.strokeStyle = mortarHex;
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x, y, 64, rh);
    }
  }
  ctx.globalAlpha = 0.14;
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#3a2208';
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createGrandstandCrowdTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, w, h);

  const fanColors = ['#ef4444', '#f59e0b', '#38bdf8', '#22c55e', '#f472b6', '#a855f7', '#ffffff', '#facc15'];
  for (let row = 0; row < 6; row++) {
    const ry = 12 + row * 19;
    // Bleacher step highlight
    ctx.fillStyle = row % 2 === 0 ? '#334155' : '#263449';
    ctx.fillRect(0, ry - 4, w, 17);
    // Colorful spectators!
    for (let x = 6; x < w - 6; x += 11) {
      const shirt = fanColors[(x * 7 + row * 13) % fanColors.length];
      ctx.fillStyle = shirt;
      ctx.beginPath();
      ctx.roundRect(x, ry + 1, 8, 9, 3);
      ctx.fill();
      ctx.fillStyle = (x + row) % 3 === 0 ? '#fde68a' : '#fed7aa';
      ctx.beginPath();
      ctx.arc(x + 4, ry - 1, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createSponsorBoardTexture(
  renderer: THREE.WebGLRenderer,
  primaryHex: string,
  secondaryHex: string,
  accentHex = '#ffd60a'
): THREE.CanvasTexture {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, w, h);

  // Diagonal racing chevrons for crisp high-speed peripheral read
  ctx.fillStyle = secondaryHex;
  for (let x = -32; x < w + 32; x += 38) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + 18, h / 2);
    ctx.lineTo(x, 0);
    ctx.lineTo(x + 16, 0);
    ctx.lineTo(x + 34, h / 2);
    ctx.lineTo(x + 16, h);
    ctx.closePath();
    ctx.fill();
  }
  // Crisp top & bottom trim rails
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, w, 6);
  ctx.fillRect(0, h - 6, w, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createWaterRippleTexture(renderer: THREE.WebGLRenderer, baseHex = '#00a8d6', foamHex = '#a5f3fc'): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Stylized sparkling caustic wave ribbons
  ctx.strokeStyle = foamHex;
  ctx.lineWidth = 4;
  ctx.globalAlpha = 0.42;
  for (let y = 16; y < size; y += 32) {
    ctx.beginPath();
    for (let x = 0; x <= size; x += 12) {
      const wy = y + Math.sin((x / size) * Math.PI * 4 + y * 0.1) * 8;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 64; i++) {
    ctx.beginPath();
    ctx.ellipse(Math.random() * size, Math.random() * size, 6 + Math.random() * 10, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createLavaTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#5c1406';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 95; i++) {
    ctx.fillStyle = i % 3 === 0 ? '#ffbe0b' : i % 3 === 1 ? '#fb5607' : '#d00000';
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.ellipse(Math.random() * size, Math.random() * size, 16 + Math.random() * 32, 8 + Math.random() * 18, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = '#fff3b0';
  for (let i = 0; i < 38; i++) {
    ctx.beginPath();
    ctx.ellipse(Math.random() * size, Math.random() * size, 8 + Math.random() * 16, 3 + Math.random() * 6, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export function createSnowIceTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#eff7ff';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 140; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#bae6fd' : '#ffffff';
    ctx.globalAlpha = 0.38;
    ctx.beginPath();
    ctx.moveTo(Math.random() * size, Math.random() * size);
    ctx.lineTo(Math.random() * size, Math.random() * size);
    ctx.lineTo(Math.random() * size, Math.random() * size);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 0.7;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 90; i++) {
    ctx.fillRect(Math.random() * size, Math.random() * size, 2.5, 2.5);
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

/**
 * Bright sunny arcade sky-dome environment scene for PMREM baking.
 * Gives glossy clearcoat karts, chrome pipes, visors, coins, water, and
 * wet road puddles vivid blue-sky & warm-sun reflections instead of grey studio light.
 */
export function createArcadeEnvironmentScene(): THREE.Scene {
  const envScene = new THREE.Scene();

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#1e88ff');
  grad.addColorStop(0.32, '#62c4ff');
  grad.addColorStop(0.49, '#fff5d6');
  grad.addColorStop(0.56, '#ffd58c');
  grad.addColorStop(0.75, '#4b9d68');
  grad.addColorStop(1.0, '#1e3a5f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Soft overhead studio sky clouds for sleek curved car-paint specular ribbons
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillRect(36, 48, 128, 18);
  ctx.fillRect(280, 62, 160, 22);
  ctx.fillStyle = 'rgba(255,244,200,0.88)';
  ctx.beginPath();
  ctx.arc(388, 96, 26, 0, Math.PI * 2);
  ctx.fill();

  const domeTex = new THREE.CanvasTexture(canvas);
  domeTex.colorSpace = THREE.SRGBColorSpace;
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(40, 24, 16),
    new THREE.MeshBasicMaterial({ map: domeTex, side: THREE.BackSide })
  );
  envScene.add(dome);

  // Crisp bright highlight softboxes so clearcoat curves catch glossy arcade reflections
  const panelGeo = new THREE.PlaneGeometry(18, 6);
  const warmPanel = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: '#fff3c4', side: THREE.DoubleSide }));
  warmPanel.position.set(16, 14, -14);
  warmPanel.lookAt(0, 0, 0);
  envScene.add(warmPanel);

  const coolPanel = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: '#bae6fd', side: THREE.DoubleSide }));
  coolPanel.position.set(-18, 12, 12);
  coolPanel.lookAt(0, 0, 0);
  envScene.add(coolPanel);

  const topStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 5),
    new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide })
  );
  topStrip.position.set(0, 22, 0);
  topStrip.rotation.x = Math.PI / 2;
  envScene.add(topStrip);

  return envScene;
}

/**
 * Shared procedural metallic clearcoat paint flake & racing center stripe texture
 * for glossy arcade vehicle shells (cached & marked shared so disposal is safe).
 */
export function createRacingLiveryTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  // Ultra-subtle metallic pearl shimmer flecks
  for (let i = 0; i < 1600; i++) {
    const shade = 238 + (i % 18);
    ctx.fillStyle = `rgb(${shade},${shade},${Math.min(255, shade + 2)})`;
    ctx.fillRect((i * 73) % size, (i * 137) % size, 2, 2);
  }

  // Subtle racing twin pinstripe accent (tinted by material color for harmony)
  ctx.fillStyle = 'rgba(255,255,255,0.98)';
  ctx.fillRect(size * 0.43, 0, size * 0.045, size);
  ctx.fillRect(size * 0.525, 0, size * 0.045, size);
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.fillRect(size * 0.415, 0, 3, size);
  ctx.fillRect(size * 0.57, 0, 3, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.userData.shared = true;
  return tex;
}
