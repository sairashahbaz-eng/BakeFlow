import * as THREE from "three";

export interface DripStrandSpec {
  /** Angular position around cake perimeter in radians [0, 2π). */
  angle: number;
  /** Angular half-width of the rounded U-shaped finger lobe in radians. */
  halfWidth: number;
  /** Maximum settled drip length below shoulder in world units. */
  maxLength: number;
  /** Staggered delay [0, 0.22] before gravity pulls this strand down. */
  delay: number;
}

/**
 * 15 organically spaced rounded drip strands around the perimeter.
 * Uses super-Gaussian profiles so drips read as plump liquid fingers, never sawtooth V-teeth.
 */
export const DRIP_STRANDS: readonly DripStrandSpec[] = [
  { angle: 0.08, halfWidth: 0.145, maxLength: 0.48, delay: 0.0 },
  { angle: 0.52, halfWidth: 0.13, maxLength: 0.24, delay: 0.1 },
  { angle: 0.94, halfWidth: 0.165, maxLength: 0.54, delay: 0.04 },
  { angle: 1.42, halfWidth: 0.135, maxLength: 0.31, delay: 0.14 },
  { angle: 1.88, halfWidth: 0.15, maxLength: 0.46, delay: 0.02 },
  { angle: 2.34, halfWidth: 0.125, maxLength: 0.22, delay: 0.18 },
  { angle: 2.79, halfWidth: 0.16, maxLength: 0.51, delay: 0.06 },
  { angle: 3.24, halfWidth: 0.14, maxLength: 0.35, delay: 0.12 },
  { angle: 3.69, halfWidth: 0.155, maxLength: 0.49, delay: 0.03 },
  { angle: 4.14, halfWidth: 0.13, maxLength: 0.26, delay: 0.16 },
  { angle: 4.58, halfWidth: 0.165, maxLength: 0.52, delay: 0.05 },
  { angle: 5.02, halfWidth: 0.135, maxLength: 0.29, delay: 0.13 },
  { angle: 5.44, halfWidth: 0.15, maxLength: 0.44, delay: 0.08 },
  { angle: 5.83, halfWidth: 0.128, maxLength: 0.2, delay: 0.19 },
  { angle: 6.1, halfWidth: 0.142, maxLength: 0.34, delay: 0.11 },
] as const;

export interface StrandDynamicState {
  length: number;
  velocity: number;
}

export interface GanacheFluidState {
  poolSpread: number;
  poolVelocity: number;
  pourStreamFlow: number;
  /** Scroll-scrubbed stream head drop from viewport top (+5.8) down to pool (+0.42). */
  streamDropProgress: number;
  /** Scroll-scrubbed stream tail detaching from viewport top (+5.8) into pool (+0.42). */
  streamTailProgress: number;
  surfaceWavePhase: number;
  surfaceWaveAmp: number;
  strands: StrandDynamicState[];
  lastTargetProgress: number;
  dirty: boolean;
}

