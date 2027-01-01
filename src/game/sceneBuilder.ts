import * as THREE from 'three';
import {
  createAsphaltTextures,
  createBannerTexture,
  createBarkTexture,
  createBoostPadTextures,
  createCactusRibTexture,
  createCheckeredTexture,
  createCityWindowTexture,
  createContactShadowTexture,
  createEmbankmentTextures,
  createFoliageTexture,
  createGlowSpriteTexture,
  createGrandstandCrowdTexture,
  createGroundTextures,
  createHazardStripeTexture,
  createKerbTextures,
  createLavaTexture,
  createMudTextures,
  createMysteryBoxTexture,
  createRampTextures,
  createRockStrataTexture,
  createSandstoneBlockTexture,
  createSkyGradientMaterial,
  createSnowIceTexture,
  createSoftParticleTexture,
  createSponsorBoardTexture,
  createSunFlareTexture,
  createTireGrooveOverlayTexture,
  createWaterRippleTexture,
} from './textures';
import { OFFROAD_RAIL_OFFSET, sampleOffroadHeightOffset } from './physics';
import { getCircuitBridgeTs, getCircuitDropZones, getCircuitGroundY, getTrackSurfaceHeight, isTInZone, normalizeAngleDiff, sampleTrackAtT, type TrackSample } from './trackMath';
import type { CircuitDef } from './types';

export interface SceneFlagAnimState {
  mesh: THREE.InstancedMesh;
  baseX: Float32Array;
  baseY: Float32Array;
  baseZ: Float32Array;
  baseYaw: Float32Array;
  count: number;
}

export interface SceneAmbientParticles {
  points: THREE.Points;
  driftX: number;
  driftZ: number;
  speedY: number;
  spanY: number;
  minY: number;
}

export interface SceneFloatingProp {
  obj: THREE.Object3D;
  baseY: number;
  amp: number;
  speed: number;
  phase: number;
  spin: number;
}

export interface SceneAssets {
  boostPadTex: THREE.CanvasTexture;
  boostPadTextures?: THREE.CanvasTexture[];
  itemBoxes: { mesh: THREE.Group; sample: TrackSample; t: number; respawnTimer: number }[];
  coinMeshes: { mesh: THREE.Mesh; sample: TrackSample; lateral: number; t: number; respawnTimer: number }[];
  obstacleMeshes: THREE.Object3D[];
  startLightMats: THREE.MeshBasicMaterial[];
  animatedWater?: THREE.Mesh;
  cloudGroup?: THREE.Group;
  skyMat: THREE.ShaderMaterial;
  sunLight: THREE.DirectionalLight;
  lampGlowMat?: THREE.SpriteMaterial;
  flagState?: SceneFlagAnimState;
  ambientParticles?: SceneAmbientParticles;
  floatingProps?: SceneFloatingProp[];
}


/**
 * One-piece foliage volume with a scalloped low-poly outline.
 * Unlike a stack of spheres, the crown has a continuous silhouette and stays one instanced draw call.
 */
function createFoliageCanopyGeometry(radius = 1, verticalScale = 0.84): THREE.BufferGeometry {
  const geometry = new THREE.IcosahedronGeometry(1, 2);
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const vertex = new THREE.Vector3();

  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i).normalize();
    const azimuth = Math.atan2(vertex.z, vertex.x);
    const latitude = vertex.y;
    const edge = Math.pow(Math.max(0, 1 - latitude * latitude), 0.58);
    const lobes =
      1 +
      0.14 * Math.cos(azimuth * 7 + latitude * 3.1) * edge +
      0.055 * Math.cos(azimuth * 13 - latitude * 4.2) * edge +
      0.025 * Math.sin(azimuth * 19 + latitude * 8) * edge;
    position.setXYZ(
      i,
      vertex.x * radius * lobes,
      radius * (latitude * verticalScale + 0.035 * Math.sin(azimuth * 5 + 0.8) * edge),
      vertex.z * radius * lobes
    );
  }

  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Fan of tapered, curved ribbons for palm crowns; a single mesh instead of spherical foliage. */
