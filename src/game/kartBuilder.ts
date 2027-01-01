import * as THREE from 'three';
import { getCharacterById, getKartById } from './catalog';
import {
  createContactShadowTexture,
  createFlamePlumeTexture,
  createGlowSpriteTexture,
  createRacingLiveryTexture,
  createTireTreadTexture,
} from './textures';
import type { PaintFinishDef, VehicleCategory } from './types';

export interface KartRig {
  root: THREE.Group;
  bodyTilt: THREE.Group;
  wheelBaseY: number;
  frontWheels: THREE.Group[];
  allWheelMeshes: THREE.Object3D[];
  steeringPivot: THREE.Group | null;
  steeringAxis: 'y' | 'z';
  driverGroup: THREE.Group;
  armLeftPivot: THREE.Group | null;
  armRightPivot: THREE.Group | null;
  scarfTail: THREE.Object3D | null;
  exhaustLeft: THREE.Object3D;
  exhaustRight: THREE.Object3D;
  exhaustGlowLeft: THREE.Sprite;
  exhaustGlowRight: THREE.Sprite;
  exhaustGlowMat: THREE.SpriteMaterial;
  exhaustGroundGlow: THREE.Mesh;
  exhaustGroundGlowMat: THREE.MeshBasicMaterial;
  shieldDome: THREE.Mesh;
  magnetRing: THREE.Mesh;
  curseRing: THREE.Mesh;
  shadowDisc: THREE.Mesh;
  driftGlowMat: THREE.MeshBasicMaterial;
  tailLightMat: THREE.MeshBasicMaterial;
  headLightMat: THREE.MeshBasicMaterial;
  bodyMat: THREE.MeshPhysicalMaterial;
  accentMat: THREE.MeshPhysicalMaterial;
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
let sharedNozzleGlowTex: THREE.CanvasTexture | null = null;
let sharedLiveryTex: THREE.CanvasTexture | null = null;
let sharedTailGlowTex: THREE.CanvasTexture | null = null;
let sharedGroundGlowTex: THREE.CanvasTexture | null = null;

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

function getSharedNozzleGlowTex(): THREE.CanvasTexture {
  if (!sharedNozzleGlowTex) {
    sharedNozzleGlowTex = createFlamePlumeTexture();
    sharedNozzleGlowTex.userData = { shared: true };
  }
  return sharedNozzleGlowTex;
}

function getSharedLiveryTex(): THREE.CanvasTexture {
  if (!sharedLiveryTex) {
    sharedLiveryTex = createRacingLiveryTexture();
    sharedLiveryTex.userData = { shared: true };
  }
  return sharedLiveryTex;
}

function getSharedTailGlowTex(): THREE.CanvasTexture {
  if (!sharedTailGlowTex) {
    sharedTailGlowTex = createGlowSpriteTexture('#ff8599', '#ff2e4c');
    sharedTailGlowTex.userData = { shared: true };
  }
  return sharedTailGlowTex;
}

function getSharedGroundGlowTex(): THREE.CanvasTexture {
  if (!sharedGroundGlowTex) {
    sharedGroundGlowTex = createGlowSpriteTexture('#ffd580', '#ff6b00');
    sharedGroundGlowTex.userData = { shared: true };
  }
  return sharedGroundGlowTex;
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

/** Helper to create a curved airfoil extrusion for sporty rear spoilers */
function makeAirfoilGeo(width: number, chord: number, thickness: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-chord * 0.5, 0);
  shape.quadraticCurveTo(-chord * 0.15, thickness * 1.15, chord * 0.5, thickness * 0.3);
  shape.quadraticCurveTo(chord * 0.1, -thickness * 0.45, -chord * 0.5, 0);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.025,
    bevelSegments: 3,
  });
  geo.center();
  geo.rotateY(Math.PI / 2);
  return geo;
}

/** Smooth fluttering cartoon scarf/ribbon behind the pilot helmet */
function makeScarfTail(
  mat: THREE.Material,
  accentMat: THREE.Material,
  length = 0.62,
  width = 0.17
): THREE.Group {
  const pivot = new THREE.Group();
  // Two linked rounded segments for graceful cartoon waving silhouette
  const seg1 = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.04, length * 0.58),
    mat
  );
  seg1.position.set(0, 0, length * 0.28);
  const seg2 = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.86, 0.034, length * 0.52),
    accentMat
  );
  seg2.position.set(0, -0.025, length * 0.72);
  seg2.rotation.x = 0.16;
  pivot.add(seg1, seg2);
  return pivot;
}

