import * as THREE from "three";

export interface CakeTextureBundle {
  spongeMap: THREE.DataTexture;
  spongeNormal: THREE.DataTexture;
  spongeRoughness: THREE.DataTexture;
  buttercreamMap: THREE.DataTexture;
  buttercreamNormal: THREE.DataTexture;
  buttercreamRoughness: THREE.DataTexture;
  ganacheMap: THREE.DataTexture;
  ganacheNormal: THREE.DataTexture;
  ganacheRoughness: THREE.DataTexture;
  strawberryMap: THREE.DataTexture;
  strawberryNormal: THREE.DataTexture;
  strawberryRoughness: THREE.DataTexture;
  ceramicMap: THREE.DataTexture;
  ceramicRoughness: THREE.DataTexture;
  goldBoardMap: THREE.DataTexture;
  goldBoardRoughness: THREE.DataTexture;
  shadowMap: THREE.CanvasTexture;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampByte(value: number): number {
  if (value <= 0) return 0;
  if (value >= 255) return 255;
  return Math.round(value);
}

/**
 * Create a seamless tileable value-noise field on [0, 1).
 */
function createTileableNoise(gridSize: number, seed: number) {
  const rand = mulberry32(seed);
  const grid = new Float32Array(gridSize * gridSize);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = rand();
  }

  return (u: number, v: number): number => {
    const x = (((u % 1) + 1) % 1) * gridSize;
    const y = (((v % 1) + 1) % 1) * gridSize;
    const x0 = Math.floor(x) % gridSize;
    const y0 = Math.floor(y) % gridSize;
    const x1 = (x0 + 1) % gridSize;
    const y1 = (y0 + 1) % gridSize;
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);

    const n00 = grid[y0 * gridSize + x0]!;
    const n10 = grid[y0 * gridSize + x1]!;
    const n01 = grid[y1 * gridSize + x0]!;
    const n11 = grid[y1 * gridSize + x1]!;

    const ix0 = n00 + (n10 - n00) * sx;
    const ix1 = n01 + (n11 - n01) * sx;
    return ix0 + (ix1 - ix0) * sy;
  };
}

function createFbm(seed: number, baseFreq: number, octaves: number) {
  const layers = Array.from({ length: octaves }, (_, i) => ({
    freq: baseFreq * (1 << i),
    amp: Math.pow(0.5, i),
    noise: createTileableNoise(baseFreq * (1 << i), seed + i * 97),
  }));
  const norm = layers.reduce((acc, l) => acc + l.amp, 0);

  return (u: number, v: number): number => {
    let sum = 0;
    for (const l of layers) {
      sum += l.noise(u, v) * l.amp;
    }
    return sum / norm;
  };
}

/**
 * Convert a [0, 1] tileable height buffer into a tangent-space RGB normal DataTexture using Sobel.
 */
