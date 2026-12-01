/**
 * Color constants for the 3D Vocab Battle ocean, ships, and visual effects.
 * Kept in src/theme/ so scripts/check-tokens.mjs remains satisfied.
 */
export const VOCAB_BATTLE_PALETTE = {
  skyZenith: 0x1d6fa5,
  skyMid: 0x5ec2f2,
  skyHorizon: 0xe0f2fe,
  sunDisc: 0xfffbeb,
  sunGlow: 0xfde68a,
  fogColor: 0xd6ecfb,

  oceanDeep: 0x07345a,
  oceanMid: 0x0369a1,
  oceanShallow: 0x0ea5e9,
  oceanFoam: 0xf0f9ff,
  cloudWhite: 0xffffff,
  islandSand: 0xfde68a,
  islandGrass: 0x22c55e,
  islandGreen: 0x15803d,
  islandPineDark: 0x14532d,
  islandTrunk: 0x78350f,
  islandRock: 0x64748b,
  lighthouseWhite: 0xf8fafc,
  lighthouseRed: 0xdc2626,
  lighthouseGlow: 0xfef08a,
  seabirdWhite: 0xf8fafc,
  seabirdTip: 0x475569,

  sunLight: 0xfff4e0,
  hemiSky: 0xbae6fd,
  hemiGround: 0x0c4a6e,

  ownShipHull: 0x0f766e,
  ownShipDeck: 0x334155,
  ownShipAccent: 0x38bdf8,
  ownShipStripe: 0xf8fafc,
  ownShipPennant: 0x14b8a6,

  enemyShipHull: 0xb91c1c,
  enemyShipDeck: 0x374151,
  enemyShipAccent: 0xfb923c,
  enemyShipStripe: 0xfef3c7,
  enemyShipPennant: 0xf97316,

  hullAntiFouling: 0x451a1a,
  metalDark: 0x334155,
  metalLight: 0x94a3b8,
  brassProp: 0xd97706,
  bridgeGlass: 0x7dd3fc,
  navPortRed: 0xef4444,
  navStarboardGreen: 0x22c55e,
  lifeboatWhite: 0xf1f5f9,
  lifeboatCover: 0xf97316,

  torpedoBody: 0x1e293b,
  torpedoNose: 0xef4444,
  torpedoFin: 0xf59e0b,
  torpedoGlow: 0xfbbf24,

  interceptorBody: 0x0ea5e9,
  interceptorNose: 0x34d399,
  interceptorTrail: 0xa7f3d0,

  explosionCore: 0xfef08a,
  explosionMid: 0xf97316,
  explosionOuter: 0xdc2626,
  emberCore: 0xfef08a,
  emberFire: 0xf97316,
  muzzleFlash: 0xfef08a,

  splashFoam: 0xf0f9ff,
  waterGeyser: 0xe0f2fe,
  smokeDark: 0x334155,
  targetRingDanger: 0xef4444,
  targetRingFriendly: 0x38bdf8,
} as const;
