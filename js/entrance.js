// Ring walks: where each wrestler is at a given moment of their entrance.
export const ENTRANCE_TIME = 4.6;
const RAMP_Y = -0.75;                 // height of the entrance ramp
const STAGE_Z = -15.5, FOOT_Z = -6, INSIDE_Z = -4.3;
const mix = (a, b, k) => a + (b - a) * Math.min(1, Math.max(0, k));

// t: seconds since this wrestler came out. home: where they start the match.
export function walkIn(t, home) {
  if (t < 2.4) return { x: 0, y: RAMP_Y, z: mix(STAGE_Z, FOOT_Z, t / 2.4), yaw: 0, walking: true, taunt: false };
  if (t < 3) {
    const k = (t - 2.4) / 0.6;        // hop up and over the ropes
    return { x: 0, y: mix(RAMP_Y, 0, k) + Math.sin(k * Math.PI) * 1.9, z: mix(FOOT_Z, INSIDE_Z, k), yaw: 0, walking: false, taunt: false };
  }
  if (t < 3.8) {
    const k = (t - 3) / 0.8;
    return { x: mix(0, home.x, k), y: 0, z: mix(INSIDE_Z, home.z, k), yaw: Math.atan2(home.x, home.z - INSIDE_Z), walking: true, taunt: false };
  }
  return { x: home.x, y: 0, z: home.z, yaw: 0, walking: false, taunt: true };
}
