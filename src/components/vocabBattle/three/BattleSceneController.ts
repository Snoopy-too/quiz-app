import * as THREE from "three";
import type { BattleSceneEffect, PlayerRole } from "../../../domain/vocabBattle/types";
import { ENEMY_SHIP_X, ENEMY_SHIP_Z, OWN_SHIP_X, OWN_SHIP_Z } from "./constants";
import { createOceanAndSky, type OceanEnvironmentRig } from "./oceanAndSky";
import { createBattleship, type BattleshipRig } from "./shipBuilder";
import { createEffectsRig, type EffectsRig } from "./effectsBuilder";

export interface TorpedoLabelProjection {
  visible: boolean;
  x: number;
  y: number;
  remainingPct: number;
}

export class BattleSceneController {
  private readonly container: HTMLElement;
  private readonly myRole: PlayerRole;
  private readonly onProjectionUpdate?: (proj: TorpedoLabelProjection) => void;
  private readonly onContextLost?: () => void;
  private readonly onContextRestored?: () => void;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly oceanRig: OceanEnvironmentRig;
  private readonly ownShip: BattleshipRig;
  private readonly enemyShip: BattleshipRig;
  private readonly effectsRig: EffectsRig;
  private readonly resizeObserver: ResizeObserver;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedSec = 0;
  private cameraShakeTimer = 0;
  private cameraShakeDuration = 0.48;
  private cameraShakeScale = 0.48;
  private cameraRecoilTimer = 0;
  private width = 1;
  private height = 1;
  private disposed = false;
  private contextLost = false;
  private lastProjVisible: boolean | null = null;
  private lastProjX = Number.NaN;
  private lastProjY = Number.NaN;
  private lastProjPct = Number.NaN;

  private sinkingFocusTarget: "own" | "enemy" | null = null;
  private sinkingFocusBlend = 0;
  private sinkingElapsedSec = 0;
  private secondaryShake1Fired = false;
  private secondaryShake2Fired = false;

  private readonly baseCameraPos = new THREE.Vector3();
  private readonly baseCameraLookAt = new THREE.Vector3(0, 2.0, -3.5);
  private readonly focusCamPos = new THREE.Vector3();
  private readonly focusLookAt = new THREE.Vector3();
  private readonly currentCamPos = new THREE.Vector3();
  private readonly currentLookAt = new THREE.Vector3();
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();

