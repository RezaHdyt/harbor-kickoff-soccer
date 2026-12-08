// Coordinated team pressing: the defending side does not just chase the ball.
// The nearest (and freshest) outfield player presses the carrier, the second
// contains goal-side to block the forward passing lane, the rest tight-mark an
// opponent goal-side or hold a zonal spot shifted toward the ball. With a loose
// ball the nearest player chases it and the second supports behind the play.
// coordinatePressing() assigns the roles once per step; applyPressingRole()
// turns one player's role into a movement intent the world then executes
// (stamina and speed live in world.js, so pressing sprints tire AI legs too).

import { FORMATION, PITCH, PLAYER } from '../config.js';

export const PRESS_ROLE_PRESS = 'press';
export const PRESS_ROLE_CONTAIN = 'contain';
export const PRESS_ROLE_MARK = 'mark';
export const PRESS_ROLE_ZONE = 'zone';
export const PRESS_ROLE_CHASE = 'chase';

/** Effective pressing distance: a tired player yields the press to a fresher mate. */
function pressCost(player, point, ctx) {
  const tiredPenalty = (100 - player.stamina) * 0.9;
  return ctx.distanceBetween(player, point) + tiredPenalty;
}

/**
 * Assign pressing roles for `team` against the current ball situation.
 * Returns a Map from player to role name, and stamps player.pressRole so the
 * renderer can show who is pressing and who is containing.
 */
export function coordinatePressing(ctx, team) {
  const { state } = ctx;
  const ball = state.ball;
  const roles = new Map();
  const outfield = state.players.filter((p) => p.team === team && p.role !== 'GK');
  for (const player of outfield) player.pressRole = PRESS_ROLE_ZONE;
  if (outfield.length === 0) return roles;

  const byPressCost = [...outfield].sort((a, b) => pressCost(a, ball, ctx) - pressCost(b, ball, ctx));
  const presser = byPressCost[0];
  const container = byPressCost[1];

  if (!ball.owner) {
    // Loose ball: nearest chases it, second supports goal-side, rest hold shape.
    presser.pressRole = PRESS_ROLE_CHASE;
    roles.set(presser, PRESS_ROLE_CHASE);
    if (container) {
      container.pressRole = PRESS_ROLE_CONTAIN;
      roles.set(container, PRESS_ROLE_CONTAIN);
    }
  } else if (ball.owner.team !== team) {
    presser.pressRole = PRESS_ROLE_PRESS;
    roles.set(presser, PRESS_ROLE_PRESS);
    if (container) {
      container.pressRole = PRESS_ROLE_CONTAIN;
      roles.set(container, PRESS_ROLE_CONTAIN);
    }
  } else {
    return roles; // own team has the ball: teammates.js owns these players
  }

  // Everyone else: defenders tight-mark the nearest unclaimed opponent,
  // midfielders/forwards hold a zone shifted toward the ball.
  const claimedMarks = new Set();
  const opponents = state.players.filter((p) => p.team !== team && p.role !== 'GK');
  for (const player of outfield) {
    if (roles.has(player)) continue;
    if (player.role === 'DF') {
      let bestMark = null;
      let bestDist = Infinity;
      for (const opponent of opponents) {
        if (claimedMarks.has(opponent)) continue;
        const dist = ctx.distanceBetween(player, opponent);
        if (dist < bestDist) {
          bestDist = dist;
          bestMark = opponent;
        }
      }
      if (bestMark) {
        claimedMarks.add(bestMark);
        player.markTarget = bestMark;
        player.pressRole = PRESS_ROLE_MARK;
        roles.set(player, PRESS_ROLE_MARK);
        continue;
      }
    }
    player.markTarget = null;
    player.pressRole = PRESS_ROLE_ZONE;
    roles.set(player, PRESS_ROLE_ZONE);
  }
  return roles;
}

/** The point goal-side of `point`, `distance` px toward the goal `team` defends. */
function goalSidePoint(ctx, team, point, distance) {
  const goalX = ctx.defendingGoalX(ctx.state.attackDir[team]);
  const dx = goalX - point.x;
  const dy = PITCH.cy - point.y;
  const dist = Math.max(1, Math.hypot(dx, dy));
  return { x: point.x + (dx / dist) * distance, y: point.y + (dy / dist) * distance };
}

