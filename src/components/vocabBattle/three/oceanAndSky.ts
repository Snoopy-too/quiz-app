import * as THREE from "three";
import { VOCAB_BATTLE_PALETTE } from "../../../theme/vocabBattlePalette";
import { WATER_PLANE_SIZE, WATER_SEGMENTS, getWaveHeight } from "./constants";

export interface OceanEnvironmentRig {
  group: THREE.Group;
  update: (timeSec: number, dtSec: number) => void;
  dispose: () => void;
}

function createSkyDome(): THREE.Mesh {
  const geom = new THREE.SphereGeometry(140, 24, 16);
  const posAttr = geom.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);

  const zenith = new THREE.Color(VOCAB_BATTLE_PALETTE.skyZenith);
  const horizon = new THREE.Color(VOCAB_BATTLE_PALETTE.skyHorizon);
  const tmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const y = posAttr.getY(i);
    const t = THREE.MathUtils.clamp((y + 10) / 95, 0, 1);
    tmp.copy(horizon).lerp(zenith, Math.pow(t, 0.72));
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  return new THREE.Mesh(geom, mat);
}

function createCloudCluster(seed: number): THREE.Group {
  const cloud = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.cloudWhite,
    roughness: 0.95,
    metalness: 0.0,
    flatShading: true,
  });
  const puffs = [
    { x: 0, y: 0, z: 0, r: 2.3 },
    { x: -2.0, y: -0.35, z: 0.3, r: 1.75 },
    { x: 2.1, y: -0.3, z: -0.2, r: 1.85 },
    { x: 0.6, y: 0.5, z: 0.5, r: 1.5 },
  ];
  for (let i = 0; i < puffs.length; i++) {
    const p = puffs[i];
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(p.r, 1), mat);
    puff.position.set(p.x, p.y, p.z);
    puff.scale.set(1.2, 0.75, 0.95);
    puff.rotation.y = (seed + i) * 0.7;
    cloud.add(puff);
  }
  return cloud;
}

function createDistantIsland(scale: number): THREE.Group {
  const island = new THREE.Group();
  const sandMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.islandSand,
    roughness: 0.9,
    metalness: 0.0,
    flatShading: true,
  });
  const greenMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.islandGreen,
    roughness: 0.85,
    metalness: 0.0,
    flatShading: true,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.islandRock,
    roughness: 0.9,
    metalness: 0.05,
    flatShading: true,
  });

  const base = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 5.2, 1.3, 8), sandMat);
  base.position.y = 0.2;
  island.add(base);

  const hill = new THREE.Mesh(new THREE.ConeGeometry(3.2, 3.2, 7), greenMat);
  hill.position.set(0.3, 1.8, -0.2);
  island.add(hill);

  const peak = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4, 0), rockMat);
  peak.position.set(-1.3, 1.4, 0.6);
  island.add(peak);

  island.scale.setScalar(scale);
  return island;
}

