import * as THREE from 'three';
import type { PbrTextureBank } from './pbrTextures';

export type OceanSceneKey = 'ocean-dock' | 'ocean-watchtower' | 'ocean-horizon';

export interface OceanAtmosphereState {
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  waterDeep: THREE.Color;
  waterShallow: THREE.Color;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  uwDeep: THREE.Color;
  uwSurface: THREE.Color;
}

export interface OceanUpdateParams {
  elapsed: number;
  waveTime: number;
  themeMix: number; // 0 = malam, 1 = pagi
  activeScene: OceanSceneKey | null;
  dockVisible: boolean;
  watchtowerVisible: boolean;
  horizonVisible: boolean;
  camera: THREE.PerspectiveCamera;
  submergedFactor: number; // 0 = penuh di atas air, 1 = penuh di bawah laut
  horizonGlowMix: number; // 0..1 khusus FINALE agar tinta gelap selalu kontras tajam
  lightIntensityScale?: number;
}

export interface OceanWorldHandle {
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  waterMesh: THREE.Mesh;
  dockGroup: THREE.Group;
  watchtowerGroup: THREE.Group;
  horizonGroup: THREE.Group;
  atmosphere: OceanAtmosphereState;
  getSceneOffset: (key: OceanSceneKey) => THREE.Vector3;
  renderReflection: (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    hiddenObjects?: THREE.Object3D[]
  ) => void;
  resize: (width: number, height: number, dpr: number) => void;
  update: (params: OceanUpdateParams) => void;
  dispose: () => void;
}

const TAU = Math.PI * 2;
const SCENE_ORIGIN = new THREE.Vector3(0, 0, 0);

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function seeded(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Bongkahan granit pulau berstrata untuk pondasi Watchtower, dermaga, dan punggung cakrawala.
 */
function createIslandRockGeo(seed: number, detail = 3): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const broad =
      Math.sin(x * 2.1 + seed) * Math.cos(z * 1.8 - seed * 0.7) * 0.24 +
      Math.cos(y * 2.6 + x * 1.3 + seed * 1.1) * 0.14;
    const strata = Math.sin(y * 9.0 + Math.sin(x * 2.8 + z * 2.2 + seed) * 0.8) * 0.045;
    const disp = 1 + broad + strata;

    let ny = y * disp;
    if (ny > 0.42) ny = 0.42 + (ny - 0.42) * 0.34;
    if (ny < -0.5) ny = -0.5 + (ny + 0.5) * 0.25;

    pos.setXYZ(i, x * disp * 1.18, ny, z * disp * 1.06);

    const ao = clamp01(0.5 + (ny + 0.45) * 0.55 + strata * 1.5);
    colors[i * 3] = ao * 0.94;
    colors[i * 3 + 1] = ao * 0.97;
    colors[i * 3 + 2] = ao * 1.02;
  }

  pos.needsUpdate = true;
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Siluet punggung pulau / pegunungan cakrawala yang rendah, tipis, dan asimetris
 * (menggantikan gumpalan batu kembar identik di video_1.mp4).
 */
function createDistantRidgeGroup(
  seed: number,
  radius: number,
  specs: Array<[angleRad: number, width: number, height: number, depth: number]>,
  mat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): THREE.Group {
  const ridgeGroup = new THREE.Group();
  const baseGeo = trackGeo(createIslandRockGeo(seed, 2));

  specs.forEach(([angle, w, h, d], idx) => {
    const mesh = new THREE.Mesh(baseGeo, mat);
    const dist = radius + (seeded(seed + idx * 17) - 0.5) * 18;
    mesh.position.set(Math.sin(angle) * dist, h * 0.14 - 0.45, -Math.cos(angle) * dist);
    mesh.rotation.y = angle + seeded(seed + idx * 29) * 1.2;
    mesh.scale.set(w, h, d);
    ridgeGroup.add(mesh);
  });

  return ridgeGroup;
}

