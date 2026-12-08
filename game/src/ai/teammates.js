// Attacking teammate intelligence: when a team has the ball, its off-ball
// players find space and make forward runs instead of standing in formation.
// makeForwardRuns() plans the runs once per step and stamps each runner with
// makingRun + runTarget (the renderer draws the run arrows and the through-
// ball lane from those stamps, and world.js leads through passes into the
// run). updateAiCarrier() is the AI dribbler: slip pressure, play the runner
// in with a through ball, or bend a shot around the keeper.

import { FORMATION, GOAL, PITCH } from '../config.js';
import { randomRange } from '../random.js';

/** How open a player is: distance to the nearest opponent, capped. */
function opennessOf(ctx, player) {
  const foe = ctx.nearestOpponentTo(player);
  return foe ? Math.min(ctx.distanceBetween(player, foe), 200) : 200;
}

/**
 * Plan this step's forward runs for the team in possession. The forward runs
 * beyond the ball toward goal, the midfielder offers a diagonal run into the
 * far channel, defenders hold a supporting shape. A run only counts while the
 * runner is moving into genuinely open space ahead of the ball.
 */
export function makeForwardRuns(ctx, team) {
  const { state } = ctx;
  const ball = state.ball;
  const attackDir = state.attackDir[team];
  for (const player of state.players) {
    if (player.team !== team || player.role === 'GK' || player === ball.owner) continue;
    player.makingRun = false;
    player.runTarget = null;
    if (player.role === 'FW') {
      const runY = PITCH.cy + (ball.y < PITCH.cy ? 95 : -95);
      player.runTarget = {
        x: ctx.clamp(ball.x + attackDir * 190, PITCH.x + 40, PITCH.right - 40),
        y: ctx.clamp(runY, PITCH.y + 50, PITCH.bottom - 50),
      };
      player.makingRun = opennessOf(ctx, player) > 55 && player.stamina > 15;
    } else if (player.role === 'MF') {
      const channelY = ball.y < PITCH.cy ? PITCH.y + 95 : PITCH.bottom - 95;
      player.runTarget = {
        x: ctx.clamp(ball.x + attackDir * 150, PITCH.x + 40, PITCH.right - 40),
        y: channelY,
      };
      // The midfielder runs only when the forward is not already the outlet,
      // so the carrier always has two different angles, not two stacked runs.
      const forward = ctx.playerAt(team, 4);
      player.makingRun = forward === ball.owner || opennessOf(ctx, player) > 85;
      player.makingRun = player.makingRun && player.stamina > 15;
    }
  }
}

/** Movement intent for an off-ball teammate of the carrier: run, support, or hold. */
export function teammateRunIntent(ctx, player) {
  const { state } = ctx;
  const ball = state.ball;
  const slot = FORMATION[state.players.indexOf(player) % 5];
  const home = ctx.homePosition(player.team, slot);
  const attackDir = state.attackDir[player.team];
  if (player.makingRun && player.runTarget) {
    return {
      targetX: player.runTarget.x,
      targetY: player.runTarget.y,
      sprinting: ctx.distanceBetween(player, player.runTarget) > 60,
    };
  }
  if (player.role === 'MF') {
    return {
      targetX: home.x + (ball.x - PITCH.cx) * 0.3 + attackDir * 40,
      targetY: home.y + (ball.y - PITCH.cy) * 0.3,
      sprinting: false,
    };
  }
  return {
    targetX: home.x + (ball.x - PITCH.cx) * 0.16,
    targetY: home.y + (ball.y - PITCH.cy) * 0.16,
    sprinting: false,
  };
}

/** The best runner to play in: making a run, ahead of the ball, and open. */
export function bestThroughBallRunner(ctx, carrier) {
  const { state } = ctx;
  const attackDir = state.attackDir[carrier.team];
  let best = null;
  let bestScore = -Infinity;
  for (const mate of state.players) {
    if (mate.team !== carrier.team || mate === carrier || mate.role === 'GK') continue;
    if (!mate.makingRun || !mate.runTarget) continue;
    const ahead = (mate.runTarget.x - carrier.x) * attackDir;
    if (ahead < 30) continue;
    const score = ahead + opennessOf(ctx, mate) * 0.8 - ctx.distanceBetween(carrier, mate) * 0.25;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/** AI ball carrier: dribble at goal, slip past pressure, play the runner in, or shoot. */
export function updateAiCarrier(ctx, player, dt, events) {
  const { state } = ctx;
  const ball = state.ball;
  const attackDir = state.attackDir[player.team];
  const goal = ctx.attackingGoalPoint(attackDir);
  const nearestFoe = ctx.nearestOpponentTo(player);
  const foeDist = nearestFoe ? ctx.distanceBetween(player, nearestFoe) : 999;
  const goalDist = ctx.distanceBetween(player, goal);
  player.decisionTimer -= dt;
  if (player.decisionTimer <= 0) {
    player.decisionTimer = randomRange(ctx.random, 0.3, 0.55);
    const keeper = ctx.playerAt(1 - player.team, 0);
    if (goalDist < 272 && Math.abs(player.y - PITCH.cy) < 175 && ctx.random() < 0.78) {
      const cornerY = keeper.y > PITCH.cy ? PITCH.cy - GOAL.mouth / 2 + 20 : PITCH.cy + GOAL.mouth / 2 - 20;
      // Bend the shot away from the keeper: start it inside, curl it out to the corner.
      const curl = (cornerY < PITCH.cy ? -1 : 1) * attackDir * randomRange(ctx.random, 0.35, 0.65);
      ctx.shootBall(player, goal.x, cornerY + randomRange(ctx.random, -30, 30), ctx.clamp(0.5 + (272 - goalDist) / 520, 0.45, 0.95), events, curl);
      return null;
    }
    const runner = bestThroughBallRunner(ctx, player);
    if (runner && foeDist < 85 && ctx.random() < 0.7) {
      ctx.throughBall(player, runner.runTarget.x, runner.runTarget.y, events);
      return null;
    }
    if (foeDist < 56 && ctx.random() < 0.65) {
      ctx.passBall(player, goal.x, player.y + randomRange(ctx.random, -120, 120), events);
      return null;
    }
    if (foeDist < 40 && ctx.random() < 0.4) {
      ctx.passBall(player, player.x + attackDir * 120, player.y + (player.y < PITCH.cy ? 140 : -140), events);
      return null;
    }
  }
  let targetX = goal.x;
  let targetY = ctx.clamp(player.y + (PITCH.cy - player.y) * 0.25, PITCH.y + 60, PITCH.bottom - 60);
  if (nearestFoe && foeDist < 95) {
    const awayY = player.y + (player.y < nearestFoe.y ? -70 : 70);
    targetY = ctx.clamp(awayY, PITCH.y + 40, PITCH.bottom - 40);
    targetX = player.x + attackDir * 90;
  }
  const sprinting = foeDist > 70 && goalDist > 180 && player.stamina > 12;
  return { targetX, targetY, sprinting, dribble: true };
}
