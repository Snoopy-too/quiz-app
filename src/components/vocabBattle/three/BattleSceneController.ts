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
}

export class BattleSceneController {
  private readonly container: HTMLElement;
  private readonly myRole: PlayerRole;
  private readonly onProjectionUpdate?: (proj: TorpedoLabelProjection) => void;
  private readonly onContextLost?: () => void;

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
  private width = 1;
  private height = 1;
  private disposed = false;

  private readonly baseCameraPos = new THREE.Vector3();
  private readonly baseCameraLookAt = new THREE.Vector3(0, 1.2, -3.5);
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();

  constructor(options: {
    container: HTMLElement;
    myRole: PlayerRole;
    onProjectionUpdate?: (proj: TorpedoLabelProjection) => void;
    onContextLost?: () => void;
  }) {
    this.container = options.container;
    this.myRole = options.myRole;
    this.onProjectionUpdate = options.onProjectionUpdate;
    this.onContextLost = options.onContextLost;

    this.scene = new THREE.Scene();

    this.width = Math.max(1, options.container.clientWidth);
    this.height = Math.max(1, options.container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(46, this.width / this.height, 0.5, 240);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.display = "block";
    this.renderer.domElement.style.width = "100%";
    this.renderer.domElement.style.height = "100%";
    this.renderer.domElement.addEventListener("webglcontextlost", this.handleContextLost, false);

    this.container.appendChild(this.renderer.domElement);

    const ownColor = this.myRole === "host" ? "teal" : "red";
    const enemyColor = this.myRole === "host" ? "red" : "teal";

    this.oceanRig = createOceanAndSky(this.scene);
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

    this.lastTimestamp = performance.now();
    this.rafId = window.requestAnimationFrame(this.animate);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.onContextLost?.();
  };

  private handleResize() {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;
    this.camera.aspect = w / h;
    this.updateCameraFraming();
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private updateCameraFraming() {
    const aspect = this.width / Math.max(1, this.height);
    // Partial bird's-eye angle behind own ship, widened slightly on narrow portrait screens
    if (aspect < 1.05) {
      this.baseCameraPos.set(0, 17.5, 31.5);
      this.baseCameraLookAt.set(0, 0.8, -2.5);
      this.camera.fov = 50;
    } else {
      this.baseCameraPos.set(0, 14.5, 27.5);
      this.baseCameraLookAt.set(0, 1.0, -3.5);
      this.camera.fov = 45;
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

  public applyEffect(effect: BattleSceneEffect) {
    if (this.disposed) return;

    switch (effect.kind) {
      case "reset": {
        this.ownShip.resetShip();
        this.enemyShip.resetShip();
        this.effectsRig.clearTorpedo();
        this.syncDamage(effect.hostHp, effect.guestHp, effect.maxHp);
        break;
      }
      case "launch": {
        const attackerShip = this.getShipByRole(effect.fromRole);
        const targetShip =
          effect.fromRole === this.myRole ? this.enemyShip : this.ownShip;
        attackerShip.getMuzzleWorldPosition(this.tmpVecA);
        targetShip.getMuzzleWorldPosition(this.tmpVecB);
        this.effectsRig.launchTorpedo(this.tmpVecA, this.tmpVecB, effect.durationMs);
        break;
      }
      case "dud": {
        const defenderShip = this.getShipByRole(effect.defenderRole);
        const attackerShip =
          effect.defenderRole === this.myRole ? this.enemyShip : this.ownShip;
        defenderShip.getDeckInterceptOrigin(this.tmpVecA);
        attackerShip.getMuzzleWorldPosition(this.tmpVecB);
        this.effectsRig.spawnDudInterceptor(this.tmpVecA, this.tmpVecB);
        break;
      }
      case "intercept": {
        const defenderShip = this.getShipByRole(effect.defenderRole);
        defenderShip.getDeckInterceptOrigin(this.tmpVecA);
        this.effectsRig.triggerInterceptExplosion(this.tmpVecA, effect.progress);
        break;
      }
      case "impact": {
        const defenderShip = this.getShipByRole(effect.defenderRole);
        defenderShip.getMuzzleWorldPosition(this.tmpVecA);
        this.effectsRig.triggerHullImpact(this.tmpVecA);
        defenderShip.triggerHitFlash();
        this.cameraShakeTimer = 0.42;
        if (effect.sunk) {
          defenderShip.startSinking();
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

    if (this.cameraShakeTimer > 0) {
      this.cameraShakeTimer = Math.max(0, this.cameraShakeTimer - dtSec);
      const amp = this.cameraShakeTimer * 0.9;
      this.camera.position.set(
        this.baseCameraPos.x + (Math.random() - 0.5) * amp,
        this.baseCameraPos.y + (Math.random() - 0.5) * amp,
        this.baseCameraPos.z,
      );
    } else {
      this.camera.position.copy(this.baseCameraPos);
    }
    this.camera.lookAt(this.baseCameraLookAt);

    this.renderer.render(this.scene, this.camera);

    // Project active torpedo position to 2D container coordinates for crisp HTML word badge
    if (this.onProjectionUpdate) {
      const hasTorpedo = this.effectsRig.getActiveTorpedoWorldPos(this.tmpVecA);
      if (!hasTorpedo) {
        this.onProjectionUpdate({ visible: false, x: 0, y: 0 });
      } else {
        this.tmpVecA.project(this.camera);
        const visible = this.tmpVecA.z >= -1 && this.tmpVecA.z <= 1;
        const x = (this.tmpVecA.x * 0.5 + 0.5) * this.width;
        const y = (-this.tmpVecA.y * 0.5 + 0.5) * this.height;
        this.onProjectionUpdate({ visible, x, y });
      }
    }

    this.rafId = window.requestAnimationFrame(this.animate);
  };

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener("webglcontextlost", this.handleContextLost);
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
