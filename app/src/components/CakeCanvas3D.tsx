import {
  Component,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ErrorInfo,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import {
  computeCakePoseFromStory,
  type CakeLayerPose,
  type StoryScrollState,
} from "../lib/cakeChoreography.ts";
import {
  createCeramicStandGeometry,
  createChocolateCurlGeometry,
  createOrganicTierGeometry,
} from "../lib/cakeGeometry.ts";
import {
  createCakeTextures,
  disposeCakeTextures,
} from "../lib/cakeTextures.ts";
import {
  computePourStreamTransform,
  createFluidGanacheGeometry,
  createInitialGanacheState,
  createPourStreamGeometry,
  snapGanacheFluidToProgress,
  stepGanacheFluid,
  updateFluidGanacheGeometry,
} from "../lib/ganacheFluid.ts";
import {
  createScenePropGeometries,
  SCENE_PROP_LAYOUTS,
  SCENE_VERTICAL_TRAVEL_MULTIPLIER,
  type ScenePropPlacement,
} from "../lib/sceneProps.ts";

interface CakeCanvas3DProps {
  storyStateRef: MutableRefObject<StoryScrollState>;
  reducedMotion: boolean;
}

function isWebGLAvailable(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
      (canvas.getContext("webgl2") || canvas.getContext("webgl"))
    );
  } catch {
    return false;
  }
}

function CakeFallbackIllustration({ label }: { label: string }) {
  return (
    <div className="bf-cake-fallback" role="img" aria-label={label}>
      <svg viewBox="0 0 360 340" className="bf-cake-fallback-svg" aria-hidden="true">
        <defs>
          <linearGradient id="bfPlate" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fffaf5" />
            <stop offset="100%" stopColor="#e5d7cb" />
          </linearGradient>
          <linearGradient id="bfSponge" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#3c1d15" />
            <stop offset="45%" stopColor="#633524" />
            <stop offset="100%" stopColor="#31160f" />
          </linearGradient>
          <linearGradient id="bfUpper" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#f3d5dc" />
            <stop offset="45%" stopColor="#fbf2ec" />
            <stop offset="100%" stopColor="#ebd0d7" />
          </linearGradient>
        </defs>
        <ellipse cx="180" cy="276" rx="116" ry="15" fill="rgba(54,25,38,0.16)" />
        <rect x="162" y="238" width="36" height="36" rx="10" fill="url(#bfPlate)" />
        <ellipse cx="180" cy="272" rx="68" ry="12" fill="url(#bfPlate)" />
        <ellipse cx="180" cy="238" rx="134" ry="20" fill="url(#bfPlate)" />
        <rect x="74" y="168" width="212" height="66" rx="12" fill="url(#bfSponge)" />
        <path
          d="M72 174 Q92 198 112 176 Q132 206 152 176 Q172 198 192 176 Q214 206 234 176 Q256 196 288 174 L288 164 L72 164 Z"
          fill="#24100b"
        />
        <ellipse cx="180" cy="166" rx="108" ry="16" fill="#2f160e" />
        <rect x="108" y="110" width="144" height="58" rx="10" fill="url(#bfUpper)" />
        <ellipse cx="180" cy="112" rx="72" ry="13" fill="#fcf3ed" />
        <circle cx="142" cy="104" r="11" fill="#fff9f5" />
        <circle cx="180" cy="100" r="12" fill="#fff9f5" />
        <circle cx="218" cy="104" r="11" fill="#fff9f5" />
        <path d="M160 88 C160 72 178 68 180 86 C182 68 200 72 200 88 C196 102 180 108 180 108 C180 108 164 102 160 88 Z" fill="#c72b47" />
        <circle cx="146" cy="91" r="8" fill="#c72b47" />
        <circle cx="214" cy="91" r="8" fill="#c72b47" />
      </svg>
    </div>
  );
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

class CakeCanvasErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Gracefully fall back to the static illustration if WebGL fails at runtime.
  }

  render() {
    if (this.state.hasError) {
      return (
        <CakeFallbackIllustration label="Multi-layer frosted celebration cake illustration" />
      );
    }
    return this.props.children;
  }
}

const PEARL_COUNT = 28;
const ROSETTE_COUNT = 8;

