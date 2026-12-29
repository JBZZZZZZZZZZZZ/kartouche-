import * as THREE from 'three';
import { getCharacterById, getKartById } from './catalog';
import { createContactShadowTexture, createGlowSpriteTexture, createTireTreadTexture } from './textures';
import type { PaintFinishDef, VehicleCategory } from './types';

export interface KartRig {
  root: THREE.Group;
  bodyTilt: THREE.Group;
  frontWheels: THREE.Group[];
  allWheelMeshes: THREE.Mesh[];
  flameLeft: THREE.Mesh;
  flameRight: THREE.Mesh;
  flameGlowLeft: THREE.Sprite;
  flameGlowRight: THREE.Sprite;
  shieldDome: THREE.Mesh;
  magnetRing: THREE.Mesh;
  curseRing: THREE.Mesh;
  shadowDisc: THREE.Mesh;
  driftGlowMat: THREE.MeshBasicMaterial;
  tailLightMat: THREE.MeshBasicMaterial;
  headLightMat: THREE.MeshBasicMaterial;
  bodyMat: THREE.MeshPhysicalMaterial;
  accentMat: THREE.MeshStandardMaterial;
  category: VehicleCategory;
  hoverHeight: number;
  nameTag?: THREE.Sprite;
  rearBanana: THREE.Group;
  rearGreenShell: THREE.Group;
  rearRedShell: THREE.Group;
  iceCube: THREE.Mesh;
  bulletShell: THREE.Group;
  balloonMeshes: THREE.Mesh[];
}

let sharedShadowTex: THREE.CanvasTexture | null = null;
let sharedTreadTex: THREE.CanvasTexture | null = null;
let sharedFlameGlowTex: THREE.CanvasTexture | null = null;

function getSharedShadowTex(): THREE.CanvasTexture {
  if (!sharedShadowTex) {
    sharedShadowTex = createContactShadowTexture();
  }
  return sharedShadowTex;
}

function getSharedTreadTex(): THREE.CanvasTexture {
  if (!sharedTreadTex) {
    sharedTreadTex = createTireTreadTexture();
  }
  return sharedTreadTex;
}

function getSharedFlameGlowTex(): THREE.CanvasTexture {
  if (!sharedFlameGlowTex) {
    sharedFlameGlowTex = createGlowSpriteTexture('rgba(255,250,220,0.95)', 'rgba(255,140,30,0.58)');
  }
  return sharedFlameGlowTex;
}

function addDriverWithCharacter(
  parent: THREE.Group,
  seatY: number,
  seatZ: number,
  helmetMat: THREE.MeshPhysicalMaterial,
  suitMat: THREE.MeshStandardMaterial,
  visorMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  crestStyle: 'none' | 'fin' | 'horns' | 'wings' | 'stripe',
  isGhost: boolean,
  leanForward = 0
): void {
  const driver = new THREE.Group();
  driver.position.set(0, seatY, seatZ);
  driver.rotation.x = leanForward;

  // Rounded plump torso + cheerful fabric collar (Nintendo toyetic proportions!)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.24, 8, 12), suitMat);
  torso.position.set(0, 0.26, 0);
  torso.castShadow = !isGhost;
  driver.add(torso);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.055, 8, 14), accentMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.43, 0);
  driver.add(collar);

  [-0.29, 0.29].forEach((sx) => {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), suitMat);
    shoulder.position.set(sx, 0.37, -0.02);
    driver.add(shoulder);
  });

  // Slightly oversized expressive glossy helmet for cheerful readability from chase camera
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.34, 20, 16), helmetMat);
  helmet.position.set(0, 0.72, -0.02);
  helmet.castShadow = !isGhost;
  driver.add(helmet);

  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10, 0, Math.PI, 0.38, 0.75), visorMat);
  visor.rotation.y = Math.PI;
  visor.position.set(0, 0.72, -0.14);
  driver.add(visor);

  // Subtle curved white cartoon specular glint on goggles/visor
  const glintMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const glint = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.04), glintMat);
  glint.position.set(-0.08, 0.78, -0.35);
  glint.rotation.z = 0.25;
  driver.add(glint);

  // Character-specific helmet crest silhouette
  if (crestStyle === 'stripe') {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.52), accentMat);
    s.position.set(0, 0.92, 0.02);
    driver.add(s);
  } else if (crestStyle === 'fin') {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.44), accentMat);
    fin.position.set(0, 0.94, 0.08);
    fin.rotation.x = 0.22;
    driver.add(fin);
  } else if (crestStyle === 'horns') {
    [-0.18, 0.18].forEach((hx) => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.3, 8), accentMat);
      horn.position.set(hx, 0.93, -0.02);
      horn.rotation.z = hx > 0 ? -0.42 : 0.42;
      driver.add(horn);
    });
  } else if (crestStyle === 'wings') {
    [-0.28, 0.28].forEach((wx) => {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.34), accentMat);
      wing.position.set(wx, 0.78, 0.1);
      wing.rotation.z = wx > 0 ? 0.38 : -0.38;
      wing.rotation.y = wx > 0 ? -0.28 : 0.28;
      driver.add(wing);
    });
  }

  parent.add(driver);
}

