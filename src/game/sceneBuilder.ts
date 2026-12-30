import * as THREE from 'three';
import {
  createAsphaltTextures,
  createBannerTexture,
  createBarkTexture,
  createBoostPadTexture,
  createCactusRibTexture,
  createCheckeredTexture,
  createCityWindowTexture,
  createContactShadowTexture,
  createFoliageTexture,
  createGlowSpriteTexture,
  createGrandstandCrowdTexture,
  createGroundBumpTexture,
  createGroundNoiseTexture,
  createLavaTexture,
  createMysteryBoxTexture,
  createRockStrataTexture,
  createSandstoneBlockTexture,
  createSkyGradientMaterial,
  createSnowIceTexture,
  createSponsorBoardTexture,
  createSunFlareTexture,
  createWaterRippleTexture,
} from './textures';
import { normalizeAngleDiff, sampleTrackAtT, type TrackSample } from './trackMath';
import type { CircuitDef } from './types';

export interface SceneAssets {
  boostPadTex: THREE.CanvasTexture;
  itemBoxes: { mesh: THREE.Group; sample: TrackSample; t: number; respawnTimer: number }[];
  coinMeshes: { mesh: THREE.Mesh; sample: TrackSample; lateral: number; t: number; respawnTimer: number }[];
  obstacleMeshes: THREE.Object3D[];
  startLightMats: THREE.MeshBasicMaterial[];
  animatedWater?: THREE.Mesh;
  cloudGroup?: THREE.Group;
  skyMat: THREE.ShaderMaterial;
  sunLight: THREE.DirectionalLight;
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