function applyLayerTransform(
  group: THREE.Group | null,
  layer: CakeLayerPose,
  dt: number
) {
  if (!group) return;

  // Always preserve 1:1 full scale so layers enter cleanly from screen edges
  group.scale.setScalar(1);

  if (layer.visible) {
    // ALWAYS enter from strictly off-screen originY (never spawn mid-screen on fast scroll ticks!)
    if (!group.visible) {
      group.visible = true;
      group.position.y = layer.originY;
      group.rotation.y = layer.spin;
      return;
    }
    group.position.y = THREE.MathUtils.damp(group.position.y, layer.y, 12, dt);
    group.rotation.y = THREE.MathUtils.damp(group.rotation.y, layer.spin, 11, dt);
  } else if (group.visible) {
    // Travel smoothly all the way back past originY off-screen, then hide
    group.position.y = THREE.MathUtils.damp(group.position.y, layer.originY, 10, dt);
    if (Math.abs(group.position.y - layer.originY) < 0.35) {
      group.visible = false;
      group.position.y = layer.originY;
    }
  }
}

function ProceduralCake({ storyStateRef, reducedMotion }: CakeCanvas3DProps) {
  const { camera, viewport, size } = useThree();
  const stageGroupRef = useRef<THREE.Group>(null);
  const rootRef = useRef<THREE.Group>(null);
  const baseTierRef = useRef<THREE.Group>(null);
  const fillingRef = useRef<THREE.Group>(null);
  const pourStreamRef = useRef<THREE.Mesh>(null);
  const upperTierRef = useRef<THREE.Group>(null);
  const toppingsRef = useRef<THREE.Group>(null);
  const sceneRefs = useRef<Array<THREE.Group | null>>([null, null, null, null, null]);
  const pointerRef = useRef({ x: 0, y: 0 });
  const fluidStateRef = useRef(createInitialGanacheState(reducedMotion));

  // Deterministic mount pose ensures ZERO flash of hidden ingredients on frame 0
  const initialPose = useMemo(
    () =>
      computeCakePoseFromStory(
        {
          overallProgress: 0,
          activeChapterIndex: 0,
          chapters: [
            { sceneOffsetNorm: 0, dwellProgress: 0 },
            { sceneOffsetNorm: -1, dwellProgress: 0 },
            { sceneOffsetNorm: -2, dwellProgress: 0 },
            { sceneOffsetNorm: -3, dwellProgress: 0 },
            { sceneOffsetNorm: -4, dwellProgress: 0 },
          ],
        },
        reducedMotion
      ),
    [reducedMotion]
  );

  const textures = useMemo(() => createCakeTextures(), []);
  const spongeNormalScale = useMemo(() => new THREE.Vector2(1.2, 1.2), []);
  const buttercreamNormalScale = useMemo(() => new THREE.Vector2(0.85, 0.85), []);
  const ganacheNormalScale = useMemo(() => new THREE.Vector2(0.28, 0.28), []);
  const berryNormalScale = useMemo(() => new THREE.Vector2(1.1, 1.1), []);

  const fluidGanache = useMemo(
    () => createFluidGanacheGeometry(1.41, 0.282, [2, 1]),
    []
  );

  const geometries = useMemo(() => {
    const propGeos = createScenePropGeometries();
    return {
      baseTier: createOrganicTierGeometry(1.42, 0.84, 0.06, 0.007, 72, [3.5, 1.1]),
      upperTier: createOrganicTierGeometry(1.01, 0.74, 0.055, 0.009, 72, [2, 1]),
      pourStream: createPourStreamGeometry(),
      curlA: createChocolateCurlGeometry(0.24, 0.54),
      curlB: createChocolateCurlGeometry(0.2, 0.44),
      stand: createCeramicStandGeometry(),
      ...propGeos,
    };
  }, []);

  // Tilt-shift horizontal frustum offset places world x=0 at 71% on desktop
  // with ZERO off-axis perspective lean / sideways tilt!
  useLayoutEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      if (size.width >= 900) {
        const offsetX = -Math.round(size.width * 0.21);
        camera.setViewOffset(size.width, size.height, offsetX, 0, size.width, size.height);
      } else {
        camera.clearViewOffset();
      }
      camera.updateProjectionMatrix();
    }
    return () => {
      if (camera instanceof THREE.PerspectiveCamera) {
        camera.clearViewOffset();
        camera.updateProjectionMatrix();
      }
    };
  }, [camera, size.width, size.height]);

  // Sync synchronously before first paint in case page reloads mid-scroll
  useLayoutEffect(() => {
    const pose = computeCakePoseFromStory(storyStateRef.current, reducedMotion);
    if (stageGroupRef.current) {
      stageGroupRef.current.position.x = 0;
    }
    const radius = 8.8;
    const elev = pose.cameraElevation;
    camera.position.set(0, Math.sin(elev) * radius, Math.cos(elev) * radius);
    camera.lookAt(0, 0.15, 0);
    if (rootRef.current) {
      rootRef.current.position.y = pose.groupY;
      rootRef.current.rotation.set(0, pose.groupRotation[1], 0);
    }
    const snap = (g: THREE.Group | null, l: CakeLayerPose) => {
      if (!g) return;
      g.visible = l.visible;
      g.position.y = l.y;
      g.scale.setScalar(l.scale);
      g.rotation.y = l.spin;
    };
    snap(baseTierRef.current, pose.baseTier);
    snap(fillingRef.current, pose.fillingAndDrip);
    snap(upperTierRef.current, pose.upperTier);
    snap(toppingsRef.current, pose.toppings);

    // Snap viscous ganache fluid pool & drip strands immediately for zero-flash mount
    snapGanacheFluidToProgress(fluidStateRef.current, pose.ganachePourProgress);
    updateFluidGanacheGeometry(
      fluidGanache.geometry,
      fluidGanache.config,
      fluidStateRef.current
    );
    if (pourStreamRef.current) {
      const stream = computePourStreamTransform(fluidStateRef.current);
      pourStreamRef.current.visible = stream.visible;
      pourStreamRef.current.position.y = stream.y;
      pourStreamRef.current.scale.set(
        stream.radiusScale,
        stream.scaleY,
        stream.radiusScale
      );
    }

    // Pixel-lock 3D background tabletop scenes to their HTML color bands (0 = STILL!)
    const sceneTravelSpan = viewport.height * SCENE_VERTICAL_TRAVEL_MULTIPLIER;
    for (let i = 0; i < pose.sceneOffsetsNorm.length; i++) {
      const offsetNorm = pose.sceneOffsetsNorm[i] ?? -i;
      const group = sceneRefs.current[i];
      if (!group) continue;
      group.visible = Math.abs(offsetNorm) < 1.35;
      group.position.y = offsetNorm * sceneTravelSpan;
    }
  }, [storyStateRef, reducedMotion, fluidGanache, viewport.height, camera]);

  useEffect(() => {
    return () => {
      disposeCakeTextures(textures);
      fluidGanache.geometry.dispose();
      Object.values(geometries).forEach((geo) => geo.dispose());
    };
  }, [textures, geometries, fluidGanache]);

  useEffect(() => {
    if (reducedMotion) return;
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      pointerRef.current.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointerRef.current.y = THREE.MathUtils.clamp(ny, -1, 1);
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, [reducedMotion]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const pose = computeCakePoseFromStory(storyStateRef.current, reducedMotion);
    const t = state.clock.elapsedTime;
    // Keep stage centered on optical axis (setViewOffset frames it on the right cleanly)
    if (stageGroupRef.current) {
      stageGroupRef.current.position.x = 0;
    }
    // Grounded physical weight: camera orbits elevation smoothly while cake stays 100% level!
    const parallaxCamX = reducedMotion ? 0 : pointerRef.current.x * 0.45;
    const parallaxElev = reducedMotion ? 0 : -pointerRef.current.y * 0.045;
    const targetElev = THREE.MathUtils.clamp(pose.cameraElevation + parallaxElev, 0.14, 0.72);
    const camRadius = 8.8;
    const targetCamY = Math.sin(targetElev) * camRadius;
    const targetCamZ = Math.cos(targetElev) * camRadius;
    const cam = state.camera;
    cam.position.x = THREE.MathUtils.damp(cam.position.x, parallaxCamX, 6, dt);
    cam.position.y = THREE.MathUtils.damp(cam.position.y, targetCamY, 7, dt);
    cam.position.z = THREE.MathUtils.damp(cam.position.z, targetCamZ, 7, dt);
    cam.lookAt(0, 0.15, 0);

    const idleSpin = reducedMotion
      ? 0.35
      : pose.groupRotation[1] + t * 0.055;

    if (rootRef.current) {
      rootRef.current.position.y = THREE.MathUtils.damp(
        rootRef.current.position.y,
        pose.groupY + pose.landingDipY,
        10,
        dt
      );
      const nextSquashY = THREE.MathUtils.damp(
        rootRef.current.scale.y,
        0.88 * pose.landingSquashY,
        14,
        dt
      );
      rootRef.current.scale.set(0.88, nextSquashY, 0.88);
      rootRef.current.rotation.x = 0;
      rootRef.current.rotation.z = 0;
      rootRef.current.rotation.y = THREE.MathUtils.damp(
        rootRef.current.rotation.y,
        idleSpin,
        7,
        dt
      );
    }

    applyLayerTransform(baseTierRef.current, pose.baseTier, dt);
    applyLayerTransform(upperTierRef.current, pose.upperTier, dt);
    applyLayerTransform(toppingsRef.current, pose.toppings, dt);

    // Real-time viscous fluid spring-damper simulation for poured chocolate ganache
    const isFluidMoving = stepGanacheFluid(
      fluidStateRef.current,
      pose.ganachePourProgress,
      dt,
      pointerRef.current.x,
      pointerRef.current.y,
      reducedMotion
    );

    if (fillingRef.current) {
      const showGanache =
        pose.ganachePourProgress > 0.005 ||
        fluidStateRef.current.poolSpread > 0.015;
      fillingRef.current.visible = showGanache;
      fillingRef.current.position.y = 0;
      fillingRef.current.scale.setScalar(1);
    }

    if (isFluidMoving) {
      updateFluidGanacheGeometry(
        fluidGanache.geometry,
        fluidGanache.config,
        fluidStateRef.current
      );
    }

    if (pourStreamRef.current) {
      const stream = computePourStreamTransform(fluidStateRef.current);
      pourStreamRef.current.visible = stream.visible;
      if (stream.visible) {
        const wobbleX = Math.sin(stream.wobblePhase * 1.6) * 0.025;
        const wobbleZ = Math.cos(stream.wobblePhase * 1.3) * 0.025;
        pourStreamRef.current.position.set(wobbleX, stream.y, wobbleZ);
        pourStreamRef.current.scale.set(
          stream.radiusScale,
          stream.scaleY,
          stream.radiusScale
        );
      }
    }

    // 1:1 pixel-locked tabletop scenes: stationary (offsetNorm === 0) during entire dwell!
    const sceneTravelSpan = viewport.height * SCENE_VERTICAL_TRAVEL_MULTIPLIER;
    for (let i = 0; i < pose.sceneOffsetsNorm.length; i++) {
      const offsetNorm = pose.sceneOffsetsNorm[i] ?? -i;
      const group = sceneRefs.current[i];
      if (!group) continue;
      group.visible = Math.abs(offsetNorm) < 1.35;
      if (group.visible) {
        group.position.y = offsetNorm * sceneTravelSpan;
      }
    }
  });

  const renderPropMaterial = (prop: ScenePropPlacement) => {
    switch (prop.material) {
      case "ganacheTextured":
        return (
          <meshPhysicalMaterial
            map={textures.ganacheMap}
            normalMap={textures.ganacheNormal}
            normalScale={ganacheNormalScale}
            roughness={0.28}
            clearcoat={0.48}
            clearcoatRoughness={0.24}
            specularColor="#dfb07e"
            specularIntensity={0.6}
          />
        );
      case "darkCouverture":
        return (
          <meshPhysicalMaterial
            color="#3d1c12"
            roughness={0.3}
            clearcoat={0.46}
            clearcoatRoughness={0.24}
            specularColor="#dfb07e"
            specularIntensity={0.58}
          />
        );
      case "deepEspresso":
        return (
          <meshPhysicalMaterial
            color="#351810"
            roughness={0.32}
            clearcoat={0.44}
            clearcoatRoughness={0.26}
            specularColor="#dfb07e"
            specularIntensity={0.55}
          />
        );
      case "strawberry":
        return (
          <meshPhysicalMaterial
            map={textures.strawberryMap}
            normalMap={textures.strawberryNormal}
            normalScale={berryNormalScale}
            roughnessMap={textures.strawberryRoughness}
            roughness={0.29}
            clearcoat={0.75}
            clearcoatRoughness={0.19}
          />
        );
      case "rosetteCream":
        return (
          <meshPhysicalMaterial
            color="#fcf3ee"
            roughness={0.46}
            sheen={0.35}
            sheenColor="#ffffff"
            sheenRoughness={0.55}
          />
        );
      case "rosetteBlush":
        return (
          <meshPhysicalMaterial
            color="#faedf1"
            roughness={0.46}
            sheen={0.35}
            sheenColor="#ffffff"
            sheenRoughness={0.55}
          />
        );
      case "goldPearl":
        return (
          <meshStandardMaterial
            color="#d9ab55"
            metalness={0.86}
            roughness={0.22}
          />
        );
      case "solidMatte":
        return (
          <meshStandardMaterial
            color={prop.color ?? "#efe0cd"}
            roughness={prop.roughness ?? 0.6}
          />
        );
    }
  };

  const renderSceneProp = (prop: ScenePropPlacement, propIdx: number) => {
    const rot = prop.rotation
      ? ([prop.rotation[0], prop.rotation[1], prop.rotation[2]] as [number, number, number])
      : ([0, 0, 0] as [number, number, number]);
    const pos = [prop.position[0], prop.position[1], prop.position[2]] as [
      number,
      number,
      number,
    ];
    const scaleProp: number | [number, number, number] =
      prop.scale === undefined
        ? 1
        : typeof prop.scale === "number"
          ? prop.scale
          : [prop.scale[0], prop.scale[1], prop.scale[2]];

    if (prop.geometry === "berry" && prop.withLeaves) {
      const s = typeof scaleProp === "number" ? scaleProp : scaleProp[0];
      return (
        <group key={prop.id} position={pos} rotation={rot}>
          <mesh geometry={geometries.berry} scale={s}>
            {renderPropMaterial(prop)}
          </mesh>
          {[0, 1, 2, 3, 4, 5].map((li) => {
            const la = (li / 6) * Math.PI * 2 + propIdx * 0.35;
            return (
              <mesh
                key={li}
                geometry={geometries.leaf}
                position={[
                  Math.cos(la) * 0.027 * s,
                  0.19 * s,
                  Math.sin(la) * 0.027 * s,
                ]}
                rotation={[-Math.PI / 2.45, 0, -la]}
                scale={s * 0.95}
              >
                <meshStandardMaterial
                  color="#2f663a"
                  roughness={0.58}
                  side={THREE.DoubleSide}
                />
              </mesh>
            );
          })}
        </group>
      );
    }

    return (
      <mesh
        key={prop.id}
        geometry={geometries[prop.geometry]}
        position={pos}
        rotation={rot}
        scale={scaleProp}
      >
        {renderPropMaterial(prop)}
      </mesh>
    );
  };

  return (
    <group ref={stageGroupRef}>
      <group
        ref={rootRef}
        scale={0.88}
        position={[0, initialPose.groupY, 0]}
        rotation={initialPose.groupRotation}
      >
        {/* Layer 1: Baked Porous Cocoa Sponge Tier + Brushed Champagne-Gold Cake Board */}
        <group
          ref={baseTierRef}
          visible={initialPose.baseTier.visible}
          position={[0, initialPose.baseTier.y, 0]}
          scale={initialPose.baseTier.scale}
        >
          <mesh position={[0, -0.585, 0]}>
            <cylinderGeometry args={[1.56, 1.56, 0.055, 72]} />
            <meshStandardMaterial
              map={textures.goldBoardMap}
              roughnessMap={textures.goldBoardRoughness}
              metalness={0.62}
              roughness={0.34}
            />
          </mesh>
          <mesh
            geometry={geometries.baseTier}
            position={[0, -0.145, 0]}
          >
            <meshStandardMaterial
              map={textures.spongeMap}
              normalMap={textures.spongeNormal}
              normalScale={spongeNormalScale}
              roughnessMap={textures.spongeRoughness}
              roughness={0.92}
              metalness={0.01}
            />
          </mesh>
        </group>

        {/* Layer 2: Real-Time Viscous Fluid Chocolate Ganache (Flush on Sponge) */}
        <group
          ref={fillingRef}
          visible={initialPose.fillingAndDrip.visible}
          position={[0, 0, 0]}
          scale={1}
        >
          {/* In-place deforming viscous liquid pool + welded meniscus + rounded drips */}
          <mesh geometry={fluidGanache.geometry}>
            <meshPhysicalMaterial
              map={textures.ganacheMap}
              normalMap={textures.ganacheNormal}
              normalScale={ganacheNormalScale}
              roughnessMap={textures.ganacheRoughness}
              roughness={0.24}
              metalness={0.02}
              clearcoat={0.62}
              clearcoatRoughness={0.24}
              specularColor="#dfb07e"
              specularIntensity={0.65}
              sheen={0.18}
              sheenColor="#6e3622"
              ior={1.48}
            />
          </mesh>
          {/* Sculpted gravity-stretched pour ribbon with flared meniscus trumpet */}
          <mesh
            ref={pourStreamRef}
            geometry={geometries.pourStream}
            visible={false}
            position={[0, 3.05, 0]}
          >
            <meshPhysicalMaterial
              map={textures.ganacheMap}
              normalMap={textures.ganacheNormal}
              normalScale={ganacheNormalScale}
              roughness={0.24}
              metalness={0.02}
              clearcoat={0.62}
              clearcoatRoughness={0.24}
              specularColor="#dfb07e"
              specularIntensity={0.65}
              ior={1.48}
            />
          </mesh>
        </group>

        {/* Layer 3: Upper Hand-Frosted Vanilla-Blush Buttercream Tier */}
        <group
          ref={upperTierRef}
          visible={initialPose.upperTier.visible}
          position={[0, initialPose.upperTier.y, 0]}
          scale={initialPose.upperTier.scale}
          rotation={[0, initialPose.upperTier.spin, 0]}
        >
          <group position={[0, -0.1, 0]}>
            <mesh
              geometry={geometries.upperTier}
              position={[0, 0.785, 0]}
            >
              <meshPhysicalMaterial
                map={textures.buttercreamMap}
                normalMap={textures.buttercreamNormal}
                normalScale={buttercreamNormalScale}
                roughnessMap={textures.buttercreamRoughness}
                roughness={0.5}
                metalness={0.0}
                sheen={0.35}
                sheenColor="#fffaf6"
                sheenRoughness={0.62}
              />
            </mesh>
            {/* Piped buttercream pearl border around tier seam */}
            {Array.from({ length: PEARL_COUNT }, (_, i) => {
              const angle = (i / PEARL_COUNT) * Math.PI * 2;
              const r = 1.032;
              return (
                <mesh
                  key={i}
                  position={[Math.cos(angle) * r, 0.455, Math.sin(angle) * r]}
                  scale={[1.08, 0.88, 1.08]}
                >
                  <sphereGeometry args={[0.062, 16, 14]} />
                  <meshPhysicalMaterial
                    color="#faecf0"
                    roughness={0.44}
                    sheen={0.3}
                    sheenColor="#ffffff"
                  />
                </mesh>
              );
            })}
          </group>
        </group>

        {/* Layer 4: Fluted Piped Rosettes, Seeded Strawberries, Chocolate Curls & Gold Pearls */}
        <group
          ref={toppingsRef}
          visible={initialPose.toppings.visible}
          position={[0, initialPose.toppings.y, 0]}
          scale={initialPose.toppings.scale}
          rotation={[0, initialPose.toppings.spin, 0]}
        >
          <group position={[0, -0.1, 0]}>
            {/* 8 fluted 1M star-nozzle piped buttercream swirls */}
            {Array.from({ length: ROSETTE_COUNT }, (_, i) => {
              const angle = (i / ROSETTE_COUNT) * Math.PI * 2;
              const x = Math.cos(angle) * 0.73;
              const z = Math.sin(angle) * 0.73;
              return (
                <mesh
                  key={i}
                  geometry={geometries.rosette}
                  position={[x, 1.155, z]}
                  rotation={[0, angle + 0.5, 0]}
                >
                  <meshPhysicalMaterial
                    color="#fcf3ee"
                    roughness={0.46}
                    sheen={0.35}
                    sheenColor="#ffffff"
                    sheenRoughness={0.55}
                  />
                </mesh>
              );
            })}

            {/* 4 plump seeded fresh strawberries with curved organic calyx leaves */}
            {Array.from({ length: 4 }, (_, i) => {
              const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
              const r = 0.43;
              return (
                <group
                  key={i}
                  position={[Math.cos(angle) * r, 1.31, Math.sin(angle) * r]}
                  rotation={[Math.sin(angle) * 0.24, -angle, -Math.cos(angle) * 0.24]}
                >
                  <mesh geometry={geometries.berry}>
                    <meshPhysicalMaterial
                      map={textures.strawberryMap}
                      normalMap={textures.strawberryNormal}
                      normalScale={berryNormalScale}
                      roughnessMap={textures.strawberryRoughness}
                      roughness={0.3}
                      clearcoat={0.74}
                      clearcoatRoughness={0.2}
                    />
                  </mesh>
                  {[0, 1, 2, 3, 4, 5].map((leafIdx) => {
                    const la = (leafIdx / 6) * Math.PI * 2 + i * 0.4;
                    return (
                      <mesh
                        key={leafIdx}
                        geometry={geometries.leaf}
                        position={[Math.cos(la) * 0.025, 0.185, Math.sin(la) * 0.025]}
                        rotation={[-Math.PI / 2.45, 0, -la]}
                      >
                        <meshStandardMaterial
                          color="#336d3e"
                          roughness={0.58}
                          side={THREE.DoubleSide}
                        />
                      </mesh>
                    );
                  })}
                  <mesh position={[0, 0.22, 0]} rotation={[0.18, 0, 0.1]}>
                    <cylinderGeometry args={[0.011, 0.016, 0.095, 8]} />
                    <meshStandardMaterial color="#3c7342" roughness={0.65} />
                  </mesh>
                </group>
              );
            })}

            {/* Center hero berry */}
            <group position={[0, 1.36, 0]}>
              <mesh
                geometry={geometries.berry}
                scale={1.14}
              >
                <meshPhysicalMaterial
                  map={textures.strawberryMap}
                  normalMap={textures.strawberryNormal}
                  normalScale={berryNormalScale}
                  roughnessMap={textures.strawberryRoughness}
                  roughness={0.28}
                  clearcoat={0.76}
                  clearcoatRoughness={0.18}
                />
              </mesh>
              {[0, 1, 2, 3, 4, 5].map((leafIdx) => {
                const la = (leafIdx / 6) * Math.PI * 2;
                return (
                  <mesh
                    key={leafIdx}
                    geometry={geometries.leaf}
                    position={[Math.cos(la) * 0.03, 0.21, Math.sin(la) * 0.03]}
                    rotation={[-Math.PI / 2.45, 0, -la]}
                    scale={1.1}
                  >
                    <meshStandardMaterial
                      color="#2f663a"
                      roughness={0.58}
                      side={THREE.DoubleSide}
                    />
                  </mesh>
                );
              })}
              <mesh position={[0, 0.255, 0]}>
                <cylinderGeometry args={[0.012, 0.018, 0.11, 8]} />
                <meshStandardMaterial color="#3c7342" roughness={0.65} />
              </mesh>
            </group>

            {/* Thin curved tempered chocolate garnish curls */}
            <mesh
              geometry={geometries.curlA}
              position={[-0.2, 1.39, -0.18]}
              rotation={[0.22, 0.55, -0.32]}
            >
              <meshPhysicalMaterial
                map={textures.ganacheMap}
                normalMap={textures.ganacheNormal}
                normalScale={ganacheNormalScale}
                roughness={0.26}
                clearcoat={0.58}
                clearcoatRoughness={0.24}
                specularColor="#dfb07e"
                specularIntensity={0.6}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh
              geometry={geometries.curlB}
              position={[0.22, 1.36, -0.19]}
              rotation={[-0.18, -0.58, 0.34]}
            >
              <meshPhysicalMaterial
                color="#3d1e14"
                roughness={0.28}
                clearcoat={0.58}
                clearcoatRoughness={0.24}
                specularColor="#dfb07e"
                specularIntensity={0.6}
                side={THREE.DoubleSide}
              />
            </mesh>

            {/* Warm brushed-gold sugar pearls */}
            {Array.from({ length: 12 }, (_, i) => {
              const angle = (i / 12) * Math.PI * 2 + 0.22;
              const dist = i % 2 === 0 ? 0.58 : 0.87;
              return (
                <mesh
                  key={i}
                  position={[Math.cos(angle) * dist, 1.17, Math.sin(angle) * dist]}
                >
                  <sphereGeometry args={[0.032, 14, 14]} />
                  <meshStandardMaterial
                    color="#d9ab55"
                    metalness={0.86}
                    roughness={0.22}
                  />
                </mesh>
              );
            })}
          </group>
        </group>
      </group>

      {/* Scroll-Synced 3D Background Tabletop Prop Scenes (staggered, zero-overlap studio layouts) */}
      <group aria-hidden="true">
        {SCENE_PROP_LAYOUTS.map((scene) => (
          <group
            key={scene.sceneId}
            ref={(el) => {
              sceneRefs.current[scene.chapterIndex] = el;
            }}
            visible={scene.chapterIndex === 0}
          >
            {scene.chapterIndex === 4 && (
              /* Stationary Artisanal Speckled Stoneware Ceramic Cake Stand */
              <group scale={0.88} position={[0, 0.44, 0]}>
                <mesh geometry={geometries.stand}>
                  <meshPhysicalMaterial
                    map={textures.ceramicMap}
                    roughnessMap={textures.ceramicRoughness}
                    roughness={0.22}
                    clearcoat={0.82}
                    clearcoatRoughness={0.14}
                  />
                </mesh>
                {/* Rose-gold rim accent */}
                <mesh position={[0, -0.62, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[1.92, 0.018, 12, 72]} />
                  <meshStandardMaterial
                    color="#d49e91"
                    metalness={0.8}
                    roughness={0.24}
                  />
                </mesh>
              </group>
            )}
            {scene.props.map((prop, propIdx) => renderSceneProp(prop, propIdx))}
          </group>
        ))}
      </group>
    </group>
  );
}