function addExpressiveFace(
  headGroup: THREE.Group,
  characterId: string,
  skinMat: THREE.MeshStandardMaterial,
  helmetMat: THREE.MeshPhysicalMaterial,
  visorMat: THREE.MeshPhysicalMaterial,
  accentMat: THREE.MeshPhysicalMaterial,
  suitMat: THREE.MeshStandardMaterial,
  isGhost: boolean
): THREE.Object3D | null {
  const skinCol = CHARACTER_SKIN[characterId] ?? '#f5cbb0';
  const irisCol = CHARACTER_IRIS[characterId] ?? '#0284c7';
  let scarfTail: THREE.Object3D | null = null;

  // Plump Mario-Kart style cartoon head facing -Z
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.325, 22, 18), skinMat);
  head.position.set(0, 0.74, -0.01);
  head.scale.set(1.04, 0.99, 0.99);
  head.castShadow = !isGhost;
  headGroup.add(head);

  // Glossy contoured open-face racing helmet shell framing cheeks & forehead
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.36, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.64),
    helmetMat
  );
  shell.position.set(0, 0.76, 0.02);
  shell.rotation.x = 0.24;
  shell.castShadow = !isGhost;
  headGroup.add(shell);

  // Crisp rounded racing stripe over the crown of the helmet (great readability from rear chase cam!)
  const crownStripe = new THREE.Mesh(
    new THREE.TorusGeometry(0.352, 0.042, 8, 20, Math.PI * 0.95),
    accentMat
  );
  crownStripe.rotation.y = Math.PI / 2;
  crownStripe.rotation.z = Math.PI * 0.02;
  crownStripe.position.set(0, 0.76, 0.02);
  headGroup.add(crownStripe);

  // Helmet brim / front trim lip
  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.335, 0.044, 8, 22, Math.PI * 1.18),
    accentMat
  );
  rim.position.set(0, 0.84, -0.06);
  rim.rotation.x = Math.PI / 2 + 0.24;
  rim.rotation.z = Math.PI * 0.91;
  headGroup.add(rim);

  // Rear neck collar guard of helmet so back-view silhouette reads super crisp & finished
  const neckGuard = new THREE.Mesh(
    new THREE.CylinderGeometry(0.31, 0.34, 0.14, 18, 1, false, Math.PI * 0.58, Math.PI * 0.84),
    helmetMat
  );
  neckGuard.position.set(0, 0.58, 0.05);
  neckGuard.rotation.x = 0.22;
  headGroup.add(neckGuard);

  // Cute rounded side ears / helmet comms pods
  [-0.315, 0.315].forEach((ex) => {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), skinMat);
    ear.position.set(ex, 0.69, -0.01);
    ear.scale.set(0.62, 1.0, 0.92);
    headGroup.add(ear);
  });

  if (!isGhost) {
    const scleraMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.12, metalness: 0.05 });
    const irisMat = new THREE.MeshBasicMaterial({ color: irisCol });
    const pupilMat = new THREE.MeshBasicMaterial({ color: '#0f172a' });
    const glintMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    const browMat = new THREE.MeshStandardMaterial({ color: '#3b2418', roughness: 0.68 });
    const blushMat = new THREE.MeshBasicMaterial({ color: '#ff8aa8', transparent: true, opacity: 0.46 });

    const useFullVisor = characterId === 'nova' || characterId === 'rex';

    if (useFullVisor) {
      const visor = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 22, 14, Math.PI * 0.17, Math.PI * 0.66, Math.PI * 0.33, Math.PI * 0.27),
        visorMat
      );
      visor.rotation.y = Math.PI;
      visor.position.set(0, 0.75, -0.032);
      headGroup.add(visor);

      const glint = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.034, 0.02), glintMat);
      glint.position.set(-0.08, 0.78, -0.365);
      glint.rotation.z = 0.22;
      headGroup.add(glint);

      [-0.105, 0.105].forEach((ex) => {
        const tick = new THREE.Mesh(
          new THREE.BoxGeometry(0.085, 0.032, 0.024),
          new THREE.MeshBasicMaterial({ color: characterId === 'nova' ? '#67e8f9' : '#fbbf24' })
        );
        tick.position.set(ex, 0.73, -0.366);
        tick.rotation.z = ex > 0 ? 0.16 : -0.16;
        headGroup.add(tick);
      });
    } else {
      [-0.112, 0.112].forEach((ex) => {
        const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.078, 12, 10), scleraMat);
        sclera.scale.set(0.86, 1.14, 0.5);
        sclera.position.set(ex, 0.73, -0.295);
        headGroup.add(sclera);

        const iris = new THREE.Mesh(new THREE.CircleGeometry(0.05, 14), irisMat);
        iris.position.set(ex, 0.728, -0.334);
        iris.rotation.y = Math.PI;
        headGroup.add(iris);

        const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.028, 10), pupilMat);
        pupil.position.set(ex, 0.728, -0.337);
        pupil.rotation.y = Math.PI;
        headGroup.add(pupil);

        const catchlight = new THREE.Mesh(new THREE.CircleGeometry(0.016, 8), glintMat);
        catchlight.position.set(ex - 0.018, 0.75, -0.34);
        catchlight.rotation.y = Math.PI;
        headGroup.add(catchlight);

        const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.075, 4, 6), browMat);
        brow.position.set(ex, 0.83, -0.305);
        brow.rotation.z = Math.PI / 2 + (ex > 0 ? 0.14 : -0.14);
        headGroup.add(brow);

        const blush = new THREE.Mesh(new THREE.CircleGeometry(0.048, 10), blushMat);
        blush.position.set(ex * 1.48, 0.64, -0.27);
        blush.rotation.y = Math.PI + (ex > 0 ? -0.38 : 0.38);
        headGroup.add(blush);
      });
    }

    const nose = new THREE.Mesh(
      new THREE.SphereGeometry(0.048, 10, 8),
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(skinCol).offsetHSL(0, 0.05, -0.05),
        roughness: 0.52,
      })
    );
    nose.position.set(0, 0.665, -0.326);
    nose.scale.set(1.1, 0.85, 0.95);
    headGroup.add(nose);

    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.074, 0.016, 6, 14, Math.PI * 0.72),
      new THREE.MeshBasicMaterial({ color: '#7c2d12' })
    );
    smile.position.set(0, 0.612, -0.294);
    smile.rotation.z = Math.PI * 1.14;
    smile.rotation.x = 0.28;
    headGroup.add(smile);

    // Classic glossy racing goggles pushed up onto helmet forehead for cartoon adventure charm!
    if (characterId === 'kael' || characterId === 'soren' || characterId === 'zoe' || characterId === 'maya') {
      const strap = new THREE.Mesh(
        new THREE.TorusGeometry(0.346, 0.03, 8, 26),
        new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.58 })
      );
      strap.position.set(0, 0.86, 0.02);
      strap.rotation.x = Math.PI / 2 + 0.26;
      headGroup.add(strap);

      [-0.132, 0.132].forEach((gx) => {
        const frame = new THREE.Mesh(new THREE.TorusGeometry(0.098, 0.024, 8, 16), accentMat);
        frame.position.set(gx, 0.89, -0.285);
        frame.rotation.x = -0.36;
        frame.rotation.y = gx > 0 ? -0.22 : 0.22;
        headGroup.add(frame);

        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.088, 14), visorMat);
        lens.position.set(gx, 0.89, -0.297);
        lens.rotation.x = 0.36;
        lens.rotation.y = Math.PI + (gx > 0 ? -0.22 : 0.22);
        headGroup.add(lens);
      });
    }
  }

  // Distinct signature headgear + animated fluttering scarf/ribbon visible from rear chase camera!
  if (characterId === 'maya') {
    const capPeak = new THREE.Mesh(
      new THREE.CylinderGeometry(0.3, 0.34, 0.048, 18, 1, false, Math.PI * 0.65, Math.PI * 0.7),
      accentMat
    );
    capPeak.position.set(0, 0.87, -0.14);
    capPeak.rotation.x = 0.16;
    headGroup.add(capPeak);

    const ponytail = new THREE.Group();
    ponytail.position.set(0, 0.72, 0.34);
    const hair = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.115, 0.28, 8, 12),
      new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.52 })
    );
    hair.position.set(0, -0.02, 0.15);
    hair.rotation.x = -1.05;
    ponytail.add(hair);
    headGroup.add(ponytail);
    scarfTail = ponytail;
  } else if (characterId === 'kael') {
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.095, 0.38, 6), accentMat);
    fin.scale.set(0.38, 1, 1.9);
    fin.position.set(0, 1.07, 0.06);
    fin.rotation.x = -0.35;
    headGroup.add(fin);

    const ribbon = makeScarfTail(visorMat, accentMat, 0.64, 0.16);
    ribbon.position.set(0, 0.56, 0.28);
    headGroup.add(ribbon);
    scarfTail = ribbon;
  } else if (characterId === 'rex') {
    [-0.23, 0.23].forEach((hx) => {
      const horn = new THREE.Mesh(
        new THREE.ConeGeometry(0.09, 0.4, 12),
        new THREE.MeshPhysicalMaterial({ color: '#fde68a', roughness: 0.24, clearcoat: 0.6 })
      );
      horn.position.set(hx, 1.01, -0.01);
      horn.rotation.z = hx > 0 ? -0.66 : 0.66;
      horn.rotation.x = -0.18;
      headGroup.add(horn);
    });
    const jaw = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.12, 0.26, 6, 10),
      new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.72, roughness: 0.32 })
    );
    jaw.rotation.z = Math.PI / 2;
    jaw.position.set(0, 0.54, -0.22);
    headGroup.add(jaw);

    const cape = makeScarfTail(accentMat, suitMat, 0.58, 0.24);
    cape.position.set(0, 0.5, 0.26);
    headGroup.add(cape);
    scarfTail = cape;
  } else if (characterId === 'lina') {
    [-0.31, 0.31].forEach((wx) => {
      const wing = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.24, 6, 12), accentMat);
      wing.position.set(wx, 0.98, 0.05);
      wing.rotation.z = wx > 0 ? -0.52 : 0.52;
      wing.rotation.x = -0.32;
      headGroup.add(wing);
    });
    const scarf = makeScarfTail(suitMat, accentMat, 0.74, 0.2);
    scarf.position.set(0.08, 0.52, 0.26);
    headGroup.add(scarf);
    scarfTail = scarf;
  } else if (characterId === 'soren') {
    // Explorer wide-brimmed ranger helmet + compass emblem + fluttering golden-brown adventure scarf!
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 0.044, 24), suitMat);
    brim.position.set(0, 0.89, 0.02);
    brim.rotation.x = 0.08;
    headGroup.add(brim);

    const badge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 0.032, 14),
      new THREE.MeshStandardMaterial({ color: '#fbbf24', metalness: 0.85, roughness: 0.18 })
    );
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0, 0.96, -0.31);
    headGroup.add(badge);

    // Rounded leather backpack visible from behind
    const pack = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.16, 0.18, 6, 10),
      new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.68 })
    );
    pack.scale.set(1.18, 1.0, 0.65);
    pack.position.set(0, 0.29, 0.27);
    headGroup.add(pack);

    const scarf = makeScarfTail(
      new THREE.MeshStandardMaterial({ color: '#fbbf24', roughness: 0.55 }),
      suitMat,
      0.66,
      0.18
    );
    scarf.position.set(-0.08, 0.49, 0.24);
    headGroup.add(scarf);
    scarfTail = scarf;
  } else if (characterId === 'nova') {
    [-0.22, 0.22].forEach((ax) => {
      const stalk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.028, 0.34, 8),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.88, roughness: 0.18 })
      );
      stalk.position.set(ax, 1.02, 0.04);
      stalk.rotation.z = ax > 0 ? -0.32 : 0.32;
      headGroup.add(stalk);

      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), new THREE.MeshBasicMaterial({ color: '#67e8f9' }));
      tip.position.set(ax > 0 ? ax + 0.055 : ax - 0.055, 1.18, 0.04);
      headGroup.add(tip);
    });
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.024, 8, 24), new THREE.MeshBasicMaterial({ color: '#c084fc' }));
    halo.position.set(0, 0.82, 0.26);
    halo.rotation.x = Math.PI / 2 - 0.4;
    headGroup.add(halo);

    const trail = makeScarfTail(
      new THREE.MeshBasicMaterial({ color: '#67e8f9', transparent: true, opacity: 0.85 }),
      new THREE.MeshBasicMaterial({ color: '#a855f7', transparent: true, opacity: 0.8 }),
      0.56,
      0.14
    );
    trail.position.set(0, 0.56, 0.28);
    headGroup.add(trail);
    scarfTail = trail;
  } else if (characterId === 'brut') {
    [-0.12, 0, 0.12].forEach((cz) => {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.064, 0.22, 8), accentMat);
      spike.position.set(0, 1.06, cz);
      headGroup.add(spike);
    });
    [-0.36, 0.36].forEach((sx) => {
      const pad = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 12, 10),
        new THREE.MeshPhysicalMaterial({ color: '#334155', metalness: 0.72, roughness: 0.3, clearcoat: 0.6 })
      );
      pad.position.set(sx, 0.42, 0);
      pad.scale.set(1.18, 0.82, 1.2);
      headGroup.add(pad);
    });
    const band = makeScarfTail(accentMat, helmetMat, 0.52, 0.2);
    band.position.set(0, 0.52, 0.26);
    headGroup.add(band);
    scarfTail = band;
  } else {
    // Zoé: glowing DJ headphones + vibrant scarf ribbon!
    [-0.34, 0.34].forEach((hx) => {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 18), accentMat);
      cup.rotation.z = Math.PI / 2;
      cup.position.set(hx, 0.74, 0.02);
      headGroup.add(cup);

      const led = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.016, 6, 16), new THREE.MeshBasicMaterial({ color: '#f472b6' }));
      led.rotation.y = Math.PI / 2;
      led.position.set(hx > 0 ? hx + 0.042 : hx - 0.042, 0.74, 0.02);
      headGroup.add(led);
    });
    const scarf = makeScarfTail(suitMat, accentMat, 0.66, 0.18);
    scarf.position.set(0.06, 0.52, 0.26);
    headGroup.add(scarf);
    scarfTail = scarf;
  }

  return scarfTail;
}

