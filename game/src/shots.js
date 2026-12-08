// The screenshot scenes behind ?shot=kickoff|attack|goal|fulltime, plus the simple
// autopilot the headless playtest uses to prove a match runs to full time. Each
// scene stages the real world into a named moment — formation kickoff, a Harbor
// attack at the Ember box, the goal celebration, the full-time stats — then freezes
// it so the same seed always gives the same frame.

import { GOAL, PITCH, STEP } from './config.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_PLAY } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';

/** Place a player at an exact spot with a facing, for staging. */
function placePlayer(player, x, y, dir) {
  player.x = x;
  player.y = y;
  player.vx = 0;
  player.vy = 0;
  player.dir = dir;
}

function placeBall(world, x, y, owner) {
  const ball = world.state.ball;
  ball.x = x;
  ball.y = y;
  ball.vx = 0;
  ball.vy = 0;
  ball.owner = owner;
  ball.rise = 0;
  ball.passTarget = null;
  ball.shotBy = -1;
}

/** Scene 1 (the cover): first-half kickoff, full pitch, both teams in formation, 0-0, 00:00. */
function stageKickoffScene(world) {
  world.resetMatch();
  const state = world.state;
  state.clock = 0;
  state.score = [0, 0];
  state.bannerTimer = 0;
  state.bannerText = '';
  const taker = world.playerAt(0, 4);
  state.activeIndex = state.players.indexOf(taker);
  state.aimX = PITCH.cx + 210;
  state.aimY = PITCH.cy - 70;
  // Slight stamina spread so every player's bar reads clearly in the cover shot.
  const staminaSpread = [100, 88, 94, 84, 96, 100, 90, 86, 92, 98];
  state.players.forEach((player, index) => {
    player.stamina = staminaSpread[index];
  });
  state.frozen = true;
  return { screen: SCREEN_PLAY };
}

/**
 * Scene 2: Harbor Blues attacking the Ember box — the coordinated press on
 * show (two Reds press the carrier, a third contains goal-side), a Blue
 * midfielder sprinting into a forward run with its run arrow and through-ball
 * lane, and a charged curl shot bending toward the top corner.
 */
function stageAttackScene(world) {
  world.resetMatch();
  const state = world.state;
  state.clock = 37;
  state.score = [1, 0];
  state.bannerTimer = 0;
  state.bannerText = '';
  const carrier = world.playerAt(0, 4);
  placePlayer(carrier, PITCH.right - 355, PITCH.cy + 62, 0.15);
  carrier.stamina = 68;
  // Blue midfielder mid forward-run into the far channel (arrow + lane target).
  const runner = world.playerAt(0, 3);
  placePlayer(runner, PITCH.right - 445, PITCH.cy - 105, 0.25);
  runner.stamina = 82;
  runner.makingRun = true;
  runner.runTarget = { x: PITCH.right - 215, y: PITCH.cy - 155 };
  placePlayer(world.playerAt(0, 1), PITCH.cx - 120, PITCH.cy - 150, 0);
  world.playerAt(0, 1).stamina = 91;
  placePlayer(world.playerAt(0, 2), PITCH.cx - 140, PITCH.cy + 150, 0);
  world.playerAt(0, 2).stamina = 47;
  placePlayer(world.playerAt(0, 0), PITCH.x + 24, PITCH.cy - 10, 0);
  placePlayer(world.playerAt(1, 0), PITCH.right - 16, PITCH.cy + 26, Math.PI);
  // Coordinated press: two Reds close on the carrier from either side...
  const presserA = world.playerAt(1, 3);
  placePlayer(presserA, carrier.x + 48, carrier.y - 34, Math.PI + 0.5);
  presserA.stamina = 58;
  presserA.pressRole = 'press';
  const presserB = world.playerAt(1, 2);
  placePlayer(presserB, carrier.x - 38, carrier.y + 48, -0.7);
  presserB.stamina = 71;
  presserB.pressRole = 'press';
  // ...while the third Red contains goal-side, blocking the lane to goal.
  const container = world.playerAt(1, 1);
  placePlayer(container, carrier.x + 118, PITCH.cy - 2, Math.PI - 0.15);
  container.stamina = 84;
  container.pressRole = 'contain';
  placePlayer(world.playerAt(1, 4), PITCH.cx + 90, PITCH.cy - 40, Math.PI);
  world.playerAt(1, 4).stamina = 63;
  placeBall(world, carrier.x + 18, carrier.y + 3, carrier);
  state.ball.lastTouch = 0;
  state.activeIndex = state.players.indexOf(carrier);
  state.aimX = PITCH.right - 6;
  state.aimY = PITCH.cy - GOAL.mouth / 2 + 20;
  state.charging = true;
  state.charge = 0.85;
  state.curl = -0.9; // bend up and around the keeper into the top corner
  state.stats.shots = [4, 2];
  state.stats.passes = [11, 8];
  state.stats.possession = [21, 16];
  state.frozen = true;
  return { screen: SCREEN_PLAY };
}

