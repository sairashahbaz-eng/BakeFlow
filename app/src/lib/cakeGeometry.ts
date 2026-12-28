import * as THREE from "three";

/**
 * Compute isotropic planar XZ UV coordinates normalized by texture repeat
 * so tiled textures stay circular and pinch-free on flat top/bottom caps.
 */
function planarCapUv(
  x: number,
  z: number,
  tileWorldSize: number,
  uvRepeat: readonly [number, number]
): [number, number] {
  const rx = uvRepeat[0] || 1;
  const ry = uvRepeat[1] || 1;
  return [x / (tileWorldSize * rx) + 0.5, z / (tileWorldSize * ry) + 0.5];
}

/**
 * Create a softly beveled, organically hand-frosted cylindrical cake tier.
 * Uses cylindrical UVs on the side/bevels and separate non-shared planar XZ
 * UVs on the top & bottom caps to eliminate the LatheGeometry center pinch.
 */
export function createOrganicTierGeometry(
  radius: number,
  height: number,
  bevel: number,
  wobble = 0.008,
  radialSegments = 72,
  uvRepeat: readonly [number, number] = [1, 1]
): THREE.BufferGeometry {
  const halfH = height / 2;
  const capRadius = Math.max(0.05, radius - bevel);
  const tileWorldSize = Math.max(0.9, radius * 0.95);

  const wobbleMod = (angle: number, y: number): number => {
    if (wobble <= 0) return 1;
    return (
      1 +
      wobble * 0.6 * Math.sin(angle * 3 + y * 2.1) +
      wobble * 0.35 * Math.cos(angle * 5 - y * 3.4)
    );
  };

  // Profile rings for the side + top/bottom rounded bevel shoulders (bottom -> top)
  const profile: Array<{ r: number; y: number; v: number }> = [
    { r: capRadius, y: -halfH, v: 0 },
    { r: radius - bevel * 0.35, y: -halfH + bevel * 0.14, v: 0.06 },
    { r: radius, y: -halfH + bevel * 0.65, v: 0.14 },
    { r: radius + wobble * 0.4, y: -halfH * 0.45, v: 0.32 },
    { r: radius - wobble * 0.25, y: 0, v: 0.5 },
    { r: radius + wobble * 0.35, y: halfH * 0.48, v: 0.68 },
    { r: radius, y: halfH - bevel * 0.72, v: 0.86 },
    { r: radius - bevel * 0.3, y: halfH - bevel * 0.16, v: 0.94 },
    { r: capRadius, y: halfH, v: 1 },
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Build side + bevel shell with smooth computed normals and cylindrical UVs
  const sidePositions: number[] = [];
  const sideUvs: number[] = [];
  const sideIndices: number[] = [];

  const stride = radialSegments + 1;
  for (let pIdx = 0; pIdx < profile.length; pIdx++) {
    const ring = profile[pIdx]!;
    for (let sIdx = 0; sIdx <= radialSegments; sIdx++) {
      const u = sIdx / radialSegments;
      const theta = u * Math.PI * 2;
      const mod = ring.r > radius * 0.7 ? wobbleMod(theta, ring.y) : 1;
      const rr = ring.r * mod;
      sidePositions.push(Math.cos(theta) * rr, ring.y, Math.sin(theta) * rr);
      sideUvs.push(u, ring.v);
    }
  }

  for (let pIdx = 0; pIdx < profile.length - 1; pIdx++) {
    for (let sIdx = 0; sIdx < radialSegments; sIdx++) {
      const a = pIdx * stride + sIdx;
      const b = a + 1;
      const c = (pIdx + 1) * stride + sIdx;
      const d = c + 1;
      // Outward-facing winding (CCW viewed from outside)
      sideIndices.push(a, c, b);
      sideIndices.push(b, c, d);
    }
  }

  const sideGeo = new THREE.BufferGeometry();
  sideGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(sidePositions, 3)
  );
  sideGeo.setAttribute("uv", new THREE.Float32BufferAttribute(sideUvs, 2));
  sideGeo.setIndex(sideIndices);
  sideGeo.computeVertexNormals();

  const sideNormAttr = sideGeo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < sidePositions.length; i++) {
    positions.push(sidePositions[i]!);
  }
  for (let i = 0; i < sideNormAttr.array.length; i++) {
    normals.push(sideNormAttr.array[i]!);
  }
  for (let i = 0; i < sideUvs.length; i++) {
    uvs.push(sideUvs[i]!);
  }
  for (let i = 0; i < sideIndices.length; i++) {
    indices.push(sideIndices[i]!);
  }
  sideGeo.dispose();

  // Separate Top Cap (+Y) with isotropic planar XZ UVs (zero center pinch!)
  const appendCap = (y: number, isTop: boolean) => {
    const baseVertex = positions.length / 3;
    const ny = isTop ? 1 : -1;
    const [cu, cv] = planarCapUv(0, 0, tileWorldSize, uvRepeat);
    positions.push(0, y, 0);
    normals.push(0, ny, 0);
    uvs.push(cu, cv);

    for (let sIdx = 0; sIdx <= radialSegments; sIdx++) {
      const theta = (sIdx / radialSegments) * Math.PI * 2;
      const rr = capRadius * wobbleMod(theta, y);
      const x = Math.cos(theta) * rr;
      const z = Math.sin(theta) * rr;
      const [u, v] = planarCapUv(x, z, tileWorldSize, uvRepeat);
      positions.push(x, y, z);
      normals.push(0, ny, 0);
      uvs.push(u, v);
    }

    for (let sIdx = 0; sIdx < radialSegments; sIdx++) {
      const i = baseVertex + 1 + sIdx;
      const iNext = i + 1;
      if (isTop) {
        // (+Z) x (+X) = +Y upward normal
        indices.push(baseVertex, iNext, i);
      } else {
        // (+X) x (+Z) = -Y downward normal
        indices.push(baseVertex, i, iNext);
      }
    }
  };

  appendCap(halfH, true);
  appendCap(-halfH, false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Create a continuous poured chocolate ganache cap with an organically
 * undulating drip curtain that hugs the sponge tier tightly (no detached capsule legs).
 * The pooled top cap uses separate isotropic planar XZ UVs to avoid center pinching.
 */
export function createGanachePourGeometry(
  baseRadius: number,
  topY = 0.42,
  radialSegments = 128,
  ringSegments = 20,
  uvRepeat: readonly [number, number] = [2, 1]
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const capEdgeRadius = baseRadius + 0.008;
  const tileWorldSize = Math.max(0.9, baseRadius * 0.95);

  // Organic multi-frequency drip profile around perimeter
  const dripLengthAt = (theta: number): number => {
    const lobe1 = Math.pow(Math.max(0, Math.sin(theta * 7 + 0.4)), 2.2) * 0.32;
    const lobe2 = Math.pow(Math.max(0, Math.sin(theta * 11 - 0.8)), 3.0) * 0.28;
    const lobe3 = Math.pow(Math.max(0, Math.sin(theta * 17 + 1.5)), 2.6) * 0.16;
    const baseSkirt = 0.095 + 0.028 * Math.sin(theta * 5);
    return baseSkirt + Math.max(lobe1, lobe2) + lobe3 * 0.65;
  };

  // --- Part A: Smoothly domed poured top cap with isotropic planar XZ UVs ---
  const capPositions: number[] = [];
  const capUvs: number[] = [];
  const capIndices: number[] = [];
  const capRings = 6;
  const capStride = radialSegments + 1;

  for (let rIdx = 0; rIdx <= capRings; rIdx++) {
    const nt = rIdx / capRings;
    const rad = nt * capEdgeRadius;
    const y = topY + Math.cos(nt * Math.PI * 0.5) * 0.028;
    for (let sIdx = 0; sIdx <= radialSegments; sIdx++) {
      const theta = (sIdx / radialSegments) * Math.PI * 2;
      const x = Math.cos(theta) * rad;
      const z = Math.sin(theta) * rad;
      const [u, v] = planarCapUv(x, z, tileWorldSize, uvRepeat);
      capPositions.push(x, y, z);
      capUvs.push(u, v);
    }
  }

  for (let rIdx = 0; rIdx < capRings; rIdx++) {
    for (let sIdx = 0; sIdx < radialSegments; sIdx++) {
      const a = rIdx * capStride + sIdx;
      const b = a + 1;
      const c = (rIdx + 1) * capStride + sIdx;
      const d = c + 1;
      capIndices.push(a, b, c);
      capIndices.push(b, d, c);
    }
  }

  const capGeo = new THREE.BufferGeometry();
  capGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(capPositions, 3)
  );
  capGeo.setAttribute("uv", new THREE.Float32BufferAttribute(capUvs, 2));
  capGeo.setIndex(capIndices);
  capGeo.computeVertexNormals();

  const capNormAttr = capGeo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < capPositions.length; i++) positions.push(capPositions[i]!);
  for (let i = 0; i < capNormAttr.array.length; i++) {
    normals.push(capNormAttr.array[i]!);
  }
  for (let i = 0; i < capUvs.length; i++) uvs.push(capUvs[i]!);
  for (let i = 0; i < capIndices.length; i++) indices.push(capIndices[i]!);
  capGeo.dispose();

  // --- Part B: Rounded shoulder + organic undulating drip skirt (cylindrical UVs) ---
  const skirtVertexOffset = positions.length / 3;
  const skirtPositions: number[] = [];
  const skirtUvs: number[] = [];
  const skirtIndices: number[] = [];

  const shoulderRings = 3;
  const skirtRings = Math.max(8, ringSegments - capRings - shoulderRings - 2);
  const tuckRings = 3;
  const totalSkirtRings = shoulderRings + skirtRings + tuckRings;

  for (let rIdx = 0; rIdx <= totalSkirtRings; rIdx++) {
    const v = rIdx / totalSkirtRings;
    for (let sIdx = 0; sIdx <= radialSegments; sIdx++) {
      const u = sIdx / radialSegments;
      const theta = u * Math.PI * 2;
      const dripLen = dripLengthAt(theta);
      const isDeepDrip = Math.min(1, Math.max(0, (dripLen - 0.14) / 0.36));

      let rad = capEdgeRadius;
      let y = topY;

      if (rIdx <= shoulderRings) {
        const nt = rIdx / shoulderRings;
        const phi = nt * (Math.PI * 0.5);
        rad = capEdgeRadius + Math.sin(phi) * 0.036;
        y = topY - (1 - Math.cos(phi)) * 0.042;
      } else if (rIdx <= shoulderRings + skirtRings) {
        const t = (rIdx - shoulderRings) / skirtRings;
        const bulge = Math.sin(t * Math.PI) * 0.014 * isDeepDrip;
        const dropletSwell = Math.pow(t, 3.2) * (0.018 + isDeepDrip * 0.024);
        rad = baseRadius + 0.042 - t * 0.008 + bulge + dropletSwell;
        y = topY - 0.042 - t * dripLen;
      } else {
        const t = (rIdx - shoulderRings - skirtRings) / tuckRings;
        const tuckPhi = t * Math.PI * 0.5;
        const maxSwelledRad = baseRadius + 0.034 + (0.018 + isDeepDrip * 0.024);
        rad =
          maxSwelledRad * Math.cos(tuckPhi) +
          (baseRadius - 0.01) * (1 - Math.cos(tuckPhi));
        y = topY - 0.042 - dripLen - Math.sin(tuckPhi) * (0.024 + isDeepDrip * 0.02);
      }

      skirtPositions.push(Math.cos(theta) * rad, y, Math.sin(theta) * rad);
      skirtUvs.push(u * 2, v);
    }
  }

  for (let rIdx = 0; rIdx < totalSkirtRings; rIdx++) {
    for (let sIdx = 0; sIdx < radialSegments; sIdx++) {
      const a = rIdx * capStride + sIdx;
      const b = a + 1;
      const c = (rIdx + 1) * capStride + sIdx;
      const d = c + 1;
      skirtIndices.push(a, b, c);
      skirtIndices.push(b, d, c);
    }
  }

  const skirtGeo = new THREE.BufferGeometry();
  skirtGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(skirtPositions, 3)
  );
  skirtGeo.setAttribute("uv", new THREE.Float32BufferAttribute(skirtUvs, 2));
  skirtGeo.setIndex(skirtIndices);
  skirtGeo.computeVertexNormals();

  const skirtNormAttr = skirtGeo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < skirtPositions.length; i++) {
    positions.push(skirtPositions[i]!);
  }
  for (let i = 0; i < skirtNormAttr.array.length; i++) {
    normals.push(skirtNormAttr.array[i]!);
  }
  for (let i = 0; i < skirtUvs.length; i++) uvs.push(skirtUvs[i]!);
  for (let i = 0; i < skirtIndices.length; i++) {
    indices.push(skirtVertexOffset + skirtIndices[i]!);
  }
  skirtGeo.dispose();

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Create a realistic fluted star-nozzle (1M tip) piped buttercream rosette swirl.
 */