interface BuiltDriverResult {
  driverGroup: THREE.Group;
  armLeftPivot: THREE.Group | null;
  armRightPivot: THREE.Group | null;
  scarfTail: THREE.Object3D | null;
}

function addDriverWithCharacter(
  parent: THREE.Group,
  seatY: number,
  seatZ: number,
  characterId: string,
  helmetMat: THREE.MeshPhysicalMaterial,
  suitMat: THREE.MeshStandardMaterial,
  visorMat: THREE.MeshPhysicalMaterial,
  accentMat: THREE.MeshPhysicalMaterial,
  isGhost: boolean,
  leanForward = 0,
  withDrivingArms = true,
  handReachX = 0.2,
  handReachY = -0.05,
  handReachZ = -0.36
): BuiltDriverResult {
  const driver = new THREE.Group();
  driver.position.set(0, seatY, seatZ);
  driver.rotation.x = leanForward;

  const skinMat = new THREE.MeshStandardMaterial({
    color: isGhost ? '#bae6fd' : (CHARACTER_SKIN[characterId] ?? '#f5cbb0'),
    roughness: 0.58,
    metalness: 0.02,
    ...(isGhost ? { transparent: true, opacity: 0.36, depthWrite: false } : {}),
  });

  // Plump rounded racing jacket torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.26, 12, 16), suitMat);
  torso.position.set(0, 0.27, 0);
  torso.castShadow = !isGhost;
  driver.add(torso);

  const stripeMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.4,
    ...(isGhost ? { transparent: true, opacity: 0.35 } : {}),
  });

  [-0.08, 0.08].forEach((sx) => {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.3, 8), stripeMat);
    st.position.set(sx, 0.28, -0.242);
    driver.add(st);
  });
  const backZip = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.24, 4, 8), stripeMat);
  backZip.position.set(0, 0.28, 0.245);
  driver.add(backZip);

  const belt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.266, 0.266, 0.072, 18),
    new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.42 })
  );
  belt.position.set(0, 0.145, 0);
  driver.add(belt);
  const buckle = new THREE.Mesh(
    new THREE.BoxGeometry(0.115, 0.078, 0.048),
    new THREE.MeshStandardMaterial({ color: '#fbbf24', metalness: 0.88, roughness: 0.18 })
  );
  buckle.position.set(0, 0.145, -0.256);
  driver.add(buckle);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.238, 0.06, 10, 20), accentMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.46, 0);
  driver.add(collar);

  let armLeftPivot: THREE.Group | null = null;
  let armRightPivot: THREE.Group | null = null;

  if (withDrivingArms) {
    // Shoulder-pivoted articulated arms that reach forward & steer with wheel/handlebars!
    [-1, 1].forEach((side) => {
      const shoulderPivot = new THREE.Group();
      shoulderPivot.position.set(side * 0.285, 0.39, -0.02);

      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.118, 12, 10), suitMat);
      shoulderPivot.add(shoulder);

      const targetX = side * handReachX - side * 0.285;
      const dx = targetX;
      const dy = handReachY;
      const dz = handReachZ;
      const len = Math.max(0.22, Math.hypot(dx, dy, dz));

      const armMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, Math.max(0.12, len - 0.12), 8, 12), suitMat);
      armMesh.position.set(dx * 0.48, dy * 0.48, dz * 0.48);
      armMesh.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(dx, dy, dz).normalize()
      );
      armMesh.castShadow = !isGhost;
      shoulderPivot.add(armMesh);

      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.018, 6, 12), stripeMat);
      cuff.position.set(dx * 0.84, dy * 0.84, dz * 0.84);
      cuff.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(dx, dy, dz).normalize()
      );
      shoulderPivot.add(cuff);

      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.094, 12, 10), helmetMat);
      glove.position.set(dx, dy, dz);
      shoulderPivot.add(glove);

      driver.add(shoulderPivot);
      if (side < 0) armLeftPivot = shoulderPivot;
      else armRightPivot = shoulderPivot;
    });
  } else {
    [-0.295, 0.295].forEach((sx) => {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.122, 12, 10), suitMat);
      shoulder.position.set(sx, 0.39, -0.02);
      driver.add(shoulder);
    });
  }

  const scarfTail = addExpressiveFace(
    driver,
    characterId,
    skinMat,
    helmetMat,
    visorMat,
    accentMat,
    suitMat,
    isGhost
  );

  parent.add(driver);
  return { driverGroup: driver, armLeftPivot, armRightPivot, scarfTail };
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
  root.rotation.order = 'YXZ'; // yaw first, then bank around the vehicle's forward axis
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  const hoverHeight = spec.hoverHeight ?? 0;
  const wheelBaseY = hoverHeight;
  if (wheelBaseY > 0) {
    bodyTilt.position.y = wheelBaseY;
  }

  const ghostOpts = isGhost ? { transparent: true, opacity: 0.36, depthWrite: false } : {};

  // Glossy clearcoat cartoon-arcade paint (MeshPhysicalMaterial)
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: paint.hex,
    map: isGhost ? undefined : getSharedLiveryTex(),
    metalness: isGhost ? 0.1 : Math.min(0.62, Math.max(0.24, paint.metalness)),
    roughness: isGhost ? 0.25 : Math.max(0.12, paint.roughness * 0.78),
    clearcoat: isGhost ? 0.2 : 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: isGhost ? 0.45 : 1.55,
    ...ghostOpts,
  });

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: paint.accentHex,
    metalness: 0.54,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.65,
    ...ghostOpts,
  });

  const chassisMat = new THREE.MeshStandardMaterial({
    color: '#1b2434',
    metalness: 0.74,
    roughness: 0.36,
    envMapIntensity: 1.1,
    ...ghostOpts,
  });

  const tireMat = new THREE.MeshStandardMaterial({
    color: '#141820',
    bumpMap: getSharedTreadTex(),
    bumpScale: 0.085,
    metalness: 0.04,
    roughness: 0.88,
    ...ghostOpts,
  });

  const rimMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    metalness: 0.96,
    roughness: 0.1,
    envMapIntensity: 1.95,
    ...ghostOpts,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#f1f5f9',
    metalness: 0.98,
    roughness: 0.08,
    envMapIntensity: 2.15,
    ...ghostOpts,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: '#0c1b33',
    metalness: 0.3,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.9,
    transparent: true,
    opacity: isGhost ? 0.25 : 0.76,
  });

  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: isGhost ? '#67e8f9' : char.helmetHex,
    metalness: 0.18,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.85,
    ...ghostOpts,
  });

  const suitMat = new THREE.MeshStandardMaterial({
    color: isGhost ? '#38bdf8' : char.suitHex,
    metalness: 0.12,
    roughness: 0.56,
    ...ghostOpts,
  });

  const visorMat = new THREE.MeshPhysicalMaterial({
    color: isGhost ? '#e0f2fe' : char.visorHex,
    metalness: 0.92,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.0,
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
    new THREE.PlaneGeometry(2.65 * bw + 0.5, 3.35 * nl),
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

  // Subtle orange asphalt under-glow decal right beneath exhausts during boost!
  const exhaustGroundGlowMat = new THREE.MeshBasicMaterial({
    map: getSharedGroundGlowTex(),
    color: '#ff8a1e',
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const exhaustGroundGlow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.8), exhaustGroundGlowMat);
  exhaustGroundGlow.rotation.x = -Math.PI / 2;
  exhaustGroundGlow.position.set(0, 0.06, 1.55);
  exhaustGroundGlow.visible = false;
  root.add(exhaustGroundGlow);

  // Plump sculpted arcade wheel: wider treaded tire, rounded shoulders, 5-spoke metallic star rim & brake disc!
  const createWheelPivot = (radius: number, width: number) => {
    const pivot = new THREE.Group();
    const spinGroup = new THREE.Group();

    const tread = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width * 0.9, 24), tireMat);
    tread.rotation.z = Math.PI / 2;
    tread.castShadow = !isGhost;
    spinGroup.add(tread);

    // Rounded plump rubber shoulders
    const tubeR = radius * 0.24;
    const torusR = radius - tubeR * 0.9;
    [-width * 0.36, width * 0.36].forEach((sx) => {
      const shoulder = new THREE.Mesh(new THREE.TorusGeometry(torusR, tubeR, 10, 22), tireMat);
      shoulder.rotation.y = Math.PI / 2;
      shoulder.position.x = sx;
      spinGroup.add(shoulder);
    });

    // Recessed dark rim barrel + subtle brake disc
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width * 0.72, 20), chassisMat);
    dish.rotation.z = Math.PI / 2;
    spinGroup.add(dish);

    const brakeDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.44, radius * 0.44, width * 0.26, 16),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.9, roughness: 0.25 })
    );
    brakeDisc.rotation.z = Math.PI / 2;
    spinGroup.add(brakeDisc);

    [-1, 1].forEach((side) => {
      const sideX = side * (width * 0.46);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.57, radius * 0.06, 8, 22), accentMat);
      lip.rotation.y = Math.PI / 2;
      lip.position.x = sideX;
      spinGroup.add(lip);

      for (let sp = 0; sp < 5; sp++) {
        const ang = (sp / 5) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.052, radius * 0.48, radius * 0.145), rimMat);
        spoke.position.set(sideX * 0.95, Math.cos(ang) * radius * 0.28, Math.sin(ang) * radius * 0.28);
        spoke.rotation.x = -ang;
        spinGroup.add(spoke);
      }

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.19, radius * 0.22, 0.09, 14), chromeMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.x = sideX;
      spinGroup.add(hub);
    });

    pivot.add(spinGroup);
    allWheelMeshes.push(spinGroup);
    return pivot;
  };

  const mountWheel = (
    x: number,
    y: number,
    z: number,
    radius: number,
    width: number,
    isFront: boolean,
    parent: THREE.Object3D = root,
    pushToFrontWheels = true
  ) => {
    const pivot = createWheelPivot(radius, width);
    pivot.position.set(x, y, z);
    parent.add(pivot);
    if (isFront && pushToFrontWheels) frontWheels.push(pivot);
    return pivot;
  };

  // Exhaust glow sprite material (NO solid yellow flame cones — flames are 100% additive particle streams!)
  const exhaustGlowMat = new THREE.SpriteMaterial({
    map: getSharedNozzleGlowTex(),
    color: '#ffaa33',
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const exhaustAnchors: THREE.Object3D[] = [];
  const exhaustGlows: THREE.Sprite[] = [];

  const makeExhaustPipe = (ex: number, ey: number, ez: number, angleOut = 0.08) => {
    const pipeGrp = new THREE.Group();
    pipeGrp.position.set(ex, ey, ez);
    pipeGrp.rotation.y = ex < 0 ? -angleOut : angleOut;

    // Oriented sub-group along exact tailpipe axis (+Y points rearward/slightly up)
    const boreGrp = new THREE.Group();
    boreGrp.rotation.x = Math.PI / 2 - 0.18;

    // Outer open-ended flared chrome exhaust muffler (no solid flat cap facing camera!)
    const pipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.132, 0.102, 0.56, 16, 1, true),
      chromeMat
    );
    boreGrp.add(pipe);

    // Rolled metallic rim lip at the tailpipe mouth
    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(0.132, 0.024, 8, 18),
      chromeMat
    );
    lip.rotation.x = Math.PI / 2;
    lip.position.set(0, 0.28, 0);
    boreGrp.add(lip);

    // Anodized heat-ring collar slightly behind the lip
    const heatRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.126, 0.026, 8, 16),
      accentMat
    );
    heatRing.rotation.x = Math.PI / 2;
    heatRing.position.set(0, 0.2, 0);
    boreGrp.add(heatRing);

    // Dark recessed soot bore inside the open pipe
    const innerBoreMat = new THREE.MeshBasicMaterial({
      color: '#090d16',
      side: THREE.DoubleSide,
    });
    const innerWall = new THREE.Mesh(
      new THREE.CylinderGeometry(0.116, 0.09, 0.54, 14, 1, true),
      innerBoreMat
    );
    boreGrp.add(innerWall);

    const boreBack = new THREE.Mesh(
      new THREE.CircleGeometry(0.098, 14),
      innerBoreMat
    );
    boreBack.rotation.x = -Math.PI / 2;
    boreBack.position.set(0, 0.04, 0);
    boreGrp.add(boreBack);

    // Exact world-space emitter anchor at nozzle tip
    const anchor = new THREE.Object3D();
    anchor.position.set(0, 0.34, 0);
    boreGrp.add(anchor);
    exhaustAnchors.push(anchor);

    // Small bright hot core glow at nozzle tip during turbo (no rigid cones!)
    const glow = new THREE.Sprite(exhaustGlowMat);
    glow.position.set(0, 0.4, 0);
    glow.scale.set(0.9, 0.9, 1);
    glow.visible = false;
    boreGrp.add(glow);
    exhaustGlows.push(glow);

    pipeGrp.add(boreGrp);
    bodyTilt.add(pipeGrp);
  };

  let steeringPivot: THREE.Group | null = null;
  let steeringAxis: 'y' | 'z' = 'z';
  let builtDriver!: BuiltDriverResult;

  if (spec.category === 'moto') {
    // Sleek sculpted sportbike frame & engine block
    const spine = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.38, 10, 14), chassisMat);
    spine.rotation.x = Math.PI / 2;
    spine.position.set(0, wr * 1.24, 0.02);
    spine.castShadow = !isGhost;
    bodyTilt.add(spine);

    // Streamlined curved fairing wrapping front/sides
    const fairing = new THREE.Mesh(new THREE.SphereGeometry(0.46, 22, 16), bodyMat);
    fairing.scale.set(0.86, 0.9, 1.68);
    fairing.position.set(0, wr * 1.64, -0.44);
    fairing.rotation.x = -0.18;
    fairing.castShadow = !isGhost;
    bodyTilt.add(fairing);

    // Lower curved belly pan
    const belly = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.85, 8, 12), accentMat);
    belly.rotation.x = Math.PI / 2;
    belly.scale.set(1.1, 0.65, 1.0);
    belly.position.set(0, wr * 1.02, -0.15);
    bodyTilt.add(belly);

    // Tinted aero bubble windscreen
    const screen = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
      glassMat
    );
    screen.scale.set(0.76, 0.78, 1.28);
    screen.position.set(0, wr * 2.02, -0.52);
    screen.rotation.x = -0.36;
    bodyTilt.add(screen);

    // Sculpted glossy fuel tank
    const tank = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 14), accentMat);
    tank.scale.set(0.92, 0.66, 1.44);
    tank.position.set(0, wr * 1.94, -0.02);
    bodyTilt.add(tank);

    // Upturned aerodynamic tail section
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.62, 10, 14), bodyMat);
    tail.rotation.x = Math.PI / 2 + 0.28;
    tail.position.set(0, wr * 1.78, 0.78);
    bodyTilt.add(tail);

    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), headLightMat);
    hl.scale.set(1.15, 0.72, 0.38);
    hl.position.set(0, wr * 1.66, -1.14);
    bodyTilt.add(hl);

    const tl = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.26, 6, 10), tailLightMat);
    tl.rotation.z = Math.PI / 2;
    tl.position.set(0, wr * 1.88, 1.16);
    bodyTilt.add(tl);

    const neon = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 1.0, 4, 8), driftGlowMat);
    neon.rotation.x = Math.PI / 2;
    neon.position.set(0, wr * 0.92, 0);
    bodyTilt.add(neon);

    makeExhaustPipe(-0.27, wr * 1.24, 0.88, 0.08);
    makeExhaustPipe(0.27, wr * 1.24, 0.88, 0.08);

    // Articulated front fork + triple-clamp + handlebars + front wheel (turns in unison!)
    const forkPivot = new THREE.Group();
    forkPivot.position.set(0, wr * 1.82, -0.58);
    steeringPivot = forkPivot;
    steeringAxis = 'y';

    // Upper chrome triple clamp & dash pod
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.075, 0.16), chromeMat);
    clamp.position.set(0, 0.18, 0.02);
    forkPivot.add(clamp);

    const dash = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 14), chassisMat);
    dash.rotation.x = Math.PI / 3;
    dash.position.set(0, 0.26, -0.08);
    forkPivot.add(dash);

    // Twin telescopic fork legs spanning EXACTLY from triple clamp to front wheel axle
    const clampY = 0.18;
    const clampZ = 0.02;
    const axleY = wr * 0.96 - wr * 1.82;
    const axleZ = -0.96 * nl + 0.58;
    const forkVec = new THREE.Vector3(0, axleY - clampY, axleZ - clampZ);
    const forkLen = forkVec.length();
    const forkDir = forkVec.clone().normalize();
    const forkQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      forkDir
    );
    [-0.22, 0.22].forEach((fx) => {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, forkLen, 12), chromeMat);
      leg.position.set(fx, (clampY + axleY) * 0.5, (clampZ + axleZ) * 0.5);
      leg.quaternion.copy(forkQuat);
      forkPivot.add(leg);

      // Painted upper fork slider cuff near triple clamp
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.052, forkLen * 0.46, 12), accentMat);
      cuff.position.set(
        fx,
        clampY + (axleY - clampY) * 0.26,
        clampZ + (axleZ - clampZ) * 0.26
      );
      cuff.quaternion.copy(forkQuat);
      forkPivot.add(cuff);
    });

    // Curved front mudguard fender hugging tire
    const fFender = new THREE.Mesh(
      new THREE.TorusGeometry(wr * 1.06, 0.11, 8, 16, Math.PI * 0.65),
      bodyMat
    );
    fFender.rotation.y = Math.PI / 2;
    fFender.rotation.z = Math.PI * 0.18;
    fFender.position.set(0, wr * 0.96 - wr * 1.82, -0.96 * nl + 0.58);
    forkPivot.add(fFender);

    // Clip-on handlebars + rubber grips + levers
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 1.04, 12), chromeMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.22, 0.08);
    forkPivot.add(bar);

    [-0.46, 0.46].forEach((gx) => {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.22, 10), tireMat);
      grip.rotation.z = Math.PI / 2;
      grip.position.set(gx, 0.22, 0.1);
      forkPivot.add(grip);
    });

    // Mount front wheel INSIDE forkPivot so it steers naturally with fork & handlebars!
    mountWheel(0, wr * 0.96 - wr * 1.82, -0.96 * nl + 0.58, wr * 0.96, 0.38, true, forkPivot, false);
    bodyTilt.add(forkPivot);

    // Rear swingarm + plump rear tire
    [-0.24, 0.24].forEach((sx) => {
      const swing = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.86), chassisMat);
      swing.position.set(sx, wr * 1.12, 0.52);
      bodyTilt.add(swing);
    });
    mountWheel(0, wr * 1.08, 0.94, wr * 1.1, 0.52, false, bodyTilt);

    builtDriver = addDriverWithCharacter(
      bodyTilt,
      wr * 1.84,
      0.22,
      characterId,
      helmetMat,
      suitMat,
      visorMat,
      accentMat,
      isGhost,
      -0.36,
      true,
      0.42,
      -0.02,
      -0.66
    );
  } else if (spec.category === 'buggy') {
    // Rounded beveled floor pan
    const panShape = new THREE.Shape();
    panShape.moveTo(-0.74 * bw, -0.9);
    panShape.quadraticCurveTo(0, -1.25, 0.74 * bw, -0.9);
    panShape.lineTo(0.8 * bw, 0.88);
    panShape.quadraticCurveTo(0, 1.18, -0.8 * bw, 0.88);
    panShape.closePath();
    const panGeo = new THREE.ExtrudeGeometry(panShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 3,
    });
    panGeo.rotateX(Math.PI / 2);
    const floor = new THREE.Mesh(panGeo, chassisMat);
    floor.position.set(0, wr * 1.14, 0);
    floor.castShadow = !isGhost;
    bodyTilt.add(floor);

    // Curved domed desert hood
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.68 * bw, 20, 14), bodyMat);
    hood.scale.set(1.0, 0.42, 1.38);
    hood.position.set(0, wr * 1.38, -0.52);
    hood.castShadow = !isGhost;
    bodyTilt.add(hood);

    const rearDeck = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 0.85 * bw, 8, 14), bodyMat);
    rearDeck.rotation.z = Math.PI / 2;
    rearDeck.scale.set(0.75, 1.0, 1.1);
    rearDeck.position.set(0, wr * 1.42, 0.76);
    rearDeck.castShadow = !isGhost;
    bodyTilt.add(rearDeck);

    // Curved tubular roll-cage arches (TubeGeometry along smooth CatmullRom curves!)
    [-0.56, 0.56].forEach((cx) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cx, wr * 1.32, -0.68),
        new THREE.Vector3(cx, wr * 2.26, -0.26),
        new THREE.Vector3(cx, wr * 2.28, 0.48),
        new THREE.Vector3(cx, wr * 1.38, 0.96),
      ]);
      const arch = new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.056, 10, false), chromeMat);
      bodyTilt.add(arch);

      // Visible coiled shock struts
      const spring = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.48, 10), accentMat);
      spring.position.set(cx * 1.3, wr * 1.08, 0.78);
      spring.rotation.z = cx > 0 ? 0.36 : -0.36;
      bodyTilt.add(spring);

      const fSpring = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.44, 10), accentMat);
      fSpring.position.set(cx * 1.28, wr * 1.05, -0.78);
      fSpring.rotation.z = cx > 0 ? 0.34 : -0.34;
      bodyTilt.add(fSpring);
    });
    const roofBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 1.1, 6, 10), chassisMat);
    roofBar.rotation.z = Math.PI / 2;
    roofBar.position.set(0, wr * 2.26, -0.24);
    bodyTilt.add(roofBar);
    [-0.36, 0, 0.36].forEach((lx) => {
      const spot = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), headLightMat);
      spot.scale.set(1, 1, 0.5);
      spot.position.set(lx, wr * 2.34, -0.3);
      bodyTilt.add(spot);
    });

    // Spare wheel mounted on rear deck with recessed metallic rim
    const spare = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.13, 10, 20), tireMat);
    spare.rotation.x = -0.36;
    spare.position.set(0, wr * 1.62, 1.2);
    bodyTilt.add(spare);
    const spareRim = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.09, 14), rimMat);
    spareRim.rotation.x = Math.PI / 2 - 0.36;
    spareRim.position.set(0, wr * 1.62, 1.2);
    bodyTilt.add(spareRim);
    const spareCap = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.11, 10), chassisMat);
    spareCap.rotation.x = Math.PI / 2 - 0.36;
    spareCap.position.set(0, wr * 1.62, 1.2);
    bodyTilt.add(spareCap);

    const tl = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.72 * bw, 6, 10), tailLightMat);
    tl.rotation.z = Math.PI / 2;
    tl.position.set(0, wr * 1.38, 1.18);
    bodyTilt.add(tl);

    makeExhaustPipe(-0.38, wr * 1.28, 1.08, 0.12);
    makeExhaustPipe(0.38, wr * 1.28, 1.08, 0.12);

    const swPivot = new THREE.Group();
    swPivot.position.set(0, wr * 1.56, -0.28);
    swPivot.rotation.x = 0.38;
    const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.032, 8, 18), chassisMat);
    swPivot.add(swRim);
    const swBar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.035), accentMat);
    swPivot.add(swBar);
    bodyTilt.add(swPivot);
    steeringPivot = swPivot;
    steeringAxis = 'z';

    builtDriver = addDriverWithCharacter(
      bodyTilt,
      wr * 1.24,
      0.08,
      characterId,
      helmetMat,
      suitMat,
      visorMat,
      accentMat,
      isGhost
    );

    mountWheel(-0.98 * bw, wr, -0.82 * nl, wr, 0.48, true);
    mountWheel(0.98 * bw, wr, -0.82 * nl, wr, 0.48, true);
    mountWheel(-1.04 * bw, wr * 1.12, 0.82, wr * 1.12, 0.56, false);
    mountWheel(1.04 * bw, wr * 1.12, 0.82, wr * 1.12, 0.56, false);
  } else if (spec.category === 'quad') {
    // Rounded plump sculpted ATV fairing + flared arched fenders
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.68 * bw, 22, 16), bodyMat);
    body.scale.set(1.0, 0.54, 1.62);
    body.position.set(0, wr * 1.44, -0.02);
    body.castShadow = !isGhost;
    bodyTilt.add(body);

    // Flared wheel fenders
    [-0.78 * bw, 0.78 * bw].forEach((fx) => {
      [-0.74 * nl, 0.76].forEach((fz) => {
        const fender = new THREE.Mesh(
          new THREE.CylinderGeometry(wr * 1.12, wr * 1.12, 0.42, 14, 1, true, Math.PI * 0.16, Math.PI * 0.68),
          bodyMat
        );
        fender.rotation.z = Math.PI / 2;
        fender.rotation.y = Math.PI / 2;
        fender.position.set(fx, wr * 1.22, fz);
        bodyTilt.add(fender);
      });
    });

    const saddle = new THREE.Mesh(new THREE.CapsuleGeometry(0.25, 0.78, 8, 14), chassisMat);
    saddle.rotation.x = Math.PI / 2;
    saddle.position.set(0, wr * 1.68, 0.24);
    bodyTilt.add(saddle);

    const bumper = new THREE.Mesh(new THREE.TorusGeometry(0.76 * bw, 0.072, 10, 20, Math.PI), chromeMat);
    bumper.rotation.x = Math.PI / 2;
    bumper.position.set(0, wr * 1.14, -1.04);
    bodyTilt.add(bumper);

    // Articulated ATV steering stem & handlebars
    const stemPivot = new THREE.Group();
    stemPivot.position.set(0, wr * 1.98, -0.44);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 1.14, 12), chromeMat);
    bar.rotation.z = Math.PI / 2;
    stemPivot.add(bar);
    [-0.48, 0.48].forEach((gx) => {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.22, 10), tireMat);
      grip.rotation.z = Math.PI / 2;
      grip.position.set(gx, 0, 0.03);
      stemPivot.add(grip);
    });
    bodyTilt.add(stemPivot);
    steeringPivot = stemPivot;
    steeringAxis = 'y';

    [-0.45 * bw, 0.45 * bw].forEach((hx) => {
      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.115, 12, 10), headLightMat);
      hl.scale.set(1, 1, 0.5);
      hl.position.set(hx, wr * 1.5, -1.1);
      bodyTilt.add(hl);
    });
    const tl = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.72 * bw, 6, 10), tailLightMat);
    tl.rotation.z = Math.PI / 2;
    tl.position.set(0, wr * 1.48, 1.12);
    bodyTilt.add(tl);

    const rack = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.96 * bw, 6, 10), accentMat);
    rack.rotation.z = Math.PI / 2;
    rack.position.set(0, wr * 1.72, 0.88);
    bodyTilt.add(rack);

    makeExhaustPipe(-0.38, wr * 1.32, 1.06, 0.1);
    makeExhaustPipe(0.38, wr * 1.32, 1.06, 0.1);

    builtDriver = addDriverWithCharacter(
      bodyTilt,
      wr * 1.72,
      0.18,
      characterId,
      helmetMat,
      suitMat,
      visorMat,
      accentMat,
      isGhost,
      -0.16,
      true,
      0.44,
      -0.02,
      -0.58
    );

    mountWheel(-0.98 * bw, wr, -0.78 * nl, wr, 0.6, true);
    mountWheel(0.98 * bw, wr, -0.78 * nl, wr, 0.6, true);
    mountWheel(-1.02 * bw, wr * 1.08, 0.78, wr * 1.08, 0.66, false);
    mountWheel(1.02 * bw, wr * 1.08, 0.78, wr * 1.08, 0.66, false);
  } else if (spec.category === 'hover') {
    const skirt = new THREE.Mesh(new THREE.CapsuleGeometry(0.92 * bw, 1.12, 10, 20), chassisMat);
    skirt.scale.set(1.0, 0.24, 1.2);
    skirt.rotation.x = Math.PI / 2;
    skirt.position.set(0, 0.26, 0);
    skirt.castShadow = !isGhost;
    bodyTilt.add(skirt);

    const glowSkirt = new THREE.Mesh(new THREE.TorusGeometry(1.0 * bw, 0.048, 8, 28), driftGlowMat);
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

    const hull = new THREE.Mesh(new THREE.SphereGeometry(0.86 * bw, 24, 16), bodyMat);
    hull.scale.set(0.96, 0.4, 1.56);
    hull.position.set(0, 0.56, -0.05);
    hull.castShadow = !isGhost;
    bodyTilt.add(hull);

    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(0.64 * bw, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.48),
      glassMat
    );
    canopy.scale.set(0.9, 0.56, 1.36);
    canopy.position.set(0, 0.62, -0.52);
    bodyTilt.add(canopy);

    // Side aero winglets
    [-0.9 * bw, 0.9 * bw].forEach((wx) => {
      const winglet = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.68, 6, 10), accentMat);
      winglet.rotation.x = Math.PI / 2;
      winglet.scale.set(0.85, 1.0, 0.45);
      winglet.position.set(wx, 0.52, 0.18);
      bodyTilt.add(winglet);
    });

    [-0.58 * bw, 0.58 * bw].forEach((tx) => {
      const duct = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.1, 12, 24), accentMat);
      duct.position.set(tx, 0.72, 1.08);
      bodyTilt.add(duct);

      const core = new THREE.Mesh(
        new THREE.CircleGeometry(0.27, 16),
        new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide })
      );
      core.position.set(tx, 0.72, 1.12);
      bodyTilt.add(core);
    });

    const hl = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.74 * bw, 6, 10), headLightMat);
    hl.rotation.z = Math.PI / 2;
    hl.position.set(0, 0.56, -1.34);
    bodyTilt.add(hl);
    const tl = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.9 * bw, 6, 10), tailLightMat);
    tl.rotation.z = Math.PI / 2;
    tl.position.set(0, 0.56, 1.2);
    bodyTilt.add(tl);

    makeExhaustPipe(-0.58 * bw, 0.68, 1.12, 0.04);
    makeExhaustPipe(0.58 * bw, 0.68, 1.12, 0.04);

    const yoke = new THREE.Group();
    yoke.position.set(0, 0.92, -0.34);
    yoke.rotation.x = 0.35;
    const yokeBar = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.045, 0.045), accentMat);
    yoke.add(yokeBar);
    [-0.17, 0.17].forEach((yx) => {
      const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.14, 4, 8), chassisMat);
      grip.position.set(yx, 0.02, 0);
      yoke.add(grip);
    });
    bodyTilt.add(yoke);
    steeringPivot = yoke;
    steeringAxis = 'z';

    builtDriver = addDriverWithCharacter(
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
    // 'kart' & 'bolide' — iconic Mario Kart rounded glossy sculpted chassis!
    const isBolide = spec.category === 'bolide';
    const panLen = isBolide ? 1.38 : 1.18;
    const panShape = new THREE.Shape();
    panShape.moveTo(-0.7 * bw, -panLen * 0.85);
    panShape.quadraticCurveTo(0, -panLen * 1.15, 0.7 * bw, -panLen * 0.85);
    panShape.lineTo(0.76 * bw, panLen * 0.85);
    panShape.quadraticCurveTo(0, panLen * 1.08, -0.76 * bw, panLen * 0.85);
    panShape.closePath();
    const floorGeo = new THREE.ExtrudeGeometry(panShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.055,
      bevelSize: 0.055,
      bevelSegments: 3,
    });
    floorGeo.rotateX(Math.PI / 2);
    const floor = new THREE.Mesh(floorGeo, chassisMat);
    floor.position.set(0, wr * 1.0, 0);
    floor.castShadow = !isGhost;
    floor.receiveShadow = !isGhost;
    bodyTilt.add(floor);

    // Bulbous curved Mario-Kart nose cowling with smooth bevels
    const noseShape = new THREE.Shape();
    noseShape.moveTo(-0.58 * bw, -0.16);
    noseShape.quadraticCurveTo(0, -0.24, 0.58 * bw, -0.16);
    noseShape.quadraticCurveTo(0.5 * bw, 0.24, 0, 0.34);
    noseShape.quadraticCurveTo(-0.5 * bw, 0.24, -0.58 * bw, -0.16);
    noseShape.closePath();

    const noseGeo = new THREE.ExtrudeGeometry(noseShape, {
      depth: 1.54 * nl,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.11,
      bevelSegments: 5,
    });
    const nose = new THREE.Mesh(noseGeo, bodyMat);
    nose.rotation.x = Math.PI / 2 - 0.09;
    nose.position.set(0, wr * 0.96 + 0.36, -1.08 * nl);
    nose.castShadow = !isGhost;
    bodyTilt.add(nose);

    // Curved glossy hood dome for unmistakably plump cartoon Mario Kart silhouette
    const hoodDome = new THREE.Mesh(new THREE.SphereGeometry(0.56 * bw, 20, 14), bodyMat);
    hoodDome.scale.set(1.0, 0.42, 1.32);
    hoodDome.position.set(0, wr * 1.24, -0.58 * nl);
    bodyTilt.add(hoodDome);

    // Center racing stripe & glossy front number roundel emblem
    const stripe = new THREE.Mesh(new THREE.CapsuleGeometry(0.08 * bw, 1.1 * nl, 6, 10), accentMat);
    stripe.rotation.x = Math.PI / 2 + 0.08;
    stripe.scale.set(1.4, 1.0, 0.22);
    stripe.position.set(0, wr * 1.46, -0.45 * nl);
    bodyTilt.add(stripe);

    const roundel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.036, 20),
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        roughness: 0.18,
        clearcoat: 0.85,
        ...(isGhost ? { transparent: true, opacity: 0.35 } : {}),
      })
    );
    roundel.position.set(0, wr * 1.43, -0.82 * nl);
    roundel.rotation.x = 0.2;
    bodyTilt.add(roundel);

    // Curved tinted mini windshield
    const windshield = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.45, 0.23, 18, 1, true, Math.PI * 0.68, Math.PI * 0.64),
      glassMat
    );
    windshield.position.set(0, wr * 1.66, -0.3 * nl);
    windshield.rotation.x = -0.36;
    bodyTilt.add(windshield);

    // Curved front bumper / splitter wing with rounded endplates
    const frontWingW = isBolide ? 2.02 * bw : 1.76 * bw;
    const fWing = new THREE.Mesh(makeAirfoilGeo(frontWingW, 0.42, 0.095), bodyMat);
    fWing.position.set(0, wr * 0.88, -1.24 * nl);
    fWing.castShadow = !isGhost;
    bodyTilt.add(fWing);

    [-frontWingW * 0.5, frontWingW * 0.5].forEach((ex) => {
      const plate = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.36, 6, 10), accentMat);
      plate.rotation.x = Math.PI / 2;
      plate.scale.set(0.65, 1.0, 2.2);
      plate.position.set(ex, wr * 0.98, -1.22 * nl);
      bodyTilt.add(plate);
    });

    // Plump sculpted sidepods with rounded air scoops
    [-0.78 * bw, 0.78 * bw].forEach((sx) => {
      const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, isBolide ? 1.24 : 0.98, 10, 14), bodyMat);
      pod.rotation.x = Math.PI / 2;
      pod.scale.set(1.18, 1.0, 0.82);
      pod.position.set(sx, wr * 1.12, 0.04);
      pod.castShadow = !isGhost;
      bodyTilt.add(pod);

      const scoop = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 8, 14), accentMat);
      scoop.scale.set(1.25, 0.78, 1);
      scoop.position.set(sx, wr * 1.13, isBolide ? -0.68 : -0.54);
      bodyTilt.add(scoop);

      const intakeCore = new THREE.Mesh(new THREE.CircleGeometry(0.13, 12), chassisMat);
      intakeCore.scale.set(1.2, 0.72, 1);
      intakeCore.rotation.y = Math.PI;
      intakeCore.position.set(sx, wr * 1.13, isBolide ? -0.685 : -0.545);
      bodyTilt.add(intakeCore);

      const strip = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 1.05, 4, 8), driftGlowMat);
      strip.rotation.x = Math.PI / 2;
      strip.position.set(sx + (sx > 0 ? 0.17 : -0.17), wr * 0.84, 0.06);
      bodyTilt.add(strip);
    });

    // Round glossy LED headlights with chrome bezels
    [-0.36 * bw, 0.36 * bw].forEach((hx) => {
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.028, 8, 16), chromeMat);
      bezel.position.set(hx, wr * 1.28, -1.08 * nl);
      bodyTilt.add(bezel);

      const hl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), headLightMat);
      hl.scale.set(1, 1, 0.35);
      hl.position.set(hx, wr * 1.28, -1.1 * nl);
      bodyTilt.add(hl);
    });

    // Rounded rear engine cowl + glowing brake light bar
    const cowl = new THREE.Mesh(new THREE.SphereGeometry(0.5 * bw, 22, 16), bodyMat);
    cowl.scale.set(1.18, 0.72, isBolide ? 1.45 : 1.18);
    cowl.position.set(0, wr * 1.34, isBolide ? 0.84 : 0.74);
    cowl.castShadow = !isGhost;
    bodyTilt.add(cowl);

    const tailBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.78 * bw, 6, 10), tailLightMat);
    tailBar.rotation.z = Math.PI / 2;
    tailBar.position.set(0, wr * 1.28, isBolide ? 1.36 : 1.2);
    bodyTilt.add(tailBar);

    // Sculpted bucket seat + chrome roll hoop
    const seatBack = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.24, 8, 14), chassisMat);
    seatBack.scale.set(1.24, 1.0, 0.44);
    seatBack.position.set(0, wr * 1.46, 0.36);
    seatBack.rotation.x = -0.18;
    bodyTilt.add(seatBack);

    const rollArch = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.058, 10, 20, Math.PI), chromeMat);
    rollArch.position.set(0, wr * 1.72, 0.46);
    rollArch.rotation.x = -0.14;
    bodyTilt.add(rollArch);

    // Sculpted rear diffuser with rounded vertical strakes
    const diffBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.92 * bw, 6, 10), chassisMat);
    diffBase.rotation.z = Math.PI / 2;
    diffBase.scale.set(1, 1, 0.7);
    diffBase.position.set(0, wr * 0.92, isBolide ? 1.28 : 1.12);
    bodyTilt.add(diffBase);
    [-0.36, -0.12, 0.12, 0.36].forEach((fx) => {
      const fin = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.18, 4, 8), chassisMat);
      fin.rotation.x = -0.24;
      fin.position.set(fx, wr * 0.94, isBolide ? 1.3 : 1.14);
      bodyTilt.add(fin);
    });

    // Swept curved airfoil rear spoiler with glossy rounded endplates
    const spScale = spec.spoilerScale;
    const spZ = isBolide ? 1.24 : 1.1;
    [-0.54 * bw, 0.54 * bw].forEach((sx) => {
      const strut = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.48, 6, 10), chassisMat);
      strut.position.set(sx, wr * 1.56, spZ - 0.08);
      strut.rotation.x = 0.2;
      strut.scale.set(0.75, 1.0, 1.45);
      bodyTilt.add(strut);
    });

    const spoiler = new THREE.Mesh(makeAirfoilGeo(1.66 * bw * spScale, 0.44, 0.09), bodyMat);
    spoiler.position.set(0, wr * 1.86, spZ);
    spoiler.rotation.x = -0.14;
    spoiler.castShadow = !isGhost;
    bodyTilt.add(spoiler);

    if (isBolide) {
      const upperFlap = new THREE.Mesh(makeAirfoilGeo(1.58 * bw * spScale, 0.28, 0.07), accentMat);
      upperFlap.position.set(0, wr * 2.04, spZ + 0.08);
      upperFlap.rotation.x = -0.24;
      bodyTilt.add(upperFlap);
    }

    [-0.84 * bw * spScale, 0.84 * bw * spScale].forEach((ex) => {
      const ep = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.24, 6, 10), accentMat);
      ep.rotation.x = Math.PI / 2;
      ep.scale.set(0.28, 1.0, 1.25);
      ep.position.set(ex, wr * 1.88, spZ);
      bodyTilt.add(ep);
    });

    // Twin flared chrome exhaust pipes!
    makeExhaustPipe(-0.34, wr * 1.38, spZ + 0.06, 0.14);
    makeExhaustPipe(0.34, wr * 1.38, spZ + 0.06, 0.14);

    // Visible steering column & 3-spoke glossy steering wheel on pivot!
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.42, 10), chassisMat);
    col.rotation.x = 0.65;
    col.position.set(0, wr * 1.48, -0.42);
    bodyTilt.add(col);

    const swPivot = new THREE.Group();
    swPivot.position.set(0, wr * 1.62, -0.26);
    swPivot.rotation.x = 0.42;
    const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.032, 8, 20), chassisMat);
    swPivot.add(swRim);
    const swTopMark = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.034, 6, 8, 0.55), accentMat);
    swTopMark.rotation.z = Math.PI * 0.5 - 0.275;
    swPivot.add(swTopMark);
    const swCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 12), chromeMat);
    swCenter.rotation.x = Math.PI / 2;
    swPivot.add(swCenter);
    for (let s = 0; s < 3; s++) {
      const sa = (s / 3) * Math.PI * 2 + Math.PI / 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.14, 0.03), rimMat);
      spoke.position.set(Math.cos(sa) * 0.075, Math.sin(sa) * 0.075, 0);
      spoke.rotation.z = sa - Math.PI / 2;
      swPivot.add(spoke);
    }
    bodyTilt.add(swPivot);
    steeringPivot = swPivot;
    steeringAxis = 'z';

    builtDriver = addDriverWithCharacter(
      bodyTilt,
      wr * 1.32,
      0.08,
      characterId,
      helmetMat,
      suitMat,
      visorMat,
      accentMat,
      isGhost,
      -0.06,
      true,
      0.16,
      -0.06,
      -0.34
    );

    // Wide plump arcade wheels mounted on root (contact stays planted during suspension bounce!)
    mountWheel(-0.92 * bw, wr * 0.94, -0.82 * nl, wr * 0.94, 0.36, true);
    mountWheel(0.92 * bw, wr * 0.94, -0.82 * nl, wr * 0.94, 0.36, true);
    mountWheel(-1.0 * bw, wr * 1.15, isBolide ? 0.94 : 0.78, wr * 1.15, 0.5, false);
    mountWheel(1.0 * bw, wr * 1.15, isBolide ? 0.94 : 0.78, wr * 1.15, 0.5, false);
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

  if (!isGhost) {
    const tailHaloMat = new THREE.SpriteMaterial({
      map: getSharedTailGlowTex(),
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const halfSpread = spec.category === 'moto' ? 0.12 : 0.44;
    const offsets = spec.category === 'moto' ? [0] : [-halfSpread, halfSpread];
    const tailY = spec.category === 'moto' ? wr * 1.88 : spec.category === 'buggy' ? wr * 1.38 : wr * 1.28;
    const tailZ = spec.category === 'moto' ? 1.22 : spec.category === 'bolide' ? 1.42 : 1.28;
    for (const ox of offsets) {
      const th = new THREE.Sprite(tailHaloMat);
      th.position.set(ox, tailY, tailZ);
      th.scale.set(0.46, 0.38, 1);
      bodyTilt.add(th);
    }
  }

  return {
    root,
    bodyTilt,
    wheelBaseY,
    frontWheels,
    allWheelMeshes,
    steeringPivot,
    steeringAxis,
    driverGroup: builtDriver.driverGroup,
    armLeftPivot: builtDriver.armLeftPivot,
    armRightPivot: builtDriver.armRightPivot,
    scarfTail: builtDriver.scarfTail,
    exhaustLeft: exhaustAnchors[0],
    exhaustRight: exhaustAnchors[1],
    exhaustGlowLeft: exhaustGlows[0],
    exhaustGlowRight: exhaustGlows[1],
    exhaustGlowMat,
    exhaustGroundGlow,
    exhaustGroundGlowMat,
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
    metalness: 0.18,
    roughness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.85,
  });
  const suitMat = new THREE.MeshStandardMaterial({
    color: char.suitHex,
    metalness: 0.12,
    roughness: 0.56,
  });
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: char.visorHex,
    metalness: 0.92,
    roughness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.0,
  });
  const accentMat = new THREE.MeshPhysicalMaterial({
    color: char.suitHex,
    metalness: 0.5,
    roughness: 0.16,
    clearcoat: 0.95,
    envMapIntensity: 1.55,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.18,
    roughness: 0.46,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: '#f1f5f9',
    roughness: 0.72,
  });

  [-0.145, 0.145].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.26, 8, 12), suitMat);
    leg.position.set(lx, 0.34, 0);
    leg.castShadow = true;
    root.add(leg);

    const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.15, 8, 12), bootMat);
    boot.rotation.x = Math.PI / 2;
    boot.position.set(lx, 0.1, -0.04);
    root.add(boot);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.038, 0.36), soleMat);
    sole.position.set(lx, 0.025, -0.04);
    root.add(sole);
  });

  [-0.36, 0.36].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.084, 0.23, 8, 12), suitMat);
    arm.position.set(ax, 0.74, -0.01);
    arm.rotation.z = ax > 0 ? -0.36 : 0.36;
    arm.rotation.x = -0.14;
    root.add(arm);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.108, 12, 10), helmetMat);
    glove.position.set(ax > 0 ? ax + 0.095 : ax - 0.095, 0.57, -0.08);
    root.add(glove);
  });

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