export function createOceanWorlds(bank: PbrTextureBank): OceanWorldHandle {
  const group = new THREE.Group();
  group.name = 'ocean-worlds-glass';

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

  // Palet aktif terpusat (dibaca SeaCanvas & underwaterWorld tiap frame)
  const atmosphere: OceanAtmosphereState = {
    skyTop: new THREE.Color('#071222'),
    skyHorizon: new THREE.Color('#1c334c'),
    waterDeep: new THREE.Color('#051120'),
    waterShallow: new THREE.Color('#112c42'),
    sunDir: new THREE.Vector3(0.32, 0.28, -0.9).normalize(),
    sunColor: new THREE.Color('#cbdcf2'),
    fogColor: new THREE.Color('#192f46'),
    fogDensity: 0.0085,
    uwDeep: new THREE.Color('#031d30'),
    uwSurface: new THREE.Color('#2fa7c4'),
  };

  // Target palet Malam & Pagi per babak
  const dockNightTop = new THREE.Color('#050d1a');
  const dockNightHor = new THREE.Color('#16293d');
  const dockNightWater = new THREE.Color('#040e1a');
  const dockNightShallow = new THREE.Color('#0f283c');

  const dockDayTop = new THREE.Color('#5a80a4');
  const dockDayHor = new THREE.Color('#c2d1de');
  const dockDayWater = new THREE.Color('#1d3b54');
  const dockDayShallow = new THREE.Color('#3b647d');

  const towerNightTop = new THREE.Color('#061121');
  const towerNightHor = new THREE.Color('#1b3048');
  const towerDayTop = new THREE.Color('#537799');
  const towerDayHor = new THREE.Color('#c8d5e1');

  // FINALE Horizon selalu terang sejuk (silver-pearl di Malam, alabaster-gold di Pagi)
  // agar inkMode: 'dark' (#0f172a) terbaca super kontras di kedua mode tema!
  const horNightTop = new THREE.Color('#6f8aa6');
  const horNightHor = new THREE.Color('#d3dde8');
  const horNightWater = new THREE.Color('#4a6680');
  const horNightShallow = new THREE.Color('#7f9ab3');

  const horDayTop = new THREE.Color('#8cb1d1');
  const horDayHor = new THREE.Color('#eaeef2');
  const horDayWater = new THREE.Color('#5c82a1');
  const horDayShallow = new THREE.Color('#92b3cc');

  // ========== 1. Pencahayaan Laut Kaca Tenang ==========
  const hemiLight = new THREE.HemisphereLight('#8fb3d4', '#0b1826', 1.15);
  group.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#dde9f8', 1.45);
  keyLight.position.set(16, 22, 10);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.near = 2;
  keyLight.shadow.camera.far = 90;
  keyLight.shadow.camera.left = -26;
  keyLight.shadow.camera.right = 26;
  keyLight.shadow.camera.top = 24;
  keyLight.shadow.camera.bottom = -16;
  keyLight.shadow.bias = -0.0004;
  keyLight.shadow.normalBias = 0.03;
  group.add(keyLight);

  // Fill dingin lembut dari arah berlawanan agar siluet sisi gelap batu & baja tetap bertekstur
  const fillLight = new THREE.DirectionalLight('#7ea8cf', 0.65);
  fillLight.position.set(-18, 12, -16);
  group.add(fillLight);

  // ========== 2. Sky Dome Diffuse Mist (Tanpa Bola Matahari Silau!) ==========
  const skyUniforms = {
    uTopColor: { value: atmosphere.skyTop.clone() },
    uHorizonColor: { value: atmosphere.skyHorizon.clone() },
    uGlowColor: { value: atmosphere.sunColor.clone() },
    uSunDir: { value: atmosphere.sunDir.clone() },
    uTime: { value: 0 },
    uStarMix: { value: 0.72 },
    uHorizonBright: { value: 0.0 },
  };
  const skyGeo = trackGeo(new THREE.SphereGeometry(380, 48, 32));
  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGlowColor;
        uniform vec3 uSunDir;
        uniform float uTime;
        uniform float uStarMix;
        uniform float uHorizonBright;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float s = 0.0;
          float a = 0.5;
          mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            s += a * vNoise(p);
            p = m * p * 2.02 + vec2(1.7, 9.2);
            a *= 0.5;
          }
          return s;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float elev = max(dir.y, 0.0);

          // Gradien langit lembut ala kabut laut video_2.mp4
          float grad = pow(clamp(elev, 0.0, 1.0), 0.52);
          vec3 col = mix(uHorizonColor, uTopColor, grad);

          // Pita kabut cakrawala tipis (bukan putih silau)
          float mistBand = exp(-abs(dir.y) * 9.5);
          col = mix(col, uHorizonColor * (1.06 + uHorizonBright * 0.06), mistBand * 0.55);

          // Awan cirrus whisper ultra-halus di bagian atas
          if (dir.y > 0.03) {
            vec2 cloudUv = dir.xz / (dir.y + 0.24) * 1.45 + vec2(uTime * 0.008, -uTime * 0.004);
            float c = fbm(cloudUv);
            float cloudMask = smoothstep(0.46, 0.82, c) * smoothstep(0.03, 0.28, dir.y) * smoothstep(0.95, 0.42, dir.y);
            vec3 cloudCol = mix(uHorizonColor, uGlowColor, 0.42) * (0.94 + uHorizonBright * 0.1);
            col = mix(col, cloudCol, cloudMask * (0.28 + uHorizonBright * 0.12));
          }

          // Atmosfer matahari/bulan SANGAT LEMBUT (tidak ada bola putih silau!)
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float haloBroad = pow(sunDot, 7.0) * (0.14 + uHorizonBright * 0.06);
          float haloSoft = pow(sunDot, 48.0) * 0.18;
          col += uGlowColor * (haloBroad + haloSoft);

          // Bintang lembut khusus mode malam (hilang di cakrawala & FINALE terang)
          if (uStarMix > 0.01 && dir.y > 0.06) {
            vec2 starUv = dir.xz / (dir.y + 0.35) * 95.0;
            vec2 cell = floor(starUv);
            vec2 f = fract(starUv) - 0.5;
            float rnd = hash21(cell);
            if (rnd > 0.992) {
              float dist = length(f);
              float twinkle = 0.65 + 0.35 * sin(uTime * 1.6 + rnd * 120.0);
              float star = smoothstep(0.18, 0.0, dist) * smoothstep(0.06, 0.32, dir.y) * twinkle;
              col += vec3(0.86, 0.92, 1.0) * star * uStarMix * 0.85;
            }
          }

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
  );
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.name = 'ocean-sky-dome';
  skyMesh.renderOrder = -10;
  skyMesh.frustumCulled = false;
  group.add(skyMesh);

  // ========== 3. Render Target Cermin Planar + Air Kaca Tenang (Plek Ketiplek video_2.mp4) ==========
  const mirrorRT = new THREE.WebGLRenderTarget(1024, 576, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
  });
  mirrorRT.texture.wrapS = THREE.ClampToEdgeWrapping;
  mirrorRT.texture.wrapT = THREE.ClampToEdgeWrapping;

  const mirrorCam = new THREE.PerspectiveCamera();
  const mirrorMatrix = new THREE.Matrix4();
  const mirrorClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.02);
  const mirrorClipPlanes = [mirrorClipPlane];

  const waterUniforms = {
    uMirrorTex: { value: mirrorRT.texture as THREE.Texture },
    uMirrorMatrix: { value: mirrorMatrix },
    uMirrorReady: { value: 0.0 },
    uTime: { value: 0.0 },
    uWaterDeep: { value: atmosphere.waterDeep.clone() },
    uWaterShallow: { value: atmosphere.waterShallow.clone() },
    uHorizonColor: { value: atmosphere.skyHorizon.clone() },
    uFogColor: { value: atmosphere.fogColor.clone() },
    uFogDensity: { value: atmosphere.fogDensity },
    uSunDir: { value: atmosphere.sunDir.clone() },
    uSunColor: { value: atmosphere.sunColor.clone() },
    uMirrorDistort: { value: 0.0055 },
    uReflectionStrength: { value: 0.94 },
    uUwDeep: { value: atmosphere.uwDeep.clone() },
    uUwSurface: { value: atmosphere.uwSurface.clone() },
    uHorizonBright: { value: 0.0 },
  };

  // Bidang air nyaris rata total agar pantulan utuh tanpa terpotong gelombang!
  const waterGeo = trackGeo(new THREE.PlaneGeometry(420, 420, 72, 72));
  waterGeo.rotateX(-Math.PI / 2);

  const waterMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: waterUniforms,
      side: THREE.DoubleSide,
      transparent: false,
      vertexShader: /* glsl */ `
        uniform mat4 uMirrorMatrix;
        uniform float uTime;
        varying vec3 vWorldPos;
        varying vec4 vMirrorCoord;

        void main() {
          vec3 pos = position;
          // Micro-swell super halus (±0.022) — cakrawala tetap rata kaca
          float distFade = 1.0 - smoothstep(18.0, 140.0, length(pos.xz));
          float swell = (
            sin(pos.x * 0.14 + uTime * 0.42) * 0.012 +
            cos(pos.z * 0.11 - uTime * 0.34) * 0.010
          ) * distFade;
          pos.y += swell;

          vec4 wp = modelMatrix * vec4(pos, 1.0);
          vWorldPos = wp.xyz;
          // Proyeksi refleksi dikunci tepat di bidang cermin datar y = 0.0
          vMirrorCoord = uMirrorMatrix * vec4(wp.x, 0.0, wp.z, 1.0);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMirrorTex;
        uniform float uMirrorReady;
        uniform float uTime;
        uniform vec3 uWaterDeep;
        uniform vec3 uWaterShallow;
        uniform vec3 uHorizonColor;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uMirrorDistort;
        uniform float uReflectionStrength;
        uniform vec3 uUwDeep;
        uniform vec3 uUwSurface;
        uniform float uHorizonBright;

        varying vec3 vWorldPos;
        varying vec4 vMirrorCoord;

        // 5 oktaf riak kapiler halus non-kolinear — tanpa busa putih, tanpa pola kotak
        float capillaryHeight(vec2 p, float t) {
          float h = 0.0;
          h += sin(dot(p, vec2(0.86, 0.51)) * 0.44 + t * 0.56) * 0.36;
          h += sin(dot(p, vec2(-0.42, 0.91)) * 0.89 - t * 0.46) * 0.25;
          h += sin(dot(p, vec2(0.29, -0.96)) * 1.68 + t * 0.72) * 0.16;
          h += sin(dot(p, vec2(-0.92, -0.39)) * 3.05 - t * 0.88) * 0.10;
          h += sin(dot(p, vec2(0.62, -0.78)) * 5.40 + t * 1.04) * 0.055;
          return h;
        }

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          float dist = length(cameraPosition - vWorldPos);

          // ---- CABANG BAWAH LAUT (Snell's Window halus di atas kepala INTRO!) ----
          if (!gl_FrontFacing) {
            vec2 p = vWorldPos.xz;
            float e = 0.25;
            float hC = capillaryHeight(p, uTime * 1.15);
            float gx = capillaryHeight(p + vec2(e, 0.0), uTime * 1.15) - hC;
            float gz = capillaryHeight(p + vec2(0.0, e), uTime * 1.15) - hC;
            vec3 N = normalize(vec3(-gx * 0.14, -1.0, -gz * 0.14));

            float cosUp = clamp(dot(N, V), 0.0, 1.0);
            float snell = smoothstep(0.46, 0.84, cosUp);
            float rippleGlow = 0.5 + 0.5 * sin(hC * 3.2 + uTime * 0.8);

            // Plafon tenang bersih: tepi biru laut dalam, tengah jendela Snell turquoise lembut
            vec3 tirCol = mix(uUwDeep, uUwSurface * 0.52, 0.34);
            vec3 winCol = mix(uUwSurface * 0.88, uSunColor * 0.92, 0.24 + rippleGlow * 0.1);
            vec3 col = mix(tirCol, winCol, snell * 0.82);

            float uwFog = 1.0 - exp(-pow(dist * 0.028, 2.0));
            col = mix(col, uUwDeep, clamp(uwFog, 0.0, 0.92));
            gl_FragColor = vec4(col, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            return;
          }

          // ---- CABANG ATAS LAUT (Air Kaca Cermin Planar — Nol Busa Putih!) ----
          vec2 p = vWorldPos.xz;
          float fadeRipple = 1.0 - smoothstep(14.0, 130.0, dist);
          float eps = mix(0.14, 0.42, 1.0 - fadeRipple);
          float hC = capillaryHeight(p, uTime);
          float gx = (capillaryHeight(p + vec2(eps, 0.0), uTime) - hC) / eps;
          float gz = (capillaryHeight(p + vec2(0.0, eps), uTime) - hC) / eps;

          // Amplitudo kemiringan halus — cukup terlihat hidup tanpa memotong pantulan bangunan!
          float normalAmp = mix(0.011, 0.030, fadeRipple);
          vec3 N = normalize(vec3(-gx * normalAmp, 1.0, -gz * normalAmp));

          float cosTheta = clamp(dot(N, V), 0.0, 1.0);
          // Fresnel Schlick tenang: cukup tinggi untuk cermin tajam di sekitar bangunan & cincin
          float fresnel = clamp(
            mix(0.14, 0.93, pow(1.0 - cosTheta, 3.1)) + uHorizonBright * 0.08,
            0.0,
            0.96
          );

          // Sampel refleksi planar dengan micro anti-alias horizontal ultra-halus
          vec2 projUv = vMirrorCoord.xy / max(0.0001, vMirrorCoord.w);
          vec2 distort = N.xz * uMirrorDistort * (0.45 + 0.55 * fadeRipple);
          vec2 reflUv = clamp(projUv + distort, vec2(0.002), vec2(0.998));

          vec3 reflFallback = mix(uHorizonColor, uWaterShallow, 0.25);
          vec3 reflCol = reflFallback;
          if (uMirrorReady > 0.5) {
            vec3 r0 = texture2D(uMirrorTex, reflUv).rgb;
            vec3 rL = texture2D(uMirrorTex, clamp(reflUv + vec2(-0.0008, 0.0), vec2(0.002), vec2(0.998))).rgb;
            vec3 rR = texture2D(uMirrorTex, clamp(reflUv + vec2(0.0008, 0.0), vec2(0.002), vec2(0.998))).rgb;
            reflCol = r0 * 0.72 + (rL + rR) * 0.14;
          }

          // Badan air tenang dengan sedikit kilau halus pada punggung riak
          vec3 bodyCol = mix(uWaterDeep, uWaterShallow, clamp(pow(1.0 - cosTheta, 1.8) * 0.65 + (hC * 0.08 + 0.06), 0.0, 1.0));
          vec3 col = mix(bodyCol, reflCol, fresnel * uReflectionStrength);

          // Kilau sutra cahaya matahari/bulan terkendali (anti silau putih di belakang teks!)
          vec3 L = normalize(uSunDir);
          vec3 H = normalize(L + V);
          float specTight = pow(max(dot(N, H), 0.0), 260.0) * (0.34 - uHorizonBright * 0.1);
          float specSoft = pow(max(dot(N, H), 0.0), 28.0) * 0.055;
          col += uSunColor * (specTight + specSoft) * fadeRipple;

          // Lelehkan batas laut jauh ke kabut cakrawala tanpa garis tepi tajam
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
  );
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.name = 'calm-glass-water';
  waterMesh.frustumCulled = false;
  waterMesh.renderOrder = 0;
  group.add(waterMesh);

  // ========== 4. Material Bersama untuk Struktur Laut HD ==========
  const graniteMaps = bank.repeatMaps(bank.granite, 2.5, 2.0);
  const graniteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#9aaab8',
      vertexColors: true,
      map: graniteMaps.map,
      normalMap: graniteMaps.normalMap,
      normalScale: new THREE.Vector2(1.25, 1.25),
      roughnessMap: graniteMaps.roughnessMap,
      roughness: 0.9,
      metalness: 0.06,
    })
  );

  const ridgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#637689',
      roughness: 0.96,
      metalness: 0.04,
    })
  );

  const deckMaps = bank.repeatMaps(bank.dockDeck, 3.5, 2.0);
  const dockDeckMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#b4aca4',
      map: deckMaps.map,
      normalMap: deckMaps.normalMap,
      normalScale: new THREE.Vector2(1.1, 1.1),
      roughnessMap: deckMaps.roughnessMap,
      roughness: 0.88,
      metalness: 0.04,
    })
  );

  const slateMaps = bank.repeatMaps(bank.slateWall, 2.0, 2.0);
  const slateArchMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#94a2b4',
      map: slateMaps.map,
      normalMap: slateMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: slateMaps.roughnessMap,
      roughness: 0.62,
      metalness: 0.34,
    })
  );

  const concreteMaps = bank.repeatMaps(bank.concrete, 2.0, 2.0);
  const concreteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#b8c0c8',
      map: concreteMaps.map,
      normalMap: concreteMaps.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: concreteMaps.roughnessMap,
      roughness: 0.78,
      metalness: 0.08,
    })
  );

  const steelMaps = bank.repeatMaps(bank.brushedMetal, 2.0, 2.0);
  const darkSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#465263',
      map: steelMaps.map,
      normalMap: steelMaps.normalMap,
      roughnessMap: steelMaps.roughnessMap,
      roughness: 0.38,
      metalness: 0.84,
    })
  );

  const titaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#d4dce6',
      map: steelMaps.map,
      normalMap: steelMaps.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: steelMaps.roughnessMap,
      roughness: 0.24,
      metalness: 0.94,
    })
  );

  const brassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#d8b982',
      map: steelMaps.map,
      normalMap: steelMaps.normalMap,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughness: 0.28,
      metalness: 0.9,
    })
  );

  const warmGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#2c3e52',
      emissive: new THREE.Color('#ffbe78'),
      emissiveIntensity: 1.05,
      roughness: 0.14,
      metalness: 0.3,
    })
  );

  const cabinGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffebd0',
      emissive: new THREE.Color('#ffbe6f'),
      emissiveIntensity: 1.45,
      roughness: 0.25,
      metalness: 0.1,
    })
  );

  const coolGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#a8cbe0',
      roughness: 0.08,
      metalness: 0.1,
      transmission: 0.0,
      transparent: true,
      opacity: 0.46,
    })
  );

  const beaconRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fb7185',
      emissive: new THREE.Color('#ef4444'),
      emissiveIntensity: 1.8,
      roughness: 0.2,
    })
  );

  // ========== 5. DUNIA LAUT 1 — CH 00: Dermaga Observatorium (`ocean-dock`) ==========
  const dockGroup = new THREE.Group();
  dockGroup.name = 'ocean-scene-dock';
  group.add(dockGroup);

  const dockAnchor = new THREE.Group();
  // Digeser ke kanan agar bidang air kaca kiri tetap lapang untuk teks CH 00!
  dockAnchor.position.set(6.2, 0, -15.5);
  dockAnchor.rotation.y = -0.28;
  dockGroup.add(dockAnchor);

  // Punggung batu granit landai di dasar dermaga
  const dockRock = new THREE.Mesh(trackGeo(createIslandRockGeo(2.2, 3)), graniteMat);
  dockRock.position.set(2.4, -0.28, -3.4);
  dockRock.scale.set(5.4, 1.45, 4.2);
  dockRock.receiveShadow = true;
  dockAnchor.add(dockRock);

  const dockRockSide = new THREE.Mesh(trackGeo(createIslandRockGeo(7.9, 3)), graniteMat);
  dockRockSide.position.set(-1.8, -0.35, -5.6);
  dockRockSide.scale.set(2.8, 1.05, 2.2);
  dockAnchor.add(dockRockSide);

  // Dek kayu panjang dermaga + 8 tiang pancang
  const deckGeo = trackGeo(new THREE.BoxGeometry(10.8, 0.28, 3.6));
  const deckMesh = new THREE.Mesh(deckGeo, dockDeckMat);
  deckMesh.position.set(0.2, 0.62, 0);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  dockAnchor.add(deckMesh);

  const deckFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.95, 0.14, 3.74)), darkSteelMat);
  deckFrame.position.set(0.2, 0.44, 0);
  dockAnchor.add(deckFrame);

  const pileGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.2, 2.3, 14));
  const pileXs = [-4.6, -1.6, 1.6, 4.8];
  pileXs.forEach((px) => {
    for (const pz of [-1.52, 1.52]) {
      const pile = new THREE.Mesh(pileGeo, darkSteelMat);
      pile.position.set(px, -0.32, pz);
      pile.castShadow = true;
      dockAnchor.add(pile);
    }
  });

  // Pagar kabel tipis di tepi dermaga (sisi depan & kiri)
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.036, 0.92, 8));
  [-4.9, -2.5, -0.1, 2.3, 4.9].forEach((rx) => {
    const post = new THREE.Mesh(postGeo, darkSteelMat);
    post.position.set(rx, 1.18, 1.66);
    dockAnchor.add(post);
  });
  const topRail = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.1, 0.045, 0.05)), titaniumMat);
  topRail.position.set(0, 1.64, 1.66);
  dockAnchor.add(topRail);
  const midCable = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.0, 0.018, 0.018)), titaniumMat);
  midCable.position.set(0, 1.24, 1.66);
  dockAnchor.add(midCable);

  // Bollard lampu dermaga hangat (pantul tipis di cermin air kaca!)
  const bollardBodyGeo = trackGeo(new THREE.CylinderGeometry(0.075, 0.09, 0.62, 12));
  const bollardLampGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.14, 12));
  const dockBollardXs = [-4.4, -0.9, 2.6];
  dockBollardXs.forEach((bx) => {
    const body = new THREE.Mesh(bollardBodyGeo, darkSteelMat);
    body.position.set(bx, 1.05, 1.38);
    dockAnchor.add(body);
    const lamp = new THREE.Mesh(bollardLampGeo, cabinGlowMat);
    lamp.position.set(bx, 1.36, 1.38);
    dockAnchor.add(lamp);
  });

  // Paviliun Observatorium Minimalis di ujung kanan dermaga
  const pavBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.42, 4.2)), concreteMat);
  pavBase.position.set(2.5, 0.94, -1.6);
  pavBase.castShadow = true;
  pavBase.receiveShadow = true;
  dockAnchor.add(pavBase);

  const pavBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.1, 3.1, 0.3)), slateArchMat);
  pavBack.position.set(2.5, 2.68, -3.4);
  pavBack.castShadow = true;
  dockAnchor.add(pavBack);

  const pavSide = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 3.1, 3.6)), slateArchMat);
  pavSide.position.set(4.4, 2.68, -1.6);
  pavSide.castShadow = true;
  dockAnchor.add(pavSide);

  // Jendela kaca paviliun dengan cahaya dalam hangat lembut
  const pavGlowBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 2.25, 0.18)), warmGlassMat);
  pavGlowBack.position.set(2.35, 2.45, -1.8);
  dockAnchor.add(pavGlowBack);

  const pavGlassFront = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.8, 2.7)), coolGlassMat);
  pavGlassFront.position.set(2.4, 2.52, 0.2);
  dockAnchor.add(pavGlassFront);

  // Atap kantilever tipis arsitektural
  const pavRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.8, 0.24, 5.2)), concreteMat);
  pavRoof.position.set(2.15, 4.3, -1.45);
  pavRoof.castShadow = true;
  dockAnchor.add(pavRoof);

  const pavRoofTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.86, 0.08, 5.26)), darkSteelMat);
  pavRoofTrim.position.set(2.15, 4.18, -1.45);
  dockAnchor.add(pavRoofTrim);

  // Tiang cuaca / antena ramping di atas paviliun
  const dockMast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.068, 4.2, 10)), titaniumMat);
  dockMast.position.set(3.85, 6.45, -2.55);
  dockAnchor.add(dockMast);

  const dockBeacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.09, 12, 10)), beaconRedMat);
  dockBeacon.position.set(3.85, 8.62, -2.55);
  dockAnchor.add(dockBeacon);

  const dockWarmLight = new THREE.PointLight('#ffbd76', 14, 20, 1.5);
  dockWarmLight.position.set(2.2, 2.6, 0.8);
  dockAnchor.add(dockWarmLight);

  // Punggung pulau jauh tipis asimetris (jauh dari pusat teks)
  const dockRidges = createDistantRidgeGroup(
    14.5,
    82,
    [
      [-0.68, 26, 4.2, 10],
      [-0.36, 18, 2.8, 8],
      [0.54, 32, 5.1, 12],
      [0.86, 20, 3.0, 9],
    ],
    ridgeMat,
    trackGeo
  );
  dockGroup.add(dockRidges);

  // ========== 6. DUNIA LAUT 2 — CH 01: Watchtower (`ocean-watchtower`) ==========
  const watchtowerGroup = new THREE.Group();
  watchtowerGroup.name = 'ocean-scene-watchtower';
  group.add(watchtowerGroup);

  const towerAnchor = new THREE.Group();
  towerAnchor.position.set(5.9, 0, -16.8);
  towerAnchor.rotation.y = -0.36;
  watchtowerGroup.add(towerAnchor);

  // Pulau granit bertingkat
  const tRockMain = new THREE.Mesh(trackGeo(createIslandRockGeo(21.3, 4)), graniteMat);
  tRockMain.position.set(0, -0.3, 0);
  tRockMain.scale.set(5.6, 2.35, 4.8);
  tRockMain.receiveShadow = true;
  towerAnchor.add(tRockMain);

  const tRockSub = new THREE.Mesh(trackGeo(createIslandRockGeo(33.7, 3)), graniteMat);
  tRockSub.position.set(-3.8, -0.35, 1.8);
  tRockSub.scale.set(2.9, 1.15, 2.5);
  towerAnchor.add(tRockSub);

  // Teras pondasi beton + dermaga kecil samping
  const plinth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.8, 3.25, 0.9, 8)), concreteMat);
  plinth.position.set(0, 0.95, 0);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  towerAnchor.add(plinth);

  const miniJetty = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 0.22, 1.65)), dockDeckMat);
  miniJetty.position.set(-3.8, 0.56, 2.1);
  miniJetty.rotation.y = 0.22;
  towerAnchor.add(miniJetty);

  const jettyLanternPost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.05, 1.05, 8)), darkSteelMat);
  jettyLanternPost.position.set(-5.3, 1.1, 2.75);
  towerAnchor.add(jettyLanternPost);
  const jettyLantern = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.1, 10, 10)), cabinGlowMat);
  jettyLantern.position.set(-5.3, 1.66, 2.75);
  towerAnchor.add(jettyLantern);

  // 4 kaki baja menara meruncing ke atas + silang pengaku
  const legPositions: [number, number][] = [
    [-1.65, -1.65],
    [1.65, -1.65],
    [1.65, 1.65],
    [-1.65, 1.65],
  ];
  const legH = 7.4;
  const legGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.16, legH, 10));
  legPositions.forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(legGeo, darkSteelMat);
    leg.position.set(lx * 0.88, 1.4 + legH * 0.5, lz * 0.88);
    leg.rotation.z = Math.sign(lx) * 0.052;
    leg.rotation.x = -Math.sign(lz) * 0.052;
    leg.castShadow = true;
    towerAnchor.add(leg);
  });

  // Sabuk horizontal & inti tangga silinder
  [3.4, 5.8, 8.2].forEach((by, i) => {
    const w = 3.05 - i * 0.28;
    const collar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, 0.18, w)), darkSteelMat);
    collar.position.set(0, by, 0);
    towerAnchor.add(collar);
  });

  const coreShaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.68, 0.78, 7.6, 16)), slateArchMat);
  coreShaft.position.set(0, 5.2, 0);
  coreShaft.castShadow = true;
  towerAnchor.add(coreShaft);

  // Ruang observasi kantilever atas (jendela panorama 360°)
  const cabinFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 0.34, 4.4)), concreteMat);
  cabinFloor.position.set(0, 8.95, 0);
  cabinFloor.castShadow = true;
  towerAnchor.add(cabinFloor);

  const cabinGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.45, 2.0, 3.45)), warmGlassMat);
  cabinGlow.position.set(0, 10.12, 0);
  towerAnchor.add(cabinGlow);

  // Rangka mullion gelap luar kaca kabin
  for (let i = 0; i < 4; i++) {
    const sx = i % 2 === 0 ? -1.82 : 1.82;
    const sz = i < 2 ? -1.82 : 1.82;
    const mullion = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.22, 2.22, 0.22)), darkSteelMat);
    mullion.position.set(sx, 10.15, sz);
    towerAnchor.add(mullion);
  }

  // Balkon perimeter tipis
  const railRing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.78, 0.08, 4.78)), darkSteelMat);
  railRing.position.set(0, 9.75, 0);
  towerAnchor.add(railRing);

  // Atap watchtower & antena puncak
  const cabinRoof = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.1, 0.28, 5.1)), concreteMat);
  cabinRoof.position.set(0, 11.35, 0);
  cabinRoof.castShadow = true;
  towerAnchor.add(cabinRoof);

  const spire = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.08, 3.6, 10)), titaniumMat);
  spire.position.set(0.7, 13.25, -0.5);
  towerAnchor.add(spire);

  const towerBeaconTop = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.11, 12, 10)), beaconRedMat);
  towerBeaconTop.position.set(0.7, 15.1, -0.5);
  towerAnchor.add(towerBeaconTop);

  // Sorot beacon berputar sangat halus & lembut (additive low opacity)
  const beamPivot = new THREE.Group();
  beamPivot.position.set(0, 10.25, 0);
  const beamGeo = trackGeo(new THREE.ConeGeometry(2.6, 22, 20, 1, true));
  beamGeo.rotateX(Math.PI / 2);
  beamGeo.translate(0, 0, -11);
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#ffe0a8',
      transparent: true,
      opacity: 0.055,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamPivot.add(beamMesh);
  towerAnchor.add(beamPivot);

  const towerWarmLight = new THREE.PointLight('#ffbf73', 18, 28, 1.5);
  towerWarmLight.position.set(0, 10.1, 2.2);
  towerAnchor.add(towerWarmLight);

  const towerRidges = createDistantRidgeGroup(
    41.8,
    88,
    [
      [-0.78, 22, 5.2, 9],
      [-0.44, 14, 2.9, 7],
      [0.62, 29, 4.6, 11],
      [0.95, 19, 3.8, 8],
    ],
    ridgeMat,
    trackGeo
  );
  watchtowerGroup.add(towerRidges);

  // ========== 7. DUNIA LAUT 3 — FINALE: Open Horizon · Cincin Kompas Logam HD (`ocean-horizon`) ==========
  const horizonGroup = new THREE.Group();
  horizonGroup.name = 'ocean-scene-horizon';
  group.add(horizonGroup);

  const compassAnchor = new THREE.Group();
  compassAnchor.position.set(0, 3.92, -14.2);
  horizonGroup.add(compassAnchor);

  // Ring luar utama brushed titanium
  const outerRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(3.32, 0.145, 24, 96)), titaniumMat);
  outerRing.castShadow = true;
  compassAnchor.add(outerRing);

  // Ring lis dalam satin gelap sebagai kontras presisi
  const innerTrack = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(3.04, 0.052, 16, 96)), darkSteelMat);
  compassAnchor.add(innerTrack);

  // 36 garis derajat kompas (InstancedMesh)
  const tickCount = 36;
  const tickGeo = trackGeo(new THREE.BoxGeometry(0.032, 0.24, 0.04));
  const tickMesh = new THREE.InstancedMesh(tickGeo, darkSteelMat, tickCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < tickCount; i++) {
    const ang = (i / tickCount) * TAU;
    const isMajor = i % 9 === 0;
    const isMid = i % 3 === 0;
    const r = isMajor ? 2.86 : 2.94;
    dummy.position.set(Math.sin(ang) * r, Math.cos(ang) * r, 0);
    dummy.rotation.set(0, 0, -ang);
    dummy.scale.set(isMajor ? 1.9 : isMid ? 1.25 : 0.78, isMajor ? 1.55 : isMid ? 1.0 : 0.62, 1.0);
    dummy.updateMatrix();
    tickMesh.setMatrixAt(i, dummy.matrix);
  }
  tickMesh.instanceMatrix.needsUpdate = true;
  compassAnchor.add(tickMesh);

  // 4 penunjuk mata angin (sculpted diamond spears)
  const spearGeo = trackGeo(new THREE.ConeGeometry(0.16, 0.66, 4));
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * TAU;
    const spear = new THREE.Mesh(spearGeo, i === 0 ? brassMat : titaniumMat);
    const r = 3.62;
    spear.position.set(Math.sin(ang) * r, Math.cos(ang) * r, 0);
    spear.rotation.z = -ang;
    compassAnchor.add(spear);
  }

  // 2 gimbal ring dalam berputar pelan berlawanan arah
  const gimbalOuter = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.44, 0.044, 16, 80)), brassMat);
  compassAnchor.add(gimbalOuter);

  const gimbalInner = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.94, 0.03, 14, 72)), titaniumMat);
  compassAnchor.add(gimbalInner);

  // Jarum tengah tipis elegan di pusat kompas
  const needlePivot = new THREE.Group();
  const needleUp = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.095, 1.45, 4)), brassMat);
  needleUp.position.y = 0.72;
  const needleDown = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.095, 1.45, 4)), darkSteelMat);
  needleDown.rotation.z = Math.PI;
  needleDown.position.y = -0.72;
  const needleHub = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.16, 0)), titaniumMat);
  needlePivot.add(needleUp, needleDown, needleHub);
  compassAnchor.add(needlePivot);

  // Cincin plinth tipis di permukaan air agar bayangan bulat & pantulan makin tegas
  const waterPlinth = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(3.65, 0.06, 12, 84)), titaniumMat);
  waterPlinth.rotation.x = Math.PI / 2;
  waterPlinth.position.set(0, 0.08, -14.2);
  horizonGroup.add(waterPlinth);

  const horizonRimLight = new THREE.PointLight('#ffffff', 12, 26, 1.4);
  horizonRimLight.position.set(0, 5.2, -9.0);
  horizonGroup.add(horizonRimLight);

  // Scratch vectors & warna untuk update tanpa alokasi GC
  const tmpTarget = new THREE.Vector3();
  const tmpFwd = new THREE.Vector3();
  const tmpNightTop = new THREE.Color();
  const tmpNightHor = new THREE.Color();
  const tmpDayTop = new THREE.Color();
  const tmpDayHor = new THREE.Color();
  const tmpDeep = new THREE.Color();
  const tmpShallow = new THREE.Color();
  const tmpNightDeep = new THREE.Color();
  const tmpNightShallow = new THREE.Color();
  const tmpDayDeep = new THREE.Color();
  const tmpDayShallow = new THREE.Color();
  const tmpSkyPos = new THREE.Vector3();

  let hasRenderedMirror = false;

  const resize = (width: number, height: number, dpr: number): void => {
  const scale = Math.min(1.5, Math.max(1.0, dpr));
  const rw = Math.max(512, Math.min(1920, Math.round(width * scale)));
  const rh = Math.max(288, Math.min(1080, Math.round(height * scale)));
    if (mirrorRT.width !== rw || mirrorRT.height !== rh) {
      mirrorRT.setSize(rw, rh);
    }
  };

  const renderReflection = (
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    hiddenObjects: THREE.Object3D[] = []
  ): void => {
    if (camera.position.y <= 0.08) {
      waterUniforms.uMirrorReady.value = 0.0;
      return;
    }

    const prevTarget = renderer.getRenderTarget();
    const prevWaterVisible = waterMesh.visible;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;
    const prevPlanes = renderer.clippingPlanes;
    const prevHidden = hiddenObjects.map((o) => o.visible);
    tmpSkyPos.copy(skyMesh.position);

    try {
      waterMesh.visible = false;
      for (let i = 0; i < hiddenObjects.length; i++) {
        hiddenObjects[i].visible = false;
      }

      mirrorCam.fov = camera.fov;
      mirrorCam.aspect = camera.aspect;
      mirrorCam.near = camera.near;
      mirrorCam.far = camera.far;
      mirrorCam.updateProjectionMatrix();

      camera.getWorldDirection(tmpFwd);
      mirrorCam.position.set(camera.position.x, -camera.position.y, camera.position.z);
      tmpTarget.set(
        camera.position.x + tmpFwd.x * 24,
        -(camera.position.y + tmpFwd.y * 24),
        camera.position.z + tmpFwd.z * 24
      );
      mirrorCam.up.set(0, 1, 0);
      mirrorCam.lookAt(tmpTarget);
      mirrorCam.updateMatrixWorld(true);

      mirrorMatrix.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
      skyMesh.position.set(mirrorCam.position.x, 0, mirrorCam.position.z);

      renderer.shadowMap.autoUpdate = false;
      renderer.clippingPlanes = mirrorClipPlanes;
      renderer.setRenderTarget(mirrorRT);
      renderer.clear(true, true, false);
      renderer.render(scene, mirrorCam);

      hasRenderedMirror = true;
      waterUniforms.uMirrorReady.value = 1.0;
    } finally {
      skyMesh.position.copy(tmpSkyPos);
      waterMesh.visible = prevWaterVisible;
      for (let i = 0; i < hiddenObjects.length; i++) {
        hiddenObjects[i].visible = prevHidden[i];
      }
      renderer.shadowMap.autoUpdate = prevShadowAuto;
      renderer.clippingPlanes = prevPlanes;
      renderer.setRenderTarget(prevTarget);
    }
  };

  const update = (params: OceanUpdateParams): void => {
    const {
      elapsed,
      waveTime,
      themeMix,
      activeScene,
      dockVisible,
      watchtowerVisible,
      horizonVisible,
      camera,
      submergedFactor,
      horizonGlowMix,
      lightIntensityScale = 1.0,
    } = params;

    dockGroup.visible = dockVisible;
    watchtowerGroup.visible = watchtowerVisible;
    horizonGroup.visible = horizonVisible;

    // Sky dome selalu berpusat pada XZ kamera agar tak pernah tersentuh
    skyMesh.position.set(camera.position.x, 0, camera.position.z);

    // Tentukan campuran palet berdasarkan babak laut aktif (dock vs watchtower vs FINALE)
    const isTower = activeScene === 'ocean-watchtower' ? 1 : 0;
    tmpNightTop.copy(dockNightTop).lerp(towerNightTop, isTower).lerp(horNightTop, horizonGlowMix);
    tmpNightHor.copy(dockNightHor).lerp(towerNightHor, isTower).lerp(horNightHor, horizonGlowMix);
    tmpDayTop.copy(dockDayTop).lerp(towerDayTop, isTower).lerp(horDayTop, horizonGlowMix);
    tmpDayHor.copy(dockDayHor).lerp(towerDayHor, isTower).lerp(horDayHor, horizonGlowMix);

    atmosphere.skyTop.copy(tmpNightTop).lerp(tmpDayTop, themeMix);
    atmosphere.skyHorizon.copy(tmpNightHor).lerp(tmpDayHor, themeMix);

    tmpNightDeep.copy(dockNightWater).lerp(horNightWater, horizonGlowMix);
    tmpNightShallow.copy(dockNightShallow).lerp(horNightShallow, horizonGlowMix);
    tmpDayDeep.copy(dockDayWater).lerp(horDayWater, horizonGlowMix);
    tmpDayShallow.copy(dockDayShallow).lerp(horDayShallow, horizonGlowMix);

    atmosphere.waterDeep.copy(tmpNightDeep).lerp(tmpDayDeep, themeMix);
    atmosphere.waterShallow.copy(tmpNightShallow).lerp(tmpDayShallow, themeMix);

    // Kabut menyatu sempurna dengan cakrawala langit
    atmosphere.fogColor.copy(atmosphere.skyHorizon);
    atmosphere.fogDensity = THREE.MathUtils.lerp(0.0115, 0.0085, horizonGlowMix);

    // Arah & warna cahaya lembut tanpa hotspot silau
    atmosphere.sunDir
      .set(
        THREE.MathUtils.lerp(0.32, 0.14, themeMix),
        THREE.MathUtils.lerp(0.24, 0.36, themeMix),
        -0.9
      )
      .normalize();

    atmosphere.sunColor
      .set(themeMix > 0.5 ? '#fff6e8' : '#cfe2f7')
      .lerp(new THREE.Color('#f4f7fb'), horizonGlowMix * 0.65);

    atmosphere.uwDeep.set(themeMix > 0.5 ? '#07354d' : '#031c2e');
    atmosphere.uwSurface.set(themeMix > 0.5 ? '#4ec9dc' : '#2ea1bf');

    // Update lampu laut
    hemiLight.color.copy(atmosphere.skyHorizon).lerp(atmosphere.sunColor, 0.35);
    hemiLight.groundColor.copy(atmosphere.waterDeep);
    hemiLight.intensity = (0.9 + themeMix * 0.48 + horizonGlowMix * 0.55) * lightIntensityScale;

    keyLight.color.copy(atmosphere.sunColor);
    keyLight.intensity = (1.15 + themeMix * 0.62 + horizonGlowMix * 0.4) * lightIntensityScale;

    fillLight.color.copy(atmosphere.skyTop).lerp(new THREE.Color('#9ec0e0'), 0.45);
    fillLight.intensity = (0.55 + themeMix * 0.25 + horizonGlowMix * 0.32) * lightIntensityScale;

    // Sinkronkan uniform Sky Dome
    skyUniforms.uTopColor.value.copy(atmosphere.skyTop);
    skyUniforms.uHorizonColor.value.copy(atmosphere.skyHorizon);
    skyUniforms.uGlowColor.value.copy(atmosphere.sunColor);
    skyUniforms.uSunDir.value.copy(atmosphere.sunDir);
    skyUniforms.uTime.value = elapsed;
    skyUniforms.uStarMix.value = (1 - themeMix) * (1 - horizonGlowMix) * 0.78;
    skyUniforms.uHorizonBright.value = horizonGlowMix;

    // Sinkronkan uniform Air Kaca Tenang
    waterUniforms.uTime.value = waveTime;
    waterUniforms.uWaterDeep.value.copy(atmosphere.waterDeep);
    waterUniforms.uWaterShallow.value.copy(atmosphere.waterShallow);
    waterUniforms.uHorizonColor.value.copy(atmosphere.skyHorizon);
    waterUniforms.uFogColor.value.copy(atmosphere.fogColor);
    waterUniforms.uFogDensity.value = atmosphere.fogDensity;
    waterUniforms.uSunDir.value.copy(atmosphere.sunDir);
    waterUniforms.uSunColor.value.copy(atmosphere.sunColor);
    waterUniforms.uUwDeep.value.copy(atmosphere.uwDeep);
    waterUniforms.uUwSurface.value.copy(atmosphere.uwSurface);
    waterUniforms.uHorizonBright.value = horizonGlowMix;
    waterUniforms.uMirrorReady.value = hasRenderedMirror && submergedFactor < 0.85 ? 1.0 : 0.0;

    // Animasi halus properti laut
    const beaconPulse = 0.9 + 0.9 * (Math.sin(elapsed * 2.2) * 0.5 + 0.5);
    beaconRedMat.emissiveIntensity = beaconPulse;

    if (watchtowerVisible) {
  beamPivot.rotation.y = -1.25 + Math.sin(elapsed * 0.32) * 0.28;
  beamMat.opacity = (0.068 * (1 - themeMix * 0.75)) * (1 - submergedFactor);
}


    if (horizonVisible) {
      gimbalOuter.rotation.y = elapsed * 0.14;
      gimbalOuter.rotation.x = Math.sin(elapsed * 0.35) * 0.14;
      gimbalInner.rotation.y = -elapsed * 0.22;
      gimbalInner.rotation.z = Math.cos(elapsed * 0.28) * 0.18;
      needlePivot.rotation.z = Math.sin(elapsed * 0.42) * 0.06;
      compassAnchor.position.y = 3.92 + Math.sin(elapsed * 0.65) * 0.08;
    }
  };

  const getSceneOffset = (_key: OceanSceneKey): THREE.Vector3 => SCENE_ORIGIN;

  const dispose = (): void => {
    mirrorRT.dispose();
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
  };

  return {
    group,
    skyMesh,
    waterMesh,
    dockGroup,
    watchtowerGroup,
    horizonGroup,
    atmosphere,
    getSceneOffset,
    renderReflection,
    resize,
    update,
    dispose,
  };
}
