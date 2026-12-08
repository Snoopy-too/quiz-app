import * as THREE from "three";
import { VOCAB_BATTLE_PALETTE } from "../../../theme/vocabBattlePalette";
import { getWaveHeight } from "./constants";

export interface TorpedoFlightState {
  active: boolean;
  isIncoming: boolean;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  currentPos: THREE.Vector3;
  durationMs: number;
  elapsedMs: number;
}

export interface EffectsRig {
  group: THREE.Group;
  launchTorpedo: (
    from: THREE.Vector3,
    to: THREE.Vector3,
    durationMs: number,
    isIncoming?: boolean,
  ) => void;
  spawnDudInterceptor: (from: THREE.Vector3, target: THREE.Vector3) => void;
  triggerInterceptExplosion: (fromDeck: THREE.Vector3, progress: number) => void;
  triggerHullImpact: (impactPos: THREE.Vector3) => void;
  startShipSinkingEffects: (shipPos: THREE.Vector3, shipYaw: number) => void;
  clearSinkingEffects: () => void;
  clearTorpedo: () => void;
  update: (timeSec: number, dtSec: number) => void;
  getActiveTorpedoWorldPos: (out: THREE.Vector3) => boolean;
  dispose: () => void;
}

interface BallisticParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
}

interface TransientBurst {
  mesh: THREE.Group;
  age: number;
  maxAge: number;
  kind: "explosion" | "splash" | "dud_missile";
  startPos?: THREE.Vector3;
  endPos?: THREE.Vector3;
  onArrive?: () => void;
  particles?: BallisticParticle[];
  shockwave?: THREE.Mesh;
  geyser?: THREE.Mesh;
  light?: THREE.PointLight;
  trailAcc?: number;
}

interface SmokePuffSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  isSteam: boolean;
  hasGlow: boolean;
  active: boolean;
  age: number;
  life: number;
  vx: number;
  vy: number;
  vz: number;
  startScale: number;
  endScale: number;
  peakOpacity: number;
  swaySeed: number;
  spinSpeed: number;
}

interface BubbleSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  active: boolean;
  age: number;
  life: number;
  x: number;
  z: number;
  driftVx: number;
  driftVz: number;
  targetScale: number;
  peakOpacity: number;
  seed: number;
}

interface BoilRingSlot {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  x: number;
  z: number;
  endScale: number;
}

interface SinkingEffectInstance {
  group: THREE.Group;
  shipPos: THREE.Vector3;
  cosYaw: number;
  sinYaw: number;
  elapsed: number;
  smokeAcc: number;
  bubbleAcc: number;
  ringAcc: number;
  blast1Fired: boolean;
  blast2Fired: boolean;
  smokeGeom: THREE.IcosahedronGeometry;
  bubbleGeom: THREE.SphereGeometry;
  boilRingGeom: THREE.RingGeometry;
  smokeSlots: SmokePuffSlot[];
  bubbleSlots: BubbleSlot[];
  boilRingSlots: BoilRingSlot[];
}

