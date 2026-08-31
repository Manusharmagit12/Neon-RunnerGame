/** Core tuning + visual theme for NEON RUSH. All world units are "meters-ish". */

export const LANE_W = 2.45;
export const LANES = [-LANE_W, 0, LANE_W];

export const CAM_BACK = 6.2; // camera sits this far behind the player
export const CAM_H = 3.45; // camera height
export const CAM_LOOK = 0.35; // horizon offset bias

export const VIEW_DIST = 235;
export const FOG_START = 55;

export const PLAYER_HALF_W = 0.42;
export const PLAYER_H = 1.78;
export const SLIDE_H = 0.72;
export const PLAYER_HALF_D = 0.42;

export const GRAVITY = -52;
export const JUMP_V = 15.4;
export const FAST_FALL = 2.35; // extra gravity multiplier while holding down in air

export const BASE_SPEED = 25;
export const MAX_SPEED = 63;
export const SPEED_RAMP = 0.55; // m/s gained per second

export const LANE_LERP = 13.5; // lateral smoothing
export const SLIDE_TIME = 0.62;

export const COIN_VALUE = 22;
export const NEAR_MISS_VALUE = 60;
export const COMBO_WINDOW = 2.6;

export const START_DURATION = 2.2; // seconds of "get ready" roll-in

export const MAGNET_TIME = 8.5;
export const BOOST_TIME = 4.2;
export const SHIELD_TIME = 12;

/* ---------------- palette ---------------- */
export const C = {
  skyTop: "#07041a",
  skyMid: "#26094a",
  skyLow: "#6b1a5e",
  haze: "#3a1060",
  sun: "#ff5f9e",
  sunCore: "#ffd0e4",
  road: "#160f33",
  roadEdge: "#0d0925",
  stripe: "#3d2a75",
  stripeLit: "#22e0ff",
  tie: "#241a4d",
  rail: "#7de3ff",
  building: "#1a1140",
  buildingDark: "#120b2e",
  winA: "#ff2e88",
  winB: "#22e0ff",
  trainBody: "#1b6fa8",
  trainBody2: "#0d3f66",
  trainStripe: "#22e0ff",
  trainNose: "#ff2e88",
  barrier: "#ff9f1c",
  barrierDark: "#7a2f05",
  overhead: "#ff2e88",
  overheadDark: "#5c0f36",
  coin: "#ffd23f",
  coinHot: "#fff6c9",
  player: "#7df9ff",
  playerDark: "#1c7fa8",
  scarf: "#ff2e88",
  shield: "#8b5cf6",
  boost: "#ffb03a",
  danger: "#ff3b5c",
} as const;

/** rgb triplets for cheap color mixing (fog, hits, etc.) */
export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function rgbStr(c: [number, number, number], a = 1): string {
  return a >= 1
    ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
    : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a.toFixed(3)})`;
}
