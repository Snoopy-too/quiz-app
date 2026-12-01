import * as THREE from "three";
import { VOCAB_BATTLE_PALETTE } from "../../../theme/vocabBattlePalette";
import { getWaveHeight } from "./constants";

export interface TorpedoFlightState {
  active: boolean;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  currentPos: THREE.Vector3;
  durationMs: number;
  elapsedMs: number;
}

export interface EffectsRig {
  group: THREE.Group;
  launchTorpedo: (from: THREE.Vector3, to: THREE.Vector3, durationMs: number) => void;
  spawnDudInterceptor: (from: THREE.Vector3, target: THREE.Vector3) => void;
  triggerInterceptExplosion: (fromDeck: THREE.Vector3, progress: number) => void;
  triggerHullImpact: (impactPos: THREE.Vector3) => void;
  clearTorpedo: () => void;
  update: (timeSec: number, dtSec: number) => void;
  getActiveTorpedoWorldPos: (out: THREE.Vector3) => boolean;
  dispose: () => void;
}

interface TransientBurst {
  mesh: THREE.Group;
  age: number;
  maxAge: number;
  kind: "explosion" | "splash" | "dud_missile";
  startPos?: THREE.Vector3;
  endPos?: THREE.Vector3;
  onArrive?: () => void;
}