export function buildCompositeKartRig(
  kartId: string,
  characterId: string,
  paint: PaintFinishDef,
  isGhost = false
): KartRig {
  const spec = getKartById(kartId);
  const char = getCharacterById(characterId);
  const root = new THREE.Group();
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  const hoverHeight = spec.hoverHeight ?? 0;
  if (hoverHeight > 0) {
    bodyTilt.position.y = hoverHeight;
  }

  const ghostOpts = isGhost ? { transparent: true, opacity: 0.36, depthWrite: false } : {};

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: paint.hex,
    metalness: isGhost ? 0.1 : Math.min(0.85, paint.metalness + 0.12),
    roughness: isGhost ? 0.25 : Math.max(0.1, paint.roughness - 0.06),
    clearcoat: isGhost ? 0.2 : 1.0,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.35,
    ...ghostOpts,
  });

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: paint.accentHex,
    metalness: 0.48,
    roughness: 0.2,
    clearcoat: 0.85,
    ...ghostOpts,
  });

  const chassisMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.78,
    roughness: 0.38,
    ...ghostOpts,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: '#181e28',
    bumpMap: getSharedTreadTex(),
    bumpScale: 0.045,
    metalness: 0.06,
    roughness: 0.84,
    ...ghostOpts,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    metalness: 0.96,
    roughness: 0.16,
    ...ghostOpts,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    metalness: 0.96,
    roughness: 0.2,
    ...ghostOpts,
  });

  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: isGhost ? '#67e8f9' : char.helmetHex,
    metalness: 0.15,
    roughness: 0.18,
    clearcoat: 1.0,
    ...ghostOpts,
  });

  const suitMat = new THREE.MeshStandardMaterial({
    color: isGhost ? '#38bdf8' : char.suitHex,
    metalness: 0.25,
    roughness: 0.48,
    ...ghostOpts,
  });

  const visorMat = new THREE.MeshStandardMaterial({
    color: isGhost ? '#e0f2fe' : char.visorHex,
    metalness: 0.9,
    roughness: 0.08,
    ...ghostOpts,
  });

  const tailLightMat = new THREE.MeshBasicMaterial({
    color: isGhost ? '#38bdf8' : '#ef4444',
    ...ghostOpts,
  });

  const headLightMat = new THREE.MeshBasicMaterial({
    color: '#fef9c3',
    ...ghostOpts,
  });

  const driftGlowMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0,
  });

  const bw = spec.bodyWidth;
  const nl = spec.noseLength;
  const wr = spec.wheelRadius;
  const frontWheels: THREE.Group[] = [];
  const allWheelMeshes: THREE.Mesh[] = [];

  // Contact shadow disc grounded flush under vehicle
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(2.55 * bw + 0.4, 3.25 * nl),
    new THREE.MeshBasicMaterial({
      map: getSharedShadowTex(),
      transparent: true,
      depthWrite: false,
      opacity: isGhost ? 0.12 : 0.65,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.04;
  root.add(shadowDisc);

  const mountWheel = (
    x: number,
    z: number,
    radius: number,
    width: number,
    isFront: boolean,
    parent: THREE.Object3D = root
  ) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, radius, z);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = !isGhost;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.03, 12), rimMat);
    rim.rotation.z = Math.PI / 2;
    tire.add(rim);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.06, radius * 1.04, width + 0.04), accentMat);
    tire.add(spoke);
    pivot.add(tire);
    parent.add(pivot);
    if (isFront) frontWheels.push(pivot);
    allWheelMeshes.push(tire);
  };

  // Exhaust flame template with additive bloom halo glow sprite!
  const flameMat = new THREE.MeshBasicMaterial({
    color: '#ffd166',
    transparent: true,
    opacity: 0.96,
  });
  const flameGlowMat = new THREE.SpriteMaterial({
    map: getSharedFlameGlowTex(),
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flameGeo = new THREE.ConeGeometry(0.22, 1.55, 10);
  const flameGlows: THREE.Sprite[] = [];
  const makePipeAndFlame = (ex: number, ey: number, ez: number) => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.135, 0.56, 14), chromeMat);
    pipe.rotation.x = Math.PI / 2 - 0.18;
    pipe.position.set(ex, ey, ez);
    bodyTilt.add(pipe);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.rotation.x = Math.PI / 2;
    flame.position.set(ex, ey + 0.06, ez + 0.88);
    flame.visible = false;
    bodyTilt.add(flame);

    const glow = new THREE.Sprite(flameGlowMat);
    glow.position.set(ex, ey + 0.08, ez + 0.85);
    glow.scale.set(1.65, 1.65, 1);
    glow.visible = false;
    bodyTilt.add(glow);
    flameGlows.push(glow);
    return flame;
  };

  let flameLeft!: THREE.Mesh;
  let flameRight!: THREE.Mesh;

  if (spec.category === 'moto') {
    // Slim superbike with 2 inline thick tires, sculpted fuel tank, handlebars & leaning rider
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.36, 1.9), chassisMat);
    spine.position.set(0, wr * 1.3, 0);
    spine.castShadow = !isGhost;
    bodyTilt.add(spine);

    const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.5, 1.15), bodyMat);
    fairing.position.set(0, wr * 1.65, -0.45);
    fairing.rotation.x = -0.22;
    fairing.castShadow = !isGhost;
    bodyTilt.add(fairing);

    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.28, 0.65), accentMat);
    tank.position.set(0, wr * 1.9, -0.15);
    bodyTilt.add(tank);

    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.96, 8), chromeMat);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, wr * 2.1, -0.58);
    bodyTilt.add(handlebar);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.72), bodyMat);
    tail.position.set(0, wr * 1.78, 0.76);
    tail.rotation.x = 0.25;
    bodyTilt.add(tail);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), headLightMat);
    hl.position.set(0, wr * 1.65, -1.04);
    bodyTilt.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.08), tailLightMat);
    tl.position.set(0, wr * 1.82, 1.14);
    bodyTilt.add(tl);

    const neon = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.05, 1.1), driftGlowMat);
    neon.position.set(0, wr * 0.95, 0);
    bodyTilt.add(neon);

    flameLeft = makePipeAndFlame(-0.24, wr * 1.12, 0.88);
    flameRight = makePipeAndFlame(0.24, wr * 1.12, 0.88);

    addDriverWithCharacter(
      bodyTilt,
      wr * 1.8,
      0.16,
      helmetMat,
      suitMat,
      visorMat,
      accentMat,
      char.crestStyle,
      isGhost,
      -0.32
    );

    // Inline front & rear wheels inside bodyTilt so the bike wheels lean with the rider!
    mountWheel(0, -0.96 * nl, wr * 0.96, 0.34, true, bodyTilt);
    mountWheel(0, 0.92, wr * 1.08, 0.44, false, bodyTilt);
  } else if (spec.category === 'buggy') {
    // Wide off-road desert buggy with chunky knobby tires, tubular roll cage & roof lights
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.48 * bw, 0.22, 2.25), chassisMat);
    floor.position.set(0, wr * 1.08, 0);
    floor.castShadow = !isGhost;
    bodyTilt.add(floor);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.06 * bw, 0.3, 1.02), bodyMat);
    hood.position.set(0, wr * 1.38, -0.62);
    hood.rotation.x = 0.12;
    hood.castShadow = !isGhost;
    bodyTilt.add(hood);

    const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(1.18 * bw, 0.42, 0.8), bodyMat);
    rearDeck.position.set(0, wr * 1.38, 0.72);
    bodyTilt.add(rearDeck);

    // Full tubular roll cage
    [-0.56, 0.56].forEach((cx) => {
      const aPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.0, 8), chromeMat);
      aPillar.position.set(cx, wr * 1.82, -0.35);
      aPillar.rotation.x = 0.42;
      bodyTilt.add(aPillar);

      const cPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.05, 8), chromeMat);
      cPillar.position.set(cx, wr * 1.85, 0.65);
      cPillar.rotation.x = -0.35;
      bodyTilt.add(cPillar);

      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.02, 8), accentMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(cx, wr * 2.24, 0.16);
      bodyTilt.add(rail);
    });
    const roofBar = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 0.2), chassisMat);
    roofBar.position.set(0, wr * 2.26, -0.18);
    bodyTilt.add(roofBar);
    [-0.36, 0, 0.36].forEach((lx) => {
      const spot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.1), headLightMat);
      spot.position.set(lx, wr * 2.34, -0.26);
      bodyTilt.add(spot);
    });

    // Spare wheel mounted on back
    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.22, 12), tireMat);
    spare.rotation.x = Math.PI / 2 - 0.35;
    spare.position.set(0, wr * 1.56, 1.18);
    bodyTilt.add(spare);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.9 * bw, 0.1, 0.08), tailLightMat);
    tl.position.set(0, wr * 1.38, 1.14);
    bodyTilt.add(tl);

    [-0.78 * bw, 0.78 * bw].forEach((sx) => {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 1.1), driftGlowMat);
      strip.position.set(sx, wr * 0.96, 0.02);
      bodyTilt.add(strip);
    });

    flameLeft = makePipeAndFlame(-0.34, wr * 1.24, 1.14);
    flameRight = makePipeAndFlame(0.34, wr * 1.24, 1.14);

    addDriverWithCharacter(
      bodyTilt,
      wr * 1.22,
      0.06,
      helmetMat,
      suitMat,
      visorMat,
      accentMat,
      char.crestStyle,
      isGhost
    );

    mountWheel(-0.96 * bw, -0.82 * nl, wr, 0.42, true);
    mountWheel(0.96 * bw, -0.82 * nl, wr, 0.42, true);
    mountWheel(-1.02 * bw, 0.82, wr * 1.12, 0.48, false);
    mountWheel(1.02 * bw, 0.82, wr * 1.12, 0.48, false);
  } else if (spec.category === 'quad') {
    // Heavy chunky ATV quad with massive wide tires, broad front bumper & twin rear fenders
    const block = new THREE.Mesh(new THREE.BoxGeometry(1.18 * bw, 0.48, 2.05), bodyMat);
    block.position.set(0, wr * 1.36, 0);
    block.castShadow = !isGhost;
    bodyTilt.add(block);

    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.24, 1.1), chassisMat);
    saddle.position.set(0, wr * 1.66, 0.25);
    bodyTilt.add(saddle);

    const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.66 * bw, 0.16, 0.26), chromeMat);
    bumper.position.set(0, wr * 1.1, -1.16);
    bodyTilt.add(bumper);

    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.1, 8), chromeMat);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, wr * 1.98, -0.45);
    bodyTilt.add(handlebar);

    [-0.45 * bw, 0.45 * bw].forEach((hx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), headLightMat);
      hl.position.set(hx, wr * 1.46, -1.04);
      bodyTilt.add(hl);
    });
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.84 * bw, 0.12, 0.08), tailLightMat);
    tl.position.set(0, wr * 1.46, 1.06);
    bodyTilt.add(tl);

    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.06 * bw, 0.08, 0.48), accentMat);
    rack.position.set(0, wr * 1.66, 0.85);
    bodyTilt.add(rack);

    [-0.7 * bw, 0.7 * bw].forEach((sx) => {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 1.25), driftGlowMat);
      strip.position.set(sx, wr * 1.12, 0.02);
      bodyTilt.add(strip);
    });

    flameLeft = makePipeAndFlame(-0.36, wr * 1.32, 1.08);
    flameRight = makePipeAndFlame(0.36, wr * 1.32, 1.08);

    addDriverWithCharacter(
      bodyTilt,
      wr * 1.68,
      0.16,
      helmetMat,
      suitMat,
      visorMat,
      accentMat,
      char.crestStyle,
      isGhost,
      -0.14
    );

    mountWheel(-0.98 * bw, -0.78 * nl, wr, 0.56, true);
    mountWheel(0.98 * bw, -0.78 * nl, wr, 0.56, true);
    mountWheel(-1.02 * bw, 0.78, wr * 1.08, 0.62, false);
    mountWheel(1.02 * bw, 0.78, wr * 1.08, 0.62, false);
  } else if (spec.category === 'hover') {
    // Sleek wheel-less sci-fi hovercraft with glowing repulsor skirt & twin turbine ducts
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(1.92 * bw, 0.24, 2.7), chassisMat);
    skirt.position.set(0, 0.26, 0);
    skirt.castShadow = !isGhost;
    bodyTilt.add(skirt);

    const glowSkirt = new THREE.Mesh(new THREE.BoxGeometry(1.96 * bw, 0.08, 2.74), driftGlowMat);
    glowSkirt.position.set(0, 0.14, 0);
    bodyTilt.add(glowSkirt);

    // Subtle permanent cyan under-glow pad
    const baseGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8 * bw, 2.45),
      new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.42 })
    );
    baseGlow.rotation.x = Math.PI / 2;
    baseGlow.position.y = 0.08;
    bodyTilt.add(baseGlow);

    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.42 * bw, 0.36, 2.35), bodyMat);
    hull.position.set(0, 0.52, -0.04);
    hull.castShadow = !isGhost;
    bodyTilt.add(hull);

    const noseTip = new THREE.Mesh(new THREE.ConeGeometry(0.75 * bw, 0.85, 4), bodyMat);
    noseTip.rotation.x = -Math.PI / 2;
    noseTip.rotation.z = Math.PI / 4;
    noseTip.position.set(0, 0.48, -1.45);
    bodyTilt.add(noseTip);

    // Twin turbine ring ducts at rear
    [-0.58 * bw, 0.58 * bw].forEach((tx) => {
      const duct = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.09, 10, 18), accentMat);
      duct.position.set(tx, 0.72, 1.08);
      bodyTilt.add(duct);

      const core = new THREE.Mesh(
        new THREE.CircleGeometry(0.26, 12),
        new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide })
      );
      core.position.set(tx, 0.72, 1.12);
      bodyTilt.add(core);
    });

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.9 * bw, 0.1, 0.08), headLightMat);
    hl.position.set(0, 0.52, -1.24);
    bodyTilt.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(1.1 * bw, 0.1, 0.08), tailLightMat);
    tl.position.set(0, 0.54, 1.16);
    bodyTilt.add(tl);

    flameLeft = makePipeAndFlame(-0.58 * bw, 0.68, 1.24);
    flameRight = makePipeAndFlame(0.58 * bw, 0.68, 1.24);

    addDriverWithCharacter(
      bodyTilt,
      0.66,
      -0.02,
      helmetMat,
      suitMat,
      visorMat,
      accentMat,
      char.crestStyle,
      isGhost
    );
  } else {
    // 'kart' and 'bolide' (Bolide has elongated F1 nose, wider wings, double-plane spoiler)
    const isBolide = spec.category === 'bolide';
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.52 * bw, 0.18, isBolide ? 2.72 : 2.35), chassisMat);
    floor.position.set(0, wr * 0.95, 0);
    floor.castShadow = !isGhost;
    floor.receiveShadow = !isGhost;
    bodyTilt.add(floor);

    const noseShape = new THREE.Shape();
    noseShape.moveTo(-0.56 * bw, -0.14);
    noseShape.lineTo(0.56 * bw, -0.14);
    noseShape.lineTo(0.4 * bw, 0.2);
    noseShape.lineTo(-0.4 * bw, 0.2);
    noseShape.closePath();

    const noseGeo = new THREE.ExtrudeGeometry(noseShape, {
      depth: 1.54 * nl,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.07,
      bevelSegments: 2,
    });
    const nose = new THREE.Mesh(noseGeo, bodyMat);
    nose.rotation.x = Math.PI / 2 - 0.06;
    nose.position.set(0, wr * 0.95 + 0.34, -1.08 * nl);
    nose.castShadow = !isGhost;
    bodyTilt.add(nose);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.28 * bw, 0.04, 1.5 * nl), accentMat);
    stripe.position.set(0, wr * 0.95 + 0.56, -0.34 * nl);
    stripe.rotation.x = 0.06;
    bodyTilt.add(stripe);

    const frontWingW = isBolide ? 2.02 * bw : 1.76 * bw;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(frontWingW, 0.11, 0.4), bodyMat);
    wing.position.set(0, wr * 0.9, -1.24 * nl);
    wing.castShadow = !isGhost;
    bodyTilt.add(wing);

    [-frontWingW * 0.5, frontWingW * 0.5].forEach((ex) => {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.3, 0.48), accentMat);
      plate.position.set(ex, wr * 1.0, -1.22 * nl);
      bodyTilt.add(plate);
    });

    [-0.78 * bw, 0.78 * bw].forEach((sx) => {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.28, isBolide ? 1.48 : 1.24), bodyMat);
      pod.position.set(sx, wr * 1.0 + 0.12, 0.04);
      pod.castShadow = !isGhost;
      bodyTilt.add(pod);

      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.08), chassisMat);
      intake.position.set(sx, wr * 1.0 + 0.12, isBolide ? -0.7 : -0.58);
      bodyTilt.add(intake);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 1.1), driftGlowMat);
      strip.position.set(sx + (sx > 0 ? 0.14 : -0.14), wr * 0.82, 0.06);
      bodyTilt.add(strip);
    });

    [-0.36 * bw, 0.36 * bw].forEach((hx) => {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.08), headLightMat);
      hl.position.set(hx, wr * 1.0 + 0.26, -1.06 * nl);
      bodyTilt.add(hl);
    });
    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(0.95 * bw, 0.09, 0.08), tailLightMat);
    tailBar.position.set(0, wr * 1.0 + 0.24, isBolide ? 1.32 : 1.18);
    bodyTilt.add(tailBar);

    const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.16), chassisMat);
    seatBack.position.set(0, wr * 1.0 + 0.42, 0.36);
    seatBack.rotation.x = -0.18;
    bodyTilt.add(seatBack);

    const rollArch = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.055, 8, 16, Math.PI), chromeMat);
    rollArch.position.set(0, wr * 1.0 + 0.72, 0.44);
    rollArch.rotation.x = -0.12;
    bodyTilt.add(rollArch);

    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.92 * bw, 0.36, isBolide ? 0.8 : 0.62), chassisMat);
    cowl.position.set(0, wr * 1.0 + 0.28, isBolide ? 0.92 : 0.82);
    bodyTilt.add(cowl);

    const spScale = spec.spoilerScale;
    const spZ = isBolide ? 1.24 : 1.1;
    [-0.56 * bw, 0.56 * bw].forEach((sx) => {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.22), chassisMat);
      strut.position.set(sx, wr * 1.0 + 0.56, spZ - 0.08);
      strut.rotation.x = 0.16;
      bodyTilt.add(strut);
    });
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.62 * bw * spScale, 0.1, 0.38), bodyMat);
    spoiler.position.set(0, wr * 1.0 + 0.86, spZ);
    spoiler.rotation.x = -0.12;
    spoiler.castShadow = !isGhost;
    bodyTilt.add(spoiler);
    if (isBolide) {
      const upperFlap = new THREE.Mesh(new THREE.BoxGeometry(1.56 * bw * spScale, 0.07, 0.24), accentMat);
      upperFlap.position.set(0, wr * 1.0 + 1.02, spZ + 0.08);
      upperFlap.rotation.x = -0.24;
      bodyTilt.add(upperFlap);
    }

    [-0.81 * bw * spScale, 0.81 * bw * spScale].forEach((ex) => {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.36, 0.5), accentMat);
      ep.position.set(ex, wr * 1.0 + 0.88, spZ);
      bodyTilt.add(ep);
    });

    flameLeft = makePipeAndFlame(-0.32, wr * 1.0 + 0.34, spZ + 0.08);
    flameRight = makePipeAndFlame(0.32, wr * 1.0 + 0.34, spZ + 0.08);

    addDriverWithCharacter(
      bodyTilt,
      wr * 1.0 + 0.3,
      0.08,
      helmetMat,
      suitMat,
      visorMat,
      accentMat,
      char.crestStyle,
      isGhost
    );

    const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 6, 12), chassisMat);
    steeringWheel.position.set(0, wr * 1.0 + 0.62, -0.28);
    steeringWheel.rotation.x = 0.4;
    bodyTilt.add(steeringWheel);

    mountWheel(-0.92 * bw, -0.82 * nl, wr * 0.92, 0.28, true);
    mountWheel(0.92 * bw, -0.82 * nl, wr * 0.92, 0.28, true);
    mountWheel(-0.98 * bw, isBolide ? 0.94 : 0.78, wr * 1.12, 0.4, false);
    mountWheel(0.98 * bw, isBolide ? 0.94 : 0.78, wr * 1.12, 0.4, false);
  }

  // Energy Shield Dome
  const shieldDome = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.78 * Math.max(0.9, bw), 1),
    new THREE.MeshBasicMaterial({
      color: '#22d3ee',
      wireframe: true,
      transparent: true,
      opacity: 0.42,
    })
  );
  shieldDome.position.set(0, 0.92, 0);
  shieldDome.visible = false;
  root.add(shieldDome);

  // Coin Magnet Aura Ring
  const magnetRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.95 * Math.max(0.9, bw), 0.09, 8, 28),
    new THREE.MeshBasicMaterial({
      color: '#fbbf24',
      transparent: true,
      opacity: 0.85,
    })
  );
  magnetRing.rotation.x = Math.PI / 2;
  magnetRing.position.set(0, 0.42, 0);
  magnetRing.visible = false;
  root.add(magnetRing);

  // Malus / Curse Halo Ring above driver
  const curseRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.9, 0.1, 8, 20),
    new THREE.MeshBasicMaterial({
      color: '#a855f7',
      transparent: true,
      opacity: 0.88,
    })
  );
  curseRing.rotation.x = Math.PI / 2;
  curseRing.position.set(0, 2.25, 0);
  curseRing.visible = false;
  root.add(curseRing);

  // Automatic rear-guard trailing items (Mario Kart World style!)
  const rearBanana = new THREE.Group();
  for (let p = 0; p < 3; p++) {
    const ang = (p / 3) * Math.PI * 2;
    const flap = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.72, 6),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.32 })
    );
    flap.position.set(Math.cos(ang) * 0.28, 0.24, Math.sin(ang) * 0.28);
    flap.rotation.z = Math.cos(ang) * 0.85;
    flap.rotation.x = -Math.sin(ang) * 0.85;
    rearBanana.add(flap);
  }
  rearBanana.position.set(0, 0.35, 2.05);
  rearBanana.visible = false;
  root.add(rearBanana);

  const makeRearShell = (hex: string, stripeHex: string) => {
    const grp = new THREE.Group();
    const d = new THREE.Mesh(
      new THREE.SphereGeometry(0.56, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58),
      new THREE.MeshStandardMaterial({ color: hex, roughness: 0.24, metalness: 0.2 })
    );
    const r = new THREE.Mesh(
      new THREE.TorusGeometry(0.52, 0.12, 6, 12),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 })
    );
    r.rotation.x = Math.PI / 2;
    const st = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.36),
      new THREE.MeshBasicMaterial({ color: stripeHex, wireframe: true })
    );
    st.position.y = 0.28;
    grp.add(d, r, st);
    grp.position.set(0, 0.58, 2.1);
    grp.visible = false;
    root.add(grp);
    return grp;
  };
  const rearGreenShell = makeRearShell('#16a34a', '#4ade80');
  const rearRedShell = makeRearShell('#dc2626', '#fca5a5');

  // Translucent cyan ice cube when frozen by Ice Flower
  const iceCube = new THREE.Mesh(
    new THREE.BoxGeometry(2.5, 2.3, 3.0),
    new THREE.MeshStandardMaterial({
      color: '#67e8f9',
      emissive: '#0284c7',
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.55,
      roughness: 0.08,
      metalness: 0.15,
    })
  );
  iceCube.position.set(0, 1.15, 0);
  iceCube.visible = false;
  root.add(iceCube);

  // Bullet Bill torpedo shell wrapping kart during autopilot rocket
  const bulletShell = new THREE.Group();
  const bBody = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.05, 2.7, 14),
    new THREE.MeshStandardMaterial({ color: '#0f172a', metalness: 0.72, roughness: 0.25 })
  );
  bBody.rotation.x = Math.PI / 2;
  const bNose = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 14, 12),
    new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.78, roughness: 0.2 })
  );
  bNose.position.z = -1.35;
  const bEyeMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' });
  [-0.58, 0.58].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.18), bEyeMat);
    eye.position.set(ex, 0.28, -2.0);
    bulletShell.add(eye);
  });
  bulletShell.add(bBody, bNose);
  bulletShell.position.set(0, 1.15, 0);
  bulletShell.visible = false;
  root.add(bulletShell);

  // 3 glossy clearcoat floating Battle Mode balloons
  const balloonMeshes: THREE.Mesh[] = [];
  const balloonColors = [paint.hex, '#ffe600', '#00d2ff'];
  [-0.75, 0, 0.75].forEach((bx, idx) => {
    const bal = new THREE.Mesh(
      new THREE.SphereGeometry(0.38, 14, 12),
      new THREE.MeshPhysicalMaterial({
        color: balloonColors[idx],
        roughness: 0.12,
        metalness: 0.08,
        clearcoat: 1.0,
      })
    );
    bal.scale.set(0.95, 1.18, 0.95);
    bal.position.set(bx, 2.3 + (idx === 1 ? 0.24 : 0), 0.72);
    bal.visible = false;
    root.add(bal);
    balloonMeshes.push(bal);
  });

  return {
    root,
    bodyTilt,
    frontWheels,
    allWheelMeshes,
    flameLeft,
    flameRight,
    flameGlowLeft: flameGlows[0],
    flameGlowRight: flameGlows[1],
    shieldDome,
    magnetRing,
    curseRing,
    shadowDisc,
    driftGlowMat,
    tailLightMat,
    headLightMat,
    bodyMat,
    accentMat,
    category: spec.category,
    hoverHeight,
    rearBanana,
    rearGreenShell,
    rearRedShell,
    iceCube,
    bulletShell,
    balloonMeshes,
  };
}

