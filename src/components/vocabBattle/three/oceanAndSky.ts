import * as THREE from "three";
import { VOCAB_BATTLE_PALETTE } from "../../../theme/vocabBattlePalette";
import {
  ENEMY_SHIP_X,
  ENEMY_SHIP_Z,
  OWN_SHIP_X,
  OWN_SHIP_Z,
  SUN_LIGHT_POS,
  SUN_VISUAL_DIR,
  WATER_PLANE_SIZE,
  WATER_SEGMENTS,
} from "./constants";

export interface OceanEnvironmentRig {
  group: THREE.Group;
  setShipSinkState: (
    ownSinkProgress: number,
    ownBoilIntensity: number,
    enemySinkProgress: number,
    enemyBoilIntensity: number,
  ) => void;
  update: (timeSec: number, dtSec: number) => void;
  dispose: () => void;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uZenithColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunGlowColor;
  uniform vec3 uSunDir;

  varying vec3 vWorldDir;

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);

    vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
    col = mix(col, uZenithColor, smoothstep(0.24, 0.85, h));

    // Warm horizon scatter toward sun azimuth
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float horizonWarmth = pow(sunDot, 5.0) * (1.0 - smoothstep(0.0, 0.45, h));
    col = mix(col, uSunGlowColor, horizonWarmth * 0.48);

    // Soft Mie halo + crisp sun disc
    float halo = pow(sunDot, 28.0) * 0.55 + pow(sunDot, 160.0) * 0.65;
    float disc = smoothstep(0.9986, 0.9994, sunDot);
    col += uSunGlowColor * halo;
    col = mix(col, uSunColor, disc);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vWaveY;

  void main() {
    vec4 worldBase = modelMatrix * vec4(position, 1.0);
    float x = worldBase.x;
    float z = worldBase.z;

    float a1 = x * 0.24 + uTime * 1.65;
    float a2 = z * 0.21 - uTime * 1.35;
    float a3 = (x + z) * 0.14 + uTime * 1.10;
    float a4 = (x - z) * 0.32 + uTime * 2.05;

    float y = sin(a1) * 0.20 + cos(a2) * 0.16 + sin(a3) * 0.09 + cos(a4) * 0.05;

    float dhdx = 0.20 * 0.24 * cos(a1)
               + 0.09 * 0.14 * cos(a3)
               - 0.05 * 0.32 * sin(a4);
    float dhdz = -0.16 * 0.21 * sin(a2)
               + 0.09 * 0.14 * cos(a3)
               + 0.05 * 0.32 * sin(a4);

    vec3 localWorld = vec3(x, y, z);
    vWorldPos = localWorld;
    vWaveY = y;
    vNormal = normalize(vec3(-dhdx, 1.0, -dhdz));

    gl_Position = projectionMatrix * viewMatrix * vec4(localWorld, 1.0);
  }
