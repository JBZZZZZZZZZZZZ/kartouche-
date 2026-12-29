import * as THREE from 'three';

export interface AsphaltTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export function createAsphaltTextures(
  renderer: THREE.WebGLRenderer,
  roadHex: string,
  hasIceHint = false,
  isWetGloss = false
): AsphaltTextureSet {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  ctx.fillStyle = roadHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle racing groove + darkened tire tracks for authentic Mario Kart asphalt
  const groove = ctx.createLinearGradient(0, 0, size, 0);
  groove.addColorStop(0, 'rgba(0,0,0,0.2)');
  groove.addColorStop(0.14, 'rgba(255,255,255,0.03)');
  groove.addColorStop(0.28, 'rgba(0,0,0,0.18)');
  groove.addColorStop(0.36, 'rgba(0,0,0,0.06)');
  groove.addColorStop(0.5, 'rgba(255,255,255,0.06)');
  groove.addColorStop(0.64, 'rgba(0,0,0,0.06)');
  groove.addColorStop(0.72, 'rgba(0,0,0,0.18)');
  groove.addColorStop(0.86, 'rgba(255,255,255,0.03)');
  groove.addColorStop(1, 'rgba(0,0,0,0.2)');
  ctx.fillStyle = groove;
  ctx.fillRect(0, 0, size, size);

  // Crisp subtle rubber tire-mark streaks along grooves
  ctx.fillStyle = 'rgba(10,14,22,0.12)';
  for (let i = 0; i < 6; i++) {
    const tx = [118, 138, 178, 334, 374, 394][i];
    ctx.fillRect(tx, 0, 8, size);
  }

  // Fine stylized asphalt mineral grain
  for (let i = 0; i < 8500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const light = Math.random() > 0.42;
    ctx.fillStyle = light ? 'rgba(255,255,255,0.075)' : 'rgba(0,0,0,0.11)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Bright crisp painted white/cyan outer safety lines + inner yellow racing trim
  ctx.fillStyle = hasIceHint ? '#e0f2fe' : '#ffffff';
  ctx.fillRect(16, 0, 12, size);
  ctx.fillRect(size - 28, 0, 12, size);
  ctx.fillStyle = isWetGloss ? 'rgba(56,189,248,0.65)' : 'rgba(250,204,21,0.52)';
  ctx.fillRect(32, 0, 4, size);
  ctx.fillRect(size - 36, 0, 4, size);

  // Crisp center dashed racing line
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  for (let y = 16; y < size; y += 85) {
    ctx.fillRect(size / 2 - 6, y, 12, 46);
  }

  // Bump map for micro-aggregate texture
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5500; i++) {
    const g = 88 + Math.floor(Math.random() * 88);
    bctx.fillStyle = `rgb(${g},${g},${g})`;
    bctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  // Roughness map (lower value = glossier wet specular patches catching sunlight!)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = isWetGloss ? '#525252' : '#7a7a7a';
  rctx.fillRect(0, 0, 256, 256);
  // Glossy damp sheen bands along tire lanes
  rctx.fillStyle = isWetGloss ? '#2c2c2c' : '#505050';
  for (let p = 0; p < 18; p++) {
    const rx = Math.random() * 256;
    const ry = Math.random() * 256;
    const rw = 16 + Math.random() * 34;
    const rh = 36 + Math.random() * 82;
    rctx.globalAlpha = isWetGloss ? 0.55 : 0.36;
    rctx.beginPath();
    rctx.ellipse(rx, ry, rw * 0.5, rh * 0.5, 0, 0, Math.PI * 2);
    rctx.fill();
  }
  rctx.globalAlpha = 1;
  for (let i = 0; i < 1600; i++) {
    const v = 90 + Math.floor(Math.random() * 55);
    rctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    rctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = Math.min(4, maxAniso);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = Math.min(4, maxAniso);

  return { map, bumpMap, roughnessMap };
}

export function createGroundNoiseTexture(
  renderer: THREE.WebGLRenderer,
  baseHex: string,
  accentHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Soft stylized painted lawn / sand patches for Nintendo toyetic richness
  for (let i = 0; i < 360; i++) {
    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.12 + Math.random() * 0.18;
    const r = 8 + Math.random() * 24;
    ctx.beginPath();
    ctx.arc(Math.random() * 256, Math.random() * 256, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 0.1;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 120; i++) {
    ctx.beginPath();
    ctx.arc(Math.random() * 256, Math.random() * 256, 5 + Math.random() * 14, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Crisp stylized grass/sand grain speckles
  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = Math.random() > 0.48 ? 'rgba(255,255,255,0.065)' : 'rgba(0,0,0,0.055)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(24, 24);
  tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  return tex;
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

export function createBoostPadTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const bgGrad = ctx.createLinearGradient(0, 0, 256, 0);
  bgGrad.addColorStop(0, '#0c1733');
  bgGrad.addColorStop(0.5, '#172554');
  bgGrad.addColorStop(1, '#0c1733');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 256, 256);

  // Glowing neon cyan side rails
  ctx.fillStyle = '#00f5ff';
  ctx.fillRect(0, 0, 14, 256);
  ctx.fillRect(242, 0, 14, 256);

  const colors = ['#ff3b6b', '#ffd60a', '#00f5ff'];
  for (let i = 0; i < 3; i++) {
    const y = 30 + i * 76;
    ctx.shadowColor = colors[i];
    ctx.shadowBlur = 18;
    ctx.fillStyle = colors[i];
    ctx.beginPath();
    ctx.moveTo(26, y + 66);
    ctx.lineTo(128, y + 2);
    ctx.lineTo(230, y + 66);
    ctx.lineTo(230, y + 40);
    ctx.lineTo(128, y - 22);
    ctx.lineTo(26, y + 40);
    ctx.closePath();
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return tex;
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
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 512, 96);
  grad.addColorStop(0, bg);
  grad.addColorStop(0.5, '#1e3a8a');
  grad.addColorStop(1, bg);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 96);

  // Diagonal vivid racing stripes
  ctx.fillStyle = fg;
  ctx.globalAlpha = 0.28;
  for (let x = -64; x < 580; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 26, 0);
    ctx.lineTo(x - 14, 96);
    ctx.lineTo(x - 40, 96);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = fg;
  ctx.fillRect(0, 0, 512, 6);
  ctx.fillRect(0, 90, 512, 6);

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 5;
  ctx.font = '700 44px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText(text, 256, 50);
  ctx.fillText(text, 256, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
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