  const totalPuffs = count * 5;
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

function buildRoadRibbonWithKerbs(
  samples: TrackSample[],
  halfWidth: number,
  roadMat: THREE.Material,
  kerbPrimaryMat: THREE.Material,
  kerbSecondaryMat: THREE.Material,
  kerbRedMat: THREE.Material,
  kerbWhiteMat: THREE.Material,
  skirtMat: THREE.Material,
  iceMat: THREE.Material,
  mudMat: THREE.Material,
  railMat: THREE.Material,
  postMat: THREE.Material,
  biome: CircuitDef['biome']
): THREE.Group {
  const group = new THREE.Group();
  const n = samples.length;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const skirtPos: number[] = [];
  const skirtIdx: number[] = [];

  for (let i = 0; i <= n; i++) {
    const s = samples[i % n];
    const bankLift = Math.sin(s.bank) * halfWidth * 0.45;
    const lx = s.x - s.rx * halfWidth;
    const lz = s.z - s.rz * halfWidth;
    const ly = s.y + 0.08 - bankLift;
    const rx = s.x + s.rx * halfWidth;
    const rz = s.z + s.rz * halfWidth;
    const ry = s.y + 0.08 + bankLift;

    positions.push(lx, ly, lz, rx, ry, rz);
    uvs.push(0, (i / n) * 92, 1, (i / n) * 92);

    skirtPos.push(
      lx, ly - 0.1, lz,
      lx - s.rx * 2.8, Math.min(-6, ly - 14), lz - s.rz * 2.8,
      rx, ry - 0.1, rz,
      rx + s.rx * 2.8, Math.min(-6, ry - 14), rz + s.rz * 2.8
    );

    if (i < n) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      const sa = i * 4;
      skirtIdx.push(sa, sa + 4, sa + 1, sa + 1, sa + 4, sa + 5);
      skirtIdx.push(sa + 2, sa + 3, sa + 6, sa + 3, sa + 7, sa + 6);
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

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute('position', new THREE.Float32BufferAttribute(skirtPos, 3));
  skirtGeo.setIndex(skirtIdx);
  skirtGeo.computeVertexNormals();
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.receiveShadow = true;
  group.add(skirtMesh);

  // Sleek low-profile beveled rumble strips (vibreurs) flush along asphalt shoulders
  const kerbGeo = new THREE.BoxGeometry(0.95, 0.14, 3.85);
  const perColorCount = Math.ceil(n / 2) * 2;
  const kInstA = new THREE.InstancedMesh(kerbGeo, kerbPrimaryMat, perColorCount);
  const kInstB = new THREE.InstancedMesh(kerbGeo, kerbSecondaryMat, perColorCount);
  const kInstRed = new THREE.InstancedMesh(kerbGeo, kerbRedMat, perColorCount);
  const kInstWhite = new THREE.InstancedMesh(kerbGeo, kerbWhiteMat, perColorCount);

  const railGeo = new THREE.BoxGeometry(0.28, 0.48, 1.0);
  const postGeo = new THREE.BoxGeometry(0.26, 1.05, 0.26);
  const railMatrices: THREE.Matrix4[] = [];
  const postMatrices: THREE.Matrix4[] = [];

  const dummy = new THREE.Object3D();
  let ia = 0;
  let ib = 0;
  let iRed = 0;
  let iWhite = 0;

  const icePositions: TrackSample[] = [];
  const mudPositions: TrackSample[] = [];

  for (let i = 0; i < n; i++) {
    const prevS = samples[(i - 2 + n) % n];
    const s = samples[i];
    const nextS = samples[(i + 1) % n];
    const aheadS = samples[(i + 2) % n];
    if (s.isIce) icePositions.push(s);
    if (s.isMud) mudPositions.push(s);
    const yaw = Math.atan2(-s.tx, -s.tz);
    const yawPrev = Math.atan2(-prevS.tx, -prevS.tz);
    const yawAhead = Math.atan2(-aheadS.tx, -aheadS.tz);
    const curvature = Math.abs(normalizeAngleDiff(yawAhead - yawPrev));
    const isCorner = curvature > 0.036 || Math.abs(s.bank) > 0.022;

    const bankLift = Math.sin(s.bank) * halfWidth * 0.45;
    const isElevatedDrop =
      s.y > 4.5 && (biome === 'coast' || biome === 'volcano' || biome === 'canyon' || biome === 'alpine');

    [-1, 1].forEach((side) => {
      if (isCorner) {
        const target = i % 2 === 0 ? kInstRed : kInstWhite;
        const idx = i % 2 === 0 ? iRed++ : iWhite++;
        if (idx < perColorCount) {
          dummy.position.set(
            s.x + s.rx * side * (halfWidth + 0.42),
            s.y + 0.08 + side * bankLift,
            s.z + s.rz * side * (halfWidth + 0.42)
          );
          dummy.rotation.set(0, yaw, s.bank * 0.5 - side * 0.09);
          dummy.scale.set(1.22, 1.0, 1.06);
          dummy.updateMatrix();
          target.setMatrixAt(idx, dummy.matrix);
        }
      } else {
        const target = i % 2 === 0 ? kInstA : kInstB;
        const idx = i % 2 === 0 ? ia++ : ib++;
        if (idx < perColorCount) {
          dummy.position.set(
            s.x + s.rx * side * (halfWidth + 0.36),
            s.y + 0.07 + side * bankLift,
            s.z + s.rz * side * (halfWidth + 0.36)
          );
          dummy.rotation.set(0, yaw, s.bank * 0.5 - side * 0.07);
          dummy.scale.set(1, 0.9, 1);
          dummy.updateMatrix();
          target.setMatrixAt(idx, dummy.matrix);
        }
      }

      if (!isElevatedDrop) {
        const railOffset = halfWidth + 4.3;
        const p1x = s.x + s.rx * side * railOffset;
        const p1z = s.z + s.rz * side * railOffset;
        const p1y = s.y + side * bankLift;
        const nextBank = Math.sin(nextS.bank) * halfWidth * 0.45;
        const p2x = nextS.x + nextS.rx * side * railOffset;
        const p2z = nextS.z + nextS.rz * side * railOffset;
        const p2y = nextS.y + side * nextBank;
        const segLen = Math.hypot(p2x - p1x, p2z - p1z);
        const midX = (p1x + p2x) * 0.5;
        const midY = (p1y + p2y) * 0.5;
        const midZ = (p1z + p2z) * 0.5;
        const segYaw = Math.atan2(-(p2x - p1x), -(p2z - p1z));

        dummy.position.set(midX, midY + 0.8, midZ);
        dummy.rotation.set(0, segYaw, 0);
        dummy.scale.set(1, 1, segLen + 0.38);
        dummy.updateMatrix();
        railMatrices.push(dummy.matrix.clone());

        if (i % 2 === 0) {
          dummy.position.set(
            s.x + s.rx * side * (railOffset + 0.14),
            p1y + 0.46,
            s.z + s.rz * side * (railOffset + 0.14)
          );
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          postMatrices.push(dummy.matrix.clone());
        }
      }
    });
  }

  kInstA.count = ia;
  kInstB.count = ib;
  kInstRed.count = iRed;
  kInstWhite.count = iWhite;
  [kInstA, kInstB, kInstRed, kInstWhite].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    if (inst.count > 0) group.add(inst);
  });

