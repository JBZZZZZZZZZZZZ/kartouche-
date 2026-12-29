import * as THREE from 'three';
import {
  createAsphaltTextures,
  createBannerTexture,
  createBoostPadTexture,
  createCheckeredTexture,
  createCityWindowTexture,
  createGlowSpriteTexture,
  createGroundNoiseTexture,
  createMysteryBoxTexture,
  createSkyGradientMaterial,
  createSunFlareTexture,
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
    emissiveIntensity: 0.28,
    roughness: 0.88,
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

  // Crisp glossy raised rumble strips (vibreurs) red & white on ALL curves
  const kerbGeo = new THREE.BoxGeometry(1.05, 0.3, 3.85);
  const perColorCount = Math.ceil(n / 2) * 2;
  const kInstA = new THREE.InstancedMesh(kerbGeo, kerbPrimaryMat, perColorCount);
  const kInstB = new THREE.InstancedMesh(kerbGeo, kerbSecondaryMat, perColorCount);
  const kInstRed = new THREE.InstancedMesh(kerbGeo, kerbRedMat, perColorCount);
  const kInstWhite = new THREE.InstancedMesh(kerbGeo, kerbWhiteMat, perColorCount);

  const railGeo = new THREE.BoxGeometry(0.32, 0.58, 1.0);
  const postGeo = new THREE.BoxGeometry(0.32, 1.2, 0.32);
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
            s.x + s.rx * side * (halfWidth + 0.46),
            s.y + 0.16 + side * bankLift,
            s.z + s.rz * side * (halfWidth + 0.46)
          );
          dummy.rotation.set(0, yaw, s.bank * 0.5);
          dummy.scale.set(1.25, 1.08, 1.06);
          dummy.updateMatrix();
          target.setMatrixAt(idx, dummy.matrix);
        }
      } else {
        const target = i % 2 === 0 ? kInstA : kInstB;
        const idx = i % 2 === 0 ? ia++ : ib++;
        if (idx < perColorCount) {
          dummy.position.set(
            s.x + s.rx * side * (halfWidth + 0.38),
            s.y + 0.14 + side * bankLift,
            s.z + s.rz * side * (halfWidth + 0.38)
          );
          dummy.rotation.set(0, yaw, s.bank * 0.5);
          dummy.scale.set(1, 1, 1);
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

  if (circuit.biome === 'canyon') {
    // Stylized rounded terracotta sandstone mesas with warm cream cap strata (MK8 Dry Dry Desert vibe!)
    const mesaBaseGeo = new THREE.CylinderGeometry(16, 23, 24, 18);
    const mesaTopGeo = new THREE.CylinderGeometry(12, 16.5, 11, 18);
    const mesaMat = new THREE.MeshStandardMaterial({ color: '#e07a3d', roughness: 0.78, metalness: 0.02 });
    const mesaCapMat = new THREE.MeshStandardMaterial({ color: '#f4b078', roughness: 0.74, metalness: 0.02 });
    const mesaMats: { x: number; z: number; sc: number; rot: number; tintOffset: number }[] = [];
    for (let i = 0; i < 60; i++) {
      const p = safeOffset(i * 9 + 5, 44, 96);
      const sc = 0.88 + (i % 5) * 0.25;
      if (!isClearOfTrack(p.x, p.z, circuit.roadHalfWidth + 24 * sc)) continue;
      mesaMats.push({ x: p.x, z: p.z, sc, rot: i * 0.7, tintOffset: ((i % 5) - 2) * 0.035 });
    }
    const mesas = new THREE.InstancedMesh(mesaBaseGeo, mesaMat, Math.max(1, mesaMats.length));
    const caps = new THREE.InstancedMesh(mesaTopGeo, mesaCapMat, Math.max(1, mesaMats.length));
    mesas.castShadow = !isSoftwareGl;
    mesaMats.forEach((m, i) => {
      dummy.position.set(m.x, 10 * m.sc - 2, m.z);
      dummy.scale.set(m.sc * 1.18, m.sc, m.sc * 0.96);
      dummy.rotation.set(0, m.rot, 0);
      dummy.updateMatrix();
      mesas.setMatrixAt(i, dummy.matrix);
      tint.set('#e07a3d').offsetHSL(0, 0, m.tintOffset);
      mesas.setColorAt(i, tint);

      dummy.position.set(m.x, 25 * m.sc - 2, m.z);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);
    });
    mesas.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    if (mesas.instanceColor) mesas.instanceColor.needsUpdate = true;
    mesas.computeBoundingSphere();
    caps.computeBoundingSphere();
    scene.add(mesas, caps);

    // Cheerful rounded sandstone arches over straightaways
    const archMat = new THREE.MeshStandardMaterial({ color: '#e68449', roughness: 0.7 });
    [0.26, 0.73].forEach((at) => {
      const s = sampleTrackAtT(samples, at);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(circuit.roadHalfWidth + 6.5, 2.35, 12, 24, Math.PI), archMat);
      arch.position.set(s.x, s.y - 0.5, s.z);
      arch.rotation.y = Math.atan2(-s.tx, -s.tz);
      scene.add(arch);
    });

    // Plump glossy Mario-Kart cacti with pink blossoms & lush rounded bushes
    const cactusGeo = new THREE.CapsuleGeometry(0.62, 4.4, 8, 12);
    const armGeo = new THREE.CapsuleGeometry(0.36, 1.8, 6, 10);
    const bloomGeo = new THREE.SphereGeometry(0.32, 10, 8);
    const cactusMat = new THREE.MeshPhysicalMaterial({ color: '#2dc653', roughness: 0.38, clearcoat: 0.32 });
    const bloomMat = new THREE.MeshStandardMaterial({ color: '#ff4d94', emissive: '#ff4d94', emissiveIntensity: 0.18, roughness: 0.32 });
    const cacti = new THREE.InstancedMesh(cactusGeo, cactusMat, 104);
    const arms = new THREE.InstancedMesh(armGeo, cactusMat, 208);
    const blooms = new THREE.InstancedMesh(bloomGeo, bloomMat, 104);
    let armIdx = 0;
    for (let i = 0; i < 104; i++) {
      const p = safeOffset(i * 4 + 2, 7.8, 28);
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
    }
    cacti.instanceMatrix.needsUpdate = true;
    arms.instanceMatrix.needsUpdate = true;
    blooms.instanceMatrix.needsUpdate = true;
    cacti.computeBoundingSphere();
    arms.computeBoundingSphere();
    blooms.computeBoundingSphere();
    scene.add(cacti, arms, blooms);

    // Colorful floating hot-air balloons in the golden sky!
    const balloonColors = ['#ef233c', '#00b4d8', '#ffd60a', '#a855f7'];
    balloonColors.forEach((bHex, bi) => {
      const a = bi * 1.55 + 0.5;
      const bx = Math.cos(a) * 180;
      const bz = Math.sin(a) * 180;
      const grp = new THREE.Group();
      grp.position.set(bx, 68 + (bi % 2) * 18, bz);
      const env = new THREE.Mesh(
        new THREE.SphereGeometry(12, 16, 14),
        new THREE.MeshPhysicalMaterial({ color: bHex, roughness: 0.25, clearcoat: 0.7 })
      );
      env.scale.set(1, 1.18, 1);
      const basket = new THREE.Mesh(new THREE.BoxGeometry(3.5, 2.6, 3.5), new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.8 }));
      basket.position.y = -16;
      grp.add(env, basket);
      scene.add(grp);
    });
  } else if (circuit.biome === 'coast') {
    // Shimmering crystal-turquoise tropical water with glossy specular sheen!
    const waterGeo = new THREE.PlaneGeometry(1500, 1500, 28, 28);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: '#00b4d8',
      roughness: 0.12,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.9,
    });
    animatedWater = new THREE.Mesh(waterGeo, waterMat);
    animatedWater.rotation.x = -Math.PI / 2;
    animatedWater.position.y = -0.32;
    scene.add(animatedWater);

    // Foam shore ring around lighthouse island
    const foam = new THREE.Mesh(
      new THREE.RingGeometry(18, 22, 32),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.72 })
    );
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(22, -0.18, -32);
    scene.add(foam);

    // Vibrant red & white glossy coastal lighthouse landmark
    const lh = new THREE.Group();
    lh.position.set(22, 0, -32);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 9.2, 42, 20), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.3, clearcoat: 0.5 }));
    base.position.y = 21;
    lh.add(base);
    [10, 26].forEach((hy) => {
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(7.3, 8.1, 6.2, 20), new THREE.MeshPhysicalMaterial({ color: '#ef233c', roughness: 0.28, clearcoat: 0.6 }));
      stripe.position.y = hy;
      lh.add(stripe);
    });
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 5.8, 16), new THREE.MeshBasicMaterial({ color: '#fff3a1' }));
    lantern.position.y = 44.5;
    lh.add(lantern);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(6.6, 7.2, 20), new THREE.MeshPhysicalMaterial({ color: '#e63946', roughness: 0.25, clearcoat: 0.7 }));
    cap.position.y = 50.8;
    lh.add(cap);
    scene.add(lh);

    // Stylized glossy tropical palm trees with plump rounded green crowns
    const trunkGeo = new THREE.CylinderGeometry(0.36, 0.56, 9.2, 10);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#b57b4a', roughness: 0.78 });
    const crownGeo = new THREE.SphereGeometry(2.6, 12, 10);
    const crownMat = new THREE.MeshPhysicalMaterial({ color: '#10b981', roughness: 0.32, clearcoat: 0.45 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 118);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, 118);
    for (let i = 0; i < 118; i++) {
      const p = safeOffset(i * 3 + 1, 7.4, 24);
      const sc = 0.8 + (i % 5) * 0.16;
      dummy.position.set(p.x, 4.2 * sc, p.z);
      dummy.scale.setScalar(sc);
      dummy.rotation.set(0.09 * p.side, i * 1.1, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, 8.6 * sc, p.z);
      dummy.scale.set(sc * 1.28, sc * 0.62, sc * 1.28);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);
      tint.set('#16c47f').offsetHSL((i % 3) * 0.02, 0, ((i % 4) - 1.5) * 0.03);
      crowns.setColorAt(i, tint);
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
      emissiveIntensity: 0.78,
      roughness: 0.18,
      metalness: 0.62,
      clearcoat: 0.9,
    });
    const towers = new THREE.InstancedMesh(towerGeo, towerMat, 80);
    for (let i = 0; i < 80; i++) {
      const p = safeOffset(i * 5 + 2, 22, 74);
      const h = 32 + (i % 7) * 18;
      dummy.position.set(p.x, h / 2 - 2, p.z);
      dummy.scale.set(0.85 + (i % 3) * 0.35, h, 0.85 + ((i + 1) % 3) * 0.32);
      dummy.rotation.set(0, i * 0.4, 0);
      dummy.updateMatrix();
      towers.setMatrixAt(i, dummy.matrix);
    }
    towers.instanceMatrix.needsUpdate = true;
    towers.computeBoundingSphere();
    scene.add(towers);

    const neonMat = new THREE.MeshBasicMaterial({ color: '#00f5ff' });
    const neonAltMat = new THREE.MeshBasicMaterial({ color: '#ff3b8d' });
    [0.15, 0.35, 0.55, 0.78].forEach((gt, idx) => {
      const s = sampleTrackAtT(samples, gt);
      const gate = new THREE.Mesh(
        new THREE.TorusGeometry(circuit.roadHalfWidth + 2.5, 0.46, 12, 28, Math.PI),
        idx % 2 === 0 ? neonMat : neonAltMat
      );
      gate.position.set(s.x, s.y + 0.2, s.z);
      gate.rotation.y = Math.atan2(-s.tx, -s.tz);
      scene.add(gate);
    });
  } else if (circuit.biome === 'alpine') {
    // Stylized smooth snow peaks (bright azure shadows!)
    const peakGeo = new THREE.SphereGeometry(42, 16, 12);
    const peakMat = new THREE.MeshStandardMaterial({ color: '#f4faff', roughness: 0.65, metalness: 0.05 });
    const peaks = new THREE.InstancedMesh(peakGeo, peakMat, 32);
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const dist = 340 + (i % 4) * 48;
      const sc = 0.95 + (i % 5) * 0.25;
      dummy.position.set(Math.cos(a) * dist, 10 * sc, Math.sin(a) * dist);
      dummy.scale.set(sc * 1.15, sc * 1.6, sc);
      dummy.rotation.set(0, i * 0.9, 0);
      dummy.updateMatrix();
      peaks.setMatrixAt(i, dummy.matrix);
    }
    peaks.instanceMatrix.needsUpdate = true;
    peaks.computeBoundingSphere();
    scene.add(peaks);

    // Glossy lush rounded snow-dusted pine trees
    const pineGeo = new THREE.SphereGeometry(3.1, 12, 10);
    const pineMat = new THREE.MeshPhysicalMaterial({ color: '#16a34a', roughness: 0.34, clearcoat: 0.4 });
    const pines = new THREE.InstancedMesh(pineGeo, pineMat, 180);
    for (let i = 0; i < 180; i++) {
      const p = safeOffset(i * 2 + 1, 6.8, 34);
      const sc = 0.72 + (i % 6) * 0.16;
      dummy.position.set(p.x, 4.4 * sc, p.z);
      dummy.scale.set(sc * 0.92, sc * 1.48, sc * 0.92);
      dummy.rotation.set(0, i * 1.1, 0);
      dummy.updateMatrix();
      pines.setMatrixAt(i, dummy.matrix);
      tint.set('#16a34a').offsetHSL(0, 0.08, ((i % 4) - 1.5) * 0.04);
      pines.setColorAt(i, tint);
    }
    pines.instanceMatrix.needsUpdate = true;
    if (pines.instanceColor) pines.instanceColor.needsUpdate = true;
    pines.computeBoundingSphere();
    scene.add(pines);
  } else if (circuit.biome === 'volcano') {
    const lavaGeo = new THREE.PlaneGeometry(1500, 1500);
    const lavaMat = new THREE.MeshBasicMaterial({ color: '#ff6d00' });
    const lava = new THREE.Mesh(lavaGeo, lavaMat);
    lava.rotation.x = -Math.PI / 2;
    lava.position.y = -2.2;
    scene.add(lava);

    // Stylized rounded obsidian volcanic domes with glowing amber rims
    const spireGeo = new THREE.SphereGeometry(8.5, 14, 12);
    const spireMat = new THREE.MeshPhysicalMaterial({ color: '#2b2538', roughness: 0.42, metalness: 0.32, clearcoat: 0.65 });
    const spires = new THREE.InstancedMesh(spireGeo, spireMat, 84);
    for (let i = 0; i < 84; i++) {
      const p = safeOffset(i * 4 + 2, 11, 48);
      const sc = 0.75 + (i % 6) * 0.25;
      dummy.position.set(p.x, 4.5 * sc - 2, p.z);
      dummy.scale.set(sc * 1.1, sc * 1.85, sc);
      dummy.rotation.set(((i % 3) - 1) * 0.14, i * 0.8, 0);
      dummy.updateMatrix();
      spires.setMatrixAt(i, dummy.matrix);
    }
    spires.instanceMatrix.needsUpdate = true;
    spires.computeBoundingSphere();
    scene.add(spires);
  } else if (circuit.biome === 'autumn') {
    // Rich autumn maple forest: crimson, tangerine, and golden glossy canopies!
    const trunkGeo = new THREE.CylinderGeometry(0.45, 0.72, 6.2, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b3e26', roughness: 0.82 });
    const crownGeo = new THREE.SphereGeometry(3.5, 12, 10);
    const crownMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.42, clearcoat: 0.25, envMapIntensity: 0.45 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 165);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, 165);
    const autumnPalette = ['#d62828', '#f77f00', '#fcbf49', '#e85d04', '#dc2f02'];
    for (let i = 0; i < 165; i++) {
      const p = safeOffset(i * 2 + 1, 7.6, 44);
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
      crowns.setMatrixAt(i, dummy.matrix);
      tint.set(autumnPalette[i % autumnPalette.length]);
      crowns.setColorAt(i, tint);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    scene.add(trunks, crowns);

    // Warm rustic timber arches over straights
    const timberMat = new THREE.MeshStandardMaterial({ color: '#7f4f24', roughness: 0.78 });
    [0.24, 0.56, 0.82].forEach((at) => {
      const s = sampleTrackAtT(samples, at);
      const arch = new THREE.Mesh(new THREE.TorusGeometry(circuit.roadHalfWidth + 4.8, 1.05, 10, 20, Math.PI), timberMat);
      arch.position.set(s.x, s.y - 0.3, s.z);
      arch.rotation.y = Math.atan2(-s.tx, -s.tz);
      scene.add(arch);
    });

    // Scattered warm autumn leaf mounds along track border
    const pileGeo = new THREE.SphereGeometry(1.7, 10, 8);
    const pileMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
    const piles = new THREE.InstancedMesh(pileGeo, pileMat, 64);
    for (let i = 0; i < 64; i++) {
      const p = safeOffset(i * 5 + 3, 5.2, 11.5);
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
    // Monumental golden Egyptian pyramids with bright sun-bleached apex caps!
    const pyrGeo = new THREE.ConeGeometry(28, 42, 4);
    const pyrMat = new THREE.MeshStandardMaterial({ color: '#d49a3a', roughness: 0.78 });
    const capGeo = new THREE.ConeGeometry(8.4, 12.6, 4);
    const capMat = new THREE.MeshStandardMaterial({ color: '#ffe599', roughness: 0.5 });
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
    pyrPositions.forEach((m, i) => {
      dummy.position.set(m.x, 19 * m.sc, m.z);
      dummy.scale.setScalar(m.sc);
      dummy.rotation.set(0, Math.PI / 4 + i * 0.25, 0);
      dummy.updateMatrix();
      pyrs.setMatrixAt(i, dummy.matrix);
      dummy.position.set(m.x, 34 * m.sc, m.z);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);
    });
    pyrs.instanceMatrix.needsUpdate = true;
    caps.instanceMatrix.needsUpdate = true;
    pyrs.computeBoundingSphere();
    caps.computeBoundingSphere();
    scene.add(pyrs, caps);

    // Tall sandstone obelisks lining curves
    const obGeo = new THREE.CylinderGeometry(0.95, 1.8, 18, 4);
    const obMat = new THREE.MeshStandardMaterial({ color: '#e6b85c', roughness: 0.65 });
    const obs = new THREE.InstancedMesh(obGeo, obMat, 28);
    for (let i = 0; i < 28; i++) {
      const p = safeOffset(i * 12 + 4, 9.5, 22);
      const sc = 0.8 + (i % 3) * 0.25;
      dummy.position.set(p.x, 8.6 * sc, p.z);
      dummy.scale.setScalar(sc);
      dummy.rotation.set(0, Math.PI / 4, 0);
      dummy.updateMatrix();
      obs.setMatrixAt(i, dummy.matrix);
    }
    obs.instanceMatrix.needsUpdate = true;
    obs.computeBoundingSphere();
    scene.add(obs);

    // Sparkling turquoise oasis pond + ring of desert palms
    const oasis = new THREE.Mesh(
      new THREE.CircleGeometry(34, 28),
      new THREE.MeshPhysicalMaterial({ color: '#00b4d8', roughness: 0.14, clearcoat: 0.85, transparent: true, opacity: 0.9 })
    );
    oasis.rotation.x = -Math.PI / 2;
    oasis.position.set(-48, 0.08, 62);
    scene.add(oasis);

    const trunkGeo = new THREE.CylinderGeometry(0.35, 0.52, 8.8, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#9c6644', roughness: 0.8 });
    const crownGeo = new THREE.SphereGeometry(2.5, 10, 8);
    const crownMat = new THREE.MeshPhysicalMaterial({ color: '#16a34a', roughness: 0.36, clearcoat: 0.3 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 36);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, 36);
    for (let i = 0; i < 36; i++) {
      const a = (i / 14) * Math.PI * 2;
      const px = i < 14 ? -48 + Math.cos(a) * 38 : safeOffset(i * 9, 8.5, 28).x;
      const pz = i < 14 ? 62 + Math.sin(a) * 38 : safeOffset(i * 9, 8.5, 28).z;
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
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    scene.add(trunks, crowns);
  } else if (circuit.biome === 'beach') {
    // Sparkling shallow turquoise ocean plane
    const waterGeo = new THREE.PlaneGeometry(1500, 1500, 24, 24);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: '#06b6d4',
      roughness: 0.14,
      metalness: 0.18,
      clearcoat: 0.85,
      transparent: true,
      opacity: 0.9,
    });
    animatedWater = new THREE.Mesh(waterGeo, waterMat);
    animatedWater.rotation.x = -Math.PI / 2;
    animatedWater.position.y = -0.35;
    scene.add(animatedWater);

    // Colorful beach umbrellas lining the sand!
    const poleGeo = new THREE.CylinderGeometry(0.16, 0.16, 5.2, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 });
    const umbGeo = new THREE.ConeGeometry(3.8, 1.5, 12);
    const umbMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.35, clearcoat: 0.3 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, 56);
    const umbs = new THREE.InstancedMesh(umbGeo, umbMat, 56);
    const umbColors = ['#ff4d6d', '#ffd60a', '#00b4d8', '#fb8500', '#a855f7'];
    for (let i = 0; i < 56; i++) {
      const p = safeOffset(i * 6 + 2, 7.2, 22);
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
    }
    poles.instanceMatrix.needsUpdate = true;
    umbs.instanceMatrix.needsUpdate = true;
    if (umbs.instanceColor) umbs.instanceColor.needsUpdate = true;
    poles.computeBoundingSphere();
    umbs.computeBoundingSphere();
    scene.add(poles, umbs);

    // Tropical tiki arches over the track
    const tikiMat = new THREE.MeshStandardMaterial({ color: '#b07d4f', roughness: 0.72 });
    const flowerMat = new THREE.MeshStandardMaterial({ color: '#ff4d6d', roughness: 0.3 });
    [0.2, 0.5, 0.78].forEach((at) => {
      const s = sampleTrackAtT(samples, at);
      const arch = new THREE.Group();
      arch.position.set(s.x, s.y - 0.3, s.z);
      arch.rotation.y = Math.atan2(-s.tx, -s.tz);
      const beam = new THREE.Mesh(new THREE.TorusGeometry(circuit.roadHalfWidth + 4.4, 0.88, 10, 22, Math.PI), tikiMat);
      arch.add(beam);
      const garland = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), flowerMat);
      garland.position.set(0, circuit.roadHalfWidth + 4.4, 0.5);
      arch.add(garland);
      scene.add(arch);
    });

    // Glossy emerald tropical palms
    const trunkGeo = new THREE.CylinderGeometry(0.36, 0.55, 9.0, 10);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#a47148', roughness: 0.78 });
    const crownGeo = new THREE.SphereGeometry(2.6, 12, 10);
    const crownMat = new THREE.MeshPhysicalMaterial({ color: '#10b981', roughness: 0.34, clearcoat: 0.36 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 88);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, 88);
    for (let i = 0; i < 88; i++) {
      const p = safeOffset(i * 4 + 1, 9.2, 30);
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
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    scene.add(trunks, crowns);
  } else if (circuit.biome === 'sakura') {
    // Spring Japanese cherry blossom avenue + vermilion Torii gates + koi pond!
    const pond = new THREE.Mesh(
      new THREE.CircleGeometry(38, 28),
      new THREE.MeshPhysicalMaterial({ color: '#38bdf8', roughness: 0.14, clearcoat: 0.85, transparent: true, opacity: 0.88 })
    );
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(28, 0.08, -28);
    scene.add(pond);

    const trunkGeo = new THREE.CylinderGeometry(0.42, 0.68, 6.0, 8);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c3d2e', roughness: 0.84 });
    const crownGeo = new THREE.SphereGeometry(3.6, 12, 10);
    const crownMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.44, clearcoat: 0.22, envMapIntensity: 0.42 });
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, 160);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, 160);
    const sakuraPalette = ['#f9a8d4', '#fbcfe8', '#f472b6', '#ffe4e6'];
    for (let i = 0; i < 160; i++) {
      const p = safeOffset(i * 2 + 1, 7.6, 42);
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
      crowns.setMatrixAt(i, dummy.matrix);
      tint.set(sakuraPalette[i % sakuraPalette.length]);
      crowns.setColorAt(i, tint);
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    scene.add(trunks, crowns);

    // Iconic vermilion Torii gates arching cleanly over the circuit
    const toriiRed = new THREE.MeshPhysicalMaterial({ color: '#e11d48', roughness: 0.34, clearcoat: 0.4, envMapIntensity: 0.5 });
    const toriiCap = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.55 });
    [0.16, 0.42, 0.68, 0.88].forEach((gt) => {
      const s = sampleTrackAtT(samples, gt);
      const w = circuit.roadHalfWidth + 3.8;
      const g = new THREE.Group();
      g.position.set(s.x, s.y, s.z);
      g.rotation.y = Math.atan2(-s.tx, -s.tz);
      [-w, w].forEach((lx) => {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.85, 11.5, 10), toriiRed);
        col.position.set(lx, 5.75, 0);
        g.add(col);
      });
      const beamLow = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 4.4, 1.0, 1.0), toriiRed);
      beamLow.position.set(0, 9.6, 0);
      const beamTop = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 7.2, 1.35, 1.5), toriiRed);
      beamTop.position.set(0, 11.6, 0);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 8.0, 0.6, 1.8), toriiCap);
      roof.position.set(0, 12.4, 0);
      g.add(beamLow, beamTop, roof);
      scene.add(g);
    });
  } else {
    // Bright cheerful Mario Kart Stadium grandstands, glossy emerald bushes & flags!
    const standGeo = new THREE.BoxGeometry(20, 11, 8);
    const standMat = new THREE.MeshPhysicalMaterial({ color: '#f8fafc', roughness: 0.32, clearcoat: 0.45 });
    const stands = new THREE.InstancedMesh(standGeo, standMat, 36);
    const poleGeo = new THREE.CylinderGeometry(0.35, 0.5, 26, 10);
    const poleMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.88, roughness: 0.2 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, 24);
    const flagGeo = new THREE.BoxGeometry(0.28, 3.4, 2.0);
    const flagMat = new THREE.MeshBasicMaterial({ color: '#ef233c' });
    const flags = new THREE.InstancedMesh(flagGeo, flagMat, 36);

    for (let i = 0; i < 36; i++) {
      const s = samples[(i * 11) % n];
      const side = i % 2 === 0 ? 1 : -1;
      dummy.position.set(s.x + s.rx * side * 22, s.y + 4.8, s.z + s.rz * side * 22);
      dummy.rotation.set(0, Math.atan2(s.tx, s.tz) + Math.PI / 2, 0);
      dummy.scale.set(1, 1 + (i % 3) * 0.22, 1);
      dummy.updateMatrix();
      stands.setMatrixAt(i, dummy.matrix);

      dummy.position.set(s.x + s.rx * side * 14.5, s.y + 3.4, s.z + s.rz * side * 14.5);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      flags.setMatrixAt(i, dummy.matrix);
      tint.set(i % 3 === 0 ? '#ffd60a' : i % 3 === 1 ? '#00b4d8' : '#ef233c');
      flags.setColorAt(i, tint);
    }
    for (let i = 0; i < 24; i++) {
      const s = samples[(i * 17) % n];
      const side = i % 2 === 0 ? -1 : 1;
      dummy.position.set(s.x + s.rx * side * 19, s.y + 12, s.z + s.rz * side * 19);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
    }
    stands.instanceMatrix.needsUpdate = true;
    poles.instanceMatrix.needsUpdate = true;
    flags.instanceMatrix.needsUpdate = true;
    if (flags.instanceColor) flags.instanceColor.needsUpdate = true;
    stands.computeBoundingSphere();
    poles.computeBoundingSphere();
    flags.computeBoundingSphere();
    scene.add(stands, poles, flags);

    // Lush glossy rounded trees around stadium perimeter
    const bushGeo = new THREE.SphereGeometry(3.2, 12, 10);
    const bushMat = new THREE.MeshPhysicalMaterial({ color: '#16a34a', roughness: 0.34, clearcoat: 0.4 });
    const bushes = new THREE.InstancedMesh(bushGeo, bushMat, 80);
    for (let i = 0; i < 80; i++) {
      const p = safeOffset(i * 5 + 3, 14, 34);
      const sc = 0.8 + (i % 4) * 0.25;
      dummy.position.set(p.x, 1.8 * sc, p.z);
      dummy.scale.set(sc * 1.15, sc * 0.9, sc * 1.15);
      dummy.rotation.set(0, i, 0);
      dummy.updateMatrix();
      bushes.setMatrixAt(i, dummy.matrix);
      tint.set('#1fd655').offsetHSL(0, 0, ((i % 3) - 1) * 0.04);
      bushes.setColorAt(i, tint);
    }
    bushes.instanceMatrix.needsUpdate = true;
    if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
    bushes.computeBoundingSphere();
    scene.add(bushes);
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

  // Balanced soft global illumination + golden-hour rim lighting (vivid saturation, zero whiteout)
  const boost = Math.min(1.06, circuit.ambientBoost * 0.85);
  const hemi = new THREE.HemisphereLight(circuit.hemiSky, circuit.hemiGround, 0.76 * boost);
  scene.add(hemi);

  const sunLight = new THREE.DirectionalLight(circuit.sunColor, 1.56 * boost);
  sunLight.position.set(...circuit.sunPos);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.left = -220;
  sunLight.shadow.camera.right = 220;
  sunLight.shadow.camera.top = 220;
  sunLight.shadow.camera.bottom = -220;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 560;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight);

  const rim = new THREE.DirectionalLight(circuit.rimColor, 0.58);
  rim.position.set(-circuit.sunPos[0] * 0.72, 62, -circuit.sunPos[2] * 0.72);
  scene.add(rim);

  // Lush ground plane
  const groundTex = createGroundNoiseTexture(renderer, circuit.groundColor, circuit.groundAccent);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: groundTex,
      roughness: 0.9,
      metalness: 0.02,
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
    bumpScale: 0.036,
    roughnessMap: asphalt.roughnessMap,
    roughness: 0.78,
    metalness: 0.06,
    clearcoat: circuit.biome === 'city' ? 0.34 : 0.14,
    clearcoatRoughness: circuit.biome === 'city' ? 0.24 : 0.44,
    envMapIntensity: circuit.biome === 'city' ? 0.65 : 0.34,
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
  const pillarMat = new THREE.MeshPhysicalMaterial({ color: '#f1f5f9', metalness: 0.72, roughness: 0.22, clearcoat: 0.65 });
  [-circuit.roadHalfWidth - 1.1, circuit.roadHalfWidth + 1.1].forEach((px) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.15, 7.6, 1.15), pillarMat);
    p.position.set(px, 3.8, 0);
    p.castShadow = !isSoftwareGl;
    gantry.add(p);
  });
  const bannerTex = createBannerTexture(renderer, circuit.name.toUpperCase(), '#0f2557', '#ffd60a');
  const beam = new THREE.Mesh(
    new THREE.BoxGeometry((circuit.roadHalfWidth + 1.6) * 2, 2.0, 1.05),
    new THREE.MeshPhysicalMaterial({ map: bannerTex, roughness: 0.3, metalness: 0.2, clearcoat: 0.6 })
  );
  beam.position.set(0, 7.2, 0);
  gantry.add(beam);

  const startLightMats: THREE.MeshBasicMaterial[] = [];
  [-2.1, 0, 2.1].forEach((lx) => {
    const lm = new THREE.MeshBasicMaterial({ color: '#334155' });
    startLightMats.push(lm);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.48, 14, 12), lm);
    bulb.position.set(lx, 5.82, 0.58);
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
