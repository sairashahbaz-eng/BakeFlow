import * as THREE from "three";
import {
  createLeafBladeGeometry,
  createPipedRosetteGeometry,
  createStrawberryGeometry,
} from "./cakeGeometry.ts";

export type StageSceneId =
  | "hero-cream"
  | "cocoa-chocolate"
  | "caramel-blocks"
  | "plum-garnish"
  | "ivory-served";

export interface StageScenePose {
  id: StageSceneId;
  chapterIndex: number;
  offsetY: number;
  visible: boolean;
}

const SCENE_ANCHORS: ReadonlyArray<{ id: StageSceneId; center: number }> = [
  { id: "hero-cream", center: 0.0 },
  { id: "cocoa-chocolate", center: 0.25 },
  { id: "caramel-blocks", center: 0.5 },
  { id: "plum-garnish", center: 0.75 },
  { id: "ivory-served", center: 1.0 },
] as const;

/**
 * Vertical travel scale: advancing 1 chapter (Δprogress = 0.25) scrolls the outgoing
 * prop set UP by +4.1 units and pulls the incoming prop set UP from -4.1 units below.
 */
export const SCENE_SCROLL_SPAN = 16.4;
const SCENE_CULL_DISTANCE = 5.6;

/**
 * Depth-aware vertical travel multiplier for pinned chapter bands:
 * keeps tall background props at z < -2 completely below the camera frustum when
 * offsetNorm <= -1, while preserving 0 * span === 0 (100% stationary) during dwell.
 */
export const SCENE_VERTICAL_TRAVEL_MULTIPLIER = 1.28;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Compute scroll-synced vertical offset and visibility for each of the 5 tabletop prop scenes.
 */
export function computeSceneTrackPoses(
  rawProgress: number,
  reducedMotion = false
): StageScenePose[] {
  const progress = clamp01(rawProgress);

  if (reducedMotion) {
    const activeIdx = Math.min(
      SCENE_ANCHORS.length - 1,
      Math.floor(progress * SCENE_ANCHORS.length)
    );
    return SCENE_ANCHORS.map((scene, idx) => ({
      id: scene.id,
      chapterIndex: idx,
      offsetY: 0,
      visible: idx === activeIdx,
    }));
  }

  return SCENE_ANCHORS.map((scene, idx) => {
    const offsetY = (progress - scene.center) * SCENE_SCROLL_SPAN;
    return {
      id: scene.id,
      chapterIndex: idx,
      offsetY,
      visible: Math.abs(offsetY) < SCENE_CULL_DISTANCE,
    };
  });
}

/**
 * Create an artisan beveled dark chocolate bar square with a raised outer rim
 * and recessed inner tablet pocket (echoing the reference video chocolate chunks).
 */
