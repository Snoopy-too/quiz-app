import * as THREE from "three";
import { VOCAB_BATTLE_PALETTE } from "../../../theme/vocabBattlePalette";
import { getWaveHeight } from "./constants";

export interface BattleshipRig {
  root: THREE.Group;
  update: (timeSec: number, dtSec: number) => void;
  setDamageRatio: (damageRatio: number) => void;
  triggerHitFlash: () => void;
  startSinking: () => void;
  resetShip: () => void;
  getMuzzleWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  getDeckInterceptOrigin: (out: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

export function createBattleship(options: {
  variant: "own" | "enemy";
  factionColor?: "teal" | "red";
  x: number;
  z: number;
}): BattleshipRig {
  const isOwn = options.variant === "own";
  const isTeal = options.factionColor ? options.factionColor === "teal" : isOwn;
  const hullColor = isTeal ? VOCAB_BATTLE_PALETTE.ownShipHull : VOCAB_BATTLE_PALETTE.enemyShipHull;
  const deckColor = isTeal ? VOCAB_BATTLE_PALETTE.ownShipDeck : VOCAB_BATTLE_PALETTE.enemyShipDeck;
  const accentColor = isTeal
    ? VOCAB_BATTLE_PALETTE.ownShipAccent
    : VOCAB_BATTLE_PALETTE.enemyShipAccent;
  const stripeColor = isTeal
    ? VOCAB_BATTLE_PALETTE.ownShipStripe
    : VOCAB_BATTLE_PALETTE.enemyShipStripe;
  const pennantColor = isTeal
    ? VOCAB_BATTLE_PALETTE.ownShipPennant
    : VOCAB_BATTLE_PALETTE.enemyShipPennant;

  const hullMat = new THREE.MeshStandardMaterial({
    color: hullColor,
    roughness: 0.52,
    metalness: 0.18,
    flatShading: true,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: deckColor,
    roughness: 0.65,
    metalness: 0.15,
    flatShading: true,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.42,
    metalness: 0.25,
    flatShading: true,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: stripeColor,
    roughness: 0.6,
    metalness: 0.1,
    flatShading: true,
  });
  const metalDarkMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.metalDark,
    roughness: 0.45,
    metalness: 0.5,
    flatShading: true,
  });
  const metalLightMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.metalLight,
    roughness: 0.38,
    metalness: 0.55,
    flatShading: true,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.bridgeGlass,
    roughness: 0.15,
    metalness: 0.35,
    emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.bridgeGlass),
    emissiveIntensity: 0.18,
    flatShading: true,
  });
  const pennantMat = new THREE.MeshStandardMaterial({
    color: pennantColor,
    roughness: 0.6,
    metalness: 0.05,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  const foamMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.splashFoam,
    roughness: 0.85,
    metalness: 0.0,
    transparent: true,
    opacity: 0.72,
    flatShading: true,
  });

  const root = new THREE.Group();
  root.position.set(options.x, 0, options.z);
  // Own ship faces -Z (0 rad); Enemy ship faces +Z (PI rad)
  root.rotation.y = isOwn ? 0 : Math.PI;

  const vessel = new THREE.Group();
  root.add(vessel);

  // Main hull body (-Z is forward bow)
  const hullMid = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.35, 6.4), hullMat);
  hullMid.position.set(0, 0.35, 0.35);
  hullMid.castShadow = true;
  hullMid.receiveShadow = true;
  vessel.add(hullMid);

  // Tapered prow / bow section
  const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 1.45, 2.8, 4), hullMat);
  bow.rotation.y = Math.PI / 4;
  bow.rotation.x = -Math.PI / 2;
  bow.scale.set(1.22, 1.0, 0.56);
  bow.position.set(0, 0.44, -4.15);
  bow.castShadow = true;
  bow.receiveShadow = true;
  vessel.add(bow);

  // Stern taper
  const stern = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.15, 1.1), hullMat);
  stern.position.set(0, 0.32, 3.85);
  stern.castShadow = true;
  vessel.add(stern);

  // Hull waterline stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 6.45), stripeMat);
  stripe.position.set(0, 0.08, 0.35);
  vessel.add(stripe);

  // Main upper deck
  const mainDeck = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.24, 6.2), deckMat);
  mainDeck.position.set(0, 1.08, 0.3);
  mainDeck.castShadow = true;
  mainDeck.receiveShadow = true;
  vessel.add(mainDeck);

  // Raised forecastle deck
  const foreDeck = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.26, 2.2), accentMat);
  foreDeck.position.set(0, 1.24, -1.9);
  foreDeck.castShadow = true;
  vessel.add(foreDeck);

  // Layered Bridge Superstructure
  const bridgeLower = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.95, 2.1), stripeMat);
  bridgeLower.position.set(0, 1.65, 0.35);
  bridgeLower.castShadow = true;
  vessel.add(bridgeLower);

  const bridgeUpper = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.72, 1.35), stripeMat);
  bridgeUpper.position.set(0, 2.42, 0.15);
  bridgeUpper.castShadow = true;
  vessel.add(bridgeUpper);

  const bridgeWindow = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.25, 0.95), glassMat);
  bridgeWindow.position.set(0, 2.48, -0.05);
  vessel.add(bridgeWindow);

  const bridgeCap = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.14, 1.42), accentMat);
  bridgeCap.position.set(0, 2.84, 0.15);
  vessel.add(bridgeCap);

  // Radar Mast & Pennant Flag
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 1.45, 6), metalLightMat);
  mast.position.set(0, 3.55, 0.25);
  vessel.add(mast);

  const radarBar = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.1, 0.12), metalLightMat);
  radarBar.position.set(0, 3.95, 0.25);
  vessel.add(radarBar);

  const pennant = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.32, 0.72), pennantMat);
  pennant.position.set(0, 4.18, 0.62);
  vessel.add(pennant);

  // Dual Smokestacks
  for (const zOffset of [1.15, 1.95]) {
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.9, 8), metalDarkMat);
    stack.position.set(0, 2.45, zOffset);
    stack.castShadow = true;
    vessel.add(stack);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.14, 8), accentMat);
    rim.position.set(0, 2.88, zOffset);
    vessel.add(rim);
  }

  // Fore & Aft Dual-Barrel Turrets
  const buildTurret = (zPos: number, faceBack: boolean) => {
    const turret = new THREE.Group();
    turret.position.set(0, 1.38, zPos);
    if (faceBack) turret.rotation.y = Math.PI;

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.42, 0.96), metalDarkMat);
    base.castShadow = true;
    turret.add(base);

    const dome = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.16, 0.76), accentMat);
    dome.position.y = 0.26;
    turret.add(dome);

    for (const xBarrel of [-0.18, 0.18]) {
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.08, 1.15, 6),
        metalLightMat,
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(xBarrel, 0.05, -0.78);
      barrel.castShadow = true;
      turret.add(barrel);
    }
    return turret;
  };

  vessel.add(buildTurret(-2.3, false));
  vessel.add(buildTurret(2.8, true));

  // Bow foam collar
  const bowFoam = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.12, 6, 12, Math.PI), foamMat);
  bowFoam.rotation.x = Math.PI / 2;
  bowFoam.rotation.z = Math.PI;
  bowFoam.position.set(0, 0.02, -3.55);
  vessel.add(bowFoam);

  // Damage smoke puffs (activated as damageRatio increases)
  const smokeMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.smokeDark,
    roughness: 1,
    metalness: 0,
    transparent: true,
    opacity: 0.65,
    flatShading: true,
  });
  const smokePuffs: Array<{ mesh: THREE.Mesh; phase: number }> = [];
  for (let i = 0; i < 6; i++) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0), smokeMat);
    puff.visible = false;
    root.add(puff);
    smokePuffs.push({ mesh: puff, phase: i / 6 });
  }

  let damageRatio = 0;
  let hitFlashTimer = 0;
  let sinking = false;
  let sinkProgress = 0;

  const update = (timeSec: number, dtSec: number) => {
    const waveY = getWaveHeight(options.x, options.z, timeSec);
    const waveAhead = getWaveHeight(options.x, options.z - (isOwn ? 2 : -2), timeSec);
    const waveRight = getWaveHeight(options.x + 1.5, options.z, timeSec);

    if (sinking) {
      sinkProgress = Math.min(1, sinkProgress + dtSec * 0.45);
      vessel.position.y = waveY - sinkProgress * 4.6;
      vessel.rotation.x = -sinkProgress * 0.55;
      vessel.rotation.z = sinkProgress * 0.48;
    } else {
      vessel.position.y = waveY - damageRatio * 0.35;
      const pitch = Math.atan2(waveAhead - waveY, 2.0) * 0.35;
      const roll = Math.atan2(waveRight - waveY, 1.5) * 0.3 + damageRatio * 0.14;
      vessel.rotation.x = pitch;
      vessel.rotation.z = roll;
    }

    // Subtle radar rotation & pennant flutter
    radarBar.rotation.y = timeSec * 1.4;
    pennant.rotation.y = Math.sin(timeSec * 6.5) * 0.25;
    bowFoam.scale.setScalar(1 + Math.sin(timeSec * 4) * 0.06);

    if (hitFlashTimer > 0) {
      hitFlashTimer = Math.max(0, hitFlashTimer - dtSec);
      const flash = Math.sin(hitFlashTimer * 35) > 0 ? 0.55 : 0;
      hullMat.emissive.setHex(VOCAB_BATTLE_PALETTE.explosionMid);
      hullMat.emissiveIntensity = flash;
    } else {
      hullMat.emissiveIntensity = 0;
    }

    // Damage smoke puffs
    const activePuffs = Math.floor(damageRatio * smokePuffs.length);
    for (let i = 0; i < smokePuffs.length; i++) {
      const p = smokePuffs[i];
      if (i < activePuffs && !sinking) {
        p.mesh.visible = true;
        p.phase = (p.phase + dtSec * 0.55) % 1;
        p.mesh.position.set(
          Math.sin(p.phase * 6 + i) * 0.35,
          2.8 + p.phase * 3.4,
          1.4 + p.phase * 0.6,
        );
        const s = 0.65 + p.phase * 1.4;
        p.mesh.scale.setScalar(s);
      } else {
        p.mesh.visible = false;
      }
    }
  };

  const dispose = () => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
    hullMat.dispose();
    deckMat.dispose();
    accentMat.dispose();
    stripeMat.dispose();
    metalDarkMat.dispose();
    metalLightMat.dispose();
    glassMat.dispose();
    pennantMat.dispose();
    foamMat.dispose();
    smokeMat.dispose();
  };

  return {
    root,
    update,
    setDamageRatio: (ratio: number) => {
      damageRatio = THREE.MathUtils.clamp(ratio, 0, 1);
    },
    triggerHitFlash: () => {
      hitFlashTimer = 0.55;
    },
    startSinking: () => {
      sinking = true;
      sinkProgress = 0;
    },
    resetShip: () => {
      sinking = false;
      sinkProgress = 0;
      damageRatio = 0;
      hitFlashTimer = 0;
      vessel.position.set(0, 0, 0);
      vessel.rotation.set(0, 0, 0);
      hullMat.emissiveIntensity = 0;
    },
    getMuzzleWorldPosition: (out: THREE.Vector3) => {
      root.updateMatrixWorld(true);
      return out.set(0, 0.9, -4.6).applyMatrix4(root.matrixWorld);
    },
    getDeckInterceptOrigin: (out: THREE.Vector3) => {
      root.updateMatrixWorld(true);
      return out.set(0, 1.1, -2.5).applyMatrix4(root.matrixWorld);
    },
    dispose,
  };
}