`;

const OCEAN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uMidColor;
  uniform vec3 uShallowColor;
  uniform vec3 uFoamColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyZenith;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec2 uOwnShipPos;
  uniform vec2 uEnemyShipPos;
  uniform float uOwnSinkProgress;
  uniform float uOwnSinkBoil;
  uniform float uEnemySinkProgress;
  uniform float uEnemySinkBoil;

  varying vec3 vWorldPos;
  varying vec3 vNormal;
  varying float vWaveY;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float hullWakeMask(vec2 worldXZ, vec2 shipXZ) {
    vec2 d = worldXZ - shipXZ;
    // Elliptical hull footprint (beam ~1.5, length ~4.8)
    float dist = length(vec2(d.x / 1.45, d.y / 4.85));
    float ring = smoothstep(1.38, 1.04, dist) * smoothstep(0.68, 0.98, dist);
    float ripple = sin(dist * 16.0 - uTime * 3.8) * 0.5 + 0.5;
    return ring * (0.45 + 0.55 * ripple);
  }

  float hullShadowMask(vec2 worldXZ, vec2 shipXZ) {
    vec2 d = worldXZ - shipXZ;
    float dist = length(vec2(d.x / 1.65, d.y / 5.1));
    return smoothstep(1.15, 0.55, dist);
  }

  float sinkBoilMask(vec2 worldXZ, vec2 shipXZ, float boilIntensity) {
    if (boilIntensity <= 0.001) return 0.0;
    vec2 d = worldXZ - shipXZ;
    float dist = length(vec2(d.x / 1.85, d.y / 5.25));
    float envelope = smoothstep(1.55, 0.3, dist);
    float coreFroth = smoothstep(1.25, 0.15, dist);
    float churnA = valueNoise(worldXZ * 1.1 + vec2(uTime * 0.9, -uTime * 0.75));
    float churnB = valueNoise(worldXZ * 2.3 - vec2(uTime * 1.4, uTime * 1.05));
    float ripple = sin(dist * 20.0 - uTime * 7.5) * 0.5 + 0.5;
    float foam = envelope * (0.35 + 0.65 * ripple) * (0.4 + 0.6 * churnA)
               + coreFroth * (0.45 + 0.45 * churnB);
    return clamp(foam, 0.0, 1.0) * boilIntensity;
  }

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec2 xz = vWorldPos.xz;

    // Fine ripple normal perturbation for crisp sun glints
    float r1 = valueNoise(xz * 0.72 + vec2(uTime * 0.42, -uTime * 0.31));
    float r2 = valueNoise(xz * 1.45 + vec2(-uTime * 0.55, uTime * 0.48));
    vec3 ripplePerturb = vec3((r1 - 0.5) * 0.16, 0.0, (r2 - 0.5) * 0.16);
    vec3 N = normalize(vNormal + ripplePerturb);

    // Depth & wave-crest water palette
    float crest = clamp((vWaveY + 0.44) / 0.88, 0.0, 1.0);
    vec3 waterCol = mix(uDeepColor, uMidColor, smoothstep(0.05, 0.62, crest));
    waterCol = mix(waterCol, uShallowColor, smoothstep(0.55, 1.0, crest));

    // Diffuse sun wrap lighting
    vec3 L = normalize(uSunDir);
    float nDotL = clamp(dot(N, L) * 0.6 + 0.4, 0.0, 1.0);
    waterCol *= (0.72 + 0.36 * nDotL);

    // Fresnel sky reflection
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.6);
    vec3 skyRefl = mix(uSkyZenith, uSkyHorizon, 0.72);
    waterCol = mix(waterCol, skyRefl, clamp(fresnel * 0.72, 0.0, 0.78));

    // Sun specular glints path across the waves
    vec3 H = normalize(L + V);
    float specTight = pow(max(dot(N, H), 0.0), 120.0);
    float specBroad = pow(max(dot(N, H), 0.0), 22.0);
    waterCol += uSunColor * (specTight * 0.95 + specBroad * 0.16);

    // Stylized foam lace on high wave crests
    float foamNoise = valueNoise(xz * 0.55 + vec2(uTime * 0.25, uTime * 0.18));
    float crestFoam = smoothstep(0.76, 0.95, crest + (foamNoise - 0.5) * 0.22);
    waterCol = mix(waterCol, uFoamColor, crestFoam * 0.48);

    // Soft ship contact shadow & churning waterline foam collar
    float ownShadowFade = 1.0 - smoothstep(0.35, 0.92, uOwnSinkProgress);
    float enemyShadowFade = 1.0 - smoothstep(0.35, 0.92, uEnemySinkProgress);
    float shipShadow = max(
      hullShadowMask(xz, uOwnShipPos) * ownShadowFade,
      hullShadowMask(xz, uEnemyShipPos) * enemyShadowFade
    );
    waterCol *= (1.0 - shipShadow * 0.28);

    float ownWakeFade = 1.0 - smoothstep(0.0, 0.45, uOwnSinkProgress);
    float enemyWakeFade = 1.0 - smoothstep(0.0, 0.45, uEnemySinkProgress);
    float wake = max(
      hullWakeMask(xz, uOwnShipPos) * ownWakeFade,
      hullWakeMask(xz, uEnemyShipPos) * enemyWakeFade
    );
    waterCol = mix(waterCol, uFoamColor, clamp(wake * 0.72, 0.0, 0.82));

    float sinkBoil = max(
      sinkBoilMask(xz, uOwnShipPos, uOwnSinkBoil),
      sinkBoilMask(xz, uEnemyShipPos, uEnemySinkBoil)
    );
    waterCol = mix(waterCol, uFoamColor, clamp(sinkBoil * 0.9, 0.0, 0.9));

    // Exponential distance fog matching scene.fog
    float dist = length(cameraPosition - vWorldPos);
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    waterCol = mix(waterCol, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(waterCol, 1.0);
  }
`;

