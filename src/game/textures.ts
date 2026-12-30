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

  // Richer racing groove + subtle dark rubber tire tracks for authentic Mario Kart asphalt
  const groove = ctx.createLinearGradient(0, 0, size, 0);
  groove.addColorStop(0, 'rgba(0,0,0,0.28)');
  groove.addColorStop(0.12, 'rgba(255,255,255,0.03)');
  groove.addColorStop(0.27, 'rgba(0,0,0,0.24)');
  groove.addColorStop(0.37, 'rgba(0,0,0,0.05)');
  groove.addColorStop(0.5, 'rgba(255,255,255,0.07)');
  groove.addColorStop(0.63, 'rgba(0,0,0,0.05)');
  groove.addColorStop(0.73, 'rgba(0,0,0,0.24)');
  groove.addColorStop(0.88, 'rgba(255,255,255,0.03)');
  groove.addColorStop(1, 'rgba(0,0,0,0.28)');
  ctx.fillStyle = groove;
  ctx.fillRect(0, 0, size, size);

  // Subtle dual tire-mark streaks along racing lines
  ctx.fillStyle = 'rgba(8,10,16,0.18)';
  for (let i = 0; i < 6; i++) {
    const tx = [114, 136, 178, 334, 376, 398][i];
    ctx.fillRect(tx, 0, 10, size);
  }

  // Fine stylized asphalt mineral aggregate grain
  for (let i = 0; i < 11000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const light = Math.random() > 0.44;
    ctx.fillStyle = light ? 'rgba(255,255,255,0.065)' : 'rgba(0,0,0,0.14)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Crisp subtle expansion seams across track width
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.fillRect(0, 128, size, 2);
  ctx.fillRect(0, 384, size, 2);

  // Bright crisp painted white/cyan outer safety lines + vivid shoulder accent
  ctx.fillStyle = hasIceHint ? '#e0f2fe' : '#f8fafc';
  ctx.fillRect(14, 0, 12, size);
  ctx.fillRect(size - 26, 0, 12, size);
  ctx.fillStyle = isWetGloss ? 'rgba(56,189,248,0.72)' : 'rgba(250,204,21,0.68)';
  ctx.fillRect(30, 0, 4, size);
  ctx.fillRect(size - 34, 0, 4, size);

  // Crisp center dashed racing line
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  for (let y = 18; y < size; y += 85) {
    ctx.fillRect(size / 2 - 5, y, 10, 44);
  }

  // Bump map for micro-aggregate texture
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 256;
  bumpCanvas.height = 256;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 6500; i++) {
    const g = 82 + Math.floor(Math.random() * 96);
    bctx.fillStyle = `rgb(${g},${g},${g})`;
    bctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  // Roughness map (matte charcoal on dry tracks, sleek damp sheen only on wet city circuits)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = isWetGloss ? '#5c5c5c' : '#d2d2d2';
  rctx.fillRect(0, 0, 256, 256);
  rctx.fillStyle = isWetGloss ? '#383838' : '#b2b2b2';
  for (let p = 0; p < 22; p++) {
    const rx = Math.random() * 256;
    const ry = Math.random() * 256;
    const rw = 16 + Math.random() * 36;
    const rh = 38 + Math.random() * 88;
    rctx.globalAlpha = isWetGloss ? 0.52 : 0.28;
    rctx.beginPath();
    rctx.ellipse(rx, ry, rw * 0.5, rh * 0.5, 0, 0, Math.PI * 2);
    rctx.fill();
  }
  rctx.globalAlpha = 1;
  for (let i = 0; i < 1800; i++) {
    const v = isWetGloss ? 95 + Math.floor(Math.random() * 55) : 178 + Math.floor(Math.random() * 58);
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

