import * as THREE from 'three';

export interface PbrMaterialMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface PbrUtilityMaps {
  caustics: THREE.CanvasTexture;
  softGlow: THREE.CanvasTexture;
  cityNight: THREE.CanvasTexture;
  rackFront: THREE.CanvasTexture;
  contactSheet: THREE.CanvasTexture;
  keyboard: THREE.CanvasTexture;
  deskMat: THREE.CanvasTexture;
  pcWallpaper: THREE.CanvasTexture;
}

export interface PbrTextureBank {
  size: number;
  maxAnisotropy: number;
  sand: PbrMaterialMaps;
  granite: PbrMaterialMaps;
  coralStone: PbrMaterialMaps;
  oakWood: PbrMaterialMaps;
  walnutWood: PbrMaterialMaps;
  warmPlaster: PbrMaterialMaps;
  concrete: PbrMaterialMaps;
  labTile: PbrMaterialMaps;
  brushedMetal: PbrMaterialMaps;
  fabricRug: PbrMaterialMaps;
  acousticSlat: PbrMaterialMaps;
  dockDeck: PbrMaterialMaps;
  slateWall: PbrMaterialMaps;
  utility: PbrUtilityMaps;
  repeatMaps: (
    maps: PbrMaterialMaps,
    rx: number,
    ry: number,
    offsetX?: number,
    offsetY?: number
  ) => PbrMaterialMaps;
  register: <T extends THREE.Texture>(tex: T) => T;
  dispose: () => void;
}

export interface TextPlateOptions {
  text: string;
  subtext?: string;
  width?: number;
  height?: number;
  bgColor?: string;
  borderColor?: string;
  textColor?: string;
  subtextColor?: string;
  accentColor?: string;
  align?: CanvasTextAlign;
  fontSize?: number;
  subFontSize?: number;
  mono?: boolean;
  transparent?: boolean;
}

const TAU = Math.PI * 2;

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hashPeriodic(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h =
    Math.imul(x, 374761393) ^
    Math.imul(y, 668265263) ^
    Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoisePeriodic(u: number, v: number, period: number, seed: number): number {
  const fx = u * period;
  const fy = v * period;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const sx = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
  const sy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
  const n00 = hashPeriodic(ix, iy, period, seed);
  const n10 = hashPeriodic(ix + 1, iy, period, seed);
  const n01 = hashPeriodic(ix, iy + 1, period, seed);
  const n11 = hashPeriodic(ix + 1, iy + 1, period, seed);
  return lerp(lerp(n00, n10, sx), lerp(n01, n11, sx), sy);
}

function fbmPeriodic(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number,
  persistence = 0.5
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoisePeriodic(u, v, p, seed + i * 31) * amp;
    norm += amp;
    amp *= persistence;
    p <<= 1;
  }
  return norm > 0 ? sum / norm : 0;
}

function ridgedPeriodic(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let i = 0; i < octaves; i++) {
    const n = valueNoisePeriodic(u, v, p, seed + i * 47);
    const r = 1 - Math.abs(n * 2 - 1);
    sum += r * r * amp;
    norm += amp;
    amp *= 0.5;
    p <<= 1;
  }
  return norm > 0 ? sum / norm : 0;
}

function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tidak dapat membuat context 2D untuk tekstur prosedural.');
  }
  return [canvas, ctx];
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * Mengubah heightfield seamless menjadi normal map OpenGL (tangent space).
 * CanvasTexture memakai flipY=true sehingga +V berada ke atas (y mengecil).
 */
