import * as THREE from "three";
import { VOCAB_BATTLE_PALETTE } from "../../../theme/vocabBattlePalette";
import { getWaveHeight } from "./constants";

export interface BattleshipRig {
  root: THREE.Group;
  update: (timeSec: number, dtSec: number) => void;
  setDamageRatio: (damageRatio: number) => void;
  triggerHitFlash: () => void;
  triggerFireRecoil: (targetWorldPos?: THREE.Vector3) => void;
  startSinking: () => void;
  setSunkImmediately: () => void;
  getSinkProgress: () => number;
  getWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  resetShip: () => void;
  getMuzzleWorldPosition: (out: THREE.Vector3) => THREE.Vector3;
  getDeckInterceptOrigin: (out: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

function toCssHex(colorInt: number): string {
  return `#${colorInt.toString(16).padStart(6, "0")}`;
}

function createExtrudedHullPart(
  scaleXZ: number,
  height: number,
  bevelSize: number,
  bevelThickness: number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -4.95);
  shape.quadraticCurveTo(-0.82, -3.2, -1.28, -0.75);
  shape.lineTo(-1.26, 2.55);
  shape.quadraticCurveTo(-1.12, 4.15, -0.58, 4.55);
  shape.lineTo(0.58, 4.55);
  shape.quadraticCurveTo(1.12, 4.15, 1.26, 2.55);
  shape.lineTo(1.28, -0.75);
  shape.quadraticCurveTo(0.82, -3.2, 0, -4.95);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: bevelSize > 0,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness,
    curveSegments: 10,
  });

  geom.rotateX(Math.PI / 2);
  geom.translate(0, height + bevelThickness, 0);
  if (scaleXZ !== 1) {
    geom.scale(scaleXZ, 1, scaleXZ);
  }
  return geom;
}

