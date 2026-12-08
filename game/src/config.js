// All tuning numbers, colours and layout constants for Harbor Kickoff in one place.
// The logical playfield is a fixed 1280x720 area; the renderer scales it to the window,
// so no rule depends on the screen size. The pitch rectangle sits inside it, with a
// crowd strip above the top touchline and the scoreboard bar over that.

export const FIELD = { width: 1280, height: 720 };

/** The pitch rectangle (inside the white lines), in logical pixels. */
export const PITCH = { x: 92, y: 128, width: 1096, height: 512 };
PITCH.right = PITCH.x + PITCH.width;
PITCH.bottom = PITCH.y + PITCH.height;
PITCH.cx = PITCH.x + PITCH.width / 2;
PITCH.cy = PITCH.y + PITCH.height / 2;

/** Goal mouths: centred on each goal line, this tall, nets this deep behind the line. */
export const GOAL = { mouth: 148, depth: 30, postRadius: 5 };

/** Marking sizes: centre circle radius, penalty box, six-yard box, penalty spot offset. */
export const MARKINGS = {
  circle: 84,
  boxDepth: 148,
  boxHeight: 300,
  sixDepth: 58,
  sixHeight: 168,
  spot: 104,
  cornerArc: 14,
};

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** Match shape: two halves of this many seconds of playing time each. */
export const MATCH = { halfSeconds: 60, halves: 2, celebrationSeconds: 3.2, halfTimeSeconds: 3.5, setPieceSeconds: 0.9 };

export const PLAYER = {
  radius: 13,
  walkSpeed: 168,
  sprintSpeed: 262,
  aiSpeed: 158,
  aiSprintSpeed: 238,
  keeperSpeed: 235,
  turnRate: 14,
  tackleReach: 30,
  tackleCooldown: 0.65,
  tackleLunge: 0.22,
  kickReach: 26,
};

/** Stamina: sprinting drains it, easing off restores it; a tired player is slower. */
export const STAMINA = {
  max: 100,
  sprintDrain: 26,
  recover: 15,
  recoverIdle: 24,
  tiredBelow: 30,
  tiredSpeedFactor: 0.72,
  exhaustedBelow: 6,
  exhaustedSpeedFactor: 0.55,
};

export const BALL = {
  radius: 8,
  friction: 0.55,
  stopSpeed: 14,
  passSpeed: 430,
  shotMinSpeed: 430,
  shotMaxSpeed: 860,
  dribbleOffset: 17,
  dribbleSprintOffset: 23,
  keeperCatchSpeed: 520,
  keeperParrySpeed: 640,
  postBounce: 0.72,
  riseScale: 0.55,
  riseDecay: 1.6,
  // Curl shots: lateral acceleration (px/s^2) at full curl, how fast that
  // bend decays in flight, and how far the strike starts inside the aim
  // point so the bend carries the ball back onto the target corner.
  curveAccel: 560,
  curveDecay: 1.15,
  curveAimComp: 0.14,
  throughPassSpeed: 545,
};

/** Team identities: the player's Harbor Blues against the AI's Ember Reds. */
export const TEAMS = [
  { id: 0, name: 'Harbor Blues', short: 'HBR', shirt: '#2563eb', shirtDark: '#1d4ed8', shorts: '#eff6ff', keeper: '#facc15' },
  { id: 1, name: 'Ember Reds', short: 'EMB', shirt: '#dc2626', shirtDark: '#991b1b', shorts: '#fef2f2', keeper: '#22c55e' },
];

/**
 * Home formation per team, as fractions of the pitch from the team's own goal line
 * (x: 0 = own goal, 1 = far goal; y: 0 = top touchline). Role order: GK, DF, DF, MF, FW.
 */
export const FORMATION = [
  { role: 'GK', x: 0.035, y: 0.5, number: 1 },
  { role: 'DF', x: 0.2, y: 0.28, number: 4 },
  { role: 'DF', x: 0.2, y: 0.72, number: 5 },
  { role: 'MF', x: 0.4, y: 0.5, number: 8 },
  { role: 'FW', x: 0.58, y: 0.5, number: 9 },
];

export const PALETTE = {
  backdrop: '#0b1220',
  grassLight: '#3f9e4d',
  grassDark: '#379145',
  grassEdge: '#2c7a38',
  line: 'rgba(255,255,255,0.92)',
  net: 'rgba(255,255,255,0.55)',
  post: '#f8fafc',
  hudBar: '#0f172a',
  hudPanel: '#1e293b',
  text: '#f8fafc',
  muted: '#94a3b8',
  accent: '#facc15',
  crowdBack: '#17233a',
  shadow: 'rgba(0,0,0,0.28)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Crowd strip geometry: rows of little supporters above the top touchline. */
export const CROWD = { y: 58, height: 58, rows: 3, spacing: 17 };