export function createChocolateSquareGeometry(
  size = 0.78,
  thickness = 0.16
): THREE.BufferGeometry {
  const half = size * 0.5;
  const bevel = Math.min(
    0.075,
    Math.max(0.035, Math.min(size, thickness * 4.5) * 0.058)
  );
  const innerHalf = Math.max(0.05, half - bevel);

  const shape = new THREE.Shape();
  shape.moveTo(-innerHalf, -innerHalf);
  shape.lineTo(innerHalf, -innerHalf);
  shape.lineTo(innerHalf, innerHalf);
  shape.lineTo(-innerHalf, innerHalf);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.04, thickness - bevel * 1.4),
    bevelEnabled: true,
    bevelThickness: bevel * 0.75,
    bevelSize: bevel * 0.9,
    bevelSegments: 3,
    curveSegments: 4,
  });

  // Rotate flat so chocolate tablet rests horizontally on tabletop (+Y up) and center it
  geo.rotateX(-Math.PI / 2);
  geo.center();

  // Gently recess the top center square pocket for authentic molded chocolate bar feel
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const pocketHalf = size * 0.31;
  const maxY = thickness * 0.42;
  const recessDepth = Math.min(0.058, thickness * 0.2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > maxY * 0.72 && Math.abs(x) < pocketHalf && Math.abs(z) < pocketHalf) {
      const fx = 1 - Math.pow(Math.abs(x) / pocketHalf, 4);
      const fz = 1 - Math.pow(Math.abs(z) / pocketHalf, 4);
      pos.setY(i, y - recessDepth * fx * fz);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a bold double-segment artisan dark chocolate bar slab with two molded
 * recessed tablet pockets separated by a subtle score groove.
 */
export function createChocolateSlabGeometry(
  width = 1.48,
  depth = 0.86,
  thickness = 0.24
): THREE.BufferGeometry {
  const bevel = Math.min(
    0.075,
    Math.max(0.035, Math.min(depth, thickness * 4.5) * 0.062)
  );
  const hw = Math.max(0.08, width * 0.5 - bevel);
  const hd = Math.max(0.08, depth * 0.5 - bevel);

  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hd);
  shape.lineTo(hw, -hd);
  shape.lineTo(hw, hd);
  shape.lineTo(-hw, hd);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.06, thickness - bevel * 1.4),
    bevelEnabled: true,
    bevelThickness: bevel * 0.75,
    bevelSize: bevel * 0.9,
    bevelSegments: 3,
    curveSegments: 4,
  });

  geo.rotateX(-Math.PI / 2);
  geo.center();

  // Mold two recessed chocolate tablet pockets side by side along X
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const maxY = thickness * 0.42;
  const recessDepth = Math.min(0.06, thickness * 0.22);
  const cellCenterX = width * 0.235;
  const pocketHalfX = width * 0.16;
  const pocketHalfZ = depth * 0.31;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > maxY * 0.7 && Math.abs(z) < pocketHalfZ) {
      const dx = Math.min(Math.abs(x - cellCenterX), Math.abs(x + cellCenterX));
      if (dx < pocketHalfX) {
        const fx = 1 - Math.pow(dx / pocketHalfX, 4);
        const fz = 1 - Math.pow(Math.abs(z) / pocketHalfZ, 4);
        pos.setY(i, y - recessDepth * fx * fz);
      } else if (Math.abs(x) < width * 0.025) {
        const gx = 1 - Math.pow(Math.abs(x) / (width * 0.025), 2);
        pos.setY(i, y - recessDepth * 0.55 * gx);
      }
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a smoothly beveled architectural cube / plinth block for the golden caramel
 * and vanilla-buttercream studio tabletop scenes.
 */
export function createBeveledBlockGeometry(
  width = 0.85,
  height = 0.72,
  depth = 0.85,
  bevel = 0.055
): THREE.BufferGeometry {
  const hw = Math.max(0.05, width * 0.5 - bevel);
  const hd = Math.max(0.05, depth * 0.5 - bevel);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hd);
  shape.lineTo(hw, -hd);
  shape.lineTo(hw, hd);
  shape.lineTo(-hw, hd);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.05, height - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 4,
    curveSegments: 4,
  });

  geo.rotateX(-Math.PI / 2);
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a small organic faceted roasted cocoa nib / chocolate crumb.
 */