function createHelipadTexture(deckHex: number, stripeHex: number, accentHex: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = toCssHex(deckHex);
    ctx.fillRect(0, 0, 256, 256);

    // Subtle deck plating grid
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 2;
    for (let y = 32; y < 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }

    // Landing circle
    ctx.strokeStyle = toCssHex(stripeHex);
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(128, 128, 86, 0, Math.PI * 2);
    ctx.stroke();

    // Inner accent ring
    ctx.strokeStyle = toCssHex(accentHex);
    ctx.lineWidth = 4;
    ctx.setLineDash([18, 12]);
    ctx.beginPath();
    ctx.arc(128, 128, 68, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Crisp 'H' marking
    ctx.fillStyle = toCssHex(stripeHex);
    ctx.fillRect(92, 84, 16, 88);
    ctx.fillRect(148, 84, 16, 88);
    ctx.fillRect(108, 120, 40, 16);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createKelvinWakeTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, 256, 512);

    // Left & right Kelvin V-wake arms starting near bow (y = 30) spreading toward stern (y = 512)
    for (const dir of [-1, 1]) {
      const grad = ctx.createLinearGradient(128, 28, 128 + dir * 116, 495);
      grad.addColorStop(0, "rgba(240, 249, 255, 0.85)");
      grad.addColorStop(0.45, "rgba(224, 242, 254, 0.42)");
      grad.addColorStop(1, "rgba(224, 242, 254, 0.0)");

      ctx.strokeStyle = grad;
      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(128 + dir * 8, 34);
      ctx.quadraticCurveTo(128 + dir * 48, 160, 128 + dir * 114, 492);
      ctx.stroke();

      // Secondary inner feather wave
      ctx.strokeStyle = "rgba(240, 249, 255, 0.25)";
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(128 + dir * 12, 70);
      ctx.quadraticCurveTo(128 + dir * 34, 210, 128 + dir * 74, 470);
      ctx.stroke();
    }

    // Stern propeller wash streak
    const sternGrad = ctx.createLinearGradient(128, 330, 128, 510);
    sternGrad.addColorStop(0, "rgba(240, 249, 255, 0.7)");
    sternGrad.addColorStop(0.55, "rgba(224, 242, 254, 0.3)");
    sternGrad.addColorStop(1, "rgba(224, 242, 254, 0.0)");
    ctx.fillStyle = sternGrad;
    ctx.beginPath();
    ctx.moveTo(116, 335);
    ctx.lineTo(140, 335);
    ctx.lineTo(156, 510);
    ctx.lineTo(100, 510);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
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
    roughness: 0.46,
    metalness: 0.22,
    flatShading: true,
  });
  const lowerHullMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.hullAntiFouling,
    roughness: 0.58,
    metalness: 0.16,
    flatShading: true,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: deckColor,
    roughness: 0.68,
    metalness: 0.14,
    flatShading: true,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.38,
    metalness: 0.28,
    flatShading: true,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: stripeColor,
    roughness: 0.55,
    metalness: 0.1,
    flatShading: true,
  });
  const metalDarkMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.metalDark,
    roughness: 0.42,
    metalness: 0.55,
    flatShading: true,
  });
  const metalLightMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.metalLight,
    roughness: 0.32,
    metalness: 0.65,
    flatShading: true,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.bridgeGlass,
    roughness: 0.1,
    metalness: 0.72,
    emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.bridgeGlass),
    emissiveIntensity: 0.22,
    flatShading: true,
  });
  const pennantMat = new THREE.MeshStandardMaterial({
    color: pennantColor,
    roughness: 0.58,
    metalness: 0.05,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  const lifeboatMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.lifeboatWhite,
    roughness: 0.6,
    flatShading: true,
  });
  const lifeboatCoverMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.lifeboatCover,
    roughness: 0.7,
    flatShading: true,
  });
  const portLightMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.navPortRed,
    emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.navPortRed),
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const starboardLightMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.navStarboardGreen,
    emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.navStarboardGreen),
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const muzzleMat = new THREE.MeshStandardMaterial({
    color: VOCAB_BATTLE_PALETTE.muzzleFlash,
    emissive: new THREE.Color(VOCAB_BATTLE_PALETTE.muzzleFlash),
    emissiveIntensity: 2.0,
    transparent: true,
    opacity: 0.95,
    roughness: 0.2,
  });

  const helipadTex = createHelipadTexture(deckColor, stripeColor, accentColor);
  const helipadMat = new THREE.MeshStandardMaterial({
    map: helipadTex,
    roughness: 0.65,
    metalness: 0.1,
  });

  const wakeTex = createKelvinWakeTexture();
  const wakeMat = new THREE.MeshBasicMaterial({
    map: wakeTex,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const root = new THREE.Group();
  root.position.set(options.x, 0, options.z);
  // Own ship faces -Z (0 rad); Enemy ship faces +Z (PI rad)
  root.rotation.y = isOwn ? 0 : Math.PI;

  const vessel = new THREE.Group();
  root.add(vessel);

  // 1. Sleek Composite Extruded Warship Hull (3 tiers)
  const lowerHull = new THREE.Mesh(createExtrudedHullPart(0.985, 0.46, 0.04, 0.04), lowerHullMat);
  lowerHull.position.y = -0.28;
  lowerHull.castShadow = true;
  lowerHull.receiveShadow = true;
  vessel.add(lowerHull);

  const waterlineStripe = new THREE.Mesh(createExtrudedHullPart(1.015, 0.14, 0.0, 0.0), stripeMat);
  waterlineStripe.position.y = 0.24;
  vessel.add(waterlineStripe);

  const upperHull = new THREE.Mesh(createExtrudedHullPart(1.0, 0.78, 0.05, 0.05), hullMat);
  upperHull.position.y = 0.36;
  upperHull.castShadow = true;
  upperHull.receiveShadow = true;
  vessel.add(upperHull);

  // Main upper deck inset
  const mainDeck = new THREE.Mesh(createExtrudedHullPart(0.92, 0.08, 0.01, 0.01), deckMat);
  mainDeck.position.y = 1.22;
  mainDeck.receiveShadow = true;
  vessel.add(mainDeck);

  // Rear helipad plate
  const helipad = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 1.65), helipadMat);
  helipad.rotation.x = -Math.PI / 2;
  helipad.position.set(0, 1.32, 3.55);
  helipad.receiveShadow = true;
  vessel.add(helipad);

  // Raised forecastle deck
  const foreDeck = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 2.35), deckMat);
  foreDeck.position.set(0, 1.38, -1.95);
  foreDeck.castShadow = true;
  foreDeck.receiveShadow = true;
  vessel.add(foreDeck);

  const foreTrim = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.08, 2.4), accentMat);
  foreTrim.position.set(0, 1.49, -1.95);
  vessel.add(foreTrim);

  // Side deck bulwarks / handrails along midships
  for (const side of [-1, 1]) {
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 4.1), metalLightMat);
    railTop.position.set(side * 1.12, 1.54, 0.55);
    vessel.add(railTop);
    for (const zPost of [-1.35, -0.4, 0.55, 1.5, 2.45]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.04), metalLightMat);
      post.position.set(side * 1.12, 1.42, zPost);
      vessel.add(post);
    }
  }

  // Twin lifeboats on port & starboard davits
  for (const side of [-1, 1]) {
    const boatGroup = new THREE.Group();
    boatGroup.position.set(side * 1.02, 1.58, 1.05);

    const boatHull = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.72), lifeboatMat);
    boatHull.castShadow = true;
    boatGroup.add(boatHull);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.52), lifeboatCoverMat);
    canopy.position.y = 0.11;
    boatGroup.add(canopy);

    for (const zDavit of [-0.26, 0.26]) {
      const davit = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.05), metalLightMat);
      davit.position.set(-side * 0.09, -0.05, zDavit);
      boatGroup.add(davit);
    }
    vessel.add(boatGroup);
  }

  // Layered Bridge Superstructure + Bridge Wings + Navigation Lamps
  const bridgeLower = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.88, 2.05), stripeMat);
  bridgeLower.position.set(0, 1.74, 0.35);
  bridgeLower.castShadow = true;
  bridgeLower.receiveShadow = true;
  vessel.add(bridgeLower);

  const bridgeUpper = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.72, 1.38), stripeMat);
  bridgeUpper.position.set(0, 2.52, 0.12);
  bridgeUpper.castShadow = true;
  bridgeUpper.receiveShadow = true;
  vessel.add(bridgeUpper);

  const bridgeWindow = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.26, 1.0), glassMat);
  bridgeWindow.position.set(0, 2.6, -0.04);
  vessel.add(bridgeWindow);

  const bridgeCap = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.14, 1.46), accentMat);
  bridgeCap.position.set(0, 2.94, 0.12);
  bridgeCap.castShadow = true;
  vessel.add(bridgeCap);

  // Port & Starboard bridge wings + navigation lights
  const bridgeWings = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.12, 0.46), stripeMat);
  bridgeWings.position.set(0, 2.44, -0.1);
  bridgeWings.castShadow = true;
  vessel.add(bridgeWings);

  const portLamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), portLightMat);
  portLamp.position.set(-1.04, 2.55, -0.12);
  vessel.add(portLamp);

  const starboardLamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), starboardLightMat);
  starboardLamp.position.set(1.04, 2.55, -0.12);
  vessel.add(starboardLamp);

  // Lattice Radar Mast, Yardarm & 3-segment Fluttering Pennant
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 1.48, 6), metalLightMat);
  mast.position.set(0, 3.7, 0.22);
  mast.castShadow = true;
  vessel.add(mast);

  const yardarm = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.06, 0.06), metalLightMat);
  yardarm.position.set(0, 3.78, 0.22);
  vessel.add(yardarm);

  const radarBar = new THREE.Group();
  radarBar.position.set(0, 4.12, 0.22);
  const radarDish = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.13, 0.1), metalLightMat);
  radarBar.add(radarDish);
  const radarPod = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.22), accentMat);
  radarBar.add(radarPod);
  vessel.add(radarBar);

  const pennantSegments: THREE.Mesh[] = [];
  const pennantPivot = new THREE.Group();
  pennantPivot.position.set(0, 4.35, 0.26);
  for (let i = 0; i < 3; i++) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28 - i * 0.04, 0.26), pennantMat);
    seg.position.set(0, 0, 0.14 + i * 0.24);
    pennantPivot.add(seg);
    pennantSegments.push(seg);
  }
  vessel.add(pennantPivot);

  // Twin Angled Smokestacks with Faction Collar Bands
  for (const zOffset of [1.18, 1.88]) {
    const stackGroup = new THREE.Group();
    stackGroup.position.set(0, 2.2, zOffset);
    stackGroup.rotation.x = 0.12;

    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.96, 8), metalDarkMat);
    stack.position.y = 0.42;
    stack.castShadow = true;
    stackGroup.add(stack);

    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.26, 0.22, 8), accentMat);
    band.position.y = 0.68;
    stackGroup.add(band);

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.12, 8), metalDarkMat);
    cap.position.y = 0.92;
    stackGroup.add(cap);

    vessel.add(stackGroup);
  }

  // Fore & Aft Dual-Barrel Turrets with Recoil + Muzzle Flash
  const buildTurret = (zPos: number, yPos: number, faceBack: boolean) => {
    const turret = new THREE.Group();
    turret.position.set(0, yPos, zPos);
    if (faceBack) turret.rotation.y = Math.PI;

    const barbette = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.18, 8), metalDarkMat);
    barbette.position.y = 0.08;
    turret.add(barbette);

    const turretHead = new THREE.Group();
    turretHead.position.y = 0.24;
    turret.add(turretHead);

    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.42, 0.98), metalDarkMat);
    housing.castShadow = true;
    housing.receiveShadow = true;
    turretHead.add(housing);

    const dome = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.15, 0.78), accentMat);
    dome.position.y = 0.25;
    turretHead.add(dome);

    // Side rangefinder ears
    const rangefinder = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.14, 0.16), metalLightMat);
    rangefinder.position.set(0, 0.08, 0.15);
    turretHead.add(rangefinder);

    const barrelsGroup = new THREE.Group();
    turretHead.add(barrelsGroup);

    for (const xBarrel of [-0.19, 0.19]) {
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.085, 1.24, 8),
        metalLightMat,
      );
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(xBarrel, 0.05, -0.84);
      barrel.castShadow = true;
      barrelsGroup.add(barrel);

      const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.14, 8), metalDarkMat);
      brake.rotation.x = Math.PI / 2;
      brake.position.set(xBarrel, 0.05, -1.44);
      barrelsGroup.add(brake);
    }

    const muzzleFlash = new THREE.Group();
    muzzleFlash.position.set(0, 0.05, -1.58);
    muzzleFlash.visible = false;
    const flashA = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0), muzzleMat);
    flashA.scale.set(1.2, 0.9, 1.8);
    muzzleFlash.add(flashA);
    barrelsGroup.add(muzzleFlash);

    return { turret, turretHead, barrelsGroup, muzzleFlash };
  };

  const foreTurret = buildTurret(-2.22, 1.53, false);
  const aftTurret = buildTurret(2.38, 1.32, true);
  vessel.add(foreTurret.turret);
  vessel.add(aftTurret.turret);

  // Animated Kelvin V-Wake & Stern Propeller Wash (conforms to wave height)
  const wakeGeom = new THREE.PlaneGeometry(6.6, 12.2, 4, 8);
  wakeGeom.rotateX(-Math.PI / 2);
  wakeGeom.translate(0, 0, 1.15);
  const wakePosAttr = wakeGeom.attributes.position as THREE.BufferAttribute;
  const wakeBaseCoords = new Float32Array(wakePosAttr.count * 2);
  for (let i = 0; i < wakePosAttr.count; i++) {
    wakeBaseCoords[i * 2] = wakePosAttr.getX(i);
    wakeBaseCoords[i * 2 + 1] = wakePosAttr.getZ(i);
  }
  const kelvinWake = new THREE.Mesh(wakeGeom, wakeMat);
  root.add(kelvinWake);

  // Continuous Rising Damage Smoke Plume (14 individually faded soft puffs)
  const smokeGeom = new THREE.IcosahedronGeometry(0.28, 1);
  const smokePuffs: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
    phase: number;
    driftX: number;
    driftZ: number;
  }> = [];
  for (let i = 0; i < 14; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: VOCAB_BATTLE_PALETTE.smokeDark,
      roughness: 1,
      metalness: 0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      flatShading: true,
    });
    const puff = new THREE.Mesh(smokeGeom, mat);
    puff.visible = false;
    root.add(puff);
    smokePuffs.push({
      mesh: puff,
      mat,
      phase: i / 14,
      driftX: Math.sin(i * 2.3) * 0.45,
      driftZ: 0.9 + (i % 3) * 0.3,
    });
  }

  // Flickering Fire / Ember Puffs at heavy damage (>= 40%)
  const emberGeom = new THREE.IcosahedronGeometry(0.18, 0);
  const emberPuffs: Array<{
    mesh: THREE.Mesh;
    mat: THREE.MeshStandardMaterial;
    phase: number;
    baseX: number;
    baseZ: number;
  }> = [];
  for (let i = 0; i < 6; i++) {
    const isCore = i % 2 === 0;
    const mat = new THREE.MeshStandardMaterial({
      color: isCore ? VOCAB_BATTLE_PALETTE.emberCore : VOCAB_BATTLE_PALETTE.emberFire,
      emissive: new THREE.Color(
        isCore ? VOCAB_BATTLE_PALETTE.emberCore : VOCAB_BATTLE_PALETTE.emberFire,
      ),
      emissiveIntensity: 1.4,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      flatShading: true,
    });
    const puff = new THREE.Mesh(emberGeom, mat);
    puff.visible = false;
    root.add(puff);
    emberPuffs.push({
      mesh: puff,
      mat,
      phase: i / 6,
      baseX: (i % 2 === 0 ? -1 : 1) * (0.15 + (i % 3) * 0.14),
      baseZ: 0.7 + (i % 3) * 0.45,
    });
  }

  const damageGlowLight = new THREE.PointLight(VOCAB_BATTLE_PALETTE.emberFire, 0, 7.5);
  damageGlowLight.position.set(0, 2.5, 1.1);
  root.add(damageGlowLight);

  const SINK_DURATION_SEC = 3.5;

  let damageRatio = 0;
  let hitFlashTimer = 0;
  let recoilTimer = 0;
  let targetTurretYaw = 0;
  let radarAngle = 0;
  let sinking = false;
  let sinkElapsedSec = 0;
  let sinkProgress = 0;

  const tmpLocalTarget = new THREE.Vector3();

  const update = (timeSec: number, dtSec: number) => {
    const waveY = getWaveHeight(options.x, options.z, timeSec);
    const waveAhead = getWaveHeight(options.x, options.z - (isOwn ? 2 : -2), timeSec);
    const waveRight = getWaveHeight(options.x + 1.5, options.z, timeSec);

    if (sinking) {
      sinkElapsedSec += dtSec;
      sinkProgress = Math.min(1, sinkElapsedSec / SINK_DURATION_SEC);
      const drop = 7.2 * Math.pow(sinkProgress, 1.75);
      const shudder = Math.sin(sinkElapsedSec * 24) * Math.max(0, 1 - sinkProgress * 2.5) * 0.035;
      const pitchEase = 1 - Math.pow(1 - Math.min(1, sinkProgress * 1.15), 2.2);
      const rollDir = isOwn ? 1 : -1;
      const rollEase = 1 - Math.pow(1 - Math.min(1, sinkProgress * 1.3), 2.0);

      vessel.position.y = waveY - drop;
      vessel.rotation.x = -0.68 * pitchEase + shudder;
      vessel.rotation.z = rollDir * (0.14 + 0.48 * rollEase) + shudder * 1.2;
      wakeMat.opacity = Math.max(0, 0.85 * (1 - sinkProgress * 2.4));
    } else {
      vessel.position.y = waveY - damageRatio * 0.32;
      const pitch = Math.atan2(waveAhead - waveY, 2.0) * 0.35;
      const roll = Math.atan2(waveRight - waveY, 1.5) * 0.3 + damageRatio * 0.13;
      vessel.rotation.x = pitch;
      vessel.rotation.z = roll;
      wakeMat.opacity = 0.72 + Math.sin(timeSec * 2.5) * 0.12;
    }

    // Conform Kelvin V-wake to local water waves
    if (wakeMat.opacity > 0.01) {
      const cosR = isOwn ? 1 : -1;
      for (let i = 0; i < wakePosAttr.count; i++) {
        const lx = wakeBaseCoords[i * 2];
        const lz = wakeBaseCoords[i * 2 + 1];
        const wx = options.x + lx * cosR;
        const wz = options.z + lz * cosR;
        wakePosAttr.setY(i, getWaveHeight(wx, wz, timeSec) + 0.05);
      }
      wakePosAttr.needsUpdate = true;
    }

    // Radar spin & 3-segment pennant wave (power fails and wind resistance drops as ship sinks)
    radarAngle += dtSec * 1.55 * (sinking ? Math.max(0, 1 - sinkProgress * 1.8) : 1);
    radarBar.rotation.y = radarAngle;
    const pennantDampen = sinking ? Math.max(0, 1 - sinkProgress) : 1;
    for (let i = 0; i < pennantSegments.length; i++) {
      pennantSegments[i].rotation.y =
        Math.sin(timeSec * 6.8 - i * 0.9) * (0.14 + i * 0.1) * pennantDampen;
    }

    const navLightIntensity = sinking
      ? 1.4 * (1 - THREE.MathUtils.smoothstep(sinkProgress, 0.3, 0.65))
      : 1.4;
    portLightMat.emissiveIntensity = navLightIntensity;
    starboardLightMat.emissiveIntensity = navLightIntensity;

    // Smooth turret slew & fire recoil
    foreTurret.turretHead.rotation.y = THREE.MathUtils.lerp(
      foreTurret.turretHead.rotation.y,
      targetTurretYaw,
      Math.min(1, dtSec * 7),
    );

    if (recoilTimer > 0) {
      recoilTimer = Math.max(0, recoilTimer - dtSec);
      const t = 1 - recoilTimer / 0.38;
      const kick = Math.sin(Math.min(1, t * 2.4) * Math.PI) * 0.36 * (1 - t);
      foreTurret.barrelsGroup.position.z = kick;
      foreTurret.muzzleFlash.visible = t < 0.36;
      const flashScale = 1 + t * 2.2;
      foreTurret.muzzleFlash.scale.setScalar(flashScale);
    } else {
      foreTurret.barrelsGroup.position.z = 0;
      foreTurret.muzzleFlash.visible = false;
    }

    // Hull hit flash
    if (hitFlashTimer > 0) {
      hitFlashTimer = Math.max(0, hitFlashTimer - dtSec);
      const flash = Math.sin(hitFlashTimer * 35) > 0 ? 0.6 : 0;
      hullMat.emissive.setHex(VOCAB_BATTLE_PALETTE.explosionMid);
      hullMat.emissiveIntensity = flash;
    } else {
      hullMat.emissiveIntensity = 0;
    }

    // Continuous smooth rising smoke plume (never a lone floating blob; hands off cleanly to world-space smoke)
    const effectiveDamage = sinking ? 1 : damageRatio;
    const deckSmokeFade = sinking
      ? Math.max(0, 1 - Math.max(0, (sinkProgress - 0.3) / 0.35))
      : 1;
    const activePuffs =
      effectiveDamage > 0 && deckSmokeFade > 0.01
        ? Math.max(4, Math.round(effectiveDamage * smokePuffs.length))
        : 0;
    for (let i = 0; i < smokePuffs.length; i++) {
      const p = smokePuffs[i];
      if (i < activePuffs) {
        p.mesh.visible = true;
        p.phase = (p.phase + dtSec * (sinking ? 0.58 : 0.42)) % 1;
        const alpha =
          Math.sin(p.phase * Math.PI) * (0.4 + effectiveDamage * 0.32) * deckSmokeFade;
        p.mat.opacity = Math.max(0, alpha);
        const smokeBaseY = sinking ? Math.max(0.25, 2.75 - sinkProgress * 3.8) : 2.75;
        p.mesh.position.set(
          p.driftX * p.phase + Math.sin(p.phase * 5 + i) * 0.18,
          smokeBaseY + p.phase * 3.9,
          1.25 + p.phase * p.driftZ,
        );
        const s = 0.42 + p.phase * (1.25 + effectiveDamage * 0.55);
        p.mesh.scale.setScalar(s);
        p.mesh.rotation.y = timeSec * 0.6 + i;
      } else {
        p.mesh.visible = false;
      }
    }

    // Flickering deck fire & embers when heavily damaged (quenches as water swamps deck)
    const deckFireFade = sinking ? Math.max(0, 1 - sinkProgress / 0.48) : 1;
    const showFire = effectiveDamage >= 0.38 && deckFireFade > 0.01;
    if (showFire) {
      damageGlowLight.intensity =
        (1.1 + Math.sin(timeSec * 14) * 0.45) *
        THREE.MathUtils.clamp((effectiveDamage - 0.3) * 1.6, 0, 1.4) *
        deckFireFade;
      const activeEmbers = Math.ceil(effectiveDamage * emberPuffs.length);
      for (let i = 0; i < emberPuffs.length; i++) {
        const e = emberPuffs[i];
        if (i < activeEmbers) {
          e.mesh.visible = true;
          e.phase = (e.phase + dtSec * 1.35) % 1;
          e.mat.opacity = Math.sin(e.phase * Math.PI) * 0.92 * deckFireFade;
          const emberBaseY = sinking ? Math.max(0.15, 2.25 - sinkProgress * 3.5) : 2.25;
          e.mesh.position.set(
            e.baseX + Math.sin(timeSec * 7 + i) * 0.12,
            emberBaseY + e.phase * 1.65,
            e.baseZ + e.phase * 0.3,
          );
          e.mesh.scale.setScalar((0.55 + (1 - e.phase) * 0.65) * (0.7 + effectiveDamage * 0.4));
        } else {
          e.mesh.visible = false;
        }
      }
    } else {
      damageGlowLight.intensity = 0;
      for (const e of emberPuffs) {
        e.mesh.visible = false;
      }
    }
  };

  const dispose = () => {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
    for (const p of smokePuffs) {
      p.mat.dispose();
    }
    for (const e of emberPuffs) {
      e.mat.dispose();
    }
    helipadTex.dispose();
    helipadMat.dispose();
    wakeTex.dispose();
    wakeMat.dispose();
    hullMat.dispose();
    lowerHullMat.dispose();
    deckMat.dispose();
    accentMat.dispose();
    stripeMat.dispose();
    metalDarkMat.dispose();
    metalLightMat.dispose();
    glassMat.dispose();
    pennantMat.dispose();
    lifeboatMat.dispose();
    lifeboatCoverMat.dispose();
    portLightMat.dispose();
    starboardLightMat.dispose();
    muzzleMat.dispose();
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
    triggerFireRecoil: (targetWorldPos?: THREE.Vector3) => {
      recoilTimer = 0.38;
      if (targetWorldPos) {
        root.updateMatrixWorld(true);
        tmpLocalTarget.copy(targetWorldPos);
        root.worldToLocal(tmpLocalTarget);
        const yaw = Math.atan2(-tmpLocalTarget.x, -(tmpLocalTarget.z - -2.22));
        targetTurretYaw = THREE.MathUtils.clamp(yaw, -0.65, 0.65);
      }
    },
    startSinking: () => {
      sinking = true;
      sinkElapsedSec = 0;
      sinkProgress = 0;
    },
    setSunkImmediately: () => {
      if (sinking) return;
      sinking = true;
      sinkElapsedSec = SINK_DURATION_SEC;
      sinkProgress = 1;
      vessel.position.y = -7.2;
      vessel.rotation.set(-0.68, 0, (isOwn ? 1 : -1) * 0.62);
      wakeMat.opacity = 0;
      portLightMat.emissiveIntensity = 0;
      starboardLightMat.emissiveIntensity = 0;
      damageGlowLight.intensity = 0;
      for (const p of smokePuffs) {
        p.mesh.visible = false;
      }
      for (const e of emberPuffs) {
        e.mesh.visible = false;
      }
    },
    getSinkProgress: () => sinkProgress,
    getWorldPosition: (out: THREE.Vector3) => out.set(options.x, 0, options.z),
    resetShip: () => {
      sinking = false;
      sinkElapsedSec = 0;
      sinkProgress = 0;
      damageRatio = 0;
      hitFlashTimer = 0;
      recoilTimer = 0;
      targetTurretYaw = 0;
      radarAngle = 0;
      foreTurret.turretHead.rotation.y = 0;
      foreTurret.barrelsGroup.position.z = 0;
      foreTurret.muzzleFlash.visible = false;
      vessel.position.set(0, 0, 0);
      vessel.rotation.set(0, 0, 0);
      hullMat.emissiveIntensity = 0;
      damageGlowLight.intensity = 0;
      portLightMat.emissiveIntensity = 1.4;
      starboardLightMat.emissiveIntensity = 1.4;
      wakeMat.opacity = 0.85;
    },
    getMuzzleWorldPosition: (out: THREE.Vector3) => {
      root.updateMatrixWorld(true);
      return out.set(0, 1.45, -4.65).applyMatrix4(root.matrixWorld);
    },
    getDeckInterceptOrigin: (out: THREE.Vector3) => {
      root.updateMatrixWorld(true);
      return out.set(0, 1.75, -2.5).applyMatrix4(root.matrixWorld);
    },
    dispose,
  };
}
