import * as THREE from 'three';
import { getCharacterById, getKartById } from './catalog';
import {
  createContactShadowTexture,
  createFlamePlumeTexture,
  createTireTreadTexture,
} from './textures';
import type { PaintFinishDef, VehicleCategory } from './types';

export interface KartRig {
  root: THREE.Group;
  bodyTilt: THREE.Group;
  frontWheels: THREE.Group[];
  allWheelMeshes: THREE.Object3D[];
  flameLeft: THREE.Group;
  flameRight: THREE.Group;
  flameGlowLeft: THREE.Sprite;
  flameGlowRight: THREE.Sprite;
  flameOuterMat: THREE.MeshBasicMaterial;
  flameCoreMat: THREE.MeshBasicMaterial;
  flameGlowMat: THREE.SpriteMaterial;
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
    sharedShadowTex.userData = { shared: true };
  }
  return sharedShadowTex;
}

function getSharedTreadTex(): THREE.CanvasTexture {
  if (!sharedTreadTex) {
    sharedTreadTex = createTireTreadTexture();
    sharedTreadTex.userData = { shared: true };
  }
  return sharedTreadTex;
}

function getSharedFlameGlowTex(): THREE.CanvasTexture {
  if (!sharedFlameGlowTex) {
    sharedFlameGlowTex = createFlamePlumeTexture();
    sharedFlameGlowTex.userData = { shared: true };
  }
  return sharedFlameGlowTex;
}

const CHARACTER_SKIN: Record<string, string> = {
  maya: '#f9d2b5',
  kael: '#f4c7a6',
  rex: '#d6a078',
  lina: '#fce0cb',
  soren: '#e8b893',
  nova: '#f1d4c6',
  brut: '#b87d56',
  zoe: '#f7ceb3',
};

const CHARACTER_IRIS: Record<string, string> = {
  maya: '#0284c7',
  kael: '#0ea5e9',
  rex: '#f59e0b',
  lina: '#e11d48',
  soren: '#059669',
  nova: '#8b5cf6',
  brut: '#dc2626',
  zoe: '#0d9488',
};