export function createCocoaNibGeometry(radius = 0.125): THREE.BufferGeometry {
  const geo = new THREE.DodecahedronGeometry(radius, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const scaleY = 0.65 + 0.15 * Math.sin(x * 12 + z * 8);
    pos.setXYZ(i, x * 1.18, y * scaleY, z * 0.92);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export type ScenePropGeometryKind =
  | "plinthSoft"
  | "chocSlab"
  | "chocSquare"
  | "blockCaramelHero"
  | "blockCaramelWide"
  | "blockCreamTall"
  | "berry"
  | "rosette"
  | "cocoaNib"
  | "goldPearl";

export type ScenePropMaterialKind =
  | "ganacheTextured"
  | "darkCouverture"
  | "deepEspresso"
  | "strawberry"
  | "rosetteCream"
  | "rosetteBlush"
  | "goldPearl"
  | "solidMatte";

export interface ScenePropPlacement {
  id: string;
  geometry: ScenePropGeometryKind;
  material: ScenePropMaterialKind;
  position: readonly [number, number, number];
  rotation?: readonly [number, number, number];
  scale?: number | readonly [number, number, number];
  color?: string;
  roughness?: number;
  withLeaves?: boolean;
}

export interface SceneLayoutDefinition {
  sceneId: StageSceneId;
  chapterIndex: number;
  cameraElevation: number;
  tabletopY: number;
  keepOutRadius: number;
  props: readonly ScenePropPlacement[];
}

export interface ScenePropGeometrySet {
  plinthSoft: THREE.BufferGeometry;
  chocSlab: THREE.BufferGeometry;
  chocSquare: THREE.BufferGeometry;
  blockCaramelHero: THREE.BufferGeometry;
  blockCaramelWide: THREE.BufferGeometry;
  blockCreamTall: THREE.BufferGeometry;
  berry: THREE.BufferGeometry;
  leaf: THREE.BufferGeometry;
  rosette: THREE.BufferGeometry;
  cocoaNib: THREE.BufferGeometry;
  goldPearl: THREE.BufferGeometry;
}

export function createScenePropGeometries(): ScenePropGeometrySet {
  return {
    plinthSoft: createBeveledBlockGeometry(1.24, 0.96, 1.12, 0.09),
    chocSlab: createChocolateSlabGeometry(1.48, 0.86, 0.24),
    chocSquare: createChocolateSquareGeometry(0.96, 0.23),
    blockCaramelHero: createBeveledBlockGeometry(1.18, 1.04, 1.12, 0.09),
    blockCaramelWide: createBeveledBlockGeometry(1.26, 0.68, 0.96, 0.075),
    blockCreamTall: createBeveledBlockGeometry(1.06, 1.26, 1.06, 0.09),
    berry: createStrawberryGeometry(),
    leaf: createLeafBladeGeometry(),
    rosette: createPipedRosetteGeometry(),
    cocoaNib: createCocoaNibGeometry(0.125),
    goldPearl: new THREE.SphereGeometry(1, 16, 16),
  };
}

/**
 * Staggered, grounded, zero-overlap studio tabletop compositions for all 5 chapters.
 * Every prop occupies its own 3D footprint and 2D camera screen lane outside the
 * cake/stand keep-out radius and inside the unclipped desktop viewport.
 */
export const SCENE_PROP_LAYOUTS: readonly SceneLayoutDefinition[] = [
  {
    sceneId: "hero-cream",
    chapterIndex: 0,
    cameraElevation: 0.62,
    tabletopY: -0.54,
    keepOutRadius: 1.48,
    props: [
      {
        id: "s1-plinth-right",
        geometry: "plinthSoft",
        material: "solidMatte",
        position: [1.82, -0.06, -2.05],
        rotation: [0, -0.26, 0],
        scale: 1,
        color: "#efe0cd",
        roughness: 0.66,
      },
      {
        id: "s1-plinth-left",
        geometry: "plinthSoft",
        material: "solidMatte",
        position: [-1.78, -0.166, -2.08],
        rotation: [0, 0.3, 0],
        scale: [0.88, 0.78, 0.88],
        color: "#e8d3bc",
        roughness: 0.68,
      },
      {
        id: "s1-nib-right-mid",
        geometry: "cocoaNib",
        material: "solidMatte",
        position: [2.18, -0.43, -0.48],
        rotation: [0.32, 0.9, 0.15],
        scale: 1.32,
        color: "#3c1d14",
        roughness: 0.72,
      },
      {
        id: "s1-nib-right-front",
        geometry: "cocoaNib",
        material: "solidMatte",
        position: [1.74, -0.45, 0.56],
        rotation: [0.2, 1.8, -0.22],
        scale: 1.02,
        color: "#4a2519",
        roughness: 0.75,
      },
      {
        id: "s1-nib-left-mid",
        geometry: "cocoaNib",
        material: "solidMatte",
        position: [-2.12, -0.435, -0.52],
        rotation: [-0.26, 0.5, 0.3],
        scale: 1.24,
        color: "#331710",
        roughness: 0.74,
      },
      {
        id: "s1-nib-left-front",
        geometry: "cocoaNib",
        material: "solidMatte",
        position: [-1.68, -0.455, 0.62],
        rotation: [0.22, -0.8, 0.28],
        scale: 0.96,
        color: "#4a2519",
        roughness: 0.75,
      },
      {
        id: "s1-pearl-right-outer",
        geometry: "goldPearl",
        material: "goldPearl",
        position: [2.46, -0.454, 0.14],
        scale: 0.086,
      },
      {
        id: "s1-pearl-right-front",
        geometry: "goldPearl",
        material: "goldPearl",
        position: [1.26, -0.476, 1.12],
        scale: 0.064,
      },
      {
        id: "s1-pearl-left-outer",
        geometry: "goldPearl",
        material: "goldPearl",
        position: [-2.36, -0.464, 0.18],
        scale: 0.076,
      },
    ],
  },
  {
    sceneId: "cocoa-chocolate",
    chapterIndex: 1,
    cameraElevation: 0.28,
    tabletopY: -0.54,
    keepOutRadius: 1.48,
    props: [
      {
        id: "s2-slab-right-rear",
        geometry: "chocSlab",
        material: "ganacheTextured",
        position: [1.46, -0.18, -2.22],
        rotation: [0.54, -0.2, 0],
        scale: 0.96,
      },
      {
        id: "s2-square-right-front",
        geometry: "chocSquare",
        material: "ganacheTextured",
        position: [1.78, -0.439, 1.02],
        rotation: [0, -0.24, 0],
        scale: 0.88,
      },
      {
        id: "s2-slab-left-rear",
        geometry: "chocSlab",
        material: "deepEspresso",
        position: [-1.48, -0.197, -2.22],
        rotation: [0.52, 0.22, 0],
        scale: 0.92,
      },
      {
        id: "s2-square-left-front",
        geometry: "chocSquare",
        material: "ganacheTextured",
        position: [-1.9, -0.439, 0.76],
        rotation: [0, 0.22, 0],
        scale: 0.88,
      },
      {
        id: "s2-nib-right-mid",
        geometry: "cocoaNib",
        material: "solidMatte",
        position: [2.24, -0.435, -1.08],
        rotation: [0.3, 0.9, 0.1],
        scale: 1.24,
        color: "#2c130c",
        roughness: 0.72,
      },
      {
        id: "s2-nib-right-inner",
        geometry: "cocoaNib",
        material: "solidMatte",
        position: [0.82, -0.45, 1.54],
        rotation: [-0.2, 1.4, 0.35],
        scale: 1.02,
        color: "#422015",
        roughness: 0.74,
      },
      {
        id: "s2-nib-left-mid",
        geometry: "cocoaNib",
        material: "solidMatte",
        position: [-2.22, -0.44, -1.08],
        rotation: [0.45, -0.6, 0.2],
        scale: 1.16,
        color: "#361910",
        roughness: 0.72,
      },
    ],
  },
  {
    sceneId: "caramel-blocks",
    chapterIndex: 2,
    cameraElevation: 0.28,
    tabletopY: -0.54,
    keepOutRadius: 1.48,
    props: [
      {
        id: "s3-block-cream-right-rear",
        geometry: "blockCreamTall",
        material: "solidMatte",
        position: [1.08, 0.027, -2.42],
        rotation: [0, -0.16, 0],
        scale: 0.9,
        color: "#f5e2cc",
        roughness: 0.54,
      },
      {
        id: "s3-block-caramel-right-mid",
        geometry: "blockCaramelWide",
        material: "solidMatte",
        position: [1.98, -0.261, -0.58],
        rotation: [0, 0.16, 0],
        scale: 0.82,
        color: "#c47534",
        roughness: 0.56,
      },
      {
        id: "s3-block-hero-left-rear",
        geometry: "blockCaramelHero",
        material: "solidMatte",
        position: [-0.96, -0.082, -2.48],
        rotation: [0, 0.18, 0],
        scale: 0.88,
        color: "#d98f4a",
        roughness: 0.56,
      },
      {
        id: "s3-block-amber-left-mid",
        geometry: "blockCaramelWide",
        material: "solidMatte",
        position: [-1.94, -0.268, -0.56],
        rotation: [0, -0.16, 0],
        scale: 0.8,
        color: "#f3dec6",
        roughness: 0.55,
      },
    ],
  },
  {
    sceneId: "plum-garnish",
    chapterIndex: 3,
    cameraElevation: 0.28,
    tabletopY: -0.54,
    keepOutRadius: 1.48,
    props: [
      {
        id: "s4-slab-right-rear",
        geometry: "chocSlab",
        material: "ganacheTextured",
        position: [1.26, -0.248, -2.35],
        rotation: [0.54, -0.18, 0],
        scale: 0.88,
      },
      {
        id: "s4-square-left-rear",
        geometry: "chocSquare",
        material: "ganacheTextured",
        position: [-1.28, -0.217, -2.32],
        rotation: [0.5, 0.2, 0],
        scale: 0.96,
      },
      {
        id: "s4-berry-right-mid",
        geometry: "berry",
        material: "strawberry",
        position: [2.16, -0.338, -1.18],
        rotation: [1.14, 0.32, -0.34],
        scale: 1.72,
        withLeaves: true,
      },
      {
        id: "s4-berry-right-front",
        geometry: "berry",
        material: "strawberry",
        position: [2.12, -0.348, 0.56],
        rotation: [0.95, -0.45, 0.25],
        scale: 1.52,
        withLeaves: true,
      },
      {
        id: "s4-berry-left-mid",
        geometry: "berry",
        material: "strawberry",
        position: [-2.16, -0.33, -0.95],
        rotation: [1.12, -0.46, 0.32],
        scale: 1.74,
        withLeaves: true,
      },
      {
        id: "s4-rosette-right-front",
        geometry: "rosette",
        material: "rosetteCream",
        position: [1.36, -0.468, 1.24],
        rotation: [0, 0.6, 0],
        scale: 1.52,
      },
      {
        id: "s4-rosette-left-front",
        geometry: "rosette",
        material: "rosetteBlush",
        position: [-1.68, -0.468, 0.92],
        rotation: [0, -0.8, 0],
        scale: 1.5,
      },
      {
        id: "s4-pearl-right-inner",
        geometry: "goldPearl",
        material: "goldPearl",
        position: [0.76, -0.455, 1.48],
        scale: 0.085,
      },
      {
        id: "s4-pearl-left-inner",
        geometry: "goldPearl",
        material: "goldPearl",
        position: [-0.98, -0.46, 1.36],
        scale: 0.08,
      },
      {
        id: "s4-pearl-left-outer",
        geometry: "goldPearl",
        material: "goldPearl",
        position: [-2.48, -0.468, 0.18],
        scale: 0.072,
      },
    ],
  },
  {
    sceneId: "ivory-served",
    chapterIndex: 4,
    cameraElevation: 0.2,
    tabletopY: -1.04,
    keepOutRadius: 1.84,
    props: [
      {
        id: "s5-plinth-right-rear",
        geometry: "plinthSoft",
        material: "solidMatte",
        position: [1.58, -0.598, -2.48],
        rotation: [0, -0.2, 0],
        scale: [0.94, 0.92, 0.92],
        color: "#efe5d8",
        roughness: 0.62,
      },
      {
        id: "s5-plinth-left-rear",
        geometry: "plinthSoft",
        material: "solidMatte",
        position: [-1.56, -0.675, -2.48],
        rotation: [0, 0.22, 0],
        scale: [0.86, 0.76, 0.86],
        color: "#ebe0d2",
        roughness: 0.64,
      },
      {
        id: "s5-square-left-front",
        geometry: "chocSquare",
        material: "ganacheTextured",
        position: [-1.66, -0.946, 1.78],
        rotation: [0, 0.22, 0],
        scale: 0.82,
      },
      {
        id: "s5-berry-right-mid",
        geometry: "berry",
        material: "strawberry",
        position: [2.22, -0.861, -0.88],
        rotation: [1.18, -0.32, 0.34],
        scale: 1.54,
        withLeaves: true,
      },
      {
        id: "s5-berry-right-front",
        geometry: "berry",
        material: "strawberry",
        position: [1.86, -0.864, 1.14],
        rotation: [0.92, 0.44, -0.22],
        scale: 1.38,
        withLeaves: true,
      },
      {
        id: "s5-pearl-left-inner",
        geometry: "goldPearl",
        material: "goldPearl",
        position: [-0.78, -0.956, 1.82],
        scale: 0.084,
      },
      {
        id: "s5-pearl-left-outer",
        geometry: "goldPearl",
        material: "goldPearl",
        position: [-2.36, -0.974, -0.45],
        scale: 0.066,
      },
      {
        id: "s5-pearl-right-inner",
        geometry: "goldPearl",
        material: "goldPearl",
        position: [1.24, -0.966, 1.54],
        scale: 0.074,
      },
    ],
  },
] as const;