  if (railMatrices.length > 0) {
    const railInst = new THREE.InstancedMesh(railGeo, railMat, railMatrices.length);
    const postInst = new THREE.InstancedMesh(postGeo, postMat, postMatrices.length);
    railMatrices.forEach((m, idx) => railInst.setMatrixAt(idx, m));
    postMatrices.forEach((m, idx) => postInst.setMatrixAt(idx, m));
    railInst.instanceMatrix.needsUpdate = true;
    postInst.instanceMatrix.needsUpdate = true;
    railInst.computeBoundingSphere();
    postInst.computeBoundingSphere();
    group.add(railInst, postInst);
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
    group.position.set(ox, s.y, oz);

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
): void {
  const n = samples.length;
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const decorGroup = new THREE.Group();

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
    const s = sampleTrackAtT(samples, t);
    const dist = circuit.roadHalfWidth + 10.6;
    const gx = s.x + s.rx * side * dist;
    const gz = s.z + s.rz * side * dist;
    const yaw = Math.atan2(s.tx, s.tz) + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    addGrandstand(decorGroup, gx, s.y - 0.1, gz, yaw, crowdMat, frameMat, roofMat, isSoftwareGl, len);
    addBlob(gx, s.y + 0.04, gz, len * 0.42);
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
    const dist = circuit.roadHalfWidth + 5.2;
    const bankLift = Math.sin(s.bank) * circuit.roadHalfWidth * 0.45 * outerSide;
    dummy.position.set(s.x + s.rx * outerSide * dist, s.y + bankLift + 0.95, s.z + s.rz * outerSide * dist);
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
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex,
    transparent: true,
    opacity: circuit.biome === 'city' || circuit.biome === 'volcano' ? 0.72 : 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
  const arms = new THREE.InstancedMesh(armGeo, poleMat, lampCount);
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lampCount);
  for (let i = 0; i < lampCount; i++) {
    const s = samples[Math.floor((i / lampCount) * n) % n];
    const side = i % 2 === 0 ? 1 : -1;
    const dist = circuit.roadHalfWidth + 5.7;
    const lx = s.x + s.rx * side * dist;
    const lz = s.z + s.rz * side * dist;
    const bankLift = Math.sin(s.bank) * circuit.roadHalfWidth * 0.45 * side;
    const baseY = s.y + bankLift;
    const yaw = Math.atan2(-s.tx, -s.tz);

    dummy.position.set(lx, baseY + 3.7, lz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);

    const inX = lx - s.rx * side * 0.92;
    const inZ = lz - s.rz * side * 0.92;
    dummy.position.set(inX, baseY + 7.35, inZ);
    dummy.rotation.set(0, yaw, 0);
    dummy.updateMatrix();
    arms.setMatrixAt(i, dummy.matrix);

    const bx = lx - s.rx * side * 1.68;
    const bz = lz - s.rz * side * 1.68;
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
  poles.castShadow = !isSoftwareGl;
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
  const flagPalette = ['#ef233c', '#ffd60a', '#00b4d8', '#22c55e', '#f97316', '#a855f7'];
  for (let i = 0; i < flagCount; i++) {
    const s = samples[Math.floor(((i + 0.5) / flagCount) * n) % n];
    const side = i % 2 === 0 ? -1 : 1;
    const dist = circuit.roadHalfWidth + 6.8;
    const fx = s.x + s.rx * side * dist;
    const fz = s.z + s.rz * side * dist;
    const yaw = Math.atan2(-s.tx, -s.tz);
    dummy.position.set(fx, s.y + 3.0, fz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    fPoles.setMatrixAt(i, dummy.matrix);

    dummy.position.set(fx + s.rx * side * 1.05, s.y + 5.2, fz + s.rz * side * 1.05);
    dummy.rotation.set(0, yaw + 0.25, 0);
    dummy.updateMatrix();
    fBanners.setMatrixAt(i, dummy.matrix);
    tint.set(flagPalette[i % flagPalette.length]);
    fBanners.setColorAt(i, tint);
  }
  fPoles.instanceMatrix.needsUpdate = true;
  fBanners.instanceMatrix.needsUpdate = true;
  if (fBanners.instanceColor) fBanners.instanceColor.needsUpdate = true;
  fPoles.castShadow = !isSoftwareGl;
  fBanners.castShadow = !isSoftwareGl;
  fPoles.computeBoundingSphere();
  fBanners.computeBoundingSphere();
  decorGroup.add(fPoles, fBanners);

  scene.add(decorGroup);
}

function populateBiomeScenery(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  circuit: CircuitDef,
  samples: TrackSample[],
  isSoftwareGl: boolean
): THREE.Mesh | undefined {
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const n = samples.length;
  let animatedWater: THREE.Mesh | undefined;

  // Grounded contact shadow blobs collector (crisp ambient grounding on EVERY device!)
  const shadowBlobs: { x: number; y: number; z: number; r: number }[] = [];
  const addBlob = (x: number, y: number, z: number, r: number) => {
    shadowBlobs.push({ x, y, z, r });
  };

  const isClearOfTrack = (x: number, z: number, clearance: number) => {
    const minSq = clearance * clearance;
    for (let k = 0; k < n; k += 2) {
      const sp = samples[k];
      const dx = x - sp.x;
      const dz = z - sp.z;
      if (dx * dx + dz * dz < minSq) return false;
    }
    return true;
  };

  const safeOffset = (i: number, minPad: number, extra: number) => {
    const s = samples[i % n];
    const side = i % 2 === 0 ? 1 : -1;
    const dist = circuit.roadHalfWidth + minPad + (((i * 37) % 100) / 100) * extra;
    const x = s.x + s.rx * side * dist;
    const z = s.z + s.rz * side * dist;
    return {
      x,
      z,
      y: Math.min(0, s.y - 0.5),
      side,
      s,
      clear: isClearOfTrack(x, z, circuit.roadHalfWidth + 11.5),
    };
  };

  // Add universal grandstands, chevron corner boards, glowing lamps & festival flags on ALL circuits
  addUniversalTracksideDecor(scene, renderer, circuit, samples, isSoftwareGl, addBlob);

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
    mesas.castShadow = !isSoftwareGl;
    mesas.receiveShadow = true;
    mids.castShadow = !isSoftwareGl;
    mids.receiveShadow = true;
    caps.receiveShadow = true;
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
      const arch = new THREE.Mesh(new THREE.TorusGeometry(circuit.roadHalfWidth + 6.5, 2.35, 12, 24, Math.PI), archMat);
      arch.position.set(s.x, s.y - 0.5, s.z);
      arch.rotation.y = Math.atan2(-s.tx, -s.tz);
      arch.castShadow = !isSoftwareGl;
      arch.receiveShadow = true;
      scene.add(arch);
    });