export function buildCharacterPreviewRig(characterId: string): THREE.Group {
  const char = getCharacterById(characterId);
  const root = new THREE.Group();

  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: char.helmetHex,
    metalness: 0.15,
    roughness: 0.18,
    clearcoat: 1.0,
  });
  const suitMat = new THREE.MeshStandardMaterial({
    color: char.suitHex,
    metalness: 0.25,
    roughness: 0.44,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: char.visorHex,
    metalness: 0.9,
    roughness: 0.08,
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: char.suitHex,
    metalness: 0.42,
    roughness: 0.24,
    clearcoat: 0.85,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.2,
    roughness: 0.55,
  });

  // Standing legs & boots so the driver looks complete on the 360° turntable
  [-0.14, 0.14].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.28, 6, 10), suitMat);
    leg.position.set(lx, 0.34, 0);
    leg.castShadow = true;
    root.add(leg);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.14, 0.32), bootMat);
    boot.position.set(lx, 0.08, -0.04);
    root.add(boot);
  });

  // Expressive arms with gloves matching helmet tint
  [-0.36, 0.36].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.24, 6, 10), suitMat);
    arm.position.set(ax, 0.72, -0.02);
    arm.rotation.z = ax > 0 ? -0.35 : 0.35;
    root.add(arm);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), helmetMat);
    glove.position.set(ax > 0 ? ax + 0.09 : ax - 0.09, 0.56, -0.05);
    root.add(glove);
  });

  // Reuse the exact in-race upper torso, helmet, visor & crest silhouette
  addDriverWithCharacter(
    root,
    0.5,
    0,
    helmetMat,
    suitMat,
    visorMat,
    accentMat,
    char.crestStyle,
    false,
    0
  );

  // Subtle grounded contact shadow disc
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: getSharedShadowTex(),
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  root.add(shadow);

  return root;
}

