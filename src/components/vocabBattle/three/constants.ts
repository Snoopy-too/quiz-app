// Metric scale: 1 Three.js unit = 1 meter.
// Own ship sits near z = +14.5 facing -Z (toward enemy).
// Enemy ship sits near z = -15.5 facing +Z (toward own ship).
// Battleship length = ~9.2m, beam = ~2.6m, bridge height = ~3.4m.

export const OWN_SHIP_Z = 14.5;
export const ENEMY_SHIP_Z = -15.5;
export const OWN_SHIP_X = -1.2;
export const ENEMY_SHIP_X = 1.2;

export const WATER_PLANE_SIZE = 220;
export const WATER_SEGMENTS = 56;

export function getWaveHeight(x: number, z: number, timeSec: number): number {
  const w1 = Math.sin(x * 0.24 + timeSec * 1.65) * 0.22;
  const w2 = Math.cos(z * 0.21 - timeSec * 1.35) * 0.18;
  const w3 = Math.sin((x + z) * 0.14 + timeSec * 1.1) * 0.1;
  return w1 + w2 + w3;
}