    // Scattered natural desert boulders alongside mesas & shoulders
    const rockGeo = new THREE.DodecahedronGeometry(2.2, 1);
    const rockMat = new THREE.MeshStandardMaterial({
      color: '#c26538',
      map: strataTex,
      bumpMap: strataTex,
      bumpScale: 0.35,
      roughness: 0.9,
    });
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, 96);
    rocks.castShadow = !isSoftwareGl;
    rocks.receiveShadow = true;
    for (let i = 0; i < 96; i++) {
      const p = safeOffset(i * 4 + 3, 7.6, 30);
      const sc = 0.55 + (i % 4) * 0.35;
      dummy.position.set(p.x, 0.7 * sc, p.z);
      dummy.scale.set(sc * 1.35, sc * 0.72, sc * 1.1);
      dummy.rotation.set(i * 0.4, i * 1.1, i * 0.2);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
      addBlob(p.x, -0.2, p.z, 2.8 * sc);
    }
    rocks.instanceMatrix.needsUpdate = true;
    rocks.computeBoundingSphere();
    scene.add(rocks);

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
    cacti.castShadow = !isSoftwareGl;
    cacti.receiveShadow = true;
    arms.castShadow = !isSoftwareGl;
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
    const shrubGeo = new THREE.SphereGeometry(1.4, 10, 8);
    const shrubMat = new THREE.MeshStandardMaterial({ map: shrubTex, roughness: 0.78 });
    const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, 110);
    shrubs.castShadow = !isSoftwareGl;
    shrubs.receiveShadow = true;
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
    const waterGeo = new THREE.PlaneGeometry(1500, 1500, 28, 28);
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
    const crownGeo = new THREE.SphereGeometry(2.65, 12, 10);
    const crownMat = new THREE.MeshPhysicalMaterial({ map: palmTex, roughness: 0.42, clearcoat: 0.25, envMapIntensity: 0.5 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 140);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, 140 * 3);
    trunks.castShadow = !isSoftwareGl;
    crowns.castShadow = !isSoftwareGl;
    crowns.receiveShadow = true;
    let cIdx = 0;
    for (let i = 0; i < 140; i++) {
      const p = safeOffset(i * 3 + 1, 7.0, 26);
      const sc = 0.8 + (i % 5) * 0.16;
      dummy.position.set(p.x, 4.2 * sc, p.z);
      dummy.scale.setScalar(sc);
      dummy.rotation.set(0.09 * p.side, i * 1.1, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      for (let f = 0; f < 3; f++) {
        const fa = i * 0.8 + f * ((Math.PI * 2) / 3);
        dummy.position.set(p.x + Math.cos(fa) * 1.2 * sc, (8.6 + (f === 0 ? 0.5 : 0)) * sc, p.z + Math.sin(fa) * 1.2 * sc);
        dummy.scale.set(sc * 1.38, sc * 0.42, sc * 0.72);
        dummy.rotation.set(0.18, -fa, 0);
        dummy.updateMatrix();
        crowns.setMatrixAt(cIdx, dummy.matrix);
        tint.set('#16c47f').offsetHSL((i % 3) * 0.02, 0, ((f - 1) * 0.05));
        crowns.setColorAt(cIdx, tint);
        cIdx++;
      }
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
    towers.castShadow = !isSoftwareGl;
    towers.receiveShadow = true;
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
        new THREE.TorusGeometry(circuit.roadHalfWidth + 2.5, 0.48, 12, 28, Math.PI),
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
    const peaks = new THREE.InstancedMesh(peakGeo, peakMat, 36);
    peaks.receiveShadow = true;
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const dist = 330 + (i % 4) * 52;
      const sc = 0.9 + (i % 5) * 0.28;
      dummy.position.set(Math.cos(a) * dist, 38 * sc - 2, Math.sin(a) * dist);
      dummy.scale.set(sc * 1.15, sc * 1.25, sc);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.updateMatrix();
      peaks.setMatrixAt(i, dummy.matrix);
    }
    peaks.instanceMatrix.needsUpdate = true;
    peaks.computeBoundingSphere();
    scene.add(peaks);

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
    trunks.castShadow = !isSoftwareGl;
    tier1.castShadow = !isSoftwareGl;
    tier1.receiveShadow = true;
    tier2.castShadow = !isSoftwareGl;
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
    const lavaGeo = new THREE.PlaneGeometry(1500, 1500);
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
    const spires = new THREE.InstancedMesh(spireGeo, spireMat, 90);
    spires.castShadow = !isSoftwareGl;
    spires.receiveShadow = true;
    for (let i = 0; i < 90; i++) {
      const p = safeOffset(i * 4 + 2, 10, 46);
      const sc = 0.75 + (i % 6) * 0.25;
      dummy.position.set(p.x, 4.5 * sc - 2, p.z);
      dummy.scale.set(sc * 1.1, sc * 1.85, sc);
      dummy.rotation.set(((i % 3) - 1) * 0.14, i * 0.8, 0);
      dummy.updateMatrix();
      spires.setMatrixAt(i, dummy.matrix);
      addBlob(p.x, -2.0, p.z, 9.5 * sc);
    }
    spires.instanceMatrix.needsUpdate = true;
    spires.computeBoundingSphere();
    scene.add(spires);
  } else if (circuit.biome === 'autumn') {
    const mapleTex = createFoliageTexture(renderer, '#e85d04', '#ffd166', '#9b2226');
    const trunkGeo = new THREE.CylinderGeometry(0.45, 0.74, 6.2, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b3e26', map: barkTex, roughness: 0.84 });
    const crownGeo = new THREE.SphereGeometry(3.4, 12, 10);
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
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, tCount * 2);
    trunks.castShadow = !isSoftwareGl;
    crowns.castShadow = !isSoftwareGl;
    crowns.receiveShadow = true;
    const autumnPalette = ['#e63946', '#f77f00', '#fcbf49', '#e85d04', '#dc2f02'];
    let cIdx = 0;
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
      dummy.rotation.set(0, i * 1.2, 0);
      dummy.updateMatrix();
      crowns.setMatrixAt(cIdx, dummy.matrix);
      tint.set(autumnPalette[i % autumnPalette.length]);
      crowns.setColorAt(cIdx++, tint);

      dummy.position.set(p.x + Math.cos(i) * 1.4 * sc, 5.8 * sc, p.z + Math.sin(i) * 1.4 * sc);
      dummy.scale.setScalar(sc * 0.72);
      dummy.updateMatrix();
      crowns.setMatrixAt(cIdx, dummy.matrix);
      tint.set(autumnPalette[(i + 2) % autumnPalette.length]);
      crowns.setColorAt(cIdx++, tint);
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
      const arch = new THREE.Mesh(new THREE.TorusGeometry(circuit.roadHalfWidth + 4.8, 1.05, 10, 20, Math.PI), timberMat);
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
    const pyrPositions = [
      { x: 0, z: -20, sc: 1.55 },
      { x: -115, z: -90, sc: 1.15 },
      { x: 118, z: -120, sc: 1.25 },
      { x: -290, z: 40, sc: 1.65 },
      { x: 300, z: 120, sc: 1.45 },
      { x: 40, z: 295, sc: 1.35 },
    ];
    const pyrs = new THREE.InstancedMesh(pyrGeo, pyrMat, pyrPositions.length);
    const caps = new THREE.InstancedMesh(capGeo, capMat, pyrPositions.length);
    pyrs.castShadow = !isSoftwareGl;
    pyrs.receiveShadow = true;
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
    obs.castShadow = !isSoftwareGl;
    obs.receiveShadow = true;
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
    const crownGeo = new THREE.SphereGeometry(2.5, 10, 8);
    const crownMat = new THREE.MeshPhysicalMaterial({ map: palmTex, roughness: 0.42, clearcoat: 0.25 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 48);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, 48);
    trunks.castShadow = !isSoftwareGl;
    crowns.castShadow = !isSoftwareGl;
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
      dummy.scale.set(sc * 1.25, sc * 0.62, sc * 1.25);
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
    const waterGeo = new THREE.PlaneGeometry(1500, 1500, 24, 24);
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
    umbs.castShadow = !isSoftwareGl;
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
    const crownGeo = new THREE.SphereGeometry(2.6, 12, 10);
    const crownMat = new THREE.MeshPhysicalMaterial({ map: palmTex, roughness: 0.4, clearcoat: 0.25 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 110);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, 110);
    trunks.castShadow = !isSoftwareGl;
    crowns.castShadow = !isSoftwareGl;
    for (let i = 0; i < 110; i++) {
      const p = safeOffset(i * 3 + 1, 8.6, 28);
      const sc = 0.8 + (i % 4) * 0.16;
      dummy.position.set(p.x, 4.2 * sc, p.z);
      dummy.scale.setScalar(sc);
      dummy.rotation.set(0.1 * p.side, i * 1.1, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      dummy.position.set(p.x, 8.5 * sc, p.z);
      dummy.scale.set(sc * 1.3, sc * 0.6, sc * 1.3);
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
    const crownGeo = new THREE.SphereGeometry(3.5, 12, 10);
    const crownMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: sakuraTex,
      roughness: 0.48,
      clearcoat: 0.2,
      envMapIntensity: 0.45,
    });
    const sCount = 165;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, sCount);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, sCount * 2);
    trunks.castShadow = !isSoftwareGl;
    crowns.castShadow = !isSoftwareGl;
    crowns.receiveShadow = true;
    const sakuraPalette = ['#f9a8d4', '#fbcfe8', '#f472b6', '#ffe4e6'];
    let cIdx = 0;
    for (let i = 0; i < sCount; i++) {
      const p = safeOffset(i * 2 + 1, 7.2, 40);
      const sc = 0.8 + (i % 5) * 0.18;
      dummy.position.set(p.x, 2.7 * sc, p.z);
      dummy.scale.setScalar(sc);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, 6.6 * sc, p.z);
      dummy.scale.set(sc * 1.22, sc * 0.88, sc * 1.22);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.updateMatrix();
      crowns.setMatrixAt(cIdx, dummy.matrix);
      tint.set(sakuraPalette[i % sakuraPalette.length]);
      crowns.setColorAt(cIdx++, tint);

      dummy.position.set(p.x + Math.cos(i) * 1.5 * sc, 5.7 * sc, p.z + Math.sin(i) * 1.5 * sc);
      dummy.scale.setScalar(sc * 0.76);
      dummy.updateMatrix();
      crowns.setMatrixAt(cIdx, dummy.matrix);
      tint.set(sakuraPalette[(i + 1) % sakuraPalette.length]);
      crowns.setColorAt(cIdx++, tint);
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
    stands.castShadow = !isSoftwareGl;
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
    const bushGeo = new THREE.SphereGeometry(3.2, 12, 10);
    const bushMat = new THREE.MeshPhysicalMaterial({ map: bushTex, roughness: 0.45, clearcoat: 0.25 });
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, 108);
    bushes.castShadow = !isSoftwareGl;
    bushes.receiveShadow = true;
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

  return animatedWater;
}

