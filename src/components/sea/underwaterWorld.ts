import * as THREE from 'three';
import type { PbrTextureBank } from './pbrTextures';

export interface UnderwaterUpdateParams {
  elapsed: number;
  waveTime: number;
  themeMix: number; // 0 = malam, 1 = pagi
  uwDeep: THREE.Color;
  uwSurface: THREE.Color;
  sunColor: THREE.Color;
  sunDir: THREE.Vector3;
  cameraPosition: THREE.Vector3;
  submergedFactor: number; // 0 = di atas permukaan, 1 = penuh di bawah laut
}

export interface UnderwaterWorldHandle {
  group: THREE.Group;
  update: (params: UnderwaterUpdateParams) => void;
  dispose: () => void;
}

const TAU = Math.PI * 2;

function seeded(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Menggabungkan array BufferGeometry (position, normal, uv) menjadi 1 geometry non-indexed
 * tanpa ketergantungan helper JSM eksternal.
 */
function mergeSimpleGeometries(sources: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared: THREE.BufferGeometry[] = [];
  let totalVerts = 0;

  for (let i = 0; i < sources.length; i++) {
    const src = sources[i];
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    totalVerts += g.attributes.position.count;
    prepared.push(g);
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (let i = 0; i < prepared.length; i++) {
    const g = prepared[i];
    const pos = g.attributes.position as THREE.BufferAttribute;
    const norm = g.attributes.normal as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute | undefined;
    const count = pos.count;

    for (let v = 0; v < count; v++) {
      const dst3 = (offset + v) * 3;
      const dst2 = (offset + v) * 2;
      positions[dst3] = pos.getX(v);
      positions[dst3 + 1] = pos.getY(v);
      positions[dst3 + 2] = pos.getZ(v);

      normals[dst3] = norm.getX(v);
      normals[dst3 + 1] = norm.getY(v);
      normals[dst3 + 2] = norm.getZ(v);

      if (uv) {
        uvs[dst2] = uv.getX(v);
        uvs[dst2 + 1] = uv.getY(v);
      }
    }

    offset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Fungsi tunggal elevasi dasar laut (amfiteater pasir landai di tengah, ngarai karang naik di tepi).
 * Dipakai bersama oleh pasir, caustics, batu, karang, kelp, dan puing agar nol objek melayang.
 */
function getSeabedHeight(x: number, z: number): number {
  const baseFloor = -9.6;

  // Bukit pasir berombak panjang organik
  const duneLarge = Math.sin(x * 0.1 + z * 0.055) * 0.56 + Math.cos(x * 0.065 - z * 0.11) * 0.42;
  const duneMid = Math.sin(x * 0.24 - z * 0.18 + 0.8) * 0.2 + Math.cos(x * 0.31 + z * 0.27) * 0.14;
  const duneFine = Math.sin(x * 0.72 + z * 0.54) * 0.045;

  // Koridor tengah tetap landai untuk ruang baca judul INTRO
  const sideRise = smoothstep(5.8, 22.0, Math.abs(x)) * 2.85;
  const farBackRise = smoothstep(-14.0, -48.0, z) * 3.4;
  const gentleBowl = smoothstep(22.0, 56.0, Math.hypot(x, z + 6.0)) * 2.2;

  return baseFloor + duneLarge + duneMid + duneFine + sideRise + farBackRise + gentleBowl;
}

/**
 * Membuat TubeGeometry yang meruncing dari radius awal ke akhir secara halus.
 */
function createTaperedTube(
  curve: THREE.CatmullRomCurve3,
  tubularSegs: number,
  radialSegs: number,
  rStart: number,
  rEnd: number,
  pinchMid = 1.0
): THREE.BufferGeometry {
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1, radialSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const stride = radialSegs + 1;

  for (let r = 0; r <= tubularSegs; r++) {
    const t = r / tubularSegs;
    curve.getPointAt(t, center);
    const bulge = 1 + Math.sin(t * Math.PI) * (pinchMid - 1);
    const radius = THREE.MathUtils.lerp(rStart, rEnd, Math.pow(t, 0.85)) * bulge;

    for (let s = 0; s < stride; s++) {
      const idx = r * stride + s;
      dir.set(pos.getX(idx) - center.x, pos.getY(idx) - center.y, pos.getZ(idx) - center.z);
      const len = dir.length() || 1;
      dir.multiplyScalar(radius / len);
      pos.setXYZ(idx, center.x + dir.x, center.y + dir.y, center.z + dir.z);
    }
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Batu karang organik resolusi tinggi (lapisan erosi halus + datar tipis di puncak).
 */
function createSculptedRockGeo(seed: number, detail = 4): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const broad =
      Math.sin(x * 2.2 + seed) * Math.cos(z * 1.9 - seed * 0.6) * 0.24 +
      Math.cos(y * 2.8 + x * 1.4 + seed * 1.3) * 0.14;
    const strata = Math.sin(y * 7.5 + Math.sin(x * 3.1 + z * 2.6 + seed) * 0.7) * 0.055;
    const fine = Math.sin(x * 6.4 - z * 5.2 + seed * 2.1) * Math.cos(y * 5.8 + seed) * 0.045;

    const disp = 1 + broad + strata + fine;
    let ny = y * disp;
    if (ny > 0.54) ny = 0.54 + (ny - 0.54) * 0.42; // Tepi atas sedikit tererosi arus
    if (ny < -0.58) ny = -0.58 + (ny + 0.58) * 0.35; // Dasar lebar agar menancap mantap

    pos.setXYZ(i, x * disp * 1.06, ny, z * disp);

    // Baked vertex AO: sisi bawah gelap teduh, punggung atas menangkap cahaya laut
    const ao = clamp01(0.56 + (ny + 0.55) * 0.42 + strata * 1.4);
    colors[i * 3] = ao * 0.9;
    colors[i * 3 + 1] = ao * 0.98;
    colors[i * 3 + 2] = ao * 1.04;
  }

  pos.needsUpdate = true;
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Lengkungan batu karang alami (natural sea arch) framing kiri-belakang INTRO.
 */
function createSeaArchGeo(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-6.2, -1.2, 0.8),
    new THREE.Vector3(-4.7, 3.2, -0.1),
    new THREE.Vector3(-1.4, 5.8, -0.5),
    new THREE.Vector3(2.2, 5.4, -0.2),
    new THREE.Vector3(5.0, 2.7, 0.4),
    new THREE.Vector3(6.4, -1.4, 1.1),
  ]);
  const geo = createTaperedTube(curve, 36, 16, 2.15, 2.05, 0.66);
  const pos = geo.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const rough =
      Math.sin(vx * 1.3 + vy * 1.8) * 0.28 +
      Math.cos(vz * 2.1 - vx * 0.9) * 0.2 +
      Math.sin(vy * 3.4 + vz * 2.7) * 0.12;
    pos.setXYZ(i, vx + rough * 0.65, vy + rough * 0.45, vz + rough * 0.72);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Satu rumpun kelp 3D utuh: batang utama melengkung + 9 helai daun berlekuk profil V.
 */
function createKelpStalkGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stalkH = 4.2;
  const stalkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.08, stalkH * 0.34, 0.04),
    new THREE.Vector3(-0.06, stalkH * 0.68, -0.05),
    new THREE.Vector3(0.04, stalkH, 0.02),
  ]);

  const stem = createTaperedTube(stalkCurve, 14, 6, 0.045, 0.014, 1.0);
  parts.push(stem);

  const leafCount = 9;
  const attachPt = new THREE.Vector3();

  for (let i = 0; i < leafCount; i++) {
    const t = 0.14 + (i / (leafCount - 1)) * 0.8;
    stalkCurve.getPointAt(t, attachPt);
    const sideAngle = i * 2.38; // Golden-angle phyllotaxis agar helai daun menyebar 3D
    const leafLen = (0.78 + Math.sin(t * Math.PI) * 0.46) * (0.9 + seeded(i + 41) * 0.25);
    const leafWidth = 0.18 + Math.sin(t * Math.PI) * 0.08;

    const blade = new THREE.PlaneGeometry(leafWidth, leafLen, 2, 6);
    // Pindahkan pangkal daun ke (0, 0, 0) mengarah ke +Y
    blade.translate(0, leafLen * 0.5, 0);

    const bPos = blade.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < bPos.count; v++) {
      const bx = bPos.getX(v);
      const by = bPos.getY(v);
      const frac = clamp01(by / leafLen);
      // Runcing tajam di ujung + profil lekukan V + tepi berombak halus
      const widthTaper = Math.sin(Math.pow(frac, 0.65) * Math.PI);
      const nx = bx * widthTaper * 1.18;
      const vCup = Math.abs(bx / (leafWidth * 0.5)) * 0.032 * widthTaper;
      const ruffle = Math.sin(frac * 9.5 + i) * 0.022 * Math.abs(bx / (leafWidth * 0.5));
      const droop = frac * frac * 0.26;
      const arch = Math.sin(frac * Math.PI) * 0.09;
      bPos.setXYZ(v, nx, by * 0.94 - droop * 0.22, vCup + ruffle + arch - droop * 0.55);
    }
    bPos.needsUpdate = true;
    blade.computeVertexNormals();

    const mat = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(0.92 - t * 0.28, sideAngle, (seeded(i + 7) - 0.5) * 0.22, 'YXZ')
    );
    mat.compose(attachPt, q, new THREE.Vector3(1, 1, 1));
    blade.applyMatrix4(mat);
    parts.push(blade);
  }

  const merged = mergeSimpleGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Karang tanduk (staghorn branching coral) prosedural.
 */
function createStaghornCoralGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const mainBranches = 5;

  for (let i = 0; i < mainBranches; i++) {
    const ang = (i / mainBranches) * TAU + seeded(i + 12) * 0.45;
    const h = 0.78 + seeded(i + 24) * 0.48;
    const spread = 0.4 + seeded(i + 36) * 0.28;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.05, 0),
      new THREE.Vector3(Math.cos(ang) * spread * 0.35, h * 0.44, Math.sin(ang) * spread * 0.35),
      new THREE.Vector3(Math.cos(ang) * spread, h, Math.sin(ang) * spread),
    ]);
    parts.push(createTaperedTube(curve, 10, 7, 0.095, 0.032, 1.0));

    // Cabang garpu sekunder
    const forkPt = curve.getPointAt(0.54);
    const subAng = ang + (i % 2 === 0 ? 0.55 : -0.55);
    const subCurve = new THREE.CatmullRomCurve3([
      forkPt.clone(),
      new THREE.Vector3(
        forkPt.x + Math.cos(subAng) * 0.2,
        forkPt.y + 0.22,
        forkPt.z + Math.sin(subAng) * 0.2
      ),
      new THREE.Vector3(
        forkPt.x + Math.cos(subAng) * 0.36,
        forkPt.y + 0.42,
        forkPt.z + Math.sin(subAng) * 0.36
      ),
    ]);
    parts.push(createTaperedTube(subCurve, 8, 6, 0.058, 0.022, 1.0));
  }

  const merged = mergeSimpleGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Karang piring berlapis (layered table coral).
 */
function createTableCoralGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const tiers = [
    { y: 0.44, r: 0.92, ox: 0, oz: 0 },
    { y: 0.66, r: 0.56, ox: 0.24, oz: -0.14 },
    { y: 0.28, r: 0.64, ox: -0.28, oz: 0.18 },
  ];

  // Batang penopang
  const stem = new THREE.CylinderGeometry(0.16, 0.28, 0.52, 10);
  stem.translate(0, 0.22, 0);
  parts.push(stem);

  tiers.forEach((tier, tIdx) => {
    const disc = new THREE.CylinderGeometry(tier.r, tier.r * 0.68, 0.09, 22, 1);
    const p = disc.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const rad = Math.hypot(vx, vz);
      const ang = Math.atan2(vz, vx);
      const rimWave = Math.sin(ang * 7 + tIdx * 1.4) * 0.075 * (rad / tier.r);
      const cup = (rad / tier.r) * (rad / tier.r) * 0.06;
      const radialJagged = 1 + Math.sin(ang * 5 + tIdx) * 0.08 + Math.cos(ang * 11 - tIdx) * 0.04;
      p.setXYZ(i, vx * radialJagged, vy + cup + rimWave, vz * radialJagged);
    }
    p.needsUpdate = true;
    disc.computeVertexNormals();
    disc.translate(tier.ox, tier.y, tier.oz);
    parts.push(disc);
  });

  const merged = mergeSimpleGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