function createPalmFrondGeometry(length = 3.0): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const blades = 11;
  const segments = 6;

  for (let blade = 0; blade < blades; blade++) {
    const angle = (blade / blades) * Math.PI * 2 + (blade % 3) * 0.13;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const sideX = -dirZ;
    const sideZ = dirX;
    const base = positions.length / 3;

    for (let step = 0; step <= segments; step++) {
      const t = step / segments;
      const centerX = dirX * length * t;
      const centerZ = dirZ * length * t;
      const centerY = 0.28 + 0.48 * Math.sin(t * Math.PI) - 0.72 * t * t;
      const width = 0.34 * Math.pow(Math.max(0, Math.sin(t * Math.PI)), 0.82) * (1 - 0.18 * t);
      positions.push(
        centerX - sideX * width, centerY, centerZ - sideZ * width,
        centerX + sideX * width, centerY, centerZ + sideZ * width
      );

      if (step > 0) {
        const previous = base + (step - 1) * 2;
        const current = base + step * 2;
        indices.push(previous, previous + 1, current, previous + 1, current + 1, current);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Small multi-blade tufts used as instanced trackside ground cover. */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const blades = 7;
  const segments = 4;

  for (let blade = 0; blade < blades; blade++) {
    const angle = (blade / blades) * Math.PI * 2;
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const sideX = -dirZ;
    const sideZ = dirX;
    const height = 0.82 + (blade % 3) * 0.16;
    const bend = 0.3 + (blade % 2) * 0.12;
    const base = positions.length / 3;

    for (let step = 0; step <= segments; step++) {
      const t = step / segments;
      const centerX = dirX * bend * t * t;
      const centerZ = dirZ * bend * t * t;
      const centerY = height * t;
      const width = 0.115 * Math.pow(Math.max(0, Math.sin(t * Math.PI)), 0.72) + 0.012 * (1 - t);
      positions.push(
        centerX - sideX * width, centerY, centerZ - sideZ * width,
        centerX + sideX * width, centerY, centerZ + sideZ * width
      );

      if (step > 0) {
        const previous = base + (step - 1) * 2;
        const current = base + step * 2;
        indices.push(previous, previous + 1, current, previous + 1, current + 1, current);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function addCumulusClouds(
  scene: THREE.Scene,
  tintHex = '#ffffff',
  count = 16,
  radiusMin = 240,
  radiusMax = 520,
  heightMin = 88,
  heightMax = 175
): THREE.Group {
  const cloudGroup = new THREE.Group();
  const puffGeo = new THREE.SphereGeometry(1, 14, 10);
  const puffMat = new THREE.MeshStandardMaterial({
    color: tintHex,
    emissive: tintHex,
    emissiveIntensity: 0.2,
    roughness: 0.96,
    metalness: 0.0,
  });

  // Seven overlapping lobes create fuller, less repetitive silhouettes while staying one draw call.
  const totalPuffs = count * 7;
  const inst = new THREE.InstancedMesh(puffGeo, puffMat, totalPuffs);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let idx = 0;

  for (let c = 0; c < count; c++) {
    const angle = (c / count) * Math.PI * 2 + (c % 3) * 0.19;
    const dist = radiusMin + ((c * 67) % 100) * 0.01 * (radiusMax - radiusMin);
    const cx = Math.cos(angle) * dist;
    const cz = Math.sin(angle) * dist;
    const cy = heightMin + ((c * 41) % 100) * 0.01 * (heightMax - heightMin);
    const scale = 1.0 + (c % 4) * 0.34;

    const offsets: [number, number, number, number, number, number][] = [
      [0, 3.0, 0, 18, 12, 14],
      [-15, -0.5, 2, 13, 9.5, 11],
      [15, -0.8, -2, 13.5, 9.5, 11],
      [-6, 6.2, -3, 12, 9, 10],
      [8, 5.2, 4, 10.5, 8, 9.5],
      [-23, 2.2, -7, 10.5, 7.2, 9.4],
      [22, 2.8, 7, 11.2, 7.5, 9.8],
    ];
    offsets.forEach(([ox, oy, oz, sx, sy, sz], pi) => {
      dummy.position.set(cx + ox * scale, cy + oy * scale, cz + oz * scale);
      dummy.scale.set(sx * scale, sy * scale, sz * scale);
      dummy.rotation.set(0, angle, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      // Warm sunlit top puffs, gentle cool bright undersides
      col.set(tintHex);
      if (pi === 1 || pi === 2) col.multiplyScalar(0.94);
      inst.setColorAt(idx, col);
      idx++;
    });
  }
  inst.count = idx;
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();
  cloudGroup.add(inst);
  scene.add(cloudGroup);
  return cloudGroup;
}

export function addSunFlareSprite(scene: THREE.Scene, sunPos: [number, number, number], sunColor: string): void {
  const dir = new THREE.Vector3(...sunPos).normalize();
  const flareTex = createSunFlareTexture();
  const mat = new THREE.SpriteMaterial({
    map: flareTex,
    color: sunColor,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.position.copy(dir.multiplyScalar(760));
  sprite.scale.set(165, 165, 1);
  scene.add(sprite);
}

/**
 * Continuous 360° layered distant horizon terrain ring so no empty void or
 * flat world edge is ever visible from any track elevation or camera angle.
 */
export function buildHorizonTerrainRing(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  biome: CircuitDef['biome'],
  groundColor: string,
  groundAccent: string,
  fogColor: string,
  groundY: number,
  innerRadius = 460,
  outerRadius = 760
): void {
  const buildRing = (
    rBase: number,
    rSpan: number,
    baseH: number,
    ampH: number,
    segs: number,
    phase: number,
    colorHex: string,
    tex: THREE.CanvasTexture,
    mesaFlat = false
  ) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const wave =
        Math.sin(a * 5 + phase) * 0.42 +
        Math.sin(a * 11 - phase * 1.4) * 0.34 +
        Math.cos(a * 17 + phase * 0.7) * 0.24;
      let h = baseH + Math.max(0, wave + 0.55) * ampH;
      if (mesaFlat) {
        // Terraced mesa/butte plateaus for canyon & desert authenticity
        h = Math.min(baseH + ampH * 1.05, Math.round(h / 18) * 18 + Math.sin(a * 7 + phase) * 6);
      }
      const rIn = rBase + Math.sin(a * 6 + phase) * (rSpan * 0.22);
      const rTop = rIn + rSpan * 0.45;
      const rOut = rIn + rSpan * 1.1;

      pos.push(
        ca * rIn, groundY - 14, sa * rIn,
        ca * rTop, groundY + h, sa * rTop,
        ca * rOut, groundY - 22, sa * rOut
      );
      const u = (i / segs) * 14;
      uv.push(u, 0, u, 1, u, 0);

      if (i < segs) {
        const b = i * 3;
        idx.push(b, b + 3, b + 1, b + 1, b + 3, b + 4);
        idx.push(b + 1, b + 4, b + 2, b + 2, b + 4, b + 5);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      map: tex,
      roughness: 0.92,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    scene.add(mesh);
  };

  const isMesa = biome === 'canyon';
  const innerTex =
    biome === 'canyon'
      ? createRockStrataTexture(renderer, ['#c2592c', '#df7d44', '#b04520', '#eab075', '#d06732'])
      : biome === 'desert'
      ? createGroundTextures(renderer, groundColor, groundAccent, 'desert', 2).map
      : biome === 'alpine'
      ? createRockStrataTexture(renderer, ['#cbd5e1', '#e2e8f0', '#94a3b8', '#f8fafc', '#b0c4de'])
      : biome === 'volcano'
      ? createRockStrataTexture(renderer, ['#2b202b', '#3f2724', '#1d141b', '#5a2d1e', '#322228'])
      : biome === 'city'
      ? createCityWindowTexture(renderer)
      : createGroundTextures(renderer, groundColor, groundAccent, biome, 2).map;

  const outerTex =
    biome === 'canyon'
      ? createRockStrataTexture(renderer, ['#b85e36', '#d88c58', '#a04b28', '#e5b88a'])
      : biome === 'alpine'
      ? createRockStrataTexture(renderer, ['#e2e8f0', '#f8fafc', '#cbd5e1', '#dbeafe'])
      : biome === 'volcano'
      ? createRockStrataTexture(renderer, ['#3d2326', '#5a2c24', '#26181c'])
      : innerTex;

  const tintA = new THREE.Color(groundAccent).lerp(new THREE.Color(fogColor), 0.22);
  const tintB = new THREE.Color(groundColor).lerp(new THREE.Color(fogColor), 0.48);

  const innerH = biome === 'city' ? 24 : biome === 'coast' || biome === 'beach' ? 18 : 30;
  const innerAmp = biome === 'canyon' || biome === 'alpine' || biome === 'volcano' ? 54 : biome === 'desert' ? 32 : 28;
  const outerH = biome === 'city' ? 42 : biome === 'coast' || biome === 'beach' ? 28 : 48;
  const outerAmp = biome === 'canyon' || biome === 'alpine' || biome === 'volcano' ? 88 : 52;

  // More angular samples soften the distant skyline without adding extra draw calls.
  buildRing(innerRadius, 120, innerH, innerAmp, 96, 0.3, `#${tintA.getHexString()}`, innerTex, isMesa);
  buildRing(outerRadius, 180, outerH, outerAmp, 112, 2.1, `#${tintB.getHexString()}`, outerTex, isMesa);

  // A fog-tinted third ridge creates atmospheric depth behind the nearer mountains.
  const tintC = new THREE.Color(groundColor).lerp(new THREE.Color(fogColor), 0.72);
  const farH = biome === 'city' || biome === 'stadium' ? 18 : biome === 'coast' || biome === 'beach' ? 22 : 26;
  const farAmp = biome === 'canyon' || biome === 'alpine' || biome === 'volcano' ? 34 : 24;
  buildRing(1020, 280, farH, farAmp, 120, 4.4, `#${tintC.getHexString()}`, outerTex, false);
}

function buildRoadRibbonWithKerbs(
  samples: TrackSample[],
  halfWidth: number,
  roadMat: THREE.Material,
  grooveMat: THREE.Material,
  kerbPrimaryMat: THREE.Material,
  kerbSecondaryMat: THREE.Material,
  kerbRedMat: THREE.Material,
  kerbWhiteMat: THREE.Material,
  skirtMat: THREE.Material,
  iceMat: THREE.Material,
  mudMat: THREE.Material,
  railMat: THREE.Material,
  postMat: THREE.Material,
  biome: CircuitDef['biome'],
  groundY: number,
  dropZones: [number, number][] = []
): THREE.Group {
  const group = new THREE.Group();
  const n = samples.length;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const groovePos: number[] = [];
  const grooveUv: number[] = [];
  const grooveCol: number[] = [];
  const grooveIdx: number[] = [];
  const skirtPos: number[] = [];
  const skirtUv: number[] = [];
  const skirtIdx: number[] = [];
  // Continuous mitered kerb ribbons (zero box overlaps or corner wedge gaps!)
  const kerbPos: number[] = [];
  const kerbCol: number[] = [];
  const kerbIdx: number[] = [];
  // Continuous mitered metallic guardrail ribbons (zero gaps on hairpins/hills!)
  const railPos: number[] = [];
  const railUv: number[] = [];
  const railIdx: number[] = [];
  const postMatrices: THREE.Matrix4[] = [];

  const kerbCPrimary = new THREE.Color(
    (kerbPrimaryMat as THREE.MeshStandardMaterial).color?.getHex?.() ?? 0xdc2626
  );
  const kerbCSecondary = new THREE.Color(
    (kerbSecondaryMat as THREE.MeshStandardMaterial).color?.getHex?.() ?? 0xf8fafc
  );
  const kerbCRed = new THREE.Color(
    (kerbRedMat as THREE.MeshStandardMaterial).color?.getHex?.() ?? 0xef233c
  );
  const kerbCWhite = new THREE.Color(
    (kerbWhiteMat as THREE.MeshStandardMaterial).color?.getHex?.() ?? 0xffffff
  );

  // Smooth lateral apex shift for the curvature-following dark rubber racing line
  let smoothedShift = 0;
  let smoothedAlpha = 0.2;

  const railOff = OFFROAD_RAIL_OFFSET;
  const shoulderStops = [0.0, 3.1, 6.2, railOff];
  const slopeOutW = 28;
  const dummy = new THREE.Object3D();

  for (let i = 0; i <= n; i++) {
    const idxSample = i % n;
    const prevS = samples[(idxSample - 3 + n) % n];
    const s = samples[idxSample];
    const aheadS = samples[(idxSample + 3) % n];
    const bankLift = Math.sin(s.bank) * halfWidth * 0.45;
    const lx = s.x - s.rx * halfWidth;
    const lz = s.z - s.rz * halfWidth;
    const ly = s.y + 0.08 - bankLift;
    const rx = s.x + s.rx * halfWidth;
    const rz = s.z + s.rz * halfWidth;
    const ry = s.y + 0.08 + bankLift;

    positions.push(lx, ly, lz, rx, ry, rz);
    uvs.push(0, (i / n) * 92, 1, (i / n) * 92);

    // Curvature-following ideal racing-line tire rubber overlay
    const yawPrev = Math.atan2(-prevS.tx, -prevS.tz);
    const yaw = Math.atan2(-s.tx, -s.tz);
    const yawAhead = Math.atan2(-aheadS.tx, -aheadS.tz);
    const signedCurv = normalizeAngleDiff(yawAhead - yawPrev);
    const isCorner = Math.abs(signedCurv) > 0.036 || Math.abs(s.bank) > 0.022;
    const targetShift = Math.max(-halfWidth * 0.44, Math.min(halfWidth * 0.44, -signedCurv * halfWidth * 4.5));
    const targetAlpha = Math.min(1, 0.16 + Math.abs(signedCurv) * 8.2);
    smoothedShift = smoothedShift * 0.78 + targetShift * 0.22;
    smoothedAlpha = smoothedAlpha * 0.8 + targetAlpha * 0.2;

    const grooveHalfW = Math.min(halfWidth * 0.62, 4.4);
    const gCenterL = Math.max(-halfWidth + 0.85, Math.min(halfWidth - 0.85, smoothedShift - grooveHalfW));
    const gCenterR = Math.max(-halfWidth + 0.85, Math.min(halfWidth - 0.85, smoothedShift + grooveHalfW));
    const gLiftL = (gCenterL / halfWidth) * bankLift;
    const gLiftR = (gCenterR / halfWidth) * bankLift;

    groovePos.push(
      s.x + s.rx * gCenterL, s.y + 0.115 + gLiftL, s.z + s.rz * gCenterL,
      s.x + s.rx * gCenterR, s.y + 0.115 + gLiftR, s.z + s.rz * gCenterR
    );
    grooveUv.push(0, (i / n) * 76, 1, (i / n) * 76);
    const gAlpha = Math.max(0.06, Math.min(0.68, smoothedAlpha));
    grooveCol.push(1, 1, 1, gAlpha, 1, 1, 1, gAlpha);

    // Continuous mitered kerb strip (both sides, inner lip to outer chamfer)
    const kW = isCorner ? 1.25 : 0.96;
    const kc = isCorner
      ? (i % 2 === 0 ? kerbCRed : kerbCWhite)
      : (i % 2 === 0 ? kerbCPrimary : kerbCSecondary);
    // Left kerb: inner, outer, outer drop
    kerbPos.push(
      lx + s.rx * 0.08, ly + 0.02, lz + s.rz * 0.08,
      lx - s.rx * kW, ly + 0.12, lz - s.rz * kW,
      rx - s.rx * 0.08, ry + 0.02, rz - s.rz * 0.08,
      rx + s.rx * kW, ry + 0.12, rz + s.rz * kW
    );
    kerbCol.push(
      kc.r, kc.g, kc.b, kc.r, kc.g, kc.b,
      kc.r, kc.g, kc.b, kc.r, kc.g, kc.b
    );

    // Wide +9.2m off-road dune/bump shoulder + outer sloped embankment (zero gap anywhere!)
    const vCoord = (i / n) * 64;
    const footYL = Math.min(groundY - 1.2, ly - 18);
    const footYR = Math.min(groundY - 1.2, ry - 18);
    // 5 vertices on left + 5 on right = 10 vertices per ring
    for (let k = 0; k < shoulderStops.length; k++) {
      const off = shoulderStops[k];
      const dune = k === 0 ? 0 : sampleOffroadHeightOffset(halfWidth + off, halfWidth, s, -1, biome);
      skirtPos.push(lx - s.rx * off, ly + dune, lz - s.rz * off);
      skirtUv.push(k / 3 * 0.45, vCoord);
    }
    skirtPos.push(lx - s.rx * (railOff + slopeOutW), footYL, lz - s.rz * (railOff + slopeOutW));
    skirtUv.push(1, vCoord);

    for (let k = 0; k < shoulderStops.length; k++) {
      const off = shoulderStops[k];
      const dune = k === 0 ? 0 : sampleOffroadHeightOffset(halfWidth + off, halfWidth, s, 1, biome);
      skirtPos.push(rx + s.rx * off, ry + dune, rz + s.rz * off);
      skirtUv.push(k / 3 * 0.45, vCoord);
    }
    skirtPos.push(rx + s.rx * (railOff + slopeOutW), footYR, rz + s.rz * (railOff + slopeOutW));
    skirtUv.push(1, vCoord);

    // Continuous mitered guardrail ribbons at halfWidth + OFFROAD_RAIL_OFFSET (ALL sections, zero void gaps!)
    const rlX = lx - s.rx * railOff;
    const rlZ = lz - s.rz * railOff;
    const rlY = ly + sampleOffroadHeightOffset(halfWidth + railOff, halfWidth, s, -1, biome);
    const rrX = rx + s.rx * railOff;
    const rrZ = rz + s.rz * railOff;
    const rrY = ry + sampleOffroadHeightOffset(halfWidth + railOff, halfWidth, s, 1, biome);
    const railHBottom = 0.42;
    const railHTop = 1.28;
    // Left inner face + right inner face (DoubleSide rendered, 4 verts per ring)
    railPos.push(
      rlX, rlY + railHBottom, rlZ,
      rlX, rlY + railHTop, rlZ,
      rrX, rrY + railHBottom, rrZ,
      rrX, rrY + railHTop, rrZ
    );
    const rv = (i / n) * 80;
    railUv.push(0, rv, 1, rv, 0, rv, 1, rv);

    if (i < n && i % 2 === 0 && !isTInZone(s.t, dropZones)) {
      [-1, 1].forEach((side) => {
        const px = side < 0 ? rlX - s.rx * 0.22 : rrX + s.rx * 0.22;
        const pz = side < 0 ? rlZ - s.rz * 0.22 : rrZ + s.rz * 0.22;
        const py = side < 0 ? rlY : rrY;
        dummy.position.set(px, py + 0.62, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1.25, 1);
        dummy.updateMatrix();
        postMatrices.push(dummy.matrix.clone());
      });
    }

    // Leave a real opening in the deck, kerbs, shoulder and guardrails at each bridge break.
    // Classify each rendered segment by its midpoint; endpoint checks widened the bridge gap by a full segment on both sides.
    if (i < n && !isTInZone((i + 0.5) / n, dropZones)) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      grooveIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);

      const ka = i * 4;
      kerbIdx.push(ka, ka + 4, ka + 1, ka + 1, ka + 4, ka + 5);
      kerbIdx.push(ka + 2, ka + 3, ka + 6, ka + 3, ka + 7, ka + 6);

      const sa = i * 10;
      for (let seg = 0; seg < 4; seg++) {
        // Left shoulder + embankment
        skirtIdx.push(sa + seg, sa + seg + 10, sa + seg + 1, sa + seg + 1, sa + seg + 10, sa + seg + 11);
        // Right shoulder + embankment
        const rs = sa + 5 + seg;
        skirtIdx.push(rs, rs + 1, rs + 10, rs + 1, rs + 11, rs + 10);
      }

      const ra = i * 4;
      railIdx.push(ra, ra + 4, ra + 1, ra + 1, ra + 4, ra + 5);
      railIdx.push(ra + 2, ra + 3, ra + 6, ra + 3, ra + 7, ra + 6);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  roadGeo.setIndex(indices);
  roadGeo.computeVertexNormals();
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  const grooveGeo = new THREE.BufferGeometry();
  grooveGeo.setAttribute('position', new THREE.Float32BufferAttribute(groovePos, 3));
  grooveGeo.setAttribute('uv', new THREE.Float32BufferAttribute(grooveUv, 2));
  grooveGeo.setAttribute('color', new THREE.Float32BufferAttribute(grooveCol, 4));
  grooveGeo.setIndex(grooveIdx);
  grooveGeo.computeVertexNormals();
  const grooveMesh = new THREE.Mesh(grooveGeo, grooveMat);
  grooveMesh.receiveShadow = true;
  group.add(grooveMesh);

  const kerbGeo = new THREE.BufferGeometry();
  kerbGeo.setAttribute('position', new THREE.Float32BufferAttribute(kerbPos, 3));
  kerbGeo.setAttribute('color', new THREE.Float32BufferAttribute(kerbCol, 3));
  kerbGeo.setIndex(kerbIdx);
  kerbGeo.computeVertexNormals();
  const kerbMesh = new THREE.Mesh(
    kerbGeo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.45,
      metalness: 0.05,
      side: THREE.DoubleSide,
    })
  );
  kerbMesh.receiveShadow = true;
  group.add(kerbMesh);

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
  skirtGeo.setAttribute('uv', new THREE.Float32BufferAttribute(skirtUv, 2));
  skirtGeo.setIndex(skirtIdx);
  skirtGeo.computeVertexNormals();
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.receiveShadow = true;
  group.add(skirtMesh);

  const railGeo = new THREE.BufferGeometry();
  railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railPos, 3));
  railGeo.setAttribute('uv', new THREE.Float32BufferAttribute(railUv, 2));
  railGeo.setIndex(railIdx);
  railGeo.computeVertexNormals();
  const railStripMat = railMat.clone();
  railStripMat.side = THREE.DoubleSide;
  const railMesh = new THREE.Mesh(railGeo, railStripMat);
  railMesh.receiveShadow = true;
  group.add(railMesh);

  const postGeo = new THREE.BoxGeometry(0.28, 1.1, 0.28);
  if (postMatrices.length > 0) {
    const postInst = new THREE.InstancedMesh(postGeo, postMat, postMatrices.length);
    postMatrices.forEach((m, idx) => postInst.setMatrixAt(idx, m));
    postInst.instanceMatrix.needsUpdate = true;
    postInst.computeBoundingSphere();
    group.add(postInst);
  }

  const icePositions: TrackSample[] = [];
  const mudPositions: TrackSample[] = [];
  for (let i = 0; i < n; i++) {
    if (samples[i].isIce) icePositions.push(samples[i]);
    if (samples[i].isMud) mudPositions.push(samples[i]);
  }

  if (icePositions.length > 0) {
    const iceGeo = new THREE.PlaneGeometry(halfWidth * 1.9, 5.2);
    const iceInst = new THREE.InstancedMesh(iceGeo, iceMat, icePositions.length);
    icePositions.forEach((s, idx) => {
      dummy.position.set(s.x, s.y + 0.13, s.z);
      dummy.rotation.set(-Math.PI / 2, 0, Math.atan2(s.tx, s.tz));
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      iceInst.setMatrixAt(idx, dummy.matrix);
    });
    iceInst.instanceMatrix.needsUpdate = true;
    iceInst.computeBoundingSphere();
    group.add(iceInst);
  }

  if (mudPositions.length > 0) {
    const mudGeo = new THREE.PlaneGeometry(halfWidth * 1.85, 5.4);
    const mudInst = new THREE.InstancedMesh(mudGeo, mudMat, mudPositions.length);
    mudPositions.forEach((s, idx) => {
      dummy.position.set(s.x, s.y + 0.135, s.z);
      dummy.rotation.set(-Math.PI / 2, 0, Math.atan2(s.tx, s.tz));
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mudInst.setMatrixAt(idx, dummy.matrix);
    });
    mudInst.instanceMatrix.needsUpdate = true;
    mudInst.computeBoundingSphere();
    group.add(mudInst);
  }

  return group;
}

function buildTrackObstacles(
  scene: THREE.Scene,
  circuit: CircuitDef,
  samples: TrackSample[],
  isSoftwareGl: boolean
): THREE.Object3D[] {
  const meshes: THREE.Object3D[] = [];
  const barrelBodyMat = new THREE.MeshPhysicalMaterial({ color: '#ef233c', roughness: 0.28, metalness: 0.25, clearcoat: 0.85 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 });
  const boulderMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.72, metalness: 0.05 });
  const coneMat = new THREE.MeshPhysicalMaterial({ color: '#ff6d00', roughness: 0.25, clearcoat: 0.75 });

  circuit.obstacles.forEach((obs) => {
    const s = sampleTrackAtT(samples, obs.t);
    const ox = s.x + s.rx * obs.lateralOffset;
    const oz = s.z + s.rz * obs.lateralOffset;
    const group = new THREE.Group();
    group.position.set(ox, getTrackSurfaceHeight(s, obs.lateralOffset, circuit.roadHalfWidth), oz);

    if (obs.kind === 'barrel') {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 2.2, 16), barrelBodyMat);
      drum.position.y = 1.1;
      drum.castShadow = !isSoftwareGl;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(1.19, 1.19, 0.52, 16), stripeMat);
      band.position.y = 1.12;
      group.add(drum, band);
    } else if (obs.kind === 'boulder') {
      // Stylized rounded cartoon boulder instead of sharp poly rock
      const rock = new THREE.Mesh(new THREE.SphereGeometry(1.85, 14, 12), boulderMat);
      rock.position.y = 1.18;
      rock.scale.set(1.18, 0.78, 1.0);
      rock.rotation.set(obs.t * 4, obs.t * 9, 0);
      rock.castShadow = !isSoftwareGl;
      group.add(rock);
    } else {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.18, 1.35), coneMat);
      base.position.y = 0.09;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.65, 14), coneMat);
      cone.position.y = 0.92;
      cone.castShadow = !isSoftwareGl;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 0.3, 14), stripeMat);
      collar.position.y = 0.98;
      group.add(base, cone, collar);
    }

    scene.add(group);
    meshes.push(group);
  });

  return meshes;
}

function addGrandstand(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  yaw: number,
  crowdMat: THREE.Material,
  frameMat: THREE.Material,
  roofMat: THREE.Material,
  isSoftwareGl: boolean,
  length = 22
): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = yaw;

  const base = new THREE.Mesh(new THREE.BoxGeometry(length, 2.2, 8.2), frameMat);
  base.position.y = 1.1;
  base.receiveShadow = true;
  base.castShadow = !isSoftwareGl;
  g.add(base);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(length - 0.6, 5.2, 6.2), crowdMat);
  deck.position.set(0, 4.6, -0.4);
  deck.rotation.x = 0.24;
  deck.receiveShadow = true;
  deck.castShadow = !isSoftwareGl;
  g.add(deck);

  [-length * 0.45, 0, length * 0.45].forEach((px) => {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, 8.6, 0.65), frameMat);
    col.position.set(px, 5.6, -3.2);
    col.castShadow = !isSoftwareGl;
    g.add(col);
  });

  const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 1.2, 0.72, 8.8), roofMat);
  roof.position.set(0, 9.7, 0.2);
  roof.rotation.x = -0.08;
  roof.castShadow = !isSoftwareGl;
  roof.receiveShadow = true;
  g.add(roof);

  parent.add(g);
}

