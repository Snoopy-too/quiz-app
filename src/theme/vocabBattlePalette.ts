/**
 * Color constants for the 3D Vocab Battle ocean, ships, and visual effects.
 * Kept in src/theme/ so scripts/check-tokens.mjs remains satisfied.
 */
export const VOCAB_BATTLE_PALETTE = {
  skyZenith: 0x38bdf8,
  skyHorizon: 0xdbeafe,
  fogColor: 0xcbe7fb,

  oceanDeep: 0x0c4a6e,
  oceanShallow: 0x0284c7,
  oceanFoam: 0xe0f2fe,
  cloudWhite: 0xffffff,
  islandSand: 0xfde68a,
  islandGreen: 0x10b981,
  islandRock: 0x64748b,

  sunLight: 0xfff7ed,
  hemiSky: 0xbae6fd,
  hemiGround: 0x0f4c5c,

  ownShipHull: 0x0f766e,
  ownShipDeck: 0x1e293b,
  ownShipAccent: 0x38bdf8,
  ownShipStripe: 0xf8fafc,
  ownShipPennant: 0x14b8a6,

  enemyShipHull: 0xb91c1c,
  enemyShipDeck: 0x1f2937,
  enemyShipAccent: 0xfb923c,
  enemyShipStripe: 0xfef3c7,
  enemyShipPennant: 0xf97316,

  metalDark: 0x334155,
  metalLight: 0x94a3b8,
  bridgeGlass: 0x7dd3fc,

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

  splashFoam: 0xf0f9ff,
  smokeDark: 0x334155,
} as const;
