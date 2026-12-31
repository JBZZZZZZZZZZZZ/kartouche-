import * as THREE from 'three';
import { BATTLE_ARENA_RADIUS } from './physics';
import { addCumulusClouds, addSunFlareSprite, buildHorizonTerrainRing, type SceneAssets } from './sceneBuilder';
import {
  createAsphaltTextures,
  createBoostPadTextures,
  createGlowSpriteTexture,
  createGroundTextures,
  createKerbTextures,
  createMysteryBoxTexture,
  createSkyGradientMaterial,
} from './textures';
import type { TrackSample } from './trackMath';
import type { BattleVariant, CircuitDef } from './types';

function makeStaticSample(x: number, y: number, z: number, t: number): TrackSample {
  return {
    t,
    x,
    y,
    z,
    tx: 0,
    ty: 0,
    tz: -1,
    rx: 1,
    rz: 0,
    bank: 0,
    isIce: false,
    isMud: false,
  };
}

export interface BattleArenaExtras {
  shineMesh: THREE.Group;
  pillars: { x: number; z: number; radius: number }[];
  boostPads: { x: number; z: number }[];
}

export function buildBattleArenaScene(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  circuit: CircuitDef,
  variant: BattleVariant,
  isSoftwareGl: boolean
): SceneAssets & BattleArenaExtras {
  const skyTop = variant === 'bob-omb' ? '#1e40af' : '#0b6fe3';
  const skyHorizon = variant === 'bob-omb' ? '#ffd180' : variant === 'shine' ? '#fff1a8' : '#a8f0ff';
  const sunPos: [number, number, number] = [120, 145, -105];
  scene.background = new THREE.Color(skyHorizon);
  scene.fog = new THREE.FogExp2(skyHorizon, 0.00075);

  const skyMat = createSkyGradientMaterial(skyTop, skyHorizon, '#fff7cc');
  skyMat.uniforms.sunDir.value.set(...sunPos).normalize();
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(820, 28, 18), skyMat);
  scene.add(skyDome);

  const cloudGroup = addCumulusClouds(scene, '#ffffff', 14, 180, 390, 72, 138);
  addSunFlareSprite(scene, sunPos, '#fff5cc');

  // Rich Nintendo-style global illumination + warm golden rim light (balanced to avoid glare)
  const hemi = new THREE.HemisphereLight('#9be2ff', '#168a3e', 0.78);
  scene.add(hemi);

  const sunLight = new THREE.DirectionalLight('#fff2c2', 1.62);
  sunLight.position.set(...sunPos);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.left = -85;
  sunLight.shadow.camera.right = 85;
  sunLight.shadow.camera.top = 85;
  sunLight.shadow.camera.bottom = -85;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rim = new THREE.DirectionalLight('#ffbe0b', 0.62);
  rim.position.set(-90, 58, 100);
  scene.add(rim);

  // Lush emerald grassy valley floor with directional turf PBR maps + seamless horizon ring
  const outerSet = createGroundTextures(renderer, '#198f43', '#2cc45d', 'stadium', 30);
  const outerGround = new THREE.Mesh(
    new THREE.CircleGeometry(780, 64),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: outerSet.map,
      bumpMap: outerSet.bumpMap,
      bumpScale: 0.34,
      roughnessMap: outerSet.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
    })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.45;
  scene.add(outerGround);

  buildHorizonTerrainRing(scene, renderer, 'stadium', '#198f43', '#2cc45d', skyHorizon, -0.45, 360, 560);

  // Stylized rounded emerald hills + glossy rounded trees ringing the horizon
  const hillGeo = new THREE.SphereGeometry(48, 16, 12);
  const hillMat = new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.82 });
  const hills = new THREE.InstancedMesh(hillGeo, hillMat, 24);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const d = 195 + (i % 3) * 32;
    const sc = 0.85 + (i % 4) * 0.25;
    dummy.position.set(Math.cos(a) * d, -4 * sc, Math.sin(a) * d);
    dummy.scale.set(sc * 1.25, sc * 0.92, sc);
    dummy.rotation.set(0, i * 0.8, 0);
    dummy.updateMatrix();
    hills.setMatrixAt(i, dummy.matrix);
  }
  hills.instanceMatrix.needsUpdate = true;
  hills.computeBoundingSphere();
  scene.add(hills);

  // Cheerful glossy bushes just outside perimeter wall
  const bushGeo = new THREE.SphereGeometry(3.4, 12, 10);
  const bushMat = new THREE.MeshPhysicalMaterial({ color: '#16a34a', roughness: 0.42, clearcoat: 0.26, envMapIntensity: 0.5 });
  const bushes = new THREE.InstancedMesh(bushGeo, bushMat, 28);
  const tint = new THREE.Color();
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const dist = BATTLE_ARENA_RADIUS + 8.5 + (i % 2) * 3.5;
    const sc = 0.85 + (i % 3) * 0.25;
    dummy.position.set(Math.cos(a) * dist, 1.9 * sc, Math.sin(a) * dist);
    dummy.scale.set(sc * 1.15, sc * 0.9, sc * 1.15);
    dummy.rotation.set(0, i, 0);
    dummy.updateMatrix();
    bushes.setMatrixAt(i, dummy.matrix);
    tint.set('#1ea84f').offsetHSL((i % 3) * 0.015, 0, ((i % 3) - 1) * 0.04);
    bushes.setColorAt(i, tint);
  }
  bushes.instanceMatrix.needsUpdate = true;
  if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
  bushes.computeBoundingSphere();
  scene.add(bushes);

  // Main rich textured circular arena court with subtle sky-reflecting sheen patches
  const R = BATTLE_ARENA_RADIUS;
  const asphalt = createAsphaltTextures(renderer, '#2c3545', false, false, 0.48);
  asphalt.map.repeat.set(6, 6);
  asphalt.bumpMap.repeat.set(6, 6);
  asphalt.roughnessMap.repeat.set(6, 6);
  const arenaFloor = new THREE.Mesh(
    new THREE.CircleGeometry(R + 1.5, 56),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: asphalt.map,
      bumpMap: asphalt.bumpMap,
      bumpScale: 0.04,
      roughnessMap: asphalt.roughnessMap,
      roughness: 1.0,
      metalness: 0.1,
      clearcoat: 0.28,
      clearcoatRoughness: 0.2,
      envMapIntensity: 0.85,
    })
  );
  arenaFloor.rotation.x = -Math.PI / 2;
  arenaFloor.position.y = 0;
  arenaFloor.receiveShadow = true;
  scene.add(arenaFloor);

  // Vibrant painted rings
  const ringColors = [
    { r: R * 0.28, w: 1.2, col: '#ffd60a' },
    { r: R * 0.62, w: 0.95, col: '#00d4ff' },
  ];
  ringColors.forEach((rc) => {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(rc.r - rc.w * 0.5, rc.r + rc.w * 0.5, 56),
      new THREE.MeshBasicMaterial({ color: rc.col, polygonOffset: true, polygonOffsetFactor: -1 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    scene.add(ring);
  });

  // Textured Red & White painted concrete arena perimeter wall
  const segCount = 36;
  const wallGeo = new THREE.BoxGeometry((Math.PI * 2 * (R + 1.0)) / segCount + 0.35, 2.25, 1.45);
  const wallRedSet = createKerbTextures(renderer, '#dc2626', '#8a7a64');
  const wallWhiteSet = createKerbTextures(renderer, '#f1f5f9', '#8a7a64');
  const wallRedMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: wallRedSet.map,
    bumpMap: wallRedSet.bumpMap,
    bumpScale: 0.07,
    roughnessMap: wallRedSet.roughnessMap,
    roughness: 1.0,
    clearcoat: 0.16,
    envMapIntensity: 0.45,
  });
  const wallWhiteMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: wallWhiteSet.map,
    bumpMap: wallWhiteSet.bumpMap,
    bumpScale: 0.07,
    roughnessMap: wallWhiteSet.roughnessMap,
    roughness: 1.0,
    clearcoat: 0.16,
    envMapIntensity: 0.45,
  });
  const redWall = new THREE.InstancedMesh(wallGeo, wallRedMat, segCount / 2);
  const whiteWall = new THREE.InstancedMesh(wallGeo, wallWhiteMat, segCount / 2);
  let ir = 0;
  let iw = 0;
  for (let i = 0; i < segCount; i++) {
    const a = (i / segCount) * Math.PI * 2;
    dummy.position.set(Math.sin(a) * (R + 0.6), 1.12, Math.cos(a) * (R + 0.6));
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    if (i % 2 === 0) redWall.setMatrixAt(ir++, dummy.matrix);
    else whiteWall.setMatrixAt(iw++, dummy.matrix);
  }
  redWall.instanceMatrix.needsUpdate = true;
  whiteWall.instanceMatrix.needsUpdate = true;
  redWall.computeBoundingSphere();
  whiteWall.computeBoundingSphere();
  scene.add(redWall, whiteWall);

  // 4 glossy rounded cover pillars / bumper towers
  const pillars: { x: number; z: number; radius: number }[] = [];
  const pillarMat = new THREE.MeshPhysicalMaterial({ color: '#1d4ed8', roughness: 0.32, metalness: 0.16, clearcoat: 0.5, envMapIntensity: 0.65 });
  const stripeMat = new THREE.MeshPhysicalMaterial({ color: '#facc15', roughness: 0.28, clearcoat: 0.48, envMapIntensity: 0.65 });
  [Math.PI / 4, (3 * Math.PI) / 4, (5 * Math.PI) / 4, (7 * Math.PI) / 4].forEach((a) => {
    const px = Math.cos(a) * 26;
    const pz = Math.sin(a) * 26;
    const grp = new THREE.Group();
    grp.position.set(px, 0, pz);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 4.1, 5.8, 18), pillarMat);
    body.position.y = 2.9;
    body.castShadow = !isSoftwareGl;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(3.9, 3.9, 1.15, 18), stripeMat);
    band.position.y = 2.6;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(3.6, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), wallWhiteMat);
    cap.position.y = 5.8;
    grp.add(body, band, cap);
    scene.add(grp);
    pillars.push({ x: px, z: pz, radius: 4.1 });
  });

  // 4 glowing animated PBR chevron boost pads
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
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const padGeo = new THREE.PlaneGeometry(4.6, 6.8);
  const boostPads: { x: number; z: number }[] = [];
  [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].forEach((a) => {
    const bx = Math.cos(a) * 18;
    const bz = Math.sin(a) * 18;
    const pad = new THREE.Mesh(padGeo, boostPadMat);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = -a;
    pad.position.set(bx, 0.08, bz);
    scene.add(pad);
    boostPads.push({ x: bx, z: bz });
  });

  // 12 iridescent Mystery "?" cubes (kept clear of P1's sightline!)
  const itemBoxes: SceneAssets['itemBoxes'] = [];
  const mysteryTex = createMysteryBoxTexture(renderer);
  const boxCoreGeo = new THREE.BoxGeometry(1.55, 1.55, 1.55);
  const boxRingGeo = new THREE.TorusGeometry(1.42, 0.08, 10, 26);
  const boxCoreMat = new THREE.MeshPhysicalMaterial({
    map: mysteryTex,
    emissive: variant === 'bob-omb' ? '#ff4d6d' : '#ffffff',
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

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
    const dist = i % 2 === 0 ? 12 : 30;
    const x = Math.cos(a) * dist;
    const z = Math.sin(a) * dist;
    const grp = new THREE.Group();
    const core = new THREE.Mesh(boxCoreGeo, boxCoreMat);
    core.rotation.set(0.32, Math.PI / 4, 0.22);
    const ring = new THREE.Mesh(boxRingGeo, boxRingMat);
    ring.rotation.x = Math.PI / 2;
    const halo = new THREE.Sprite(boxGlowMat);
    halo.scale.set(3.8, 3.8, 1);
    grp.add(core, ring, halo);
    grp.position.set(x, 1.65, z);
    scene.add(grp);
    itemBoxes.push({ mesh: grp, sample: makeStaticSample(x, 0, z, i / 12), t: i / 12, respawnTimer: 0 });
  }

  // Glowing Floating Gold Coins with additive halo
  const coinMeshes: SceneAssets['coinMeshes'] = [];
  const coinGeo = new THREE.CylinderGeometry(0.64, 0.64, 0.18, 16);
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
  const coinCount = variant === 'coins' ? 28 : 14;
  for (let i = 0; i < coinCount; i++) {
    const a = (i / coinCount) * Math.PI * 2;
    const dist = i % 2 === 0 ? 33 : 46;
    const x = Math.cos(a) * dist;
    const z = Math.sin(a) * dist;
    const coin = new THREE.Mesh(coinGeo, coinMat);
    coin.rotation.z = Math.PI / 2;
    const halo = new THREE.Sprite(coinGlowMat);
    halo.scale.set(2.35, 2.35, 1);
    coin.add(halo);
    coin.position.set(x, 0.98, z);
    scene.add(coin);
    coinMeshes.push({ mesh: coin, sample: makeStaticSample(x, 0, z, i / coinCount), lateral: 0, t: i / coinCount, respawnTimer: 0 });
  }

  // Golden Shine Sprite with radiant additive bloom halo
  const shineMesh = new THREE.Group();
  const shineCore = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.5, 0),
    new THREE.MeshPhysicalMaterial({
      color: '#ffe600',
      emissive: '#f59e0b',
      emissiveIntensity: 0.95,
      metalness: 0.78,
      roughness: 0.1,
      clearcoat: 1.0,
    })
  );
  const shineHalo = new THREE.Mesh(
    new THREE.TorusGeometry(2.2, 0.16, 10, 28),
    new THREE.MeshBasicMaterial({ color: '#fff3a1' })
  );
  const shineGlow = new THREE.Sprite(coinGlowMat);
  shineGlow.scale.set(7.5, 7.5, 1);
  shineMesh.add(shineCore, shineHalo, shineGlow);
  shineMesh.position.set(0, 2.4, 0);
  shineMesh.visible = variant === 'shine';
  scene.add(shineMesh);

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
    obstacleMeshes: [],
    startLightMats: [],
    cloudGroup,
    skyMat,
    sunLight,
    shineMesh,
    pillars,
    boostPads,
  };
}