function heightToNormalCanvas(height: Float32Array, size: number, strength: number): HTMLCanvasElement {
  const [canvas, ctx] = createCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    const row = y * size;
    const rowM = ym * size;
    const rowP = yp * size;

    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const tl = height[rowM + xm];
      const t = height[rowM + x];
      const tr = height[rowM + xp];
      const l = height[row + xm];
      const r = height[row + xp];
      const bl = height[rowP + xm];
      const b = height[rowP + x];
      const br = height[rowP + xp];

      const nx = ((tl + 2 * l + bl) - (tr + 2 * r + br)) * strength;
      const ny = ((bl + 2 * b + br) - (tl + 2 * t + tr)) * strength;
      const nz = 1;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);

      const idx = (row + x) * 4;
      d[idx] = clampByte((nx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = clampByte((ny * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = clampByte((nz * invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  wrap: THREE.Wrapping,
  registry: THREE.Texture[]
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  registry.push(tex);
  return tex;
}

type PixelEval = (
  u: number,
  v: number,
  x: number,
  y: number
) => [r: number, g: number, b: number, height: number, rough: number];

function buildMaterialSet(
  size: number,
  normalStrength: number,
  anisotropy: number,
  registry: THREE.Texture[],
  evalFn: PixelEval
): PbrMaterialMaps {
  const [albedoCanvas, aCtx] = createCanvas(size, size);
  const [roughCanvas, rCtx] = createCanvas(size, size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aData = aImg.data;
  const rData = rImg.data;
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = y * size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const [cr, cg, cb, h, rough] = evalFn(u, v, x, y);
      const p = row + x;
      const i = p * 4;
      heights[p] = h;
      aData[i] = clampByte(cr);
      aData[i + 1] = clampByte(cg);
      aData[i + 2] = clampByte(cb);
      aData[i + 3] = 255;

      const rv = clampByte(clamp01(rough) * 255);
      rData[i] = rv;
      rData[i + 1] = rv;
      rData[i + 2] = rv;
      rData[i + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalCanvas = heightToNormalCanvas(heights, size, normalStrength);

  return {
    map: finalizeTexture(albedoCanvas, true, anisotropy, THREE.RepeatWrapping, registry),
    normalMap: finalizeTexture(normalCanvas, false, anisotropy, THREE.RepeatWrapping, registry),
    roughnessMap: finalizeTexture(roughCanvas, false, anisotropy, THREE.RepeatWrapping, registry),
  };
}

function buildVoronoiCaustics(size: number, anisotropy: number, registry: THREE.Texture[]): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const makeGrid = (cells: number, seed: number): Float32Array => {
    const pts = new Float32Array(cells * cells * 2);
    for (let gy = 0; gy < cells; gy++) {
      for (let gx = 0; gx < cells; gx++) {
        const i = (gy * cells + gx) * 2;
        pts[i] = hashPeriodic(gx, gy, cells, seed) * 0.78 + 0.11;
        pts[i + 1] = hashPeriodic(gx, gy, cells, seed + 911) * 0.78 + 0.11;
      }
    }
    return pts;
  };

  const sampleEdge = (u: number, v: number, cells: number, pts: Float32Array): number => {
    const fx = u * cells;
    const fy = v * cells;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    let d1 = 99;
    let d2 = 99;
    for (let oy = -1; oy <= 1; oy++) {
      const cy = ((iy + oy) % cells + cells) % cells;
      for (let ox = -1; ox <= 1; ox++) {
        const cx = ((ix + ox) % cells + cells) % cells;
        const idx = (cy * cells + cx) * 2;
        const px = ix + ox + pts[idx];
        const py = iy + oy + pts[idx + 1];
        const dx = px - fx;
        const dy = py - fy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
    }
    const edge = 1 - clamp01((d2 - d1) * 3.4);
    return Math.pow(edge, 3.1);
  };

  const gridA = makeGrid(6, 17);
  const gridB = makeGrid(11, 53);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warpX = (fbmPeriodic(u, v, 3, 2, 71) - 0.5) * 0.055;
      const warpY = (fbmPeriodic(u + 0.37, v + 0.19, 3, 2, 97) - 0.5) * 0.055;
      const a = sampleEdge((u + warpX + 1) % 1, (v + warpY + 1) % 1, 6, gridA);
      const b = sampleEdge((u - warpY * 0.7 + 1) % 1, (v + warpX * 0.7 + 1) % 1, 11, gridB);
      const val = clamp01(a * 0.74 + b * 0.42);
      const soft = Math.pow(val, 1.35);

      const idx = (y * size + x) * 4;
      d[idx] = clampByte(soft * 135);
      d[idx + 1] = clampByte(soft * 228);
      d[idx + 2] = clampByte(soft * 255);
      d[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, true, anisotropy, THREE.RepeatWrapping, registry);
}

function buildSoftGlow(size: number, registry: THREE.Texture[]): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size, size);
  const half = size * 0.5;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.18, 'rgba(255, 248, 236, 0.72)');
  g.addColorStop(0.45, 'rgba(235, 244, 255, 0.22)');
  g.addColorStop(0.75, 'rgba(210, 232, 255, 0.05)');
  g.addColorStop(1.0, 'rgba(210, 232, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return finalizeTexture(canvas, true, 1, THREE.ClampToEdgeWrapping, registry);
}

function buildCityNight(size: number, anisotropy: number, registry: THREE.Texture[]): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size, size);

  const sky = ctx.createLinearGradient(0, 0, 0, size);
  sky.addColorStop(0.0, '#040914');
  sky.addColorStop(0.36, '#091529');
  sky.addColorStop(0.68, '#132138');
  sky.addColorStop(0.88, '#23283d');
  sky.addColorStop(1.0, '#191624');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, size, size);

  // Cahaya kabut kota hangat di cakrawala
  const glow = ctx.createRadialGradient(size * 0.52, size * 0.78, 10, size * 0.52, size * 0.78, size * 0.58);
  glow.addColorStop(0, 'rgba(251, 176, 102, 0.34)');
  glow.addColorStop(0.45, 'rgba(130, 110, 148, 0.16)');
  glow.addColorStop(1, 'rgba(10, 18, 36, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  // Bulan sabit lembut & bintang jauh
  const moonX = size * 0.74;
  const moonY = size * 0.22;
  const moonHalo = ctx.createRadialGradient(moonX, moonY, 4, moonX, moonY, 72);
  moonHalo.addColorStop(0, 'rgba(255, 246, 224, 0.52)');
  moonHalo.addColorStop(0.3, 'rgba(196, 222, 255, 0.16)');
  moonHalo.addColorStop(1, 'rgba(196, 222, 255, 0)');
  ctx.fillStyle = moonHalo;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#fff8e7';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 13, 0, TAU);
  ctx.fill();

  for (let i = 0; i < 85; i++) {
    const sx = hashPeriodic(i, 3, 256, 401) * size;
    const sy = hashPeriodic(i, 9, 256, 709) * size * 0.58;
    const sr = 0.6 + hashPeriodic(i, 15, 256, 991) * 1.4;
    const alpha = 0.25 + hashPeriodic(i, 21, 256, 317) * 0.65;
    ctx.fillStyle = `rgba(228, 240, 255, ${alpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, TAU);
    ctx.fill();
  }

  // Siluet gedung berlapis
  const drawLayer = (baseY: number, minH: number, maxH: number, count: number, color: string, litChance: number, seed: number) => {
    const step = size / count;
    for (let i = 0; i < count; i++) {
      const bx = i * step - 2;
      const bw = step + 4 + hashPeriodic(i, 2, 128, seed) * 10;
      const bh = lerp(minH, maxH, hashPeriodic(i, 5, 128, seed + 13));
      const by = baseY - bh;
      ctx.fillStyle = color;
      ctx.fillRect(bx, by, bw, size - by);

      const cols = Math.max(2, Math.floor(bw / 9));
      const rows = Math.max(3, Math.floor(bh / 12));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const rnd = hashPeriodic(i * 17 + c, r, 512, seed + 71);
          if (rnd > litChance) continue;
          const warm = hashPeriodic(c, r * 3 + i, 256, seed + 109);
          ctx.fillStyle = warm > 0.28
            ? `rgba(255, 206, 134, ${(0.35 + warm * 0.5).toFixed(2)})`
            : 'rgba(136, 208, 255, 0.45)';
          ctx.fillRect(bx + 4 + c * 8.5, by + 6 + r * 11, 3.6, 5.2);
        }
      }
    }
  };

  drawLayer(size * 0.94, 52, 148, 16, '#0d1524', 0.26, 203);
  drawLayer(size, 36, 112, 12, '#070b14', 0.2, 509);

  // Bokeh lampu hangat di depan kaca jendela
  for (let i = 0; i < 24; i++) {
    const bx = hashPeriodic(i, 1, 64, 821) * size;
    const by = size * (0.64 + hashPeriodic(i, 4, 64, 613) * 0.34);
    const br = 6 + hashPeriodic(i, 7, 64, 349) * 18;
    const warm = i % 3 !== 0;
    const g = ctx.createRadialGradient(bx, by, 1, bx, by, br);
    g.addColorStop(0, warm ? 'rgba(255, 198, 120, 0.22)' : 'rgba(120, 210, 255, 0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, TAU);
    ctx.fill();
  }

  return finalizeTexture(canvas, true, anisotropy, THREE.ClampToEdgeWrapping, registry);
}

function buildRackFront(size: number, anisotropy: number, registry: THREE.Texture[]): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size, size);
  ctx.fillStyle = '#0d131c';
  ctx.fillRect(0, 0, size, size);

  // Rel vertikal samping
  ctx.fillStyle = '#1b2432';
  ctx.fillRect(0, 0, 28, size);
  ctx.fillRect(size - 28, 0, 28, size);

  const unitCount = 12;
  const unitH = (size - 20) / unitCount;
  for (let u = 0; u < unitCount; u++) {
    const y = 10 + u * unitH;
    const h = unitH - 4;
    ctx.fillStyle = u % 3 === 0 ? '#141c28' : '#0f1620';
    drawRoundedRect(ctx, 34, y, size - 68, h, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Lubang baut rel
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(14, y + h * 0.3, 2.2, 0, TAU);
    ctx.arc(14, y + h * 0.7, 2.2, 0, TAU);
    ctx.arc(size - 14, y + h * 0.3, 2.2, 0, TAU);
    ctx.arc(size - 14, y + h * 0.7, 2.2, 0, TAU);
    ctx.fill();

    // Kisi ventilasi atau blade port
    if (u % 4 === 2) {
      for (let p = 0; p < 16; p++) {
        ctx.fillStyle = '#05080f';
        ctx.fillRect(54 + p * 21, y + h * 0.24, 15, h * 0.52);
        if (hashPeriodic(p, u, 64, 733) > 0.38) {
          ctx.fillStyle = p % 5 === 0 ? '#fbbf24' : '#34d399';
          ctx.fillRect(56 + p * 21, y + h * 0.14, 4, 2.5);
        }
      }
    } else {
      ctx.fillStyle = '#090e15';
      for (let sx = 48; sx < size - 130; sx += 9) {
        ctx.fillRect(sx, y + 6, 4.5, h - 12);
      }
      // Pegangan rack
      ctx.fillStyle = '#334155';
      ctx.fillRect(42, y + h * 0.28, 4, h * 0.44);
      ctx.fillRect(size - 46, y + h * 0.28, 4, h * 0.44);
    }

    // LED status di sisi kanan
    const ledCount = 3;
    for (let l = 0; l < ledCount; l++) {
      const rnd = hashPeriodic(u, l, 32, 911);
      const col = l === 0 ? '#38bdf8' : rnd > 0.75 ? '#f59e0b' : '#22c55e';
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(size - 96 + l * 14, y + h * 0.5, 2.6, 0, TAU);
      ctx.fill();
    }
  }

  return finalizeTexture(canvas, true, anisotropy, THREE.ClampToEdgeWrapping, registry);
}

function buildContactSheet(size: number, anisotropy: number, registry: THREE.Texture[]): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size, size);
  ctx.fillStyle = '#121011';
  ctx.fillRect(0, 0, size, size);

  const strips = 4;
  const stripH = size / strips;
  for (let s = 0; s < strips; s++) {
    const sy = s * stripH + 6;
    const sh = stripH - 12;
    ctx.fillStyle = '#1c1819';
    ctx.fillRect(0, sy, size, sh);

    // Lubang sprocket film
    ctx.fillStyle = '#0a0809';
    for (let hx = 10; hx < size; hx += 22) {
      ctx.fillRect(hx, sy + 5, 10, 7);
      ctx.fillRect(hx, sy + sh - 12, 10, 7);
    }

    // 4 frame foto per strip
    const frames = 4;
    const pad = 12;
    const fw = (size - pad * (frames + 1)) / frames;
    const fy = sy + 18;
    const fh = sh - 36;
    for (let f = 0; f < frames; f++) {
      const fx = pad + f * (fw + pad);
      const tone = hashPeriodic(f, s, 16, 409);
      const fg = ctx.createLinearGradient(fx, fy, fx + fw, fy + fh);
      fg.addColorStop(0, tone > 0.5 ? '#5c4b42' : '#3d4550');
      fg.addColorStop(0.55, tone > 0.5 ? '#b38b6d' : '#788492');
      fg.addColorStop(1, '#262022');
      ctx.fillStyle = fg;
      ctx.fillRect(fx, fy, fw, fh);

      // Siluet sederhana di dalam frame
      ctx.fillStyle = 'rgba(18, 14, 16, 0.52)';
      ctx.beginPath();
      ctx.arc(fx + fw * (0.35 + tone * 0.3), fy + fh * 0.42, 8 + tone * 6, 0, TAU);
      ctx.fill();
      ctx.fillRect(fx + 6, fy + fh * 0.68, fw - 12, fh * 0.24);

      // Penanda frame terpilih (spidol merah darkroom)
      if ((s + f) % 5 === 2) {
        ctx.strokeStyle = '#e11d48';
        ctx.lineWidth = 2.6;
        ctx.strokeRect(fx - 3, fy - 3, fw + 6, fh + 6);
      }
    }
  }

  return finalizeTexture(canvas, true, anisotropy, THREE.ClampToEdgeWrapping, registry);
}

function buildKeyboardTexture(size: number, anisotropy: number, registry: THREE.Texture[]): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size, Math.round(size * 0.42));
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#18191e';
  ctx.fillRect(0, 0, w, h);

  // Backlight warm amber lembut di bawah keycap
  const bgGlow = ctx.createLinearGradient(0, 0, w, 0);
  bgGlow.addColorStop(0, 'rgba(255, 164, 92, 0.36)');
  bgGlow.addColorStop(0.5, 'rgba(255, 204, 148, 0.46)');
  bgGlow.addColorStop(1, 'rgba(255, 148, 92, 0.36)');
  ctx.fillStyle = bgGlow;
  ctx.fillRect(14, 14, w - 28, h - 28);

  const rows = 5;
  const padX = 18;
  const padY = 18;
  const gap = 6;
  const rowH = (h - padY * 2 - gap * (rows - 1)) / rows;
  const colsByRow = [14, 13, 12, 11, 8];

  for (let r = 0; r < rows; r++) {
    const y = padY + r * (rowH + gap);
    const cols = colsByRow[r];
    let x = padX;
    const availW = w - padX * 2 - gap * (cols - 1);
    for (let c = 0; c < cols; c++) {
      let kw = availW / cols;
      if (r === 4 && c === 3) kw *= 2.4;
      if (r === 4 && c !== 3) kw = (availW - (availW / cols) * 1.4) / (cols - 1);
      if (x + kw > w - padX + 1) kw = w - padX - x;
      const isAccent = (r === 0 && c === 0) || (r === 2 && c === cols - 1);
      ctx.fillStyle = isAccent ? '#8f2d38' : r === 4 || c === 0 || c === cols - 1 ? '#262933' : '#303441';
      drawRoundedRect(ctx, x, y, kw, rowH, 4);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 224, 186, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
      x += kw + gap;
    }
  }

  return finalizeTexture(canvas, true, anisotropy, THREE.ClampToEdgeWrapping, registry);
}

function buildDeskMatTexture(size: number, anisotropy: number, registry: THREE.Texture[]): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size, Math.round(size * 0.5));
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#181a20';
  ctx.fillRect(0, 0, w, h);

  // Garis kontur topografi tipis minimalist
  ctx.strokeStyle = 'rgba(226, 212, 194, 0.08)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    const baseY = 18 + i * 20;
    for (let x = 0; x <= w; x += 12) {
      const wave = Math.sin(x * 0.015 + i * 0.65) * 14 + Math.cos(x * 0.032 - i * 0.4) * 7;
      if (x === 0) ctx.moveTo(x, baseY + wave);
      else ctx.lineTo(x, baseY + wave);
    }
    ctx.stroke();
  }

  // Jahitan tepi halus
  ctx.strokeStyle = 'rgba(251, 191, 128, 0.22)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 5]);
  drawRoundedRect(ctx, 8, 8, w - 16, h - 16, 12);
  ctx.stroke();
  ctx.setLineDash([]);

  return finalizeTexture(canvas, true, anisotropy, THREE.ClampToEdgeWrapping, registry);
}

function buildPcWallpaper(size: number, anisotropy: number, registry: THREE.Texture[]): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(size, Math.round(size * 0.56));
  const w = canvas.width;
  const h = canvas.height;

  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#071426');
  g.addColorStop(0.45, '#112a46');
  g.addColorStop(0.8, '#281e3b');
  g.addColorStop(1, '#4b2232');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const orb = ctx.createRadialGradient(w * 0.68, h * 0.34, 8, w * 0.68, h * 0.34, w * 0.42);
  orb.addColorStop(0, 'rgba(251, 191, 128, 0.55)');
  orb.addColorStop(0.45, 'rgba(139, 92, 246, 0.18)');
  orb.addColorStop(1, 'rgba(10, 18, 34, 0)');
  ctx.fillStyle = orb;
  ctx.fillRect(0, 0, w, h);

  // Horizon line minimalist
  ctx.fillStyle = 'rgba(6, 12, 24, 0.68)';
  ctx.fillRect(0, h * 0.68, w, h * 0.32);
  ctx.strokeStyle = 'rgba(226, 238, 255, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(w * 0.12, h * 0.68);
  ctx.lineTo(w * 0.88, h * 0.68);
  ctx.stroke();

  // Tipografi UI monitor
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.font = '600 22px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MICHAEL LABS', w * 0.5, h * 0.45);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.68)';
  ctx.font = '500 10px "JetBrains Mono", monospace';
  ctx.fillText('PORTAL · STUDIO HP', w * 0.5, h * 0.55);

  // Taskbar tipis bawah
  ctx.fillStyle = 'rgba(10, 14, 24, 0.72)';
  ctx.fillRect(0, h - 18, w, 18);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i === 0 ? '#38bdf8' : 'rgba(226, 232, 240, 0.55)';
    ctx.fillRect(w * 0.5 - 38 + i * 14, h - 13, 8, 8);
  }

  return finalizeTexture(canvas, true, anisotropy, THREE.ClampToEdgeWrapping, registry);
}

/**
 * Buat plat teks tajam untuk penanda tahun Skybridge, plakat galeri, signage kafe, atau label lab.
 * Daftarkan lewat `bank.register(tex)` agar ikut ter-dispose otomatis.
 */
export function createTextPlateTexture(options: TextPlateOptions): THREE.CanvasTexture {
  const {
    text,
    subtext,
    width = 512,
    height = 160,
    bgColor = 'rgba(10, 14, 22, 0.82)',
    borderColor = 'rgba(248, 250, 252, 0.28)',
    textColor = '#f8fafc',
    subtextColor = 'rgba(226, 232, 240, 0.72)',
    accentColor = '#fbbf24',
    align = 'center',
    fontSize = 46,
    subFontSize = 18,
    mono = false,
    transparent = false,
  } = options;

  const [canvas, ctx] = createCanvas(width, height);
  ctx.clearRect(0, 0, width, height);

  if (!transparent) {
    ctx.fillStyle = bgColor;
    drawRoundedRect(ctx, 4, 4, width - 8, height - 8, 12);
    ctx.fill();
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = accentColor;
    ctx.fillRect(28, 20, Math.min(48, width * 0.14), 3);
  }

  const anchorX = align === 'left' ? 32 : align === 'right' ? width - 32 : width * 0.5;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textColor;
  ctx.font = mono
    ? `600 ${fontSize}px "JetBrains Mono", monospace`
    : `700 ${fontSize}px "Outfit", "Plus Jakarta Sans", sans-serif`;
  ctx.fillText(text, anchorX, subtext ? height * 0.44 : height * 0.52);

  if (subtext) {
    ctx.fillStyle = subtextColor;
    ctx.font = `500 ${subFontSize}px "JetBrains Mono", monospace`;
    ctx.fillText(subtext.toUpperCase(), anchorX, height * 0.74);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Buat kartu bingkai sertifikat sementara (sebelum/saat gambar sertifikat asli selesai dimuat).
 */
export function createCertFrameLabelTexture(
  index: number,
  title: string,
  badge: string
): THREE.CanvasTexture {
  const code = `SIG-${String(index + 1).padStart(2, '0')}`;
  return createTextPlateTexture({
    text: title,
    subtext: `${code} · ${badge}`,
    width: 640,
    height: 440,
    bgColor: '#171316',
    borderColor: 'rgba(244, 212, 168, 0.36)',
    textColor: '#f8f3eb',
    subtextColor: 'rgba(244, 212, 168, 0.78)',
    accentColor: '#f59e0b',
    fontSize: 34,
    subFontSize: 18,
  });
}

export function createPbrTextureBank(maxAnisotropy = 8): PbrTextureBank {
  const size = 512;
  const anisotropy = Math.max(1, Math.min(16, maxAnisotropy));
  const registry: THREE.Texture[] = [];

  // 1. Pasir dasar laut beriak asimetris HD (netral agar menyatu dgn cahaya biru-toska air)
  const sand = buildMaterialSet(size, 4.4, anisotropy, registry, (u, v) => {
    const warp = (fbmPeriodic(u, v, 3, 3, 13) - 0.5) * 0.24;
    const ripple = Math.sin((v * 8 + warp) * TAU) * 0.5 + 0.5;
    const asym = Math.pow(ripple, 0.78);
    const cross = Math.sin((u * 3 - v * 2 + warp * 0.6) * TAU) * 0.5 + 0.5;
    const grain = fbmPeriodic(u, v, 24, 2, 41, 0.6);
    const speck = valueNoisePeriodic(u, v, 96, 89);
    const sparkle = speck > 0.94 ? 0.28 : 0;
    const h = asym * 0.62 + cross * 0.16 + grain * 0.16 + (speck - 0.5) * 0.06;
    const ao = 0.76 + h * 0.28;
    const baseR = (176 + grain * 24 + sparkle * 55) * ao;
    const baseG = (164 + grain * 22 + sparkle * 52) * ao;
    const baseB = (142 + grain * 18 + sparkle * 46) * ao;
    return [baseR, baseG, baseB, h, clamp01(0.86 - sparkle * 0.45 + (grain - 0.5) * 0.16)];
  });

  // 2. Batu granit pantai / basalt gelap berlapis
  const granite = buildMaterialSet(size, 6.2, anisotropy, registry, (u, v) => {
    const strata = Math.sin((v * 5 + fbmPeriodic(u, v, 2, 3, 107) * 1.15) * TAU) * 0.5 + 0.5;
    const cracks = ridgedPeriodic(u, v, 4, 4, 151);
    const grit = fbmPeriodic(u, v, 16, 3, 193);
    const mica = valueNoisePeriodic(u, v, 64, 229);
    const glint = mica > 0.91 ? 0.22 : 0;
    const fissure = cracks > 0.8 ? (cracks - 0.8) * 3.2 : 0;
    const h = clamp01(strata * 0.34 + grit * 0.48 - fissure * 0.32 + (mica - 0.5) * 0.08);
    const ao = 0.62 + h * 0.44 - fissure * 0.25;
    const r = (92 + grit * 34 + glint * 60) * ao;
    const g = (98 + grit * 36 + glint * 62) * ao;
    const b = (108 + grit * 38 + glint * 68) * ao;
    return [r, g, b, h, clamp01(0.82 - glint * 0.42 - fissure * 0.12)];
  });

  // 3. Batu karang / reef limestone berpori untuk dasar laut 3D
  const coralStone = buildMaterialSet(size, 6.8, anisotropy, registry, (u, v) => {
    const mass = fbmPeriodic(u, v, 4, 4, 307);
    const pores = ridgedPeriodic(u, v, 12, 3, 331);
    const mossMask = clamp01((fbmPeriodic(u + 0.2, v + 0.4, 3, 3, 353) - 0.48) * 3.0);
    const pit = pores > 0.72 ? (pores - 0.72) * 2.4 : 0;
    const h = clamp01(mass * 0.65 - pit * 0.38);
    const ao = 0.64 + h * 0.42;
    const r = lerp(112 + mass * 32, 74, mossMask * 0.65) * ao;
    const g = lerp(116 + mass * 30, 118, mossMask * 0.72) * ao;
    const b = lerp(108 + mass * 26, 98, mossMask * 0.58) * ao;
    return [r, g, b, h, clamp01(0.9 - mossMask * 0.08)];
  });

  // 4. Kayu Oak hangat (lantai/meja Kamar Warm Cozy & Kafe)
  const oakWood = buildMaterialSet(size, 3.6, anisotropy, registry, (u, v) => {
    const plankCount = 6;
    const plankPos = v * plankCount;
    const plankIdx = Math.floor(plankPos);
    const localV = plankPos - plankIdx;
    const jointV = Math.min(localV, 1 - localV);
    const seamV = jointV < 0.024 ? 1 - jointV / 0.024 : 0;
    const shiftU = hashPeriodic(plankIdx, 7, 16, 421);
    const boardU = (u + shiftU) % 1;
    const seamU = boardU < 0.006 || boardU > 0.994 ? 0.75 : 0;
    const seam = Math.max(seamV, seamU);

    const tone = (hashPeriodic(plankIdx, 3, 16, 439) - 0.5) * 22;
    const warp = fbmPeriodic((u + shiftU) % 1, v, 4, 3, 461 + plankIdx * 17) * 0.24;
    const ring = Math.sin((localV * 5.2 + warp * 9.5 + shiftU * 3) * TAU) * 0.5 + 0.5;
    const fiber = valueNoisePeriodic(u, v * 3, 32, 487);
    const grain = ring * 0.68 + fiber * 0.32;
    const h = clamp01(0.55 + (grain - 0.5) * 0.22 - seam * 0.55);
    const ao = 1 - seam * 0.58;

    const r = (146 + grain * 44 + tone) * ao;
    const g = (102 + grain * 34 + tone * 0.78) * ao;
    const b = (66 + grain * 22 + tone * 0.5) * ao;
    return [r, g, b, h, clamp01(0.42 + (1 - grain) * 0.16 + seam * 0.36)];
  });

  // 5. Kayu Walnut gelap satin (bingkai, rak, meja trim, counter kafe)
  const walnutWood = buildMaterialSet(size, 3.0, anisotropy, registry, (u, v) => {
    const planks = 5;
    const py = v * planks;
    const idx = Math.floor(py);
    const lv = py - idx;
    const seam = Math.min(lv, 1 - lv) < 0.02 ? 1 - Math.min(lv, 1 - lv) / 0.02 : 0;
    const shift = hashPeriodic(idx, 11, 16, 541);
    const warp = fbmPeriodic((u + shift) % 1, v, 3, 3, 563 + idx * 19) * 0.2;
    const grain = Math.sin((lv * 6.5 + warp * 10.5) * TAU) * 0.5 + 0.5;
    const tone = (hashPeriodic(idx, 5, 16, 577) - 0.5) * 14;
    const h = clamp01(0.6 + (grain - 0.5) * 0.18 - seam * 0.5);
    const ao = 1 - seam * 0.52;
    const r = (76 + grain * 30 + tone) * ao;
    const g = (52 + grain * 21 + tone * 0.7) * ao;
    const b = (39 + grain * 15 + tone * 0.5) * ao;
    return [r, g, b, h, clamp01(0.28 + (1 - grain) * 0.14 + seam * 0.4)];
  });

  // 6. Dinding plester hangat matte (Bedroom Warm Cozy & Kafe)
  const warmPlaster = buildMaterialSet(size, 2.2, anisotropy, registry, (u, v) => {
    const broad = fbmPeriodic(u, v, 3, 4, 601);
    const trowel = Math.sin((u * 3 + v * 2 + broad * 1.4) * TAU) * 0.5 + 0.5;
    const sandGrit = valueNoisePeriodic(u, v, 64, 643);
    const h = clamp01(broad * 0.56 + trowel * 0.24 + sandGrit * 0.2);
    const r = 148 + h * 30;
    const g = 136 + h * 26;
    const b = 122 + h * 22;
    return [r, g, b, h, clamp01(0.84 + (sandGrit - 0.5) * 0.1)];
  });

  // 7. Beton arsitektural rapi (Atelier, Galeri, Dermaga)
  const concrete = buildMaterialSet(size, 2.8, anisotropy, registry, (u, v) => {
    const px = u * 2;
    const py = v * 2;
    const fx = px - Math.floor(px);
    const fy = py - Math.floor(py);
    const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
    const seam = edge < 0.014 ? 1 - edge / 0.014 : 0;

    // Lubang tie-rod tipis di tiap panel
    const dx = Math.min(Math.abs(fx - 0.12), Math.abs(fx - 0.88));
    const dy = Math.min(Math.abs(fy - 0.16), Math.abs(fy - 0.84));
    const dot = Math.sqrt(dx * dx + dy * dy);
    const hole = dot < 0.018 ? 1 - dot / 0.018 : 0;

    const mottle = fbmPeriodic(u, v, 4, 4, 701);
    const grit = valueNoisePeriodic(u, v, 48, 727);
    const h = clamp01(0.58 + (mottle - 0.5) * 0.22 + (grit - 0.5) * 0.08 - seam * 0.38 - hole * 0.48);
    const ao = 1 - seam * 0.36 - hole * 0.45;
    const tone = (132 + mottle * 34 + (grit - 0.5) * 10) * ao;
    return [tone * 0.98, tone, tone * 1.03, h, clamp01(0.68 + (1 - mottle) * 0.18 + seam * 0.2)];
  });

  // 8. Ubin teknis anti-statis ESD (Lab Komputer & Skybridge)
  const labTile = buildMaterialSet(size, 3.8, anisotropy, registry, (u, v) => {
    const grid = 4;
    const gx = u * grid;
    const gy = v * grid;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;
    const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
    const grout = edge < 0.025 ? 1 - edge / 0.025 : 0;
    const tileShift = (hashPeriodic(ix, iy, grid, 809) - 0.5) * 12;
    const fine = fbmPeriodic(u, v, 8, 3, 829);
    const speck = valueNoisePeriodic(u, v, 96, 853);
    const esdDot = speck > 0.92 ? 0.25 : 0;
    const h = clamp01(0.64 + (fine - 0.5) * 0.08 - grout * 0.52);
    const ao = 1 - grout * 0.62;
    const r = (52 + fine * 16 + tileShift + esdDot * 90) * ao;
    const g = (60 + fine * 18 + tileShift + esdDot * 98) * ao;
    const b = (72 + fine * 20 + tileShift + esdDot * 108) * ao;
    return [r, g, b, h, clamp01(0.36 + grout * 0.54 + (1 - fine) * 0.1)];
  });

  // 9. Logam brushed titanium / aluminium anodized
  const brushedMetal = buildMaterialSet(size, 2.4, anisotropy, registry, (u, v) => {
    const streak = valueNoisePeriodic(u * 0.25, v * 28, 32, 907);
    const broad = fbmPeriodic(u, v, 3, 2, 941);
    const fine = valueNoisePeriodic(u, v * 48, 64, 967);
    const brush = streak * 0.58 + fine * 0.42;
    const h = clamp01(0.5 + (brush - 0.5) * 0.24);
    const base = 158 + brush * 34 + (broad - 0.5) * 20;
    return [base * 0.97, base, base * 1.04, h, clamp01(0.2 + (1 - brush) * 0.22)];
  });

  // 10. Tenunan kain karpet / linen / backdrop
  const fabricRug = buildMaterialSet(size, 3.2, anisotropy, registry, (u, v) => {
    const w = 28;
    const warp = Math.sin(u * w * TAU) * 0.5 + 0.5;
    const weft = Math.sin(v * w * TAU) * 0.5 + 0.5;
    const checker = (Math.floor(u * w) + Math.floor(v * w)) % 2;
    const weave = checker === 0 ? warp * 0.72 + weft * 0.28 : weft * 0.72 + warp * 0.28;
    const slub = fbmPeriodic(u, v, 6, 3, 1013);
    const h = clamp01(weave * 0.7 + slub * 0.3);
    const r = 98 + h * 36;
    const g = 90 + h * 32;
    const b = 82 + h * 28;
    return [r, g, b, h, clamp01(0.92 + (1 - weave) * 0.08)];
  });

  // 11. Panel bilah kayu akustik vertikal di atas felt arang (aksen Kamar Warm Cozy & Kafe)
  const acousticSlat = buildMaterialSet(size, 5.4, anisotropy, registry, (u, v) => {
    const slats = 14;
    const sx = u * slats;
    const idx = Math.floor(sx);
    const fx = sx - idx;
    const isSlat = fx > 0.24 && fx < 0.88;
    const edgeDist = Math.min(Math.abs(fx - 0.24), Math.abs(fx - 0.88));
    if (!isSlat) {
      const felt = valueNoisePeriodic(u, v, 64, 1103);
      return [22 + felt * 10, 21 + felt * 9, 23 + felt * 10, 0.14 + felt * 0.04, 0.98];
    }
    const bevel = edgeDist < 0.04 ? edgeDist / 0.04 : 1;
    const shift = hashPeriodic(idx, 5, 32, 1129);
    const grain = Math.sin((fx * 10 + fbmPeriodic(u, (v + shift) % 1, 2, 3, 1151) * 4) * TAU) * 0.5 + 0.5;
    const tone = (shift - 0.5) * 20;
    const h = clamp01(0.76 * bevel + grain * 0.14 + 0.1);
    const ao = 0.7 + 0.3 * bevel;
    return [
      (128 + grain * 36 + tone) * ao,
      (86 + grain * 26 + tone * 0.72) * ao,
      (54 + grain * 18 + tone * 0.45) * ao,
      h,
      clamp01(0.46 + (1 - grain) * 0.18),
    ];
  });

  // 12. Papan kayu dermaga laut lapuk
  const dockDeck = buildMaterialSet(size, 4.4, anisotropy, registry, (u, v) => {
    const planks = 7;
    const py = v * planks;
    const idx = Math.floor(py);
    const lv = py - idx;
    const seam = Math.min(lv, 1 - lv) < 0.032 ? 1 - Math.min(lv, 1 - lv) / 0.032 : 0;
    const shift = hashPeriodic(idx, 13, 16, 1217);
    const grain = fbmPeriodic((u + shift) % 1, v * 3, 6, 3, 1249 + idx * 11);
    const boltX = Math.min(Math.abs(((u * 2) % 1) - 0.08), Math.abs(((u * 2) % 1) - 0.92));
    const boltY = Math.min(Math.abs(lv - 0.24), Math.abs(lv - 0.76));
    const bolt = Math.sqrt(boltX * boltX + boltY * boltY) < 0.03 ? 1 : 0;
    const tone = (hashPeriodic(idx, 2, 16, 1277) - 0.5) * 18;
    const h = clamp01(0.56 + grain * 0.22 - seam * 0.55 + bolt * 0.18);
    const ao = 1 - seam * 0.62;
    if (bolt > 0.5) {
      return [72, 78, 86, h, 0.4];
    }
    return [
      (84 + grain * 36 + tone) * ao,
      (78 + grain * 32 + tone * 0.9) * ao,
      (74 + grain * 28 + tone * 0.85) * ao,
      h,
      clamp01(0.76 + (1 - grain) * 0.16),
    ];
  });

  // 13. Panel dinding slate gelap arsitektural (Darkroom & Skybridge)
  const slateWall = buildMaterialSet(size, 2.6, anisotropy, registry, (u, v) => {
    const panelsX = 3;
    const fx = (u * panelsX) % 1;
    const seam = Math.min(fx, 1 - fx) < 0.012 ? 1 - Math.min(fx, 1 - fx) / 0.012 : 0;
    const grain = fbmPeriodic(u, v, 5, 3, 1301);
    const h = clamp01(0.56 + (grain - 0.5) * 0.14 - seam * 0.42);
    const ao = 1 - seam * 0.5;
    const base = (36 + grain * 18) * ao;
    return [base * 0.95, base, base * 1.12, h, clamp01(0.62 + seam * 0.3 + (1 - grain) * 0.12)];
  });

  const utility: PbrUtilityMaps = {
    caustics: buildVoronoiCaustics(size, anisotropy, registry),
    softGlow: buildSoftGlow(256, registry),
    cityNight: buildCityNight(size, anisotropy, registry),
    rackFront: buildRackFront(size, anisotropy, registry),
    contactSheet: buildContactSheet(size, anisotropy, registry),
    keyboard: buildKeyboardTexture(size, anisotropy, registry),
    deskMat: buildDeskMatTexture(size, anisotropy, registry),
    pcWallpaper: buildPcWallpaper(size, anisotropy, registry),
  };

  const repeatMaps = (
    maps: PbrMaterialMaps,
    rx: number,
    ry: number,
    offsetX = 0,
    offsetY = 0
  ): PbrMaterialMaps => {
    const cloneOne = (src: THREE.CanvasTexture): THREE.CanvasTexture => {
      const cloned = src.clone();
      cloned.wrapS = THREE.RepeatWrapping;
      cloned.wrapT = THREE.RepeatWrapping;
      cloned.repeat.set(rx, ry);
      cloned.offset.set(offsetX, offsetY);
      cloned.anisotropy = anisotropy;
      cloned.colorSpace = src.colorSpace;
      cloned.needsUpdate = true;
      registry.push(cloned);
      return cloned;
    };
    return {
      map: cloneOne(maps.map),
      normalMap: cloneOne(maps.normalMap),
      roughnessMap: cloneOne(maps.roughnessMap),
    };
  };

  const register = <T extends THREE.Texture>(tex: T): T => {
    registry.push(tex);
    return tex;
  };

  const dispose = (): void => {
    for (let i = 0; i < registry.length; i++) {
      registry[i].dispose();
    }
    registry.length = 0;
  };

  return {
    size,
    maxAnisotropy: anisotropy,
    sand,
    granite,
    coralStone,
    oakWood,
    walnutWood,
    warmPlaster,
    concrete,
    labTile,
    brushedMetal,
    fabricRug,
    acousticSlat,
    dockDeck,
    slateWall,
    utility,
    repeatMaps,
    register,
    dispose,
  };
}