/**
 * Ikan pelagis 3D ramping (menghadap +Z: hidung di +0.44, ekor garpu di -0.56).
 */
function createFishGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const body = new THREE.SphereGeometry(0.16, 12, 10);
  const bPos = body.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i);
    const y = bPos.getY(i);
    const z = bPos.getZ(i);
    // Normalisasi -1..1 pada sumbu Z agar badan jadi aerodinamis meruncing ke ekor
    const zn = z / 0.16;
    const widthScale = zn > 0 ? 0.56 : Math.max(0.2, 0.56 * (1 + zn * 0.68));
    const heightScale = zn > 0 ? 0.96 : Math.max(0.32, 0.96 * (1 + zn * 0.62));
    const newZ = zn > 0 ? zn * 0.36 : zn * 0.44;
    bPos.setXYZ(i, x * widthScale, y * heightScale, newZ);
  }
  bPos.needsUpdate = true;
  body.computeVertexNormals();
  parts.push(body);

  // Sirip ekor garpu (caudal fin)
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0.035);
  tailShape.lineTo(-0.22, 0.18);
  tailShape.lineTo(-0.14, 0.0);
  tailShape.lineTo(-0.22, -0.18);
  tailShape.lineTo(0, -0.035);
  tailShape.closePath();
  const tail = new THREE.ShapeGeometry(tailShape, 1);
  // Rotate agar bidang sirip berada di bidang Y-Z mengarah ke -Z
  tail.rotateY(Math.PI / 2);
  tail.translate(0, 0, -0.39);
  parts.push(tail);

  // Sirip punggung (dorsal fin)
  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(0.08, 0.0);
  dorsalShape.lineTo(-0.12, 0.11);
  dorsalShape.lineTo(-0.2, 0.0);
  dorsalShape.closePath();
  const dorsal = new THREE.ShapeGeometry(dorsalShape, 1);
  dorsal.rotateY(Math.PI / 2);
  dorsal.translate(0, 0.11, 0.0);
  parts.push(dorsal);

  // Sirip samping kanan-kiri (pectoral fins)
  for (const side of [-1, 1]) {
    const pec = new THREE.PlaneGeometry(0.14, 0.075, 1, 1);
    pec.rotateX(-Math.PI * 0.42);
    pec.rotateY(side * 0.52);
    pec.translate(side * 0.09, -0.03, 0.08);
    parts.push(pec);
  }

  const merged = mergeSimpleGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