export function CakeCanvas3D({ storyStateRef, reducedMotion }: CakeCanvas3DProps) {
  const [webglReady] = useState<boolean>(() => isWebGLAvailable());

  if (!webglReady) {
    return (
      <CakeFallbackIllustration label="Multi-layer frosted celebration cake illustration" />
    );
  }

  return (
    <div
      className="bf-cake-canvas-shell"
      aria-label="Interactive 3D celebration cake assembling as you scroll"
    >
      <CakeCanvasErrorBoundary>
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [0, 1.3, 8.6], fov: 35, near: 0.1, far: 50 }}
          gl={{
            alpha: true,
            antialias: true,
            powerPreference: "high-performance",
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.02,
          }}
        >
          {/* Premium soft warm-gold diffused studio ambient lighting (zero shadows) */}
          <hemisphereLight args={["#fff2d6", "#6b3e28", 1.05]} />
          <ambientLight intensity={0.45} color="#ffefd6" />
          <directionalLight
            position={[3.8, 5.2, 4.6]}
            intensity={0.78}
            color="#ffe4b8"
          />
          <directionalLight
            position={[-4.8, 3.0, 2.8]}
            intensity={0.48}
            color="#ffd8a4"
          />
          <directionalLight
            position={[0, 3.6, -5.0]}
            intensity={0.55}
            color="#ffe0ad"
          />

          <Environment resolution={128} frames={1} environmentIntensity={0.68}>
            <Lightformer
              form="rect"
              intensity={0.62}
              color="#fff0d4"
              scale={[18, 18, 1]}
              position={[0, 7.5, 1]}
              rotation={[Math.PI / 2, 0, 0]}
            />
            <Lightformer
              form="rect"
              intensity={0.58}
              color="#ffdba8"
              scale={[14, 10, 1]}
              position={[-7.5, 2.5, 3]}
              rotation={[0, Math.PI / 2.6, 0]}
            />
            <Lightformer
              form="rect"
              intensity={0.52}
              color="#ffe6c4"
              scale={[14, 10, 1]}
              position={[7.5, 2.5, 2]}
              rotation={[0, -Math.PI / 2.2, 0]}
            />
            <Lightformer
              form="rect"
              intensity={0.45}
              color="#ffcf96"
              scale={[16, 8, 1]}
              position={[0, 3, -7]}
              rotation={[0, 0, 0]}
            />
          </Environment>

          <ProceduralCake
            storyStateRef={storyStateRef}
            reducedMotion={reducedMotion}
          />
        </Canvas>
      </CakeCanvasErrorBoundary>
    </div>
  );
}