  constructor(options: {
    container: HTMLElement;
    myRole: PlayerRole;
    onProjectionUpdate?: (proj: TorpedoLabelProjection) => void;
    onContextLost?: () => void;
    onContextRestored?: () => void;
  }) {
    this.container = options.container;
    this.myRole = options.myRole;
    this.onProjectionUpdate = options.onProjectionUpdate;
    this.onContextLost = options.onContextLost;
    this.onContextRestored = options.onContextRestored;

    this.scene = new THREE.Scene();

    this.width = Math.max(1, options.container.clientWidth);
    this.height = Math.max(1, options.container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(48, this.width / this.height, 0.5, 260);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.renderer.setSize(this.width, this.height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.addEventListener("webglcontextlost", this.handleContextLost, false);
    this.renderer.domElement.addEventListener(
      "webglcontextrestored",
      this.handleContextRestored,
      false,
    );
    document.addEventListener("visibilitychange", this.handleVisibilityChange, false);

    this.container.appendChild(this.renderer.domElement);

    const ownColor = this.myRole === "host" ? "teal" : "red";
    const enemyColor = this.myRole === "host" ? "red" : "teal";

    this.oceanRig = createOceanAndSky(this.scene, this.renderer);
    this.ownShip = createBattleship({
      variant: "own",
      factionColor: ownColor,
      x: OWN_SHIP_X,
      z: OWN_SHIP_Z,
    });
    this.enemyShip = createBattleship({
      variant: "enemy",
      factionColor: enemyColor,
      x: ENEMY_SHIP_X,
      z: ENEMY_SHIP_Z,
    });
    this.scene.add(this.ownShip.root);
    this.scene.add(this.enemyShip.root);

    this.effectsRig = createEffectsRig(this.scene);

    this.updateCameraFraming();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    this.startLoopIfVisible();
  }

  private getTargetPixelRatio(): number {
    const isCoarsePointer =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(pointer: coarse)")?.matches);
    const maxDpr = isCoarsePointer ? 1.5 : 2;
    return Math.min(window.devicePixelRatio || 1, maxDpr);
  }

  private stopLoop() {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private startLoopIfVisible() {
    if (this.disposed || this.contextLost || document.hidden || this.rafId !== null) {
      return;
    }
    this.lastTimestamp = performance.now();
    this.rafId = window.requestAnimationFrame(this.animate);
  }

  private handleVisibilityChange = () => {
    if (document.hidden) {
      this.stopLoop();
    } else {
      this.startLoopIfVisible();
    }
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.stopLoop();
    this.onContextLost?.();
  };

  private handleContextRestored = () => {
    if (this.disposed) return;
    this.contextLost = false;
    this.onContextRestored?.();
    this.handleResize(true);
    this.startLoopIfVisible();
  };

  private handleResize(force = false) {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    if (!force && w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    this.updateCameraFraming();
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.getTargetPixelRatio());
    this.renderer.setSize(w, h);
  }

  private updateCameraFraming() {
    const aspect = this.width / Math.max(1, this.height);
    // Heroic 3/4 naval framing showing both full hulls and ~25% sky/horizon band
    if (aspect < 1.05) {
      this.baseCameraPos.set(-5.6, 10.6, 31.0);
      this.baseCameraLookAt.set(0.0, 2.0, -5.5);
      this.camera.fov = 52;
    } else {
      this.baseCameraPos.set(-6.6, 9.6, 29.0);
      this.baseCameraLookAt.set(0.2, 2.1, -6.0);
      this.camera.fov = 46;
    }
    this.camera.position.copy(this.baseCameraPos);
    this.camera.lookAt(this.baseCameraLookAt);
  }

  private getShipByRole(role: PlayerRole): BattleshipRig {
    return role === this.myRole ? this.ownShip : this.enemyShip;
  }

  public syncDamage(hostHp: number, guestHp: number, maxHp: number) {
    const safeMax = Math.max(1, maxHp);
    const myHp = this.myRole === "host" ? hostHp : guestHp;
    const foeHp = this.myRole === "host" ? guestHp : hostHp;
    this.ownShip.setDamageRatio(1 - myHp / safeMax);
    this.enemyShip.setDamageRatio(1 - foeHp / safeMax);
  }

  public settleSunkShip(role: PlayerRole) {
    if (this.disposed) return;
    this.getShipByRole(role).setSunkImmediately();
    if (this.sinkingFocusTarget === null) {
      this.oceanRig.setShipSinkState(
        this.ownShip.getSinkProgress(),
        0,
        this.enemyShip.getSinkProgress(),
        0,
      );
    }
  }

  public applyEffect(effect: BattleSceneEffect) {
    if (this.disposed) return;

    switch (effect.kind) {
      case "reset": {
        this.ownShip.resetShip();
        this.enemyShip.resetShip();
        this.effectsRig.clearTorpedo();
        this.effectsRig.clearSinkingEffects();
        this.lastProjVisible = null;
        this.cameraShakeTimer = 0;
        this.cameraRecoilTimer = 0;
        this.sinkingFocusTarget = null;
        this.sinkingFocusBlend = 0;
        this.sinkingElapsedSec = 0;
        this.secondaryShake1Fired = false;
        this.secondaryShake2Fired = false;
        this.oceanRig.setShipSinkState(0, 0, 0, 0);
        this.syncDamage(effect.hostHp, effect.guestHp, effect.maxHp);
        if (effect.instantSinkRole) {
          this.settleSunkShip(effect.instantSinkRole);
        }
        break;
      }
      case "launch": {
        this.lastProjVisible = null;
        const attackerShip = this.getShipByRole(effect.fromRole);
        const targetShip =
          effect.fromRole === this.myRole ? this.enemyShip : this.ownShip;
        attackerShip.getMuzzleWorldPosition(this.tmpVecA);
        targetShip.getMuzzleWorldPosition(this.tmpVecB);
        attackerShip.triggerFireRecoil(this.tmpVecB);
        this.effectsRig.launchTorpedo(
          this.tmpVecA,
          this.tmpVecB,
          effect.durationMs,
          effect.fromRole !== this.myRole,
        );
        this.cameraRecoilTimer = 0.25;
        break;
      }
      case "dud": {
        const defenderShip = this.getShipByRole(effect.defenderRole);
        const attackerShip =
          effect.defenderRole === this.myRole ? this.enemyShip : this.ownShip;
        defenderShip.getDeckInterceptOrigin(this.tmpVecA);
        attackerShip.getMuzzleWorldPosition(this.tmpVecB);
        defenderShip.triggerFireRecoil();
        this.effectsRig.spawnDudInterceptor(this.tmpVecA, this.tmpVecB);
        break;
      }
      case "intercept": {
        const defenderShip = this.getShipByRole(effect.defenderRole);
        defenderShip.getDeckInterceptOrigin(this.tmpVecA);
        defenderShip.triggerFireRecoil();
        this.effectsRig.triggerInterceptExplosion(this.tmpVecA, effect.progress);
        this.cameraRecoilTimer = 0.22;
        break;
      }
      case "impact": {
        const defenderShip = this.getShipByRole(effect.defenderRole);
        defenderShip.getMuzzleWorldPosition(this.tmpVecA);
        this.effectsRig.triggerHullImpact(this.tmpVecA);
        defenderShip.triggerHitFlash();
        if (effect.sunk) {
          this.cameraShakeDuration = 0.68;
          this.cameraShakeScale = 0.6;
          this.cameraShakeTimer = 0.68;
          defenderShip.startSinking();
          defenderShip.getWorldPosition(this.tmpVecB);
          this.effectsRig.startShipSinkingEffects(this.tmpVecB, defenderShip.root.rotation.y);
          this.sinkingFocusTarget = effect.defenderRole === this.myRole ? "own" : "enemy";
          this.sinkingFocusBlend = 0;
          this.sinkingElapsedSec = 0;
          this.secondaryShake1Fired = false;
          this.secondaryShake2Fired = false;
        } else {
          this.cameraShakeDuration = 0.48;
          this.cameraShakeScale = 0.48;
          this.cameraShakeTimer = 0.48;
        }
        break;
      }
    }
  }

  private animate = (now: number) => {
    if (this.disposed) return;

    const dtSec = Math.min(0.05, Math.max(0.001, (now - this.lastTimestamp) / 1000));
    this.lastTimestamp = now;
    this.elapsedSec += dtSec;

    this.oceanRig.update(this.elapsedSec, dtSec);
    this.ownShip.update(this.elapsedSec, dtSec);
    this.enemyShip.update(this.elapsedSec, dtSec);
    this.effectsRig.update(this.elapsedSec, dtSec);

    // Cinematic camera framing and ocean boil update when a ship is sinking
    if (this.sinkingFocusTarget !== null) {
      this.sinkingElapsedSec += dtSec;

      if (!this.secondaryShake1Fired && this.sinkingElapsedSec >= 0.65) {
        this.secondaryShake1Fired = true;
        this.cameraShakeDuration = 0.3;
        this.cameraShakeScale = 0.32;
        this.cameraShakeTimer = 0.3;
      }
      if (!this.secondaryShake2Fired && this.sinkingElapsedSec >= 1.45) {
        this.secondaryShake2Fired = true;
        this.cameraShakeDuration = 0.26;
        this.cameraShakeScale = 0.28;
        this.cameraShakeTimer = 0.26;
      }

      this.sinkingFocusBlend = Math.min(1, this.sinkingFocusBlend + dtSec / 1.25);
      const ease = 1 - Math.pow(1 - this.sinkingFocusBlend, 3);
      const aspect = this.width / Math.max(1, this.height);

      if (this.sinkingFocusTarget === "own") {
        if (aspect < 1.05) {
          this.focusCamPos.set(-10.2, 9.2, 26.5);
        } else {
          this.focusCamPos.set(-10.4, 8.2, 24.4);
        }
        this.focusLookAt.set(-2.6, 1.65, 10.6);
      } else {
        if (aspect < 1.05) {
          this.focusCamPos.set(-5.2, 9.2, -5.8);
        } else {
          this.focusCamPos.set(-5.4, 8.2, -7.8);
        }
        this.focusLookAt.set(2.6, 1.65, -23.2);
      }

      this.currentCamPos.lerpVectors(this.baseCameraPos, this.focusCamPos, ease);
      if (this.sinkingFocusTarget === "enemy") {
        // Arc slightly port-side so the camera sweeps cleanly past ownShip
        this.currentCamPos.x -= Math.sin(ease * Math.PI) * 1.4;
      }
      this.currentCamPos.x += Math.sin(this.sinkingElapsedSec * 0.45) * 0.55 * ease;
      this.currentLookAt.lerpVectors(this.baseCameraLookAt, this.focusLookAt, ease);

      let boil = 0;
      if (this.sinkingElapsedSec >= 0.15 && this.sinkingElapsedSec < 1.25) {
        boil = (this.sinkingElapsedSec - 0.15) / 1.1;
      } else if (this.sinkingElapsedSec >= 1.25 && this.sinkingElapsedSec <= 4.3) {
        boil = 1;
      } else if (this.sinkingElapsedSec > 4.3 && this.sinkingElapsedSec < 7.2) {
        boil = 1 - (this.sinkingElapsedSec - 4.3) / 2.9;
      }
      const clampedBoil = THREE.MathUtils.clamp(boil, 0, 1);

      this.oceanRig.setShipSinkState(
        this.ownShip.getSinkProgress(),
        this.sinkingFocusTarget === "own" ? clampedBoil : 0,
        this.enemyShip.getSinkProgress(),
        this.sinkingFocusTarget === "enemy" ? clampedBoil : 0,
      );
    } else {
      this.currentCamPos.copy(this.baseCameraPos);
      this.currentLookAt.copy(this.baseCameraLookAt);
    }

    // Subtle idle ocean breathing sway
    const swayX = Math.sin(this.elapsedSec * 0.55) * 0.16;
    const swayY = Math.cos(this.elapsedSec * 0.72) * 0.12;

    let recoilZ = 0;
    if (this.cameraRecoilTimer > 0) {
      this.cameraRecoilTimer = Math.max(0, this.cameraRecoilTimer - dtSec);
      recoilZ = Math.sin((this.cameraRecoilTimer / 0.25) * Math.PI) * 0.35;
    }

    let shakeX = 0;
    let shakeY = 0;
    let shakeRoll = 0;
    if (this.cameraShakeTimer > 0) {
      this.cameraShakeTimer = Math.max(0, this.cameraShakeTimer - dtSec);
      const decay = this.cameraShakeTimer / Math.max(0.01, this.cameraShakeDuration);
      const amp = decay * this.cameraShakeScale;
      shakeX = (Math.random() - 0.5) * amp;
      shakeY = (Math.random() - 0.5) * amp;
      shakeRoll = (Math.random() - 0.5) * decay * 0.028;
    }

    this.camera.position.set(
      this.currentCamPos.x + swayX + shakeX,
      this.currentCamPos.y + swayY + shakeY,
      this.currentCamPos.z + recoilZ,
    );
    this.camera.lookAt(this.currentLookAt);
    if (shakeRoll !== 0) {
      this.camera.rotateZ(shakeRoll);
    }

    this.renderer.render(this.scene, this.camera);

    // Project active torpedo position to 2D container coordinates for crisp HTML word badge
    if (this.onProjectionUpdate) {
      const hasTorpedo = this.effectsRig.getActiveTorpedoWorldPos(this.tmpVecA);
      if (!hasTorpedo) {
        if (this.lastProjVisible !== false) {
          this.lastProjVisible = false;
          this.lastProjX = Number.NaN;
          this.lastProjY = Number.NaN;
          this.lastProjPct = Number.NaN;
          this.onProjectionUpdate({ visible: false, x: 0, y: 0, remainingPct: 0 });
        }
      } else {
        this.tmpVecA.project(this.camera);
        const visible = this.tmpVecA.z >= -1 && this.tmpVecA.z <= 1;
        const rx = Math.round((this.tmpVecA.x * 0.5 + 0.5) * this.width);
        const ry = Math.round((-this.tmpVecA.y * 0.5 + 0.5) * this.height);
        const remainingPct =
          Math.round(this.effectsRig.getActiveTorpedoRemainingPct() * 10) / 10;
        if (
          visible !== this.lastProjVisible ||
          (visible &&
            (rx !== this.lastProjX || ry !== this.lastProjY || remainingPct !== this.lastProjPct))
        ) {
          this.lastProjVisible = visible;
          this.lastProjX = rx;
          this.lastProjY = ry;
          this.lastProjPct = remainingPct;
          this.onProjectionUpdate({ visible, x: rx, y: ry, remainingPct });
        }
      }
    }

    if (!this.disposed && !this.contextLost && !document.hidden) {
      this.rafId = window.requestAnimationFrame(this.animate);
    } else {
      this.rafId = null;
    }
  };

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    this.resizeObserver.disconnect();
    document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener("webglcontextlost", this.handleContextLost);
    this.renderer.domElement.removeEventListener(
      "webglcontextrestored",
      this.handleContextRestored,
    );
    this.ownShip.dispose();
    this.enemyShip.dispose();
    this.effectsRig.dispose();
    this.oceanRig.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
