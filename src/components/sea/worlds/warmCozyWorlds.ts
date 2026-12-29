import * as THREE from 'three';
import { portfolioData } from '../../../data/portfolio';
import {
  createCertFrameLabelTexture,
  createTextPlateTexture,
  type PbrTextureBank,
} from '../pbrTextures';

export interface WorldCameraHint {
  pos: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov?: number;
}

export interface WorldPortalAnchor {
  screenMesh: THREE.Mesh;
  width: number;
  height: number;
  fallbackMaterial: THREE.MeshStandardMaterial;
  approachLocalPos: THREE.Vector3;
  diveLocalTarget: THREE.Vector3;
  kind: 'monitor' | 'laptop' | 'cube' | 'door';
}

export interface IndoorWorldEntry {
  key: 'bedroom' | 'atelier' | 'cafe';
  group: THREE.Group;
  offset: THREE.Vector3;
  backgroundHex: string;
  fogHex: string;
  fogDensity: number;
  povs: WorldCameraHint[];
  portal?: WorldPortalAnchor;
  slot?: THREE.Group;
}

export interface WarmCozyWorldsHandle {
  bedroom: IndoorWorldEntry;
  atelier: IndoorWorldEntry;
  cafe: IndoorWorldEntry;
  setVisibility: (activeKeys: Set<string>) => void;
  setAtelierPhoneRotation: (rotX: number, rotY: number) => void;
  update: (elapsed: number, themeMix: number) => void;
  dispose: () => void;
}

const TAU = Math.PI * 2;

function seeded(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Tekstur pratinjau layar laptop DaVinci Resolve mini sebelum diganti portalRT atau Rombak 3.
 */
function createResolvePreviewTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 400;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tidak dapat membuat context 2D untuk pratinjau Resolve.');
  }

  // Background NLE gelap profesional
  ctx.fillStyle = '#121318';
  ctx.fillRect(0, 0, 640, 400);

  // Top bar
  ctx.fillStyle = '#1b1d24';
  ctx.fillRect(0, 0, 640, 28);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(14, 9, 10, 10);
  ctx.fillStyle = 'rgba(241, 245, 249, 0.8)';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillText('DAVINCI RESOLVE · COLOR & TIMELINE', 32, 18);

  // Preview monitor frame
  const vw = 340;
  const vh = 192;
  const vx = 150;
  const vy = 42;
  const grad = ctx.createLinearGradient(vx, vy, vx + vw, vy + vh);
  grad.addColorStop(0, '#0c233a');
  grad.addColorStop(0.55, '#46262f');
  grad.addColorStop(1, '#d98c4f');
  ctx.fillStyle = grad;
  ctx.fillRect(vx, vy, vw, vh);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(vx, vy, vw, vh);

  // Garis horizon di preview monitor
  ctx.fillStyle = 'rgba(8, 12, 20, 0.72)';
  ctx.fillRect(vx, vy + vh * 0.68, vw, vh * 0.32);
  ctx.fillStyle = 'rgba(255, 232, 198, 0.78)';
  ctx.font = '600 14px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PORTAL · OS LAB', vx + vw * 0.5, vy + vh * 0.48);

  // Color wheels mini kiri
  ctx.textAlign = 'left';
  for (let i = 0; i < 3; i++) {
    const cx = 40 + i * 36;
    const cy = 148;
    const wg = ctx.createRadialGradient(cx, cy, 1, cx, cy, 14);
    wg.addColorStop(0, '#f8fafc');
    wg.addColorStop(0.6, i === 0 ? '#f59e0b' : i === 1 ? '#38bdf8' : '#e11d48');
    wg.addColorStop(1, '#1e293b');
    ctx.fillStyle = wg;
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, TAU);
    ctx.fill();
  }

  // Scopes kanan
  ctx.fillStyle = '#0d1015';
  ctx.fillRect(508, 42, 114, 192);
  for (let x = 0; x < 98; x += 3) {
    const h = 38 + Math.sin(x * 0.14) * 26 + Math.cos(x * 0.33) * 18;
    ctx.fillStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.fillRect(516 + x, 210 - h, 2, h);
    ctx.fillStyle = 'rgba(251, 191, 128, 0.38)';
    ctx.fillRect(516 + x, 198 - h * 0.65, 2, h * 0.55);
  }

  // Timeline area bawah
  ctx.fillStyle = '#171920';
  ctx.fillRect(0, 250, 640, 150);
  const trackColors = ['#38bdf8', '#f59e0b', '#fb7185', '#34d399'];
  for (let t = 0; t < 4; t++) {
    const ty = 268 + t * 28;
    ctx.fillStyle = '#101218';
    ctx.fillRect(16, ty, 608, 20);
    for (let c = 0; c < 6; c++) {
      const cw = 60 + seeded(t * 17 + c) * 62;
      const cx = 24 + c * 98 + (t % 2) * 18;
      if (cx + cw > 620) continue;
      ctx.fillStyle = trackColors[t];
      ctx.globalAlpha = 0.72;
      ctx.fillRect(cx, ty + 2, cw, 16);
      ctx.globalAlpha = 1;
    }
  }

  // Playhead merah
  ctx.fillStyle = '#f43f5e';
  ctx.fillRect(306, 252, 2, 146);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Helper bentuk persegi panjang dengan sudut membulat untuk bodi & plateau iPhone 3D.
 */
function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = width * 0.5;
  const hh = height * 0.5;
  const r = Math.min(radius, hw, hh);
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Tekstur layar depan iPhone 18 Pro Max Burgundy Edition (statis showcase, non-interaktif).
 */
function createIphoneScreenTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 1088;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tidak dapat membuat context 2D untuk layar iPhone.');
  }

  // Klip sudut layar membulat agar menyatu mulus dengan bezel hitam
  ctx.fillStyle = '#060508';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  drawRoundedRectPath(ctx, 18, 18, W - 36, H - 36, 72);
  ctx.clip();

  // Wallpaper OLED Burgundy mewah
  const wp = ctx.createLinearGradient(0, 0, W, H);
  wp.addColorStop(0, '#360d1c');
  wp.addColorStop(0.38, '#17070e');
  wp.addColorStop(0.7, '#0d060a');
  wp.addColorStop(1, '#260a15');
  ctx.fillStyle = wp;
  ctx.fillRect(0, 0, W, H);

  const glowA = ctx.createRadialGradient(W * 0.72, H * 0.24, 18, W * 0.72, H * 0.24, 290);
  glowA.addColorStop(0, 'rgba(225, 65, 108, 0.36)');
  glowA.addColorStop(1, 'rgba(225, 65, 108, 0)');
  ctx.fillStyle = glowA;
  ctx.fillRect(0, 0, W, H);

  const glowB = ctx.createRadialGradient(W * 0.26, H * 0.78, 14, W * 0.26, H * 0.78, 250);
  glowB.addColorStop(0, 'rgba(148, 28, 62, 0.28)');
  glowB.addColorStop(1, 'rgba(148, 28, 62, 0)');
  ctx.fillStyle = glowB;
  ctx.fillRect(0, 0, W, H);

  // Status row: jam 14:55 + Dynamic Island + baterai 100%
  ctx.fillStyle = '#fff5f7';
  ctx.font = '600 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('14:55', 56, 68);

  // Dynamic Island
  drawRoundedRectPath(ctx, W * 0.5 - 76, 46, 152, 42, 21);
  ctx.fillStyle = '#030305';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(W * 0.5 + 50, 67, 7, 0, TAU);
  ctx.fillStyle = '#38bdf8';
  ctx.fill();

  // Baterai
  drawRoundedRectPath(ctx, W - 98, 56, 42, 22, 6);
  ctx.strokeStyle = 'rgba(255,255,255,0.88)';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  drawRoundedRectPath(ctx, W - 93, 61, 32, 12, 3);
  ctx.fillStyle = '#34d399';
  ctx.fill();

  // Header halus di layar showcase
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(254, 205, 211, 0.72)';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText('BURGUNDY EDITION · 6,9"', W * 0.5, 134);

  // Grid 6 ikon aplikasi (sesuai IPhoneShowcase3D asli)
  const apps: Array<{
    name: string;
    c0: string;
    c1: string;
    draw: (cx: number, cy: number) => void;
  }> = [
    {
      name: 'App Store',
      c0: '#38bdf8',
      c1: '#2563eb',
      draw: (cx, cy) => {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx, cy - 22);
        ctx.lineTo(cx - 20, cy + 20);
        ctx.moveTo(cx, cy - 22);
        ctx.lineTo(cx + 20, cy + 20);
        ctx.moveTo(cx - 24, cy + 8);
        ctx.lineTo(cx + 24, cy + 8);
        ctx.stroke();
      },
    },
    {
      name: 'Safari',
      c0: '#38bdf8',
      c1: '#4338ca',
      draw: (cx, cy) => {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(cx, cy, 24, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(cx + 12, cy - 12);
        ctx.lineTo(cx + 4, cy + 4);
        ctx.lineTo(cx - 12, cy + 12);
        ctx.lineTo(cx - 4, cy - 4);
        ctx.closePath();
        ctx.fill();
      },
    },
    {
      name: 'Camera',
      c0: '#3f3f46',
      c1: '#09090b',
      draw: (cx, cy) => {
        ctx.strokeStyle = '#fda4af';
        ctx.lineWidth = 4.8;
        drawRoundedRectPath(ctx, cx - 24, cy - 15, 48, 34, 8);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy + 2, 10, 0, TAU);
        ctx.stroke();
      },
    },
    {
      name: 'Notes',
      c0: '#fcd34d',
      c1: '#f59e0b',
      draw: (cx, cy) => {
        ctx.strokeStyle = '#09090b';
        ctx.lineWidth = 5.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 22, cy - 14);
        ctx.lineTo(cx + 22, cy - 14);
        ctx.moveTo(cx - 22, cy);
        ctx.lineTo(cx + 22, cy);
        ctx.moveTo(cx - 22, cy + 14);
        ctx.lineTo(cx + 8, cy + 14);
        ctx.stroke();
      },
    },
    {
      name: '3uTools',
      c0: '#2dd4bf',
      c1: '#0f172a',
      draw: (cx, cy) => {
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx, cy, 24, 0, TAU);
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = '800 22px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('3U', cx, cy + 1);
      },
    },
    {
      name: 'Settings',
      c0: '#71717a',
      c1: '#27272a',
      draw: (cx, cy) => {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(cx, cy, 11, 0, TAU);
        ctx.stroke();
        for (let a = 0; a < 8; a++) {
          const ang = (a / 8) * TAU;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * 16, cy + Math.sin(ang) * 16);
          ctx.lineTo(cx + Math.cos(ang) * 23, cy + Math.sin(ang) * 23);
          ctx.stroke();
        }
      },
    },
  ];

  const iconSize = 96;
  const colXs = [118, W * 0.5, W - 118];
  const rowYs = [248, 412];
  apps.forEach((app, idx) => {
    const cx = colXs[idx % 3];
    const cy = rowYs[Math.floor(idx / 3)];
    const ig = ctx.createLinearGradient(cx, cy - iconSize * 0.5, cx, cy + iconSize * 0.5);
    ig.addColorStop(0, app.c0);
    ig.addColorStop(1, app.c1);
    drawRoundedRectPath(ctx, cx - iconSize * 0.5, cy - iconSize * 0.5, iconSize, iconSize, 24);
    ctx.fillStyle = ig;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();
    app.draw(cx, cy);

    ctx.fillStyle = '#fff1f4';
    ctx.font = '500 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(app.name, cx, cy + iconSize * 0.5 + 12);
  });

  // Kartu spesifikasi ringkas non-interaktif di bawah grid ikon
  drawRoundedRectPath(ctx, 56, 566, W - 112, 168, 28);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 210, 222, 0.16)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#fda4af';
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.fillText('DISPLAY SHOWCASE', 84, 608);
  ctx.fillStyle = '#fff5f7';
  ctx.font = '700 24px "Outfit", system-ui, sans-serif';
  ctx.fillText('iPhone 18 Pro Max', 84, 648);
  ctx.fillStyle = 'rgba(241, 245, 249, 0.72)';
  ctx.font = '500 16px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('163,4 × 78,0 × 8,75 mm', 84, 686);

  // Dock kaca bawah
  drawRoundedRectPath(ctx, 44, H - 156, W - 88, 92, 34);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const dockColors = ['#34d399', '#38bdf8', '#fbbf24', '#fb7185'];
  dockColors.forEach((dc, i) => {
    const dx = 104 + i * 101;
    drawRoundedRectPath(ctx, dx - 28, H - 138, 56, 56, 15);
    ctx.fillStyle = dc;
    ctx.fill();
  });

  // Home indicator bar
  drawRoundedRectPath(ctx, W * 0.5 - 92, H - 44, 184, 8, 4);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
  ctx.fill();

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tekstur kaca belakang iPhone 18 Pro Max Burgundy (MagSafe ring + logo Apple crisp).
 */
function createIphoneBackTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 1088;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tidak dapat membuat context 2D untuk belakang iPhone.');
  }

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#5a1428');
  bg.addColorStop(0.55, '#3b0c1a');
  bg.addColorStop(1, '#230710');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const sheen = ctx.createRadialGradient(W * 0.72, H * 0.2, 20, W * 0.72, H * 0.2, 340);
  sheen.addColorStop(0, 'rgba(218, 48, 92, 0.36)');
  sheen.addColorStop(1, 'rgba(218, 48, 92, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  // MagSafe ring di 56% tinggi
  const cx = W * 0.5;
  const cy = H * 0.56;
  ctx.strokeStyle = 'rgba(255, 228, 230, 0.24)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 98, 0, TAU);
  ctx.stroke();

  // Alignment magnet bar kecil di bawah MagSafe ring
  drawRoundedRectPath(ctx, cx - 5, cy + 114, 10, 34, 5);
  ctx.fillStyle = 'rgba(255, 228, 230, 0.18)';
  ctx.fill();

  // Apple logo vektor tajam di tengah ring
  ctx.save();
  ctx.translate(cx - 58, cy - 60);
  ctx.scale(4.85, 4.85);
  const logoPath = new Path2D(
    'M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z'
  );
  ctx.fillStyle = 'rgba(255, 228, 230, 0.72)';
  ctx.fill(logoPath);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Model 3D penuh iPhone 18 Pro Max — Burgundy Edition untuk pedestal CH 03 (showcase 360° murni).
 */
function createIphone3DModel(
  bank: PbrTextureBank,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T,
  trackTex: <T extends THREE.Texture>(t: T) => T
): THREE.Group {
  const phone = new THREE.Group();
  phone.name = 'iphone-18-pro-max-burgundy';

  // Proporsi asli 163,4 × 78,0 × 8,75 mm
  const phoneH = 1.56;
  const phoneW = phoneH * (78.0 / 163.4); // ~0.745
  const phoneD = phoneH * (8.75 / 163.4); // ~0.084
  const cornerR = 0.126;
  const bevel = 0.012;

  // Material titanium burgundy sikat
  const frameMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#881b39',
      map: bank.brushedMetal.map,
      normalMap: bank.brushedMetal.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.24,
      metalness: 0.88,
    })
  );

  const darkRimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#2c0813',
      roughness: 0.28,
      metalness: 0.84,
    })
  );

  const plateauMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#4e1022',
      roughness: 0.32,
      metalness: 0.62,
    })
  );

  const bezelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#060508',
      roughness: 0.16,
      metalness: 0.5,
    })
  );

  const screenTex = trackTex(createIphoneScreenTexture());
  screenTex.anisotropy = bank.maxAnisotropy;
  const screenMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: screenTex,
      emissiveMap: screenTex,
      emissive: new THREE.Color('#fff2f5'),
      emissiveIntensity: 0.62,
      roughness: 0.12,
      metalness: 0.22,
    })
  );

  const backTex = trackTex(createIphoneBackTexture());
  backTex.anisotropy = bank.maxAnisotropy;
  const backGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: backTex,
      roughness: 0.36,
      metalness: 0.32,
    })
  );

  // Bodi utama extruded membulat
  const bodyShape = createRoundedRectShape(phoneW - bevel * 2, phoneH - bevel * 2, cornerR - bevel);
  const bodyGeo = trackGeo(
    new THREE.ExtrudeGeometry(bodyShape, {
      depth: phoneD,
      bevelEnabled: true,
      bevelSegments: 4,
      steps: 1,
      bevelSize: bevel,
      bevelThickness: bevel,
      curveSegments: 16,
    })
  );
  bodyGeo.translate(0, 0, -phoneD * 0.5);
  const bodyMesh = new THREE.Mesh(bodyGeo, frameMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  phone.add(bodyMesh);

  const frontZ = phoneD * 0.5 + bevel;
  const backZ = -(phoneD * 0.5 + bevel);

  // Bezel hitam depan membulat tipis
  const bezelGeo = trackGeo(
    new THREE.ShapeGeometry(createRoundedRectShape(phoneW - 0.022, phoneH - 0.022, cornerR - 0.012), 18)
  );
  const bezelMesh = new THREE.Mesh(bezelGeo, bezelMat);
  bezelMesh.position.z = frontZ + 0.002;
  phone.add(bezelMesh);

  // Layar depan membulat dengan UV ter-normalisasi [0..1]
  const scrW = phoneW - 0.044;
  const scrH = phoneH - 0.044;
  const scrGeo = trackGeo(
    new THREE.ShapeGeometry(createRoundedRectShape(scrW, scrH, cornerR - 0.022), 18)
  );
  const scrUv = scrGeo.attributes.uv as THREE.BufferAttribute;
  const scrPos = scrGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < scrPos.count; i++) {
    scrUv.setXY(i, scrPos.getX(i) / scrW + 0.5, scrPos.getY(i) / scrH + 0.5);
  }
  scrUv.needsUpdate = true;
  const screenMesh = new THREE.Mesh(scrGeo, screenMat);
  screenMesh.position.z = frontZ + 0.004;
  phone.add(screenMesh);

  // Panel kaca belakang membulat dengan UV ter-normalisasi [0..1]
  const bkW = phoneW - 0.02;
  const bkH = phoneH - 0.02;
  const bkGeo = trackGeo(
    new THREE.ShapeGeometry(createRoundedRectShape(bkW, bkH, cornerR - 0.01), 18)
  );
  const bkUv = bkGeo.attributes.uv as THREE.BufferAttribute;
  const bkPos = bkGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bkPos.count; i++) {
    bkUv.setXY(i, bkPos.getX(i) / bkW + 0.5, bkPos.getY(i) / bkH + 0.5);
  }
  bkUv.needsUpdate = true;
  const backMesh = new THREE.Mesh(bkGeo, backGlassMat);
  backMesh.position.z = backZ - 0.003;
  backMesh.rotation.y = Math.PI;
  phone.add(backMesh);

  // Camera Plateau belakang (triple lens + flash + mic + LiDAR sesuai desain asli)
  const platW = phoneW - 0.095;
  const platH = 0.39;
  const platD = 0.026;
  const platY = phoneH * 0.5 - 0.068 - platH * 0.5;
  const platShape = createRoundedRectShape(platW, platH, 0.088);
  const platGeo = trackGeo(
    new THREE.ExtrudeGeometry(platShape, {
      depth: platD,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelSize: 0.008,
      bevelThickness: 0.008,
      curveSegments: 14,
    })
  );
  const plateau = new THREE.Mesh(platGeo, plateauMat);
  plateau.position.set(0, platY, backZ - platD - 0.002);
  plateau.castShadow = true;
  phone.add(plateau);

  // 3 Lensa Pro Array di sisi kiri plateau (dilihat dari belakang, -Z menghadap -X kanan lokal)
  const lensZ = backZ - platD - 0.014;
  const lensRingGeo = trackGeo(new THREE.CylinderGeometry(0.066, 0.072, 0.024, 28));
  lensRingGeo.rotateX(Math.PI / 2);
  const lensGlassGeo = trackGeo(new THREE.CircleGeometry(0.056, 26));
  const lensPupilGeo = trackGeo(new THREE.CircleGeometry(0.022, 20));
  const lensGlassMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#05060b', roughness: 0.08, metalness: 0.9 })
  );
  const lensPupilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1e3a8a',
      emissive: new THREE.Color('#1d4ed8'),
      emissiveIntensity: 0.32,
      roughness: 0.12,
      metalness: 0.85,
    })
  );

  // Dilihat dari belakang (rotY = 180°), sisi kiri viewer adalah +X lokal!
  const lensCoords: Array<[number, number]> = [
    [0.19, platY + 0.095], // top-left (rear view)
    [0.19, platY - 0.095], // bottom-left (rear view)
    [0.03, platY], // middle-right (rear view)
  ];
  lensCoords.forEach(([lx, ly]) => {
    const ring = new THREE.Mesh(lensRingGeo, darkRimMat);
    ring.position.set(lx, ly, lensZ);
    const glass = new THREE.Mesh(lensGlassGeo, lensGlassMat);
    glass.position.set(lx, ly, lensZ - 0.013);
    glass.rotation.y = Math.PI;
    const pupil = new THREE.Mesh(lensPupilGeo, lensPupilMat);
    pupil.position.set(lx, ly, lensZ - 0.015);
    pupil.rotation.y = Math.PI;
    phone.add(ring, glass, pupil);
  });

  // Flash True Tone, Mic & LiDAR di kolom kanan plateau (rear view -> -X lokal)
  const rightColX = -0.205;
  const flash = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.028, 20)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: '#fef3c7',
        emissive: new THREE.Color('#fde047'),
        emissiveIntensity: 0.45,
        roughness: 0.2,
      })
    )
  );
  flash.position.set(rightColX, platY + 0.105, lensZ + 0.002);
  flash.rotation.y = Math.PI;

  const mic = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.011, 14)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#09090b', roughness: 0.4 }))
  );
  mic.position.set(rightColX, platY, lensZ + 0.002);
  mic.rotation.y = Math.PI;

  const lidar = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.028, 20)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#09090b', roughness: 0.14, metalness: 0.8 }))
  );
  lidar.position.set(rightColX, platY - 0.105, lensZ + 0.002);
  lidar.rotation.y = Math.PI;
  phone.add(flash, mic, lidar);

  // Tombol fisik samping frame
  const addSideBtn = (x: number, y: number, h: number) => {
    const btn = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.014, h, 0.026)), frameMat);
    btn.position.set(x, y, 0);
    phone.add(btn);
  };
  addSideBtn(-phoneW * 0.5 - 0.005, 0.36, 0.085); // Action button
  addSideBtn(-phoneW * 0.5 - 0.005, 0.2, 0.13); // Volume up
  addSideBtn(-phoneW * 0.5 - 0.005, 0.04, 0.13); // Volume down
  addSideBtn(phoneW * 0.5 + 0.005, 0.24, 0.185); // Power button
  addSideBtn(phoneW * 0.5 + 0.004, -0.22, 0.14); // Camera Control

  // Port USB-C di tepi bawah
  const port = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.095, 0.008, 0.032)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#09090b', roughness: 0.6 }))
  );
  port.position.set(0, -phoneH * 0.5 - 0.001, 0);
  phone.add(port);

  return phone;
}