export interface PourStreamTransform {
  visible: boolean;
  bottomY: number;
  topY: number;
  radiusScale: number;
  y: number;
  scaleY: number;
  wobblePhase: number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function wrapAngleDelta(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

export function createInitialGanacheState(settled = false): GanacheFluidState {
  return {
    poolSpread: settled ? 1 : 0,
    poolVelocity: 0,
    pourStreamFlow: 0,
    streamDropProgress: settled ? 1 : 0,
    streamTailProgress: settled ? 1 : 0,
    surfaceWavePhase: 0,
    surfaceWaveAmp: 0,
    strands: DRIP_STRANDS.map((spec) => ({
      length: settled ? spec.maxLength : 0,
      velocity: 0,
    })),
    lastTargetProgress: settled ? 1 : 0,
    dirty: true,
  };
}

/**
 * Scroll-scrubbed viscous spring-damper + gravity fluid integrator.
 * Every stage (stream drop -> pool spread -> stream pinch-off -> rounded gravity drips)
 * binds directly to scroll progress while high-responsiveness spring inertia keeps it fluid.
 */
export function stepGanacheFluid(
  state: GanacheFluidState,
  rawTargetProgress: number,
  rawDt: number,
  tiltX = 0,
  tiltZ = 0,
  reducedMotion = false
): boolean {
  const target = clamp01(rawTargetProgress);
  const dt = Number.isFinite(rawDt) ? Math.min(Math.max(rawDt, 0), 0.05) : 0.016;
  const safeTiltX = Number.isFinite(tiltX) ? THREE.MathUtils.clamp(tiltX, -1, 1) : 0;
  const safeTiltZ = Number.isFinite(tiltZ) ? THREE.MathUtils.clamp(tiltZ, -1, 1) : 0;

  if (reducedMotion) {
    const active = target > 0.01;
    const changed = state.poolSpread !== (active ? 1 : 0) || state.dirty;
    state.poolSpread = active ? 1 : 0;
    state.poolVelocity = 0;
    state.pourStreamFlow = 0;
    state.streamDropProgress = active ? 1 : 0;
    state.streamTailProgress = active ? 1 : 0;
    state.surfaceWaveAmp = 0;
    for (let i = 0; i < DRIP_STRANDS.length; i++) {
      state.strands[i]!.length = active ? DRIP_STRANDS[i]!.maxLength : 0;
      state.strands[i]!.velocity = 0;
    }
    state.lastTargetProgress = target;
    state.dirty = false;
    return changed;
  }

  // Excite concentric surface ripples whenever user actively scrolls through pour
  const progressDelta = Math.abs(target - state.lastTargetProgress);
  if (progressDelta > 0.001) {
    state.surfaceWaveAmp = Math.min(
      1,
      state.surfaceWaveAmp + progressDelta * 5.2
    );
  }
  state.lastTargetProgress = target;

  // 1. Stream head drops from top of viewport (0.00 -> 0.14)
  const targetDrop = clamp01(target / 0.14);
  // 2. Pool scrubs directly outward across sponge top (0.12 -> 0.48)
  const targetPool = smoothstep(0.12, 0.48, target);
  // 3. Stream tail detaches from top edge & drops into pool (0.44 -> 0.58)
  const targetTail = clamp01((target - 0.44) / 0.14);

  state.streamDropProgress = THREE.MathUtils.damp(
    state.streamDropProgress,
    targetDrop,
    18,
    dt
  );
  state.streamTailProgress = THREE.MathUtils.damp(
    state.streamTailProgress,
    targetTail,
    18,
    dt
  );
  const streamOpen =
    state.streamDropProgress > 0.01 && state.streamTailProgress < 0.99;
  state.pourStreamFlow = streamOpen
    ? clamp01(Math.min(state.streamDropProgress, 1 - state.streamTailProgress))
    : 0;

  // High-responsiveness viscous spring strictly tracks scroll target (~0.12s settle)
  const poolStiffness = 145;
  const poolDamping = 22;
  const poolAcc =
    poolStiffness * (targetPool - state.poolSpread) -
    poolDamping * state.poolVelocity;
  state.poolVelocity += poolAcc * dt;
  state.poolSpread = Math.max(
    0,
    Math.min(1.04, state.poolSpread + state.poolVelocity * dt)
  );
  if (targetPool === 0 && state.poolSpread < 0.004 && Math.abs(state.poolVelocity) < 0.01) {
    state.poolSpread = 0;
    state.poolVelocity = 0;
  }

  // 4. Gravity drips scrub directly with scroll (0.44 -> 1.00) with subtle staggered delays
  const rimReady = smoothstep(0.95, 1.0, state.poolSpread);
  const dripGlobal = clamp01((target - 0.44) / 0.56);
  let maxMotion =
    Math.abs(state.poolVelocity) +
    Math.abs(targetDrop - state.streamDropProgress) +
    Math.abs(targetTail - state.streamTailProgress);

  for (let i = 0; i < DRIP_STRANDS.length; i++) {
    const spec = DRIP_STRANDS[i]!;
    const strand = state.strands[i]!;

    const localProgress = smoothstep(spec.delay, 1.0, dripGlobal);
    const tiltBias =
      rimReady > 0.25
        ? (Math.cos(spec.angle) * safeTiltX + Math.sin(spec.angle) * safeTiltZ) *
          0.055 *
          localProgress
        : 0;

    const targetLen =
      target <= 0.005
        ? 0
        : Math.max(0, (spec.maxLength * localProgress + tiltBias) * rimReady);

    const stiffness = 130 + (1 - spec.maxLength) * 45;
    const damping = 21;
    const acc = stiffness * (targetLen - strand.length) - damping * strand.velocity;
    strand.velocity += acc * dt;
    strand.length = Math.max(0, strand.length + strand.velocity * dt);
    if (targetLen === 0 && strand.length < 0.003 && Math.abs(strand.velocity) < 0.01) {
      strand.length = 0;
      strand.velocity = 0;
    }
    maxMotion += Math.abs(strand.velocity);
  }

  // Concentric surface ripple decays gently once user pauses scrolling
  state.surfaceWavePhase += dt * (5.2 + state.pourStreamFlow * 3.0);
  state.surfaceWaveAmp *= Math.exp(-dt * 2.6);
  if (state.surfaceWaveAmp < 0.004) {
    state.surfaceWaveAmp = 0;
  }
  maxMotion += state.surfaceWaveAmp;

  const isMoving = state.dirty || maxMotion > 0.002;
  state.dirty = false;
  return isMoving;
}

/**
 * Snap fluid state instantly to a scroll progress (used in useLayoutEffect for zero-flash mount).
 */
export function snapGanacheFluidToProgress(
  state: GanacheFluidState,
  rawProgress: number
): void {
  const target = clamp01(rawProgress);
  state.streamDropProgress = clamp01(target / 0.14);
  state.poolSpread = smoothstep(0.12, 0.48, target);
  state.streamTailProgress = clamp01((target - 0.44) / 0.14);
  state.pourStreamFlow =
    state.streamDropProgress > 0.01 && state.streamTailProgress < 0.99
      ? clamp01(Math.min(state.streamDropProgress, 1 - state.streamTailProgress))
      : 0;
  state.poolVelocity = 0;
  state.surfaceWaveAmp = 0;

  const rimReady = smoothstep(0.95, 1.0, state.poolSpread);
  const dripGlobal = clamp01((target - 0.44) / 0.56);
  for (let i = 0; i < DRIP_STRANDS.length; i++) {
    const spec = DRIP_STRANDS[i]!;
    const localProgress = smoothstep(spec.delay, 1.0, dripGlobal);
    state.strands[i]!.length = spec.maxLength * localProgress * rimReady;
    state.strands[i]!.velocity = 0;
  }
  state.lastTargetProgress = target;
  state.dirty = true;
}

export function computePourStreamTransform(
  state: GanacheFluidState
): PourStreamTransform {
  const drop = clamp01(state.streamDropProgress);
  const tail = clamp01(state.streamTailProgress);
  if (drop <= 0.01 || tail >= 0.99) {
    return {
      visible: false,
      bottomY: 5.8,
      topY: 5.8,
      radiusScale: 1,
      y: 5.8,
      scaleY: 0.001,
      wobblePhase: 0,
    };
  }

  // Stream runs from above browser top edge (+5.8) straight down into flush pool top (+0.30)
  const ceilingY = 5.8;
  const poolBaseY = 0.3;
  const bottomY = ceilingY + (poolBaseY - ceilingY) * drop;
  const topY = ceilingY + (poolBaseY - ceilingY) * tail;
  const scaleY = Math.max(0.05, topY - bottomY);
  const radiusScale = 0.55 + 0.48 * clamp01(Math.min(drop, 1 - tail));

  return {
    visible: true,
    bottomY,
    topY,
    radiusScale,
    y: (topY + bottomY) * 0.5,
    scaleY,
    wobblePhase: state.surfaceWavePhase,
  };
}

/**
 * Create a sculpted gravity-stretched liquid pour ribbon (height = 1.0, y in [-0.5, +0.5])
 * that narrows sleekly as it falls and flares into a glossy meniscus trumpet at the pool.
 */
export function createPourStreamGeometry(radialSegments = 28): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.24, -0.5),
    new THREE.Vector2(0.15, -0.475),
    new THREE.Vector2(0.095, -0.43),
    new THREE.Vector2(0.068, -0.34),
    new THREE.Vector2(0.056, -0.15),
    new THREE.Vector2(0.052, 0.08),
    new THREE.Vector2(0.064, 0.32),
    new THREE.Vector2(0.085, 0.5),
  ];
  const geo = new THREE.LatheGeometry(pts, radialSegments);
  geo.computeVertexNormals();
  return geo;
}

