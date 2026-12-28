import * as THREE from 'three';
import { portfolioData } from '../../../data/portfolio';
import { createTextPlateTexture, type PbrTextureBank } from '../pbrTextures';
import type { WorldCameraHint, WorldPortalAnchor } from './warmCozyWorlds';

export interface TechWorldEntry {
  key: 'lab' | 'gallery' | 'darkroom' | 'skybridge';
  group: THREE.Group;
  offset: THREE.Vector3;
  backgroundHex: string;
  fogHex: string;
  fogDensity: number;
  povs: WorldCameraHint[];
  portal?: WorldPortalAnchor;
  slot?: THREE.Group;
}

export interface TechWorldsHandle {
  lab: TechWorldEntry;
  gallery: TechWorldEntry;
  darkroom: TechWorldEntry;
  skybridge: TechWorldEntry;
  setVisibility: (activeKeys: Set<string>) => void;
  update: (elapsed: number, themeMix: number) => void;
  dispose: () => void;
}

const TAU = Math.PI * 2;

function seeded(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function drawRoundRect(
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
 * Tekstur pratinjau monitor utama Lab Komputer (Win 11 OS Lab & ISO Vault).
 */
function createWin11LabTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tidak dapat membuat context 2D untuk pratinjau Win 11 Lab.');
  }

  const bg = ctx.createLinearGradient(0, 0, 640, 360);
  bg.addColorStop(0, '#091526');
  bg.addColorStop(0.5, '#0f2744');
  bg.addColorStop(1, '#0b182c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 640, 360);

  // Cahaya halus Bloom biru Win11
  const orb = ctx.createRadialGradient(320, 175, 18, 320, 175, 220);
  orb.addColorStop(0, 'rgba(56, 189, 248, 0.34)');
  orb.addColorStop(0.6, 'rgba(37, 99, 235, 0.14)');
  orb.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = orb;
  ctx.fillRect(0, 0, 640, 360);

  // Jendela installer bergaya Win11
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  drawRoundRect(ctx, 118, 52, 404, 244, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 197, 255, 0.34)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Logo grid 4 kotak Win11
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(148, 78, 11, 11);
  ctx.fillRect(162, 78, 11, 11);
  ctx.fillRect(148, 92, 11, 11);
  ctx.fillRect(162, 92, 11, 11);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '600 18px "Outfit", sans-serif';
  ctx.fillText('Windows 11 Lab & ISO Vault', 186, 97);

  // Daftar modul build
  const rows = [
    ['install.wim · Slim Debloat', 'READY', '#34d399'],
    ['DISM & MSMG Toolkit Preset', 'VERIFIED', '#38bdf8'],
    ['NTLite Driver & Registry', 'ACTIVE', '#fbbf24'],
    ['autounattend.xml Automation', 'LOCKED', '#94a3b8'],
  ];
  rows.forEach(([label, status, color], i) => {
    const ry = 128 + i * 32;
    ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
    drawRoundRect(ctx, 146, ry, 348, 25, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillText(label, 158, ry + 16);
    ctx.fillStyle = color;
    ctx.textAlign = 'right';
    ctx.fillText(status, 482, ry + 16);
    ctx.textAlign = 'left';
  });

  // Progress bar bawah
  ctx.fillStyle = 'rgba(51, 65, 85, 0.85)';
  drawRoundRect(ctx, 146, 264, 348, 8, 4);
  ctx.fill();
  ctx.fillStyle = '#38bdf8';
  drawRoundRect(ctx, 146, 264, 248, 8, 4);
  ctx.fill();

  // Taskbar Win11
  ctx.fillStyle = 'rgba(10, 15, 28, 0.82)';
  ctx.fillRect(0, 326, 640, 34);
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i === 0 ? '#38bdf8' : 'rgba(226, 232, 240, 0.56)';
    drawRoundRect(ctx, 278 + i * 20, 336, 12, 12, 3);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Tekstur monitor vertikal terminal log otomasi di Lab Komputer.
 */
function createTerminalLogTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 280;
  canvas.height = 420;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tidak dapat membuat context 2D untuk terminal log.');
  }

  ctx.fillStyle = '#070d16';
  ctx.fillRect(0, 0, 280, 420);
  ctx.fillStyle = '#111b2b';
  ctx.fillRect(0, 0, 280, 28);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.fillText('PS C:\\OS-LAB> deploy.ps1', 12, 18);

  const lines: [string, string][] = [
    ['[OK] Mount install.wim', '#34d399'],
    ['[OK] Strip bloatware pkg', '#34d399'],
    ['[OK] Apply NTLite preset', '#34d399'],
    ['[INFO] Inject LAN drivers', '#38bdf8'],
    ['[INFO] Check autounattend', '#38bdf8'],
    ['[WARN] Verify TPM bypass', '#fbbf24'],
    ['[OK] Export ESD compressed', '#34d399'],
    ['[OK] SHA256 hash matched', '#34d399'],
    ['[INFO] ISO Vault: 3 images', '#94a3b8'],
    ['[INFO] Target RAM idle OK', '#38bdf8'],
    ['> Slot Rombak 3 Siap_', '#f8fafc'],
  ];

  ctx.font = '500 10px "JetBrains Mono", monospace';
  lines.forEach(([text, col], idx) => {
    ctx.fillStyle = col;
    ctx.fillText(text, 14, 58 + idx * 24);
  });

  // Garis grid telemetry bawah
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
  ctx.lineWidth = 1;
  ctx.strokeRect(14, 326, 252, 74);
  ctx.beginPath();
  for (let x = 0; x <= 240; x += 12) {
    const y = 374 - Math.sin(x * 0.05) * 14 - Math.cos(x * 0.11) * 8;
    if (x === 0) ctx.moveTo(20 + x, y);
    else ctx.lineTo(20 + x, y);
  }
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Fallback elegan untuk kartu studi kasus di Galeri sebelum gambar WebP asli termuat.
 */
function createCaseCardFallbackTexture(
  index: number,
  badge: string,
  title: string,
  tags: readonly string[]
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tidak dapat membuat context 2D untuk kartu proyek galeri.');
  }

  const grad = ctx.createLinearGradient(0, 0, 640, 384);
  if (index === 0) {
    grad.addColorStop(0, '#0f1c2e');
    grad.addColorStop(1, '#1a2f48');
  } else {
    grad.addColorStop(0, '#23161c');
    grad.addColorStop(1, '#3b2420');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 640, 384);

  ctx.strokeStyle = 'rgba(248, 250, 252, 0.24)';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, 604, 348);

  ctx.fillStyle = index === 0 ? '#38bdf8' : '#f59e0b';
  ctx.fillRect(42, 48, 46, 3);
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText(`CASE 0${index + 1} · ${badge.toUpperCase()}`, 42, 82);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 28px "Outfit", sans-serif';
  const words = title.split(' ');
  let line = '';
  let y = 148;
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > 540 && line) {
      ctx.fillText(line, 42, y);
      line = words[i];
      y += 36;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, 42, y);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.fillText(tags.join('  ·  '), 42, 326);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Fallback logo AEST sebelum `/images/Logo AEST Studio.png` selesai dimuat.
 */
function createAestFallbackTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tidak dapat membuat context 2D untuk emblem AEST.');
  }

  ctx.clearRect(0, 0, 512, 512);
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.85)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(256, 256, 206, 0, TAU);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 92px "Outfit", sans-serif';
  ctx.fillText('AEST', 256, 236);
  ctx.fillStyle = '#fda4af';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText('PROJECT · 2021+', 256, 310);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Totem penanda tahun & peran pada Koridor Waktu (Glass Skybridge).
 */
function createYearTotemTexture(
  year: string,
  role: string,
  trackLabel: string,
  accentHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 240;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tidak dapat membuat context 2D untuk totem Skybridge.');
  }

  ctx.fillStyle = 'rgba(8, 13, 22, 0.9)';
  drawRoundRect(ctx, 8, 8, 496, 224, 16);
  ctx.fill();
  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.fillStyle = accentHex;
  ctx.fillRect(34, 34, 54, 4);
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText(trackLabel.toUpperCase(), 34, 68);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 62px "Outfit", sans-serif';
  ctx.fillText(year, 34, 136);

  ctx.fillStyle = 'rgba(226, 232, 240, 0.88)';
  ctx.font = '500 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(role, 34, 188);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createTechWorlds(bank: PbrTextureBank): TechWorldsHandle {
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const extraTex: THREE.Texture[] = [];
  const loader = new THREE.TextureLoader();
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

  // Offsets terpisah jauh di sumbu +X agar cahaya dan fog antarruangan 100% terisolasi
  const labOffset = new THREE.Vector3(640, 0, 0);
  const galleryOffset = new THREE.Vector3(800, 0, 0);
  const darkroomOffset = new THREE.Vector3(960, 0, 0);
  const skybridgeOffset = new THREE.Vector3(1120, 0, 0);

  // Material bersama arsitektural
  const matteBlackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#171a21',
      roughness: 0.48,
      metalness: 0.66,
    })
  );

  const alumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#cfd7e2',
      map: bank.brushedMetal.map,
      normalMap: bank.brushedMetal.normalMap,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughnessMap: bank.brushedMetal.roughnessMap,
      roughness: 0.28,
      metalness: 0.88,
    })
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#d4af72',
      map: bank.brushedMetal.map,
      normalMap: bank.brushedMetal.normalMap,
      roughness: 0.28,
      metalness: 0.9,
    })
  );

  const slateMaps = bank.repeatMaps(bank.slateWall, 3.0, 1.8);
  const slateWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#768191',
      map: slateMaps.map,
      normalMap: slateMaps.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: slateMaps.roughnessMap,
      roughness: 0.72,
      metalness: 0.16,
    })
  );

  const walnutMaps = bank.repeatMaps(bank.walnutWood, 2.0, 1.2);
  const walnutMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#8f725a',
      map: walnutMaps.map,
      normalMap: walnutMaps.normalMap,
      roughnessMap: walnutMaps.roughnessMap,
      roughness: 0.46,
      metalness: 0.06,
    })
  );

  const glassPaneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#8ab4d8',
      transparent: true,
      opacity: 0.14,
      roughness: 0.1,
      metalness: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );

  const cyanStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#e0f2fe',
      emissive: new THREE.Color('#38bdf8'),
      emissiveIntensity: 1.9,
      roughness: 0.22,
    })
  );

  const amberStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fef3c7',
      emissive: new THREE.Color('#f59e0b'),
      emissiveIntensity: 1.85,
      roughness: 0.22,
    })
  );

  const crimsonGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffe4e6',
      emissive: new THREE.Color('#e11d48'),
      emissiveIntensity: 1.95,
      roughness: 0.25,
    })
  );

  // =========================================================================
  // 1. CH 05 — LAB KOMPUTER & RAK SERVER (SLOT WIN 11 & ISO VAULT)
  // =========================================================================
  const labGroup = new THREE.Group();
  labGroup.name = 'world-computer-lab';
  labGroup.position.copy(labOffset);

  const labHemi = new THREE.HemisphereLight('#78a6d6', '#101826', 0.58);
  labGroup.add(labHemi);

  const labKey = new THREE.SpotLight('#d8eeff', 36, 16, Math.PI * 0.36, 0.58, 1.5);
  labKey.position.set(1.05, 3.72, -0.55);
  labKey.target.position.set(0.95, 1.15, -2.55);
  labKey.castShadow = true;
  labKey.shadow.mapSize.set(1024, 1024);
  labGroup.add(labKey, labKey.target);

  const labRackGlow = new THREE.PointLight('#38bdf8', 11.5, 9.5, 2.0);
  labRackGlow.position.set(2.45, 1.65, -3.25);
  labGroup.add(labRackGlow);

  const labAccentWarm = new THREE.PointLight('#f59e0b', 5.2, 6.5, 2.0);
  labAccentWarm.position.set(0.35, 1.35, -2.15);
  labGroup.add(labAccentWarm);

  // Lantai ubin teknis ESD
  const labFloorMaps = bank.repeatMaps(bank.labTile, 5.2, 4.4);
  const labFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#a4b2c4',
      map: labFloorMaps.map,
      normalMap: labFloorMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: labFloorMaps.roughnessMap,
      roughness: 0.44,
      metalness: 0.24,
    })
  );
  const labFloor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11.4, 9.6)), labFloorMat);
  labFloor.rotation.x = -Math.PI / 2;
  labFloor.receiveShadow = true;
  labGroup.add(labFloor);

  const labCeilMat = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1b222e', roughness: 0.94 })
  );
  const labCeiling = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11.4, 9.6)), labCeilMat);
  labCeiling.rotation.x = Math.PI / 2;
  labCeiling.position.y = 3.9;
  labGroup.add(labCeiling);

  // Dinding laboratorium matte slate
  const labBackWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11.4, 3.95)), slateWallMat);
  labBackWall.position.set(0, 1.95, -4.6);
  labBackWall.receiveShadow = true;
  const labRightWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(9.6, 3.95)), slateWallMat);
  labRightWall.rotation.y = -Math.PI / 2;
  labRightWall.position.set(5.45, 1.95, 0);
  const labLeftWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(9.6, 3.95)), slateWallMat);
  labLeftWall.rotation.y = Math.PI / 2;
  labLeftWall.position.set(-5.45, 1.95, 0);
  labGroup.add(labBackWall, labRightWall, labLeftWall);

  // Bar lampu LED linear plafon cool technical
  for (const lz of [-3.2, -1.35]) {
    const housing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 0.08, 0.14)), matteBlackMat);
    housing.position.set(1.15, 3.82, lz);
    const diffuser = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.65, 0.03, 0.09)), cyanStripMat);
    diffuser.position.set(1.15, 3.77, lz);
    labGroup.add(housing, diffuser);
  }

  // Cable tray overhead di atas rak server
  const cableTray = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.08, 0.42)), matteBlackMat);
  cableTray.position.set(2.2, 2.75, -3.95);
  labGroup.add(cableTray);

  // --- 2 Rak Server 42U (Sisi kanan-belakang) ---
  const rackFrontMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#dce8f5',
      map: bank.utility.rackFront,
      emissiveMap: bank.utility.rackFront,
      emissive: new THREE.Color('#7dd3fc'),
      emissiveIntensity: 0.42,
      roughness: 0.36,
      metalness: 0.58,
    })
  );

  const labLeds: THREE.Mesh[] = [];
  const ledGeo = trackGeo(new THREE.SphereGeometry(0.018, 8, 8));
  [1.92, 3.12].forEach((rx, rIdx) => {
    const rackBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 2.38, 0.88)), matteBlackMat);
    rackBody.position.set(rx, 1.19, -3.95);
    rackBody.castShadow = true;
    rackBody.receiveShadow = true;
    const rackFace = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.86, 2.3)), rackFrontMat);
    rackFace.position.set(rx, 1.19, -3.505);
    const rackTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.96, 0.05, 0.92)), alumMat);
    rackTrim.position.set(rx, 2.39, -3.95);
    labGroup.add(rackBody, rackFace, rackTrim);

    // Strip LED status berkedip pelan
    for (let l = 0; l < 4; l++) {
      const mat = l === 0 ? cyanStripMat.clone() : l === 3 ? amberStripMat.clone() : trackMat(
        new THREE.MeshStandardMaterial({
          color: '#d1fae5',
          emissive: new THREE.Color('#22c55e'),
          emissiveIntensity: 1.6,
        })
      );
      if (l === 0 || l === 3) trackMat(mat);
      const dot = new THREE.Mesh(ledGeo, mat);
      dot.position.set(rx + 0.28, 0.56 + l * 0.44 + rIdx * 0.1, -3.49);
      labGroup.add(dot);
      labLeds.push(dot);
    }
  });

  // --- Plat Spesifikasi Lab Dinding Kanan ---
  const labPlateTex = trackTex(
    createTextPlateTexture({
      text: 'OS LAB & ISO VAULT',
      subtext: 'DISM · NTLITE · AUTOUNATTEND.XML',
      width: 640,
      height: 150,
      bgColor: 'rgba(10, 18, 30, 0.9)',
      borderColor: 'rgba(56, 189, 248, 0.38)',
      textColor: '#f8fafc',
      subtextColor: 'rgba(125, 211, 252, 0.84)',
      accentColor: '#38bdf8',
      fontSize: 30,
      subFontSize: 16,
    })
  );
  const labPlate = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.15, 0.5)),
    trackMat(new THREE.MeshStandardMaterial({ map: labPlateTex, roughness: 0.44 }))
  );
  labPlate.position.set(-0.28, 2.38, -4.54);
  labGroup.add(labPlate);

  // --- Meja Kerja Anti-Statis (ESD Workbench digeser kanan x = +0.95) ---
  const benchTop = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.85, 0.08, 1.02)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: '#25303f',
        roughness: 0.62,
        metalness: 0.22,
      })
    )
  );
  benchTop.position.set(0.95, 0.8, -2.35);
  benchTop.castShadow = true;
  benchTop.receiveShadow = true;
  labGroup.add(benchTop);

  // Strip edge anti-static cyan tipis di tepi depan meja
  const benchTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.85, 0.018, 0.016)), cyanStripMat);
  benchTrim.position.set(0.95, 0.77, -1.84);
  labGroup.add(benchTrim);

  for (const [lx, lz] of [
    [-0.36, -2.74],
    [2.26, -2.74],
    [-0.36, -1.96],
    [2.26, -1.96],
  ]) {
    const leg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.065, 0.76, 0.065)), alumMat);
    leg.position.set(lx, 0.38, lz);
    labGroup.add(leg);
  }

  // SLOT UTAMA ROMBAK 3: Simulator Instalasi Windows 11 & ISO Vault
  const labSlot = new THREE.Group();
  labSlot.name = 'slot-win11-lab';
  labSlot.position.set(0.95, 0.84, -2.35);
  labGroup.add(labSlot);

  // Monitor Utama Win 11 Lab
  const wMonStand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.02, 0.2)), matteBlackMat);
  wMonStand.position.set(-0.18, 0.01, -0.22);
  const wMonArm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.48, 0.05)), alumMat);
  wMonArm.position.set(-0.18, 0.25, -0.24);
  const wMonFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.24, 0.72, 0.04)), matteBlackMat);
  wMonFrame.position.set(-0.18, 0.56, -0.14);
  wMonFrame.castShadow = true;

  const win11Tex = trackTex(createWin11LabTexture());
  const wMonScreen = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.16, 0.65)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: win11Tex,
        emissiveMap: win11Tex,
        emissive: new THREE.Color('#e0f2fe'),
        emissiveIntensity: 0.78,
        roughness: 0.14,
      })
    )
  );
  wMonScreen.position.set(-0.18, 0.56, -0.118);
  labSlot.add(wMonStand, wMonArm, wMonFrame, wMonScreen);

  // Monitor Sekunder Vertikal (Terminal Log Otomasi)
  const vMonFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.42, 0.62, 0.036)), matteBlackMat);
  vMonFrame.position.set(0.72, 0.49, -0.06);
  vMonFrame.rotation.y = -0.28;
  const termTex = trackTex(createTerminalLogTexture());
  const vMonScreen = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.37, 0.56)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: termTex,
        emissiveMap: termTex,
        emissive: new THREE.Color('#bae6fd'),
        emissiveIntensity: 0.62,
        roughness: 0.16,
      })
    )
  );
  vMonScreen.position.set(0, 0, 0.02);
  vMonFrame.add(vMonScreen);
  labSlot.add(vMonFrame);

  // Mini Test-Bench SFF Aluminium di kiri meja
  const testBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 0.24, 0.38)), alumMat);
  testBox.position.set(-1.05, 0.12, -0.08);
  const testPowerLed = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.012, 0.01)), cyanStripMat);
  testPowerLed.position.set(-1.05, 0.18, 0.115);
  labSlot.add(testBox, testPowerLed);

  // Deskmat + Keyboard di depan monitor
  const labDeskMat = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.92, 0.008, 0.36)),
    trackMat(new THREE.MeshStandardMaterial({ map: bank.utility.deskMat, roughness: 0.9 }))
  );
  labDeskMat.position.set(-0.18, 0.004, 0.22);
  const labKb = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.42, 0.15)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: bank.utility.keyboard,
        emissiveMap: bank.utility.keyboard,
        emissive: new THREE.Color('#38bdf8'),
        emissiveIntensity: 0.38,
      })
    )
  );
  labKb.rotation.x = -Math.PI / 2;
  labKb.position.set(-0.22, 0.016, 0.22);
  labSlot.add(labDeskMat, labKb);

  // =========================================================================
  // 2. CH 06 — GALERI ARSITEKTURAL PROYEK (PORTAL PINTU -> DARKROOM)
  // =========================================================================
  const galleryGroup = new THREE.Group();
  galleryGroup.name = 'world-exhibition-gallery';
  galleryGroup.position.copy(galleryOffset);

  const galHemi = new THREE.HemisphereLight('#d6d2cc', '#262426', 0.62);
  galleryGroup.add(galHemi);

  // 2 spotlight panel pameran
  const galSpot1 = new THREE.SpotLight('#fff4e4', 32, 12, Math.PI * 0.26, 0.62, 1.6);
  galSpot1.position.set(0.65, 3.8, -2.55);
  galSpot1.target.position.set(0.65, 1.92, -5.45);
  galSpot1.castShadow = true;
  galSpot1.shadow.mapSize.set(1024, 1024);

  const galSpot2 = new THREE.SpotLight('#fff4e4', 32, 12, Math.PI * 0.26, 0.62, 1.6);
  galSpot2.position.set(2.85, 3.8, -2.55);
  galSpot2.target.position.set(2.85, 1.92, -5.45);

  // Pendar merah-amber hangat dari pintu portal menuju Darkroom!
  const doorSpillLight = new THREE.PointLight('#f43f5e', 14, 9.5, 1.8);
  doorSpillLight.position.set(5.05, 1.85, -4.55);

  galleryGroup.add(galSpot1, galSpot1.target, galSpot2, galSpot2.target, doorSpillLight);

  const galFloorMaps = bank.repeatMaps(bank.concrete, 6.0, 4.5);
  const galFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#5a5f68',
      map: galFloorMaps.map,
      normalMap: galFloorMaps.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: galFloorMaps.roughnessMap,
      roughness: 0.42,
      metalness: 0.14,
    })
  );
  const galWallMaps = bank.repeatMaps(bank.concrete, 4.5, 1.8);
  const galWallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#343841',
      map: galWallMaps.map,
      normalMap: galWallMaps.normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap: galWallMaps.roughnessMap,
      roughness: 0.86,
      metalness: 0.06,
    })
  );

  // Ruangan galeri lebar (-4.8 .. +8.4, z: -5.6 .. +4.8)
  const galFloor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(13.6, 10.6)), galFloorMat);
  galFloor.rotation.x = -Math.PI / 2;
  galFloor.position.set(1.8, 0, -0.4);
  galFloor.receiveShadow = true;
  const galCeiling = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(13.6, 10.6)), labCeilMat);
  galCeiling.rotation.x = Math.PI / 2;
  galCeiling.position.set(1.8, 4.2, -0.4);
  const galBackWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(13.6, 4.3)), galWallMat);
  galBackWall.position.set(1.8, 2.15, -5.6);
  galBackWall.receiveShadow = true;
  const galLeftWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(10.6, 4.3)), galWallMat);
  galLeftWall.rotation.y = Math.PI / 2;
  galLeftWall.position.set(-4.8, 2.15, -0.4);
  const galRightWall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(10.6, 4.3)), galWallMat);
  galRightWall.rotation.y = -Math.PI / 2;
  galRightWall.position.set(8.4, 2.15, -0.4);
  galleryGroup.add(galFloor, galCeiling, galBackWall, galLeftWall, galRightWall);

  // Rel track spotlight plafon
  const galTrack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.8, 0.06, 0.08)), matteBlackMat);
  galTrack.position.set(2.2, 4.05, -2.55);
  galleryGroup.add(galTrack);
  [0.65, 2.85, 4.95].forEach((sx) => {
    const can = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.065, 0.08, 0.22, 12)), brassMat);
    can.position.set(sx, 3.9, -2.55);
    can.rotation.x = -0.58;
    galleryGroup.add(can);
  });

  // --- 2 Panel Pameran Studi Kasus Asli ---
  const projectItems = portfolioData.projects.items.slice(0, 2);
  const panelXs = [0.65, 2.85];
  projectItems.forEach((proj, idx) => {
    const px = panelXs[idx];
    const frameGroup = new THREE.Group();
    frameGroup.position.set(px, 1.92, -5.52);

    const backing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.94, 1.24, 0.075)), matteBlackMat);
    backing.castShadow = true;
    const brassTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.98, 1.28, 0.03)), brassMat);
    brassTrim.position.z = -0.025;
    frameGroup.add(backing, brassTrim);

    const fallbackTex = trackTex(
      createCaseCardFallbackTexture(idx, proj.badge, proj.title, proj.tags)
    );
    const artMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: fallbackTex,
        roughness: 0.36,
        metalness: 0.04,
      })
    );
    const artMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.8, 1.08)), artMat);
    artMesh.position.z = 0.042;
    frameGroup.add(artMesh);

    loader.load(
      encodeURI(proj.image),
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = bank.maxAnisotropy;
        tex.needsUpdate = true;
        extraTex.push(tex);
        artMat.map = tex;
        artMat.needsUpdate = true;
      },
      undefined,
      () => {
        // Fallback kartu tipografi tetap aktif
      }
    );

    // Label kecil di bawah bingkai
    const captionTex = trackTex(
      createTextPlateTexture({
        text: idx === 0 ? 'CASE 01 · CUSTOM WINDOWS IMAGE' : 'CASE 02 · DESIGN & VIDEO EDITING',
        subtext: proj.badge,
        width: 512,
        height: 92,
        bgColor: 'rgba(14, 16, 22, 0.9)',
        borderColor: 'rgba(212, 175, 114, 0.32)',
        textColor: '#f8fafc',
        subtextColor: 'rgba(226, 232, 240, 0.72)',
        accentColor: idx === 0 ? '#38bdf8' : '#f59e0b',
        fontSize: 20,
        subFontSize: 13,
      })
    );
    const caption = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(1.22, 0.22)),
      trackMat(new THREE.MeshStandardMaterial({ map: captionTex, roughness: 0.5 }))
    );
    caption.position.set(0, -0.82, 0.02);
    frameGroup.add(caption);

    galleryGroup.add(frameGroup);
  });

  // Bangku museum minimalis di depan panel pameran
  const benchSeat = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.15, 0.1, 0.54)), walnutMat);
  benchSeat.position.set(1.75, 0.44, -2.5);
  benchSeat.castShadow = true;
  benchSeat.receiveShadow = true;
  const benchLegL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.4, 0.46)), matteBlackMat);
  benchLegL.position.set(0.92, 0.2, -2.5);
  const benchLegR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.1, 0.4, 0.46)), matteBlackMat);
  benchLegR.position.set(2.58, 0.2, -2.5);
  galleryGroup.add(benchSeat, benchLegL, benchLegR);

  // --- PORTAL PINTU ARSITEKTURAL (CH 06 Galeri -> CH 07 Darkroom) ---
  const doorW = 1.72;
  const doorH = 2.74;
  const doorX = 5.05;
  const doorZ = -5.46;

  const doorFrameTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(doorW + 0.28, 0.16, 0.24)), matteBlackMat);
  doorFrameTop.position.set(doorX, doorH + 0.12, doorZ);
  const doorFrameL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, doorH + 0.16, 0.24)), matteBlackMat);
  doorFrameL.position.set(doorX - doorW * 0.5 - 0.07, doorH * 0.5 + 0.08, doorZ);
  const doorFrameR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, doorH + 0.16, 0.24)), matteBlackMat);
  doorFrameR.position.set(doorX + doorW * 0.5 + 0.07, doorH * 0.5 + 0.08, doorZ);
  const doorGlowTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(doorW + 0.06, 0.03, 0.04)), crimsonGlowMat);
  doorGlowTrim.position.set(doorX, doorH + 0.04, doorZ + 0.11);
  galleryGroup.add(doorFrameTop, doorFrameL, doorFrameR, doorGlowTrim);

  // Plakat penunjuk di atas ambang pintu
  const doorSignTex = trackTex(
    createTextPlateTexture({
      text: 'AEST DARKROOM →',
      subtext: 'CH 07 · STUDIO 2021+',
      width: 512,
      height: 112,
      bgColor: 'rgba(20, 11, 15, 0.92)',
      borderColor: 'rgba(244, 63, 94, 0.48)',
      textColor: '#fff1f2',
      subtextColor: 'rgba(253, 164, 175, 0.84)',
      accentColor: '#e11d48',
      fontSize: 28,
      subFontSize: 15,
    })
  );
  const doorSign = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.38, 0.3)),
    trackMat(new THREE.MeshStandardMaterial({ map: doorSignTex, roughness: 0.42 }))
  );
  doorSign.position.set(doorX, doorH + 0.46, doorZ + 0.08);
  galleryGroup.add(doorSign);

  const doorFallbackTex = trackTex(
    createTextPlateTexture({
      text: 'DARKROOM',
      subtext: 'PORTAL · AEST PROJECT',
      width: 512,
      height: 768,
      bgColor: '#1a0b11',
      borderColor: 'rgba(244, 63, 94, 0.4)',
      textColor: '#ffe4e6',
      subtextColor: 'rgba(253, 164, 175, 0.72)',
      accentColor: '#e11d48',
      fontSize: 44,
      subFontSize: 18,
    })
  );
  const doorFallbackMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: doorFallbackTex,
      emissiveMap: doorFallbackTex,
      emissive: new THREE.Color('#fda4af'),
      emissiveIntensity: 0.48,
      roughness: 0.25,
    })
  );
  const galleryDoorMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(doorW, doorH)), doorFallbackMat);
  galleryDoorMesh.name = 'gallery-door-portal';
  galleryDoorMesh.position.set(doorX, doorH * 0.5 + 0.11, doorZ + 0.02);
  galleryGroup.add(galleryDoorMesh);

  // =========================================================================
  // 3. CH 07 — STUDIO FOTO & DARKROOM AEST (SLOT LOGO 3D PUTAR 360°)
  // =========================================================================
  const darkroomGroup = new THREE.Group();
  darkroomGroup.name = 'world-darkroom-aest';
  darkroomGroup.position.copy(darkroomOffset);

  const drHemi = new THREE.HemisphereLight('#847278', '#170f12', 0.42);
  darkroomGroup.add(drHemi);

  // Key light lembut di atas pedestal Logo AEST (x = -0.85)
  const drKey = new THREE.SpotLight('#fff0e8', 38, 14, Math.PI * 0.32, 0.65, 1.5);
  drKey.position.set(-0.85, 3.85, 0.15);
  drKey.target.position.set(-0.85, 1.65, -2.2);
  drKey.castShadow = true;
  drKey.shadow.mapSize.set(1024, 1024);
  darkroomGroup.add(drKey, drKey.target);

  // Safelight merah crimson khas darkroom dari sisi kiri
  const drSafeLight = new THREE.PointLight('#e11d48', 15.5, 10.0, 2.0);
  drSafeLight.position.set(-3.65, 2.35, -2.1);
  darkroomGroup.add(drSafeLight);

  const drRimLight = new THREE.PointLight('#fbbf88', 7.5, 9.0, 2.0);
  drRimLight.position.set(-0.25, 2.05, -3.55);
  darkroomGroup.add(drRimLight);

  const drFloorMaps = bank.repeatMaps(bank.slateWall, 4.5, 4.0);
  const drFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#464147',
      map: drFloorMaps.map,
      normalMap: drFloorMaps.normalMap,
      roughnessMap: drFloorMaps.roughnessMap,
      roughness: 0.6,
      metalness: 0.12,
    })
  );
  const drFloor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11.2, 9.6)), drFloorMat);
  drFloor.rotation.x = -Math.PI / 2;
  drFloor.receiveShadow = true;
  const drCeil = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11.2, 9.6)), labCeilMat);
  drCeil.rotation.x = Math.PI / 2;
  drCeil.position.y = 3.95;
  const drBack = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(11.2, 4.0)), slateWallMat);
  drBack.position.set(0, 2.0, -4.5);
  const drLeft = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(9.6, 4.0)), slateWallMat);
  drLeft.rotation.y = Math.PI / 2;
  drLeft.position.set(-5.2, 2.0, 0);
  const drRight = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(9.6, 4.0)), slateWallMat);
  drRight.rotation.y = -Math.PI / 2;
  drRight.position.set(5.2, 2.0, 0);
  darkroomGroup.add(drFloor, drCeil, drBack, drLeft, drRight);

  // Backdrop kain lengkung gelap di belakang pedestal
  const fabricMaps = bank.repeatMaps(bank.fabricRug, 3.0, 2.0);
  const backdropMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#2c2225',
      map: fabricMaps.map,
      normalMap: fabricMaps.normalMap,
      roughness: 0.96,
      side: THREE.DoubleSide,
    })
  );
  const backdropArc = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(2.6, 2.6, 3.55, 32, 1, true, Math.PI * 0.65, Math.PI * 0.7)),
    backdropMat
  );
  backdropArc.position.set(-0.85, 1.78, -1.65);
  darkroomGroup.add(backdropArc);

  // Dinding Contact Sheet film 35mm di sisi kiri + lampu safelight
  const contactSheetMesh = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.8, 1.9)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: bank.utility.contactSheet,
        roughness: 0.56,
        metalness: 0.04,
      })
    )
  );
  contactSheetMesh.rotation.y = Math.PI / 2;
  contactSheetMesh.position.set(-5.12, 2.08, -1.95);
  darkroomGroup.add(contactSheetMesh);

  const safeHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.24, 0.52)), matteBlackMat);
  safeHousing.position.set(-4.88, 3.22, -1.95);
  const safeBulb = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.14, 0.42)), crimsonGlowMat);
  safeBulb.position.set(-4.79, 3.22, -1.95);
  darkroomGroup.add(safeHousing, safeBulb);

  // Studio Tripod Softbox Stand di kiri-depan pedestal
  const tripodGroup = new THREE.Group();
  tripodGroup.position.set(-2.95, 0, -1.45);
  tripodGroup.rotation.y = 0.85;
  const standPole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.028, 2.15, 8)), matteBlackMat);
  standPole.position.y = 1.075;
  for (let i = 0; i < 3; i++) {
    const leg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.014, 0.018, 0.78, 8)), matteBlackMat);
    const ang = (i / 3) * TAU;
    leg.position.set(Math.sin(ang) * 0.24, 0.34, Math.cos(ang) * 0.24);
    leg.rotation.z = -Math.sin(ang) * 0.52;
    leg.rotation.x = Math.cos(ang) * 0.52;
    tripodGroup.add(leg);
  }
  const sbHead = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.68, 0.68, 0.28)), matteBlackMat);
  sbHead.position.set(0, 2.16, 0.08);
  const sbFace = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.62, 0.62)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: '#fff4ec',
        emissive: new THREE.Color('#ffd8b8'),
        emissiveIntensity: 1.45,
      })
    )
  );
  sbFace.position.set(0, 2.16, 0.225);
  tripodGroup.add(sbHead, sbFace);
  darkroomGroup.add(tripodGroup);

  // Pedestal Utama AEST di kiri-tengah (-0.85, 0, -2.2) agar teks kanan tetap bersih
  const drPedBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.18, 1.24, 0.14, 48)), matteBlackMat);
  drPedBase.position.set(-0.85, 0.07, -2.2);
  const drPedCol = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.56, 0.62, 0.98, 40)), alumMat);
  drPedCol.position.set(-0.85, 0.63, -2.2);
  drPedCol.castShadow = true;
  const drPedLed = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.58, 0.014, 10, 48)), crimsonGlowMat);
  drPedLed.rotation.x = Math.PI / 2;
  drPedLed.position.set(-0.85, 1.13, -2.2);
  darkroomGroup.add(drPedBase, drPedCol, drPedLed);

  // SLOT UTAMA ROMBAK 3: Logo 3D AEST Studio putar 360°
  const darkroomSlot = new THREE.Group();
  darkroomSlot.name = 'slot-aest-logo-3d';
  darkroomSlot.position.set(-0.85, 1.16, -2.2);
  darkroomGroup.add(darkroomSlot);

  const aestRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.68, 0.028, 16, 64)), brassMat);
  aestRing.position.y = 0.86;
  const aestInnerRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.58, 0.01, 10, 56)), crimsonGlowMat);
  aestInnerRing.position.y = 0.86;

  const aestFallbackTex = trackTex(createAestFallbackTexture());
  const aestLogoMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: aestFallbackTex,
      transparent: true,
      alphaTest: 0.04,
      roughness: 0.28,
      metalness: 0.16,
      side: THREE.DoubleSide,
    })
  );
  const aestDisc = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.96, 0.96)), aestLogoMat);
  aestDisc.position.y = 0.86;
  darkroomSlot.add(aestRing, aestInnerRing, aestDisc);

  // Muat PNG logo AEST asli secara asinkron
  loader.load(
    encodeURI(portfolioData.studio.logo),
    (tex) => {
      if (disposed) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = bank.maxAnisotropy;
      tex.needsUpdate = true;
      extraTex.push(tex);
      aestLogoMat.map = tex;
      aestLogoMat.needsUpdate = true;
    },
    undefined,
    () => {
      // Fallback monogram tetap tampil jika PNG gagal
    }
  );

  // =========================================================================
  // 4. CH 08 — KORIDOR WAKTU / GLASS SKYBRIDGE (2021 -> 2026)
  // =========================================================================
  const skybridgeGroup = new THREE.Group();
  skybridgeGroup.name = 'world-skybridge-timeline';
  skybridgeGroup.position.copy(skybridgeOffset);

  const sbHemi = new THREE.HemisphereLight('#94c2f0', '#161b26', 0.68);
  skybridgeGroup.add(sbHemi);

  const sbTechLight = new THREE.PointLight('#38bdf8', 18, 22, 1.5);
  sbTechLight.position.set(-2.2, 2.5, -8.5);
  const sbCreativeLight = new THREE.PointLight('#f59e0b', 18, 22, 1.5);
  sbCreativeLight.position.set(2.2, 2.5, -13.5);
  const sbHorizonLight = new THREE.PointLight('#e0f2fe', 26, 28, 1.4);
  sbHorizonLight.position.set(0, 3.0, -23.5);
  skybridgeGroup.add(sbTechLight, sbCreativeLight, sbHorizonLight);

  // Lantai utama koridor sepanjang 30 m (z: +5 .. -25)
  const sbFloorMaps = bank.repeatMaps(bank.labTile, 3.0, 14.0);
  const sbFloorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#5a6678',
      map: sbFloorMaps.map,
      normalMap: sbFloorMaps.normalMap,
      roughnessMap: sbFloorMaps.roughnessMap,
      roughness: 0.34,
      metalness: 0.32,
    })
  );
  const sbFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 0.18, 30.0)), sbFloorMat);
  sbFloor.position.set(0, -0.09, -10.0);
  sbFloor.receiveShadow = true;
  skybridgeGroup.add(sbFloor);

  const sbCanvas = document.createElement('canvas');