/**
 * Tanaman pot prosedural sederhana yang rapi (daun melengkung berlapis, nol kotak kaku).
 */
function createPottedPlant(
  potMat: THREE.Material,
  soilMat: THREE.Material,
  leafMat: THREE.Material,
  scale: number,
  seed: number,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.1, 0.24, 16)), potMat);
  pot.position.y = 0.12;
  g.add(pot);

  const soil = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.125, 0.125, 0.03, 14)), soilMat);
  soil.position.y = 0.23;
  g.add(soil);

  const stemGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.012, 0.34, 6));
  const leafGeo = trackGeo(new THREE.PlaneGeometry(0.14, 0.24, 2, 4));
  const lp = leafGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < lp.count; i++) {
    const x = lp.getX(i);
    const y = lp.getY(i);
    const ny = (y + 0.12) / 0.24;
    const widthScale = Math.sin(Math.pow(Math.max(0, Math.min(1, ny)), 0.7) * Math.PI);
    lp.setXYZ(i, x * widthScale * 1.15, y, Math.sin(ny * Math.PI) * 0.038 - ny * ny * 0.055);
  }
  lp.needsUpdate = true;
  leafGeo.computeVertexNormals();

  const count = 7;
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * TAU + seeded(seed + i * 7) * 0.4;
    const tilt = 0.38 + seeded(seed + i * 13) * 0.42;
    const branch = new THREE.Group();
    branch.position.y = 0.23;
    branch.rotation.set(0, ang, 0);

    const stem = new THREE.Mesh(stemGeo, leafMat);
    stem.position.set(0.03, 0.14, 0);
    stem.rotation.z = -tilt * 0.72;
    branch.add(stem);

    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.position.set(0.09 + tilt * 0.06, 0.28 + (i % 3) * 0.05, 0);
    leaf.rotation.set(0.45, Math.PI * 0.5, -tilt * 0.45);
    branch.add(leaf);

    g.add(branch);
  }

  g.scale.setScalar(scale);
  return g;
}