function heightToNormalTexture(
  height: Float32Array,
  size: number,
  strength: number,
  repeatX: number,
  repeatY: number
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx]!;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      data[idx] = clampByte((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = clampByte((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = clampByte((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function makeColorTexture(
  data: Uint8Array,
  size: number,
  repeatX: number,
  repeatY: number,
  isLinear = false
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = isLinear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function buildSpongeTextures() {
  const size = 256;
  const fbm = createFbm(101, 8, 5);
  const poreNoise = createTileableNoise(36, 202);
  const fineNoise = createTileableNoise(72, 303);
  const rand = mulberry32(404);

  const height = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);

  const pores: Array<{ x: number; y: number; r: number; d: number }> = [];
  for (let i = 0; i < 620; i++) {
    pores.push({
      x: rand() * size,
      y: rand() * size,
      r: 1.4 + rand() * 3.8,
      d: 0.45 + rand() * 0.55,
    });
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = fbm(u, v);
      const med = poreNoise(u, v);
      const fine = fineNoise(u, v);

      let h = 0.62 * macro + 0.24 * med + 0.14 * fine;
      if (med < 0.34) {
        h -= (0.34 - med) * 1.45;
      }
      if (fine < 0.28) {
        h -= (0.28 - fine) * 0.7;
      }

      height[y * size + x] = Math.max(0, Math.min(1, h));
    }
  }

  for (const p of pores) {
    const rCeil = Math.ceil(p.r);
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      const wy = ((Math.floor(p.y) + dy) % size + size) % size;
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const wx = ((Math.floor(p.x) + dx) % size + size) % size;
        const dist = Math.hypot(dx, dy) / p.r;
        if (dist < 1) {
          const bowl = (1 - dist * dist) * p.d;
          const idx = wy * size + wx;
          height[idx] = Math.max(0, height[idx]! - bowl * 0.62);
        }
      }
    }
  }

  for (let i = 0; i < size * size; i++) {
    const h = height[i]!;
    const t = Math.pow(h, 0.9);
    const r = 42 + t * 70;
    const g = 20 + t * 44;
    const b = 14 + t * 30;
    const p = i * 4;
    color[p] = clampByte(r);
    color[p + 1] = clampByte(g);
    color[p + 2] = clampByte(b);
    color[p + 3] = 255;

    const roughVal = clampByte((0.8 + (1 - h) * 0.16) * 255);
    rough[p] = roughVal;
    rough[p + 1] = roughVal;
    rough[p + 2] = roughVal;
    rough[p + 3] = 255;
  }

  return {
    spongeMap: makeColorTexture(color, size, 3.5, 1.1),
    spongeNormal: heightToNormalTexture(height, size, 2.8, 3.5, 1.1),
    spongeRoughness: makeColorTexture(rough, size, 3.5, 1.1, true),
  };
}

function buildButtercreamTextures() {
  const size = 256;
  const fbm = createFbm(511, 6, 4);
  const micro = createTileableNoise(64, 613);

  const height = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const blush = Math.pow(v, 1.35);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const wave =
        Math.sin(u * Math.PI * 4 + v * 3.1) * 0.045 +
        Math.sin(u * Math.PI * 2 - v * 2.4) * 0.035;
      const comb =
        Math.sin((v + wave) * Math.PI * 16) * 0.24 +
        Math.sin((v + wave * 1.3) * Math.PI * 30) * 0.08;
      const cream = fbm(u, v) * 0.38;
      const pinholes = micro(u, v) < 0.045 ? -0.35 : 0;

      const h = Math.max(0, Math.min(1, 0.56 + comb * 0.42 + (cream - 0.19) + pinholes));
      height[y * size + x] = h;

      const shade = 0.94 + h * 0.08;
      const r = (248 - blush * 6) * shade;
      const g = (237 - blush * 26) * shade;
      const b = (229 - blush * 16) * shade;

      const p = (y * size + x) * 4;
      color[p] = clampByte(r);
      color[p + 1] = clampByte(g);
      color[p + 2] = clampByte(b);
      color[p + 3] = 255;

      const rv = clampByte((0.38 + (1 - h) * 0.2) * 255);
      rough[p] = rv;
      rough[p + 1] = rv;
      rough[p + 2] = rv;
      rough[p + 3] = 255;
    }
  }

  return {
    buttercreamMap: makeColorTexture(color, size, 2, 1),
    buttercreamNormal: heightToNormalTexture(height, size, 1.5, 2, 1),
    buttercreamRoughness: makeColorTexture(rough, size, 2, 1, true),
  };
}

function buildGanacheTextures() {
  const size = 256;
  const fbm = createFbm(719, 3, 4);

  const height = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Soft velvety melted-chocolate flow waves (no grainy speckles)
      const ripple = fbm(u, v);
      const swirl =
        Math.sin((u * 2 + ripple * 0.45) * Math.PI * 2) * 0.055 +
        Math.cos((v * 2 - ripple * 0.35) * Math.PI * 2) * 0.045;
      const h = Math.max(0, Math.min(1, 0.5 + (ripple - 0.5) * 0.42 + swirl));
      height[y * size + x] = h;

      // Warm rich Belgian couverture chocolate (#2a1109 - #462012)
      const p = (y * size + x) * 4;
      color[p] = clampByte(42 + h * 28);
      color[p + 1] = clampByte(17 + h * 15);
      color[p + 2] = clampByte(9 + h * 9);
      color[p + 3] = 255;

      // Silky liquid sheen (0.16 - 0.25) instead of hard mirror plastic
      const rv = clampByte((0.16 + (1 - h) * 0.09) * 255);
      rough[p] = rv;
      rough[p + 1] = rv;
      rough[p + 2] = rv;
      rough[p + 3] = 255;
    }
  }

  return {
    ganacheMap: makeColorTexture(color, size, 2, 1),
    ganacheNormal: heightToNormalTexture(height, size, 0.45, 2, 1),
    ganacheRoughness: makeColorTexture(rough, size, 2, 1, true),
  };
}