sbCanvas.width = 256;
sbCanvas.height = 256;
const sbCtx = sbCanvas.getContext('2d')!;
const sbGrad = sbCtx.createRadialGradient(128, 128, 12, 128, 128, 132);
sbGrad.addColorStop(0, '#fff7ed');
sbGrad.addColorStop(0.6, '#e5d4c5');
sbGrad.addColorStop(1, '#3b2d2b');
sbCtx.fillStyle = sbGrad;
sbCtx.fillRect(0, 0, 256, 256);
const sbTex = trackTex(new THREE.CanvasTexture(sbCanvas));
sbTex.colorSpace = THREE.SRGBColorSpace;


  // 2 jalur lantai bercahaya: KIRI = IT & Jaringan (Cyan), KANAN = Kreatif & Freelance (Amber)
  const leftLane = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.018, 28.4)), cyanStripMat);
  leftLane.position.set(-1.72, 0.01, -9.8);
  const rightLane = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 0.018, 28.4)), amberStripMat);
  rightLane.position.set(1.72, 0.01, -9.8);
  skybridgeGroup.add(leftLane, rightLane);

  // Dinding kaca samping koridor melayang
  const sideGlassL = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(30.0, 4.4)), glassPaneMat);
  sideGlassL.rotation.y = Math.PI / 2;
  sideGlassL.position.set(-3.58, 2.2, -10.0);
  const sideGlassR = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(30.0, 4.4)), glassPaneMat);
  sideGlassR.rotation.y = -Math.PI / 2;
  sideGlassR.position.set(3.58, 2.2, -10.0);
  skybridgeGroup.add(sideGlassL, sideGlassR);

  // 8 Rangka portal baja lengkung sepanjang koridor
  for (let i = 0; i < 8; i++) {
    const rz = 2.6 - i * 3.75;
    const ribL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 4.5, 0.18)), matteBlackMat);
    ribL.position.set(-3.55, 2.25, rz);
    const ribR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 4.5, 0.18)), matteBlackMat);
    ribR.position.set(3.55, 2.25, rz);
    const ribTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.28, 0.16, 0.2)), matteBlackMat);
    ribTop.position.set(0, 4.5, rz);
    const railGlowL = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.03, 3.55)), cyanStripMat);
    railGlowL.position.set(-3.46, 4.38, rz - 1.88);
    const railGlowR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.03, 0.03, 3.55)), amberStripMat);
    railGlowR.position.set(3.46, 4.38, rz - 1.88);
    skybridgeGroup.add(ribL, ribR, ribTop);
    if (i < 7) skybridgeGroup.add(railGlowL, railGlowR);
  }

  // Label awal jalur kiri & kanan
  const techHeaderTex = trackTex(
    createTextPlateTexture({
      text: 'IT & JARINGAN',
      subtext: 'SMK TKJ · MIKROTIK · CYBER',
      width: 512,
      height: 112,
      bgColor: 'rgba(8, 22, 38, 0.88)',
      borderColor: 'rgba(56, 189, 248, 0.45)',
      textColor: '#e0f2fe',
      subtextColor: 'rgba(125, 211, 252, 0.85)',
      accentColor: '#38bdf8',
      fontSize: 28,
      subFontSize: 14,
    })
  );
  const creativeHeaderTex = trackTex(
    createTextPlateTexture({
      text: 'KREATIF & FREELANCE',
      subtext: 'EDITING · DESAIN · MICROJOBS',
      width: 512,
      height: 112,
      bgColor: 'rgba(32, 20, 10, 0.88)',
      borderColor: 'rgba(245, 158, 11, 0.45)',
      textColor: '#fef3c7',
      subtextColor: 'rgba(252, 211, 77, 0.85)',
      accentColor: '#f59e0b',
      fontSize: 28,
      subFontSize: 14,
    })
  );
  const techHeader = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.72, 0.38)),
    trackMat(new THREE.MeshStandardMaterial({ map: techHeaderTex, roughness: 0.4 }))
  );
  techHeader.position.set(-2.3, 3.65, -0.5);
  techHeader.rotation.y = 0.25;
  const creativeHeader = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(1.72, 0.38)),
    trackMat(new THREE.MeshStandardMaterial({ map: creativeHeaderTex, roughness: 0.4 }))
  );
  creativeHeader.position.set(2.3, 3.65, -0.5);
  creativeHeader.rotation.y = -0.25;
  skybridgeGroup.add(techHeader, creativeHeader);

  // Totem penanda 6 langkah IT (kiri) dari portfolioData.timeline.tech
  portfolioData.timeline.tech.forEach((entry, idx) => {
    const z = -1.6 - idx * 3.85;
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.036, 1.48, 8)), alumMat);
    pole.position.set(-2.82, 0.74, z);
    const tex = trackTex(createYearTotemTexture(entry.year, entry.role, 'IT & Jaringan', '#38bdf8'));
    const card = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(1.52, 0.72)),
      trackMat(
        new THREE.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: new THREE.Color('#bae6fd'),
          emissiveIntensity: 0.35,
          roughness: 0.35,
        })
      )
    );
    card.position.set(-2.64, 1.66, z);
    card.rotation.y = 0.56;
    skybridgeGroup.add(pole, card);
  });

  // Totem penanda 5 langkah Kreatif (kanan) dari portfolioData.timeline.creative
  portfolioData.timeline.creative.forEach((entry, idx) => {
    const z = -4.0 - idx * 4.25;
    const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.036, 1.48, 8)), alumMat);
    pole.position.set(2.82, 0.74, z);
    const tex = trackTex(createYearTotemTexture(entry.year, entry.role, 'Kreatif & Freelance', '#f59e0b'));
    const card = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(1.52, 0.72)),
      trackMat(
        new THREE.MeshStandardMaterial({
          map: tex,
          emissiveMap: tex,
          emissive: new THREE.Color('#fde68a'),
          emissiveIntensity: 0.35,
          roughness: 0.35,
        })
      )
    );
    card.position.set(2.64, 1.66, z);
    card.rotation.y = -0.56;
    skybridgeGroup.add(pole, card);
  });

  // Cincin gerbang observatorium di ujung Skybridge (bingkai menuju Portal FINALE!)
  const endRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.68, 0.085, 20, 72)), alumMat);
  endRing.position.set(0, 2.25, -24.2);
  const endRingGlow = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(2.44, 0.022, 12, 64)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: new THREE.Color('#e0f2fe'),
        emissiveIntensity: 1.8,
      })
    )
  );
  endRingGlow.position.set(0, 2.25, -24.2);
  skybridgeGroup.add(endRing, endRingGlow);

  // Partikel bintang / cahaya melayang di luar kaca Skybridge
  const sbStarCount = 240;
  const sbStarGeo = trackGeo(new THREE.BufferGeometry());
  const sbStarPos = new Float32Array(sbStarCount * 3);
  const sbStarBase = new Float32Array(sbStarCount * 3);
  const sbStarSeeds = new Float32Array(sbStarCount);
  for (let i = 0; i < sbStarCount; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const sx = side * (4.4 + seeded(i + 601) * 14.0);
    const sy = -2.0 + seeded(i + 619) * 12.0;
    const sz = 4.0 - seeded(i + 641) * 34.0;
    sbStarPos[i * 3] = sbStarBase[i * 3] = sx;
    sbStarPos[i * 3 + 1] = sbStarBase[i * 3 + 1] = sy;
    sbStarPos[i * 3 + 2] = sbStarBase[i * 3 + 2] = sz;
    sbStarSeeds[i] = seeded(i + 661);
  }
  sbStarGeo.setAttribute('position', new THREE.BufferAttribute(sbStarPos, 3));
  const sbStars = new THREE.Points(
    sbStarGeo,
    trackMat(
      new THREE.PointsMaterial({
        map: bank.utility.softGlow,
        color: '#dbeafe',
        size: 0.24,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    )
  );
  skybridgeGroup.add(sbStars);

  // Default tersembunyi sampai diaktifkan SeaCanvas
  labGroup.visible = false;
  galleryGroup.visible = false;
  darkroomGroup.visible = false;
  skybridgeGroup.visible = false;

    const lab: TechWorldEntry = {
    key: 'lab',
    group: labGroup,
    offset: labOffset,
    backgroundHex: '#0b111b',
    fogHex: '#0e1623',
    fogDensity: 0.009,
    povs: [
      {
        pos: new THREE.Vector3(-0.65, 1.64, 2.55),
        lookAt: new THREE.Vector3(-0.35, 1.36, -2.35),
        fov: 48,
      },
    ],
    slot: labSlot,
  };


  const gallery: TechWorldEntry = {
    key: 'gallery',
    group: galleryGroup,
    offset: galleryOffset,
    backgroundHex: '#15171c',
    fogHex: '#181a20',
    fogDensity: 0.022,
        povs: [
      {
        pos: new THREE.Vector3(0.65, 1.72, 2.85),
        lookAt: new THREE.Vector3(0.45, 1.68, -2.35),
        fov: 48,
      },
    ],

    portal: {
      screenMesh: galleryDoorMesh,
      width: doorW,
      height: doorH,
      fallbackMaterial: doorFallbackMat,
      approachLocalPos: new THREE.Vector3(doorX, 1.56, -2.15),
      diveLocalTarget: new THREE.Vector3(doorX, 1.56, -6.45),
      kind: 'door',
    },
  };

  const darkroom: TechWorldEntry = {
    key: 'darkroom',
    group: darkroomGroup,
    offset: darkroomOffset,
    backgroundHex: '#120c0f',
    fogHex: '#150d11',
    fogDensity: 0.024,
    povs: [
      {
        pos: new THREE.Vector3(1.25, 1.72, 2.2),
        lookAt: new THREE.Vector3(-0.85, 1.65, -2.5),
        fov: 46,
      },
    ],
    slot: darkroomSlot,
  };

  const skybridge: TechWorldEntry = {
    key: 'skybridge',
    group: skybridgeGroup,
    offset: skybridgeOffset,
    backgroundHex: '#070e1c',
    fogHex: '#0a1528',
    fogDensity: 0.018,
    povs: [
      {
        pos: new THREE.Vector3(0, 1.85, 3.2),
        lookAt: new THREE.Vector3(0, 1.68, -14.0),
        fov: 50,
      },
      {
        pos: new THREE.Vector3(0, 1.82, -7.8),
        lookAt: new THREE.Vector3(0, 1.65, -24.0),
        fov: 50,
      },
      {
        pos: new THREE.Vector3(0, 1.8, -16.8),
        lookAt: new THREE.Vector3(0, 1.72, -26.5),
        fov: 48,
      },
    ],
  };

  const setVisibility = (activeKeys: Set<string>): void => {
    labGroup.visible = activeKeys.has('lab');
    galleryGroup.visible = activeKeys.has('gallery');
    darkroomGroup.visible = activeKeys.has('darkroom');
    skybridgeGroup.visible = activeKeys.has('skybridge');
  };

  const update = (elapsed: number, themeMix: number): void => {
    labHemi.intensity = 0.58 + themeMix * 0.18;
    galHemi.intensity = 0.62 + themeMix * 0.16;
    drHemi.intensity = 0.42 + themeMix * 0.14;
    sbHemi.intensity = 0.68 + themeMix * 0.22;

    if (labGroup.visible) {
      labLeds.forEach((dot, idx) => {
        const mat = dot.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 0.55 + 1.45 * (Math.sin(elapsed * (3.2 + (idx % 3)) + idx * 1.4) * 0.5 + 0.5);
      });
    }

    if (galleryGroup.visible) {
      doorSpillLight.intensity = 13.0 + Math.sin(elapsed * 1.8) * 2.2;
    }

    if (darkroomGroup.visible) {
      darkroomSlot.rotation.y = elapsed * 0.28;
      aestInnerRing.rotation.z = -elapsed * 0.4;
      aestInnerRing.rotation.x = Math.sin(elapsed * 0.55) * 0.18;
      drSafeLight.intensity = 14.5 + Math.sin(elapsed * 1.4) * 1.8;
    }

    if (skybridgeGroup.visible) {
      endRingGlow.rotation.z = elapsed * 0.22;
      const attr = sbStars.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < sbStarCount; i++) {
        const s = sbStarSeeds[i];
        const bx = sbStarBase[i * 3];
        const by = sbStarBase[i * 3 + 1];
        const bz = sbStarBase[i * 3 + 2];
        attr.setXYZ(
          i,
          bx + Math.sin(elapsed * 0.3 + s * TAU) * 0.18,
          by + Math.cos(elapsed * 0.25 + s * 9.0) * 0.22,
          bz
        );
      }
      attr.needsUpdate = true;
    }
  };

  const dispose = (): void => {
    disposed = true;
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    extraTex.forEach((t) => t.dispose());
  };

  return {
    lab,
    gallery,
    darkroom,
    skybridge,
    setVisibility,
    update,
    dispose,
  };
}