export function createPipedRosetteGeometry(
  baseRadius = 0.145,
  height = 0.19,
  turns = 2.15,
  pathSegments = 54,
  crossSegments = 18
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= pathSegments; i++) {
    const t = i / pathSegments;
    const angle = t * Math.PI * 2 * turns;
    const spiralR = baseRadius * (1 - t * 0.88);
    const centerY = t * height;
    const cx = Math.cos(angle) * spiralR;
    const cz = Math.sin(angle) * spiralR;

    // Radial outward vector from center + vertical up
    const rx = Math.cos(angle);
    const rz = Math.sin(angle);

    // Taper start and end cleanly into closed points so no uncapped tube hole ever shows
    const startTaper = Math.sin(Math.min(1, t / 0.08) * Math.PI * 0.5);
    const endTaper = 1 - Math.pow(t, 1.75);
    const tubeBase = 0.056 * startTaper * endTaper;

    for (let j = 0; j <= crossSegments; j++) {
      const phi = (j / crossSegments) * Math.PI * 2;
      // 6-pointed star piping tip cross-section
      const flute = 1 + 0.28 * Math.cos(phi * 6);
      const localR = tubeBase * flute;
      const cosP = Math.cos(phi);
      const sinP = Math.sin(phi);

      const px = cx + rx * (localR * cosP);
      const py = centerY + localR * sinP;
      const pz = cz + rz * (localR * cosP);

      positions.push(px, py, pz);
      uvs.push(t * 2, j / crossSegments);
    }
  }

  const stride = crossSegments + 1;
  for (let i = 0; i < pathSegments; i++) {
    for (let j = 0; j < crossSegments; j++) {
      const a = i * stride + j;
      const b = a + 1;
      const c = (i + 1) * stride + j;
      const d = c + 1;
      // Outward-facing winding (CCW viewed from outside the piped swirl)
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a plump heart-tapered fresh strawberry with clean UVs matching the seed dimple map.
 */
export function createStrawberryGeometry(radialSegments = 32): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.17),
    new THREE.Vector2(0.045, -0.145),
    new THREE.Vector2(0.092, -0.09),
    new THREE.Vector2(0.138, -0.01),
    new THREE.Vector2(0.162, 0.068),
    new THREE.Vector2(0.15, 0.135),
    new THREE.Vector2(0.112, 0.175),
    new THREE.Vector2(0.055, 0.19),
    new THREE.Vector2(0.001, 0.185),
  ];
  const geo = new THREE.LatheGeometry(pts, radialSegments);
  // Subtle natural asymmetry
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const bulge = 1 + 0.045 * Math.sin(angle * 3) * Math.max(0, 1 - Math.abs(y) * 4);
    pos.setX(i, x * bulge);
    pos.setZ(i, z * bulge * 0.94);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a thin curved organic sepal leaf blade for strawberry crowns.
 */