export function createEffectsRig(scene: THREE.Scene): EffectsRig {
  const group = new THREE.Group();
  scene.add(group);

  // Main Torpedo Mesh
  const torpedoGroup = new THREE.Group();
  torpedoGroup.visible = false;

  const bodyMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.torpedoBody,
    roughness: 0.35,
    metalness: 0.6,
    flatShading: true,
  });
  const noseMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.torpedoNose,
    roughness: 0.3,
    metalness: 0.25,
    emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.torpedoNose),
    emissiveIntensity: 0.45,
    flatShading: true,
  });
  const finMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.torpedoFin,
    roughness: 0.4,
    metalness: 0.3,
    flatShading: true,
  });

  const torpedoBody = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 1.5, 8), bodyMat);
  torpedoBody.rotation.x = Math.PI / 2;
  torpedoGroup.add(torpedoBody);

  const torpedoNose = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.48, 8), noseMat);
  torpedoNose.rotation.x = Math.PI / 2;
  torpedoNose.position.z = 0.98;
  torpedoGroup.add(torpedoNose);

  const finV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.64, 0.35), finMat);
  finV.position.z = -0.62;
  torpedoGroup.add(finV);

  const finH = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.05, 0.35), finMat);
  finH.position.z = -0.62;
  torpedoGroup.add(finH);

  group.add(torpedoGroup);

  // Wake foam puffs trailing behind active torpedo
  const wakeMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.splashFoam,
    roughness: 0.9,
    metalness: 0.0,
    transparent: true,
    opacity: 0.78,
    flatShading: true,
  });
  const wakePuffs: Array<{ mesh: THREE.Mesh; age: number }> = [];
  for (let i = 0; i < 12; i++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 0), wakeMat);
    puff.visible = false;
    group.add(puff);
    wakePuffs.push({ mesh: puff, age: i * 0.08 });
  }

  const flight: TorpedoFlightState = {
    active: false,
    startPos: new THREE.Vector3(),
    endPos: new THREE.Vector3(),
    currentPos: new THREE.Vector3(),
    durationMs: 12000,
    elapsedMs: 0,
  };

  const bursts: TransientBurst[] = [];

  const spawnExplosionAt = (pos: THREE.Vector3, scale = 1) => {
    const burstGroup = new THREE.Group();
    burstGroup.position.copy(pos);

    const coreMat = new THREE.MeshStandardMaterial({
      color: VOCAB_BATTLE_PALETTE.explosionCore,
      emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.explosionCore),
      emissiveIntensity: 0.9,
      roughness: 0.4,
      transparent: true,
      opacity: 0.95,
      flatShading: true,
    });
    const outerMat = new THREE.MeshStandardMaterial({
      color: VOCAB_BATTLE_PALETTE.explosionMid,
      emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.explosionOuter),
      emissiveIntensity: 0.55,
      roughness: 0.6,
      transparent: true,
      opacity: 0.85,
      flatShading: true,
    });

    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95 * scale, 1), coreMat);
    burstGroup.add(core);

    for (let i = 0; i < 6; i++) {
      const lobe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.65 * scale, 0), outerMat);
      const angle = (i / 6) * Math.PI * 2;
      lobe.position.set(Math.cos(angle) * 0.7 * scale, 0.35 * scale, Math.sin(angle) * 0.7 * scale);
      burstGroup.add(lobe);
    }

    group.add(burstGroup);
    bursts.push({ mesh: burstGroup, age: 0, maxAge: 0.85, kind: "explosion" });
  };

  const spawnSplashAt = (pos: THREE.Vector3) => {
    const splashGroup = new THREE.Group();
    splashGroup.position.copy(pos);

    const splashMat = new THREE.MeshStandardMaterial({
      color: VOCAB_BATTLE_PALETTE.splashFoam,
      roughness: 0.8,
      transparent: true,
      opacity: 0.88,
      flatShading: true,
    });

    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.1, 7), splashMat);
    plume.position.y = 0.8;
    splashGroup.add(plume);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.12, 6, 14), splashMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.1;
    splashGroup.add(ring);

    group.add(splashGroup);
    bursts.push({ mesh: splashGroup, age: 0, maxAge: 0.75, kind: "splash" });
  };

  const createCounterMissileGroup = () => {
    const g = new THREE.Group();
    const mBody = new THREE.MeshStandardMaterial({
      color: VOCAB_BATTLE_PALETTE.interceptorBody,
      roughness: 0.3,
      metalness: 0.5,
      emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.interceptorTrail),
      emissiveIntensity: 0.35,
      flatShading: true,
    });
    const mNose = new THREE.MeshStandardMaterial({
      color: VOCAB_BATTLE_PALETTE.interceptorNose,
      roughness: 0.3,
      emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.interceptorNose),
      emissiveIntensity: 0.6,
      flatShading: true,
    });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 1.1, 8), mBody);
    body.rotation.x = Math.PI / 2;
    g.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.35, 8), mNose);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 0.72;
    g.add(nose);
    return g;
  };

  const launchTorpedo = (from: THREE.Vector3, to: THREE.Vector3, durationMs: number) => {
    flight.active = true;
    flight.startPos.copy(from);
    flight.endPos.copy(to);
    flight.currentPos.copy(from);
    flight.durationMs = Math.max(500, durationMs);
    flight.elapsedMs = 0;

    torpedoGroup.visible = true;
    torpedoGroup.position.copy(from);
    torpedoGroup.lookAt(to);
  };

  const spawnDudInterceptor = (from: THREE.Vector3, target: THREE.Vector3) => {
    const missile = createCounterMissileGroup();
    // Veer off-target to the left or right into open ocean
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
      onArrive: () => {
        spawnExplosionAt(interceptPoint, 1.3);
        spawnSplashAt(new THREE.Vector3(interceptPoint.x, 0, interceptPoint.z));
      },
    });
  };

  const triggerHullImpact = (impactPos: THREE.Vector3) => {
    flight.active = false;
    torpedoGroup.visible = false;
    spawnExplosionAt(impactPos, 1.65);
  };

  const clearTorpedo = () => {
    flight.active = false;
    torpedoGroup.visible = false;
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

  const update = (timeSec: number, dtSec: number) => {
    if (flight.active) {
      flight.elapsedMs = Math.min(flight.durationMs, flight.elapsedMs + dtSec * 1000);
      const t = THREE.MathUtils.clamp(flight.elapsedMs / flight.durationMs, 0, 1);

      flight.currentPos.lerpVectors(flight.startPos, flight.endPos, t);
      const waveY = getWaveHeight(flight.currentPos.x, flight.currentPos.z, timeSec);
      flight.currentPos.y = waveY + 0.42;

      torpedoGroup.position.copy(flight.currentPos);
      const aheadPos = new THREE.Vector3().lerpVectors(
        flight.startPos,
        flight.endPos,
        Math.min(1, t + 0.02),
      );
      aheadPos.y = waveY + 0.42;
      torpedoGroup.lookAt(aheadPos);
      torpedoGroup.rotateZ(timeSec * 8);

      // Update wake trail behind torpedo
      const dir = new THREE.Vector3().subVectors(flight.endPos, flight.startPos).normalize();
      for (let i = 0; i < wakePuffs.length; i++) {
        const p = wakePuffs[i];
        p.age = (p.age + dtSec * 1.4) % 1;
        p.mesh.visible = true;
        p.mesh.position
          .copy(flight.currentPos)
          .addScaledVector(dir, -0.9 - p.age * 3.6);
        p.mesh.position.y = getWaveHeight(p.mesh.position.x, p.mesh.position.z, timeSec) + 0.06;
        p.mesh.scale.setScalar(0.55 + p.age * 1.1);
      }
    } else {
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
        // Parabolic arc above water
        b.mesh.position.y += Math.sin(ratio * Math.PI) * 1.8;
      } else if (b.kind === "explosion") {
        const s = 0.5 + Math.sin(ratio * Math.PI * 0.75) * 1.9;
        b.mesh.scale.setScalar(s);
        b.mesh.traverse((obj) => {
          if (obj instanceof THREE.Mesh && !Array.isArray(obj.material)) {
            obj.material.opacity = Math.max(0, 1 - ratio);
          }
        });
      } else if (b.kind === "splash") {
        b.mesh.scale.set(1 + ratio * 0.9, Math.sin(ratio * Math.PI) * 1.35 + 0.2, 1 + ratio * 0.9);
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
  };

  const getActiveTorpedoWorldPos = (out: THREE.Vector3) => {
    if (!flight.active) return false;
    out.copy(flight.currentPos);
    out.y += 1.05;
    return true;
  };

  const dispose = () => {
    clearTorpedo();
    for (const b of bursts) {
      disposeBurstMesh(b.mesh);
    }
    bursts.length = 0;

    torpedoGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    for (const p of wakePuffs) {
      p.mesh.geometry.dispose();
    }
    bodyMat.dispose();
    noseMat.dispose();
    finMat.dispose();
    wakeMat.dispose();
    scene.remove(group);
  };

  return {
    group,
    launchTorpedo,
    spawnDudInterceptor,
    triggerInterceptExplosion,
    triggerHullImpact,
    clearTorpedo,
    update,
    getActiveTorpedoWorldPos,
    dispose,
  };
}