/**
 * The containment spot: goal-side of the carrier, shifted toward the carrier's
 * most dangerous forward passing option so the lane to that runner is blocked.
 */
export function containPosition(ctx, team) {
  const { state } = ctx;
  const ball = state.ball;
  const carrier = ball.owner ?? ball;
  const base = goalSidePoint(ctx, team, carrier, 64);
  if (!ball.owner) return base;
  // The forward pass the carrier most wants: the teammate furthest upfield.
  const attackDir = state.attackDir[ball.owner.team];
  let danger = null;
  let dangerScore = -Infinity;
  for (const mate of state.players) {
    if (mate.team !== ball.owner.team || mate === ball.owner || mate.role === 'GK') continue;
    const score = mate.x * attackDir + (mate.makingRun ? 90 : 0);
    if (score > dangerScore) {
      dangerScore = score;
      danger = mate;
    }
  }
  if (!danger) return base;
  // Stand on the carrier-to-runner lane, a third of the way along it, pulled
  // slightly goal-side so the carrier cannot simply run past either.
  const laneX = carrier.x + (danger.x - carrier.x) * 0.34;
  const laneY = carrier.y + (danger.y - carrier.y) * 0.34;
  return { x: (laneX + base.x) / 2, y: (laneY + base.y) / 2 };
}

/** Tight-marking spot: goal-side of the marked opponent, close enough to step in. */
export function markingPosition(ctx, player) {
  const mark = player.markTarget;
  if (!mark) return null;
  return goalSidePoint(ctx, player.team, mark, 20);
}

/** Zonal spot: formation home shifted toward the ball, never past halfway by much. */
export function zonalPosition(ctx, player) {
  const { state } = ctx;
  const slot = FORMATION[state.players.indexOf(player) % 5];
  const home = ctx.homePosition(player.team, slot);
  const goalX = ctx.defendingGoalX(state.attackDir[player.team]);
  let x = home.x + (state.ball.x - PITCH.cx) * 0.22;
  const y = home.y + (state.ball.y - PITCH.cy) * 0.22;
  x = ctx.clamp(x, Math.min(goalX, PITCH.cx) - 40, Math.max(goalX, PITCH.cx) + 40);
  return { x, y };
}

/**
 * Turn one player's pressing role into a movement intent { targetX, targetY,
 * sprinting }. The presser and container lunge into a tackle when in reach.
 * Sprinting is requested only while the legs allow it — world.js still applies
 * the stamina speed factor, so a spent presser visibly slows down.
 */
export function applyPressingRole(ctx, player, role, dt, events) {
  const { state } = ctx;
  const ball = state.ball;
  const carrier = ball.owner;
  let target;
  let sprinting = false;
  if (role === PRESS_ROLE_PRESS && carrier) {
    target = { x: carrier.x, y: carrier.y };
    sprinting = ctx.distanceBetween(player, carrier) > 70 && player.stamina > 12;
    if (ctx.distanceBetween(player, carrier) < PLAYER.tackleReach + 6) ctx.attemptTackle(player, events);
  } else if (role === PRESS_ROLE_CHASE) {
    target = { x: ball.x, y: ball.y };
    sprinting = ctx.distanceBetween(player, ball) > 90 && player.stamina > 12;
  } else if (role === PRESS_ROLE_CONTAIN) {
    target = containPosition(ctx, player.team);
    sprinting = ctx.distanceBetween(player, target) > 120 && player.stamina > 12;
    if (carrier && ctx.distanceBetween(player, carrier) < PLAYER.tackleReach + 4) ctx.attemptTackle(player, events);
  } else if (role === PRESS_ROLE_MARK) {
    target = markingPosition(ctx, player) ?? zonalPosition(ctx, player);
    sprinting = ctx.distanceBetween(player, target) > 140 && player.stamina > 12;
  } else {
    target = zonalPosition(ctx, player);
  }
  return {
    targetX: ctx.clamp(target.x, PITCH.x + 8, PITCH.right - 8),
    targetY: ctx.clamp(target.y, PITCH.y + 8, PITCH.bottom - 8),
    sprinting,
  };
}
