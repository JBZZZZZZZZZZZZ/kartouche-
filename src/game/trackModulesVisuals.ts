import * as THREE from 'three';
import { getTrackSurfaceHeight, sampleTrackAtT, type TrackSample } from './trackMath';
import {
  computeBeatClock,
  evaluateBumperPose,
  evaluateCrusherState,
  evaluateGeyserState,
  evaluateSpherePose,
  evaluateTrafficPose,
  getTrackChunkPhase,
  isSecretPathOpen,
} from './trackModules';
import type {
  BumperDef,
  CircuitDef,
  CrusherTrapDef,
  GeyserDef,
  RollingSphereDef,
  SecretPathDef,
  TrackChunkDef,
  TrafficConvoyDef,
} from './types';

export interface TrackModulesVisualRig {
  group: THREE.Group;
  trafficMeshes: { convoy: TrafficConvoyDef; idx: number; mesh: THREE.Group; gateLights: THREE.MeshBasicMaterial[] }[];
  crusherMeshes: { def: CrusherTrapDef; block: THREE.Mesh; shadow: THREE.Mesh; shockwave: THREE.Mesh; baseY: number }[];
  sphereMeshes: { def: RollingSphereDef; mesh: THREE.Mesh }[];
  bumperMeshes: { def: BumperDef; mesh: THREE.Group; ringMat: THREE.MeshBasicMaterial }[];
  geyserMeshes: { def: GeyserDef; column: THREE.Mesh; baseRing: THREE.MeshBasicMaterial; baseY: number }[];
  elasticMeshes: { mesh: THREE.Mesh; phase: number }[];
  conveyorMats: THREE.MeshBasicMaterial[];
  reactiveTileMeshes: { mesh: THREE.Mesh; baseY: number; phase: number }[];
  chunkMeshes: { def: TrackChunkDef; mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; baseY: number }[];
  secretMeshes: { def: SecretPathDef; veil: THREE.Mesh; veilMat: THREE.MeshBasicMaterial }[];
  disposables: { dispose: () => void }[];
}