function createSkyDome(sunDir: THREE.Vector3): THREE.Mesh {
  const geom = new THREE.SphereGeometry(165, 32, 20);
  const mat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    uniforms: {
      uZenithColor: { value: new THREE.Color(VOCAB_BATTLE_PALETTE.skyZenith) },
      uMidColor: { value: new THREE.Color(VOCAB_BATTLE_PALETTE.skyMid) },
      uHorizonColor: { value: new THREE.Color(VOCAB_BATTLE_PALETTE.skyHorizon) },
      uSunColor: { value: new THREE.Color(VOCAB_BATTLE_PALETTE.sunDisc) },
      uSunGlowColor: { value: new THREE.Color(VOCAB_BATTLE_PALETTE.sunGlow) },
      uSunDir: { value: sunDir.clone() },
    },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  return new THREE.Mesh(geom, mat);
}

function buildSkyEnvironmentMap(
  renderer: THREE.WebGLRenderer,
  sunDir: THREE.Vector3,
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const sky = createSkyDome(sunDir);
  envScene.add(sky);

  const ground = new THREE.Mesh(
    new THREE.SphereGeometry(140, 16, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: VOCAB_BATTLE_PALETTE.oceanMid,
      side: THREE.BackSide,
    }),
  );
  envScene.add(ground);

  const envRT = pmrem.fromScene(envScene, 0.035);

  sky.geometry.dispose();
  (sky.material as THREE.Material).dispose();
  ground.geometry.dispose();
  (ground.material as THREE.Material).dispose();
  pmrem.dispose();

  return envRT;
}

function createCloudCluster(seed: number): THREE.Group {
  const cloud = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.cloudWhite,
    roughness: 0.96,
    metalness: 0.0,
    flatShading: true,
  });
  const puffs = [
    { x: 0, y: 0.15, z: 0, sx: 1.5, sy: 0.75, sz: 1.05, r: 2.4 },
    { x: -2.2, y: -0.25, z: 0.35, sx: 1.3, sy: 0.65, sz: 0.95, r: 1.8 },
    { x: 2.3, y: -0.2, z: -0.25, sx: 1.35, sy: 0.68, sz: 0.95, r: 1.9 },
    { x: 0.8, y: 0.65, z: 0.45, sx: 1.15, sy: 0.75, sz: 0.9, r: 1.55 },
    { x: -1.0, y: 0.5, z: -0.35, sx: 1.1, sy: 0.7, sz: 0.9, r: 1.45 },
  ];
  for (let i = 0; i < puffs.length; i++) {
    const p = puffs[i];
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(p.r, 1), mat);
    puff.position.set(p.x, p.y, p.z);
    puff.scale.set(p.sx, p.sy, p.sz);
    puff.rotation.y = (seed + i) * 0.7;
    cloud.add(puff);
  }
  return cloud;
}