export interface FluidGanacheMeshConfig {
  baseRadius: number;
  topY: number;
  radialSegments: number;
  capRings: number;
  shoulderRings: number;
  skirtRings: number;
  tuckRings: number;
  uvRepeat: readonly [number, number];
  capVertexCount: number;
  skirtVertexOffset: number;
  /** Precomputed angular super-Gaussian weights [radialSegments+1][DRIP_STRANDS.length]. */
  strandWeights: Float32Array;
}

const DEFAULT_CONFIG = {
  radialSegments: 144,
  capRings: 10,
  shoulderRings: 4,
  skirtRings: 10,
  tuckRings: 4,
};

function createStrandWeights(radialSegments: number): Float32Array {
  const stride = DRIP_STRANDS.length;
  const weights = new Float32Array((radialSegments + 1) * stride);
  for (let sIdx = 0; sIdx <= radialSegments; sIdx++) {
    const theta = (sIdx / radialSegments) * Math.PI * 2;
    for (let k = 0; k < stride; k++) {
      const spec = DRIP_STRANDS[k]!;
      const delta = wrapAngleDelta(theta, spec.angle);
      // Super-Gaussian rounded U-shaped finger lobe (exponent 3.6 = smooth fat tip, zero V-point!)
      const ratio = delta / spec.halfWidth;
      weights[sIdx * stride + k] =
        ratio > 2.2 ? 0 : Math.exp(-Math.pow(ratio, 3.6));
    }
  }
  return weights;
}