export function createWarmCozyWorlds(bank: PbrTextureBank): WarmCozyWorldsHandle {
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const extraTex: THREE.Texture[] = [];
  let disposed = false;

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    extraTex.push(t);
    return t;
  };

  // Offsets terpisah sangat jauh agar cahaya & clipping 100% terisolasi
  const bedroomOffset = new THREE.Vector3(160, 0, 0);
  const atelierOffset = new THREE.Vector3(320, 0, 0);
  const cafeOffset = new THREE.Vector3(480, 0, 0);

  // Material bersama interior
  const oakFloorMaps = bank.repeatMaps(bank.oakWood, 4, 3.5);
  const oakFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#d2b494',
      map: oakFloorMaps.map,
      normalMap: oakFloorMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: oakFloorMaps.roughnessMap,
      roughness: 0.72,
      metalness: 0.04,
    })
  );

  const oakTableMaps = bank.repeatMaps(bank.oakWood, 2.2, 1.2);
  const oakTableMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#dfb992',
      map: oakTableMaps.map,
      normalMap: oakTableMaps.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: oakTableMaps.roughnessMap,
      roughness: 0.56,
      metalness: 0.05,
    })
  );

  const walnutMaps = bank.repeatMaps(bank.walnutWood, 2.0, 1.5);
  const walnutMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#8f725b',
      map: walnutMaps.map,
      normalMap: walnutMaps.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughnessMap: walnutMaps.roughnessMap,
      roughness: 0.46,
      metalness: 0.06,
    })
  );

  const plasterMaps = bank.repeatMaps(bank.warmPlaster, 3.0, 1.6);
  const plasterMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#a89a8c',
      map: plasterMaps.map,
      normalMap: plasterMaps.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: plasterMaps.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
    })
  );

  const slatMaps = bank.repeatMaps(bank.acousticSlat, 3.2, 1.6);
  const slatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#b89476',
      map: slatMaps.map,
      normalMap: slatMaps.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: slatMaps.roughnessMap,
      roughness: 0.76,
      metalness: 0.04,
    })
  );

  const rugMaps = bank.repeatMaps(bank.fabricRug, 4.0, 3.0);
  const rugMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#8a8279',
      map: rugMaps.map,
      normalMap: rugMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: rugMaps.roughnessMap,
      roughness: 0.96,
      metalness: 0.0,
    })
  );

  const matteBlackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#1b1d22',
      roughness: 0.48,
      metalness: 0.62,
    })
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#d6b274',
      map: bank.brushedMetal.map,
      normalMap: bank.brushedMetal.normalMap,
      roughness: 0.3,
      metalness: 0.9,
    })
  );

  const alumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#cfd5de',
      map: bank.brushedMetal.map,
      normalMap: bank.brushedMetal.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: bank.brushedMetal.roughnessMap,
      roughness: 0.28,
      metalness: 0.88,
    })
  );

  const ceramicCreamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e5ddd2',
      roughness: 0.32,
      metalness: 0.04,
    })
  );

  const soilMat = trackMat(new THREE.MeshStandardMaterial({ color: '#3b2e26', roughness: 0.98 }));
  const leafMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#3f6e52',
      roughness: 0.62,
      side: THREE.DoubleSide,
    })
  );

  const warmStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffebd0',
      emissive: new THREE.Color('#ffaf5c'),
      emissiveIntensity: 1.9,
      roughness: 0.3,
    })
  );

  const softBulbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fff4e0',
      emissive: new THREE.Color('#ffbd72'),
      emissiveIntensity: 2.3,
      roughness: 0.2,
    })
  );

  const windowGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#9db8d4',
      transparent: true,
      opacity: 0.14,
      roughness: 0.1,
      metalness: 0.35,
      depthWrite: false,
    })
  );

  // Partikel bokeh/debu hangat lembut (dipakai ulang di kamar & kafe)
  const createWarmMotes = (
    count: number,
    bx: number,
    by: number,
    bz: number,
    ox: number,
    oy: number,
    oz: number
  ) => {
    const g = trackGeo(new THREE.BufferGeometry());
    const pos = new Float32Array(count * 3);
    const base = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const x = ox + (seeded(i + 11) - 0.5) * bx;
      const y = oy + (seeded(i + 29) - 0.5) * by;
      const z = oz + (seeded(i + 47) - 0.5) * bz;
      pos[i * 3] = base[i * 3] = x;
      pos[i * 3 + 1] = base[i * 3 + 1] = y;
      pos[i * 3 + 2] = base[i * 3 + 2] = z;
      seeds[i] = seeded(i + 67);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = trackMat(
      new THREE.PointsMaterial({
        map: bank.utility.softGlow,
        color: '#ffd49e',
        size: 0.085,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const pts = new THREE.Points(g, m);
    return { pts, base, seeds, count };
  };

  // =========================================================================
  // 1. CH 02 — DIMENSI RUMAH (WARM COZY MALAM TERBAIK · 2 POV + MONITOR PORTAL)
  // =========================================================================
  const bedGroup = new THREE.Group();
  bedGroup.name = 'world-bedroom-warm-cozy';
  bedGroup.position.copy(bedroomOffset);

  // Pencahayaan hangat intim berlayer (tanpa overexpose putih)
  const bedHemi = new THREE.HemisphereLight('#5c6f8e', '#3a2415', 0.42);
  bedGroup.add(bedHemi);

  // Cahaya dingin tipis dari jendela kota malam di kiri (kontras cinematic warm vs cool!)
  const bedMoonFill = new THREE.DirectionalLight('#6b95c4', 0.68);
  bedMoonFill.position.set(-6.0, 3.2, -1.0);
  bedGroup.add(bedMoonFill);

  // Cahaya utama hangat di atas setup meja
  const bedDeskKey = new THREE.PointLight('#ffbc70', 16.5, 11.5, 2.0);
  bedDeskKey.position.set(-0.65, 2.15, -2.55);
  bedDeskKey.castShadow = true;
  bedDeskKey.shadow.mapSize.set(1024, 1024);
  bedDeskKey.shadow.bias = -0.001;
  bedGroup.add(bedDeskKey);

  // Glow bias light lembut dari belakang monitor ke panel bilah kayu
  const bedBiasGlow = new THREE.PointLight('#ff9b48', 7.2, 6.2, 2.0);
  bedBiasGlow.position.set(-0.32, 1.48, -3.72);
  bedGroup.add(bedBiasGlow);

  // Spotlight dinding galeri sertifikat (POV 2)
  const bedGalleryLight = new THREE.SpotLight('#ffd8a8', 26, 9.5, Math.PI * 0.36, 0.65, 1.8);
  bedGalleryLight.position.set(2.35, 3.55, -0.45);
  bedGalleryLight.target.position.set(4.96, 1.72, -0.45);
  bedGroup.add(bedGalleryLight, bedGalleryLight.target);

  // Lampu lantai sudut jendela hangat
  const bedCornerLamp = new THREE.PointLight('#ffaa5b', 8.5, 8.0, 2.0);
  bedCornerLamp.position.set(-4.05, 1.65, -2.95);
  bedGroup.add(bedCornerLamp);

  // Shell Ruangan (10.4 × 3.85 × 8.8)
  const bedFloor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(10.6, 9.0)), oakFloorMat);
  bedFloor.rotation.x = -Math.PI / 2;
  bedFloor.receiveShadow = true;
  bedGroup.add(bedFloor);

  const bedCeilMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#3b3533', roughness: 0.96, metalness: 0.0 })
  );
  const bedCeiling = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(10.6, 9.0)), bedCeilMat);
  bedCeiling.rotation.x = Math.PI / 2;
  bedCeiling.position.y = 3.85;
  bedGroup.add(bedCeiling);

  // Dinding belakang (z = -4.4)
  const bedBackWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(10.6, 3.9)), plasterMat);
  bedBackWall.position.set(0, 1.95, -4.4);
  bedBackWall.receiveShadow = true;
  bedGroup.add(bedBackWall);

  // Panel Bilah Kayu Akustik hero di belakang meja setup
  const bedSlatPanel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.1, 3.72, 0.08)), slatMat);
  bedSlatPanel.position.set(-0.25, 1.88, -4.34);
  bedSlatPanel.receiveShadow = true;
  bedGroup.add(bedSlatPanel);

  // LED Cove strip hangat vertikal di tepi kanan-kiri panel kayu
  for (const sx of [-2.82, 2.32]) {
    const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.035, 3.55, 0.03)), warmStripMat);
    strip.position.set(sx, 1.88, -4.31);
    bedGroup.add(strip);
  }
  const topCove = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.18, 0.035, 0.03)), warmStripMat);
  topCove.position.set(-0.25, 3.66, -4.31);
  bedGroup.add(topCove);

  // Dinding kanan (x = +5.15, Gallery Wall 6 Sertifikat!)
  const bedRightWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(9.0, 3.9)), plasterMat);
  bedRightWall.rotation.y = -Math.PI / 2;
  bedRightWall.position.set(5.15, 1.95, 0);
  bedRightWall.receiveShadow = true;
  bedGroup.add(bedRightWall);

  // Dinding depan belakang kamera (z = +4.4)
  const bedFrontWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(10.6, 3.9)), plasterMat);
  bedFrontWall.rotation.y = Math.PI;
  bedFrontWall.position.set(0, 1.95, 4.4);
  bedGroup.add(bedFrontWall);

  // Dinding kiri (x = -5.15) dengan bukaan Jendela Kota Malam besar
  const bedLeftBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 3.9, 1.95)), plasterMat);
  bedLeftBack.position.set(-5.15, 1.95, -3.45);
  bedGroup.add(bedLeftBack);
  const bedLeftFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 3.9, 3.25)), plasterMat);
  bedLeftFront.position.set(-5.15, 1.95, 2.8);
  bedGroup.add(bedLeftFront);
  const bedLeftLow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.88, 3.85)), plasterMat);
  bedLeftLow.position.set(-5.15, 0.44, -0.62);
  bedGroup.add(bedLeftLow);
  const bedLeftTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.72, 3.85)), plasterMat);
  bedLeftTop.position.set(-5.15, 3.52, -0.62);
  bedGroup.add(bedLeftTop);

  // Backdrop pemandangan malam di luar jendela
  const cityMat = trackMat(
    new THREE.MeshBasicMaterial({ map: bank.utility.cityNight, color: '#dce6f2' })
  );
  const bedCityView = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.4, 3.1)), cityMat);
  bedCityView.rotation.y = Math.PI / 2;
  bedCityView.position.set(-5.58, 2.02, -0.62);
  bedGroup.add(bedCityView);

  // Mullion jendela + kaca tipis + tirai kain kiri-kanan
  const bedGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.68, 2.34)), windowGlassMat);
  bedGlass.rotation.y = Math.PI / 2;
  bedGlass.position.set(-5.08, 2.02, -0.62);
  bedGroup.add(bedGlass);
  const winMidBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 2.36, 0.06)), matteBlackMat);
  winMidBar.position.set(-5.06, 2.02, -0.62);
  bedGroup.add(winMidBar);
  const winSill = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.06, 3.86)), walnutMat);
  winSill.position.set(-4.98, 0.88, -0.62);
  bedGroup.add(winSill);

  const curtainMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#5c524b', roughness: 0.96, side: THREE.DoubleSide })
  );
  for (const cz of [-2.42, 1.18]) {
    const curtain = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.16, 0.22, 3.45, 10, 1, true)), curtainMat);
    curtain.position.set(-4.88, 1.82, cz);
    curtain.scale.set(0.55, 1.0, 1.75);
    bedGroup.add(curtain);
  }

  // Baseboard kayu walnut keliling ruangan
  const backBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.35, 0.14, 0.06)), walnutMat);
  backBase.position.set(0, 0.07, -4.36);
  const rightBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 0.14, 8.85)), walnutMat);
  rightBase.position.set(5.12, 0.07, 0);
  bedGroup.add(backBase, rightBase);

  // Karpet tenun hangat di bawah area meja & kursi
  const bedRug = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.1, 0.025, 2.85)), rugMat);
  bedRug.position.set(-0.35, 0.013, -2.05);
  bedRug.receiveShadow = true;
  bedGroup.add(bedRug);

  // --- Rak Buku Dinding Floating di atas meja setup ---
  const shelf = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.65, 0.055, 0.34)), walnutMat);
  shelf.position.set(-0.32, 2.48, -4.16);
  shelf.castShadow = true;
  bedGroup.add(shelf);
  const shelfLed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.45, 0.015, 0.03)), warmStripMat);
  shelfLed.position.set(-0.32, 2.445, -4.22);
  bedGroup.add(shelfLed);

  const bookColors = ['#6b333c', '#3c4d5e', '#7c654d', '#2d3a35', '#9c8b78', '#4b3b4c'];
  for (let i = 0; i < 8; i++) {
    const bh = 0.24 + seeded(i + 81) * 0.1;
    const bw = 0.042 + seeded(i + 91) * 0.025;
    const book = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(bw, bh, 0.2)),
      trackMat(new THREE.MeshStandardMaterial({ color: bookColors[i % bookColors.length], roughness: 0.78 }))
    );
    book.position.set(-1.32 + i * 0.068, 2.508 + bh * 0.5, -4.15);
    if (i === 7) book.rotation.z = -0.22;
    bedGroup.add(book);
  }
  const shelfPlant = createPottedPlant(ceramicCreamMat, soilMat, leafMat, 0.65, 19, trackGeo);
  shelfPlant.position.set(0.68, 2.51, -4.15);
  bedGroup.add(shelfPlant);

  // Kamera retro hiasan kecil di rak
  const camBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.12, 0.09)), matteBlackMat);
  camBody.position.set(0.14, 2.568, -4.15);
  const camLens = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.048, 0.09, 14)), alumMat);
  camLens.rotation.x = Math.PI / 2;
  camLens.position.set(0.14, 2.568, -4.08);
  bedGroup.add(camBody, camLens);

  // --- MEJA SETUP GAMING / EDITING WARM COZY (X: -1.75 .. +1.25, top y = 0.82) ---
  const deskGroup = new THREE.Group();
  const deskTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.0, 0.075, 0.88)), oakTableMat);
  deskTop.position.set(-0.25, 0.782, -3.12);
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  deskGroup.add(deskTop);

  // Kaki besi matte hitam ramping
  for (const lx of [-1.6, 1.1]) {
    const legCol = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.74, 0.085)), matteBlackMat);
    legCol.position.set(lx, 0.37, -3.12);
    const legFoot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.04, 0.74)), matteBlackMat);
    legFoot.position.set(lx, 0.02, -3.12);
    deskGroup.add(legCol, legFoot);
  }
  const deskCrossbar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.65, 0.05, 0.06)), matteBlackMat);
  deskCrossbar.position.set(-0.25, 0.68, -3.44);
  deskGroup.add(deskCrossbar);

  // Deskmat + Keyboard mekanik backlit + Mouse + Mug Kopi
  const deskMatMesh = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.06, 0.008, 0.44)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: bank.utility.deskMat,
        roughness: 0.92,
        metalness: 0.04,
      })
    )
  );
  deskMatMesh.position.set(-0.24, 0.824, -2.92);
  deskGroup.add(deskMatMesh);

  const kbBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.024, 0.17)), matteBlackMat);
  kbBody.position.set(-0.34, 0.838, -2.93);
  kbBody.rotation.x = 0.06;
  const kbTop = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.44, 0.155)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: bank.utility.keyboard,
        emissiveMap: bank.utility.keyboard,
        emissive: new THREE.Color('#ffaf60'),
        emissiveIntensity: 0.45,
        roughness: 0.58,
      })
    )
  );
  kbTop.rotation.x = -Math.PI / 2 + 0.06;
  kbTop.position.set(-0.34, 0.852, -2.93);
  deskGroup.add(kbBody, kbTop);

  const mouseMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.042, 14, 10)), matteBlackMat);
  mouseMesh.position.set(0.08, 0.838, -2.92);
  mouseMesh.scale.set(0.75, 0.45, 1.25);
  deskGroup.add(mouseMesh);

  const mugBody = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.045, 0.042, 0.096, 16)), ceramicCreamMat);
  mugBody.position.set(-0.94, 0.868, -2.86);
  const mugHandle = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.028, 0.006, 8, 16, Math.PI)), ceramicCreamMat);
  mugHandle.rotation.z = -Math.PI / 2;
  mugHandle.position.set(-0.98, 0.868, -2.86);
  deskGroup.add(mugBody, mugHandle);

  // Lampu meja arsitek kiri hangat
  const lampBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.09, 0.1, 0.026, 18)), matteBlackMat);
  lampBase.position.set(-1.52, 0.833, -2.90);
  const lampArm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.56, 8)), brassMat);
  lampArm.position.set(-1.49, 1.1, -2.92);
  lampArm.rotation.z = -0.18;
  const lampShade = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.11, 0.13, 18, 1, true)), matteBlackMat);
  lampShade.position.set(-1.38, 1.36, -2.92);
  lampShade.rotation.z = -0.45;
  const lampBulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.042, 12, 10)), softBulbMat);
  lampBulb.position.set(-1.35, 1.32, -2.92);
  deskGroup.add(lampBase, lampArm, lampShade, lampBulb);

  // Sepasang speaker monitor studio kiri & kanan (presisi tanpa menabrak monitor!)
  const spkMat = trackMat(new THREE.MeshStandardMaterial({ color: '#202127', roughness: 0.62 }));
  [-1.24, 0.62].forEach((sx) => {
    const cab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.27, 0.2)), spkMat);
    cab.position.set(sx, 0.955, -3.34);
    cab.rotation.y = sx < 0 ? 0.18 : -0.18;
    const woofer = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.052, 0.008, 8, 20)), brassMat);
    woofer.position.set(0, -0.045, 0.102);
    const tweeter = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.02, 14)), alumMat);
    tweeter.position.set(0, 0.068, 0.103);
    cab.add(woofer, tweeter);
    deskGroup.add(cab);
  });

  // --- HERO MONITOR PC (PORTAL CH 02 -> CH 03) ---
  const monitorStandBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.02, 0.22)), matteBlackMat);
  monitorStandBase.position.set(-0.32, 0.83, -3.44);
  const monitorArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.52, 0.055)), matteBlackMat);
  monitorArm.position.set(-0.32, 1.09, -3.45);
  const monitorChassis = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.44, 0.84, 0.042)), matteBlackMat);
  monitorChassis.position.set(-0.32, 1.33, -3.30);
  monitorChassis.castShadow = true;
  deskGroup.add(monitorStandBase, monitorArm, monitorChassis);

  // Layar Portal 16:9 menghadap tepat ke +Z
  const monW = 1.36;
  const monH = 0.765;
  const monFallbackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: bank.utility.pcWallpaper,
      emissiveMap: bank.utility.pcWallpaper,
      emissive: new THREE.Color('#fff1e0'),
      emissiveIntensity: 0.72,
      roughness: 0.12,
      metalness: 0.08,
    })
  );
  const monitorScreenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(monW, monH)), monFallbackMat);
  monitorScreenMesh.name = 'bedroom-monitor-portal';
  monitorScreenMesh.position.set(-0.32, 1.33, -3.276);
  deskGroup.add(monitorScreenMesh);

  // --- PC Mid-Tower Tempered Glass (Amber Cozy Glow — bukan RGB pelangi!) ---
  const pcGroup = new THREE.Group();
  pcGroup.position.set(0.96, 1.07, -3.14);
  const pcFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.5, 0.48)), matteBlackMat);
  pcFrame.castShadow = true;
  pcGroup.add(pcFrame);

  const pcGlassSide = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.42, 0.42)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: '#221c1d',
        transparent: true,
        opacity: 0.46,
        roughness: 0.08,
        metalness: 0.65,
      })
    )
  );
  pcGlassSide.rotation.y = -Math.PI / 2;
  pcGlassSide.position.set(-0.122, 0.01, 0);
  pcGroup.add(pcGlassSide);

  // Strip GPU & ring cooler hangat di dalam sisi kaca
  const gpuBar = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.03, 0.025, 0.28)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffb066',
        emissive: new THREE.Color('#ff8c42'),
        emissiveIntensity: 2.0,
      })
    )
  );
  gpuBar.position.set(-0.102, -0.04, 0.02);
  pcGroup.add(gpuBar);

  const pcFans: THREE.Mesh[] = [];
  const fanRingGeo = trackGeo(new THREE.TorusGeometry(0.056, 0.008, 8, 22));
  const fanGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffbe7d',
      emissive: new THREE.Color('#ff944c'),
      emissiveIntensity: 1.75,
    })
  );
  // 2 kipas depan + 1 ring CPU cooler
  [
    { x: 0, y: 0.09, z: 0.242, ry: 0 },
    { x: 0, y: -0.08, z: 0.242, ry: 0 },
    { x: -0.106, y: 0.09, z: -0.04, ry: -Math.PI / 2 },
  ].forEach((f) => {
    const ring = new THREE.Mesh(fanRingGeo, fanGlowMat);
    ring.position.set(f.x, f.y, f.z);
    ring.rotation.y = f.ry;
    pcGroup.add(ring);
    pcFans.push(ring);
  });
  deskGroup.add(pcGroup);
  bedGroup.add(deskGroup);

  // Kursi Kerja Ergonomis Minimalis
  const chairMat = trackMat(new THREE.MeshStandardMaterial({ color: '#383230', roughness: 0.88 }));
  const chairGroup = new THREE.Group();
  chairGroup.position.set(-0.48, 0, -2.02);
  chairGroup.rotation.y = 0.42;
  const chSeat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.56, 0.09, 0.52)), chairMat);
  chSeat.position.y = 0.48;
  const chBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.5, 0.58, 0.08)), chairMat);
  chBack.position.set(0, 0.82, 0.24);
  chBack.rotation.x = 0.12;
  const chStem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.035, 0.035, 0.38, 10)), matteBlackMat);
  chStem.position.y = 0.26;
  const chBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.34, 0.05, 5)), matteBlackMat);
  chBase.position.y = 0.06;
  chairGroup.add(chSeat, chBack, chStem, chBase);
  bedGroup.add(chairGroup);

  // Lampu Lantai Globe Kaca Hangat di sudut kiri-jendela
  const flStem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.022, 1.55, 10)), brassMat);
  flStem.position.set(-4.08, 0.78, -2.98);
  const flBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.2, 0.04, 18)), matteBlackMat);
  flBase.position.set(-4.08, 0.02, -2.98);
  const flGlobe = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 18, 14)), softBulbMat);
  flGlobe.position.set(-4.08, 1.62, -2.98);
  bedGroup.add(flStem, flBase, flGlobe);

  const cornerPlant = createPottedPlant(ceramicCreamMat, soilMat, leafMat, 1.65, 55, trackGeo);
  cornerPlant.position.set(-3.45, 0, -3.55);
  bedGroup.add(cornerPlant);

  // Sudut Tempat Tidur Rendah (Daybed cozy di sisi kiri-belakang POV)
  const bedFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 0.24, 2.35)), walnutMat);
  bedFrame.position.set(-3.92, 0.12, 1.45);
  const mattress = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.66, 0.22, 2.26)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#ddd4c8', roughness: 0.96 }))
  );
  mattress.position.set(-3.92, 0.34, 1.45);
  const throwBlanket = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.68, 0.24, 1.05)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#6b5e54', roughness: 0.96 }))
  );
  throwBlanket.position.set(-3.92, 0.35, 2.02);
  bedGroup.add(bedFrame, mattress, throwBlanket);

  // --- GALLERY WALL 6 SERTIFIKAT ASLI (POV 2 · Dinding Kanan x = +5.15) ---
  const loader = new THREE.TextureLoader();
  const certFrameMat = walnutMat;
  const certMatBoardMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#ece6dc', roughness: 0.92 })
  );

  const certItems = portfolioData.certificates.items.slice(0, 6);
  const galleryCenterZ = -0.45;
  const colSpacingZ = 1.68;
  const rowSpacingY = 1.04;
  const frameW = 1.28;
  const frameH = 0.88;

  // Track rail & 2 lampu sorot kuningan di langit-langit menghadap dinding galeri
  const trackRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.06, 4.4)), matteBlackMat);
  trackRail.position.set(3.4, 3.74, galleryCenterZ);
  bedGroup.add(trackRail);
  [-1.55, 0.65].forEach((tz) => {
    const spotCan = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.075, 0.2, 12)), brassMat);
    spotCan.position.set(3.4, 3.62, tz);
    spotCan.rotation.z = 0.68;
    bedGroup.add(spotCan);
  });

  // Credenza rendah di bawah dinding sertifikat
  const credenza = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.54, 0.56, 3.9)), walnutMat);
  credenza.position.set(4.84, 0.28, galleryCenterZ);
  credenza.castShadow = true;
  credenza.receiveShadow = true;
  bedGroup.add(credenza);

  const credLampBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.07, 0.08, 0.14, 14)), brassMat);
  credLampBase.position.set(4.82, 0.63, -2.05);
  const credLampShade = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.18, 16)), softBulbMat);
  credLampShade.position.set(4.82, 0.78, -2.05);
  bedGroup.add(credLampBase, credLampShade);

  const credPlant = createPottedPlant(ceramicCreamMat, soilMat, leafMat, 0.95, 77, trackGeo);
  credPlant.position.set(4.82, 0.56, 1.15);
  bedGroup.add(credPlant);

  certItems.forEach((item, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3); // 0 = atas, 1 = bawah
    const fz = galleryCenterZ + (col - 1) * colSpacingZ;
    const fy = row === 0 ? 2.34 : 2.34 - rowSpacingY;

    const frameGroup = new THREE.Group();
    frameGroup.position.set(5.1, fy, fz);
    frameGroup.rotation.y = -Math.PI / 2;

    const outer = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(frameW, frameH, 0.055)), certFrameMat);
    outer.castShadow = true;
    frameGroup.add(outer);

    const matBoard = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(frameW - 0.1, frameH - 0.1)), certMatBoardMat);
    matBoard.position.z = 0.03;
    frameGroup.add(matBoard);

    const placeholderTex = trackTex(createCertFrameLabelTexture(idx, item.title, item.badge));
    const artMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: placeholderTex,
        roughness: 0.42,
        metalness: 0.04,
      })
    );
    const artPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(frameW - 0.22, frameH - 0.22)), artMat);
    artPlane.position.z = 0.034;
    frameGroup.add(artPlane);

    // Muat sertifikat asli secara async dengan aman (spasi URL di-encode)
    loader.load(
      encodeURI(item.image),
      (loadedTex) => {
        if (disposed) {
          loadedTex.dispose();
          return;
        }
        loadedTex.colorSpace = THREE.SRGBColorSpace;
        loadedTex.anisotropy = bank.maxAnisotropy;
        loadedTex.needsUpdate = true;
        extraTex.push(loadedTex);
        artMat.map = loadedTex;
        artMat.needsUpdate = true;
      },
      undefined,
      () => {
        // Fallback label kartu tetap aktif bila path gagal
      }
    );

    bedGroup.add(frameGroup);
  });

  // Label plakat kecil di atas dinding galeri
  const galleryPlateTex = trackTex(
    createTextPlateTexture({
      text: 'KREDENSIAL & SERTIFIKAT',
      subtext: '6 VERIFIED SIGNALS · IT · UI/UX · CYBER',
      width: 640,
      height: 120,
      bgColor: 'rgba(24, 19, 18, 0.85)',
      borderColor: 'rgba(214, 178, 116, 0.36)',
      textColor: '#f8f2e8',
      subtextColor: 'rgba(244, 212, 168, 0.78)',
      accentColor: '#f59e0b',
      fontSize: 28,
      subFontSize: 15,
    })
  );
  const galleryPlate = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.75, 0.34)),
    trackMat(new THREE.MeshStandardMaterial({ map: galleryPlateTex, roughness: 0.5 }))
  );
  galleryPlate.rotation.y = -Math.PI / 2;
  galleryPlate.position.set(5.11, 3.04, galleryCenterZ);
  bedGroup.add(galleryPlate);

  const bedMotes = createWarmMotes(48, 7.6, 2.8, 5.2, 0.2, 1.85, -1.2);
  bedGroup.add(bedMotes.pts);

  // =========================================================================
  // 2. CH 03 — STUDIO PRODUKSI HP (CLEANROOM ATELIER + PEDESTAL 360°)
  // =========================================================================
  const atelierGroup = new THREE.Group();
  atelierGroup.name = 'world-atelier-mobile';
  atelierGroup.position.copy(atelierOffset);

  const atHemi = new THREE.HemisphereLight('#c4d2e2', '#1d2430', 0.92);
  atelierGroup.add(atHemi);

  const atKey = new THREE.SpotLight('#fff8f0', 42, 18, Math.PI * 0.34, 0.6, 1.5);
  atKey.position.set(0.72, 4.75, -0.45);
  atKey.target.position.set(0.72, 1.25, -2.2);
  atKey.castShadow = true;
  atKey.shadow.mapSize.set(1024, 1024);
  atelierGroup.add(atKey, atKey.target);

  // Rim burgundy hangat-halus dari belakang kiri untuk memantulkan nuansa iPhone Burgundy
  const atRim = new THREE.PointLight('#b84c68', 16, 12, 1.8);
  atRim.position.set(-2.4, 2.5, -4.4);
  atelierGroup.add(atRim);

  const atFloorMaps = bank.repeatMaps(bank.concrete, 4.5, 4.5);
  const atFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#4e5663',
      map: atFloorMaps.map,
      normalMap: atFloorMaps.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: atFloorMaps.roughnessMap,
      roughness: 0.48,
      metalness: 0.14,
    })
  );
  const atFloor = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(10.5, 64)), atFloorMat);
  atFloor.rotation.x = -Math.PI / 2;
  atFloor.receiveShadow = true;
  atelierGroup.add(atFloor);

  // Curved Cyclorama Wall matte cleanroom
  const cycWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#2c333f',
      map: bank.concrete.map,
      roughness: 0.9,
      metalness: 0.06,
      side: THREE.BackSide,
    })
  );
  const cycWall = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(8.2, 8.2, 5.8, 64, 1, true)),
    cycWallMat
  );
  cycWall.position.y = 2.9;
  atelierGroup.add(cycWall);

  // Pedestal Utama (digeser sedikit kanan x = +0.72 agar teks CH 03 side='left' tetap lapang!)
  const pedX = 0.72;
  const pedZ = -2.2;
  const plinthBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.75, 1.86, 0.14, 64)), matteBlackMat);
  plinthBase.position.set(pedX, 0.07, pedZ);
  plinthBase.receiveShadow = true;
  atelierGroup.add(plinthBase);

  const plinthLed = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.76, 0.016, 10, 72)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffe4ea',
        emissive: new THREE.Color('#c8687f'),
        emissiveIntensity: 1.5,
      })
    )
  );
  plinthLed.rotation.x = Math.PI / 2;
  plinthLed.position.set(pedX, 0.145, pedZ);
  atelierGroup.add(plinthLed);

  const pedColumn = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.76, 0.82, 0.96, 48)), alumMat);
  pedColumn.position.set(pedX, 0.62, pedZ);
  pedColumn.castShadow = true;
  pedColumn.receiveShadow = true;
  atelierGroup.add(pedColumn);

  const pedCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.8, 0.8, 0.06, 48)), matteBlackMat);
  pedCap.position.set(pedX, 1.13, pedZ);
  atelierGroup.add(pedCap);

  // SLOT UTAMA CH 03: iPhone 18 Pro Max Burgundy 3D (putar 360° manual, tanpa auto-spin)
  const atelierSlot = new THREE.Group();
  atelierSlot.name = 'slot-iphone-3d';
  atelierSlot.position.set(pedX, 1.16, pedZ);
  atelierGroup.add(atelierSlot);

  const phRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.5, 0.009, 10, 56)), brassMat);
  phRing.rotation.x = Math.PI / 2;
  phRing.position.y = 0.022;
  atelierSlot.add(phRing);

  // Pivot tepat di pusat bodi HP agar tilt vertikal halus & tetap terkunci portrait
  const iphonePivot = new THREE.Group();
  iphonePivot.name = 'iphone-showcase-pivot';
  iphonePivot.position.y = 0.94;
  atelierSlot.add(iphonePivot);

  const iphoneModel = createIphone3DModel(bank, trackGeo, trackMat, trackTex);
  iphonePivot.add(iphoneModel);

  // Orientasi awal menghadap kamera (-22° agar layar langsung terbaca elegan)
  iphonePivot.rotation.set(0, -0.36, 0);

  // Overhead Softbox Studio Truss
  const softboxFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 0.18, 2.2)), matteBlackMat);
  softboxFrame.position.set(pedX, 4.35, pedZ);
  const softboxDiff = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(3.55, 1.95)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: new THREE.Color('#e8effa'),
        emissiveIntensity: 1.5,
      })
    )
  );
  softboxDiff.rotation.x = Math.PI / 2;
  softboxDiff.position.set(pedX, 4.25, pedZ);
  atelierGroup.add(softboxFrame, softboxDiff);

  // Plakat spesifikasi di sisi belakang kanan
  const atPlateTex = trackTex(
    createTextPlateTexture({
      text: 'CLEANROOM ATELIER',
      subtext: '9:19.5 · IPHONE 18 PRO MAX BURGUNDY',
      width: 640,
      height: 150,
      bgColor: 'rgba(20, 24, 32, 0.86)',
      borderColor: 'rgba(224, 130, 152, 0.36)',
      textColor: '#f8fafc',
      subtextColor: 'rgba(244, 212, 220, 0.78)',
      accentColor: '#be123c',
      fontSize: 30,
      subFontSize: 16,
    })
  );
  const atPlate = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.15, 0.5)),
    trackMat(new THREE.MeshStandardMaterial({ map: atPlateTex, roughness: 0.45 }))
  );
  atPlate.position.set(3.45, 2.05, -4.4);
  atPlate.rotation.y = -0.35;
  atelierGroup.add(atPlate);

  // =========================================================================
  // 3. CH 04 — KAFE MALAM MINIMALIS (LAPTOP PORTAL -> CH 05 LAB KOMPUTER)
  // =========================================================================
  const cafeGroup = new THREE.Group();
  cafeGroup.name = 'world-cafe-night';
  cafeGroup.position.copy(cafeOffset);

  const cafeHemi = new THREE.HemisphereLight('#7a6856', '#211610', 0.46);
  cafeGroup.add(cafeHemi);

  const cafeKey = new THREE.PointLight('#ffb96e', 18.5, 11.5, 2.0);
  cafeKey.position.set(-0.75, 2.28, -1.95);
  cafeKey.castShadow = true;
  cafeKey.shadow.mapSize.set(1024, 1024);
  cafeGroup.add(cafeKey);

  const cafeCounterLight = new THREE.PointLight('#ff9e58', 11.0, 9.5, 2.0);
  cafeCounterLight.position.set(-3.2, 2.2, -3.2);
  cafeGroup.add(cafeCounterLight);

  const cafeCoolWindow = new THREE.DirectionalLight('#6b95c4', 0.56);
  cafeCoolWindow.position.set(-2.5, 2.8, -5.5);
  cafeGroup.add(cafeCoolWindow);

  // Shell Kafe (10.4 × 3.9 × 8.8)
  const cafeFloor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(10.6, 9.0)), oakFloorMat);
  cafeFloor.rotation.x = -Math.PI / 2;
  cafeFloor.receiveShadow = true;
  cafeGroup.add(cafeFloor);

  const cafeCeiling = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(10.6, 9.0)), bedCeilMat);
  cafeCeiling.rotation.x = Math.PI / 2;
  cafeCeiling.position.y = 3.9;
  cafeGroup.add(cafeCeiling);

  // Dinding kanan gelap tenang (agar teks CH 04 side='right' super kontras!)
  const cafeRightWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(9.0, 3.95)), slatMat);
  cafeRightWall.rotation.y = -Math.PI / 2;
  cafeRightWall.position.set(5.15, 1.95, 0);
  cafeGroup.add(cafeRightWall);

  const cafeLeftWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(9.0, 3.95)), plasterMat);
  cafeLeftWall.rotation.y = Math.PI / 2;
  cafeLeftWall.position.set(-5.15, 1.95, 0);
  cafeGroup.add(cafeLeftWall);

  // Dinding belakang (z = -4.35) dengan Jendela Besar Kota Malam di kiri-tengah
  const cafeBackRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 3.95, 0.24)), plasterMat);
  cafeBackRight.position.set(3.15, 1.95, -4.35);
  cafeGroup.add(cafeBackRight);
  const cafeBackLow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.3, 0.85, 0.24)), walnutMat);
  cafeBackLow.position.set(-2.0, 0.425, -4.35);
  const cafeBackTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.3, 0.65, 0.24)), plasterMat);
  cafeBackTop.position.set(-2.0, 3.6, -4.35);
  cafeGroup.add(cafeBackLow, cafeBackTop);

  const cafeCity = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(6.6, 2.8)), cityMat);
  cafeCity.position.set(-2.0, 2.08, -4.78);
  cafeGroup.add(cafeCity);

  const cafeGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(6.2, 2.5)), windowGlassMat);
  cafeGlass.position.set(-2.0, 2.08, -4.28);
  cafeGroup.add(cafeGlass);
  [-3.8, -1.9, 0.0].forEach((mx) => {
    const mullion = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.06, 2.5, 0.08)), matteBlackMat);
    mullion.position.set(mx, 2.08, -4.28);
    cafeGroup.add(mullion);
  });

  // Counter Espresso Mini di sudut kiri-belakang
  const barBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.8, 0.92, 0.72)), walnutMat);
  barBase.position.set(-3.55, 0.46, -3.52);
  const barTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.92, 0.06, 0.82)), oakTableMat);
  barTop.position.set(-3.55, 0.95, -3.52);
  const espBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.44, 0.42)), alumMat);
  espBody.position.set(-3.75, 1.2, -3.55);
  cafeGroup.add(barBase, barTop, espBody);

  // 3 Lampu Gantung Kuningan (Pendant) di atas meja oak
  [-1.65, -0.75, 0.15].forEach((px, i) => {
    const cord = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 1.48, 6)), matteBlackMat);
    cord.position.set(px, 3.16, -1.98);
    const dome = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.18, 0.16, 20, 1, true)), brassMat);
    dome.position.set(px, 2.42 + (i === 1 ? -0.08 : 0), -1.98);
    const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.052, 12, 10)), softBulbMat);
    bulb.position.set(px, 2.36 + (i === 1 ? -0.08 : 0), -1.98);
    cafeGroup.add(cord, dome, bulb);
  });

  // --- MEJA KAYU OAK HERO (digeser kiri x = -0.75 agar teks kanan tetap bersih) ---
  const cTableTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.075, 1.05)), oakTableMat);
  cTableTop.position.set(-0.75, 0.78, -1.95);
  cTableTop.castShadow = true;
  cTableTop.receiveShadow = true;
  cafeGroup.add(cTableTop);

  for (const [lx, lz] of [
    [-1.85, -2.32],
    [0.35, -2.32],
    [-1.85, -1.58],
    [0.35, -1.58],
  ]) {
    const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.028, 0.024, 0.74, 10)), matteBlackMat);
    leg.position.set(lx, 0.37, lz);
    cafeGroup.add(leg);
  }

  // Dua kursi kafe oak & kulit gelap
  [-1.38, -0.12].forEach((cx, i) => {
    const chair = new THREE.Group();
    chair.position.set(cx, 0, -1.18 + i * 0.08);
    chair.rotation.y = i === 0 ? 0.16 : -0.22;
    const seat = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.2, 0.05, 18)), walnutMat);
    seat.position.y = 0.46;
    const back = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 0.24, 0.045)), walnutMat);
    back.position.set(0, 0.72, 0.18);
    for (const [slx, slz] of [
      [-0.14, -0.14],
      [0.14, -0.14],
      [-0.14, 0.14],
      [0.14, 0.14],
    ]) {
      const sLeg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.016, 0.014, 0.45, 8)), matteBlackMat);
      sLeg.position.set(slx, 0.225, slz);
      chair.add(sLeg);
    }
    chair.add(seat, back);
    cafeGroup.add(chair);
  });

  // SLOT & LAPTOP DAVINCI RESOLVE (Portal CH 04 -> CH 05)
  const laptopSlot = new THREE.Group();
  laptopSlot.name = 'slot-davinci-laptop';
  laptopSlot.position.set(-0.62, 0.818, -2.02);
  laptopSlot.rotation.y = 0.16;
  cafeGroup.add(laptopSlot);

  const lapBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.018, 0.31)), alumMat);
  lapBase.position.y = 0.009;
  lapBase.castShadow = true;
  const lapKb = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.4, 0.15)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: bank.utility.keyboard,
        emissiveMap: bank.utility.keyboard,
        emissive: new THREE.Color('#ffbe78'),
        emissiveIntensity: 0.32,
        roughness: 0.65,
      })
    )
  );
  lapKb.rotation.x = -Math.PI / 2;
  lapKb.position.set(0, 0.02, -0.02);
  laptopSlot.add(lapBase, lapKb);

  // Engsel layar miring terbuka elegan
  const lapLidPivot = new THREE.Group();
  lapLidPivot.position.set(0, 0.018, -0.15);
  lapLidPivot.rotation.x = -0.24;
  laptopSlot.add(lapLidPivot);

  const lapLid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.46, 0.3, 0.014)), alumMat);
  lapLid.position.set(0, 0.15, 0);
  lapLid.castShadow = true;
  lapLidPivot.add(lapLid);

  const lapW = 0.42;
  const lapH = 0.262;
  const resolvePreviewTex = trackTex(createResolvePreviewTexture());
  const lapFallbackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: resolvePreviewTex,
      emissiveMap: resolvePreviewTex,
      emissive: new THREE.Color('#fff5e8'),
      emissiveIntensity: 0.9,
      roughness: 0.14,
      metalness: 0.1,
    })
  );
  const laptopScreenMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(lapW, lapH)), lapFallbackMat);
  laptopScreenMesh.name = 'cafe-laptop-portal';
  laptopScreenMesh.position.set(0, 0.15, 0.009);
  lapLidPivot.add(laptopScreenMesh);

  // Cangkir Latte + Uap Hangat + Lampu Meja Kecil + Buku Catatan
  const saucer = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.085, 0.068, 0.014, 18)), ceramicCreamMat);
  saucer.position.set(-1.26, 0.825, -1.84);
  const cup = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.052, 0.038, 0.072, 18)), ceramicCreamMat);
  cup.position.set(-1.26, 0.865, -1.84);
  const coffee = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(0.046, 16)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#472d1c', roughness: 0.25 }))
  );
  coffee.rotation.x = -Math.PI / 2;
  coffee.position.set(-1.26, 0.899, -1.84);
  cafeGroup.add(saucer, cup, coffee);

  // Uap kopi halus animasi
  const steamCount = 6;
  const steamPuffs: { mesh: THREE.Mesh; offset: number }[] = [];
  const steamMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: bank.utility.softGlow,
      color: '#ffeede',
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  const steamGeo = trackGeo(new THREE.PlaneGeometry(0.11, 0.14));
  for (let i = 0; i < steamCount; i++) {
    const sm = new THREE.Mesh(steamGeo, steamMat);
    sm.position.set(-1.26, 0.96, -1.84);
    cafeGroup.add(sm);
    steamPuffs.push({ mesh: sm, offset: i / steamCount });
  }

  // Lampu meja kecil kuningan kafe
  const tLampBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.055, 0.062, 0.18, 16)), brassMat);
  tLampBase.position.set(-1.62, 0.908, -2.18);
  const tLampCap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.095, 0.09, 18)), brassMat);
  tLampCap.position.set(-1.62, 1.03, -2.18);
  const tLampGlow = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.036, 10, 10)), softBulbMat);
  tLampGlow.position.set(-1.62, 0.985, -2.18);
  cafeGroup.add(tLampBase, tLampCap, tLampGlow);

  // Buku catatan kulit + tanaman kecil
  const notebook = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.22, 0.018, 0.29)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#4c2c2e', roughness: 0.72 }))
  );
  notebook.position.set(-0.08, 0.827, -1.84);
  notebook.rotation.y = -0.22;
  cafeGroup.add(notebook);

  const cafeMotes = createWarmMotes(36, 6.2, 2.6, 4.4, -0.8, 1.85, -2.0);
  cafeGroup.add(cafeMotes.pts);

  // Default hidden hingga dipilih SeaCanvas
  bedGroup.visible = false;
  atelierGroup.visible = false;
  cafeGroup.visible = false;

  const bedroom: IndoorWorldEntry = {
    key: 'bedroom',
    group: bedGroup,
    offset: bedroomOffset,
    backgroundHex: '#100c0b',
    fogHex: '#140f0d',
    fogDensity: 0.022,
    povs: [
  {
    pos: new THREE.Vector3(-0.75, 1.56, 1.05),
    lookAt: new THREE.Vector3(-1.12, 1.24, -3.16),
    fov: 48,
  },
  {
    pos: new THREE.Vector3(-0.25, 1.66, -0.45),
    lookAt: new THREE.Vector3(5.05, 1.56, -0.45),
    fov: 52,
  },
],
    portal: {
      screenMesh: monitorScreenMesh,
      width: monW,
      height: monH,
      fallbackMaterial: monFallbackMat,
      approachLocalPos: new THREE.Vector3(-0.32, 1.33, -1.62),
      diveLocalTarget: new THREE.Vector3(-0.32, 1.33, -3.56),
      kind: 'monitor',
    },
  };

  const atelier: IndoorWorldEntry = {
    key: 'atelier',
    group: atelierGroup,
    offset: atelierOffset,
    backgroundHex: '#161b24',
    fogHex: '#1b212c',
    fogDensity: 0.028,
    povs: [
      {
        pos: new THREE.Vector3(-1.15, 1.98, 2.38),
        lookAt: new THREE.Vector3(0.55, 1.78, -2.2),
        fov: 44,
      },
    ],
    slot: atelierSlot,
  };

  const cafe: IndoorWorldEntry = {
    key: 'cafe',
    group: cafeGroup,
    offset: cafeOffset,
    backgroundHex: '#140f0c',
    fogHex: '#18120e',
    fogDensity: 0.024,
    povs: [
      {
        pos: new THREE.Vector3(0.42, 1.48, 0.25),
        lookAt: new THREE.Vector3(-0.85, 1.02, -2.1),
        fov: 46,
      },
    ],
    portal: {
      screenMesh: laptopScreenMesh,
      width: lapW,
      height: lapH,
      fallbackMaterial: lapFallbackMat,
      approachLocalPos: new THREE.Vector3(-0.46, 1.04, -1.16),
      diveLocalTarget: new THREE.Vector3(-0.62, 0.96, -2.28),
      kind: 'laptop',
    },
    slot: laptopSlot,
  };

  const animateMotes = (
    mote: { pts: THREE.Points; base: Float32Array; seeds: Float32Array; count: number },
    elapsed: number
  ) => {
    const attr = mote.pts.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < mote.count; i++) {
      const s = mote.seeds[i];
      const bx = mote.base[i * 3];
      const by = mote.base[i * 3 + 1];
      const bz = mote.base[i * 3 + 2];
      attr.setXYZ(
        i,
        bx + Math.sin(elapsed * 0.42 + s * TAU) * 0.14,
        by + Math.sin(elapsed * 0.34 + s * 11.3) * 0.18,
        bz + Math.cos(elapsed * 0.38 + s * 7.7) * 0.12
      );
    }
    attr.needsUpdate = true;
  };

  const setAtelierPhoneRotation = (rotX: number, rotY: number): void => {
    iphonePivot.rotation.set(rotX, rotY, 0);
  };

  const setVisibility = (activeKeys: Set<string>): void => {
    bedGroup.visible = activeKeys.has('bedroom');
    atelierGroup.visible = activeKeys.has('atelier');
    cafeGroup.visible = activeKeys.has('cafe');
  };

  const update = (elapsed: number, themeMix: number): void => {
    // Sedikit angkat ambien saat mode Pagi (tetap hangat cozy di malam)
    bedHemi.intensity = 0.42 + themeMix * 0.24;
    cafeHemi.intensity = 0.46 + themeMix * 0.22;
    atHemi.intensity = 0.9 + themeMix * 0.25;

    if (bedGroup.visible) {
      pcFans.forEach((f, idx) => {
        f.rotation.z = elapsed * (idx === 2 ? 2.4 : 3.2);
      });
      animateMotes(bedMotes, elapsed);
    }

    if (atelierGroup.visible) {
      // Showcase manual 360° tanpa auto-spin; hanya mengambang sangat halus
      atelierSlot.position.y = 1.16 + Math.sin(elapsed * 0.95) * 0.022;
    }

    if (cafeGroup.visible) {
      steamPuffs.forEach((p, idx) => {
        const t = (elapsed * 0.26 + p.offset) % 1;
        p.mesh.position.set(
          -1.26 + Math.sin(t * TAU + idx) * 0.032,
          0.93 + t * 0.34,
          -1.84 + Math.cos(t * 4.5 + idx) * 0.022
        );
        const s = 0.65 + t * 1.15;
        p.mesh.scale.setScalar(s);
        p.mesh.rotation.y = elapsed * 0.2 + idx;
      });
      animateMotes(cafeMotes, elapsed);
    }
  };

  const dispose = (): void => {
    disposed = true;
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    extraTex.forEach((t) => t.dispose());
  };

  return {
    bedroom,
    atelier,
    cafe,
    setVisibility,
    setAtelierPhoneRotation,
    update,
    dispose,
  };
}