function createPineTree(
  seed: number,
  trunkMat: THREE.Material,
  foliageMats: THREE.Material[],
): THREE.Group {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.18, 1.05, 6), trunkMat);
  trunk.position.y = 0.52;
  tree.add(trunk);

  // Multi-cluster foliage crown (7 clustered sub-meshes in varied green tones)
  const clusters = [
    { x: 0, y: 1.15, z: 0, r: 0.62 },
    { x: -0.28, y: 1.05, z: 0.22, r: 0.48 },
    { x: 0.3, y: 1.08, z: -0.18, r: 0.46 },
    { x: 0.08, y: 1.52, z: 0.14, r: 0.48 },
    { x: -0.14, y: 1.48, z: -0.18, r: 0.44 },
    { x: 0, y: 1.88, z: 0, r: 0.36 },
    { x: 0.15, y: 1.25, z: 0.26, r: 0.38 },
  ];

  for (let i = 0; i < clusters.length; i++) {
    const c = clusters[i];
    const mat = foliageMats[(seed + i) % foliageMats.length];
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(c.r, 0), mat);
    puff.position.set(c.x, c.y, c.z);
    puff.rotation.set((seed + i) * 0.4, (seed + i) * 0.9, 0);
    puff.scale.set(1.0, 0.88, 1.0);
    tree.add(puff);
  }

  return tree;
}

function createLighthouse(): THREE.Group {
  const lh = new THREE.Group();
  const whiteMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.lighthouseWhite,
    roughness: 0.65,
    flatShading: true,
  });
  const redMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.lighthouseRed,
    roughness: 0.6,
    flatShading: true,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.metalDark,
    roughness: 0.5,
    metalness: 0.35,
    flatShading: true,
  });
  const glowMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.lighthouseGlow,
    emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.lighthouseGlow),
    emissiveIntensity: 1.15,
    roughness: 0.2,
  });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.82, 0.55, 8), darkMat);
  plinth.position.y = 0.27;
  lh.add(plinth);

  const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.62, 1.1, 8), whiteMat);
  tier1.position.y = 1.1;
  lh.add(tier1);

  const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 0.65, 8), redMat);
  band1.position.y = 1.97;
  lh.add(band1);

  const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.45, 0.8, 8), whiteMat);
  tier2.position.y = 2.7;
  lh.add(tier2);

  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.46, 0.2, 8), darkMat);
  gallery.position.y = 3.2;
  lh.add(gallery);

  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.48, 8), glowMat);
  lantern.position.y = 3.54;
  lh.add(lantern);

  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.52, 8), redMat);
  roof.position.y = 4.04;
  lh.add(roof);

  return lh;
}

function createDistantIsland(options: {
  scale: number;
  seed: number;
  hasLighthouse?: boolean;
}): { group: THREE.Group; foamRing: THREE.Mesh } {
  const { scale, seed, hasLighthouse = false } = options;
  const island = new THREE.Group();

  const sandMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.islandSand,
    roughness: 0.92,
    metalness: 0.0,
    flatShading: true,
  });
  const grassMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.islandGrass,
    roughness: 0.85,
    flatShading: true,
  });
  const greenMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.islandGreen,
    roughness: 0.88,
    flatShading: true,
  });
  const pineDarkMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.islandPineDark,
    roughness: 0.9,
    flatShading: true,
  });
  const trunkMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.islandTrunk,
    roughness: 0.92,
    flatShading: true,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.islandRock,
    roughness: 0.9,
    metalness: 0.05,
    flatShading: true,
  });
  const shoreFoamMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.oceanFoam,
    roughness: 0.85,
    transparent: true,
    opacity: 0.58,
    flatShading: true,
  });

  // Shoreline foam collar
  const foamRing = new THREE.Mesh(new THREE.TorusGeometry(5.55, 0.24, 5, 18), shoreFoamMat);
  foamRing.rotation.x = Math.PI / 2;
  foamRing.position.y = 0.08;
  island.add(foamRing);

  // Sandy beach base
  const beach = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 5.4, 1.15, 11), sandMat);
  beach.position.y = 0.22;
  island.add(beach);

  // Layered grassy mound + rocky bluff
  const mound = new THREE.Mesh(new THREE.DodecahedronGeometry(2.7, 1), grassMat);
  mound.scale.set(1.25, 0.62, 1.05);
  mound.position.set(0.3, 1.05, -0.15);
  island.add(mound);

  const cragA = new THREE.Mesh(new THREE.DodecahedronGeometry(1.55, 0), rockMat);
  cragA.scale.set(1.1, 1.35, 0.95);
  cragA.position.set(-1.7, 1.45, 0.6);
  cragA.rotation.y = seed * 0.8;
  island.add(cragA);

  const cragB = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), rockMat);
  cragB.position.set(-2.5, 0.95, -0.5);
  island.add(cragB);

  const foliageMats = [greenMat, pineDarkMat, grassMat];
  const treeSpots = [
    { x: 1.4, y: 1.45, z: -0.7, s: 1.0 },
    { x: 2.1, y: 1.1, z: 0.8, s: 0.82 },
    { x: 0.1, y: 1.85, z: -1.1, s: 0.92 },
    { x: -0.35, y: 1.55, z: 1.35, s: 0.78 },
  ];
  treeSpots.forEach((spot, idx) => {
    const tree = createPineTree(seed + idx * 3, trunkMat, foliageMats);
    tree.position.set(spot.x, spot.y, spot.z);
    tree.scale.setScalar(spot.s);
    island.add(tree);
  });

  if (hasLighthouse) {
    const lighthouse = createLighthouse();
    lighthouse.position.set(-1.55, 2.25, 0.55);
    lighthouse.scale.setScalar(0.95);
    island.add(lighthouse);
  }

  island.scale.setScalar(scale);
  return { group: island, foamRing };
}