function buildRibbonAlongT(
  samples: TrackSample[],
  startT: number,
  endT: number,
  minLat: number,
  maxLat: number,
  yOffset: number,
  roadHalfWidth: number
): THREE.BufferGeometry {
  const segs = 22;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const span = endT >= startT ? endT - startT : 1 - startT + endT;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const t = (((startT + u * span) % 1) + 1) % 1;
    const s = sampleTrackAtT(samples, t);
    positions.push(
      s.x + s.rx * minLat, getTrackSurfaceHeight(s, minLat, roadHalfWidth) + yOffset - 0.08, s.z + s.rz * minLat,
      s.x + s.rx * maxLat, getTrackSurfaceHeight(s, maxLat, roadHalfWidth) + yOffset - 0.08, s.z + s.rz * maxLat
    );
    uvs.push(0, u * 6, 1, u * 6);
    if (i < segs) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildTrackModulesVisuals(circuit: CircuitDef, samples: TrackSample[]): TrackModulesVisualRig | null {
  const modules = circuit.modules;
  if (!modules || samples.length === 0) return null;

  const group = new THREE.Group();
  group.name = 'track-modules-rig';
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const trafficMeshes: TrackModulesVisualRig['trafficMeshes'] = [];
  const crusherMeshes: TrackModulesVisualRig['crusherMeshes'] = [];
  const sphereMeshes: TrackModulesVisualRig['sphereMeshes'] = [];
  const bumperMeshes: TrackModulesVisualRig['bumperMeshes'] = [];
  const geyserMeshes: TrackModulesVisualRig['geyserMeshes'] = [];
  const elasticMeshes: TrackModulesVisualRig['elasticMeshes'] = [];
  const conveyorMats: THREE.MeshBasicMaterial[] = [];
  const reactiveTileMeshes: TrackModulesVisualRig['reactiveTileMeshes'] = [];
  const chunkMeshes: TrackModulesVisualRig['chunkMeshes'] = [];
  const secretMeshes: TrackModulesVisualRig['secretMeshes'] = [];

  const hw = circuit.roadHalfWidth;
  const surfaceY = (sample: TrackSample, lateral: number, offset = 0) =>
    getTrackSurfaceHeight(sample, lateral, hw) + offset;

  // 1. Submerged water volumes (surface ribbon + entry/exit buoy gates)
  if (modules.waterZones) {
    const waterMat = track(new THREE.MeshBasicMaterial({
      color: '#06b6d4',
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    const buoyGeo = track(new THREE.CylinderGeometry(0.45, 0.55, 1.8, 10));
    const buoyMat = track(new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#06b6d4', emissiveIntensity: 0.6 }));
    for (const wz of modules.waterZones) {
      const geo = track(buildRibbonAlongT(samples, wz.startT, wz.endT, -hw - 1.2, hw + 1.2, 0.55, hw));
      group.add(new THREE.Mesh(geo, waterMat));
      for (const endT of [wz.startT, wz.endT]) {
        const s = sampleTrackAtT(samples, endT);
        for (const side of [-1, 1]) {
          const buoy = new THREE.Mesh(buoyGeo, buoyMat);
          buoy.position.set(s.x + s.rx * side * (hw + 0.9), surfaceY(s, side * (hw + 0.9)) + 0.82, s.z + s.rz * side * (hw + 0.9));
          group.add(buoy);
        }
      }
    }
  }

  // 2. Antigrav zones (glowing cyan/magenta side rails + entry arch)
  if (modules.antigravZones) {
    const railMat = track(new THREE.MeshBasicMaterial({
      color: '#22d3ee',
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
    }));
    const archGeo = track(new THREE.TorusGeometry(hw + 0.6, 0.42, 8, 28, Math.PI));
    const archMat = track(new THREE.MeshStandardMaterial({ color: '#8b5cf6', emissive: '#22d3ee', emissiveIntensity: 0.8 }));
    for (const az of modules.antigravZones) {
      for (const side of [-1, 1]) {
        const lat = side * (hw - 0.35);
        const geo = track(buildRibbonAlongT(samples, az.startT, az.endT, lat - 0.35, lat + 0.35, 0.25, hw));
        group.add(new THREE.Mesh(geo, railMat));
      }
      const s = sampleTrackAtT(samples, az.startT);
      const arch = new THREE.Mesh(archGeo, archMat);
      arch.position.set(s.x, surfaceY(s, 0) + 0.12, s.z);
      arch.rotation.y = Math.atan2(-s.tx, -s.tz);
      group.add(arch);
    }
  }

  // 3. Glide launch ramps
  if (modules.glideLaunches) {
    const rampGeo = track(new THREE.BoxGeometry(10.2, 0.55, 6.4));
    const rampMat = track(new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.65,
      roughness: 0.25,
    }));
    const wingGeo = track(new THREE.ConeGeometry(1.1, 4.5, 4));
    const wingMat = track(new THREE.MeshBasicMaterial({ color: '#e0f2fe' }));
    for (const gl of modules.glideLaunches) {
      const s = sampleTrackAtT(samples, gl.t);
      const rGroup = new THREE.Group();
      rGroup.position.set(s.x + s.rx * gl.lateralOffset, surfaceY(s, gl.lateralOffset) + 0.34, s.z + s.rz * gl.lateralOffset);
      rGroup.rotation.y = Math.atan2(-s.tx, -s.tz);
      const plate = new THREE.Mesh(rampGeo, rampMat);
      plate.rotation.x = 0.22;
      rGroup.add(plate);
      for (const side of [-1, 1]) {
        const w = new THREE.Mesh(wingGeo, wingMat);
        w.position.set(side * 5.2, 2.4, 0);
        w.rotation.z = side * -0.5;
        rGroup.add(w);
      }
      group.add(rGroup);
    }
  }

  // 4. Traffic convoys (spline cars / ramp carriers + crossing gates)
  if (modules.traffic) {
    const bodyGeo = track(new THREE.BoxGeometry(3.2, 1.5, 5.8));
    const cabGeo = track(new THREE.BoxGeometry(2.6, 1.1, 2.6));
    const rampTopGeo = track(new THREE.BoxGeometry(3.1, 0.35, 5.2));
    const postGeo = track(new THREE.CylinderGeometry(0.25, 0.3, 4.4, 8));
    const postMat = track(new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6 }));

    for (const convoy of modules.traffic) {
      const gateLights: THREE.MeshBasicMaterial[] = [];
      if (convoy.mode === 'crossing' && convoy.crossT !== undefined) {
        const s = sampleTrackAtT(samples, convoy.crossT);
        for (const side of [-1, 1]) {
          const post = new THREE.Mesh(postGeo, postMat);
          post.position.set(s.x + s.rx * side * (hw + 1.0), surfaceY(s, side * (hw + 1.0)) + 2.12, s.z + s.rz * side * (hw + 1.0));
          group.add(post);
          const lMat = track(new THREE.MeshBasicMaterial({ color: '#ef4444' }));
          const lamp = new THREE.Mesh(track(new THREE.SphereGeometry(0.55, 10, 10)), lMat);
          lamp.position.set(post.position.x, post.position.y + 2.4, post.position.z);
          group.add(lamp);
          gateLights.push(lMat);
        }
      }

      const bodyMat = track(new THREE.MeshStandardMaterial({ color: convoy.colorHex, roughness: 0.35, metalness: 0.3 }));
      const rampMat = track(new THREE.MeshStandardMaterial({ color: '#facc15', emissive: '#f59e0b', emissiveIntensity: 0.55 }));
      const cabMat = track(new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.2 }));

      for (let idx = 0; idx < convoy.count; idx++) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(bodyGeo, bodyMat);
        body.position.y = 0.85;
        g.add(body);
        if (convoy.hasRampCollider) {
          const ramp = new THREE.Mesh(rampTopGeo, rampMat);
          ramp.position.set(0, 1.85, 0.2);
          ramp.rotation.x = 0.26;
          g.add(ramp);
        } else {
          const cab = new THREE.Mesh(cabGeo, cabMat);
          cab.position.set(0, 1.9, -0.4);
          g.add(cab);
        }
        group.add(g);
        trafficMeshes.push({ convoy, idx, mesh: g, gateLights });
      }
    }
  }

  // 5. Vertical Crushers (shadow telegraph + slamming block + shockwave ring)
  if (modules.crushers) {
    const shadowGeo = track(new THREE.CircleGeometry(1, 20));
    const shockGeo = track(new THREE.RingGeometry(0.85, 1.0, 24));
    for (const cr of modules.crushers) {
      const s = sampleTrackAtT(samples, cr.t);
      const cx = s.x + s.rx * cr.lateralOffset;
      const cz = s.z + s.rz * cr.lateralOffset;
      const blockGeo = track(new THREE.BoxGeometry(cr.radius * 1.6, cr.radius * 1.4, cr.radius * 1.6));
      const blockMat = track(new THREE.MeshStandardMaterial({
        color: cr.colorHex ?? '#57534e',
        roughness: 0.55,
        metalness: 0.25,
      }));
      const block = new THREE.Mesh(blockGeo, blockMat);
      const deckY = surfaceY(s, cr.lateralOffset);
      block.position.set(cx, deckY + 7.92, cz);
      group.add(block);

      const shadowMat = track(new THREE.MeshBasicMaterial({
        color: '#090d16',
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }));
      const shadow = new THREE.Mesh(shadowGeo, shadowMat);
      shadow.rotation.x = -Math.PI / 2;
      shadow.scale.set(cr.radius * 1.15, cr.radius * 1.15, 1);
      shadow.position.set(cx, deckY, cz);
      group.add(shadow);

      const shockMat = track(new THREE.MeshBasicMaterial({
        color: '#f97316',
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const shockwave = new THREE.Mesh(shockGeo, shockMat);
      shockwave.rotation.x = -Math.PI / 2;
      shockwave.position.set(cx, deckY + 0.06, cz);
      group.add(shockwave);

      crusherMeshes.push({ def: cr, block, shadow, shockwave, baseY: deckY });
    }
  }

  // 6. Rolling Spheres
  if (modules.spheres) {
    for (const sp of modules.spheres) {
      const geo = track(new THREE.DodecahedronGeometry(sp.radius, 1));
      const mat = track(new THREE.MeshStandardMaterial({
        color: sp.colorHex,
        roughness: 0.45,
        metalness: 0.15,
      }));
      const mesh = new THREE.Mesh(geo, mat);
      group.add(mesh);
      sphereMeshes.push({ def: sp, mesh });
    }
  }

  // 7. Radial Bumpers (with Spin-Boost glow ring on antigrav bumpers)
  if (modules.bumpers) {
    for (const b of modules.bumpers) {
      const g = new THREE.Group();
      const baseGeo = track(new THREE.CylinderGeometry(b.radius, b.radius * 1.08, 1.8, 18));
      const baseMat = track(new THREE.MeshStandardMaterial({
        color: b.colorHex ?? '#f43f5e',
        roughness: 0.3,
        metalness: 0.35,
      }));
      const cyl = new THREE.Mesh(baseGeo, baseMat);
      cyl.position.y = 0.9;
      g.add(cyl);

      const ringGeo = track(new THREE.TorusGeometry(b.radius + 0.12, 0.22, 8, 22));
      const ringMat = track(new THREE.MeshBasicMaterial({
        color: b.antigravSpinBoost ? '#22d3ee' : '#fde047',
      }));
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 1.6;
      g.add(ring);

      group.add(g);
      bumperMeshes.push({ def: b, mesh: g, ringMat });
    }
  }

  // 8. Cyclic Bi-Mode Geysers
  if (modules.geysers) {
    const colGeo = track(new THREE.CylinderGeometry(1, 0.65, 1, 12, 1, true));
    const ringGeo = track(new THREE.RingGeometry(0.6, 1.0, 18));
    for (const g of modules.geysers) {
      const s = sampleTrackAtT(samples, g.t);
      const gx = s.x + s.rx * g.lateralOffset;
      const gz = s.z + s.rz * g.lateralOffset;
      const colColor = g.colorHex ?? (g.profile === 'propulsive' ? '#38bdf8' : '#ef4444');
      const colMat = track(new THREE.MeshBasicMaterial({
        color: colColor,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const column = new THREE.Mesh(colGeo, colMat);
      const geyserDeckY = surfaceY(s, g.lateralOffset);
      column.position.set(gx, geyserDeckY + 0.02, gz);
      column.visible = false;
      group.add(column);

      const baseRingMat = track(new THREE.MeshBasicMaterial({
        color: colColor,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const baseRing = new THREE.Mesh(ringGeo, baseRingMat);
      baseRing.rotation.x = -Math.PI / 2;
      baseRing.scale.set(g.radius, g.radius, 1);
      baseRing.position.set(gx, geyserDeckY + 0.04, gz);
      group.add(baseRing);

      geyserMeshes.push({ def: g, column, baseRing: baseRingMat, baseY: geyserDeckY });
    }
  }

  // 9. Elastic Jump Pads
  if (modules.elasticPads) {
    for (let i = 0; i < modules.elasticPads.length; i++) {
      const pad = modules.elasticPads[i];
      const s = sampleTrackAtT(samples, pad.t);
      const geo = track(new THREE.CylinderGeometry(pad.radius, pad.radius * 0.9, 0.55, 20));
      const mat = track(new THREE.MeshStandardMaterial({
        color: pad.colorHex ?? '#22d3ee',
        emissive: pad.colorHex ?? '#06b6d4',
        emissiveIntensity: 0.55,
        roughness: 0.25,
      }));
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(s.x + s.rx * pad.lateralOffset, surfaceY(s, pad.lateralOffset) + 0.17, s.z + s.rz * pad.lateralOffset);
      group.add(mesh);
      elasticMeshes.push({ mesh, phase: i * 1.4 });
    }
  }

  // 10. Kinematic Cannons (barrel + Bézier trajectory beacon rings)
  if (modules.cannons) {
    const barrelGeo = track(new THREE.CylinderGeometry(2.6, 3.0, 6.2, 16));
    const ringGeo = track(new THREE.TorusGeometry(2.8, 0.28, 8, 22));
    for (const c of modules.cannons) {
      const sStart = sampleTrackAtT(samples, c.startT);
      const sEnd = sampleTrackAtT(samples, c.endT);
      const mat = track(new THREE.MeshStandardMaterial({
        color: c.colorHex ?? '#f59e0b',
        emissive: c.colorHex ?? '#d97706',
        emissiveIntensity: 0.4,
        metalness: 0.5,
        roughness: 0.3,
      }));
      const barrel = new THREE.Mesh(barrelGeo, mat);
      barrel.position.set(sStart.x + sStart.rx * c.lateralOffset, surfaceY(sStart, c.lateralOffset) + 2.12, sStart.z + sStart.rz * c.lateralOffset);
      barrel.rotation.y = Math.atan2(-sStart.tx, -sStart.tz);
      barrel.rotation.x = Math.PI * 0.32;
      group.add(barrel);

      const ringMat = track(new THREE.MeshBasicMaterial({ color: '#fde047', transparent: true, opacity: 0.65 }));
      for (const u of [0.25, 0.5, 0.75]) {
        const inv = 1 - u;
        const cx = (sStart.x + sEnd.x) * 0.5;
        const cy = Math.max(sStart.y, sEnd.y) + c.arcHeight;
        const cz = (sStart.z + sEnd.z) * 0.5;
        const rx = inv * inv * sStart.x + 2 * inv * u * cx + u * u * sEnd.x;
        const ry = inv * inv * (sStart.y + 2) + 2 * inv * u * cy + u * u * (sEnd.y + 5);
        const rz = inv * inv * sStart.z + 2 * inv * u * cz + u * u * sEnd.z;
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(rx, ry, rz);
        ring.rotation.y = Math.atan2(-(sEnd.x - sStart.x), -(sEnd.z - sStart.z));
        group.add(ring);
      }
    }
  }

  // 11. Conveyors / Crosswind Belts
  if (modules.conveyors) {
    for (const cv of modules.conveyors) {
      const mat = track(new THREE.MeshBasicMaterial({
        color: cv.colorHex ?? (cv.forwardVel >= 0 ? '#10b981' : '#f43f5e'),
        transparent: true,
        opacity: 0.38,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      const geo = track(buildRibbonAlongT(samples, cv.startT, cv.endT, cv.minLateral, cv.maxLateral, 0.14, hw));
      group.add(new THREE.Mesh(geo, mat));
      conveyorMats.push(mat);
    }
  }

  // 12. Reactive Rhythm Tiles
  if (modules.reactiveTiles) {
    for (const rt of modules.reactiveTiles) {
      const span = rt.endT >= rt.startT ? rt.endT - rt.startT : 1 - rt.startT + rt.endT;
      const mat = track(new THREE.MeshStandardMaterial({
        color: rt.colorHex ?? '#38bdf8',
        emissive: rt.colorHex ?? '#0ea5e9',
        emissiveIntensity: 0.55,
        roughness: 0.3,
      }));
      const geo = track(new THREE.BoxGeometry(hw * 1.45, 0.28, 3.6));
      for (let i = 0; i < rt.count; i++) {
        const u = (i + 0.5) / rt.count;
        const t = (((rt.startT + u * span) % 1) + 1) % 1;
        const s = sampleTrackAtT(samples, t);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(s.x, surfaceY(s, 0) + 0.06, s.z);
        mesh.rotation.y = Math.atan2(-s.tx, -s.tz);
        group.add(mesh);
        reactiveTileMeshes.push({ mesh, baseY: surfaceY(s, 0) + 0.06, phase: i * 0.5 });
      }
    }
  }

  // 13. Collapsing Track Chunks
  if (modules.trackChunks) {
    for (const ch of modules.trackChunks) {
      const minLat = ch.side === 'left' ? -hw : ch.side === 'right' ? 0.5 : -hw * 0.52;
      const maxLat = ch.side === 'left' ? -0.5 : ch.side === 'right' ? hw : hw * 0.52;
      const geo = track(buildRibbonAlongT(samples, ch.startT, ch.endT, minLat, maxLat, 0.16, hw));
      const mat = track(new THREE.MeshStandardMaterial({
        color: ch.colorHex ?? '#d97706',
        emissive: '#92400e',
        emissiveIntensity: 0.18,
        roughness: 0.65,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      }));
      const mesh = new THREE.Mesh(geo, mat);
      group.add(mesh);
      chunkMeshes.push({ def: ch, mesh, mat, baseY: 0 });
    }
  }

  // 14. Secret Paths (shortcut lane + entrance veil)
  if (modules.secretPaths) {
    const veilGeo = track(new THREE.PlaneGeometry(7.2, 4.4));
    for (const sp of modules.secretPaths) {
      const minLat = sp.side === 'left' ? -hw - sp.width : hw;
      const maxLat = sp.side === 'left' ? -hw : hw + sp.width;
      const laneGeo = track(buildRibbonAlongT(samples, sp.startT, sp.endT, minLat, maxLat, 0.12, hw));
      const laneMat = track(new THREE.MeshBasicMaterial({
        color: sp.colorHex ?? '#34d399',
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
      }));
      group.add(new THREE.Mesh(laneGeo, laneMat));

      const s = sampleTrackAtT(samples, sp.startT);
      const sideSign = sp.side === 'left' ? -1 : 1;
      const veilMat = track(new THREE.MeshBasicMaterial({
        color: sp.colorHex ?? '#5eead4',
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      }));
      const veil = new THREE.Mesh(veilGeo, veilMat);
      veil.position.set(s.x + s.rx * sideSign * (hw + sp.width * 0.45), surfaceY(s, sideSign * (hw + sp.width * 0.45)) + 2.12, s.z + s.rz * sideSign * (hw + sp.width * 0.45));
      veil.rotation.y = Math.atan2(-s.tx, -s.tz);
      group.add(veil);
      secretMeshes.push({ def: sp, veil, veilMat });
    }
  }

  return {
    group,
    trafficMeshes,
    crusherMeshes,
    sphereMeshes,
    bumperMeshes,
    geyserMeshes,
    elasticMeshes,
    conveyorMats,
    reactiveTileMeshes,
    chunkMeshes,
    secretMeshes,
    disposables,
  };
}

export function updateTrackModulesVisuals(
  rig: TrackModulesVisualRig | null,
  circuit: CircuitDef,
  samples: TrackSample[],
  elapsedTrackTime: number,
  leaderLap: number
): void {
  if (!rig) return;
  const bpm = circuit.beatBpm ?? 120;
  const beat = computeBeatClock(elapsedTrackTime, bpm);

  // Update traffic convoys & crossing warnings
  for (const tm of rig.trafficMeshes) {
    const pose = evaluateTrafficPose(tm.convoy, tm.idx, elapsedTrackTime, samples, circuit.roadHalfWidth);
    tm.mesh.position.set(pose.x, pose.y, pose.z);
    tm.mesh.rotation.y = pose.heading;
    if (tm.gateLights.length > 0) {
      const blinkHex = pose.warningActive ? (Math.sin(elapsedTrackTime * 16) > 0 ? 0xef4444 : 0xfde047) : 0x334155;
      for (const lm of tm.gateLights) lm.color.setHex(blinkHex);
    }
  }

  // Update vertical crushers
  for (const cm of rig.crusherMeshes) {
    const st = evaluateCrusherState(cm.def, elapsedTrackTime, bpm);
    cm.block.position.y = cm.baseY + cm.def.radius * 0.72 + st.heightNorm * 9.5;
    (cm.shadow.material as THREE.MeshBasicMaterial).opacity = 0.14 + st.telegraphAlpha * 0.5;
    const swMat = cm.shockwave.material as THREE.MeshBasicMaterial;
    if (st.shockwaveActive && cm.def.shockwaveRadius) {
      swMat.opacity = 0.65;
      cm.shockwave.scale.set(cm.def.shockwaveRadius, cm.def.shockwaveRadius, 1);
    } else {
      swMat.opacity = 0;
    }
  }

  // Update rolling spheres
  for (const sm of rig.sphereMeshes) {
    const pose = evaluateSpherePose(sm.def, elapsedTrackTime, samples, circuit.roadHalfWidth);
    sm.mesh.position.set(pose.x, pose.y, pose.z);
    sm.mesh.rotation.z = -elapsedTrackTime * sm.def.speed;
  }

  // Update radial bumpers
  for (const bm of rig.bumperMeshes) {
    const pose = evaluateBumperPose(bm.def, elapsedTrackTime, samples, circuit.roadHalfWidth);
    bm.mesh.position.set(pose.x, pose.y, pose.z);
    const pulse = 1 + beat.pulse * 0.08;
    bm.mesh.scale.set(pulse, 1, pulse);
  }

  // Update bi-mode geysers
  for (const gm of rig.geyserMeshes) {
    const st = evaluateGeyserState(gm.def, elapsedTrackTime, bpm);
    gm.baseRing.opacity = 0.25 + st.telegraph * 0.6;
    if (st.intensity > 0.04) {
      gm.column.visible = true;
      const h = st.intensity * (gm.def.profile === 'propulsive' ? 14.0 : 10.5);
      gm.column.scale.set(gm.def.radius * (0.7 + st.intensity * 0.35), h, gm.def.radius * (0.7 + st.intensity * 0.35));
      gm.column.position.y = gm.baseY + h * 0.5;
    } else {
      gm.column.visible = false;
    }
  }

  // Pulse elastic pads
  for (const em of rig.elasticMeshes) {
    const s = 1 + Math.sin(elapsedTrackTime * 5 + em.phase) * 0.06;
    em.mesh.scale.set(s, 1 + Math.sin(elapsedTrackTime * 5 + em.phase) * 0.14, s);
  }

  // Shimmer conveyor belts
  for (const cm of rig.conveyorMats) {
    cm.opacity = 0.28 + beat.pulse * 0.22;
  }

  // Bounce reactive tiles on beatClock
  for (const rt of rig.reactiveTileMeshes) {
    const lift = Math.max(0, beat.pulse) * 0.55;
    rt.mesh.position.y = rt.baseY + lift;
  }

  // Update collapsing trackChunks
  for (const ch of rig.chunkMeshes) {
    const phase = getTrackChunkPhase(ch.def, leaderLap);
    if (phase === 'intact') {
      ch.mesh.visible = true;
      ch.mesh.position.y = ch.baseY;
      ch.mat.opacity = 0.62;
    } else if (phase === 'warning') {
      ch.mesh.visible = true;
      ch.mesh.position.y = ch.baseY + Math.sin(elapsedTrackTime * 34) * 0.18;
      ch.mat.color.setHex(Math.sin(elapsedTrackTime * 14) > 0 ? 0xef4444 : 0xfacc15);
      ch.mat.opacity = 0.85;
    } else {
      ch.mesh.visible = false;
    }
  }

  // Update secret path entrance veils
  for (const sp of rig.secretMeshes) {
    const open = isSecretPathOpen(sp.def, leaderLap, true);
    sp.veilMat.opacity = open ? 0.28 : 0.72;
  }
}

export function disposeTrackModulesVisuals(rig: TrackModulesVisualRig | null): void {
  if (!rig) return;
  for (const d of rig.disposables) {
    d.dispose();
  }
}