function addUniversalTracksideDecor(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  circuit: CircuitDef,
  samples: TrackSample[],
  isSoftwareGl: boolean,
  addBlob: (x: number, y: number, z: number, r: number) => void
): { lampGlowMat: THREE.SpriteMaterial; flagState: SceneFlagAnimState } {
  const n = samples.length;
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const decorGroup = new THREE.Group();
  const tracksideIsClear = (x: number, z: number, clearance: number, sourceIndex: number): boolean => {
    const minSq = clearance * clearance;
    for (let k = 0; k < n; k++) {
      const indexDistance = Math.abs(k - sourceIndex);
      if (Math.min(indexDistance, n - indexDistance) <= 4) continue;
      const sample = samples[k];
      const dx = x - sample.x;
      const dz = z - sample.z;
      if (dx * dx + dz * dz < minSq) return false;
    }
    return true;
  };
  const safeTracksidePoint = (
    sample: TrackSample,
    sourceIndex: number,
    preferredSide: number,
    minDistance: number,
    clearance: number
  ) => {
    for (let sideTry = 0; sideTry < 2; sideTry++) {
      const side = sideTry === 0 ? preferredSide : -preferredSide;
      for (let step = 0; step < 36; step++) {
        const distance = minDistance + step * 4;
        const x = sample.x + sample.rx * side * distance;
        const z = sample.z + sample.rz * side * distance;
        if (tracksideIsClear(x, z, clearance, sourceIndex)) {
          return { x, z, side, distance };
        }
      }
    }
    // Extremely tight layouts get a much wider fallback rather than a prop being placed over asphalt.
    const side = preferredSide;
    const distance = minDistance + 260;
    return {
      x: sample.x + sample.rx * side * distance,
      z: sample.z + sample.rz * side * distance,
      side,
      distance,
    };
  };

  // 1) Festival spectator grandstands flanking the Start/Finish straight & mid-lap!
  const crowdTex = createGrandstandCrowdTexture(renderer);
  const crowdMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: crowdTex,
    roughness: 0.72,
    metalness: 0.04,
  });
  const frameMat = new THREE.MeshPhysicalMaterial({
    color: '#e2e8f0',
    metalness: 0.68,
    roughness: 0.26,
    clearcoat: 0.45,
    envMapIntensity: 0.9,
  });
  const roofMat = new THREE.MeshPhysicalMaterial({
    color: circuit.kerbPrimary,
    roughness: 0.28,
    metalness: 0.22,
    clearcoat: 0.75,
    envMapIntensity: 0.9,
  });

  const standSlots: { t: number; side: number; len: number }[] = [
    { t: 0.015, side: 1, len: 24 },
    { t: 0.015, side: -1, len: 24 },
    { t: 0.975, side: 1, len: 20 },
    { t: 0.975, side: -1, len: 20 },
    { t: 0.48, side: 1, len: 20 },
    { t: 0.48, side: -1, len: 20 },
  ];
  standSlots.forEach(({ t, side, len }) => {
    const sourceIndex = Math.floor(t * n) % n;
    const s = samples[sourceIndex];
    const dist = circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 10.0;
    const point = safeTracksidePoint(s, sourceIndex, side, dist, circuit.roadHalfWidth + 5.0);
    const surfaceY = getTrackSurfaceHeight(s, point.side * point.distance, circuit.roadHalfWidth);
    const yaw = Math.atan2(s.tx, s.tz) + (point.side > 0 ? -Math.PI / 2 : Math.PI / 2);
    addGrandstand(decorGroup, point.x, surfaceY - 0.18, point.z, yaw, crowdMat, frameMat, roofMat, isSoftwareGl, len);
    addBlob(point.x, surfaceY - 0.04, point.z, len * 0.42);
  });

  // 2) Crisp chevron sponsor barrier boards hugging outer curves (speed cue + Mario Kart framing!)
  const boardTex = createSponsorBoardTexture(
    renderer,
    circuit.kerbPrimary,
    '#ffffff',
    circuit.biome === 'city' ? '#00f5ff' : '#ffd60a'
  );
  const boardMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    map: boardTex,
    roughness: 0.28,
    metalness: 0.18,
    clearcoat: 0.65,
    envMapIntensity: 0.85,
  });
  const boardGeo = new THREE.BoxGeometry(0.42, 1.55, 5.2);
  const boardMatrices: THREE.Matrix4[] = [];
  for (let i = 0; i < n; i += 3) {
    const prevS = samples[(i - 3 + n) % n];
    const s = samples[i];
    const nextS = samples[(i + 3) % n];
    const yawPrev = Math.atan2(-prevS.tx, -prevS.tz);
    const yaw = Math.atan2(-s.tx, -s.tz);
    const yawNext = Math.atan2(-nextS.tx, -nextS.tz);
    const turn = normalizeAngleDiff(yawNext - yawPrev);
    if (Math.abs(turn) < 0.045) continue;
    const outerSide = turn > 0 ? 1 : -1;
    const dist = circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 0.9;
    const point = safeTracksidePoint(s, i, outerSide, dist, circuit.roadHalfWidth + 1.5);
    const surfaceY = getTrackSurfaceHeight(s, point.side * point.distance, circuit.roadHalfWidth);
    dummy.position.set(point.x, surfaceY + 0.87, point.z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    boardMatrices.push(dummy.matrix.clone());
  }
  if (boardMatrices.length > 0) {
    const boardInst = new THREE.InstancedMesh(boardGeo, boardMat, boardMatrices.length);
    boardMatrices.forEach((m, idx) => boardInst.setMatrixAt(idx, m));
    boardInst.instanceMatrix.needsUpdate = true;
    boardInst.castShadow = !isSoftwareGl;
    boardInst.receiveShadow = true;
    boardInst.computeBoundingSphere();
    decorGroup.add(boardInst);
  }

  // 3) Biome-themed glowing trackside lamp posts / lanterns lining the shoulders
  const lampCount = 48;
  const lampPoleHex =
    circuit.biome === 'autumn' || circuit.biome === 'beach' || circuit.biome === 'sakura'
      ? '#6b4226'
      : circuit.biome === 'city'
      ? '#1e293b'
      : '#cbd5e1';
  const lampGlowHex =
    circuit.biome === 'city'
      ? '#00f5ff'
      : circuit.biome === 'sakura'
      ? '#ff8fab'
      : circuit.biome === 'volcano'
      ? '#ff9f1c'
      : circuit.biome === 'alpine'
      ? '#bae6fd'
      : '#fff3a1';
  const poleGeo = new THREE.CylinderGeometry(0.18, 0.28, 7.6, 8);
  const armGeo = new THREE.BoxGeometry(2.0, 0.22, 0.24);
  const bulbGeo = new THREE.SphereGeometry(0.54, 10, 8);
  const poleMat = new THREE.MeshPhysicalMaterial({
    color: lampPoleHex,
    metalness: lampPoleHex === '#cbd5e1' || lampPoleHex === '#1e293b' ? 0.78 : 0.08,
    roughness: lampPoleHex === '#cbd5e1' || lampPoleHex === '#1e293b' ? 0.24 : 0.78,
    envMapIntensity: 0.9,
  });
  const bulbMat = new THREE.MeshBasicMaterial({ color: lampGlowHex });
  const glowTex = createGlowSpriteTexture('#ffffff', lampGlowHex);
  glowTex.userData = { shared: true };
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex,
    transparent: true,
    opacity: circuit.biome === 'city' || circuit.biome === 'volcano' ? 0.72 : 0.44,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
  const arms = new THREE.InstancedMesh(armGeo, poleMat, lampCount);
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lampCount);
  for (let i = 0; i < lampCount; i++) {
    const s = samples[Math.floor((i / lampCount) * n) % n];
    const side = i % 2 === 0 ? 1 : -1;
    const dist = circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 2.8;
    const point = safeTracksidePoint(s, Math.floor((i / lampCount) * n) % n, side, dist, circuit.roadHalfWidth + 5.2);
    const lx = point.x;
    const lz = point.z;
    const actualSide = point.side;
    const baseY = getTrackSurfaceHeight(s, actualSide * point.distance, circuit.roadHalfWidth);
    const yaw = Math.atan2(-s.tx, -s.tz);

    dummy.position.set(lx, baseY + 3.7, lz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);

    const inX = lx - s.rx * actualSide * 0.92;
    const inZ = lz - s.rz * actualSide * 0.92;
    dummy.position.set(inX, baseY + 7.35, inZ);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    arms.setMatrixAt(i, dummy.matrix);

    const bx = lx - s.rx * actualSide * 1.68;
    const bz = lz - s.rz * actualSide * 1.68;
    dummy.position.set(bx, baseY + 6.95, bz);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    bulbs.setMatrixAt(i, dummy.matrix);

    const sp = new THREE.Sprite(glowMat);
    sp.position.set(bx, baseY + 6.95, bz);
    sp.scale.set(circuit.biome === 'city' || circuit.biome === 'volcano' ? 5.6 : 3.8, circuit.biome === 'city' || circuit.biome === 'volcano' ? 5.6 : 3.8, 1);
    decorGroup.add(sp);
    addBlob(lx, baseY + 0.05, lz, 1.45);
  }
  poles.instanceMatrix.needsUpdate = true;
  arms.instanceMatrix.needsUpdate = true;
  bulbs.instanceMatrix.needsUpdate = true;
  poles.computeBoundingSphere();
  arms.computeBoundingSphere();
  bulbs.computeBoundingSphere();
  decorGroup.add(poles, arms, bulbs);

  // 4) Fluttering festival pennant flag poles flanking straightaways
  const flagCount = 34;
  const fPoleGeo = new THREE.CylinderGeometry(0.11, 0.16, 6.2, 6);
  const fBannerGeo = new THREE.BoxGeometry(2.1, 1.25, 0.08);
  const fBannerMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.42, clearcoat: 0.25 });
  const fPoles = new THREE.InstancedMesh(fPoleGeo, frameMat, flagCount);
  const fBanners = new THREE.InstancedMesh(fBannerGeo, fBannerMat, flagCount);
  const flagBaseX = new Float32Array(flagCount);
  const flagBaseY = new Float32Array(flagCount);
  const flagBaseZ = new Float32Array(flagCount);
  const flagBaseYaw = new Float32Array(flagCount);
  const flagPalette = ['#ef233c', '#ffd60a', '#00b4d8', '#22c55e', '#f97316', '#a855f7'];
  for (let i = 0; i < flagCount; i++) {
    const s = samples[Math.floor(((i + 0.5) / flagCount) * n) % n];
    const side = i % 2 === 0 ? -1 : 1;
    const dist = circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 3.2;
    const sourceIndex = Math.floor(((i + 0.5) / flagCount) * n) % n;
    const point = safeTracksidePoint(s, sourceIndex, side, dist, circuit.roadHalfWidth + 2.5);
    const fx = point.x;
    const fz = point.z;
    const surfaceY = getTrackSurfaceHeight(s, point.side * point.distance, circuit.roadHalfWidth);
    const yaw = Math.atan2(-s.tx, -s.tz);
    dummy.position.set(fx, surfaceY + 2.92, fz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    fPoles.setMatrixAt(i, dummy.matrix);

    const bx = fx + s.rx * point.side * 1.05;
    const by = surfaceY + 5.12;
    const bz = fz + s.rz * point.side * 1.05;
    flagBaseX[i] = bx;
    flagBaseY[i] = by;
    flagBaseZ[i] = bz;
    flagBaseYaw[i] = yaw + 0.25;
    dummy.position.set(bx, by, bz);
    dummy.rotation.set(0, yaw + 0.25, 0);
    dummy.updateMatrix();
    fBanners.setMatrixAt(i, dummy.matrix);
    tint.set(flagPalette[i % flagPalette.length]);
    fBanners.setColorAt(i, tint);
  }
  fPoles.instanceMatrix.needsUpdate = true;
  fBanners.instanceMatrix.needsUpdate = true;
  if (fBanners.instanceColor) fBanners.instanceColor.needsUpdate = true;
  fPoles.computeBoundingSphere();
  fBanners.computeBoundingSphere();
  decorGroup.add(fPoles, fBanners);


  // 5) Layered trackside geology and ground cover. Both batches are instanced to keep render cost predictable.
  const rockPalette =
    circuit.biome === 'canyon'
      ? ['#a94f2b', '#d17b4b', '#e8a56c', '#783b2d']
      : circuit.biome === 'alpine'
      ? ['#64748b', '#cbd5e1', '#e2e8f0', '#475569']
      : circuit.biome === 'volcano'
      ? ['#211c24', '#4b3030', '#75402c', '#a04e2d']
      : circuit.biome === 'desert'
      ? ['#a66b35', '#d4a15b', '#edc77a', '#80552f']
      : circuit.biome === 'coast' || circuit.biome === 'beach'
      ? ['#647b7a', '#8ba6a2', '#b7c8b7', '#526d73']
      : circuit.biome === 'city' || circuit.biome === 'stadium'
      ? ['#475569', '#94a3b8', '#64748b', '#334155']
      : ['#765445', '#9b765b', '#b5a080', '#596b46'];
  const tracksideRockTex = createRockStrataTexture(renderer, rockPalette);
  const rockGeo = new THREE.DodecahedronGeometry(1, 1);
  const rockMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: tracksideRockTex,
    bumpMap: tracksideRockTex,
    bumpScale: 0.16,
    roughness: 0.92,
  });
  const rockCount = isSoftwareGl ? 24 : 44;
  const hasRockyCliffs =
    circuit.biome === 'canyon' ||
    circuit.biome === 'alpine' ||
    circuit.biome === 'volcano' ||
    circuit.biome === 'desert';
  const cliffCount = hasRockyCliffs ? (isSoftwareGl ? 4 : 8) : 0;
  const rockBatch = new THREE.InstancedMesh(rockGeo, rockMat, rockCount + cliffCount);
  rockBatch.castShadow = !isSoftwareGl;
  rockBatch.receiveShadow = true;
  for (let i = 0; i < rockCount; i++) {
    const sourceIndex = Math.floor(((i + 0.31) / rockCount) * n) % n;
    const source = samples[sourceIndex];
    const side = i % 2 === 0 ? -1 : 1;
    const point = safeTracksidePoint(
      source,
      sourceIndex,
      side,
      circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 4.0,
      circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 2.3
    );
    const size = 1.05 + (i % 5) * 0.46;
    const groundY = getTrackSurfaceHeight(source, point.side * point.distance, circuit.roadHalfWidth);
    dummy.position.set(point.x, groundY + size * 0.38, point.z);
    dummy.scale.set(size * (1.05 + (i % 3) * 0.12), size * (0.62 + (i % 2) * 0.12), size);
    dummy.rotation.set(i * 0.17, i * 1.37, i * 0.11);
    dummy.updateMatrix();
    rockBatch.setMatrixAt(i, dummy.matrix);
    tint.set('#ffffff').offsetHSL(0, 0, ((i % 5) - 2) * 0.035);
    rockBatch.setColorAt(i, tint);
    addBlob(point.x, groundY - 0.12, point.z, size * 1.25);
  }

  // Larger vertical outcrops create a broken cliff line on rocky circuits without a new draw call.
  for (let i = 0; i < cliffCount; i++) {
    const sourceIndex = Math.floor((((i + 0.5) / Math.max(1, cliffCount) + 0.047) % 1) * n);
    const source = samples[sourceIndex];
    const side = i % 2 === 0 ? 1 : -1;
    const point = safeTracksidePoint(
      source,
      sourceIndex,
      side,
      circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 10.5,
      circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 5.5
    );
    const size = 3.2 + (i % 3) * 1.15;
    const groundY = getTrackSurfaceHeight(source, point.side * point.distance, circuit.roadHalfWidth);
    dummy.position.set(point.x, groundY + size * 0.9, point.z);
    dummy.scale.set(size * 1.18, size * 2.15, size * 0.82);
    dummy.rotation.set(0.035 * (i % 3), i * 1.13, 0.045 * (i % 2));
    dummy.updateMatrix();
    rockBatch.setMatrixAt(rockCount + i, dummy.matrix);
    tint.set('#ffffff').offsetHSL(0, 0, ((i % 4) - 1.5) * 0.045);
    rockBatch.setColorAt(rockCount + i, tint);
    addBlob(point.x, groundY - 0.12, point.z, size * 1.7);
  }

  rockBatch.instanceMatrix.needsUpdate = true;
  if (rockBatch.instanceColor) rockBatch.instanceColor.needsUpdate = true;
  rockBatch.computeBoundingSphere();
  decorGroup.add(rockBatch);

  const groundCoverColors =
    circuit.biome === 'autumn'
      ? ['#9b4b24', '#c66a2c', '#d69a42']
      : circuit.biome === 'alpine'
      ? ['#708a72', '#91a9a0', '#b4c3a9']
      : circuit.biome === 'desert' || circuit.biome === 'canyon'
      ? ['#687a36', '#91a14d', '#b7a45b']
      : circuit.biome === 'volcano'
      ? ['#475b38', '#64764a', '#8b7640']
      : circuit.biome === 'city' || circuit.biome === 'stadium'
      ? ['#247b42', '#3b9852', '#75a85a']
      : circuit.biome === 'sakura'
      ? ['#4e8d55', '#7cae68', '#a3b978']
      : ['#2f8d57', '#55a96d', '#a3bd68'];
  const grassGeo = createGrassTuftGeometry();
  const grassMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const grassCount = isSoftwareGl ? 64 : 112;
  const grassBatch = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
  for (let i = 0; i < grassCount; i++) {
    const sourceIndex = Math.floor(((i + 0.63) / grassCount) * n) % n;
    const source = samples[sourceIndex];
    const side = i % 2 === 0 ? 1 : -1;
    const point = safeTracksidePoint(
      source,
      sourceIndex,
      side,
      circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 1.35,
      circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 0.95
    );
    const groundY = getTrackSurfaceHeight(source, point.side * point.distance, circuit.roadHalfWidth);
    const scale = 0.68 + (i % 5) * 0.16;
    dummy.position.set(point.x, groundY + 0.02, point.z);
    dummy.scale.set(scale, scale * (0.88 + (i % 3) * 0.1), scale);
    dummy.rotation.set(0, i * 2.399, 0);
    dummy.updateMatrix();
    grassBatch.setMatrixAt(i, dummy.matrix);
    tint.set(groundCoverColors[i % groundCoverColors.length]).offsetHSL(0, 0, ((i % 4) - 1.5) * 0.025);
    grassBatch.setColorAt(i, tint);
  }
  grassBatch.instanceMatrix.needsUpdate = true;
  if (grassBatch.instanceColor) grassBatch.instanceColor.needsUpdate = true;
  grassBatch.computeBoundingSphere();
  decorGroup.add(grassBatch);

  scene.add(decorGroup);
  return {
    lampGlowMat: glowMat,
    flagState: {
      mesh: fBanners,
      baseX: flagBaseX,
      baseY: flagBaseY,
      baseZ: flagBaseZ,
      baseYaw: flagBaseYaw,
      count: flagCount,
    },
  };
}

