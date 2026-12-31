import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Rotate3d } from 'lucide-react';
import { getCharacterById, getCharacterPaint } from '../game/catalog';
import { buildCharacterPreviewRig, buildCompositeKartRig } from '../game/kartBuilder';
import { createArcadeEnvironmentScene, createCheckeredTurntableTexture } from '../game/textures';

interface ModelPreview360Props {
  mode: 'character' | 'vehicle';
  characterId: string;
  kartId: string;
  className?: string;
  rotated?: boolean;
}

function disposeObjectSubtree(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry?.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((mat) => {
        if (mat) {
          // Never dispose shared module-level textures from kartBuilder.ts
          mat.dispose();
        }
      });
    } else if (child instanceof THREE.Sprite) {
      child.material?.dispose();
    }
  });
}

export const ModelPreview360: React.FC<ModelPreview360Props> = ({
  mode,
  characterId,
  kartId,
  className = 'h-48 sm:h-56',
  rotated = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const modelGroupRef = useRef<THREE.Group | null>(null);
  const ringMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const yawRef = useRef<number>(Math.PI * 0.78); // Heroic 3/4 front view facing camera
  const pitchRef = useRef<number>(0.24);
  const draggingRef = useRef<boolean>(false);
  const lastXRef = useRef<number>(0);
  const lastYRef = useRef<number>(0);
  const lastDragTimeRef = useRef<number>(0);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const renderOnceRef = useRef<(() => void) | null>(null);

  const ch = getCharacterById(characterId);

  // Initialize one persistent WebGLRenderer for the preview box
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = Math.max(120, container.clientWidth || 320);
    const height = Math.max(120, container.clientHeight || 200);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'default',
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // Bright sunny arcade sky PMREM reflections so helmets, clearcoat paint & alloy rims sparkle!
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = createArcadeEnvironmentScene();
    const envTex = pmrem.fromScene(envScene, 0.03).texture;
    scene.environment = envTex;
    envScene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.MeshBasicMaterial;
        mat.map?.dispose();
        mat.dispose();
      }
    });
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    cameraRef.current = camera;

    // Crisp balanced Mario Kart showroom 3-point lighting (rich paint, zero whiteout!)
    const hemi = new THREE.HemisphereLight('#e2f2ff', '#273449', 0.92);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#fff6e5', 1.75);
    key.position.set(4.5, 6.5, 5.5);
    scene.add(key);

    const rim = new THREE.DirectionalLight('#38bdf8', 1.05);
    rim.position.set(-4.5, 3.2, -5);
    scene.add(rim);

    const fill = new THREE.DirectionalLight('#fde68a', 0.45);
    fill.position.set(0, -1, 4);
    scene.add(fill);

    // Sleek textured showroom turntable pedestal
    const turntableTex = createCheckeredTurntableTexture();
    const pedestalBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.9, 0.14, 42),
      new THREE.MeshStandardMaterial({
        map: turntableTex,
        metalness: 0.65,
        roughness: 0.3,
      })
    );
    pedestalBase.position.y = -0.07;
    scene.add(pedestalBase);

    const ringMat = new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.9,
    });
    ringMatRef.current = ringMat;
    const pedestalRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.72, 0.042, 10, 48),
      ringMat
    );
    pedestalRing.rotation.x = Math.PI / 2;
    pedestalRing.position.y = 0.01;
    scene.add(pedestalRing);

    const modelGroup = new THREE.Group();
    modelGroupRef.current = modelGroup;
    scene.add(modelGroup);

    const renderFrame = () => {
      const targetY = modeRef.current === 'character' ? 0.78 : 0.68;
      const baseDist = modeRef.current === 'character' ? 3.55 : 5.1;
      const aspectScale = camera.aspect < 1.2 ? Math.min(2.1, 1.2 / Math.max(0.45, camera.aspect)) : 1;
      const dist = baseDist * aspectScale;
      const p = pitchRef.current;
      const y = yawRef.current;

      modelGroup.rotation.y = y;
      camera.position.set(0, targetY + Math.sin(p) * dist, Math.cos(p) * dist);
      camera.lookAt(0, targetY, 0);
      renderer.render(scene, camera);
    };
    renderOnceRef.current = renderFrame;

    // Gentle auto-turntable animation (pauses while dragging)
    let rafId = 0;
    let lastTime = performance.now();
    const isSoftware = /swiftshader|llvmpipe|software/i.test(
      renderer.getContext()?.getParameter?.(renderer.getContext().RENDERER) ?? ''
    );
    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      if (!draggingRef.current && now - lastDragTimeRef.current > 900) {
        yawRef.current += dt * (isSoftware ? 0.45 : 0.62);
      }
      renderFrame();
    };
    rafId = window.requestAnimationFrame(animate);

    const handleResize = () => {
      const w = Math.max(120, container.clientWidth || 320);
      const h = Math.max(120, container.clientHeight || 200);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderFrame();
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      if (modelGroupRef.current) {
        disposeObjectSubtree(modelGroupRef.current);
      }
      envTex.dispose();
      turntableTex.dispose();
      renderer.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
      modelGroupRef.current = null;
      ringMatRef.current = null;
      cameraRef.current = null;
      renderOnceRef.current = null;
    };
  }, []);

  // Track current mode inside the animation loop without recreating WebGL context
  const modeRef = useRef<'character' | 'vehicle'>(mode);
  modeRef.current = mode;

  // Rebuild displayed 3D model whenever mode, character, or vehicle changes
  useEffect(() => {
    const group = modelGroupRef.current;
    if (!group) return;

    while (group.children.length > 0) {
      const child = group.children.pop()!;
      disposeObjectSubtree(child);
    }

    const paint = getCharacterPaint(characterId);
    if (ringMatRef.current) {
      ringMatRef.current.color.set(paint.hex);
    }

    if (mode === 'character') {
      const charRig = buildCharacterPreviewRig(characterId);
      charRig.scale.setScalar(1.08);
      group.add(charRig);
    } else {
      const kartRig = buildCompositeKartRig(kartId, characterId, paint, false);
      group.add(kartRig.root);
    }

    // Heroic 3/4 front-side angle showcasing alloy rims, sidepods & expressive driver face!
    yawRef.current = mode === 'character' ? Math.PI * 0.88 : Math.PI * 0.66;
    pitchRef.current = mode === 'character' ? 0.16 : 0.27;
    renderOnceRef.current?.();
  }, [mode, characterId, kartId]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    lastXRef.current = e.clientX;
    lastYRef.current = e.clientY;
    lastDragTimeRef.current = performance.now();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    let dx = e.clientX - lastXRef.current;
    let dy = e.clientY - lastYRef.current;
    lastXRef.current = e.clientX;
    lastYRef.current = e.clientY;
    if (rotated) {
      dx = -dx;
      dy = -dy;
    }
    yawRef.current += dx * 0.015;
    pitchRef.current = Math.max(0.05, Math.min(0.75, pitchRef.current + dy * 0.008));
    lastDragTimeRef.current = performance.now();
    renderOnceRef.current?.();
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
    lastDragTimeRef.current = performance.now();
  };

  return (
    <div
      className={`relative w-full overflow-hidden rounded-xl border border-white/15 bg-gradient-to-b from-[#162135] via-[#0c1322] to-[#080d16] ${className}`}
      style={{
        boxShadow: `inset 0 0 48px ${ch.suitHex}22`,
      }}
    >
      {/* Subtle radial backlight tinted with character signature color */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at 50% 62%, ${ch.suitHex}33 0%, transparent 66%)`,
        }}
      />

      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onLostPointerCapture={handlePointerUp}
        aria-label={
          mode === 'character'
            ? `Aperçu 360° du pilote ${ch.name}`
            : `Aperçu 360° du véhicule avec ${ch.name}`
        }
        className="touch-none relative z-10 h-full w-full cursor-grab active:cursor-grabbing"
      />

      {/* Minimal corner badge */}
      <div className="pointer-events-none absolute bottom-2 right-2.5 z-20 inline-flex items-center gap-1 rounded-md bg-[#0b1018]/78 px-2 py-1 text-[10px] font-bold text-slate-200 border border-white/10">
        <Rotate3d className="h-3.5 w-3.5 text-amber-300" />
        <span>360°</span>
      </div>

      {/* Character signature color indicator */}
      <div className="pointer-events-none absolute bottom-2 left-2.5 z-20 inline-flex items-center gap-1.5 rounded-md bg-[#0b1018]/78 px-2 py-1 text-[10px] font-bold text-white border border-white/10">
        <span
          className="h-3 w-3 rounded-full border border-white/50"
          style={{ backgroundColor: ch.suitHex }}
        />
        <span>{ch.name}</span>
      </div>
    </div>
  );
};