export function buildCircuitScene(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  circuit: CircuitDef,
  samples: TrackSample[],
  isSoftwareGl: boolean
): SceneAssets {
  scene.background = new THREE.Color(circuit.skyHorizon);
  // Minimal clear horizon fog — crisp azure clarity (NO dreary/foggy murk!)
  scene.fog = new THREE.FogExp2(circuit.fogColor, circuit.fogDensity);

  const skyMat = createSkyGradientMaterial(circuit.skyTop, circuit.skyHorizon, circuit.sunColor);
  skyMat.uniforms.sunDir.value.set(...circuit.sunPos).normalize();
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(980, 28, 18), skyMat);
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
  sunLight.shadow.mapSize.set(1024, 1024);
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

  // Textured terrain with bump depth & subtle sunlight sheen (never flat plastic!)
  const groundTex = createGroundNoiseTexture(renderer, circuit.groundColor, circuit.groundAccent);
  const groundBump = createGroundBumpTexture(renderer);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: groundTex,
      bumpMap: groundBump,
      bumpScale: 0.28,
      roughness: circuit.biome === 'alpine' ? 0.62 : 0.86,
      metalness: circuit.biome === 'alpine' ? 0.06 : 0.02,
      envMapIntensity: circuit.biome === 'alpine' ? 0.55 : 0.28,
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y =
    circuit.biome === 'coast' || circuit.biome === 'beach'
      ? -0.9
      : circuit.biome === 'volcano'
      ? -2.6
      : -0.3;
  ground.receiveShadow = true;
  scene.add(ground);

  // Rich satin-sheen Mario Kart asphalt with subtle tire marks (no blinding glare)
  const asphalt = createAsphaltTextures(
    renderer,
    circuit.roadColor,
    Boolean(circuit.iceZones?.length),
    circuit.biome === 'city'
  );
  const roadMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: asphalt.map,
    bumpMap: asphalt.bumpMap,
    bumpScale: 0.04,
    roughnessMap: asphalt.roughnessMap,
    roughness: circuit.biome === 'city' ? 0.62 : 0.92,
    metalness: circuit.biome === 'city' ? 0.08 : 0.02,
    clearcoat: circuit.biome === 'city' ? 0.26 : 0.0,
    clearcoatRoughness: circuit.biome === 'city' ? 0.28 : 0.85,
    envMapIntensity: circuit.biome === 'city' ? 0.55 : 0.14,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const kerbMatA = new THREE.MeshPhysicalMaterial({ color: circuit.kerbPrimary, roughness: 0.36, clearcoat: 0.35, envMapIntensity: 0.5 });
  const kerbMatB = new THREE.MeshPhysicalMaterial({ color: circuit.kerbSecondary, roughness: 0.36, clearcoat: 0.35, envMapIntensity: 0.5 });
  const kerbRedMat = new THREE.MeshPhysicalMaterial({ color: '#dc2626', roughness: 0.34, clearcoat: 0.38, envMapIntensity: 0.5 });
  const kerbWhiteMat = new THREE.MeshPhysicalMaterial({ color: '#f8fafc', roughness: 0.34, clearcoat: 0.38, envMapIntensity: 0.5 });
  const skirtMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8, metalness: 0.08, side: THREE.DoubleSide });
  const railMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.76, roughness: 0.26 });
  const postMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.6, roughness: 0.45 });
  const iceMat = new THREE.MeshPhysicalMaterial({
    color: '#bae6fd',
    roughness: 0.06,
    metalness: 0.16,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.68,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mudMat = new THREE.MeshStandardMaterial({
    color: '#713f12',
    roughness: 0.38,
    metalness: 0.14,
    transparent: true,
    opacity: 0.86,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });

  scene.add(
    buildRoadRibbonWithKerbs(
      samples,
      circuit.roadHalfWidth,
      roadMat,
      kerbMatA,
      kerbMatB,
      kerbRedMat,
      kerbWhiteMat,
      skirtMat,
      iceMat,
      mudMat,
      railMat,
      postMat,
      circuit.biome
    )
  );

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

  // Glowing Neon Anti-Gravity Boost Pads
  const boostPadTex = createBoostPadTexture(renderer);
  const boostPadMat = new THREE.MeshBasicMaterial({
    map: boostPadTex,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const padRailMat = new THREE.MeshBasicMaterial({ color: '#00f5ff' });
  const boostPadGeo = new THREE.PlaneGeometry(4.8, 7.0);
  circuit.boostTs.forEach((bt) => {
    const s = sampleTrackAtT(samples, bt);
    const grp = new THREE.Group();
    grp.position.set(s.x, s.y + 0.14, s.z);
    grp.rotation.y = Math.atan2(-s.tx, -s.tz);

    const pad = new THREE.Mesh(boostPadGeo, boostPadMat);
    pad.rotation.x = -Math.PI / 2;
    grp.add(pad);

    [-2.5, 2.5].forEach((rx) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 7.0), padRailMat);
      rail.position.set(rx, 0.12, 0);
      grp.add(rail);
    });
    scene.add(grp);
  });

  // Glossy bright Mario Kart Jump Ramps
  const rampMat = new THREE.MeshPhysicalMaterial({ color: '#00b4d8', emissive: '#0284c7', emissiveIntensity: 0.25, roughness: 0.22, clearcoat: 0.85 });
  const rampGeo = new THREE.BoxGeometry(6.4, 0.92, 5.6);
  circuit.rampTs.forEach((rt) => {
    const s = sampleTrackAtT(samples, rt);
    const ramp = new THREE.Mesh(rampGeo, rampMat);
    ramp.position.set(s.x, s.y + 0.18, s.z);
    ramp.rotation.y = Math.atan2(-s.tx, -s.tz);
    ramp.rotation.x = 0.22;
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
  const boxGlowMat = new THREE.SpriteMaterial({
    map: boxGlowTex,
    transparent: true,
    opacity: 0.65,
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
      grp.position.set(s.x + s.rx * lat, s.y + 1.65, s.z + s.rz * lat);
      scene.add(grp);
      itemBoxes.push({ mesh: grp, sample: { ...s, x: s.x + s.rx * lat, z: s.z + s.rz * lat }, t: it, respawnTimer: 0 });
    });
  });

  // Glowing Floating Golden Coins with Bright Additive Halo Aura
  const coinMeshes: SceneAssets['coinMeshes'] = [];
  const coinGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.18, 16);
  const coinMat = new THREE.MeshPhysicalMaterial({
    color: '#ffe14d',
    emissive: '#f59e0b',
    emissiveIntensity: 0.55,
    metalness: 0.92,
    roughness: 0.12,
    clearcoat: 1.0,
  });
  const coinGlowTex = createGlowSpriteTexture('rgba(255,250,200,0.92)', 'rgba(250,204,21,0.48)');
  const coinGlowMat = new THREE.SpriteMaterial({
    map: coinGlowTex,
    transparent: true,
    opacity: 0.72,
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
      coin.position.set(cx, s.y + 0.98, cz);
      scene.add(coin);
      coinMeshes.push({ mesh: coin, sample: { ...s, x: cx, z: cz }, lateral: arc.lateralOffset, t, respawnTimer: 0 });
    }
  });

  const animatedWater = populateBiomeScenery(scene, renderer, circuit, samples, isSoftwareGl);

  return {
    boostPadTex,
    itemBoxes,
    coinMeshes,
    obstacleMeshes,
    startLightMats,
    animatedWater,
    cloudGroup,
    skyMat,
    sunLight,
  };
}
