// Metric scale: 1 Three.js unit = 1 meter.
// Own ship sits near z = +9.5 facing -Z (toward enemy).
// Enemy ship sits near z = -14.5 facing +Z (toward own ship).
// Battleship length = ~9.6m, beam = ~2.6m, mast height = ~4.4m.

export const OWN_SHIP_Z = 11.0;
export const ENEMY_SHIP_Z = -23.5;
export const OWN_SHIP_X = -2.8;
export const ENEMY_SHIP_X = 2.8;

export const WATER_PLANE_SIZE = 280;
export const WATER_SEGMENTS = 128;

// Visual sun direction (low golden afternoon azimuth over horizon)
export const SUN_VISUAL_DIR = [12, 8.5, -44] as const;
// Shadow-casting directional light position (aligned in azimuth, slightly higher for crisp deck shadows)
export const SUN_LIGHT_POS = [16, 22, -36] as const;

export function getWaveHeight(x: number, z: number, timeSec: number): number {
  const w1 = Math.sin(x * 0.24 + timeSec * 1.65) * 0.2;
  const w2 = Math.cos(z * 0.21 - timeSec * 1.35) * 0.16;
  const w3 = Math.sin((x + z) * 0.14 + timeSec * 1.1) * 0.09;
  const w4 = Math.cos((x - z) * 0.32 + timeSec * 2.05) * 0.05;
  return w1 + w2 + w3 + w4;
}