function addExpressiveFace(
  headGroup: THREE.Group,
  characterId: string,
  skinMat: THREE.MeshStandardMaterial,
  helmetMat: THREE.MeshPhysicalMaterial,
  visorMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  suitMat: THREE.MeshStandardMaterial,
  isGhost: boolean
): void {
  const skinCol = CHARACTER_SKIN[characterId] ?? '#f5cbb0';
  const irisCol = CHARACTER_IRIS[characterId] ?? '#0284c7';

  // Open-face sculpted head / cheek area facing -Z (forward)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.305, 20, 16), skinMat);
  head.position.set(0, 0.72, -0.02);
  head.scale.set(1.02, 0.98, 0.98);
  head.castShadow = !isGhost;
  headGroup.add(head);

  // Cute sculpted helmet shell wrapping back & top, framing the expressive face
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.335, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.62),
    helmetMat
  );
  shell.position.set(0, 0.74, 0.01);
  shell.rotation.x = 0.24;
  shell.castShadow = !isGhost;
  headGroup.add(shell);

  // Helmet brim / front rim trim
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.312, 0.045, 8, 22, Math.PI * 1.15), accentMat);
  rim.position.set(0, 0.82, -0.06);
  rim.rotation.x = Math.PI / 2 + 0.24;
  rim.rotation.z = Math.PI * 0.92;
  headGroup.add(rim);

  // Side ears / ear-pods
  [-0.295, 0.295].forEach((ex) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), skinMat);
    ear.position.set(ex, 0.68, -0.01);
    ear.scale.set(0.65, 1.0, 0.9);
    headGroup.add(ear);
  });

  if (!isGhost) {
    // Glossy Mario-Kart expressive eyes (sclera + colored iris + dark pupil + white catchlight!)
    const scleraMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.14, metalness: 0.05 });
    const irisMat = new THREE.MeshBasicMaterial({ color: irisCol });
    const pupilMat = new THREE.MeshBasicMaterial({ color: '#0f172a' });
    const glintMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const browMat = new THREE.MeshStandardMaterial({ color: '#3b2418', roughness: 0.7 });
    const blushMat = new THREE.MeshBasicMaterial({ color: '#ff8aa8', transparent: true, opacity: 0.45 });

    const useFullVisor = characterId === 'nova' || characterId === 'rex';

    if (useFullVisor) {
      // Sleek curved wrap-around glowing visor for tech/heavy pilots
      const visor = new THREE.Mesh(
        new THREE.SphereGeometry(0.318, 20, 12, Math.PI * 0.18, Math.PI * 0.64, Math.PI * 0.34, Math.PI * 0.26),
        visorMat
      );
      visor.rotation.y = Math.PI;
      visor.position.set(0, 0.73, -0.035);
      headGroup.add(visor);

      const glint = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.032, 0.02), glintMat);
      glint.position.set(-0.08, 0.76, -0.345);
      glint.rotation.z = 0.22;
      headGroup.add(glint);

      // Fierce glowing LED eye ticks behind/on visor for Nova & Rex
      [-0.1, 0.1].forEach((ex) => {
        const tick = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 0.03, 0.025),
          new THREE.MeshBasicMaterial({ color: characterId === 'nova' ? '#67e8f9' : '#fbbf24' })
        );
        tick.position.set(ex, 0.71, -0.345);
        tick.rotation.z = ex > 0 ? 0.16 : -0.16;
        headGroup.add(tick);
      });
    } else {
      [-0.108, 0.108].forEach((ex) => {
        const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), scleraMat);
        sclera.scale.set(0.86, 1.12, 0.52);
        sclera.position.set(ex, 0.71, -0.278);
        headGroup.add(sclera);

        const iris = new THREE.Mesh(new THREE.CircleGeometry(0.046, 12), irisMat);
        iris.position.set(ex, 0.708, -0.314);
        iris.rotation.y = Math.PI;
        headGroup.add(iris);

        const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.026, 10), pupilMat);
        pupil.position.set(ex, 0.708, -0.317);
        pupil.rotation.y = Math.PI;
        headGroup.add(pupil);

        const catchlight = new THREE.Mesh(new THREE.CircleGeometry(0.015, 8), glintMat);
        catchlight.position.set(ex - 0.016, 0.728, -0.32);
        catchlight.rotation.y = Math.PI;
        headGroup.add(catchlight);

        // Expressive eyebrows
        const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.07, 4, 6), browMat);
        brow.position.set(ex, 0.805, -0.285);
        brow.rotation.z = Math.PI / 2 + (ex > 0 ? 0.14 : -0.14);
        headGroup.add(brow);

        // Subtle rosy cheek blush
        const blush = new THREE.Mesh(new THREE.CircleGeometry(0.045, 10), blushMat);
        blush.position.set(ex * 1.45, 0.625, -0.255);
        blush.rotation.y = Math.PI + (ex > 0 ? -0.38 : 0.38);
        headGroup.add(blush);
      });
    }

    // Friendly rounded nose button
    const nose = new THREE.Mesh(
      new THREE.SphereGeometry(0.044, 10, 8),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(skinCol).offsetHSL(0, 0.04, -0.05), roughness: 0.55 })
    );
    nose.position.set(0, 0.648, -0.305);
    nose.scale.set(1.08, 0.85, 0.95);
    headGroup.add(nose);

    // Cheerful smiling mouth arc
    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.068, 0.014, 6, 12, Math.PI * 0.72),
      new THREE.MeshBasicMaterial({ color: '#7c2d12' })
    );
    smile.position.set(0, 0.6, -0.275);
    smile.rotation.z = Math.PI * 1.14;
    smile.rotation.x = 0.28;
    headGroup.add(smile);

    // Sporty racing goggles pushed up onto helmet forehead for Kael, Soren, Zoé
    if (characterId === 'kael' || characterId === 'soren' || characterId === 'zoe') {
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.322, 0.028, 6, 24), new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.6 }));
      strap.position.set(0, 0.84, 0.01);
      strap.rotation.x = Math.PI / 2 + 0.26;
      headGroup.add(strap);

      [-0.125, 0.125].forEach((gx) => {
        const frame = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.022, 8, 16), accentMat);
        frame.position.set(gx, 0.86, -0.27);
        frame.rotation.x = -0.36;
        frame.rotation.y = gx > 0 ? -0.22 : 0.22;
        headGroup.add(frame);

        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.082, 14), visorMat);
        lens.position.set(gx, 0.86, -0.282);
        lens.rotation.x = 0.36;
        lens.rotation.y = Math.PI + (gx > 0 ? -0.22 : 0.22);
        headGroup.add(lens);
      });
    }
  }

  // Distinct signature headgear silhouettes visible even from the rear chase camera!
  if (characterId === 'maya') {
    // Sleek racing cap crest + flowing golden ponytail & twin aero tabs
    const capPeak = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.045, 16, 1, false, Math.PI * 0.65, Math.PI * 0.7), accentMat);
    capPeak.position.set(0, 0.85, -0.14);
    capPeak.rotation.x = 0.16;
    headGroup.add(capPeak);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.48), accentMat);
    stripe.position.set(0, 0.99, 0.06);
    stripe.rotation.x = 0.18;
    headGroup.add(stripe);

    const ponytail = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.28, 8, 10), new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.55 }));
    ponytail.position.set(0, 0.72, 0.36);
    ponytail.rotation.x = -0.78;
    headGroup.add(ponytail);
  } else if (characterId === 'kael') {
    // Swept shark-fin drift crest + racing tail ribbon
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.36, 4), accentMat);
    fin.scale.set(0.38, 1, 1.85);
    fin.position.set(0, 1.03, 0.06);
    fin.rotation.x = -0.35;
    headGroup.add(fin);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.36), visorMat);
    tail.position.set(0, 0.62, 0.36);
    tail.rotation.x = 0.35;
    headGroup.add(tail);
  } else if (characterId === 'rex') {
    // Curved heavy bull horns + armored jaw collar
    [-0.22, 0.22].forEach((hx) => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.38, 10), new THREE.MeshStandardMaterial({ color: '#fde68a', roughness: 0.28 }));
      horn.position.set(hx, 0.98, -0.02);
      horn.rotation.z = hx > 0 ? -0.68 : 0.68;
      horn.rotation.x = -0.18;
      headGroup.add(horn);
    });
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.26), new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.35 }));
    jaw.position.set(0, 0.54, -0.2);
    headGroup.add(jaw);
  } else if (characterId === 'lina') {
    // Cute swept aero wings + fluttering crimson scarf tail behind helmet!
    [-0.29, 0.29].forEach((wx) => {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.22, 6, 10), accentMat);
      ear.position.set(wx, 0.96, 0.05);
      ear.rotation.z = wx > 0 ? -0.52 : 0.52;
      ear.rotation.x = -0.32;
      headGroup.add(ear);
    });
    const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.045, 0.44), suitMat);
    scarf.position.set(0.06, 0.52, 0.36);
    scarf.rotation.set(0.32, 0.18, 0);
    headGroup.add(scarf);
  } else if (characterId === 'soren') {
    // Explorer wide-brimmed pith/ranger band + compass badge on front
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.04, 22), suitMat);
    brim.position.set(0, 0.87, 0.02);
    brim.rotation.x = 0.08;
    headGroup.add(brim);

    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.03, 12), new THREE.MeshStandardMaterial({ color: '#fbbf24', metalness: 0.8, roughness: 0.2 }));
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, 0.94, -0.28);
    headGroup.add(badge);

    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 0.16), new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.72 }));
    pack.position.set(0, 0.28, 0.26);
    headGroup.add(pack);
  } else if (characterId === 'nova') {
    // Twin futuristic glowing cyan antennae + sleek rear aero halo
    [-0.22, 0.22].forEach((ax) => {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.32, 8), new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.85, roughness: 0.2 }));
      stalk.position.set(ax, 1.0, 0.04);
      stalk.rotation.z = ax > 0 ? -0.32 : 0.32;
      headGroup.add(stalk);

      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), new THREE.MeshBasicMaterial({ color: '#67e8f9' }));
      tip.position.set(ax > 0 ? ax + 0.05 : ax - 0.05, 1.15, 0.04);
      headGroup.add(tip);
    });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.022, 8, 22), new THREE.MeshBasicMaterial({ color: '#a855f7' }));
    halo.position.set(0, 0.78, 0.24);
    halo.rotation.x = Math.PI / 2 - 0.4;
    headGroup.add(halo);
  } else if (characterId === 'brut') {
    // Heavy industrial mohawk crest + oversized armor shoulder pads
    [-0.12, 0, 0.12].forEach((cz) => {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), accentMat);
      spike.position.set(0, 1.03, cz);
      headGroup.add(spike);
    });
    [-0.34, 0.34].forEach((sx) => {
      const pad = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.7, roughness: 0.35 }));
      pad.position.set(sx, 0.4, 0);
      pad.scale.set(1.15, 0.8, 1.2);
      headGroup.add(pad);
    });
  } else {
    // Zoé: chunky sporty glowing headphones + twin lightning wing fins!
    [-0.32, 0.32].forEach((hx) => {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.075, 16), accentMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(hx, 0.72, 0.02);
      headGroup.add(cup);

      const led = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.015, 6, 16), new THREE.MeshBasicMaterial({ color: '#f472b6' }));
      led.rotation.y = Math.PI / 2;
      led.position.set(hx > 0 ? hx + 0.04 : hx - 0.04, 0.72, 0.02);
      headGroup.add(led);
    });
  }
}