export interface FluidGanacheBundle {
  geometry: THREE.BufferGeometry;
  config: FluidGanacheMeshConfig;
}

/**
 * Allocate an indexed BufferGeometry ready for zero-allocation in-place fluid updates.
 */
export function createFluidGanacheGeometry(
  baseRadius = 1.41,
  topY = 0.282,
  uvRepeat: readonly [number, number] = [2, 1]
): FluidGanacheBundle {
  const { radialSegments, capRings, shoulderRings, skirtRings, tuckRings } =
    DEFAULT_CONFIG;
  const totalSkirtRings = shoulderRings + skirtRings + tuckRings;
  const stride = radialSegments + 1;

  const capVertexCount = (capRings + 1) * stride;
  const skirtVertexCount = (totalSkirtRings + 1) * stride;
  const totalVertices = capVertexCount + skirtVertexCount;

  const positions = new Float32Array(totalVertices * 3);
  const uvs = new Float32Array(totalVertices * 2);
  const indices: number[] = [];

  // Part A: Top liquid pool cap indices
  for (let rIdx = 0; rIdx < capRings; rIdx++) {
    for (let sIdx = 0; sIdx < radialSegments; sIdx++) {
      const a = rIdx * stride + sIdx;
      const b = a + 1;
      const c = (rIdx + 1) * stride + sIdx;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  // Part B: Drip skirt indices (non-shared seam so planar top UVs never bleed)
  const skirtOffset = capVertexCount;
  for (let rIdx = 0; rIdx < totalSkirtRings; rIdx++) {
    for (let sIdx = 0; sIdx < radialSegments; sIdx++) {
      const a = skirtOffset + rIdx * stride + sIdx;
      const b = a + 1;
      const c = skirtOffset + (rIdx + 1) * stride + sIdx;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  // Static cylindrical UVs for the skirt (planar top cap UVs updated dynamically)
  for (let rIdx = 0; rIdx <= totalSkirtRings; rIdx++) {
    const v = rIdx / totalSkirtRings;
    for (let sIdx = 0; sIdx <= radialSegments; sIdx++) {
      const u = sIdx / radialSegments;
      const idx = (skirtOffset + rIdx * stride + sIdx) * 2;
      uvs[idx] = u * uvRepeat[0];
      uvs[idx + 1] = v * uvRepeat[1];
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);

  const config: FluidGanacheMeshConfig = {
    baseRadius,
    topY,
    radialSegments,
    capRings,
    shoulderRings,
    skirtRings,
    tuckRings,
    uvRepeat,
    capVertexCount,
    skirtVertexOffset: skirtOffset,
    strandWeights: createStrandWeights(radialSegments),
  };

  // Initialize vertices to settled=false starting pose
  updateFluidGanacheGeometry(geometry, config, createInitialGanacheState(false));
  return { geometry, config };
}

/**
 * Mutate pooled top cap + rounded super-Gaussian drip skirt in-place (zero allocations).
 */
export function updateFluidGanacheGeometry(
  geometry: THREE.BufferGeometry,
  config: FluidGanacheMeshConfig,
  state: GanacheFluidState
): void {
  const posAttr = geometry.attributes.position as THREE.BufferAttribute;
  const uvAttr = geometry.attributes.uv as THREE.BufferAttribute;
  const pos = posAttr.array as Float32Array;
  const uv = uvAttr.array as Float32Array;

  const {
    baseRadius,
    topY,
    radialSegments,
    capRings,
    shoulderRings,
    skirtRings,
    tuckRings,
    uvRepeat,
    skirtVertexOffset,
    strandWeights,
  } = config;
  const stride = radialSegments + 1;
  const strandCount = DRIP_STRANDS.length;

  const spread = Math.max(0.001, Math.min(1.0, state.poolSpread));
  const poolMaxRadius = (baseRadius + 0.012) * Math.max(0.02, spread);
  // Only spill drips over cake wall once puddle has truly reached the rim
  const rimReady = smoothstep(0.95, 1.0, state.poolSpread);
  const tileWorldSize = Math.max(0.9, baseRadius * 0.95);
  const rx = uvRepeat[0] || 1;
  const ry = uvRepeat[1] || 1;

  // Save exact outer pool-ring radius & height so skirt ring 0 welds seamlessly (ZERO gap!)
  const poolEdgeRad = new Float32Array(stride);
  const poolEdgeY = new Float32Array(stride);

  // --- Part A: Pillowy liquid top pool with concentric ripples & planar XZ UVs ---
  for (let rIdx = 0; rIdx <= capRings; rIdx++) {
    const nt = rIdx / capRings;
    const rad = nt * poolMaxRadius;
    // Thick surface-tension pillow meniscus rounding down smoothly at pool rim
    const meniscus = Math.sqrt(Math.max(0, 1 - Math.pow(nt, 6))) * 0.036;
    const poolThickness = 0.018 + spread * 0.022;
    // Subtle concentric ripples travelling outward from pour stream center
    const ripple =
      state.surfaceWaveAmp > 0.001
        ? Math.sin(nt * 13.5 - state.surfaceWavePhase * 1.4) *
          0.016 *
          state.surfaceWaveAmp *
          (1 - nt * 0.55)
        : 0;
    const baseY = topY + meniscus * (0.5 + spread * 0.5) + poolThickness * 0.3 + ripple;

    for (let sIdx = 0; sIdx <= radialSegments; sIdx++) {
      const theta = (sIdx / radialSegments) * Math.PI * 2;
      // Gentle organic non-circular wobble as viscous fluid spreads across sponge
      const edgeWobble =
        spread < 0.99
          ? 1 +
            (0.028 * Math.sin(theta * 3 + state.surfaceWavePhase * 0.15) +
              0.018 * Math.cos(theta * 5)) *
              (1 - spread) *
              nt
          : 1;
      const curR = rad * edgeWobble;
      const x = Math.cos(theta) * curR;
      const z = Math.sin(theta) * curR;

      const vIdx = rIdx * stride + sIdx;
      pos[vIdx * 3] = x;
      pos[vIdx * 3 + 1] = baseY;
      pos[vIdx * 3 + 2] = z;

      if (rIdx === capRings) {
        poolEdgeRad[sIdx] = curR;
        poolEdgeY[sIdx] = baseY;
      }

      // Isotropic planar XZ UV prevents any center pinch
      uv[vIdx * 2] = x / (tileWorldSize * rx) + 0.5;
      uv[vIdx * 2 + 1] = z / (tileWorldSize * ry) + 0.5;
    }
  }

  // --- Part B: Seamless welded puddle meniscus -> rounded shoulder -> rounded drips ---
  const totalSkirtRings = shoulderRings + skirtRings + tuckRings;
  const shoulderOutRad = baseRadius + 0.044;
  const spongeSurfaceY = topY - 0.007;

  for (let sIdx = 0; sIdx <= radialSegments; sIdx++) {
    const theta = (sIdx / radialSegments) * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const startRad = poolEdgeRad[sIdx]!;
    const startY = poolEdgeY[sIdx]!;

    // Smooth max blend of rounded U-shaped finger lobes
    let maxLobe = 0;
    const weightOffset = sIdx * strandCount;
    for (let k = 0; k < strandCount; k++) {
      const w = strandWeights[weightOffset + k]!;
      if (w <= 0.001) continue;
      const strandLen = state.strands[k]!.length * w;
      if (strandLen > maxLobe) maxLobe = strandLen;
    }
    const dripLen = (0.068 + 0.014 * Math.sin(theta * 4)) * rimReady + maxLobe;
    const isFinger = Math.min(1, maxLobe / 0.28);

    for (let rIdx = 0; rIdx <= totalSkirtRings; rIdx++) {
      let rad = startRad;
      let y = startY;

      if (rIdx === 0) {
        // Weld ring 0 EXACTLY to outer edge of liquid pool (zero gap / zero seam crack!)
        rad = startRad;
        y = startY;
      } else if (rimReady <= 0.005) {
        // Smooth rounded thick liquid puddle meniscus rolling directly onto sponge surface
        const t = rIdx / totalSkirtRings;
        const phi = t * (Math.PI * 0.5);
        const puddleBulge = Math.sin(phi) * 0.028 * Math.min(1, spread * 1.4);
        rad = startRad + puddleBulge;
        y = startY - (1 - Math.cos(phi)) * Math.max(0.004, startY - spongeSurfaceY);
      } else if (rIdx <= shoulderRings) {
        const nt = rIdx / shoulderRings;
        const phi = nt * (Math.PI * 0.5);
        rad = startRad + Math.sin(phi) * Math.max(0.012, shoulderOutRad - startRad);
        y = startY - (1 - Math.cos(phi)) * 0.048;
      } else if (rIdx <= shoulderRings + skirtRings) {
        const t = (rIdx - shoulderRings) / skirtRings;
        const dropletSwell = Math.pow(t, 2.8) * (0.016 + isFinger * 0.032);
        const slightHug = -t * 0.006;
        rad = Math.max(startRad, shoulderOutRad) + slightHug + dropletSwell;
        y = startY - 0.048 - t * dripLen;
      } else {
        const t = (rIdx - shoulderRings - skirtRings) / tuckRings;
        const tuckPhi = t * Math.PI * 0.5;
        const swollenRad = Math.max(startRad, shoulderOutRad) - 0.006 + (0.016 + isFinger * 0.032);
        const innerTuck = baseRadius - 0.006;
        rad = swollenRad * Math.cos(tuckPhi) + innerTuck * (1 - Math.cos(tuckPhi));
        y =
          startY -
          0.048 -
          dripLen -
          Math.sin(tuckPhi) * (0.022 + isFinger * 0.028);
      }

      const vIdx = skirtVertexOffset + rIdx * stride + sIdx;
      pos[vIdx * 3] = cosT * rad;
      pos[vIdx * 3 + 1] = y;
      pos[vIdx * 3 + 2] = sinT * rad;
    }
  }

  posAttr.needsUpdate = true;
  uvAttr.needsUpdate = true;
  geometry.computeVertexNormals();
}