export function createLeafBladeGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.036, 0.04, 0.024, 0.095);
  shape.quadraticCurveTo(0.008, 0.128, 0, 0.145);
  shape.quadraticCurveTo(-0.008, 0.128, -0.024, 0.095);
  shape.quadraticCurveTo(-0.036, 0.04, 0, 0);

  const geo = new THREE.ShapeGeometry(shape, 8);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    // Arch gracefully downward over berry shoulder with slight mid-vein crease
    const archZ = -Math.pow(y / 0.145, 1.8) * 0.055 + Math.abs(x) * 0.25;
    pos.setZ(i, archZ);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a gracefully curved thin tempered chocolate curl/shard ribbon.
 */
export function createChocolateCurlGeometry(
  width = 0.26,
  length = 0.56
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, length, 14, 24);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const v = (y + length / 2) / length;
    const taper = 0.72 + Math.sin(v * Math.PI) * 0.34;
    const curlZ = Math.sin(v * Math.PI * 1.45) * 0.11 + Math.pow(v, 2) * 0.06;
    const cupZ = Math.pow(x / (width / 2), 2) * 0.032;
    pos.setX(i, x * taper);
    pos.setZ(i, curlZ + cupZ);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a refined artisanal stoneware ceramic cake pedestal stand.
 * Projects planar XZ UVs onto the flat inner plate face so glaze rings and
 * mineral speckles never pinch toward the plate center.
 */
export function createCeramicStandGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -1.68),
    new THREE.Vector2(0.92, -1.68),
    new THREE.Vector2(0.96, -1.63),
    new THREE.Vector2(0.84, -1.55),
    new THREE.Vector2(0.46, -1.39),
    new THREE.Vector2(0.3, -1.16),
    new THREE.Vector2(0.28, -1.0),
    new THREE.Vector2(0.36, -0.89),
    new THREE.Vector2(0.62, -0.81),
    new THREE.Vector2(1.56, -0.76),
    new THREE.Vector2(1.88, -0.7),
    new THREE.Vector2(1.94, -0.64),
    new THREE.Vector2(1.89, -0.59),
    new THREE.Vector2(1.72, -0.62),
    new THREE.Vector2(0.001, -0.635),
  ];
  const geo = new THREE.LatheGeometry(pts, 72);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const topPlateStart = pts.length - 3;
  for (let i = 0; i < pos.count; i++) {
    const profileIdx = i % pts.length;
    if (profileIdx >= topPlateStart) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const [u, v] = planarCapUv(x, z, 1.9, [2, 1]);
      uv.setXY(i, u, v);
    }
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}