function populateBiomeScenery(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  circuit: CircuitDef,
  samples: TrackSample[],
  isSoftwareGl: boolean
): {
  animatedWater?: THREE.Mesh;
  lampGlowMat: THREE.SpriteMaterial;
  flagState: SceneFlagAnimState;
} {
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const n = samples.length;
  let animatedWater: THREE.Mesh | undefined;

  // Grounded contact shadow blobs collector (crisp ambient grounding on EVERY device!)
  const shadowBlobs: { x: number; y: number; z: number; r: number }[] = [];
  const addBlob = (x: number, y: number, z: number, r: number) => {
    shadowBlobs.push({ x, y, z, r });
  };

  // Check every road sample. Skipping alternate samples misses the opposite lane on tight bends.
  const isClearOfTrack = (x: number, z: number, clearance: number) => {
    const minSq = clearance * clearance;
    for (let k = 0; k < n; k++) {
      const sp = samples[k];
      const dx = x - sp.x;
      const dz = z - sp.z;
      if (dx * dx + dz * dz < minSq) return false;
    }
    return true;
  };

  // Biome props used to trust a "clear" flag but still spawned when it was false.
  // Search outward on both sides until their full footprint clears every part of the track.
  const safeOffset = (i: number, minPad: number, extra: number, footprintRadius = 0) => {
    const sourceIndex = ((i % n) + n) % n;
    const s = samples[sourceIndex];
    const preferredSide = i % 2 === 0 ? 1 : -1;
    const scatter = (((i * 37) % 100) / 100) * extra;
    const effectivePad = Math.max(minPad, OFFROAD_RAIL_OFFSET + 10.0);
    const baseDist = circuit.roadHalfWidth + effectivePad + scatter;
    const clearance = circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 7.0 + footprintRadius;

    for (let sideTry = 0; sideTry < 2; sideTry++) {
      const side = sideTry === 0 ? preferredSide : -preferredSide;
      for (let step = 0; step < 48; step++) {
        const dist = baseDist + step * 5.0;
        const x = s.x + s.rx * side * dist;
        const z = s.z + s.rz * side * dist;
        if (isClearOfTrack(x, z, clearance)) {
          return {
            x,
            z,
            y: Math.min(0, s.y - 0.5),
            side,
            s,
            clear: true,
          };
        }
      }
    }

    // Last-resort distant placement for overlapping hairpins and oversized landmarks.
    const fallbackDist = baseDist + 245;
    for (let sideTry = 0; sideTry < 2; sideTry++) {
      const side = sideTry === 0 ? preferredSide : -preferredSide;
      const x = s.x + s.rx * side * fallbackDist;
      const z = s.z + s.rz * side * fallbackDist;
      if (isClearOfTrack(x, z, clearance)) {
        return { x, z, y: Math.min(0, s.y - 0.5), side, s, clear: true };
      }
    }
    const x = s.x + s.rx * preferredSide * fallbackDist;
    const z = s.z + s.rz * preferredSide * fallbackDist;
    return {
      x, z, y: Math.min(0, s.y - 0.5), side: preferredSide, s,
      clear: isClearOfTrack(x, z, clearance),
    };
  };

  // Add universal grandstands, chevron corner boards, glowing lamps & festival flags on ALL circuits
  const { lampGlowMat, flagState } = addUniversalTracksideDecor(scene, renderer, circuit, samples, isSoftwareGl, addBlob);

  // Reusable textured bump map for stone/bark/foliage depth
  const barkTex = createBarkTexture(renderer, '#6b4226', '#3d2210');

  if (circuit.biome === 'canyon') {
    const strataTex = createRockStrataTexture(renderer);
    strataTex.repeat.set(2, 1);
    const mesaBaseGeo = new THREE.CylinderGeometry(16, 25, 22, 16);
    const mesaMidGeo = new THREE.CylinderGeometry(12.5, 17, 10, 16);
    const mesaTopGeo = new THREE.CylinderGeometry(9.5, 13, 6.5, 14);
    const mesaMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: strataTex,
      bumpMap: strataTex,
      bumpScale: 0.45,
      roughness: 0.88,
      metalness: 0.03,
    });
    const mesaCapMat = new THREE.MeshStandardMaterial({
      color: '#e6a56e',
      map: strataTex,
      roughness: 0.82,
      metalness: 0.04,
    });
    const mesaMats: { x: number; z: number; sc: number; rot: number; tintOffset: number }[] = [];
    for (let i = 0; i < 64; i++) {
      const p = safeOffset(i * 9 + 5, 38, 92);
      const sc = 0.88 + (i % 5) * 0.25;
      if (!isClearOfTrack(p.x, p.z, circuit.roadHalfWidth + 22 * sc)) continue;
      mesaMats.push({ x: p.x, z: p.z, sc, rot: i * 0.7, tintOffset: ((i % 5) - 2) * 0.04 });
    }
    const mesas = new THREE.InstancedMesh(mesaBaseGeo, mesaMat, Math.max(1, mesaMats.length));
    const mids = new THREE.InstancedMesh(mesaMidGeo, mesaMat, Math.max(1, mesaMats.length));
    const caps = new THREE.InstancedMesh(mesaTopGeo, mesaCapMat, Math.max(1, mesaMats.length));
    // Distant mesas use contact shadow blobs to cut thousands of shadow-pass triangles
    mesaMats.forEach((m, i) => {
      dummy.position.set(m.x, 9 * m.sc - 2, m.z);
      dummy.scale.set(m.sc * 1.24, m.sc, m.sc * 0.94);
      dummy.rotation.set(0, m.rot, 0);
      dummy.updateMatrix();
      mesas.setMatrixAt(i, dummy.matrix);
      tint.set('#ffffff').offsetHSL(0, 0, m.tintOffset);
      mesas.setColorAt(i, tint);

      dummy.position.set(m.x + Math.sin(m.rot) * 1.5 * m.sc, 21.5 * m.sc - 2, m.z);
      dummy.scale.set(m.sc * 1.12, m.sc, m.sc * 0.9);
      dummy.updateMatrix();
      mids.setMatrixAt(i, dummy.matrix);
      mids.setColorAt(i, tint);

      dummy.position.set(m.x + Math.sin(m.rot) * 2.2 * m.sc, 28.5 * m.sc - 2, m.z);
      dummy.scale.set(m.sc * 1.02, m.sc, m.sc * 0.86);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);
      addBlob(m.x, -0.2, m.z, 27 * m.sc);
    });
    mesas.instanceMatrix.needsUpdate = true;
    mids.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    if (mesas.instanceColor) mesas.instanceColor.needsUpdate = true;
    if (mids.instanceColor) mids.instanceColor.needsUpdate = true;
    mesas.computeBoundingSphere();
    mids.computeBoundingSphere();
    caps.computeBoundingSphere();
    scene.add(mesas, mids, caps);

    // Textured sandstone arches over straightaways with real shadow cast onto track!
    const archMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: strataTex,
      bumpMap: strataTex,
      bumpScale: 0.4,
      roughness: 0.82,
    });
    [0.26, 0.58, 0.73].forEach((at) => {
      const s = sampleTrackAtT(samples, at);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 1.0, 2.35, 12, 24, Math.PI), archMat);
      arch.position.set(s.x, s.y - 0.5, s.z);
      arch.rotation.y = Math.atan2(-s.tx, -s.tz);
      arch.castShadow = !isSoftwareGl;
      arch.receiveShadow = true;
      scene.add(arch);
    });

    // Scattered natural desert boulders strictly clear of wide off-road shoulders
    const rockGeo = new THREE.DodecahedronGeometry(2.2, 1);
    const rockMat = new THREE.MeshStandardMaterial({
      color: '#c26538',
      map: strataTex,
      bumpMap: strataTex,
      bumpScale: 0.35,
      roughness: 0.9,
    });
    const rockPlacements: { x: number; z: number; sc: number; idx: number }[] = [];
    for (let i = 0; i < 120; i++) {
      const p = safeOffset(i * 4 + 3, OFFROAD_RAIL_OFFSET + 4.5, 34);
      const sc = 0.55 + (i % 4) * 0.35;
      if (!isClearOfTrack(p.x, p.z, circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 3.2 * sc)) continue;
      rockPlacements.push({ x: p.x, z: p.z, sc, idx: i });
    }
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, Math.max(1, rockPlacements.length));
    rockPlacements.forEach((rp, k) => {
      dummy.position.set(rp.x, 0.7 * rp.sc, rp.z);
      dummy.scale.set(rp.sc * 1.35, rp.sc * 0.72, rp.sc * 1.1);
      dummy.rotation.set(rp.idx * 0.4, rp.idx * 1.1, rp.idx * 0.2);
      dummy.updateMatrix();
      rocks.setMatrixAt(k, dummy.matrix);
      addBlob(rp.x, -0.2, rp.z, 2.8 * rp.sc);
    });
    rocks.count = rockPlacements.length;
    rocks.instanceMatrix.needsUpdate = true;
    rocks.computeBoundingSphere();
    if (rocks.count > 0) scene.add(rocks);

    // Textured ribbed Mario-Kart cacti with pink blossoms & lush scrub bushes
    const cactusTex = createCactusRibTexture(renderer);
    const cactusGeo = new THREE.CapsuleGeometry(0.62, 4.4, 8, 12);
    const armGeo = new THREE.CapsuleGeometry(0.36, 1.8, 6, 10);
    const bloomGeo = new THREE.SphereGeometry(0.34, 10, 8);
    const cactusMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: cactusTex,
      bumpMap: cactusTex,
      bumpScale: 0.14,
      roughness: 0.42,
      clearcoat: 0.28,
      envMapIntensity: 0.55,
    });
    const bloomMat = new THREE.MeshStandardMaterial({ color: '#ff4d94', emissive: '#ff4d94', emissiveIntensity: 0.2, roughness: 0.32 });
    const cacti = new THREE.InstancedMesh(cactusGeo, cactusMat, 128);
    const arms = new THREE.InstancedMesh(armGeo, cactusMat, 256);
    const blooms = new THREE.InstancedMesh(bloomGeo, bloomMat, 128);
    let armIdx = 0;
    for (let i = 0; i < 128; i++) {
      const p = safeOffset(i * 3 + 2, 6.8, 28);
      const sc = 0.78 + (i % 4) * 0.18;
      const yaw = i * 1.2;
      dummy.position.set(p.x, 2.4 * sc, p.z);
      dummy.scale.setScalar(sc);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      cacti.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, 5.2 * sc, p.z);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      blooms.setMatrixAt(i, dummy.matrix);

      const ax = Math.cos(yaw) * 0.92 * sc;
      const az = -Math.sin(yaw) * 0.92 * sc;
      dummy.position.set(p.x + ax, 3.0 * sc, p.z + az);
      dummy.rotation.set(0, yaw, -0.45);
      dummy.scale.setScalar(sc * 0.88);
      dummy.updateMatrix();
      arms.setMatrixAt(armIdx++, dummy.matrix);

      dummy.position.set(p.x - ax, 2.4 * sc, p.z - az);
      dummy.rotation.set(0, yaw, 0.45);
      dummy.scale.setScalar(sc * 0.82);
      dummy.updateMatrix();
      arms.setMatrixAt(armIdx++, dummy.matrix);
      addBlob(p.x, -0.2, p.z, 1.9 * sc);
    }
    cacti.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    blooms.instanceMatrix.needsUpdate = true;
    cacti.computeBoundingSphere();
    arms.computeBoundingSphere();
    blooms.computeBoundingSphere();
    scene.add(cacti, arms, blooms);

    // Desert sage scrub tufts closer to shoulder edge
    const shrubTex = createFoliageTexture(renderer, '#658c38', '#9ec45a', '#3e5c1f');
    const shrubGeo = createFoliageCanopyGeometry(1.4, 0.58);
    const shrubMat = new THREE.MeshStandardMaterial({ map: shrubTex, roughness: 0.78 });
    const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, 110);
    for (let i = 0; i < 110; i++) {
      const p = safeOffset(i * 4 + 1, 6.2, 16);
      const sc = 0.65 + (i % 4) * 0.25;
      dummy.position.set(p.x, 0.52 * sc, p.z);
      dummy.scale.set(sc * 1.25, sc * 0.68, sc * 1.15);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.updateMatrix();
      shrubs.setMatrixAt(i, dummy.matrix);
    }
    shrubs.instanceMatrix.needsUpdate = true;
    shrubs.computeBoundingSphere();
    scene.add(shrubs);

    // Glossy striped hot-air balloons in the golden sky!
    const balloonColors = ['#ef233c', '#00b4d8', '#ffd60a', '#a855f7', '#fb8500'];
    balloonColors.forEach((bHex, bi) => {
      const a = bi * 1.26 + 0.4;
      const bx = Math.cos(a) * 185;
      const bz = Math.sin(a) * 185;
      const grp = new THREE.Group();
      grp.position.set(bx, 66 + (bi % 2) * 20, bz);
      const env = new THREE.Mesh(
        new THREE.SphereGeometry(12.5, 18, 14),
        new THREE.MeshPhysicalMaterial({ color: bHex, roughness: 0.22, clearcoat: 0.8, envMapIntensity: 0.95 })
      );
      env.scale.set(1, 1.18, 1);
      const stripe = new THREE.Mesh(
        new THREE.TorusGeometry(12.3, 1.1, 8, 22),
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 })
      );
      stripe.rotation.x = Math.PI / 2;
      const basket = new THREE.Mesh(
        new THREE.BoxGeometry(3.6, 2.8, 3.6),
        new THREE.MeshStandardMaterial({ color: '#92400e', map: barkTex, roughness: 0.82 })
      );
      basket.position.y = -16;
      grp.add(env, stripe, basket);
      scene.add(grp);
    });
  } else if (circuit.biome === 'coast') {
    const waterTex = createWaterRippleTexture(renderer, '#00a8d6', '#a5f3fc');
    const waterGeo = new THREE.PlaneGeometry(2120, 2120, 28, 28);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: waterTex,
      roughness: 0.1,
      metalness: 0.32,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.35,
      transparent: true,
      opacity: 0.92,
    });
    animatedWater = new THREE.Mesh(waterGeo, waterMat);
    animatedWater.rotation.x = -Math.PI / 2;
    animatedWater.position.y = -0.32;
    animatedWater.receiveShadow = true;
    scene.add(animatedWater);

    const foam = new THREE.Mesh(
      new THREE.RingGeometry(18, 22.5, 32),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.78 })
    );
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(22, -0.18, -32);
    scene.add(foam);

    // Coastal lighthouse landmark with masonry base & glowing Fresnel lantern
    const stoneTex = createSandstoneBlockTexture(renderer, '#e2e8f0', '#64748b');
    const lh = new THREE.Group();
    lh.position.set(22, 0, -32);
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(6.5, 9.2, 42, 20),
      new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: stoneTex, roughness: 0.36, clearcoat: 0.45, envMapIntensity: 0.7 })
    );
    base.position.y = 21;
    base.castShadow = !isSoftwareGl;
    base.receiveShadow = true;
    lh.add(base);
    [10, 26].forEach((hy) => {
      const stripe = new THREE.Mesh(
        new THREE.CylinderGeometry(7.35, 8.15, 6.2, 20),
        new THREE.MeshPhysicalMaterial({ color: '#ef233c', roughness: 0.25, clearcoat: 0.75, envMapIntensity: 0.9 })
      );
      stripe.position.y = hy;
      lh.add(stripe);
    });
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 5.8, 16), new THREE.MeshBasicMaterial({ color: '#fff3a1' }));
    lantern.position.y = 44.5;
    lh.add(lantern);
    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(6.6, 7.2, 20),
      new THREE.MeshPhysicalMaterial({ color: '#e63946', roughness: 0.22, clearcoat: 0.85, envMapIntensity: 1.0 })
    );
    cap.position.y = 50.8;
    lh.add(cap);
    scene.add(lh);

    // Textured composite tropical palms with multi-frond crowns
    const palmTex = createFoliageTexture(renderer, '#16a34a', '#4ade80', '#0d6b34');
    const trunkGeo = new THREE.CylinderGeometry(0.36, 0.58, 9.2, 10);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#b57b4a', map: barkTex, roughness: 0.82 });
    const crownGeo = createPalmFrondGeometry(3.15);
    const crownMat = new THREE.MeshPhysicalMaterial({ map: palmTex, roughness: 0.42, clearcoat: 0.25, envMapIntensity: 0.5 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 140);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, 140);
    for (let i = 0; i < 140; i++) {
      const p = safeOffset(i * 3 + 1, 7.0, 26);
      const sc = 0.8 + (i % 5) * 0.16;
      dummy.position.set(p.x, 4.2 * sc, p.z);
      dummy.scale.setScalar(sc);
      dummy.rotation.set(0.09 * p.side, i * 1.1, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, 8.7 * sc, p.z);
      dummy.scale.set(sc * 1.12, sc, sc * 1.12);
      dummy.rotation.set(0.08 * p.side, i * 0.92, 0);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
      tint.set('#16c47f').offsetHSL((i % 4) * 0.018, 0, ((i % 3) - 1) * 0.045);
      crowns.setColorAt(i, tint);
      addBlob(p.x, -0.22, p.z, 3.8 * sc);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    scene.add(trunks, crowns);
  } else if (circuit.biome === 'city') {
    const winTex = createCityWindowTexture(renderer);
    const towerGeo = new THREE.BoxGeometry(16, 1, 16);
    const towerMat = new THREE.MeshPhysicalMaterial({
      color: '#e2e8f0',
      map: winTex,
      emissive: '#38bdf8',
      emissiveMap: winTex,
      emissiveIntensity: 0.82,
      roughness: 0.14,
      metalness: 0.78,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.35,
    });
    const towers = new THREE.InstancedMesh(towerGeo, towerMat, 96);
    for (let i = 0; i < 96; i++) {
      const p = safeOffset(i * 4 + 2, 18, 72);
      const h = 34 + (i % 7) * 18;
      dummy.position.set(p.x, h / 2 - 2, p.z);
      dummy.scale.set(0.85 + (i % 3) * 0.35, h, 0.85 + ((i + 1) % 3) * 0.32);
      dummy.rotation.set(0, i * 0.4, 0);
      dummy.updateMatrix();
      towers.setMatrixAt(i, dummy.matrix);
      addBlob(p.x, -0.18, p.z, 14);
    }
    towers.instanceMatrix.needsUpdate = true;
    towers.computeBoundingSphere();
    scene.add(towers);

    const neonMat = new THREE.MeshBasicMaterial({ color: '#00f5ff' });
    const neonAltMat = new THREE.MeshBasicMaterial({ color: '#ff3b8d' });
    [0.15, 0.35, 0.55, 0.78].forEach((gt, idx) => {
      const s = sampleTrackAtT(samples, gt);
      const gate = new THREE.Mesh(
        new THREE.TorusGeometry(circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 0.8, 0.48, 12, 28, Math.PI),
        idx % 2 === 0 ? neonMat : neonAltMat
      );
      gate.position.set(s.x, s.y + 0.2, s.z);
      gate.rotation.y = Math.atan2(-s.tx, -s.tz);
      scene.add(gate);
    });
  } else if (circuit.biome === 'alpine') {
    const snowTex = createSnowIceTexture(renderer);
    const peakGeo = new THREE.ConeGeometry(46, 86, 10);
    const peakMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: snowTex,
      bumpMap: snowTex,
      bumpScale: 0.3,
      roughness: 0.42,
      metalness: 0.08,
      clearcoat: 0.35,
      envMapIntensity: 0.85,
    });
    const peakPlaced: { x: number; z: number; sc: number; idx: number }[] = [];
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * Math.PI * 2;
      const dist = 485 + (i % 4) * 58;
      const sc = 0.9 + (i % 5) * 0.26;
      const px = Math.cos(a) * dist;
      const pz = Math.sin(a) * dist;
      if (!isClearOfTrack(px, pz, circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 52 * sc)) continue;
      peakPlaced.push({ x: px, z: pz, sc, idx: i });
    }
    const peaks = new THREE.InstancedMesh(peakGeo, peakMat, Math.max(1, peakPlaced.length));
    peakPlaced.forEach((pk, k) => {
      dummy.position.set(pk.x, 38 * pk.sc - 2, pk.z);
      dummy.scale.set(pk.sc * 1.15, pk.sc * 1.25, pk.sc);
      dummy.rotation.set(0, pk.idx * 0.9, 0);
      dummy.updateMatrix();
      peaks.setMatrixAt(k, dummy.matrix);
    });
    peaks.count = peakPlaced.length;
    peaks.instanceMatrix.needsUpdate = true;
    peaks.computeBoundingSphere();
    if (peaks.count > 0) scene.add(peaks);

    // Multi-tier textured snowy pine trees with bark trunks!
    const pineTex = createFoliageTexture(renderer, '#15803d', '#34d399', '#0f4c24');
    const trunkGeo = new THREE.CylinderGeometry(0.4, 0.6, 3.6, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ map: barkTex, roughness: 0.85 });
    const tierGeo = new THREE.ConeGeometry(3.2, 4.6, 10);
    const pineMat = new THREE.MeshPhysicalMaterial({ map: pineTex, roughness: 0.48, clearcoat: 0.22, envMapIntensity: 0.45 });
    const snowCapGeo = new THREE.ConeGeometry(1.9, 2.2, 10);
    const snowCapMat = new THREE.MeshPhysicalMaterial({ map: snowTex, roughness: 0.3, clearcoat: 0.45, envMapIntensity: 0.75 });
    const pCount = 175;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, pCount);
    const tier1 = new THREE.InstancedMesh(tierGeo, pineMat, pCount);
    const tier2 = new THREE.InstancedMesh(snowCapGeo, snowCapMat, pCount);
    for (let i = 0; i < pCount; i++) {
      const p = safeOffset(i * 2 + 1, 6.8, 34);
      const sc = 0.75 + (i % 6) * 0.16;
      dummy.position.set(p.x, 1.7 * sc, p.z);
      dummy.scale.setScalar(sc);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, 4.8 * sc, p.z);
      dummy.scale.set(sc * 1.05, sc * 1.18, sc * 1.05);
      dummy.updateMatrix();
      tier1.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, 7.6 * sc, p.z);
      dummy.scale.setScalar(sc * 1.08);
      dummy.updateMatrix();
      tier2.setMatrixAt(i, dummy.matrix);
      addBlob(p.x, -0.22, p.z, 3.2 * sc);
    }
    trunks.instanceMatrix.needsUpdate = true;
    tier1.instanceMatrix.needsUpdate = true;
    tier2.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere();
    tier1.computeBoundingSphere();
    tier2.computeBoundingSphere();
    scene.add(trunks, tier1, tier2);
  } else if (circuit.biome === 'volcano') {
    const lavaTex = createLavaTexture(renderer);
    const lavaGeo = new THREE.PlaneGeometry(2120, 2120);
    const lavaMat = new THREE.MeshStandardMaterial({
      color: '#ff9f1c',
      map: lavaTex,
      emissive: '#ff5500',
      emissiveMap: lavaTex,
      emissiveIntensity: 0.95,
      roughness: 0.25,
      metalness: 0.12,
    });
    animatedWater = new THREE.Mesh(lavaGeo, lavaMat);
    animatedWater.rotation.x = -Math.PI / 2;
    animatedWater.position.y = -2.2;
    scene.add(animatedWater);

    const basaltTex = createRockStrataTexture(renderer, ['#2b2333', '#3b3045', '#1d1624', '#4d2b24', '#262030']);
    const spireGeo = new THREE.DodecahedronGeometry(9.2, 1);
    const spireMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: basaltTex,
      bumpMap: basaltTex,
      bumpScale: 0.45,
      roughness: 0.56,
      metalness: 0.28,
      clearcoat: 0.42,
      envMapIntensity: 0.78,
    });
    const spirePlaced: { x: number; z: number; sc: number; idx: number }[] = [];
    for (let i = 0; i < 110; i++) {
      const p = safeOffset(i * 4 + 2, OFFROAD_RAIL_OFFSET + 8, 52);
      const sc = 0.75 + (i % 6) * 0.24;
      if (!isClearOfTrack(p.x, p.z, circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 10.5 * sc)) continue;
      spirePlaced.push({ x: p.x, z: p.z, sc, idx: i });
    }
    const spires = new THREE.InstancedMesh(spireGeo, spireMat, Math.max(1, spirePlaced.length));
    spirePlaced.forEach((sp, k) => {
      dummy.position.set(sp.x, 4.5 * sp.sc - 2, sp.z);
      dummy.scale.set(sp.sc * 1.1, sp.sc * 1.85, sp.sc);
      dummy.rotation.set(((sp.idx % 3) - 1) * 0.14, sp.idx * 0.8, 0);
      dummy.updateMatrix();
      spires.setMatrixAt(k, dummy.matrix);
      addBlob(sp.x, -2.0, sp.z, 9.5 * sp.sc);
    });
    spires.count = spirePlaced.length;
    spires.instanceMatrix.needsUpdate = true;
    spires.computeBoundingSphere();
    if (spires.count > 0) scene.add(spires);
  } else if (circuit.biome === 'autumn') {
    const mapleTex = createFoliageTexture(renderer, '#e85d04', '#ffd166', '#9b2226');
    const trunkGeo = new THREE.CylinderGeometry(0.45, 0.74, 6.2, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b3e26', map: barkTex, roughness: 0.84 });
    const crownGeo = createFoliageCanopyGeometry(3.4, 0.9);
    const crownMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: mapleTex,
      bumpMap: mapleTex,
      bumpScale: 0.16,
      roughness: 0.48,
      clearcoat: 0.2,
      envMapIntensity: 0.45,
    });
    const tCount = 165;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, tCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, tCount);
    const autumnPalette = ['#e63946', '#f77f00', '#fcbf49', '#e85d04', '#dc2f02'];
    for (let i = 0; i < tCount; i++) {
      const p = safeOffset(i * 2 + 1, 7.2, 42);
      const sc = 0.78 + (i % 5) * 0.18;
      dummy.position.set(p.x, 2.8 * sc, p.z);
      dummy.scale.setScalar(sc);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, 6.8 * sc, p.z);
      dummy.scale.set(sc * 1.15, sc * 0.95, sc * 1.15);
      dummy.rotation.set(0.025, i * 1.2, -0.025);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
      tint.set(autumnPalette[i % autumnPalette.length]);
      crowns.setColorAt(i, tint);
      addBlob(p.x, -0.22, p.z, 3.8 * sc);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    scene.add(trunks, crowns);

    const timberMat = new THREE.MeshStandardMaterial({ color: '#7f4f24', map: barkTex, roughness: 0.8 });
    [0.24, 0.56, 0.82].forEach((at) => {
      const s = sampleTrackAtT(samples, at);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 1.0, 1.05, 10, 20, Math.PI), timberMat);
      arch.position.set(s.x, s.y - 0.3, s.z);
      arch.rotation.y = Math.atan2(-s.tx, -s.tz);
      arch.castShadow = !isSoftwareGl;
      arch.receiveShadow = true;
      scene.add(arch);
    });

    const pileGeo = new THREE.SphereGeometry(1.7, 10, 8);
    const pileMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: mapleTex, roughness: 0.82 });
    const piles = new THREE.InstancedMesh(pileGeo, pileMat, 72);
    for (let i = 0; i < 72; i++) {
      const p = safeOffset(i * 4 + 3, 5.4, 12);
      const sc = 0.65 + (i % 4) * 0.2;
      dummy.position.set(p.x, 0.35 * sc, p.z);
      dummy.scale.set(sc * 1.4, sc * 0.42, sc * 1.1);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.updateMatrix();
      piles.setMatrixAt(i, dummy.matrix);
      tint.set(autumnPalette[(i + 1) % autumnPalette.length]);
      piles.setColorAt(i, tint);
    }
    piles.instanceMatrix.needsUpdate = true;
    if (piles.instanceColor) piles.instanceColor.needsUpdate = true;
    piles.computeBoundingSphere();
    scene.add(piles);
  } else if (circuit.biome === 'desert') {
    const stoneTex = createSandstoneBlockTexture(renderer, '#dca64b', '#7c531e');
    const pyrGeo = new THREE.ConeGeometry(28, 42, 4);
    const pyrMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: stoneTex,
      bumpMap: stoneTex,
      bumpScale: 0.45,
      roughness: 0.78,
    });
    const capGeo = new THREE.ConeGeometry(8.4, 12.6, 4);
    const capMat = new THREE.MeshPhysicalMaterial({
      color: '#ffd659',
      metalness: 0.85,
      roughness: 0.18,
      clearcoat: 1.0,
      envMapIntensity: 1.35,
    });
    // Place monumental pyramids outside the full road corridor instead of fixed coordinates
    // that can land directly on this circuit's racing line.
    const pyramidScales = [1.55, 1.15, 1.25, 1.65, 1.45, 1.35];
    const pyrPositions = pyramidScales
      .map((sc, i) => {
        const p = safeOffset(i * 37 + 11, OFFROAD_RAIL_OFFSET + 12, 28, 31 * sc + 4);
        return { x: p.x, z: p.z, sc, clear: p.clear };
      })
      .filter((p) => p.clear);
    const pyrs = new THREE.InstancedMesh(pyrGeo, pyrMat, pyrPositions.length);
    const caps = new THREE.InstancedMesh(capGeo, capMat, pyrPositions.length);
    pyrPositions.forEach((m, i) => {
      dummy.position.set(m.x, 19 * m.sc, m.z);
      dummy.scale.setScalar(m.sc);
      dummy.rotation.set(0, Math.PI / 4 + i * 0.25, 0);
      dummy.updateMatrix();
      pyrs.setMatrixAt(i, dummy.matrix);
      dummy.position.set(m.x, 34 * m.sc, m.z);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);
      addBlob(m.x, -0.18, m.z, 34 * m.sc);
    });
    pyrs.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    pyrs.computeBoundingSphere();
    caps.computeBoundingSphere();
    scene.add(pyrs, caps);

    const obGeo = new THREE.CylinderGeometry(0.95, 1.8, 18, 4);
    const obMat = new THREE.MeshStandardMaterial({ color: '#e6b85c', map: stoneTex, bumpMap: stoneTex, bumpScale: 0.3, roughness: 0.66 });
    const obs = new THREE.InstancedMesh(obGeo, obMat, 36);
    for (let i = 0; i < 36; i++) {
      const p = safeOffset(i * 10 + 4, 8.8, 22);
      const sc = 0.8 + (i % 3) * 0.25;
      dummy.position.set(p.x, 8.6 * sc, p.z);
      dummy.scale.setScalar(sc);
      dummy.rotation.set(0, Math.PI / 4, 0);
      dummy.updateMatrix();
      obs.setMatrixAt(i, dummy.matrix);
      addBlob(p.x, -0.18, p.z, 2.8 * sc);
    }
    obs.instanceMatrix.needsUpdate = true;
    obs.computeBoundingSphere();
    scene.add(obs);

    const waterTex = createWaterRippleTexture(renderer, '#00a8d6', '#a5f3fc');
    const oasis = new THREE.Mesh(
      new THREE.CircleGeometry(34, 32),
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: waterTex,
        roughness: 0.1,
        metalness: 0.28,
        clearcoat: 1.0,
        envMapIntensity: 1.3,
        transparent: true,
        opacity: 0.92,
      })
    );
    oasis.rotation.x = -Math.PI / 2;
    oasis.position.set(-48, 0.08, 62);
    scene.add(oasis);

    const palmTex = createFoliageTexture(renderer, '#16a34a', '#4ade80', '#0d6b34');
    const trunkGeo = new THREE.CylinderGeometry(0.35, 0.52, 8.8, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#9c6644', map: barkTex, roughness: 0.82 });
    const crownGeo = createPalmFrondGeometry(2.85);
    const crownMat = new THREE.MeshPhysicalMaterial({ map: palmTex, roughness: 0.42, clearcoat: 0.25 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 48);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, 48);
    for (let i = 0; i < 48; i++) {
      const a = (i / 14) * Math.PI * 2;
      const px = i < 14 ? -48 + Math.cos(a) * 38 : safeOffset(i * 7, 8.2, 28).x;
      const pz = i < 14 ? 62 + Math.sin(a) * 38 : safeOffset(i * 7, 8.2, 28).z;
      const sc = 0.78 + (i % 4) * 0.16;
      dummy.position.set(px, 4.1 * sc, pz);
      dummy.scale.setScalar(sc);
      dummy.rotation.set(0.08, i, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.set(px, 8.2 * sc, pz);
      dummy.scale.set(sc * 1.12, sc, sc * 1.12);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
      addBlob(px, -0.18, pz, 3.4 * sc);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    scene.add(trunks, crowns);
  } else if (circuit.biome === 'beach') {
    const waterTex = createWaterRippleTexture(renderer, '#06b6d4', '#cffafe');
    const waterGeo = new THREE.PlaneGeometry(2120, 2120, 24, 24);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: waterTex,
      roughness: 0.1,
      metalness: 0.3,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.35,
      transparent: true,
      opacity: 0.92,
    });
    animatedWater = new THREE.Mesh(waterGeo, waterMat);
    animatedWater.rotation.x = -Math.PI / 2;
    animatedWater.position.y = -0.35;
    animatedWater.receiveShadow = true;
    scene.add(animatedWater);

    const poleGeo = new THREE.CylinderGeometry(0.16, 0.16, 5.2, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.4, roughness: 0.35 });
    const umbGeo = new THREE.ConeGeometry(3.8, 1.5, 12);
    const umbMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.32, clearcoat: 0.38, envMapIntensity: 0.65 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, 68);
    const umbs = new THREE.InstancedMesh(umbGeo, umbMat, 68);
    const umbColors = ['#ff4d6d', '#ffd60a', '#00b4d8', '#fb8500', '#a855f7'];
    for (let i = 0; i < 68; i++) {
      const p = safeOffset(i * 5 + 2, 7.0, 22);
      const sc = 0.85 + (i % 3) * 0.22;
      dummy.position.set(p.x, 2.5 * sc, p.z);
      dummy.scale.setScalar(sc);
      dummy.rotation.set(0.08 * p.side, i * 0.8, 0);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, 4.9 * sc, p.z);
      dummy.updateMatrix();
      umbs.setMatrixAt(i, dummy.matrix);
      tint.set(umbColors[i % umbColors.length]);
      umbs.setColorAt(i, tint);
      addBlob(p.x, -0.22, p.z, 3.8 * sc);
    }
    poles.instanceMatrix.needsUpdate = true;
    umbs.instanceMatrix.needsUpdate = true;
    if (umbs.instanceColor) umbs.instanceColor.needsUpdate = true;
    poles.computeBoundingSphere();
    umbs.computeBoundingSphere();
    scene.add(poles, umbs);

    const tikiMat = new THREE.MeshStandardMaterial({ color: '#b07d4f', map: barkTex, roughness: 0.78 });
    const flowerMat = new THREE.MeshStandardMaterial({ color: '#ff4d6d', roughness: 0.3 });
    [0.2, 0.5, 0.78].forEach((at) => {
      const s = sampleTrackAtT(samples, at);
      const arch = new THREE.Group();
      arch.position.set(s.x, s.y - 0.3, s.z);
      arch.rotation.y = Math.atan2(-s.tx, -s.tz);
      const beam = new THREE.Mesh(new THREE.TorusGeometry(circuit.roadHalfWidth + 4.4, 0.88, 10, 22, Math.PI), tikiMat);
      beam.castShadow = !isSoftwareGl;
      arch.add(beam);
      const garland = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), flowerMat);
      garland.position.set(0, circuit.roadHalfWidth + 4.4, 0.5);
      arch.add(garland);
      scene.add(arch);
    });

    const palmTex = createFoliageTexture(renderer, '#16a34a', '#4ade80', '#0d6b34');
    const trunkGeo = new THREE.CylinderGeometry(0.36, 0.55, 9.0, 10);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#a47148', map: barkTex, roughness: 0.8 });
    const crownGeo = createPalmFrondGeometry(3.0);
    const crownMat = new THREE.MeshPhysicalMaterial({ map: palmTex, roughness: 0.4, clearcoat: 0.25 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 110);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, 110);
    for (let i = 0; i < 110; i++) {
      const p = safeOffset(i * 3 + 1, 8.6, 28);
      const sc = 0.8 + (i % 4) * 0.16;
      dummy.position.set(p.x, 4.2 * sc, p.z);
      dummy.scale.setScalar(sc);
      dummy.rotation.set(0.1 * p.side, i * 1.1, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, 8.5 * sc, p.z);
      dummy.scale.set(sc * 1.12, sc, sc * 1.12);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
      addBlob(p.x, -0.22, p.z, 3.6 * sc);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    scene.add(trunks, crowns);
  } else if (circuit.biome === 'sakura') {
    const waterTex = createWaterRippleTexture(renderer, '#38bdf8', '#e0f2fe');
    const pond = new THREE.Mesh(
      new THREE.CircleGeometry(38, 32),
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: waterTex,
        roughness: 0.08,
        metalness: 0.25,
        clearcoat: 1.0,
        envMapIntensity: 1.3,
        transparent: true,
        opacity: 0.9,
      })
    );
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(28, 0.08, -28);
    scene.add(pond);

    const sakuraTex = createFoliageTexture(renderer, '#f9a8d4', '#fff1f2', '#db2777');
    const trunkGeo = new THREE.CylinderGeometry(0.42, 0.68, 6.0, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c3d2e', map: barkTex, roughness: 0.86 });
    const crownGeo = createFoliageCanopyGeometry(3.5, 0.88);
    const crownMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: sakuraTex,
      roughness: 0.48,
      clearcoat: 0.2,
      envMapIntensity: 0.45,
    });
    const sCount = 165;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, sCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, sCount);
    const sakuraPalette = ['#f9a8d4', '#fbcfe8', '#f472b6', '#ffe4e6'];
    for (let i = 0; i < sCount; i++) {
      const p = safeOffset(i * 2 + 1, 7.2, 40);
      const sc = 0.8 + (i % 5) * 0.18;
      dummy.position.set(p.x, 2.7 * sc, p.z);
      dummy.scale.setScalar(sc);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, 6.55 * sc, p.z);
      dummy.scale.set(sc * 1.22, sc * 0.9, sc * 1.22);
      dummy.rotation.set(0.02, i * 1.1, -0.02);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
      tint.set(sakuraPalette[i % sakuraPalette.length]);
      crowns.setColorAt(i, tint);
      addBlob(p.x, -0.22, p.z, 3.8 * sc);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    scene.add(trunks, crowns);

    const toriiRed = new THREE.MeshPhysicalMaterial({ color: '#e11d48', roughness: 0.26, clearcoat: 0.85, envMapIntensity: 0.9 });
    const toriiCap = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45 });
    [0.16, 0.42, 0.68, 0.88].forEach((gt) => {
      const s = sampleTrackAtT(samples, gt);
      const w = circuit.roadHalfWidth + 3.8;
      const g = new THREE.Group();
      g.position.set(s.x, s.y, s.z);
      g.rotation.y = Math.atan2(-s.tx, -s.tz);
      [-w, w].forEach((lx) => {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, 11.5, 10), toriiRed);
        col.position.set(lx, 5.75, 0);
        col.castShadow = !isSoftwareGl;
        g.add(col);
      });
      const beamLow = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 4.4, 1.0, 1.0), toriiRed);
      beamLow.position.set(0, 9.6, 0);
      beamLow.castShadow = !isSoftwareGl;
      const beamTop = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 7.2, 1.35, 1.5), toriiRed);
      beamTop.position.set(0, 11.6, 0);
      beamTop.castShadow = !isSoftwareGl;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 8.0, 0.6, 1.8), toriiCap);
      roof.position.set(0, 12.4, 0);
      g.add(beamLow, beamTop, roof);
      scene.add(g);
    });
  } else {
    // Stadium: grand spectator stands with crowd texture, floodlights & lush textured trees!
    const crowdTex = createGrandstandCrowdTexture(renderer);
    const standMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: crowdTex, roughness: 0.68 });
    const standGeo = new THREE.BoxGeometry(20, 10.5, 7.6);
    const stands = new THREE.InstancedMesh(standGeo, standMat, 36);
    stands.receiveShadow = true;

    const poleGeo = new THREE.CylinderGeometry(0.35, 0.5, 26, 10);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.88, roughness: 0.2, envMapIntensity: 1.1 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, 24);
    const lightHeadGeo = new THREE.BoxGeometry(4.4, 1.6, 0.8);
    const lightHeadMat = new THREE.MeshBasicMaterial({ color: '#fff9db' });
    const lightHeads = new THREE.InstancedMesh(lightHeadGeo, lightHeadMat, 24);

    for (let i = 0; i < 36; i++) {
      const s = samples[(i * 11) % n];
      const side = i % 2 === 0 ? 1 : -1;
      const gx = s.x + s.rx * side * 22;
      const gz = s.z + s.rz * side * 22;
      dummy.position.set(gx, s.y + 4.8, gz);
      dummy.rotation.set(0, Math.atan2(s.tx, s.tz) + Math.PI / 2, 0);
      dummy.scale.set(1, 1 + (i % 3) * 0.22, 1);
      dummy.updateMatrix();
      stands.setMatrixAt(i, dummy.matrix);
      addBlob(gx, s.y + 0.04, gz, 11);
    }
    for (let i = 0; i < 24; i++) {
      const s = samples[(i * 17) % n];
      const side = i % 2 === 0 ? -1 : 1;
      const lx = s.x + s.rx * side * 19;
      const lz = s.z + s.rz * side * 19;
      dummy.position.set(lx, s.y + 12, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
      dummy.position.set(lx, s.y + 25.2, lz);
      dummy.rotation.set(0, Math.atan2(-s.rx * side, -s.rz * side), 0);
      dummy.updateMatrix();
      lightHeads.setMatrixAt(i, dummy.matrix);
    }
    stands.instanceMatrix.needsUpdate = true;
    poles.instanceMatrix.needsUpdate = true;
    lightHeads.instanceMatrix.needsUpdate = true;
    stands.computeBoundingSphere();
    poles.computeBoundingSphere();
    lightHeads.computeBoundingSphere();
    scene.add(stands, poles, lightHeads);

    const bushTex = createFoliageTexture(renderer, '#16a34a', '#4ade80', '#0d6b34');
    const bushGeo = createFoliageCanopyGeometry(3.2, 0.68);
    const bushMat = new THREE.MeshPhysicalMaterial({ map: bushTex, roughness: 0.45, clearcoat: 0.25 });
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, 108);
    for (let i = 0; i < 108; i++) {
      const p = safeOffset(i * 4 + 3, 12, 34);
      const sc = 0.8 + (i % 4) * 0.25;
      dummy.position.set(p.x, 1.8 * sc, p.z);
      dummy.scale.set(sc * 1.15, sc * 0.9, sc * 1.15);
      dummy.rotation.set(0, i, 0);
      dummy.updateMatrix();
      bushes.setMatrixAt(i, dummy.matrix);
      tint.set('#1fd655').offsetHSL(0, 0, ((i % 3) - 1) * 0.04);
      bushes.setColorAt(i, tint);
      addBlob(p.x, -0.18, p.z, 3.6 * sc);
    }
    bushes.instanceMatrix.needsUpdate = true;
    if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
    bushes.computeBoundingSphere();
    scene.add(bushes);
  }

  // Render all grounded contact shadows in one ultra-fast InstancedMesh pass
  if (shadowBlobs.length > 0) {
    const blobTex = createContactShadowTexture();
    const blobGeo = new THREE.PlaneGeometry(2, 2);
    const blobMat = new THREE.MeshBasicMaterial({
      map: blobTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const blobInst = new THREE.InstancedMesh(blobGeo, blobMat, shadowBlobs.length);
    shadowBlobs.forEach((b, idx) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(b.r, b.r, 1);
      dummy.updateMatrix();
      blobInst.setMatrixAt(idx, dummy.matrix);
    });
    blobInst.instanceMatrix.needsUpdate = true;
    blobInst.computeBoundingSphere();
    scene.add(blobInst);
  }

  return { animatedWater, lampGlowMat, flagState };
}