interface SeabirdRig {
  root: THREE.Group;
  leftWing: THREE.Group;
  rightWing: THREE.Group;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  altitude: number;
  angularSpeed: number;
  phase: number;
}

function createSeabird(
  bodyMat: THREE.Material,
  tipMat: THREE.Material,
  cfg: Omit<SeabirdRig, "root" | "leftWing" | "rightWing">,
): SeabirdRig {
  const root = new THREE.Group();

  const body = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.55, 5), bodyMat);
  body.rotation.x = Math.PI / 2;
  root.add(body);

  const buildWing = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.16), bodyMat);
    inner.position.set(side * 0.22, 0, 0);
    pivot.add(inner);

    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 0.11), tipMat);
    tip.position.set(side * 0.54, 0.02, -0.04);
    tip.rotation.y = side * -0.28;
    pivot.add(tip);
    return pivot;
  };

  const leftWing = buildWing(-1);
  const rightWing = buildWing(1);
  root.add(leftWing);
  root.add(rightWing);

  return { root, leftWing, rightWing, ...cfg };
}

export function createOceanAndSky(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
): OceanEnvironmentRig {
  const group = new THREE.Group();
  const fogDensity = 0.0072;
  scene.fog = new THREE.FogExp2(VOCAB_BATTLE_PALETTE.fogColor, fogDensity);

  const sunDir = new THREE.Vector3(...SUN_VISUAL_DIR).normalize();
  const envRT = buildSkyEnvironmentMap(renderer, sunDir);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.72;

  const sky = createSkyDome(sunDir);
  group.add(sky);

  // Lighting rig
  const hemi = new THREE.HemisphereLight(
    VOCAB_BATTLE_PALETTE.hemiSky,
    VOCAB_BATTLE_PALETTE.hemiGround,
    1.1,
  );
  group.add(hemi);

  const sun = new THREE.DirectionalLight(VOCAB_BATTLE_PALETTE.sunLight, 1.95);
  sun.position.set(...SUN_LIGHT_POS);
  sun.castShadow = true;
  const dpr = window.devicePixelRatio || 1;
  const shadowSize = dpr >= 1.5 ? 2048 : 1024;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 92;
  sun.shadow.camera.left = -18;
  sun.shadow.camera.right = 18;
  sun.shadow.camera.top = 24;
  sun.shadow.camera.bottom = -24;
  sun.shadow.bias = -0.0004;
  group.add(sun);

  const fillLight = new THREE.DirectionalLight(VOCAB_BATTLE_PALETTE.skyMid, 0.52);
  fillLight.position.set(-22, 16, 26);
  group.add(fillLight);

  // GPU-animated stylized ocean shader
  const waterGeom = new THREE.PlaneGeometry(
    WATER_PLANE_SIZE,
    WATER_PLANE_SIZE,
    WATER_SEGMENTS,
    WATER_SEGMENTS,
  );
  waterGeom.rotateX(-Math.PI / 2);

  const waterUniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color(VOCAB_BATTLE_PALETTE.oceanDeep) },
    uMidColor: { value: new THREE.Color(VOCAB_BATTLE_PALETTE.oceanMid) },
    uShallowColor: { value: new THREE.Color(VOCAB_BATTLE_PALETTE.oceanShallow) },
    uFoamColor: { value: new THREE.Color(VOCAB_BATTLE_PALETTE.oceanFoam) },
    uSkyHorizon: { value: new THREE.Color(VOCAB_BATTLE_PALETTE.skyHorizon) },
    uSkyZenith: { value: new THREE.Color(VOCAB_BATTLE_PALETTE.skyZenith) },
    uFogColor: { value: new THREE.Color(VOCAB_BATTLE_PALETTE.fogColor) },
    uFogDensity: { value: fogDensity },
    uSunDir: { value: sunDir.clone() },
    uSunColor: { value: new THREE.Color(VOCAB_BATTLE_PALETTE.sunDisc) },
    uOwnShipPos: { value: new THREE.Vector2(OWN_SHIP_X, OWN_SHIP_Z) },
    uEnemyShipPos: { value: new THREE.Vector2(ENEMY_SHIP_X, ENEMY_SHIP_Z) },
    uOwnSinkProgress: { value: 0 },
    uOwnSinkBoil: { value: 0 },
    uEnemySinkProgress: { value: 0 },
    uEnemySinkBoil: { value: 0 },
  };

  const waterMat = new THREE.ShaderMaterial({
    vertexShader: OCEAN_VERTEX_SHADER,
    fragmentShader: OCEAN_FRAGMENT_SHADER,
    uniforms: waterUniforms,
  });

  const waterMesh = new THREE.Mesh(waterGeom, waterMat);
  waterMesh.frustumCulled = false;
  group.add(waterMesh);

  // Horizon islands positioned cleanly within both split & landscape camera frustums
  const islandSpecs = [
    { x: -7, z: -64, s: 1.25, seed: 1, hasLighthouse: true },
    { x: 24, z: -72, s: 1.35, seed: 4, hasLighthouse: false },
    { x: 6, z: -96, s: 1.75, seed: 7, hasLighthouse: false },
    { x: -28, z: -48, s: 1.15, seed: 11, hasLighthouse: false },
  ];
  const islandFoamRings: THREE.Mesh[] = [];
  for (const spec of islandSpecs) {
    const { group: island, foamRing } = createDistantIsland({
      scale: spec.s,
      seed: spec.seed,
      hasLighthouse: spec.hasLighthouse,
    });
    island.position.set(spec.x, -0.2, spec.z);
    group.add(island);
    islandFoamRings.push(foamRing);
  }

  // Visible drifting clouds across upper sky band
  const clouds: Array<{ mesh: THREE.Group; speed: number; baseZ: number }> = [];
  const cloudPlacements = [
    { x: -24, y: 13.5, z: -72, speed: 0.65, scale: 1.05 },
    { x: 4, y: 16.5, z: -86, speed: 0.45, scale: 1.25 },
    { x: 28, y: 14.2, z: -78, speed: 0.72, scale: 1.1 },
    { x: -12, y: 18.0, z: -98, speed: 0.52, scale: 1.35 },
    { x: 42, y: 12.8, z: -66, speed: 0.8, scale: 0.95 },
    { x: -42, y: 15.0, z: -68, speed: 0.58, scale: 1.0 },
    { x: 18, y: 17.5, z: -102, speed: 0.4, scale: 1.4 },
  ];
  cloudPlacements.forEach((cfg, idx) => {
    const c = createCloudCluster(idx);
    c.position.set(cfg.x, cfg.y, cfg.z);
    c.scale.setScalar(cfg.scale);
    group.add(c);
    clouds.push({ mesh: c, speed: cfg.speed, baseZ: cfg.z });
  });

  // Circling seabirds over the strait
  const birdBodyMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.seabirdWhite,
    roughness: 0.7,
    flatShading: true,
  });
  const birdTipMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.seabirdTip,
    roughness: 0.8,
    flatShading: true,
  });
  const seabirdConfigs = [
    { centerX: -4, centerZ: -26, radiusX: 8, radiusZ: 5, altitude: 8.2, angularSpeed: 0.34, phase: 0.2 },
    { centerX: -2, centerZ: -28, radiusX: 6.5, radiusZ: 4.5, altitude: 9.1, angularSpeed: 0.38, phase: 1.4 },
    { centerX: 8, centerZ: -38, radiusX: 11, radiusZ: 6, altitude: 10.2, angularSpeed: 0.28, phase: 2.8 },
    { centerX: 6, centerZ: -40, radiusX: 9.5, radiusZ: 5.5, altitude: 9.6, angularSpeed: 0.31, phase: 3.9 },
    { centerX: 1, centerZ: -20, radiusX: 7, radiusZ: 4, altitude: 7.8, angularSpeed: 0.36, phase: 5.1 },
  ];
  const seabirds = seabirdConfigs.map((cfg) => {
    const bird = createSeabird(birdBodyMat, birdTipMat, cfg);
    group.add(bird.root);
    return bird;
  });

  scene.add(group);

  const update = (timeSec: number, dtSec: number) => {
    waterUniforms.uTime.value = timeSec;

    for (let i = 0; i < islandFoamRings.length; i++) {
      const pulse = 1 + Math.sin(timeSec * 1.8 + i * 1.3) * 0.035;
      islandFoamRings[i].scale.set(pulse, pulse, 1);
    }

    for (const cloud of clouds) {
      cloud.mesh.position.x += cloud.speed * dtSec;
      if (cloud.mesh.position.x > 68) {
        cloud.mesh.position.x = -68;
        cloud.mesh.position.z = cloud.baseZ;
      }
    }

    for (const bird of seabirds) {
      const angle = timeSec * bird.angularSpeed + bird.phase;
      const x = bird.centerX + Math.cos(angle) * bird.radiusX;
      const z = bird.centerZ + Math.sin(angle) * bird.radiusZ;
      const dx = -Math.sin(angle) * bird.radiusX * bird.angularSpeed;
      const dz = Math.cos(angle) * bird.radiusZ * bird.angularSpeed;

      bird.root.position.set(
        x,
        bird.altitude + Math.sin(timeSec * 1.4 + bird.phase) * 0.35,
        z,
      );
      bird.root.rotation.y = Math.atan2(dx, dz);

      const flap = Math.sin(timeSec * 6.5 + bird.phase * 3.0) * 0.42;
      bird.leftWing.rotation.z = flap;
      bird.rightWing.rotation.z = -flap;
    }
  };

  update(0, 0);

  const dispose = () => {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
    envRT.dispose();
    if (scene.environment === envRT.texture) {
      scene.environment = null;
    }
    scene.remove(group);
  };

  const setShipSinkState = (
    ownSinkProgress: number,
    ownBoilIntensity: number,
    enemySinkProgress: number,
    enemyBoilIntensity: number,
  ) => {
    waterUniforms.uOwnSinkProgress.value = THREE.MathUtils.clamp(ownSinkProgress, 0, 1);
    waterUniforms.uOwnSinkBoil.value = THREE.MathUtils.clamp(ownBoilIntensity, 0, 1);
    waterUniforms.uEnemySinkProgress.value = THREE.MathUtils.clamp(enemySinkProgress, 0, 1);
    waterUniforms.uEnemySinkBoil.value = THREE.MathUtils.clamp(enemyBoilIntensity, 0, 1);
  };

  return { group, setShipSinkState, update, dispose };
}