function buildStrawberryTextures() {
  const size = 256;
  const fbm = createFbm(823, 6, 3);
  const height = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const mottle = (fbm(u, v) - 0.5) * 0.16;
      const shoulder = Math.pow(Math.max(0, v - 0.72) / 0.28, 1.5);
      const tipDeep = Math.pow(Math.max(0, 0.35 - v) / 0.35, 1.4);

      const r = 198 + mottle * 35 + shoulder * 34 - tipDeep * 55;
      const g = 24 + mottle * 12 + shoulder * 112 - tipDeep * 14;
      const b = 44 + mottle * 14 + shoulder * 82 - tipDeep * 16;

      const idx = y * size + x;
      height[idx] = 0.78 + mottle * 0.08;
      const p = idx * 4;
      color[p] = clampByte(r);
      color[p + 1] = clampByte(g);
      color[p + 2] = clampByte(b);
      color[p + 3] = 255;

      const rv = clampByte((0.24 + shoulder * 0.2 + mottle * 0.08) * 255);
      rough[p] = rv;
      rough[p + 1] = rv;
      rough[p + 2] = rv;
      rough[p + 3] = 255;
    }
  }

  const cols = 14;
  const rows = 9;
  for (let row = 1; row < rows; row++) {
    const cy = (row / rows) * size;
    const xOffset = row % 2 === 0 ? 0 : 0.5;
    for (let col = 0; col < cols; col++) {
      const cx = (((col + xOffset) / cols) * size) % size;
      const rx = 5.5;
      const ry = 7.2;
      for (let dy = -9; dy <= 9; dy++) {
        const py = Math.floor(cy + dy);
        if (py < 0 || py >= size) continue;
        for (let dx = -7; dx <= 7; dx++) {
          const px = ((Math.floor(cx + dx) % size) + size) % size;
          const dist = Math.hypot(dx / rx, dy / ry);
          if (dist < 1) {
            const idx = py * size + px;
            height[idx] = Math.max(0, height[idx]! - (1 - dist * dist) * 0.56);
            const p = idx * 4;
            color[p] = clampByte(color[p]! * (0.72 + dist * 0.28));
            color[p + 1] = clampByte(color[p + 1]! * (0.58 + dist * 0.42));
            color[p + 2] = clampByte(color[p + 2]! * (0.58 + dist * 0.42));

            const seedDist = Math.hypot(dx / 1.9, (dy + 0.6) / 3.0);
            if (seedDist < 1) {
              height[idx] = 0.68 + (1 - seedDist) * 0.22;
              color[p] = clampByte(226 - seedDist * 30);
              color[p + 1] = clampByte(186 - seedDist * 32);
              color[p + 2] = clampByte(96 - seedDist * 24);
              rough[p] = 115;
              rough[p + 1] = 115;
              rough[p + 2] = 115;
            }
          }
        }
      }
    }
  }

  return {
    strawberryMap: makeColorTexture(color, size, 1, 1),
    strawberryNormal: heightToNormalTexture(height, size, 2.2, 1, 1),
    strawberryRoughness: makeColorTexture(rough, size, 1, 1, true),
  };
}

function buildCeramicTextures() {
  const size = 256;
  const fbm = createFbm(911, 5, 3);
  const rand = mulberry32(977);
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const wheelRing = Math.sin(v * Math.PI * 36) * 2.4;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const glaze = (fbm(u, v) - 0.5) * 10;
      const p = (y * size + x) * 4;
      color[p] = clampByte(244 + wheelRing + glaze);
      color[p + 1] = clampByte(238 + wheelRing + glaze);
      color[p + 2] = clampByte(231 + wheelRing + glaze);
      color[p + 3] = 255;

      const rv = clampByte((0.18 + fbm(u * 2, v * 2) * 0.14) * 255);
      rough[p] = rv;
      rough[p + 1] = rv;
      rough[p + 2] = rv;
      rough[p + 3] = 255;
    }
  }

  for (let i = 0; i < 420; i++) {
    const px = Math.floor(rand() * size);
    const py = Math.floor(rand() * size);
    const p = (py * size + px) * 4;
    const tone = 115 + Math.floor(rand() * 48);
    color[p] = tone + 16;
    color[p + 1] = tone + 6;
    color[p + 2] = tone - 6;
  }

  return {
    ceramicMap: makeColorTexture(color, size, 2, 1),
    ceramicRoughness: makeColorTexture(rough, size, 2, 1, true),
  };
}

function buildGoldBoardTextures() {
  const size = 256;
  const fbm = createFbm(1201, 4, 3);
  const color = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size - 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size - 0.5;
      const radius = Math.hypot(u, v);
      const brushed = Math.sin(radius * 180) * 5 + (fbm(u + 0.5, v + 0.5) - 0.5) * 14;
      const p = (y * size + x) * 4;
      color[p] = clampByte(208 + brushed);
      color[p + 1] = clampByte(174 + brushed * 0.85);
      color[p + 2] = clampByte(112 + brushed * 0.65);
      color[p + 3] = 255;

      const rv = clampByte((0.28 + Math.abs(Math.sin(radius * 180)) * 0.14) * 255);
      rough[p] = rv;
      rough[p + 1] = rv;
      rough[p + 2] = rv;
      rough[p + 3] = 255;
    }
  }

  return {
    goldBoardMap: makeColorTexture(color, size, 1, 1),
    goldBoardRoughness: makeColorTexture(rough, size, 1, 1, true),
  };
}

function buildFeatheredShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half * 0.8);
    grad.addColorStop(0, "rgba(42, 19, 25, 0.34)");
    grad.addColorStop(0.32, "rgba(42, 19, 25, 0.22)");
    grad.addColorStop(0.62, "rgba(42, 19, 25, 0.08)");
    grad.addColorStop(0.84, "rgba(42, 19, 25, 0.015)");
    grad.addColorStop(1, "rgba(42, 19, 25, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createCakeTextures(): CakeTextureBundle {
  return {
    ...buildSpongeTextures(),
    ...buildButtercreamTextures(),
    ...buildGanacheTextures(),
    ...buildStrawberryTextures(),
    ...buildCeramicTextures(),
    ...buildGoldBoardTextures(),
    shadowMap: buildFeatheredShadowTexture(),
  };
}

export function disposeCakeTextures(bundle: CakeTextureBundle): void {
  Object.values(bundle).forEach((tex) => {
    tex.dispose();
  });
}