/** Scene 3: the goal moment — ball in the Ember net, GOAL banner, confetti, crowd on its feet. */
function stageGoalScene(world) {
  stageAttackScene(world);
  const state = world.state;
  state.frozen = false;
  state.charging = false;
  state.charge = 0;
  state.score = [2, 0];
  state.clock = 44;
  state.phase = PHASE_GOAL;
  state.phaseTimer = 2.4;
  state.crowdExcite = 1;
  const scorer = world.playerAt(0, 4);
  placePlayer(scorer, PITCH.right - 120, PITCH.cy - 30, 0);
  placePlayer(world.playerAt(0, 3), PITCH.right - 190, PITCH.cy + 60, -0.4);
  placePlayer(world.playerAt(1, 0), PITCH.right - 30, PITCH.cy + 58, Math.PI + 0.5);
  const ball = state.ball;
  ball.owner = null;
  ball.x = PITCH.right + GOAL.depth * 0.5;
  ball.y = PITCH.cy - GOAL.mouth / 2 + 26;
  ball.vx = 0;
  ball.vy = 0;
  ball.rise = 0.22;
  ball.lastTouch = 0;
  ball.shotBy = 0;
  world.spawnGoalConfetti(PITCH.right);
  for (let i = 0; i < 26; i += 1) world.step(STEP, { dx: 0, dy: 0, sprint: false, aimX: PITCH.cx, aimY: PITCH.cy, shootHeld: false }, 0);
  for (const player of state.players) {
    player.pressRole = '';
    player.makingRun = false;
    player.runTarget = null;
  }
  world.spawnGoalConfetti(PITCH.right);
  state.phaseTimer = 2.4;
  world.showBanner('GOAL!', 'Harbor Blues score — 2 : 0', 3);
  state.frozen = true;
  return { screen: SCREEN_PLAY };
}

/** Scene 4: full time — final score and the match statistics panel over the pitch. */
function stageFullTimeScene(world) {
  world.resetMatch();
  const state = world.state;
  state.half = 2;
  state.clock = 60;
  state.score = [2, 1];
  state.phase = PHASE_FULLTIME;
  state.attackDir = [-1, 1];
  world.setupKickoff(0);
  placePlayer(world.playerAt(0, 4), PITCH.cx - 60, PITCH.cy - 30, 0);
  placePlayer(world.playerAt(1, 4), PITCH.cx + 80, PITCH.cy + 40, Math.PI);
  placeBall(world, PITCH.cx, PITCH.cy, null);
  state.ball.lastTouch = 0;
  state.stats.shots = [7, 5];
  state.stats.shotsOnTarget = [4, 3];
  state.stats.passes = [23, 18];
  state.stats.tackles = [6, 5];
  state.stats.fouls = [2, 3];
  state.stats.possession = [66, 54];
  state.crowdExcite = 0.85;
  state.bannerTimer = 0;
  state.bannerText = '';
  state.frozen = true;
  return { screen: SCREEN_OVER };
}

/** Stage the named screenshot scene; unknown names fall back to the kickoff cover. */
export function stageShot(name, world) {
  if (name === 'attack') return stageAttackScene(world);
  if (name === 'goal') return stageGoalScene(world);
  if (name === 'fulltime') return stageFullTimeScene(world);
  return stageKickoffScene(world);
}

/**
 * A simple autopilot intent for the headless playtest (?auto=1): run at the ball,
 * pass forward under pressure, shoot in range, tackle when close. It proves the
 * full match loop — goals, restarts, half time, full time — without a human.
 */
export function autopilotIntent(state) {
  const active = state.players[state.activeIndex];
  const ball = state.ball;
  const goalX = state.attackDir[0] > 0 ? PITCH.right : PITCH.x;
  const intent = { dx: 0, dy: 0, sprint: false, aimX: goalX, aimY: PITCH.cy, shootHeld: false, curlDelta: 0, curlKey: 0 };
  const actions = { pass: false, shoot: false, tackle: false, through: false };
  if (!active || state.phase !== PHASE_PLAY) return { intent, actions };
  let nearestFoePlayer = null;
  let nearestFoe = Infinity;
  for (const player of state.players) {
    if (player.team !== 1 || player.role === 'GK') continue;
    const d = Math.hypot(player.x - active.x, player.y - active.y);
    if (d < nearestFoe) { nearestFoe = d; nearestFoePlayer = player; }
  }
  let target = ball.owner === active ? { x: goalX, y: PITCH.cy } : ball;
  if (ball.owner === active && nearestFoePlayer && nearestFoe < 110) {
    target = { x: active.x + (goalX - active.x) * 0.4, y: active.y + (active.y < nearestFoePlayer.y ? -90 : 90) };
  }
  const dx = target.x - active.x;
  const dy = target.y - active.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  intent.dx = dx / dist;
  intent.dy = dy / dist;
  intent.sprint = dist > 120 && active.stamina > 25;
  if (ball.owner === active) {
    const goalDist = Math.hypot(goalX - active.x, PITCH.cy - active.y);
    if ((goalDist < 282 || (goalDist < 345 && nearestFoe < 60)) && Math.abs(active.y - PITCH.cy) < 190) {
      const keeper = state.players[5];
      intent.aimY = PITCH.cy + (keeper.y > PITCH.cy ? -62 : 62);
      actions.shoot = true;
    } else if (nearestFoe < 70 && state.players.some((p) => p.team === 0 && p.makingRun)) {
      actions.through = true;
    } else if (nearestFoe < 46) {
      actions.pass = true;
    }
  } else if (!ball.owner || ball.owner.team === 1) {
    if (Math.hypot(ball.x - active.x, ball.y - active.y) < 34) actions.tackle = true;
  }
  return { intent, actions };
}