export function createOceanAndSky(scene: THREE.Scene): OceanEnvironmentRig {
  const group = new THREE.Group();
  scene.fog = new THREE.FogExp2(VOCAB_BATTLE_PALETTE.fogColor, 0.0085);

  const sky = createSkyDome();
  group.add(sky);

  // Lighting rig
  const hemi = new THREE.HemisphereLight(
    VOCAB_BATTLE_PALETTE.hemiSky,
    VOCAB_BATTLE_PALETTE.hemiGround,
    1.15,
  );
  group.add(hemi);

  const sun = new THREE.DirectionalLight(VOCAB_BATTLE_PALETTE.sunLight, 1.75);
  sun.position.set(22, 36, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 5;
  sun.shadow.camera.far = 95;
  sun.shadow.camera.left = -28;
  sun.shadow.camera.right = 28;
  sun.shadow.camera.top = 28;
  sun.shadow.camera.bottom = -28;
  sun.shadow.bias = -0.0005;
  group.add(sun);

  const fillLight = new THREE.DirectionalLight(VOCAB_BATTLE_PALETTE.skyZenith, 0.45);
  fillLight.position.set(-20, 14, -22);
  group.add(fillLight);

  // Vertex-animated stylized low-poly ocean
  const waterGeom = new THREE.PlaneGeometry(
    WATER_PLANE_SIZE,
    WATER_PLANE_SIZE,
    WATER_SEGMENTS,
    WATER_SEGMENTS,
  );
  waterGeom.rotateX(-Math.PI / 2);

  const posAttr = waterGeom.attributes.position;
  const baseXZ = new Float32Array(posAttr.count * 2);
  const colors = new Float32Array(posAttr.count * 3);
  for (let i = 0; i < posAttr.count; i++) {
    baseXZ[i * 2] = posAttr.getX(i);
    baseXZ[i * 2 + 1] = posAttr.getZ(i);
  }
  waterGeom.setAttribute("color", new THREE.BufferAttribute(colors, 3));

  const waterMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.34,
    metalness: 0.14,
    flatShading: true,
  });

  const waterMesh = new THREE.Mesh(waterGeom, waterMat);
  waterMesh.receiveShadow = true;
  group.add(waterMesh);

  // Distant horizon islands
  const islandSpecs = [
    { x: -34, z: -42, s: 1.5 },
    { x: 38, z: -36, s: 1.2 },
    { x: -42, z: 6, s: 1.0 },
    { x: 44, z: 12, s: 1.3 },
  ];
  for (const spec of islandSpecs) {
    const island = createDistantIsland(spec.s);
    island.position.set(spec.x, -0.2, spec.z);
    group.add(island);
  }

  // Drifting clouds
  const clouds: Array<{ mesh: THREE.Group; speed: number; baseZ: number }> = [];
  const cloudPlacements = [
    { x: -28, y: 24, z: -48, speed: 0.7 },
    { x: 16, y: 27, z: -55, speed: 0.5 },
    { x: 42, y: 22, z: -38, speed: 0.85 },
    { x: -45, y: 26, z: -30, speed: 0.6 },
  ];
  cloudPlacements.forEach((cfg, idx) => {
    const c = createCloudCluster(idx);
    c.position.set(cfg.x, cfg.y, cfg.z);
    group.add(c);
    clouds.push({ mesh: c, speed: cfg.speed, baseZ: cfg.z });
  });

  scene.add(group);

  const deepColor = new THREE.Color(VOCAB_BATTLE_PALETTE.oceanDeep);
  const shallowColor = new THREE.Color(VOCAB_BATTLE_PALETTE.oceanShallow);
  const foamColor = new THREE.Color(VOCAB_BATTLE_PALETTE.oceanFoam);
  const tmpColor = new THREE.Color();

  const update = (timeSec: number, dtSec: number) => {
    const pos = waterGeom.attributes.position as THREE.BufferAttribute;
    const col = waterGeom.attributes.color as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      const x = baseXZ[i * 2];
      const z = baseXZ[i * 2 + 1];
      const y = getWaveHeight(x, z, timeSec);
      pos.setY(i, y);

      const crest = THREE.MathUtils.clamp((y + 0.45) / 0.9, 0, 1);
      tmpColor.copy(deepColor).lerp(shallowColor, crest);
      if (crest > 0.78) {
        tmpColor.lerp(foamColor, (crest - 0.78) * 1.4);
      }
      col.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
    }

    pos.needsUpdate = true;
    col.needsUpdate = true;
    waterGeom.computeVertexNormals();

    for (const cloud of clouds) {
      cloud.mesh.position.x += cloud.speed * dtSec;
      if (cloud.mesh.position.x > 65) {
        cloud.mesh.position.x = -65;
        cloud.mesh.position.z = cloud.baseZ;
      }
    }
  };

  // Run initial frame so wave heights/colors exist immediately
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
    scene.remove(group);
  };

  return { group, update, dispose };
}