export function buildCircuitScene(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  circuit: CircuitDef,
  samples: TrackSample[],
  isSoftwareGl: boolean,
  shadowMapResolution = 1024
): SceneAssets {
  scene.background = new THREE.Color(circuit.skyHorizon);
  const fogScale =
    circuit.biome === 'city' || circuit.biome === 'alpine'
      ? 1.18
      : circuit.biome === 'coast' || circuit.biome === 'beach'
      ? 0.92
      : circuit.biome === 'volcano'
      ? 1.12
      : circuit.biome === 'autumn' || circuit.biome === 'sakura'
      ? 1.06
      : 1.0;
  scene.fog = new THREE.FogExp2(circuit.fogColor, circuit.fogDensity * fogScale);
  const environmentIntensity =
    circuit.biome === 'beach' || circuit.biome === 'coast'
      ? 1.42
      : circuit.biome === 'city'
      ? 1.32
      : circuit.biome === 'alpine' || circuit.biome === 'sakura'
      ? 1.24
      : circuit.biome === 'volcano'
      ? 1.18
      : circuit.biome === 'autumn'
      ? 1.14
      : 1.08;
  (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = environmentIntensity;

  const skyMat = createSkyGradientMaterial(circuit.skyTop, circuit.skyHorizon, circuit.sunColor);
  skyMat.uniforms.sunDir.value.set(...circuit.sunPos).normalize();
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1080, 28, 18), skyMat);
  scene.add(skyDome);

  // Fluffy volumetric cumulus clouds drifting overhead!
  const cloudTint =
    circuit.biome === 'volcano'
      ? '#ffd2a6'
      : circuit.biome === 'city'
      ? '#e2d9ff'
      : circuit.biome === 'autumn'
      ? '#fff0d6'
      : circuit.biome === 'sakura'
      ? '#fff0f6'
      : '#ffffff';
  const cloudGroup = addCumulusClouds(scene, cloudTint, 16);

  // Subtle warm lens flare / sun bloom halo in sky
  addSunFlareSprite(scene, circuit.sunPos, circuit.sunColor);

  // Rich crisp sunlit illumination + cool sky bounce + golden rim highlight
  const boost = Math.min(1.12, circuit.ambientBoost * 0.92);
  const hemi = new THREE.HemisphereLight(circuit.hemiSky, circuit.hemiGround, 0.84 * boost);
  scene.add(hemi);

  const sunLight = new THREE.DirectionalLight(circuit.sunColor, 1.85 * boost);
  sunLight.position.set(...circuit.sunPos);
  sunLight.castShadow = !isSoftwareGl;
  const safeShadowMapResolution = Math.max(512, Math.min(shadowMapResolution, renderer.capabilities.maxTextureSize));
  sunLight.shadow.mapSize.set(safeShadowMapResolution, safeShadowMapResolution);
  // Tight crisp dynamic shadow frustum centered around active kart (re-centered per frame in KartEngine)
  sunLight.shadow.camera.left = -68;
  sunLight.shadow.camera.right = 68;
  sunLight.shadow.camera.top = 68;
  sunLight.shadow.camera.bottom = -68;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 420;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.035;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rim = new THREE.DirectionalLight(circuit.rimColor, 0.72);
  rim.position.set(-circuit.sunPos[0] * 0.72, 62, -circuit.sunPos[2] * 0.72);
  scene.add(rim);

  const accentLightColors =
    circuit.biome === 'city'
      ? ['#00e5ff', '#ff3b8d']
      : circuit.biome === 'volcano'
      ? ['#ff6a1a', '#ef4444']
      : circuit.biome === 'alpine'
      ? ['#93c5fd', '#e0f2fe']
      : circuit.biome === 'sakura'
      ? ['#fb7185', '#fbcfe8']
      : circuit.biome === 'beach' || circuit.biome === 'coast'
      ? ['#22d3ee', '#67e8f9']
      : circuit.biome === 'autumn'
      ? ['#fb923c', '#facc15']
      : circuit.biome === 'desert' || circuit.biome === 'canyon'
      ? ['#f59e0b', '#fdba74']
      : ['#38bdf8', '#ffffff'];
  const accentLightIntensity =
    circuit.biome === 'city' || circuit.biome === 'volcano' ? 112 : 76;
  const accentLightCount = isSoftwareGl ? 1 : 2;
  for (let i = 0; i < accentLightCount; i++) {
    const lightSample = sampleTrackAtT(samples, i === 0 ? 0.22 : 0.72);
    const side = i === 0 ? 1 : -1;
    const lateral = side * (circuit.roadHalfWidth + 8.5);
    const localLight = new THREE.PointLight(
      accentLightColors[i % accentLightColors.length],
      accentLightIntensity,
      circuit.biome === 'city' || circuit.biome === 'volcano' ? 96 : 82,
      2
    );
    localLight.position.set(
      lightSample.x + lightSample.rx * lateral,
      lightSample.y + 5.2,
      lightSample.z + lightSample.rz * lateral
    );
    localLight.castShadow = false;
    scene.add(localLight);
  }

  // Procedural PBR ground (dunes, wind striations & pebbles on desert/canyon/beach)
  const groundY = getCircuitGroundY(circuit);
  const groundSet = createGroundTextures(renderer, circuit.groundColor, circuit.groundAccent, circuit.biome, 42);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(1060, 72),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: groundSet.map,
      bumpMap: groundSet.bumpMap,
      bumpScale: circuit.biome === 'canyon' || circuit.biome === 'desert' ? 0.56 : 0.34,
      roughnessMap: groundSet.roughnessMap,
      roughness: 1.0,
      metalness: circuit.biome === 'alpine' ? 0.06 : circuit.biome === 'city' ? 0.08 : 0.02,
      envMapIntensity: circuit.biome === 'alpine' ? 0.55 : circuit.biome === 'city' ? 0.45 : 0.3,
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = groundY;
  ground.receiveShadow = true;
  scene.add(ground);

  // Structural bridge piers make the universal raised sections read as real elevated roads.
  const bridgePierHex =
    circuit.biome === 'city' || circuit.biome === 'stadium'
      ? '#52627a'
      : circuit.biome === 'alpine'
      ? '#cbd5e1'
      : circuit.biome === 'volcano'
      ? '#5b3b40'
      : '#8b7660';
  const bridgePierMat = new THREE.MeshStandardMaterial({ color: bridgePierHex, roughness: 0.76, metalness: 0.16 });
  const bridgeBeamMat = new THREE.MeshStandardMaterial({ color: circuit.rimColor, roughness: 0.42, metalness: 0.38 });
  for (const bridgeT of getCircuitBridgeTs(circuit)) {
    const bridgeSample = sampleTrackAtT(samples, bridgeT);
    const pierHeight = Math.max(2.0, bridgeSample.y - groundY - 0.9);
    const pierGeo = new THREE.CylinderGeometry(1.35, 1.8, pierHeight, 12);
    for (const side of [-1, 1]) {
      const pier = new THREE.Mesh(pierGeo, bridgePierMat);
      const lateral = side * circuit.roadHalfWidth * 0.68;
      pier.position.set(
        bridgeSample.x + bridgeSample.rx * lateral,
        groundY + pierHeight * 0.5,
        bridgeSample.z + bridgeSample.rz * lateral
      );
      pier.castShadow = !isSoftwareGl;
      pier.receiveShadow = true;
      scene.add(pier);
    }
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(circuit.roadHalfWidth * 1.72, 1.15, 4.2),
      bridgeBeamMat
    );
    beam.position.set(bridgeSample.x, bridgeSample.y - 0.92, bridgeSample.z);
    beam.rotation.y = Math.atan2(-bridgeSample.tx, -bridgeSample.tz);
    beam.castShadow = !isSoftwareGl;
    beam.receiveShadow = true;
    scene.add(beam);
  }

  // Dark floor panels below the bridge breaks clearly reveal the fall zones against the biome terrain.
  const pitHex =
    circuit.biome === 'coast' || circuit.biome === 'beach'
      ? '#073447'
      : circuit.biome === 'volcano'
      ? '#241019'
      : circuit.biome === 'city' || circuit.biome === 'stadium'
      ? '#10172d'
      : '#20202b';
  const pitMat = new THREE.MeshStandardMaterial({ color: pitHex, roughness: 0.95, metalness: 0.08 });
  for (const [startT, endT] of getCircuitDropZones(circuit)) {
    const span = (endT - startT + 1) % 1;
    const pitSample = sampleTrackAtT(samples, (startT + span * 0.5) % 1);
    const pit = new THREE.Mesh(
      new THREE.PlaneGeometry(circuit.roadHalfWidth * 2.25, 18),
      pitMat
    );
    pit.rotation.x = -Math.PI / 2;
    pit.rotation.y = Math.atan2(-pitSample.tx, -pitSample.tz);
    pit.position.set(pitSample.x, groundY + 0.035, pitSample.z);
    scene.add(pit);
  }

  // Seamless 360° distant terrain horizon rings eliminate any void past the track
  buildHorizonTerrainRing(
    scene,
    renderer,
    circuit.biome,
    circuit.groundColor,
    circuit.groundAccent,
    circuit.fogColor,
    groundY
  );

  // High-readability charcoal asphalt: mineral grain, micro-gravel, worn lines & dry/wet roughness contrast
  const puddleStrength =
    circuit.biome === 'city'
      ? 0.96
      : circuit.biome === 'alpine'
      ? 0.68
      : circuit.biome === 'coast' || circuit.biome === 'beach' || circuit.biome === 'sakura'
      ? 0.48
      : circuit.biome === 'volcano'
      ? 0.3
      : 0.08;
  const asphalt = createAsphaltTextures(
    renderer,
    circuit.roadColor,
    Boolean(circuit.iceZones?.length),
    circuit.biome === 'city',
    puddleStrength
  );
  const roadMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: asphalt.map,
    bumpMap: asphalt.bumpMap,
    bumpScale: 0.056,
    roughnessMap: asphalt.roughnessMap,
    roughness: 1.0,
    metalness: circuit.biome === 'city' ? 0.14 : circuit.biome === 'alpine' ? 0.08 : 0.04,
    clearcoat:
      circuit.biome === 'city'
        ? 0.42
        : circuit.biome === 'alpine'
        ? 0.32
        : circuit.biome === 'coast' || circuit.biome === 'beach' || circuit.biome === 'sakura'
        ? 0.2
        : 0.08,
    clearcoatRoughness: circuit.biome === 'city' ? 0.18 : 0.28,
    envMapIntensity:
      circuit.biome === 'city'
        ? 1.12
        : circuit.biome === 'alpine'
        ? 0.88
        : circuit.biome === 'coast' || circuit.biome === 'beach' || circuit.biome === 'sakura'
        ? 0.72
        : 0.45,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  // Curvature-following ideal racing-line dark rubber mark overlay
  const grooveTex = createTireGrooveOverlayTexture(renderer);
  const grooveMat = new THREE.MeshBasicMaterial({
    map: grooveTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  // Painted concrete kerbs with brush grain, bevel seams & dusty biome edges
  const kerbDustHex =
    circuit.biome === 'canyon' || circuit.biome === 'desert' || circuit.biome === 'beach'
      ? '#d49a62'
      : circuit.biome === 'alpine'
      ? '#cbd5e1'
      : circuit.biome === 'volcano'
      ? '#4b332c'
      : '#8c7a62';
  const makeKerbMat = (hex: string) => {
    const ks = createKerbTextures(renderer, hex, kerbDustHex);
    return new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: ks.map,
      bumpMap: ks.bumpMap,
      bumpScale: 0.08,
      roughnessMap: ks.roughnessMap,
      roughness: 1.0,
      metalness: 0.03,
      clearcoat: 0.14,
      clearcoatRoughness: 0.42,
      envMapIntensity: 0.42,
    });
  };
  const kerbMatA = makeKerbMat(circuit.kerbPrimary);
  const kerbMatB = makeKerbMat(circuit.kerbSecondary);
  const kerbRedMat = makeKerbMat('#dc2626');
  const kerbWhiteMat = makeKerbMat('#f1f5f9');

  const embSet = createEmbankmentTextures(renderer, circuit.groundColor, circuit.groundAccent, circuit.biome);
  const skirtMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: embSet.map,
    bumpMap: embSet.bumpMap,
    bumpScale: 0.36,
    roughnessMap: embSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const railMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.72, roughness: 0.28 });
  const postMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.6, roughness: 0.45 });

  const iceTex = createSnowIceTexture(renderer);
  const iceMat = new THREE.MeshPhysicalMaterial({
    color: '#e0f2fe',
    map: iceTex,
    bumpMap: iceTex,
    bumpScale: 0.05,
    roughness: 0.08,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mudSet = createMudTextures(renderer);
  const mudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: mudSet.map,
    bumpMap: mudSet.bumpMap,
    bumpScale: 0.14,
    roughnessMap: mudSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.08,
    transparent: true,
    opacity: 0.92,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  scene.add(
    buildRoadRibbonWithKerbs(
      samples,
      circuit.roadHalfWidth,
      roadMat,
      grooveMat,
      kerbMatA,
      kerbMatB,
      kerbRedMat,
      kerbWhiteMat,
      skirtMat,
      iceMat,
      mudMat,
      railMat,
      postMat,
      circuit.biome,
      groundY,
      getCircuitDropZones(circuit)
    )
  );

  // Illuminated arched mountain tunnels along circuit.tunnelZones (rock cap stays strictly outside road clearance!)
  if (circuit.tunnelZones && circuit.tunnelZones.length > 0) {
    const tunnelRockTex = createRockStrataTexture(
      renderer,
      circuit.biome === 'alpine'
        ? ['#94a3b8', '#cbd5e1', '#64748b', '#e2e8f0']
        : circuit.biome === 'volcano'
        ? ['#2b2333', '#3b3045', '#1d1624', '#4d2b24']
        : ['#b85e36', '#c26538', '#8b3e1f', '#d98a56']
    );
    const linerMat = new THREE.MeshStandardMaterial({
      color: circuit.biome === 'alpine' ? '#475569' : circuit.biome === 'volcano' ? '#27202b' : '#4a3529',
      map: tunnelRockTex,
      roughness: 0.78,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    const shellMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: tunnelRockTex,
      bumpMap: tunnelRockTex,
      bumpScale: 0.45,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    const portalMat = new THREE.MeshStandardMaterial({
      color: circuit.biome === 'alpine' ? '#e2e8f0' : circuit.biome === 'volcano' ? '#334155' : '#eab308',
      roughness: 0.48,
      metalness: 0.2,
    });
    const lightMat = new THREE.MeshBasicMaterial({
      color: circuit.biome === 'alpine' ? '#67e8f9' : '#ffd166',
    });

    const archRadius = circuit.roadHalfWidth + OFFROAD_RAIL_OFFSET + 0.5;
    const archSteps = 12;

    circuit.tunnelZones.forEach(([tStart, tEnd]) => {
      const iStart = Math.max(0, Math.floor(tStart * samples.length));
      const iEnd = Math.min(samples.length - 1, Math.floor(tEnd * samples.length));
      if (iEnd <= iStart + 2) return;

      const innerPos: number[] = [];
      const innerUv: number[] = [];
      const innerIdx: number[] = [];
      const outerPos: number[] = [];
      const outerUv: number[] = [];
      const outerIdx: number[] = [];
      let ringCount = 0;

      for (let i = iStart; i <= iEnd; i++) {
        const s = samples[i % samples.length];
        const vUv = (i - iStart) * 0.25;
        for (let j = 0; j <= archSteps; j++) {
          const theta = (j / archSteps) * Math.PI;
          const lat = -Math.cos(theta) * archRadius;
          const h = Math.sin(theta) * (archRadius * 0.62);
          innerPos.push(s.x + s.rx * lat, s.y + h - 0.5, s.z + s.rz * lat);
          innerUv.push(j / archSteps * 2, vUv);

          // Outer rocky mountain shell sits well above vault so road stays 100% unobstructed
          const rockWave = 1 + Math.sin(i * 0.55 + j * 0.9) * 0.14;
          const outLat = -Math.cos(theta) * (archRadius + 4.8) * rockWave;
          const outH = Math.sin(theta) * (archRadius * 0.88 + 5.2) * rockWave;
          outerPos.push(s.x + s.rx * outLat, s.y + outH - 0.8, s.z + s.rz * outLat);
          outerUv.push(j / archSteps * 2, vUv);
        }
        if (ringCount > 0) {
          const prev = (ringCount - 1) * (archSteps + 1);
          const curr = ringCount * (archSteps + 1);
          for (let j = 0; j < archSteps; j++) {
            innerIdx.push(prev + j, curr + j, prev + j + 1, prev + j + 1, curr + j, curr + j + 1);
            outerIdx.push(prev + j, prev + j + 1, curr + j, prev + j + 1, curr + j + 1, curr + j);
          }
        }
        ringCount++;

        // Bright ceiling LED light bar inside tunnel every 4 samples
        if ((i - iStart) % 4 === 2 && i < iEnd - 1) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.28, 1.35), lightMat);
          bar.position.set(s.x, s.y + archRadius * 0.62 - 0.92, s.z);
          bar.rotation.order = 'YXZ';
          bar.rotation.y = Math.atan2(-s.tx, -s.tz);
          scene.add(bar);
        }
      }

      const innerGeo = new THREE.BufferGeometry();
      innerGeo.setAttribute('position', new THREE.Float32BufferAttribute(innerPos, 3));
      innerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(innerUv, 2));
      innerGeo.setIndex(innerIdx);
      innerGeo.computeVertexNormals();
      const innerMesh = new THREE.Mesh(innerGeo, linerMat);
      innerMesh.receiveShadow = true;
      scene.add(innerMesh);

      const outerGeo = new THREE.BufferGeometry();
      outerGeo.setAttribute('position', new THREE.Float32BufferAttribute(outerPos, 3));
      outerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outerUv, 2));
      outerGeo.setIndex(outerIdx);
      outerGeo.computeVertexNormals();
      const outerMesh = new THREE.Mesh(outerGeo, shellMat);
      outerMesh.receiveShadow = true;
      outerMesh.castShadow = !isSoftwareGl;
      scene.add(outerMesh);

      // Bold entry & exit portal arches framing both tunnel mouths
      [iStart, iEnd].forEach((pi) => {
        const ps = samples[pi % samples.length];
        const portal = new THREE.Mesh(
          new THREE.TorusGeometry(archRadius, 1.15, 10, 24, Math.PI),
          portalMat
        );
        portal.scale.set(1, 0.64, 1.2);
        portal.position.set(ps.x, ps.y - 0.4, ps.z);
        portal.rotation.order = 'YXZ';
        portal.rotation.y = Math.atan2(-ps.tx, -ps.tz);
        scene.add(portal);
      });
    });
  }

  // Start / Finish Checkered Line + Glossy Arch Gantry + Glowing Starting Lights
  const startS = samples[0];
  const startYaw = Math.atan2(-startS.tx, -startS.tz);
  const finishLine = new THREE.Mesh(
    new THREE.PlaneGeometry(circuit.roadHalfWidth * 1.94, 3.2),
    new THREE.MeshBasicMaterial({
      map: createCheckeredTexture(renderer),
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
  );
  finishLine.rotation.order = 'YXZ';
  finishLine.rotation.y = startYaw;
  finishLine.rotation.x = -Math.PI / 2 - Math.asin(Math.max(-0.5, Math.min(0.5, startS.ty)));
  finishLine.rotation.z = startS.bank * 0.45;
  finishLine.position.set(startS.x, startS.y + 0.16, startS.z);
  scene.add(finishLine);

  const gantry = new THREE.Group();
  gantry.position.set(startS.x, startS.y, startS.z);
  gantry.rotation.y = startYaw;
  const pillarMat = new THREE.MeshPhysicalMaterial({ color: '#f8fafc', metalness: 0.72, roughness: 0.2, clearcoat: 0.7 });
  const accentTrussMat = new THREE.MeshPhysicalMaterial({ color: circuit.kerbPrimary, metalness: 0.3, roughness: 0.3, clearcoat: 0.65 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.65, roughness: 0.38 });
  const spanW = circuit.roadHalfWidth + 1.3;

  // Dual steel festival truss towers + angled side sponsor fins
  [-spanW, spanW].forEach((px) => {
    const legF = new THREE.Mesh(new THREE.BoxGeometry(0.75, 8.6, 0.75), pillarMat);
    legF.position.set(px, 4.3, 0.55);
    legF.castShadow = !isSoftwareGl;
    const legB = new THREE.Mesh(new THREE.BoxGeometry(0.75, 8.6, 0.75), pillarMat);
    legB.position.set(px, 4.3, -0.55);
    gantry.add(legF, legB);

    [2.0, 4.0, 6.0, 8.0].forEach((hy) => {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.24, 1.35), accentTrussMat);
      rung.position.set(px, hy, 0);
      gantry.add(rung);
    });

    const baseFoot = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.9, 2.2), darkMetalMat);
    baseFoot.position.set(px, 0.45, 0);
    gantry.add(baseFoot);

    // Tall festival spire flag on each tower
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 3.2, 8), pillarMat);
    spire.position.set(px, 10.1, 0);
    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 1.05, 0.08),
      new THREE.MeshStandardMaterial({ color: px > 0 ? '#ffd60a' : '#ef233c', roughness: 0.4 })
    );
    flag.position.set(px + (px > 0 ? 0.95 : -0.95), 11.1, 0);
    gantry.add(spire, flag);
  });

  // Grand arched top crown truss over checkered banner
  const archCrown = new THREE.Mesh(
    new THREE.TorusGeometry(spanW * 0.98, 0.34, 10, 32, Math.PI),
    accentTrussMat
  );
  archCrown.scale.set(1.0, 0.24, 1.0);
  archCrown.position.set(0, 8.35, 0);
  gantry.add(archCrown);

  // Colorful triangular pennant bunting across top beam
  const pennantColors = ['#ef233c', '#ffd60a', '#00b4d8', '#22c55e', '#f97316'];
  const pennantCount = 14;
  for (let pi = 0; pi < pennantCount; pi++) {
    const px = -spanW + 1.8 + (pi / (pennantCount - 1)) * (spanW * 2 - 3.6);
    const pMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 0.95, 3),
      new THREE.MeshBasicMaterial({ color: pennantColors[pi % pennantColors.length] })
    );
    pMesh.rotation.x = Math.PI;
    pMesh.position.set(px, 9.15 + Math.sin((pi / (pennantCount - 1)) * Math.PI) * 1.4, 0.52);
    gantry.add(pMesh);
  }

  const bannerTex = createBannerTexture(renderer, circuit.name.toUpperCase(), '#0f2557', '#ffd60a');
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry((spanW + 0.55) * 2, 2.35, 1.15),
    new THREE.MeshPhysicalMaterial({ map: bannerTex, roughness: 0.26, metalness: 0.22, clearcoat: 0.65 })
  );
  beam.position.set(0, 7.65, 0);
  gantry.add(beam);

  // Hanging sleek dark start-light pod with hooded glowing lenses
  const pod = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.38, 0.92), darkMetalMat);
  pod.position.set(0, 5.8, 0.55);
  gantry.add(pod);
  const startLightMats: THREE.MeshBasicMaterial[] = [];
  [-2.05, 0, 2.05].forEach((lx) => {
    const lm = new THREE.MeshBasicMaterial({ color: '#334155' });
    startLightMats.push(lm);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.08, 8, 18), pillarMat);
    bezel.position.set(lx, 5.8, 1.02);
    gantry.add(bezel);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12), lm);
    bulb.position.set(lx, 5.8, 0.98);
    gantry.add(bulb);
  });
  scene.add(gantry);

  // Glowing Animated Chevron Boost Pads with PBR metal frame & hazard rails
  const boostPadSet = createBoostPadTextures(renderer);
  const boostPadTex = boostPadSet.map;
  const boostPadMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: boostPadSet.map,
    emissive: '#ffffff',
    emissiveMap: boostPadSet.emissiveMap,
    emissiveIntensity: 0.92,
    bumpMap: boostPadSet.bumpMap,
    bumpScale: 0.06,
    roughnessMap: boostPadSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.35,
    clearcoat: 0.72,
    clearcoatRoughness: 0.14,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const hazardTex = createHazardStripeTexture(renderer, '#ffd60a', '#0f172a');
  const padRailMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: hazardTex,
    roughness: 0.42,
    metalness: 0.35,
  });
  const boostPadGeo = new THREE.PlaneGeometry(4.8, 7.0);
  circuit.boostTs.forEach((bt) => {
    const s = sampleTrackAtT(samples, bt);
    const grp = new THREE.Group();
    grp.position.set(s.x, s.y + 0.14, s.z);
    grp.rotation.y = Math.atan2(-s.tx, -s.tz);

    const pad = new THREE.Mesh(boostPadGeo, boostPadMat);
    pad.rotation.x = -Math.PI / 2;
    grp.add(pad);

    [-2.52, 2.52].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 7.0), padRailMat);
      rail.position.set(rx, 0.12, 0);
      grp.add(rail);
    });
    scene.add(grp);
  });

  // High-contrast Chevron Mario Kart Jump Ramps
  const rampSet = createRampTextures(renderer);
  const rampMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: rampSet.map,
    emissive: '#ffffff',
    emissiveMap: rampSet.emissiveMap,
    emissiveIntensity: 0.48,
    bumpMap: rampSet.bumpMap,
    bumpScale: 0.06,
    roughnessMap: rampSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.25,
    clearcoat: 0.78,
  });
  // True extruded wedge Jump Ramps oriented with YXZ order along exact road forward tangent!
  const rampShape = new THREE.Shape();
  rampShape.moveTo(0, 0);
  rampShape.lineTo(6.4, 0);
  rampShape.lineTo(6.4, 1.65);
  rampShape.closePath();
  const rampGeo = new THREE.ExtrudeGeometry(rampShape, {
    depth: 7.2,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  // Center width on X, place low lip toward +Z (entrance) and high launch lip toward -Z (forward travel)
  rampGeo.translate(-3.2, 0, -3.6);
  rampGeo.rotateY(Math.PI / 2);
  circuit.rampTs.forEach((rt) => {
    const s = sampleTrackAtT(samples, rt);
    const ramp = new THREE.Mesh(rampGeo, rampMat);
    ramp.position.set(s.x, s.y + 0.06, s.z);
    ramp.rotation.order = 'YXZ';
    ramp.rotation.y = Math.atan2(-s.tx, -s.tz);
    ramp.rotation.x = Math.asin(Math.max(-0.5, Math.min(0.5, s.ty)));
    ramp.rotation.z = s.bank * 0.45;
    ramp.castShadow = !isSoftwareGl;
    ramp.receiveShadow = true;
    scene.add(ramp);
  });

  const obstacleMeshes = buildTrackObstacles(scene, circuit, samples, isSoftwareGl);

  // Iridescent Glowing Mystery "?" Cubes with Additive Halo Sprites
  const itemBoxes: SceneAssets['itemBoxes'] = [];
  const mysteryTex = createMysteryBoxTexture(renderer);
  const boxCoreGeo = new THREE.BoxGeometry(1.55, 1.55, 1.55);
  const boxRingGeo = new THREE.TorusGeometry(1.42, 0.08, 10, 26);
  const boxCoreMat = new THREE.MeshPhysicalMaterial({
    map: mysteryTex,
    emissive: '#ffffff',
    emissiveMap: mysteryTex,
    emissiveIntensity: 0.42,
    metalness: 0.25,
    roughness: 0.1,
    clearcoat: 1.0,
  });
  const boxRingMat = new THREE.MeshBasicMaterial({ color: '#fff3a1', transparent: true, opacity: 0.88 });
  const boxGlowTex = createGlowSpriteTexture('rgba(255,255,255,0.85)', 'rgba(56,189,248,0.45)');
  boxGlowTex.userData = { shared: true };
  const boxGlowMat = new THREE.SpriteMaterial({
    map: boxGlowTex,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  circuit.itemTs.forEach((it) => {
    const s = sampleTrackAtT(samples, it);
    [-3.6, 0, 3.6].forEach((lat) => {
      const grp = new THREE.Group();
      const core = new THREE.Mesh(boxCoreGeo, boxCoreMat);
      core.rotation.set(0.32, Math.PI / 4, 0.22);
      const ring = new THREE.Mesh(boxRingGeo, boxRingMat);
      ring.rotation.x = Math.PI / 2;
      const halo = new THREE.Sprite(boxGlowMat);
      halo.scale.set(3.8, 3.8, 1);
      grp.add(core, ring, halo);
      const boxX = s.x + s.rx * lat;
      const boxZ = s.z + s.rz * lat;
      const boxSurfaceY = getTrackSurfaceHeight(s, lat, circuit.roadHalfWidth);
      grp.position.set(boxX, boxSurfaceY + 1.65, boxZ);
      scene.add(grp);
      itemBoxes.push({
        mesh: grp,
        sample: { ...s, x: boxX, y: boxSurfaceY, z: boxZ },
        t: it,
        respawnTimer: 0,
      });
    });
  });

  // Glowing Floating Golden Coins with Bright Additive Halo Aura
  const coinMeshes: SceneAssets['coinMeshes'] = [];
  const coinGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.18, 16);
  const coinMat = new THREE.MeshPhysicalMaterial({
    color: '#ffe14d',
    emissive: '#f59e0b',
    emissiveIntensity: 0.62,
    metalness: 0.94,
    roughness: 0.1,
    clearcoat: 1.0,
    envMapIntensity: 1.85,
  });
  const coinGlowTex = createGlowSpriteTexture('rgba(255,250,200,0.92)', 'rgba(250,204,21,0.48)');
  coinGlowTex.userData = { shared: true };
  const coinGlowMat = new THREE.SpriteMaterial({
    map: coinGlowTex,
    transparent: true,
    opacity: 0.76,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  circuit.coinArcs.forEach((arc) => {
    for (let i = 0; i < arc.count; i++) {
      const t = (arc.startT + i * 0.0085) % 1;
      const s = sampleTrackAtT(samples, t);
      const coin = new THREE.Mesh(coinGeo, coinMat);
      coin.rotation.z = Math.PI / 2;
      const halo = new THREE.Sprite(coinGlowMat);
      halo.scale.set(2.35, 2.35, 1);
      coin.add(halo);
      const cx = s.x + s.rx * arc.lateralOffset;
      const cz = s.z + s.rz * arc.lateralOffset;
      const coinSurfaceY = getTrackSurfaceHeight(s, arc.lateralOffset, circuit.roadHalfWidth);
      coin.position.set(cx, coinSurfaceY + 0.98, cz);
      scene.add(coin);
      coinMeshes.push({
        mesh: coin,
        sample: { ...s, x: cx, y: coinSurfaceY, z: cz },
        lateral: arc.lateralOffset,
        t,
        respawnTimer: 0,
      });
    }
  });

  const { animatedWater, lampGlowMat, flagState } = populateBiomeScenery(scene, renderer, circuit, samples, isSoftwareGl);

  // Lightweight floating arcade sky balloons/festival markers bobbing overhead (6 composite props)
  const floatingProps: SceneFloatingProp[] = [];
  const balloonColors = ['#ef233c', '#ffd60a', '#00b4d8', '#ec4899', '#22c55e', '#f97316'];
  const balloonEnvGeo = new THREE.SphereGeometry(7.2, 16, 12);
  const balloonStripeGeo = new THREE.TorusGeometry(7.25, 0.52, 8, 22);
  const basketGeo = new THREE.BoxGeometry(2.8, 2.4, 2.8);
  const basketMat = new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.78 });
  const stripeMatWhite = new THREE.MeshPhysicalMaterial({ color: '#f8fafc', roughness: 0.25, clearcoat: 0.8 });
  for (let b = 0; b < 6; b++) {
    const s = samples[Math.floor(((b + 0.35) / 6) * samples.length) % samples.length];
    const side = b % 2 === 0 ? 1 : -1;
    const grp = new THREE.Group();
    const env = new THREE.Mesh(
      balloonEnvGeo,
      new THREE.MeshPhysicalMaterial({
        color: balloonColors[b % balloonColors.length],
        roughness: 0.22,
        metalness: 0.12,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.35,
      })
    );
    env.scale.set(1, 1.18, 1);
    const band = new THREE.Mesh(balloonStripeGeo, stripeMatWhite);
    band.rotation.x = Math.PI / 2;
    const basket = new THREE.Mesh(basketGeo, basketMat);
    basket.position.y = -11.2;
    grp.add(env, band, basket);
    const baseY = s.y + 42 + (b % 3) * 14;
    grp.position.set(s.x + s.rx * side * (circuit.roadHalfWidth + 62 + (b % 2) * 32), baseY, s.z + s.rz * side * (circuit.roadHalfWidth + 62 + (b % 2) * 32));
    scene.add(grp);
    floatingProps.push({
      obj: grp,
      baseY,
      amp: 2.8 + (b % 3) * 0.9,
      speed: 0.0009 + b * 0.00018,
      phase: b * 1.3,
      spin: (b % 2 === 0 ? 1 : -1) * 0.12,
    });
  }

  // Single-draw-call bounded ambient particle atmosphere per biome (sakura petals, snow, embers, dust, sparkles!)
  const ambCount = 140;
  const ambPos = new Float32Array(ambCount * 3);
  const ambCol = new Float32Array(ambCount * 3);
  const ambPaletteHex =
    circuit.biome === 'sakura'
      ? ['#ffb7c5', '#ffd6e0', '#ffffff']
      : circuit.biome === 'alpine'
      ? ['#e0f2fe', '#ffffff', '#bae6fd']
      : circuit.biome === 'volcano'
      ? ['#ff9f1c', '#ef233c', '#ffe600']
      : circuit.biome === 'autumn'
      ? ['#f97316', '#facc15', '#dc2626']
      : circuit.biome === 'city'
      ? ['#00f5ff', '#f472b6', '#fde047']
      : circuit.biome === 'coast'
      ? ['#67e8f9', '#cffafe', '#ffffff']
      : circuit.biome === 'beach'
      ? ['#22d3ee', '#e0f2fe', '#fef3c7']
      : circuit.biome === 'desert'
      ? ['#fbbf24', '#e9c46a', '#fef3c7']
      : circuit.biome === 'canyon'
      ? ['#d97745', '#f4a261', '#fbc98b']
      : ['#fff8d6', '#ffffff', '#ffe599'];
  const ambTint = new THREE.Color();
  for (let i = 0; i < ambCount; i++) {
    const s = samples[Math.floor((i / ambCount) * samples.length) % samples.length];
    const lat = (Math.random() - 0.5) * (circuit.roadHalfWidth * 3.8 + 48);
    ambPos[i * 3] = s.x + s.rx * lat;
    ambPos[i * 3 + 1] = s.y + 1.5 + Math.random() * 28;
    ambPos[i * 3 + 2] = s.z + s.rz * lat;
    ambTint.set(ambPaletteHex[i % ambPaletteHex.length]);
    ambCol[i * 3] = ambTint.r;
    ambCol[i * 3 + 1] = ambTint.g;
    ambCol[i * 3 + 2] = ambTint.b;
  }
  const ambGeo = new THREE.BufferGeometry();
  ambGeo.setAttribute('position', new THREE.BufferAttribute(ambPos, 3));
  ambGeo.setAttribute('color', new THREE.BufferAttribute(ambCol, 3));
  const ambTex = createSoftParticleTexture();
  ambTex.userData = { shared: true };
  const ambMat = new THREE.PointsMaterial({
    map: ambTex,
    size: circuit.biome === 'sakura' || circuit.biome === 'autumn' ? 2.1 : circuit.biome === 'alpine' || circuit.biome === 'coast' || circuit.biome === 'beach' ? 1.8 : 1.5,
    vertexColors: true,
    transparent: true,
    opacity: circuit.biome === 'city' || circuit.biome === 'volcano' ? 0.78 : 0.62,
    depthWrite: false,
    blending: circuit.biome === 'city' || circuit.biome === 'volcano' ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const ambPoints = new THREE.Points(ambGeo, ambMat);
  ambPoints.frustumCulled = false;
  scene.add(ambPoints);

  const ambientParticles: SceneAmbientParticles = {
    points: ambPoints,
    driftX: circuit.biome === 'alpine' || circuit.biome === 'desert' ? 3.2 : circuit.biome === 'beach' ? 2.8 : circuit.biome === 'coast' ? 1.7 : 2.1,
    driftZ: circuit.biome === 'coast' || circuit.biome === 'beach' ? 2.2 : 1.4,
    speedY: circuit.biome === 'volcano' ? 4.8 : circuit.biome === 'alpine' ? -4.2 : circuit.biome === 'desert' ? 0.35 : circuit.biome === 'coast' || circuit.biome === 'beach' ? -0.8 : -1.8,
    spanY: 30,
    minY: 0.5,
  };

  return {
    boostPadTex,
    boostPadTextures: [
      boostPadSet.map,
      ...(boostPadSet.emissiveMap ? [boostPadSet.emissiveMap] : []),
      boostPadSet.bumpMap,
      boostPadSet.roughnessMap,
    ],
    itemBoxes,
    coinMeshes,
    obstacleMeshes,
    startLightMats,
    animatedWater,
    cloudGroup,
    skyMat,
    sunLight,
    lampGlowMat,
    flagState,
    ambientParticles,
    floatingProps,
  };
}