export function createUnderwaterWorld(bank: PbrTextureBank): UnderwaterWorldHandle {
  const group = new THREE.Group();
  group.name = 'underwater-world-hd';

  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  // ========== 1. Pencahayaan Khusus Bawah Laut (Terisolasi di dalam group) ==========
  const hemiLight = new THREE.HemisphereLight('#5bd8eb', '#0b2c3f', 1.35);
  group.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#b9f1ff', 1.85);
  keyLight.position.set(16, 26, 12);
  group.add(keyLight);

  // Rim light dari atas-belakang agar punggung batu, karang & lengkungan tampak tajam 3D
  const rimLight = new THREE.DirectionalLight('#86e8ff', 1.05);
  rimLight.position.set(-14, 18, -26);
  group.add(rimLight);

  // Pool light lembut di cekungan pasir tengah untuk menonjolkan kontur bukit pasir
  const poolLight = new THREE.PointLight('#6ce4f5', 18, 42, 1.5);
  poolLight.position.set(0, -3.2, -3.5);
  group.add(poolLight);

  // ========== 2. Bukit Pasir Dasar Laut PBR HD ==========
  const sandSize = 156;
  const sandSegs = 128;
  const seabedGeo = trackGeo(new THREE.PlaneGeometry(sandSize, sandSize, sandSegs, sandSegs));
  seabedGeo.rotateX(-Math.PI / 2);

  const sbPos = seabedGeo.attributes.position as THREE.BufferAttribute;
  const sbColors = new Float32Array(sbPos.count * 3);
  for (let i = 0; i < sbPos.count; i++) {
    const x = sbPos.getX(i);
    const z = sbPos.getZ(i);
    const y = getSeabedHeight(x, z);
    sbPos.setY(i, y);

    // Subtle baked AO & depth tone: lembah agak teduh, puncak bukit & koridor tengah sedikit cerah
    const ridgeGlow = clamp01((y + 10.4) * 0.24);
    const centerGlow = 1 - smoothstep(4.0, 22.0, Math.hypot(x * 0.9, z + 5.0));
    const lum = 0.62 + ridgeGlow * 0.26 + centerGlow * 0.22;
    sbColors[i * 3] = lum * 0.62;
    sbColors[i * 3 + 1] = lum * 0.9;
    sbColors[i * 3 + 2] = lum * 1.02;
  }
  sbPos.needsUpdate = true;
  seabedGeo.setAttribute('color', new THREE.BufferAttribute(sbColors, 3));
  seabedGeo.computeVertexNormals();

  const sandMaps = bank.repeatMaps(bank.sand, 20, 20);
  const seabedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      map: sandMaps.map,
      normalMap: sandMaps.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: sandMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.4,
    })
  );
  const seabedMesh = new THREE.Mesh(seabedGeo, seabedMat);
  seabedMesh.receiveShadow = true;
  group.add(seabedMesh);

  // ========== 3. Proyeksi Voronoi Caustics Ganda Halus (Mengikuti Kontur Bukit Pasir!) ==========
  const causticsUniforms = {
    uTex: { value: bank.utility.caustics as THREE.Texture },
    uTime: { value: 0 },
    uColor: { value: new THREE.Color('#7ee8ff') },
    uIntensity: { value: 0.72 },
    uFogColor: { value: new THREE.Color('#042338') },
  };
  const causticsMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: causticsUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vNormal;
        void main() {
          vec3 displaced = position + normal * 0.045;
          vec4 wp = modelMatrix * vec4(displaced, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex;
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec3 vWorldPos;
        varying vec3 vNormal;

        void main() {
          vec2 p = vWorldPos.xz * 0.056;
          vec2 uvA = p + vec2(uTime * 0.032, -uTime * 0.021);
          vec2 uvB = mat2(0.82, -0.57, 0.57, 0.82) * (p * 1.24) + vec2(-uTime * 0.026, uTime * 0.034);

          vec3 cA = texture2D(uTex, uvA).rgb;
          vec3 cB = texture2D(uTex, uvB).rgb;
          // Kombinasi lembut agar pola terlihat organik & tidak berulang kasar
          float web = max(cA.g * cB.g * 1.9, (cA.g + cB.g) * 0.34);
          web = pow(clamp(web, 0.0, 1.0), 1.45);

          float slopeMask = smoothstep(0.18, 0.92, normalize(vNormal).y);
          float dist = length(cameraPosition - vWorldPos);
          float distFade = 1.0 - smoothstep(14.0, 56.0, dist);
          float centerFocus = 0.55 + 0.45 * (1.0 - smoothstep(4.0, 28.0, length(vWorldPos.xz + vec2(0.0, 4.0))));

          float alpha = web * slopeMask * distFade * centerFocus * uIntensity;
          gl_FragColor = vec4(uColor * alpha, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
  );
  const causticsMesh = new THREE.Mesh(seabedGeo, causticsMat);
  causticsMesh.renderOrder = 1;
  group.add(causticsMesh);

  // ========== 4. Ngarai Karang PBR, Sea Arch, & Puing Pondasi Dermaga Tua ==========
  const coralStoneMaps = bank.repeatMaps(bank.coralStone, 2.5, 2.5);
  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#a8c2cc',
      vertexColors: true,
      map: coralStoneMaps.map,
      normalMap: coralStoneMaps.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: coralStoneMaps.roughnessMap,
      roughness: 0.94,
      metalness: 0.05,
    })
  );

  const graniteMaps = bank.repeatMaps(bank.granite, 3.0, 2.5);
  const archMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#95b4c4',
      map: graniteMaps.map,
      normalMap: graniteMaps.normalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: graniteMaps.roughnessMap,
      roughness: 0.92,
      metalness: 0.06,
    })
  );

  const rockGeos = [
    trackGeo(createSculptedRockGeo(1.7, 4)),
    trackGeo(createSculptedRockGeo(6.4, 4)),
    trackGeo(createSculptedRockGeo(11.9, 4)),
  ];

  // Sea Arch megah di sisi kiri-belakang (memberi siluet kedalaman 3D sinematik!)
  const archGeo = trackGeo(createSeaArchGeo());
  const archMesh = new THREE.Mesh(archGeo, archMat);
  const archBaseY = getSeabedHeight(-11.8, -21.5);
  archMesh.position.set(-11.8, archBaseY - 0.6, -21.5);
  archMesh.rotation.y = 0.48;
  group.add(archMesh);

  // Daftar tebing & bongkahan karang samping — koridor tengah dibiarkan bersih untuk teks
  const boulderSpecs: [number, number, number, number, number, number][] = [
    // Flank kiri
    [-11.2, -3.5, 4.4, 2.4, 3.8, 0.4],
    [-8.6, 2.4, 2.8, 1.45, 2.4, 1.2],
    [-15.6, -11.5, 6.2, 4.1, 5.2, 2.1],
    [-19.5, -20.5, 7.6, 5.4, 6.1, 0.9],
    [-6.6, -14.8, 3.2, 1.8, 2.9, 1.7],
    // Flank kanan
    [11.4, -4.2, 4.6, 2.6, 3.9, 1.8],
    [8.2, 3.0, 2.5, 1.35, 2.2, 0.7],
    [15.4, -12.6, 6.4, 4.3, 5.0, 2.6],
    [20.2, -22.5, 7.8, 5.2, 6.4, 1.4],
    [7.2, -16.2, 3.8, 2.1, 3.2, 0.5],
    // Latar belakang berlapis (depth parallax)
    [-2.8, -28.0, 6.8, 3.8, 4.8, 1.1],
    [7.5, -31.5, 8.2, 4.8, 5.8, 2.3],
    [-14.5, -35.0, 9.5, 5.8, 6.8, 0.3],
  ];

  const coralAnchorPositions: THREE.Vector3[] = [];
  boulderSpecs.forEach(([bx, bz, sx, sy, sz, ry], idx) => {
    const by = getSeabedHeight(bx, bz);
    const mesh = new THREE.Mesh(rockGeos[idx % rockGeos.length], rockMat);
    mesh.position.set(bx, by + sy * 0.24 - 0.55, bz);
    mesh.rotation.set(0.05, ry, -0.04);
    mesh.scale.set(sx, sy, sz);
    group.add(mesh);

    if (idx < 10) {
      coralAnchorPositions.push(new THREE.Vector3(bx, by + sy * 0.56, bz));
    }
  });

  // Puing dermaga tua & cincin tambat kapal di kanan-depan (easter egg koneksi CH 00 di atas!)
  const concreteMaps = bank.repeatMaps(bank.concrete, 1.5, 1.5);
  const ruinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#9db1ba',
      map: concreteMaps.map,
      normalMap: concreteMaps.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: concreteMaps.roughnessMap,
      roughness: 0.9,
      metalness: 0.08,
    })
  );
  const rustMetalMaps = bank.repeatMaps(bank.brushedMetal, 1.2, 1.2);
  const ringMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#8e9ea6',
      map: rustMetalMaps.map,
      normalMap: rustMetalMaps.normalMap,
      roughnessMap: rustMetalMaps.roughnessMap,
      roughness: 0.68,
      metalness: 0.58,
    })
  );

  const ruinGroup = new THREE.Group();
  const ruinX = 7.6;
  const ruinZ = -7.8;
  ruinGroup.position.set(ruinX, getSeabedHeight(ruinX, ruinZ) - 0.12, ruinZ);
  ruinGroup.rotation.set(0.14, -0.52, -0.18);

  const slab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 1.05, 1.8)), ruinMat);
  slab.position.set(0, 0.35, 0);
  ruinGroup.add(slab);

  const bollard = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.3, 0.85, 16)), ruinMat);
  bollard.position.set(-0.65, 1.1, 0.25);
  ruinGroup.add(bollard);

  const mooringRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.32, 0.065, 10, 24)), ringMat);
  mooringRing.position.set(0.55, 0.86, 0.92);
  mooringRing.rotation.x = 0.65;
  ruinGroup.add(mooringRing);

  // Tiang kayu dermaga patah tenggelam tipis di dekat blok beton
  const woodMaps = bank.repeatMaps(bank.dockDeck, 1, 2);
  const submergedWoodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#6e7b7d',
      map: woodMaps.map,
      normalMap: woodMaps.normalMap,
      roughnessMap: woodMaps.roughnessMap,
      roughness: 0.92,
      metalness: 0.04,
    })
  );
  const brokenPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.22, 3.8, 14)), submergedWoodMat);
  brokenPost.position.set(1.45, 1.25, -0.6);
  brokenPost.rotation.set(-0.22, 0.2, 0.34);
  ruinGroup.add(brokenPost);

  group.add(ruinGroup);

  // ========== 5. Terumbu Karang 3D (Staghorn + Table Coral) ==========
  const stagGeo = trackGeo(createStaghornCoralGeo());
  const tableGeo = trackGeo(createTableCoralGeo());
  const coralMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.82,
      metalness: 0.04,
      normalMap: coralStoneMaps.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
    })
  );

  const coralPalette = [
    new THREE.Color('#478f96'), // Deep reef teal
    new THREE.Color('#9c6e68'), // Muted terracotta rose
    new THREE.Color('#668f78'), // Sage sea-moss
    new THREE.Color('#9b8d6b'), // Warm sandy ochre
    new THREE.Color('#5a7194'), // Slate marine indigo
  ];

  const stagCount = 34;
  const stagMesh = new THREE.InstancedMesh(stagGeo, coralMat, stagCount);
  const tableCount = 18;
  const tableMesh = new THREE.InstancedMesh(tableGeo, coralMat, tableCount);
  const tmpDummy = new THREE.Object3D();

  for (let i = 0; i < stagCount; i++) {
    const anchor = coralAnchorPositions[i % coralAnchorPositions.length];
    const spreadAng = seeded(i + 201) * TAU;
    const spreadRad = 0.6 + seeded(i + 219) * 2.2;
    const cx = anchor.x + Math.cos(spreadAng) * spreadRad;
    const cz = anchor.z + Math.sin(spreadAng) * spreadRad;
    // Hindari koridor tengah
    const safeX = Math.abs(cx) < 5.6 ? Math.sign(cx || 1) * 5.8 : cx;
    const cy = Math.max(getSeabedHeight(safeX, cz) - 0.05, anchor.y - 1.15);

    tmpDummy.position.set(safeX, cy, cz);
    tmpDummy.rotation.set(
      (seeded(i + 231) - 0.5) * 0.2,
      seeded(i + 247) * TAU,
      (seeded(i + 259) - 0.5) * 0.2
    );
    const sc = 0.72 + seeded(i + 271) * 0.92;
    tmpDummy.scale.setScalar(sc);
    tmpDummy.updateMatrix();
    stagMesh.setMatrixAt(i, tmpDummy.matrix);
    stagMesh.setColorAt(i, coralPalette[i % coralPalette.length]);
  }
  stagMesh.instanceMatrix.needsUpdate = true;
  if (stagMesh.instanceColor) stagMesh.instanceColor.needsUpdate = true;
  group.add(stagMesh);

  for (let i = 0; i < tableCount; i++) {
    const anchor = coralAnchorPositions[(i * 2) % coralAnchorPositions.length];
    const ox = (seeded(i + 301) - 0.5) * 3.4;
    const oz = (seeded(i + 317) - 0.5) * 2.8;
    const cx = anchor.x + ox;
    const safeX = Math.abs(cx) < 6.0 ? Math.sign(cx || 1) * 6.2 : cx;
    const cz = anchor.z + oz;
    const cy = getSeabedHeight(safeX, cz) - 0.08;

    tmpDummy.position.set(safeX, cy, cz);
    tmpDummy.rotation.set(0, seeded(i + 331) * TAU, 0);
    tmpDummy.scale.setScalar(0.8 + seeded(i + 349) * 0.95);
    tmpDummy.updateMatrix();
    tableMesh.setMatrixAt(i, tmpDummy.matrix);
    tableMesh.setColorAt(i, coralPalette[(i + 2) % coralPalette.length]);
  }
  tableMesh.instanceMatrix.needsUpdate = true;
  if (tableMesh.instanceColor) tableMesh.instanceColor.needsUpdate = true;
  group.add(tableMesh);

  // ========== 6. Hutan Kelp 3D Multi-Frond (1 Draw Call GPU Sway) ==========
  const kelpCount = 96;
  const kelpGeo = trackGeo(createKelpStalkGeo());
  const kelpUniforms = {
    uTime: { value: 0 },
    uLightDir: { value: new THREE.Vector3(0.4, 0.85, 0.35).normalize() },
    uBaseColor: { value: new THREE.Color('#0a2d2b') },
    uTipColor: { value: new THREE.Color('#2ca388') },
    uFogColor: { value: new THREE.Color('#042338') },
  };
  const kelpMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: kelpUniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying float vH;
        varying float vSeed;
        varying vec3 vNormal;
        varying vec3 vWorldPos;

        void main() {
          vec3 pos = position;
          float h = clamp(pos.y / 4.2, 0.0, 1.0);
          float px = instanceMatrix[3][0];
          float pz = instanceMatrix[3][2];
          float ph = px * 0.38 + pz * 0.29;
          float sway = pow(h, 1.38);

          pos.x += sin(uTime * 1.15 + h * 3.1 + ph) * 0.56 * sway;
          pos.z += cos(uTime * 0.92 + h * 2.4 + ph * 1.2) * 0.3 * sway;
          // Flutter daun lembut
          pos.y += sin(uTime * 1.8 + ph * 2.0 + pos.x * 2.0) * 0.04 * sway;

          vec4 wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
          vH = h;
          vSeed = fract(sin(px * 12.98 + pz * 78.23) * 43758.5453);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uLightDir;
        uniform vec3 uBaseColor;
        uniform vec3 uTipColor;
        uniform vec3 uFogColor;
        varying float vH;
        varying float vSeed;
        varying vec3 vNormal;
        varying vec3 vWorldPos;

        void main() {
          vec3 N = normalize(vNormal);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uLightDir);

          vec3 tint = mix(uBaseColor, uTipColor, smoothstep(0.05, 0.92, vH));
          tint *= 0.85 + vSeed * 0.3;

          float diff = 0.45 + 0.55 * max(dot(N, L), 0.0);
          // Cahaya matahari tembus daun kelp (subsurface translucent rim!)
          float sss = pow(max(dot(V, -L), 0.0), 2.5) * 0.48 * smoothstep(0.2, 0.95, vH);
          vec3 col = tint * diff + uTipColor * sss;

          float dist = length(cameraPosition - vWorldPos);
          float fogAmt = 1.0 - exp(-pow(dist * 0.032, 2.0));
          col = mix(col, uFogColor, clamp(fogAmt, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
  );

  const kelpMesh = new THREE.InstancedMesh(kelpGeo, kelpMat, kelpCount);
  for (let i = 0; i < kelpCount; i++) {
    const sideSign = i % 2 === 0 ? -1 : 1;
    const kx = sideSign * (6.2 + seeded(i + 401) * 14.5);
    const kz = 5.0 - seeded(i + 419) * 32.0;
    const ky = getSeabedHeight(kx, kz) - 0.14;
    const scaleY = 0.65 + seeded(i + 439) * 1.15;
    const scaleXZ = 0.82 + seeded(i + 461) * 0.46;
    tmpDummy.position.set(kx, ky, kz);
    tmpDummy.rotation.set(0, seeded(i + 479) * TAU, 0);
    tmpDummy.scale.set(scaleXZ, scaleY, scaleXZ);
    tmpDummy.updateMatrix();
    kelpMesh.setMatrixAt(i, tmpDummy.matrix);
  }
  kelpMesh.instanceMatrix.needsUpdate = true;
  group.add(kelpMesh);

  // ========== 7. Kawanan Ikan Pelagis 3D (2 Arus Oval dengan Kibasan Ekor GLSL) ==========
  const fishCount = 76;
  const fishGeo = trackGeo(createFishGeo());
  const fishUniforms = {
    uTime: { value: 0 },
    uLightDir: { value: new THREE.Vector3(0.4, 0.85, 0.3).normalize() },
    uSunColor: { value: new THREE.Color('#ccf4ff') },
    uFogColor: { value: new THREE.Color('#042338') },
  };
  const fishMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: fishUniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying float vLocalY;

        void main() {
          vec3 pos = position;
          float phase = instanceMatrix[3][0] * 1.9 + instanceMatrix[3][2] * 1.3;
          // Ekor di sisi -Z bergoyang luwes, hidung di +Z tetap stabil
          float flex = pow(smoothstep(0.24, -0.54, pos.z), 1.35);
          pos.x += sin(uTime * 8.4 + phase - pos.z * 5.2) * 0.085 * flex;

          vec4 wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
          vLocalY = pos.y;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uLightDir;
        uniform vec3 uSunColor;
        uniform vec3 uFogColor;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying float vLocalY;

        void main() {
          vec3 N = normalize(vNormal);
          if (!gl_FrontFacing) N = -N;
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uLightDir);

          // Punggung biru-toska gelap, perut perak terang
          vec3 backCol = vec3(0.08, 0.28, 0.42);
          vec3 bellyCol = vec3(0.62, 0.84, 0.92);
          vec3 base = mix(bellyCol, backCol, smoothstep(-0.08, 0.1, vLocalY));

          float diff = 0.42 + 0.58 * max(dot(N, L), 0.0);
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 42.0) * 0.95;
          float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.42;

          vec3 col = base * diff + uSunColor * (spec + rim);
          float dist = length(cameraPosition - vWorldPos);
          float fogAmt = 1.0 - exp(-pow(dist * 0.032, 2.0));
          col = mix(col, uFogColor, clamp(fogAmt, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
  );

  interface FishState {
    school: 0 | 1;
    angleOffset: number;
    speed: number;
    radX: number;
    radZ: number;
    yBase: number;
    yBob: number;
    scale: number;
    dir: 1 | -1;
  }

  const fishStates: FishState[] = Array.from({ length: fishCount }, (_, i) => {
    const school: 0 | 1 = i < 42 ? 0 : 1;
    return {
      school,
      angleOffset: (i / (school === 0 ? 42 : 34)) * TAU + (seeded(i + 501) - 0.5) * 0.35,
      speed: (school === 0 ? 0.22 : 0.17) + (seeded(i + 521) - 0.5) * 0.04,
      radX: (school === 0 ? 7.8 : 11.4) + (seeded(i + 541) - 0.5) * 2.1,
      radZ: (school === 0 ? 5.2 : 6.4) + (seeded(i + 561) - 0.5) * 1.4,
      yBase: school === 0 ? -5.6 + (seeded(i + 581) - 0.5) * 1.4 : -3.4 + (seeded(i + 601) - 0.5) * 1.3,
      yBob: 0.22 + seeded(i + 621) * 0.26,
      scale: 0.68 + seeded(i + 641) * 0.62,
      dir: school === 0 ? 1 : -1,
    };
  });

  const fishMesh = new THREE.InstancedMesh(fishGeo, fishMat, fishCount);
  group.add(fishMesh);

  // ========== 8. God-Rays Volumetrik Bertepi Halus (Tanpa Garis Kerucut!) ==========
  const rayUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color('#9ceaff') },
    uOpacity: { value: 0.16 },
  };
  const rayMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: rayUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vWorldPos;

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 N = normalize(vNormal);
          // Hilangkan tepi keras saat sheet dilihat miring tipis
          float facing = pow(abs(dot(N, V)), 1.45);
          // Lengkung halus di kiri-kanan
          float horiz = pow(sin(vUv.x * 3.14159265), 2.1);
          // Kuat di permukaan atas (vUv.y = 1), meredup halus menyentuh pasir
          float vert = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.72, vUv.y) * (0.45 + 0.55 * vUv.y);
          // Pita cahaya bergoyang halus mengikuti riak permukaan
          float shafts = 0.62 + 0.38 * sin(vUv.x * 16.0 + uTime * 0.55 + sin(vUv.y * 2.5 - uTime * 0.35));

          float alpha = facing * horiz * vert * shafts * uOpacity;
          gl_FragColor = vec4(uColor * alpha, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
  );

  const raySheetGeo = trackGeo(new THREE.PlaneGeometry(6.8, 17.5, 1, 1));
  const rayAnchors: { mesh: THREE.Mesh; baseRotZ: number; phase: number }[] = [];
  for (let i = 0; i < 9; i++) {
    const spread = (i - 4) * 3.6 + (seeded(i + 701) - 0.5) * 1.4;
    const zPos = -4.2 - seeded(i + 719) * 18.0;
    const mesh = new THREE.Mesh(raySheetGeo, rayMat);
    mesh.position.set(spread, -4.4, zPos);
    const rotZ = -0.28 + (seeded(i + 733) - 0.5) * 0.16;
    mesh.rotation.set(0.08, (seeded(i + 747) - 0.5) * 0.45, rotZ);
    mesh.scale.set(0.75 + seeded(i + 761) * 0.85, 1.0, 1.0);
    mesh.renderOrder = 2;
    group.add(mesh);
    rayAnchors.push({ mesh, baseRotZ: rotZ, phase: seeded(i + 773) * TAU });
  }

  // ========== 9. Gelembung Kaca Ber-Fresnel (Spiral Halus dari Celah Karang & Puing) ==========
  const bubbleCount = 160;
  const bubbleGeo = trackGeo(new THREE.SphereGeometry(0.072, 12, 10));
  const bubbleUniforms = {
    uColor: { value: new THREE.Color('#c8f4ff') },
    uFogColor: { value: new THREE.Color('#042338') },
  };
  const bubbleMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: bubbleUniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform vec3 uFogColor;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        void main() {
          vec3 N = normalize(vNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.3);
          float spec = pow(max(dot(reflect(-V, N), normalize(vec3(0.4, 0.85, 0.35))), 0.0), 28.0);
          vec3 col = mix(uColor * 0.72, vec3(1.0), spec * 0.85);
          float dist = length(cameraPosition - vWorldPos);
          float fade = 1.0 - smoothstep(14.0, 42.0, dist);
          float alpha = clamp((fresnel * 0.62 + spec * 0.75 + 0.08) * fade, 0.0, 0.88);
          col = mix(col, uFogColor, smoothstep(18.0, 42.0, dist) * 0.6);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
  );

  const bubbleMesh = new THREE.InstancedMesh(bubbleGeo, bubbleMat, bubbleCount);
  const bubbleSeeds = Array.from({ length: bubbleCount }, (_, i) => {
    const isPlume = i < 55;
    const ox = isPlume ? ruinX + (seeded(i + 801) - 0.5) * 1.4 : (seeded(i + 809) - 0.5) * 26;
    const oz = isPlume ? ruinZ + (seeded(i + 821) - 0.5) * 1.2 : 6.0 - seeded(i + 829) * 28.0;
    return {
      x: ox,
      z: oz,
      yMin: getSeabedHeight(ox, oz) + 0.15,
      speed: 0.42 + seeded(i + 841) * 0.78,
      scale: 0.35 + seeded(i + 857) * 1.12,
      phase: seeded(i + 877) * TAU,
      drift: 0.14 + seeded(i + 887) * 0.24,
    };
  });
  bubbleMesh.renderOrder = 3;
  group.add(bubbleMesh);

  // ========== 10. Marine Snow / Partikel Plankton Halus ==========
  const snowCount = 420;
  const snowGeo = trackGeo(new THREE.BufferGeometry());
  const snowPos = new Float32Array(snowCount * 3);
  const snowSeed = new Float32Array(snowCount);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (seeded(i + 901) - 0.5) * 38;
    snowPos[i * 3 + 1] = -9.2 + seeded(i + 919) * 9.0;
    snowPos[i * 3 + 2] = 10.0 - seeded(i + 937) * 36.0;
    snowSeed[i] = seeded(i + 953);
  }
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  snowGeo.setAttribute('aSeed', new THREE.BufferAttribute(snowSeed, 1));

  const snowUniforms = {
    uTex: { value: bank.utility.softGlow as THREE.Texture },
    uTime: { value: 0 },
    uColor: { value: new THREE.Color('#c8f0ff') },
    uOpacity: { value: 0.42 },
  };
  const snowMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: snowUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSeed;
        uniform float uTime;
        varying float vTwinkle;
        void main() {
          vec3 p = position;
          float t = uTime * (0.35 + aSeed * 0.35) + aSeed * 6.2831;
          p.x += sin(t * 0.72) * 0.6;
          p.y += sin(t * 0.45) * 0.38;
          p.z += cos(t * 0.55) * 0.45;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float size = mix(1.4, 3.6, aSeed);
          gl_PointSize = clamp(size * (38.0 / max(1.0, -mv.z)), 1.4, 7.5);
          vTwinkle = 0.45 + 0.55 * sin(uTime * 1.4 + aSeed * 19.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vTwinkle;
        void main() {
          float glow = texture2D(uTex, gl_PointCoord).a;
          float alpha = glow * vTwinkle * uOpacity;
          gl_FragColor = vec4(uColor * alpha, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
  );
  const snowPoints = new THREE.Points(snowGeo, snowMat);
  snowPoints.renderOrder = 3;
  group.add(snowPoints);

  // Scratch vectors (nol alokasi GC tiap frame)
  const tmpTarget = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();

  const update = (params: UnderwaterUpdateParams): void => {
    const {
      elapsed,
      waveTime,
      themeMix,
      uwDeep,
      uwSurface,
      sunColor,
      sunDir,
      submergedFactor,
    } = params;

    // Update pencahayaan & warna mengikuti mode Malam <-> Pagi
    hemiLight.color.copy(uwSurface).lerp(sunColor, 0.28 + themeMix * 0.16);
    hemiLight.groundColor.copy(uwDeep).multiplyScalar(1.35);
    hemiLight.intensity = 1.15 + themeMix * 0.52;

    keyLight.color.copy(sunColor).lerp(uwSurface, 0.34);
    keyLight.position.set(sunDir.x * 24 + 8, Math.max(14, sunDir.y * 28), 14);
    keyLight.intensity = 1.55 + themeMix * 0.65;

    rimLight.color.copy(uwSurface);
    rimLight.intensity = 0.85 + themeMix * 0.32;

    poolLight.color.copy(uwSurface).lerp(sunColor, 0.25);
    poolLight.intensity = 14 + themeMix * 10;

    // Caustics Voronoi ganda mengikuti gerak gelombang di atas permukaan
    causticsUniforms.uTime.value = waveTime;
    causticsUniforms.uColor.value.copy(uwSurface).lerp(sunColor, 0.45);
    causticsUniforms.uIntensity.value = 0.54 + themeMix * 0.34;
    causticsUniforms.uFogColor.value.copy(uwDeep);

    // Kelp 3D bergoyang
    kelpUniforms.uTime.value = elapsed;
    kelpUniforms.uLightDir.value.copy(keyLight.position).normalize();
    kelpUniforms.uFogColor.value.copy(uwDeep);
    kelpUniforms.uTipColor.value.set(themeMix > 0.5 ? '#35bf9d' : '#289e86');

    // Kawanan ikan pelagis bergerak melintasi jalur oval & mengarah tepat ke vektor kecepatan
    fishUniforms.uTime.value = elapsed;
    fishUniforms.uLightDir.value.copy(keyLight.position).normalize();
    fishUniforms.uSunColor.value.copy(sunColor);
    fishUniforms.uFogColor.value.copy(uwDeep);

    for (let i = 0; i < fishCount; i++) {
      const f = fishStates[i];
      const ang = f.angleOffset + elapsed * f.speed * f.dir;
      const centerX = f.school === 0 ? -4.4 : 2.8;
      const centerZ = f.school === 0 ? -12.0 : -15.5;
      const x = centerX + Math.cos(ang) * f.radX;
      const z = centerZ + Math.sin(ang) * f.radZ;
      const y = f.yBase + Math.sin(elapsed * 0.9 + f.angleOffset * 2.0) * f.yBob;

      // Titik sedikit di depan agar lookAt mengarahkan hidung (+Z) sesuai lintasan
      const nextAng = ang + 0.08 * f.dir;
      tmpTarget.set(
        centerX + Math.cos(nextAng) * f.radX,
        f.yBase + Math.sin((elapsed + 0.08) * 0.9 + f.angleOffset * 2.0) * f.yBob,
        centerZ + Math.sin(nextAng) * f.radZ
      );
      tmpPos.set(x, y, z);

      tmpDummy.position.copy(tmpPos);
      tmpDummy.lookAt(tmpTarget);
      tmpDummy.scale.setScalar(f.scale);
      tmpDummy.updateMatrix();
      fishMesh.setMatrixAt(i, tmpDummy.matrix);
    }
    fishMesh.instanceMatrix.needsUpdate = true;

    // God-rays lembut bergoyang
    rayUniforms.uTime.value = elapsed;
    rayUniforms.uColor.value.copy(sunColor).lerp(uwSurface, 0.5);
    rayUniforms.uOpacity.value = (0.11 + themeMix * 0.065) * clamp01(submergedFactor * 1.15);
    for (let i = 0; i < rayAnchors.length; i++) {
      const r = rayAnchors[i];
      r.mesh.rotation.z = r.baseRotZ + Math.sin(elapsed * 0.28 + r.phase) * 0.045;
    }

    // Gelembung kaca naik spiral sampai permukaan y = -0.3
    bubbleUniforms.uColor.value.copy(sunColor).lerp(uwSurface, 0.35);
    bubbleUniforms.uFogColor.value.copy(uwDeep);
    for (let i = 0; i < bubbleCount; i++) {
      const b = bubbleSeeds[i];
      const span = Math.max(2.0, -0.3 - b.yMin);
      const y = b.yMin + ((elapsed * b.speed + b.phase * 1.7) % span);
      const x = b.x + Math.sin(elapsed * 1.3 + b.phase) * b.drift;
      const z = b.z + Math.cos(elapsed * 1.1 + b.phase) * (b.drift * 0.7);
      tmpDummy.position.set(x, y, z);
      tmpDummy.rotation.set(0, 0, 0);
      tmpDummy.scale.setScalar(b.scale * (0.85 + ((y - b.yMin) / span) * 0.38));
      tmpDummy.updateMatrix();
      bubbleMesh.setMatrixAt(i, tmpDummy.matrix);
    }
    bubbleMesh.instanceMatrix.needsUpdate = true;

    // Marine snow
    snowUniforms.uTime.value = elapsed;
    snowUniforms.uColor.value.copy(sunColor).lerp(uwSurface, 0.45);
    snowUniforms.uOpacity.value = (0.36 + themeMix * 0.14) * clamp01(submergedFactor * 1.15);
  };

  const dispose = (): void => {
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
  };

  return {
    group,
    update,
    dispose,
  };
}