export function createEffectsRig(scene: THREE.Scene): EffectsRig {
  const group = new THREE.Group();
  scene.add(group);

  // Main Torpedo Mesh
  const torpedoGroup = new THREE.Group();
  torpedoGroup.visible = false;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.torpedoBody,
    roughness: 0.32,
    metalness: 0.65,
    flatShading: true,
  });
  const noseMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.torpedoNose,
    roughness: 0.28,
    metalness: 0.25,
    emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.torpedoNose),
    emissiveIntensity: 0.65,
    flatShading: true,
  });
  const collarMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.torpedoGlow,
    emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.torpedoGlow),
    emissiveIntensity: 0.9,
    roughness: 0.25,
  });
  const finMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.torpedoFin,
    roughness: 0.38,
    metalness: 0.35,
    flatShading: true,
  });
  const propMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.brassProp,
    roughness: 0.3,
    metalness: 0.78,
    flatShading: true,
  });

  const torpedoBody = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.23, 1.55, 10), bodyMat);
  torpedoBody.rotation.x = Math.PI / 2;
  torpedoGroup.add(torpedoBody);

  const warheadCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.16, 10), collarMat);
  warheadCollar.rotation.x = Math.PI / 2;
  warheadCollar.position.z = 0.68;
  torpedoGroup.add(warheadCollar);

  const torpedoNose = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.5, 10), noseMat);
  torpedoNose.rotation.x = Math.PI / 2;
  torpedoNose.position.z = 1.01;
  torpedoGroup.add(torpedoNose);

  const finV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.68, 0.36), finMat);
  finV.position.z = -0.62;
  torpedoGroup.add(finV);

  const finH = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.36), finMat);
  finH.position.z = -0.62;
  torpedoGroup.add(finH);

  const propGroup = new THREE.Group();
  propGroup.position.z = -0.84;
  const bladeA = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.04), propMat);
  const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.04), propMat);
  propGroup.add(bladeA, bladeB);
  torpedoGroup.add(propGroup);

  group.add(torpedoGroup);

  // Incoming / Outgoing Target Reticle Ring on Water Surface
  const targetRingGroup = new THREE.Group();
  targetRingGroup.visible = false;
  const targetOuterMat = new THREE.MeshBasicMaterial({
    color: VOCAB_BATTLE_PALETTE.targetRingDanger,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const targetInnerMat = new THREE.MeshBasicMaterial({
    color: VOCAB_BATTLE_PALETTE.targetRingDanger,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const targetOuterRing = new THREE.Mesh(new THREE.RingGeometry(1.75, 2.05, 28), targetOuterMat);
  targetOuterRing.rotation.x = -Math.PI / 2;
  const targetInnerRing = new THREE.Mesh(new THREE.RingGeometry(0.95, 1.15, 24), targetInnerMat);
  targetInnerRing.rotation.x = -Math.PI / 2;
  targetRingGroup.add(targetOuterRing, targetInnerRing);
  group.add(targetRingGroup);

  // Continuous 24-particle Foamy Wake Ribbon behind active Torpedo
  const wakeGeom = new THREE.IcosahedronGeometry(0.22, 0);
  const wakePuffs: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
    age: number;
    lateralSeed: number;
  }> = [];
  for (let i = 0; i < 24; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: VOCAB_BATTLE_PALETTE.splashFoam,
      roughness: 0.88,
      metalness: 0.0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      flatShading: true,
    });
    const puff = new THREE.Mesh(wakeGeom, mat);
    puff.visible = false;
    group.add(puff);
    wakePuffs.push({
      mesh: puff,
      mat,
      age: i / 24,
      lateralSeed: Math.sin(i * 2.17) * 0.42,
    });
  }

  const flight: TorpedoFlightState = {
    active: false,
    isIncoming: false,
    startPos: new THREE.Vector3(),
    endPos: new THREE.Vector3(),
    currentPos: new THREE.Vector3(),
    durationMs: 12000,
    elapsedMs: 0,
  };

  const bursts: TransientBurst[] = [];
  const sinkingEffects: SinkingEffectInstance[] = [];
  const HULL_SMOKE_STATIONS_Z = [-1.9, 0.5, 2.3] as const;

  const localToWorldXZ = (
    inst: SinkingEffectInstance,
    lx: number,
    lz: number,
  ): [number, number] => {
    const wx = inst.shipPos.x + lx * inst.cosYaw + lz * inst.sinYaw;
    const wz = inst.shipPos.z - lx * inst.sinYaw + lz * inst.cosYaw;
    return [wx, wz];
  };

  const spawnSinkingSmokePuff = (
    inst: SinkingEffectInstance,
    timeSec: number,
    preferSteam = false,
  ) => {
    const slot =
      inst.smokeSlots.find((s) => !s.active && (preferSteam ? s.isSteam : inst.elapsed > 1.1 || !s.isSteam)) ??
      inst.smokeSlots.find((s) => !s.active);
    if (!slot) return;

    const stationZ =
      HULL_SMOKE_STATIONS_Z[Math.floor(Math.random() * HULL_SMOKE_STATIONS_Z.length)];
    const lx = (Math.random() - 0.5) * 0.72;
    const lz = stationZ + (Math.random() - 0.5) * 0.65;
    const [wx, wz] = localToWorldXZ(inst, lx, lz);
    const waveY = getWaveHeight(wx, wz, timeSec);
    const deckT = Math.min(1, inst.elapsed / 3.0);
    const wy = THREE.MathUtils.lerp(2.2, waveY + 0.15, deckT);

    slot.active = true;
    slot.age = 0;
    slot.life = slot.isSteam ? 1.8 + Math.random() * 0.8 : 2.0 + Math.random() * 1.1;
    slot.vx = 0.85 + Math.random() * 0.6;
    slot.vy = slot.isSteam ? 2.2 + Math.random() * 1.2 : 1.9 + Math.random() * 1.4;
    slot.vz = (Math.random() - 0.5) * 0.55;
    slot.startScale = 0.55;
    slot.endScale = slot.isSteam ? 2.2 + Math.random() * 0.9 : 2.5 + Math.random() * 1.0;
    slot.peakOpacity = slot.isSteam ? 0.68 + Math.random() * 0.12 : 0.72 + Math.random() * 0.12;
    slot.swaySeed = Math.random() * Math.PI * 2;
    slot.spinSpeed = (Math.random() - 0.5) * 1.2;

    slot.mesh.visible = true;
    slot.mesh.position.set(wx, wy, wz);
    slot.mesh.scale.setScalar(slot.startScale);
    slot.mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
    slot.mat.opacity = 0;
    slot.mat.emissiveIntensity = 0;
  };

  const spawnSurfaceBubble = (inst: SinkingEffectInstance, timeSec: number) => {
    const slot = inst.bubbleSlots.find((s) => !s.active);
    if (!slot) return;

    const angle = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random());
    const lx = Math.cos(angle) * rad * 2.0;
    const lz = Math.sin(angle) * rad * 4.6 - 0.2;
    const [wx, wz] = localToWorldXZ(inst, lx, lz);
    const waveY = getWaveHeight(wx, wz, timeSec);

    const outX = wx - inst.shipPos.x;
    const outZ = wz - inst.shipPos.z;
    const outLen = Math.max(0.25, Math.hypot(outX, outZ));
    const driftSpeed = 0.35 + Math.random() * 0.55;

    slot.active = true;
    slot.age = 0;
    slot.life = 0.75 + Math.random() * 0.8;
    slot.x = wx;
    slot.z = wz;
    slot.driftVx = (outX / outLen) * driftSpeed + (Math.random() - 0.5) * 0.2;
    slot.driftVz = (outZ / outLen) * driftSpeed + (Math.random() - 0.5) * 0.2;
    slot.targetScale = 0.45 + Math.random() * 1.0;
    slot.peakOpacity = 0.75 + Math.random() * 0.2;
    slot.seed = Math.random() * Math.PI * 2;

    slot.mesh.visible = true;
    slot.mesh.position.set(wx, waveY - 0.85, wz);
    slot.mesh.scale.setScalar(0.18 * slot.targetScale);
    slot.mat.opacity = 0;
  };

  const spawnBoilRing = (inst: SinkingEffectInstance, timeSec: number) => {
    const slot = inst.boilRingSlots.find((s) => !s.active);
    if (!slot) return;

    const lx = (Math.random() - 0.5) * 2.2;
    const lz = (Math.random() - 0.5) * 7.2;
    const [wx, wz] = localToWorldXZ(inst, lx, lz);
    const waveY = getWaveHeight(wx, wz, timeSec);

    slot.active = true;
    slot.age = 0;
    slot.life = 1.25;
    slot.x = wx;
    slot.z = wz;
    slot.endScale = 2.8 + Math.random() * 1.1;

    slot.mesh.visible = true;
    slot.mesh.position.set(wx, waveY + 0.12, wz);
    slot.mesh.scale.setScalar(0.6);
    slot.mat.opacity = 0.78;
  };

  const disposeSinkingEffect = (inst: SinkingEffectInstance) => {
    group.remove(inst.group);
    inst.smokeGeom.dispose();
    inst.bubbleGeom.dispose();
    inst.boilRingGeom.dispose();
    for (const s of inst.smokeSlots) {
      s.mat.dispose();
    }
    for (const b of inst.bubbleSlots) {
      b.mat.dispose();
    }
    for (const r of inst.boilRingSlots) {
      r.mat.dispose();
    }
  };

  const clearSinkingEffects = () => {
    for (const inst of sinkingEffects) {
      disposeSinkingEffect(inst);
    }
    sinkingEffects.length = 0;
  };

  const startShipSinkingEffects = (shipPos: THREE.Vector3, shipYaw: number) => {
    const instGroup = new THREE.Group();
    group.add(instGroup);

    const smokeGeom = new THREE.IcosahedronGeometry(0.46, 1);
    const bubbleGeom = new THREE.SphereGeometry(0.24, 10, 8);
    const boilRingGeom = new THREE.RingGeometry(0.5, 0.88, 24);

    const smokeSlots: SmokePuffSlot[] = [];
    for (let i = 0; i < 36; i++) {
      const isSteam = i % 6 === 5;
      const colorHex = isSteam
        ? VOCAB_BATTLE_PALETTE.smokeSteam
        : i % 5 === 0 || i % 5 === 1
          ? VOCAB_BATTLE_PALETTE.smokeCharcoal
          : i % 5 === 2 || i % 5 === 3
            ? VOCAB_BATTLE_PALETTE.smokeDark
            : VOCAB_BATTLE_PALETTE.smokeMid;
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: isSteam
          ? new THREE.Color(0x000000)
          : new THREE.Color(VOCAB_BATTLE_PALETTE.explosionMid),
        emissiveIntensity: 0,
        roughness: 0.96,
        metalness: 0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        flatShading: true,
      });
      const mesh = new THREE.Mesh(smokeGeom, mat);
      mesh.visible = false;
      instGroup.add(mesh);
      smokeSlots.push({
        mesh,
        mat,
        isSteam,
        hasGlow: !isSteam,
        active: false,
        age: 0,
        life: 2.5,
        vx: 1,
        vy: 2.4,
        vz: 0,
        startScale: 0.55,
        endScale: 3.0,
        peakOpacity: 0.78,
        swaySeed: i,
        spinSpeed: 0.4,
      });
    }

    const bubbleSlots: BubbleSlot[] = [];
    for (let i = 0; i < 48; i++) {
      const colorHex =
        i % 2 === 0 ? VOCAB_BATTLE_PALETTE.bubbleCore : VOCAB_BATTLE_PALETTE.bubbleAqua;
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.14,
        metalness: 0.12,
        emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.bubbleAqua),
        emissiveIntensity: 0.25,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(bubbleGeom, mat);
      mesh.visible = false;
      instGroup.add(mesh);
      bubbleSlots.push({
        mesh,
        mat,
        active: false,
        age: 0,
        life: 1.1,
        x: 0,
        z: 0,
        driftVx: 0,
        driftVz: 0,
        targetScale: 1,
        peakOpacity: 0.85,
        seed: i,
      });
    }

    const boilRingSlots: BoilRingSlot[] = [];
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: VOCAB_BATTLE_PALETTE.bubbleFoamRing,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(boilRingGeom, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      instGroup.add(mesh);
      boilRingSlots.push({
        mesh,
        mat,
        active: false,
        age: 0,
        life: 1.25,
        x: 0,
        z: 0,
        endScale: 3.2,
      });
    }

    const inst: SinkingEffectInstance = {
      group: instGroup,
      shipPos: shipPos.clone(),
      cosYaw: Math.cos(shipYaw),
      sinYaw: Math.sin(shipYaw),
      elapsed: 0,
      smokeAcc: 0,
      bubbleAcc: 0,
      ringAcc: 0,
      blast1Fired: false,
      blast2Fired: false,
      smokeGeom,
      bubbleGeom,
      boilRingGeom,
      smokeSlots,
      bubbleSlots,
      boilRingSlots,
    };

    sinkingEffects.push(inst);

    // Seed immediate billowing smoke right on lethal hit
    for (let i = 0; i < 4; i++) {
      spawnSinkingSmokePuff(inst, 0, false);
    }
  };

  const spawnSplashPuff = (pos: THREE.Vector3, scale = 0.45) => {
    const g = new THREE.Group();
    g.position.copy(pos);
    const mat = new THREE.MeshStandardMaterial({
      color: VOCAB_BATTLE_PALETTE.splashFoam,
      roughness: 0.9,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      flatShading: true,
    });
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(scale, 0), mat);
    g.add(puff);
    group.add(g);
    bursts.push({ mesh: g, age: 0, maxAge: 0.38, kind: "explosion" });
  };

  const spawnExplosionAt = (pos: THREE.Vector3, scale = 1) => {
    const burstGroup = new THREE.Group();
    burstGroup.position.copy(pos);

    const coreMat = new THREE.MeshStandardMaterial({
      color: VOCAB_BATTLE_PALETTE.explosionCore,
      emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.explosionCore),
      emissiveIntensity: 1.35,
      roughness: 0.35,
      transparent: true,
      opacity: 0.96,
      flatShading: true,
    });
    const outerMat = new THREE.MeshStandardMaterial({
      color: VOCAB_BATTLE_PALETTE.explosionMid,
      emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.explosionOuter),
      emissiveIntensity: 0.72,
      roughness: 0.55,
      transparent: true,
      opacity: 0.88,
      flatShading: true,
    });
    const waterMat = new THREE.MeshStandardMaterial({
      color: VOCAB_BATTLE_PALETTE.waterGeyser,
      roughness: 0.75,
      transparent: true,
      opacity: 0.85,
      flatShading: true,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: VOCAB_BATTLE_PALETTE.splashFoam,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.92 * scale, 1), coreMat);
    burstGroup.add(core);

    for (let i = 0; i < 7; i++) {
      const lobe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.58 * scale, 0), outerMat);
      const angle = (i / 7) * Math.PI * 2;
      lobe.position.set(
        Math.cos(angle) * 0.75 * scale,
        (0.25 + (i % 2) * 0.35) * scale,
        Math.sin(angle) * 0.75 * scale,
      );
      burstGroup.add(lobe);
    }

    // Tall white water geyser column
    const geyser = new THREE.Mesh(
      new THREE.ConeGeometry(0.7 * scale, 3.6 * scale, 8),
      waterMat,
    );
    geyser.position.y = 1.2 * scale;
    burstGroup.add(geyser);

    // Expanding surface shockwave ring
    const shockwave = new THREE.Mesh(new THREE.RingGeometry(0.65 * scale, 1.05 * scale, 24), ringMat);
    shockwave.rotation.x = -Math.PI / 2;
    shockwave.position.y = -pos.y + getWaveHeight(pos.x, pos.z, 0) + 0.14;
    burstGroup.add(shockwave);

    // 10 Ballistic water & debris droplets arcing upward
    const particles: BallisticParticle[] = [];
    for (let i = 0; i < 10; i++) {
      const isFire = i < 4;
      const pMesh = new THREE.Mesh(
        new THREE.IcosahedronGeometry((isFire ? 0.2 : 0.24) * scale, 0),
        isFire ? outerMat : waterMat,
      );
      const angle = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
      const speed = (2.8 + Math.random() * 3.2) * scale;
      pMesh.position.set(0, 0.25 * scale, 0);
      burstGroup.add(pMesh);
      particles.push({
        mesh: pMesh,
        vel: new THREE.Vector3(
          Math.cos(angle) * speed,
          (5.2 + Math.random() * 4.2) * scale,
          Math.sin(angle) * speed,
        ),
      });
    }

    // Brief warm explosion PointLight
    const light = new THREE.PointLight(VOCAB_BATTLE_PALETTE.explosionMid, 5.5 * scale, 16);
    light.position.set(0, 1.2, 0);
    burstGroup.add(light);

    group.add(burstGroup);
    bursts.push({
      mesh: burstGroup,
      age: 0,
      maxAge: 0.95,
      kind: "explosion",
      particles,
      shockwave,
      geyser,
      light,
    });
  };

  const spawnSplashAt = (pos: THREE.Vector3) => {
    const splashGroup = new THREE.Group();
    splashGroup.position.copy(pos);

    const splashMat = new THREE.MeshStandardMaterial({
      color: VOCAB_BATTLE_PALETTE.splashFoam,
      roughness: 0.78,
      transparent: true,
      opacity: 0.9,
      flatShading: true,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: VOCAB_BATTLE_PALETTE.splashFoam,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.62, 2.5, 8), splashMat);
    plume.position.y = 0.95;
    splashGroup.add(plume);

    const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.05, 20), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.14;
    splashGroup.add(ring);

    const particles: BallisticParticle[] = [];
    for (let i = 0; i < 6; i++) {
      const droplet = new THREE.Mesh(new THREE.IcosahedronGeometry(0.18, 0), splashMat);
      const angle = (i / 6) * Math.PI * 2;
      splashGroup.add(droplet);
      particles.push({
        mesh: droplet,
        vel: new THREE.Vector3(Math.cos(angle) * 2.4, 4.4 + Math.random() * 2.0, Math.sin(angle) * 2.4),
      });
    }

    group.add(splashGroup);
    bursts.push({
      mesh: splashGroup,
      age: 0,
      maxAge: 0.8,
      kind: "splash",
      particles,
      shockwave: ring,
    });
  };

  const createCounterMissileGroup = () => {
    const g = new THREE.Group();
    const mBody = new THREE.MeshStandardMaterial({
      color: VOCAB_BATTLE_PALETTE.interceptorBody,
      roughness: 0.28,
      metalness: 0.55,
      emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.interceptorTrail),
      emissiveIntensity: 0.4,
      flatShading: true,
    });
    const mNose = new THREE.MeshStandardMaterial({
      color: VOCAB_BATTLE_PALETTE.interceptorNose,
      roughness: 0.25,
      emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.interceptorNose),
      emissiveIntensity: 0.75,
      flatShading: true,
    });
    const mExhaust = new THREE.MeshBasicMaterial({
      color: VOCAB_BATTLE_PALETTE.explosionCore,
      transparent: true,
      opacity: 0.9,
    });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 1.15, 8), mBody);
    body.rotation.x = Math.PI / 2;
    g.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.36, 8), mNose);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 0.74;
    g.add(nose);
    const exhaust = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.55, 7), mExhaust);
    exhaust.rotation.x = -Math.PI / 2;
    exhaust.position.z = -0.82;
    g.add(exhaust);
    return g;
  };

  const launchTorpedo = (
    from: THREE.Vector3,
    to: THREE.Vector3,
    durationMs: number,
    isIncoming = false,
  ) => {
    flight.active = true;
    flight.isIncoming = isIncoming;
    flight.startPos.copy(from);
    flight.endPos.copy(to);
    flight.currentPos.copy(from);
    flight.durationMs = Math.max(500, durationMs);
    flight.elapsedMs = 0;

    torpedoGroup.visible = true;
    torpedoGroup.position.copy(from);
    torpedoGroup.lookAt(to);

    const ringHex = isIncoming
      ? VOCAB_BATTLE_PALETTE.targetRingDanger
      : VOCAB_BATTLE_PALETTE.targetRingFriendly;
    targetOuterMat.color.setHex(ringHex);
    targetInnerMat.color.setHex(ringHex);
    targetRingGroup.visible = true;
    targetRingGroup.position.set(to.x, getWaveHeight(to.x, to.z, 0) + 0.1, to.z);
  };

  const spawnDudInterceptor = (from: THREE.Vector3, target: THREE.Vector3) => {
    const missile = createCounterMissileGroup();
    const sideOffset = (Math.random() < 0.5 ? -1 : 1) * (5.5 + Math.random() * 2.5);
    const mid = new THREE.Vector3()
      .lerpVectors(from, target, 0.45)
      .add(new THREE.Vector3(sideOffset, 0, 0));
    mid.y = 0.05;

    missile.position.copy(from);
    missile.lookAt(mid);
    group.add(missile);

    bursts.push({
      mesh: missile,
      age: 0,
      maxAge: 0.55,
      kind: "dud_missile",
      startPos: from.clone(),
      endPos: mid,
      trailAcc: 0,
      onArrive: () => spawnSplashAt(mid),
    });
  };

  const triggerInterceptExplosion = (fromDeck: THREE.Vector3, progress: number) => {
    const interceptPoint = new THREE.Vector3().lerpVectors(
      flight.startPos,
      flight.endPos,
      THREE.MathUtils.clamp(progress, 0.1, 0.94),
    );
    flight.active = false;
    torpedoGroup.visible = false;
    targetRingGroup.visible = false;

    const missile = createCounterMissileGroup();
    missile.position.copy(fromDeck);
    missile.lookAt(interceptPoint);
    group.add(missile);

    bursts.push({
      mesh: missile,
      age: 0,
      maxAge: 0.24,
      kind: "dud_missile",
      startPos: fromDeck.clone(),
      endPos: interceptPoint.clone(),
      trailAcc: 0,
      onArrive: () => {
        spawnExplosionAt(interceptPoint, 1.3);
        spawnSplashAt(new THREE.Vector3(interceptPoint.x, 0, interceptPoint.z));
      },
    });
  };

  const triggerHullImpact = (impactPos: THREE.Vector3) => {
    flight.active = false;
    torpedoGroup.visible = false;
    targetRingGroup.visible = false;
    spawnExplosionAt(impactPos, 1.65);
  };

  const clearTorpedo = () => {
    flight.active = false;
    torpedoGroup.visible = false;
    targetRingGroup.visible = false;
    for (const puff of wakePuffs) {
      puff.mesh.visible = false;
    }
  };

  const disposeBurstMesh = (mesh: THREE.Group) => {
    mesh.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    group.remove(mesh);
  };

  const tmpDir = new THREE.Vector3();
  const tmpSide = new THREE.Vector3();
  const tmpAhead = new THREE.Vector3();

  const update = (timeSec: number, dtSec: number) => {
    if (flight.active) {
      flight.elapsedMs = Math.min(flight.durationMs, flight.elapsedMs + dtSec * 1000);
      const t = THREE.MathUtils.clamp(flight.elapsedMs / flight.durationMs, 0, 1);

      flight.currentPos.lerpVectors(flight.startPos, flight.endPos, t);
      const waveY = getWaveHeight(flight.currentPos.x, flight.currentPos.z, timeSec);
      flight.currentPos.y = waveY + 0.44;

      torpedoGroup.position.copy(flight.currentPos);
      tmpAhead.lerpVectors(flight.startPos, flight.endPos, Math.min(1, t + 0.02));
      tmpAhead.y = waveY + 0.44;
      torpedoGroup.lookAt(tmpAhead);
      propGroup.rotation.z = timeSec * 18;
      collarMat.emissiveIntensity = 0.75 + Math.sin(timeSec * 12) * 0.35;

      // Target ring pulsing faster as torpedo closes in
      const endWaveY = getWaveHeight(flight.endPos.x, flight.endPos.z, timeSec);
      targetRingGroup.position.set(flight.endPos.x, endWaveY + 0.12, flight.endPos.z);
      const pulseSpeed = 4.5 + t * 10;
      const pulseScale = 0.88 + Math.sin(timeSec * pulseSpeed) * 0.14;
      targetOuterRing.scale.setScalar(pulseScale);
      targetInnerRing.scale.setScalar(1.12 - Math.sin(timeSec * pulseSpeed) * 0.15);
      targetOuterMat.opacity = 0.45 + t * 0.4;

      // Update continuous foamy wake trail behind torpedo
      tmpDir.subVectors(flight.endPos, flight.startPos).normalize();
      tmpSide.set(-tmpDir.z, 0, tmpDir.x);

      for (let i = 0; i < wakePuffs.length; i++) {
        const p = wakePuffs[i];
        p.age = (p.age + dtSec * 1.45) % 1;
        p.mesh.visible = true;
        p.mesh.position
          .copy(flight.currentPos)
          .addScaledVector(tmpDir, -0.95 - p.age * 5.2)
          .addScaledVector(tmpSide, p.lateralSeed * p.age);
        p.mesh.position.y = getWaveHeight(p.mesh.position.x, p.mesh.position.z, timeSec) + 0.07;
        p.mesh.scale.setScalar(0.5 + p.age * 1.25);
        p.mat.opacity = Math.max(0, (1 - p.age) * 0.78);
      }
    } else {
      targetRingGroup.visible = false;
      for (const p of wakePuffs) {
        p.mesh.visible = false;
      }
    }

    // Update transient bursts (explosions, splashes, counter-missiles)
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.age += dtSec;
      const ratio = Math.min(1, b.age / b.maxAge);

      if (b.kind === "dud_missile" && b.startPos && b.endPos) {
        b.mesh.position.lerpVectors(b.startPos, b.endPos, ratio);
        b.mesh.position.y += Math.sin(ratio * Math.PI) * 2.1;
        b.trailAcc = (b.trailAcc ?? 0) + dtSec;
        if (b.trailAcc >= 0.045) {
          b.trailAcc = 0;
          spawnSplashPuff(b.mesh.position, 0.24);
        }
      } else if (b.kind === "explosion") {
        if (b.particles) {
          for (const p of b.particles) {
            p.mesh.position.addScaledVector(p.vel, dtSec);
            p.vel.y -= 14.5 * dtSec;
            p.mesh.scale.setScalar(Math.max(0.1, 1 - ratio * 0.85));
          }
          if (b.shockwave) {
            const sw = 1 + ratio * 3.8;
            b.shockwave.scale.setScalar(sw);
          }
          if (b.geyser) {
            const gy = Math.sin(ratio * Math.PI) * 1.6 + 0.15;
            b.geyser.scale.set(1 + ratio * 0.5, gy, 1 + ratio * 0.5);
          }
          if (b.light) {
            b.light.intensity = Math.max(0, (1 - ratio * 2.1) * 6.5);
          }
        } else {
          const s = 0.55 + Math.sin(ratio * Math.PI * 0.75) * 1.45;
          b.mesh.scale.setScalar(s);
        }

        b.mesh.traverse((obj) => {
          if (obj instanceof THREE.Mesh && !Array.isArray(obj.material)) {
            obj.material.opacity = Math.max(0, 1 - ratio);
          }
        });
      } else if (b.kind === "splash") {
        if (b.particles) {
          for (const p of b.particles) {
            p.mesh.position.addScaledVector(p.vel, dtSec);
            p.vel.y -= 13.0 * dtSec;
          }
        }
        if (b.shockwave) {
          b.shockwave.scale.setScalar(1 + ratio * 2.8);
        }
        b.mesh.traverse((obj) => {
          if (obj instanceof THREE.Mesh && !Array.isArray(obj.material)) {
            obj.material.opacity = Math.max(0, 0.9 * (1 - ratio));
          }
        });
      }

      if (b.age >= b.maxAge) {
        const cb = b.onArrive;
        disposeBurstMesh(b.mesh);
        bursts.splice(i, 1);
        cb?.();
      }
    }

    // Update persistent sinking smoke plumes, surface bubbles, boil rings, and secondary blasts
    for (let i = sinkingEffects.length - 1; i >= 0; i--) {
      const inst = sinkingEffects[i];
      inst.elapsed += dtSec;

      if (!inst.blast1Fired && inst.elapsed >= 0.65) {
        inst.blast1Fired = true;
        const [bx, bz] = localToWorldXZ(inst, 0.15, -0.3);
        spawnExplosionAt(new THREE.Vector3(bx, 2.0, bz), 1.05);
      }
      if (!inst.blast2Fired && inst.elapsed >= 1.45) {
        inst.blast2Fired = true;
        const [bx, bz] = localToWorldXZ(inst, -0.1, 1.55);
        spawnExplosionAt(new THREE.Vector3(bx, 1.4, bz), 0.95);
        for (let k = 0; k < 5; k++) {
          spawnSinkingSmokePuff(inst, timeSec, true);
        }
      }

      if (inst.elapsed < 5.0) {
        const smokeInterval =
          inst.elapsed < 3.8
            ? 0.095
            : THREE.MathUtils.lerp(0.095, 0.28, (inst.elapsed - 3.8) / 1.2);
        inst.smokeAcc += dtSec;
        while (inst.smokeAcc >= smokeInterval) {
          inst.smokeAcc -= smokeInterval;
          spawnSinkingSmokePuff(inst, timeSec, false);
        }
      }

      if (inst.elapsed >= 0.28 && inst.elapsed < 6.2) {
        let bubbleInterval = 0.09;
        let clusterCount = 1;
        if (inst.elapsed >= 1.2 && inst.elapsed <= 4.4) {
          bubbleInterval = 0.036;
          clusterCount = Math.random() < 0.28 ? 3 : 1;
        } else if (inst.elapsed > 4.4) {
          const taperT = (inst.elapsed - 4.4) / 1.8;
          bubbleInterval = THREE.MathUtils.lerp(0.045, 0.22, taperT);
        }
        inst.bubbleAcc += dtSec;
        while (inst.bubbleAcc >= bubbleInterval) {
          inst.bubbleAcc -= bubbleInterval;
          for (let k = 0; k < clusterCount; k++) {
            spawnSurfaceBubble(inst, timeSec);
          }
        }
      }

      if (inst.elapsed >= 0.3 && inst.elapsed < 5.2) {
        const ringInterval = inst.elapsed < 4.0 ? 0.22 : 0.42;
        inst.ringAcc += dtSec;
        while (inst.ringAcc >= ringInterval) {
          inst.ringAcc -= ringInterval;
          spawnBoilRing(inst, timeSec);
        }
      }

      let anyActive = false;

      for (const slot of inst.smokeSlots) {
        if (!slot.active) continue;
        slot.age += dtSec;
        if (slot.age >= slot.life) {
          slot.active = false;
          slot.mesh.visible = false;
          continue;
        }
        anyActive = true;
        const r = slot.age / slot.life;
        const sway = Math.sin(slot.age * 2.5 + slot.swaySeed) * 0.35;
        slot.mesh.position.x += (slot.vx + sway) * dtSec;
        slot.mesh.position.y += slot.vy * (1 - r * 0.25) * dtSec;
        slot.mesh.position.z += (slot.vz + sway * 0.5) * dtSec;
        slot.mesh.rotation.y += slot.spinSpeed * dtSec;
        slot.mesh.rotation.x += slot.spinSpeed * 0.6 * dtSec;

        const scaleT = 1 - Math.pow(1 - r, 1.5);
        slot.mesh.scale.setScalar(THREE.MathUtils.lerp(slot.startScale, slot.endScale, scaleT));

        const fadeIn = r < 0.14 ? r / 0.14 : 1;
        const fadeOut = r > 0.55 ? 1 - Math.pow((r - 0.55) / 0.45, 1.6) : 1;
        slot.mat.opacity = Math.max(0, slot.peakOpacity * fadeIn * fadeOut);

        if (slot.hasGlow) {
          const heightFade = Math.max(0, 1 - Math.max(0, slot.mesh.position.y - 1.6) / 1.0);
          const timeFade = Math.max(0, 1 - inst.elapsed / 2.2);
          slot.mat.emissiveIntensity = heightFade * timeFade * 0.65;
        }
      }

      for (const slot of inst.bubbleSlots) {
        if (!slot.active) continue;
        slot.age += dtSec;
        if (slot.age >= slot.life) {
          slot.active = false;
          slot.mesh.visible = false;
          continue;
        }
        anyActive = true;
        const r = slot.age / slot.life;
        slot.x += slot.driftVx * dtSec;
        slot.z += slot.driftVz * dtSec;
        const waveY = getWaveHeight(slot.x, slot.z, timeSec);
        const radius = 0.24 * slot.targetScale;

        let posY: number;
        let baseScale: number;
        let wobble = 0;
        let opacity = slot.peakOpacity;

        if (r < 0.22) {
          const riseT = r / 0.22;
          const easeRise = 1 - Math.pow(1 - riseT, 2);
          posY = THREE.MathUtils.lerp(waveY - 0.85, waveY + radius * 0.22 + 0.08, easeRise);
          baseScale = THREE.MathUtils.lerp(0.18 * slot.targetScale, slot.targetScale, easeRise);
          opacity = slot.peakOpacity * Math.min(1, riseT * 1.4);
        } else if (r < 0.86) {
          posY = waveY + radius * 0.22;
          baseScale = slot.targetScale;
          wobble = Math.sin(slot.age * 16 + slot.seed) * 0.14;
        } else {
          const popT = (r - 0.86) / 0.14;
          posY = waveY + radius * 0.22 + popT * 0.06;
          baseScale = slot.targetScale * (1 + 0.18 * popT);
          opacity = slot.peakOpacity * (1 - popT);
        }

        slot.mesh.position.set(slot.x, posY, slot.z);
        slot.mesh.scale.set(
          baseScale * (1 + wobble),
          Math.max(0.05, baseScale * (1 - wobble)),
          baseScale * (1 + wobble),
        );
        slot.mat.opacity = Math.max(0, opacity);
      }

      for (const slot of inst.boilRingSlots) {
        if (!slot.active) continue;
        slot.age += dtSec;
        if (slot.age >= slot.life) {
          slot.active = false;
          slot.mesh.visible = false;
          continue;
        }
        anyActive = true;
        const r = slot.age / slot.life;
        const waveY = getWaveHeight(slot.x, slot.z, timeSec);
        slot.mesh.position.set(slot.x, waveY + 0.12, slot.z);
        slot.mesh.scale.setScalar(THREE.MathUtils.lerp(0.6, slot.endScale, 1 - Math.pow(1 - r, 1.5)));
        slot.mat.opacity = Math.max(0, 0.78 * (1 - r));
      }

      if (inst.elapsed > 8.0 && !anyActive) {
        disposeSinkingEffect(inst);
        sinkingEffects.splice(i, 1);
      }
    }
  };

  const getActiveTorpedoWorldPos = (out: THREE.Vector3) => {
    if (!flight.active) return false;
    out.copy(flight.currentPos);
    out.y += 1.05;
    return true;
  };

  const dispose = () => {
    clearTorpedo();
    clearSinkingEffects();
    for (const b of bursts) {
      disposeBurstMesh(b.mesh);
    }
    bursts.length = 0;

    torpedoGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    targetRingGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    targetOuterMat.dispose();
    targetInnerMat.dispose();
    for (const p of wakePuffs) {
      p.mesh.geometry.dispose();
      p.mat.dispose();
    }
    bodyMat.dispose();
    noseMat.dispose();
    collarMat.dispose();
    finMat.dispose();
    propMat.dispose();
    scene.remove(group);
  };

  return {
    group,
    launchTorpedo,
    spawnDudInterceptor,
    triggerInterceptExplosion,
    triggerHullImpact,
    startShipSinkingEffects,
    clearSinkingEffects,
    clearTorpedo,
    update,
    getActiveTorpedoWorldPos,
    dispose,
  };
}