function addDriverWithCharacter(
  parent: THREE.Group,
  seatY: number,
  seatZ: number,
  characterId: string,
  helmetMat: THREE.MeshPhysicalMaterial,
  suitMat: THREE.MeshStandardMaterial,
  visorMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  isGhost: boolean,
  leanForward = 0,
  withDrivingArms = true
): void {
  const driver = new THREE.Group();
  driver.position.set(0, seatY, seatZ);
  driver.rotation.x = leanForward;

  const skinMat = new THREE.MeshStandardMaterial({
    color: isGhost ? '#bae6fd' : (CHARACTER_SKIN[characterId] ?? '#f5cbb0'),
    roughness: 0.62,
    metalness: 0.02,
    ...(isGhost ? { transparent: true, opacity: 0.36, depthWrite: false } : {}),
  });

  // Sculpted plump racing jacket torso with belt & flush racing chest emblem
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.245, 0.24, 10, 14), suitMat);
  torso.position.set(0, 0.26, 0);
  torso.castShadow = !isGhost;
  driver.add(torso);

  // Subtle curved chest stripe & golden collar trim flush against torso
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.42, ...(isGhost ? { transparent: true, opacity: 0.35 } : {}) });
  [-0.075, 0.075].forEach((sx) => {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.29, 8), stripeMat);
    st.position.set(sx, 0.27, -0.228);
    driver.add(st);
  });
  const backZip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.26, 0.04), stripeMat);
  backZip.position.set(0, 0.27, 0.232);
  driver.add(backZip);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.252, 0.252, 0.07, 16), new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.45 }));
  belt.position.set(0, 0.14, 0);
  driver.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.045), new THREE.MeshStandardMaterial({ color: '#fbbf24', metalness: 0.85, roughness: 0.2 }));
  buckle.position.set(0, 0.14, -0.242);
  driver.add(buckle);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.058, 8, 18), accentMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.44, 0);
  driver.add(collar);

  [-0.285, 0.285].forEach((sx) => {
    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.118, 12, 10), suitMat);
    shoulder.position.set(sx, 0.38, -0.02);
    driver.add(shoulder);
  });

  if (withDrivingArms) {
    // Articulated driving arms reaching toward steering wheel / handlebars!
    [-0.29, 0.29].forEach((ax) => {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.24, 6, 10), suitMat);
      arm.position.set(ax * 0.92, 0.33, -0.18);
      arm.rotation.x = Math.PI * 0.36;
      arm.rotation.z = ax > 0 ? 0.34 : -0.34;
      driver.add(arm);

      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), helmetMat);
      glove.position.set(ax * 0.62, 0.32, -0.34);
      driver.add(glove);
    });
  }

  addExpressiveFace(driver, characterId, skinMat, helmetMat, visorMat, accentMat, suitMat, isGhost);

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
    metalness: isGhost ? 0.1 : Math.min(0.65, paint.metalness),
    roughness: isGhost ? 0.25 : Math.max(0.16, paint.roughness),
    clearcoat: isGhost ? 0.2 : 0.92,
    clearcoatRoughness: 0.12,
    envMapIntensity: 0.92,
    ...ghostOpts,
  });

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: paint.accentHex,
    metalness: 0.45,
    roughness: 0.2,
    clearcoat: 0.9,
    envMapIntensity: 1.25,
    ...ghostOpts,
  });

  const chassisMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.72,
    roughness: 0.36,
    ...ghostOpts,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: '#171c24',
    bumpMap: getSharedTreadTex(),
    bumpScale: 0.05,
    metalness: 0.08,
    roughness: 0.82,
    ...ghostOpts,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: '#f1f5f9',
    metalness: 0.94,
    roughness: 0.14,
    envMapIntensity: 1.6,
    ...ghostOpts,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    metalness: 0.96,
    roughness: 0.12,
    envMapIntensity: 1.8,
    ...ghostOpts,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0f172a',
    metalness: 0.2,
    roughness: 0.06,
    clearcoat: 1.0,
    transparent: true,
    opacity: isGhost ? 0.25 : 0.72,
  });

  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: isGhost ? '#67e8f9' : char.helmetHex,
    metalness: 0.16,
    roughness: 0.16,
    clearcoat: 1.0,
    envMapIntensity: 1.3,
    ...ghostOpts,
  });

  const suitMat = new THREE.MeshStandardMaterial({
    color: isGhost ? '#38bdf8' : char.suitHex,
    metalness: 0.2,
    roughness: 0.44,
    ...ghostOpts,
  });

  const visorMat = new THREE.MeshPhysicalMaterial({
    color: isGhost ? '#e0f2fe' : char.visorHex,
    metalness: 0.88,
    roughness: 0.06,
    clearcoat: 1.0,
    ...ghostOpts,
  });

  const tailLightMat = new THREE.MeshBasicMaterial({
    color: isGhost ? '#38bdf8' : '#ff2e4c',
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
  const allWheelMeshes: THREE.Object3D[] = [];

  // Grounded soft contact shadow under vehicle
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6 * bw + 0.45, 3.3 * nl),
    new THREE.MeshBasicMaterial({
      map: getSharedShadowTex(),
      transparent: true,
      depthWrite: false,
      opacity: isGhost ? 0.12 : 0.72,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.04;
  root.add(shadowDisc);

  // Sculpted 5-spoke star alloy wheel with rounded torus tire shoulder & lug hub!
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
    const spinGroup = new THREE.Group();

    // Grooved dark rubber tread cylinder
    const tread = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width * 0.88, 22), tireMat);
    tread.rotation.z = Math.PI / 2;
    tread.castShadow = !isGhost;
    spinGroup.add(tread);

    // Rounded rubber tire sidewalls (both sides so tires look plump & arcade-grade!)
    const tubeR = radius * 0.22;
    const torusR = radius - tubeR * 0.92;
    [-width * 0.34, width * 0.34].forEach((sx) => {
      const shoulder = new THREE.Mesh(new THREE.TorusGeometry(torusR, tubeR, 10, 22), tireMat);
      shoulder.rotation.y = Math.PI / 2;
      shoulder.position.x = sx;
      spinGroup.add(shoulder);
    });

    // Recessed metallic rim barrel & painted outer trim ring
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.6, radius * 0.6, width * 0.72, 18), chassisMat);
    dish.rotation.z = Math.PI / 2;
    spinGroup.add(dish);

    [-1, 1].forEach((side) => {
      const sideX = side * (width * 0.44);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.56, radius * 0.055, 8, 20), accentMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.x = sideX;
      spinGroup.add(lip);

      // 5 crisp metallic alloy spokes radiating from hub
      for (let sp = 0; sp < 5; sp++) {
        const ang = (sp / 5) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.045, radius * 0.46, radius * 0.14), rimMat);
        spoke.position.set(sideX * 0.94, Math.cos(ang) * radius * 0.28, Math.sin(ang) * radius * 0.28);
        spoke.rotation.x = -ang;
        spinGroup.add(spoke);
      }

      // Chrome center hub cap & lug nut
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.18, radius * 0.21, 0.08, 14), chromeMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.x = sideX;
      spinGroup.add(hub);
    });

    pivot.add(spinGroup);
    parent.add(pivot);
    if (isFront) frontWheels.push(pivot);
    allWheelMeshes.push(spinGroup);
  };

  // Multi-layered translucent organic boost flame system (NO stiff opaque yellow cones!)
  const flameOuterMat = new THREE.MeshBasicMaterial({
    color: '#ff7b00',
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flameCoreMat = new THREE.MeshBasicMaterial({
    color: '#fff8d6',
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const flameGlowMat = new THREE.SpriteMaterial({
    map: getSharedFlameGlowTex(),
    color: '#ffaa33',
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  // Tapered soft flame geometry made via LatheGeometry (teardrop plume, not sharp cone!)
  const plumePts = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(0.24, 0.18),
    new THREE.Vector2(0.22, 0.48),
    new THREE.Vector2(0.14, 0.88),
    new THREE.Vector2(0.05, 1.28),
    new THREE.Vector2(0.001, 1.48),
  ];
  const outerPlumeGeo = new THREE.LatheGeometry(plumePts, 12);
  const innerPlumeGeo = outerPlumeGeo.clone();
  innerPlumeGeo.scale(0.56, 0.72, 0.56);

  const flameGlows: THREE.Sprite[] = [];
  const makePipeAndFlame = (ex: number, ey: number, ez: number) => {
    // Flared chrome exhaust muffler pipe with dark recessed inner nozzle
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.1, 0.58, 14), chromeMat);
    pipe.rotation.x = Math.PI / 2 - 0.18;
    pipe.position.set(ex, ey, ez);
    bodyTilt.add(pipe);

    const flange = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.025, 8, 14), chassisMat);
    flange.position.set(ex, ey + 0.05, ez + 0.27);
    flange.rotation.x = -0.18;
    bodyTilt.add(flange);

    const nozzle = new THREE.Mesh(
      new THREE.CircleGeometry(0.1, 12),
      new THREE.MeshBasicMaterial({ color: '#0f172a', side: THREE.DoubleSide })
    );
    nozzle.position.set(ex, ey + 0.052, ez + 0.275);
    nozzle.rotation.x = -0.18;
    bodyTilt.add(nozzle);

    // Multi-layered flame group extending smoothly out the exhaust
    const flameGroup = new THREE.Group();
    flameGroup.position.set(ex, ey + 0.05, ez + 0.26);
    flameGroup.rotation.x = Math.PI / 2 - 0.16;
    flameGroup.visible = false;

    const outer = new THREE.Mesh(outerPlumeGeo, flameOuterMat);
    const core = new THREE.Mesh(innerPlumeGeo, flameCoreMat);
    flameGroup.add(outer, core);
    bodyTilt.add(flameGroup);

    const glow = new THREE.Sprite(flameGlowMat);
    glow.position.set(ex, ey + 0.12, ez + 0.72);
    glow.scale.set(1.5, 1.5, 1);
    glow.visible = false;
    bodyTilt.add(glow);
    flameGlows.push(glow);
    return flameGroup;
  };

  let flameLeft!: THREE.Group;
  let flameRight!: THREE.Group;

  if (spec.category === 'moto') {
    const spine = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.35, 8, 12), chassisMat);
    spine.rotation.x = Math.PI / 2;
    spine.position.set(0, wr * 1.28, 0.02);
    spine.castShadow = !isGhost;
    bodyTilt.add(spine);

    // Sculpted aerodynamic fairing nose with rounded wind-screen
    const fairing = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 14), bodyMat);
    fairing.scale.set(0.84, 0.92, 1.65);
    fairing.position.set(0, wr * 1.66, -0.46);
    fairing.rotation.x = -0.16;
    fairing.castShadow = !isGhost;
    bodyTilt.add(fairing);

    const screen = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), glassMat);
    screen.scale.set(0.76, 0.75, 1.25);
    screen.position.set(0, wr * 2.02, -0.52);
    screen.rotation.x = -0.35;
    bodyTilt.add(screen);

    const tank = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 12), accentMat);
    tank.scale.set(0.92, 0.65, 1.4);
    tank.position.set(0, wr * 1.94, -0.05);
    bodyTilt.add(tank);

    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 1.0, 10), chromeMat);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, wr * 2.1, -0.54);
    bodyTilt.add(handlebar);

    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 0.56, 8, 12), bodyMat);
    tail.rotation.x = Math.PI / 2 + 0.25;
    tail.position.set(0, wr * 1.78, 0.78);
    bodyTilt.add(tail);

    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), headLightMat);
    hl.scale.set(1.1, 0.75, 0.4);
    hl.position.set(0, wr * 1.68, -1.08);
    bodyTilt.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.09, 0.08), tailLightMat);
    tl.position.set(0, wr * 1.88, 1.12);
    bodyTilt.add(tl);

    const neon = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 1.1), driftGlowMat);
    neon.position.set(0, wr * 0.95, 0);
    bodyTilt.add(neon);

    flameLeft = makePipeAndFlame(-0.26, wr * 1.24, 0.88);
    flameRight = makePipeAndFlame(0.26, wr * 1.24, 0.88);

    addDriverWithCharacter(
      bodyTilt,
      wr * 1.84,
      0.16,
      characterId,
      helmetMat,
      suitMat,
      visorMat,
      accentMat,
      isGhost,
      -0.34,
      true
    );

    mountWheel(0, -0.96 * nl, wr * 0.96, 0.36, true, bodyTilt);
    mountWheel(0, 0.92, wr * 1.08, 0.48, false, bodyTilt);
  } else if (spec.category === 'buggy') {
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.48 * bw, 0.22, 2.25), chassisMat);
    floor.position.set(0, wr * 1.08, 0);
    floor.castShadow = !isGhost;
    bodyTilt.add(floor);

    const hoodShape = new THREE.Shape();
    hoodShape.moveTo(-0.56 * bw, -0.14);
    hoodShape.lineTo(0.56 * bw, -0.14);
    hoodShape.lineTo(0.42 * bw, 0.18);
    hoodShape.lineTo(-0.42 * bw, 0.18);
    hoodShape.closePath();
    const hood = new THREE.Mesh(
      new THREE.ExtrudeGeometry(hoodShape, { depth: 1.05, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 3 }),
      bodyMat
    );
    hood.rotation.x = Math.PI / 2 - 0.12;
    hood.position.set(0, wr * 1.48, -1.04);
    hood.castShadow = !isGhost;
    bodyTilt.add(hood);

    const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(1.18 * bw, 0.42, 0.84), bodyMat);
    rearDeck.position.set(0, wr * 1.38, 0.72);
    bodyTilt.add(rearDeck);

    // Tubular desert roll cage + coil suspension struts
    [-0.56, 0.56].forEach((cx) => {
      const aPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.04, 10), chromeMat);
      aPillar.position.set(cx, wr * 1.82, -0.35);
      aPillar.rotation.x = 0.42;
      bodyTilt.add(aPillar);

      const cPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.08, 10), chromeMat);
      cPillar.position.set(cx, wr * 1.85, 0.65);
      cPillar.rotation.x = -0.35;
      bodyTilt.add(cPillar);

      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 1.04, 10), accentMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(cx, wr * 2.26, 0.16);
      bodyTilt.add(rail);

      // Visible suspension arm & spring coil connecting hub to chassis
      const spring = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.42, 8), accentMat);
      spring.position.set(cx * 1.25, wr * 1.1, 0.78);
      spring.rotation.z = cx > 0 ? 0.35 : -0.35;
      bodyTilt.add(spring);
    });
    const roofBar = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.1, 0.2), chassisMat);
    roofBar.position.set(0, wr * 2.26, -0.18);
    bodyTilt.add(roofBar);
    [-0.36, 0, 0.36].forEach((lx) => {
      const spot = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 12), headLightMat);
      spot.rotation.x = Math.PI / 2;
      spot.position.set(lx, wr * 2.34, -0.26);
      bodyTilt.add(spot);
    });

    // Spare wheel mounted on back
    const spare = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.13, 10, 18), tireMat);
    spare.rotation.x = -0.35;
    spare.position.set(0, wr * 1.62, 1.2);
    bodyTilt.add(spare);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.9 * bw, 0.1, 0.08), tailLightMat);
    tl.position.set(0, wr * 1.38, 1.15);
    bodyTilt.add(tl);

    [-0.78 * bw, 0.78 * bw].forEach((sx) => {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 1.1), driftGlowMat);
      strip.position.set(sx, wr * 0.96, 0.02);
      bodyTilt.add(strip);
    });

    flameLeft = makePipeAndFlame(-0.36, wr * 1.26, 1.12);
    flameRight = makePipeAndFlame(0.36, wr * 1.26, 1.12);

    addDriverWithCharacter(
      bodyTilt,
      wr * 1.24,
      0.06,
      characterId,
      helmetMat,
      suitMat,
      visorMat,
      accentMat,
      isGhost
    );

    mountWheel(-0.96 * bw, -0.82 * nl, wr, 0.44, true);
    mountWheel(0.96 * bw, -0.82 * nl, wr, 0.44, true);
    mountWheel(-1.02 * bw, 0.82, wr * 1.12, 0.5, false);
    mountWheel(1.02 * bw, 0.82, wr * 1.12, 0.5, false);
  } else if (spec.category === 'quad') {
    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(-0.56 * bw, -0.2);
    bodyShape.lineTo(0.56 * bw, -0.2);
    bodyShape.lineTo(0.62 * bw, 0.22);
    bodyShape.lineTo(-0.62 * bw, 0.22);
    bodyShape.closePath();
    const block = new THREE.Mesh(
      new THREE.ExtrudeGeometry(bodyShape, { depth: 2.0, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.09, bevelSegments: 3 }),
      bodyMat
    );
    block.position.set(0, wr * 1.38, -1.0);
    block.castShadow = !isGhost;
    bodyTilt.add(block);

    const saddle = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.72, 6, 12), chassisMat);
    saddle.rotation.x = Math.PI / 2;
    saddle.position.set(0, wr * 1.66, 0.25);
    bodyTilt.add(saddle);

    const bumper = new THREE.Mesh(new THREE.TorusGeometry(0.8 * bw, 0.07, 8, 18, Math.PI), chromeMat);
    bumper.rotation.x = Math.PI / 2;
    bumper.position.set(0, wr * 1.15, -1.02);
    bodyTilt.add(bumper);

    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.12, 10), chromeMat);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, wr * 1.98, -0.45);
    bodyTilt.add(handlebar);

    [-0.45 * bw, 0.45 * bw].forEach((hx) => {
      const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14), headLightMat);
      hl.rotation.x = Math.PI / 2;
      hl.position.set(hx, wr * 1.48, -1.12);
      bodyTilt.add(hl);
    });
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.88 * bw, 0.12, 0.08), tailLightMat);
    tl.position.set(0, wr * 1.46, 1.12);
    bodyTilt.add(tl);

    const rack = new THREE.Mesh(new THREE.BoxGeometry(1.06 * bw, 0.08, 0.48), accentMat);
    rack.position.set(0, wr * 1.68, 0.85);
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
      wr * 1.72,
      0.16,
      characterId,
      helmetMat,
      suitMat,
      visorMat,
      accentMat,
      isGhost,
      -0.14
    );

    mountWheel(-0.98 * bw, -0.78 * nl, wr, 0.56, true);
    mountWheel(0.98 * bw, -0.78 * nl, wr, 0.56, true);
    mountWheel(-1.02 * bw, 0.78, wr * 1.08, 0.62, false);
    mountWheel(1.02 * bw, 0.78, wr * 1.08, 0.62, false);
  } else if (spec.category === 'hover') {
    const skirt = new THREE.Mesh(new THREE.CapsuleGeometry(0.9 * bw, 1.1, 8, 18), chassisMat);
    skirt.scale.set(1.0, 0.24, 1.2);
    skirt.rotation.x = Math.PI / 2;
    skirt.position.set(0, 0.26, 0);
    skirt.castShadow = !isGhost;
    bodyTilt.add(skirt);

    const glowSkirt = new THREE.Mesh(new THREE.TorusGeometry(0.98 * bw, 0.045, 8, 28), driftGlowMat);
    glowSkirt.scale.set(1.0, 1.32, 1);
    glowSkirt.rotation.x = Math.PI / 2;
    glowSkirt.position.set(0, 0.16, 0);
    bodyTilt.add(glowSkirt);

    const baseGlow = new THREE.Mesh(
      new THREE.CircleGeometry(1.18 * bw, 24),
      new THREE.MeshBasicMaterial({ color: '#22d3ee', transparent: true, opacity: 0.42 })
    );
    baseGlow.scale.set(1, 1.35, 1);
    baseGlow.rotation.x = Math.PI / 2;
    baseGlow.position.y = 0.07;
    bodyTilt.add(baseGlow);

    // Sculpted futuristic pod hull + wrap-around cockpit canopy
    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.84 * bw, 20, 14), bodyMat);
    hull.scale.set(0.96, 0.38, 1.56);
    hull.position.set(0, 0.56, -0.05);
    hull.castShadow = !isGhost;
    bodyTilt.add(hull);

    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.62 * bw, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
      glassMat
    );
    canopy.scale.set(0.9, 0.55, 1.35);
    canopy.position.set(0, 0.62, -0.52);
    bodyTilt.add(canopy);

    // Twin turbine ring ducts at rear
    [-0.58 * bw, 0.58 * bw].forEach((tx) => {
      const duct = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.095, 12, 22), accentMat);
      duct.position.set(tx, 0.72, 1.08);
      bodyTilt.add(duct);

      const core = new THREE.Mesh(
        new THREE.CircleGeometry(0.26, 14),
        new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide })
      );
      core.position.set(tx, 0.72, 1.12);
      bodyTilt.add(core);
    });

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.88 * bw, 0.09, 0.08), headLightMat);
    hl.position.set(0, 0.56, -1.32);
    bodyTilt.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(1.1 * bw, 0.09, 0.08), tailLightMat);
    tl.position.set(0, 0.56, 1.18);
    bodyTilt.add(tl);

    flameLeft = makePipeAndFlame(-0.58 * bw, 0.68, 1.18);
    flameRight = makePipeAndFlame(0.58 * bw, 0.68, 1.18);

    addDriverWithCharacter(
      bodyTilt,
      0.66,
      -0.02,
      characterId,
      helmetMat,
      suitMat,
      visorMat,
      accentMat,
      isGhost
    );
  } else {
    // 'kart' and 'bolide' — sculpted Mario Kart Standard / F1 GT chassis with curved bevels, fenders & bucket seat!
    const isBolide = spec.category === 'bolide';
    const floor = new THREE.Mesh(new THREE.BoxGeometry(1.48 * bw, 0.16, isBolide ? 2.74 : 2.38), chassisMat);
    floor.position.set(0, wr * 0.94, 0);
    floor.castShadow = !isGhost;
    floor.receiveShadow = !isGhost;
    bodyTilt.add(floor);

    // Smooth curved aerodynamic nose cowling (high bevelSegments!)
    const noseShape = new THREE.Shape();
    noseShape.moveTo(-0.56 * bw, -0.14);
    noseShape.quadraticCurveTo(0, -0.2, 0.56 * bw, -0.14);
    noseShape.lineTo(0.42 * bw, 0.2);
    noseShape.quadraticCurveTo(0, 0.28, -0.42 * bw, 0.2);
    noseShape.closePath();

    const noseGeo = new THREE.ExtrudeGeometry(noseShape, {
      depth: 1.56 * nl,
      bevelEnabled: true,
      bevelThickness: 0.11,
      bevelSize: 0.09,
      bevelSegments: 4,
    });
    const nose = new THREE.Mesh(noseGeo, bodyMat);
    nose.rotation.x = Math.PI / 2 - 0.08;
    nose.position.set(0, wr * 0.96 + 0.36, -1.1 * nl);
    nose.castShadow = !isGhost;
    bodyTilt.add(nose);

    // Center racing stripe & front number roundel emblem
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.24 * bw, 0.04, 1.52 * nl), accentMat);
    stripe.position.set(0, wr * 0.96 + 0.62, -0.34 * nl);
    stripe.rotation.x = 0.08;
    bodyTilt.add(stripe);

    const roundel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.035, 18),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.22, ...(isGhost ? { transparent: true, opacity: 0.35 } : {}) })
    );
    roundel.position.set(0, wr * 0.96 + 0.57, -0.78 * nl);
    roundel.rotation.x = 0.08;
    bodyTilt.add(roundel);

    // Curved tinted wrap-around mini windshield
    const windshield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.44, 0.22, 16, 1, true, Math.PI * 0.68, Math.PI * 0.64),
      glassMat
    );
    windshield.position.set(0, wr * 0.96 + 0.72, -0.28 * nl);
    windshield.rotation.x = -0.36;
    bodyTilt.add(windshield);

    // Sculpted front bumper / splitter wing with endplates
    const frontWingW = isBolide ? 2.04 * bw : 1.78 * bw;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(frontWingW, 0.1, 0.42), bodyMat);
    wing.position.set(0, wr * 0.9, -1.24 * nl);
    wing.castShadow = !isGhost;
    bodyTilt.add(wing);

    [-frontWingW * 0.5, frontWingW * 0.5].forEach((ex) => {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.5), accentMat);
      plate.position.set(ex, wr * 1.0, -1.22 * nl);
      bodyTilt.add(plate);
    });

    // Rounded aerodynamic sidepods with sculpted air intakes
    [-0.78 * bw, 0.78 * bw].forEach((sx) => {
      const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, isBolide ? 1.24 : 0.98, 8, 12), bodyMat);
      pod.rotation.x = Math.PI / 2;
      pod.scale.set(1.15, 1.0, 0.9);
      pod.position.set(sx, wr * 1.0 + 0.13, 0.04);
      pod.castShadow = !isGhost;
      bodyTilt.add(pod);

      const intake = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.09), chassisMat);
      intake.position.set(sx, wr * 1.0 + 0.13, isBolide ? -0.68 : -0.55);
      bodyTilt.add(intake);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 1.1), driftGlowMat);
      strip.position.set(sx + (sx > 0 ? 0.16 : -0.16), wr * 0.82, 0.06);
      bodyTilt.add(strip);
    });

    // Round glowing LED headlights with metallic bezels
    [-0.36 * bw, 0.36 * bw].forEach((hx) => {
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.025, 8, 14), chromeMat);
      bezel.position.set(hx, wr * 1.0 + 0.3, -1.08 * nl);
      bodyTilt.add(bezel);

      const hl = new THREE.Mesh(new THREE.CircleGeometry(0.095, 12), headLightMat);
      hl.rotation.y = Math.PI;
      hl.position.set(hx, wr * 1.0 + 0.3, -1.1 * nl);
      bodyTilt.add(hl);
    });

    const tailBar = new THREE.Mesh(new THREE.BoxGeometry(0.95 * bw, 0.09, 0.08), tailLightMat);
    tailBar.position.set(0, wr * 1.0 + 0.28, isBolide ? 1.32 : 1.18);
    bodyTilt.add(tailBar);

    // Sculpted bucket seat with side bolsters & chrome roll hoop
    const seatBack = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.24, 6, 12), chassisMat);
    seatBack.scale.set(1.22, 1.0, 0.42);
    seatBack.position.set(0, wr * 1.0 + 0.46, 0.36);
    seatBack.rotation.x = -0.18;
    bodyTilt.add(seatBack);

    const rollArch = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.055, 10, 18, Math.PI), chromeMat);
    rollArch.position.set(0, wr * 1.0 + 0.72, 0.46);
    rollArch.rotation.x = -0.14;
    bodyTilt.add(rollArch);

    // Rounded engine cowl behind seat + rear diffuser fins
    const cowl = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, isBolide ? 0.56 : 0.4, 8, 12), bodyMat);
    cowl.rotation.x = Math.PI / 2;
    cowl.scale.set(1.28, 1.0, 0.62);
    cowl.position.set(0, wr * 1.0 + 0.34, isBolide ? 0.88 : 0.78);
    bodyTilt.add(cowl);

    [-0.36, 0, 0.36].forEach((fx) => {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.28), chassisMat);
      fin.position.set(fx, wr * 1.0 + 0.04, isBolide ? 1.28 : 1.12);
      bodyTilt.add(fin);
    });

    const spScale = spec.spoilerScale;
    const spZ = isBolide ? 1.24 : 1.1;
    [-0.56 * bw, 0.56 * bw].forEach((sx) => {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.58, 0.2), chassisMat);
      strut.position.set(sx, wr * 1.0 + 0.56, spZ - 0.08);
      strut.rotation.x = 0.18;
      bodyTilt.add(strut);
    });
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.62 * bw * spScale, 0.09, 0.38), bodyMat);
    spoiler.position.set(0, wr * 1.0 + 0.86, spZ);
    spoiler.rotation.x = -0.14;
    spoiler.castShadow = !isGhost;
    bodyTilt.add(spoiler);
    if (isBolide) {
      const upperFlap = new THREE.Mesh(new THREE.BoxGeometry(1.56 * bw * spScale, 0.07, 0.24), accentMat);
      upperFlap.position.set(0, wr * 1.0 + 1.02, spZ + 0.08);
      upperFlap.rotation.x = -0.24;
      bodyTilt.add(upperFlap);
    }

    [-0.81 * bw * spScale, 0.81 * bw * spScale].forEach((ex) => {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.34, 0.48), accentMat);
      ep.position.set(ex, wr * 1.0 + 0.88, spZ);
      bodyTilt.add(ep);
    });

    // Twin angled flared exhaust mufflers
    flameLeft = makePipeAndFlame(-0.34, wr * 1.0 + 0.36, spZ + 0.06);
    flameRight = makePipeAndFlame(0.34, wr * 1.0 + 0.36, spZ + 0.06);

    addDriverWithCharacter(
      bodyTilt,
      wr * 1.0 + 0.32,
      0.08,
      characterId,
      helmetMat,
      suitMat,
      visorMat,
      accentMat,
      isGhost
    );

    const steeringWheel = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 8, 16), chassisMat);
    steeringWheel.position.set(0, wr * 1.0 + 0.62, -0.28);
    steeringWheel.rotation.x = 0.4;
    bodyTilt.add(steeringWheel);

    mountWheel(-0.92 * bw, -0.82 * nl, wr * 0.94, 0.3, true);
    mountWheel(0.92 * bw, -0.82 * nl, wr * 0.94, 0.3, true);
    mountWheel(-0.98 * bw, isBolide ? 0.94 : 0.78, wr * 1.14, 0.42, false);
    mountWheel(0.98 * bw, isBolide ? 0.94 : 0.78, wr * 1.14, 0.42, false);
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

  // Automatic rear-guard trailing items
  const rearBanana = new THREE.Group();
  for (let p = 0; p < 3; p++) {
    const ang = (p / 3) * Math.PI * 2;
    const flap = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.72, 8),
      new THREE.MeshPhysicalMaterial({ color: '#facc15', roughness: 0.28, clearcoat: 0.6 })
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
      new THREE.SphereGeometry(0.56, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
      new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.2, metalness: 0.2, clearcoat: 0.9 })
    );
    const r = new THREE.Mesh(
      new THREE.TorusGeometry(0.52, 0.12, 8, 16),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.32 })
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
    new THREE.CylinderGeometry(1.15, 1.05, 2.7, 16),
    new THREE.MeshPhysicalMaterial({ color: '#0f172a', metalness: 0.78, roughness: 0.2, clearcoat: 0.85 })
  );
  bBody.rotation.x = Math.PI / 2;
  const bNose = new THREE.Mesh(
    new THREE.SphereGeometry(1.15, 16, 12),
    new THREE.MeshPhysicalMaterial({ color: '#111827', metalness: 0.8, roughness: 0.18, clearcoat: 0.9 })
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
    flameOuterMat,
    flameCoreMat,
    flameGlowMat,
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
    metalness: 0.16,
    roughness: 0.16,
    clearcoat: 1.0,
    envMapIntensity: 1.35,
  });
  const suitMat = new THREE.MeshStandardMaterial({
    color: char.suitHex,
    metalness: 0.22,
    roughness: 0.44,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: char.visorHex,
    metalness: 0.88,
    roughness: 0.06,
    clearcoat: 1.0,
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: char.suitHex,
    metalness: 0.42,
    roughness: 0.22,
    clearcoat: 0.85,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.18,
    roughness: 0.48,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: '#f1f5f9',
    roughness: 0.72,
  });

  // Standing legs & rounded racing boots with rubber soles
  [-0.145, 0.145].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.26, 8, 12), suitMat);
    leg.position.set(lx, 0.34, 0);
    leg.castShadow = true;
    root.add(leg);

    const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.14, 8, 12), bootMat);
    boot.rotation.x = Math.PI / 2;
    boot.position.set(lx, 0.1, -0.04);
    root.add(boot);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.036, 0.34), soleMat);
    sole.position.set(lx, 0.025, -0.04);
    root.add(sole);
  });

  // Expressive posed arms with rounded gloved hands
  [-0.36, 0.36].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.23, 8, 12), suitMat);
    arm.position.set(ax, 0.74, -0.01);
    arm.rotation.z = ax > 0 ? -0.36 : 0.36;
    arm.rotation.x = -0.14;
    root.add(arm);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), helmetMat);
    glove.position.set(ax > 0 ? ax + 0.095 : ax - 0.095, 0.57, -0.08);
    root.add(glove);
  });

  // Reuse the exact in-race expressive sculpted driver & unique headgear
  addDriverWithCharacter(
    root,
    0.5,
    0,
    characterId,
    helmetMat,
    suitMat,
    visorMat,
    accentMat,
    false,
    0,
    false
  );

  // Subtle grounded contact shadow disc
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: getSharedShadowTex(),
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  root.add(shadow);

  return root;
}
