// Goalkeeper intelligence, one job per function: positionKeeper tracks the
// ball along the goal mouth and steps out when the carrier closes in,
// updateKeeperDive reads a shot (including its curl) and commits the dive,
// keeperTouchBall catches a tame shot or parries a fierce one, and
// distributeFromKeeper rolls the ball out to a teammate after a hold.
// updateKeeper() runs the whole routine for one step.

import { BALL, GOAL, PITCH, PLAYER } from '../config.js';
import { randomRange } from '../random.js';

/** Where the ball will cross the keeper's goal line, curl included. */
export function predictShotCrossing(ctx, keeper) {
  const ball = ctx.state.ball;
  const goalX = ctx.defendingGoalX(ctx.state.attackDir[keeper.team]);
  const timeToLine = Math.abs((goalX - ball.x) / ball.vx);
  // Curl bends the flight sideways with a decaying lateral force; integrate
  // that decay so the dive read follows the bend instead of the straight line.
  const speed = Math.max(1, Math.hypot(ball.vx, ball.vy));
  const perpY = ball.vx / speed;
  const decay = BALL.curveDecay;
  const bendIntegral = (timeToLine / decay) - ((1 - Math.exp(-decay * timeToLine)) / (decay * decay));
  const bendY = perpY * (ball.curve ?? 0) * BALL.curveAccel * bendIntegral;
  return { y: ball.y + ball.vy * timeToLine + bendY, timeToLine };
}

/** True when a free ball is travelling at this keeper's goal fast enough to dive at. */
export function shotIsComingAtGoal(ctx, keeper) {
  const ball = ctx.state.ball;
  const attackDir = ctx.state.attackDir[keeper.team];
  return !ball.owner
    && Math.sign(ball.vx) === -attackDir
    && Math.abs(ball.vx) > 120
    && Math.abs(ball.x - ctx.defendingGoalX(attackDir)) < 180;
}

/**
 * Read the shot and commit: the dive target is locked briefly (a fresh read
 * every step would teleport the keeper), re-read sooner at close range where
 * the true line — bend included — is clear. Returns the dive movement intent,
 * or null when the shot is not threatening the mouth.
 */
export function updateKeeperDive(ctx, keeper, dt) {
  const { state } = ctx;
  const ball = state.ball;
  const attackDir = state.attackDir[keeper.team];
  const goalX = ctx.defendingGoalX(attackDir);
  const mouthHalf = GOAL.mouth / 2 + 26;
  const distToLine = Math.abs(ball.x - goalX);
  const closeRange = distToLine < 120;
  keeper.diveLockTimer = Math.max(0, (keeper.diveLockTimer ?? 0) - dt);
  if (keeper.diveLockTimer <= 0) {
    const crossing = predictShotCrossing(ctx, keeper);
    const shotSpeed = Math.hypot(ball.vx, ball.vy);
    // Close-range tuning: inside 120px of the line the keeper re-reads sooner
    // (0.18s lock instead of 0.55s) with a smaller placement error and a
    // slightly faster dive, because at that distance the shot's true line is
    // clear and corner shots were beating a stale first read. The dive speed
    // stays capped well below ball speed, so a well-placed, well-struck corner
    // from a central keeper position still scores — placement still wins.
    const errorScale = closeRange ? 0.45 : 1;
    const readingError = Math.sin(ball.x * 0.045 + ball.y * 0.02) * ctx.clamp((shotSpeed - 380) / 20, 0, 30) * errorScale;
    keeper.diveTargetY = crossing.y + readingError;
    keeper.diveLockTimer = closeRange ? 0.18 : 0.55;
  }
  if (Math.abs(keeper.diveTargetY - PITCH.cy) >= GOAL.mouth / 2 + 30) return null;
  keeper.diveTimer = 0.35;
  keeper.stamina = Math.max(0, keeper.stamina - 3 * dt * 10);
  return {
    targetX: goalX + attackDir * 10,
    targetY: ctx.clamp(keeper.diveTargetY, PITCH.cy - mouthHalf - 24, PITCH.cy + mouthHalf + 24),
    speed: PLAYER.keeperSpeed * (closeRange ? 1.55 : 1.35),
  };
}

/** Base positioning: shadow the ball across the mouth, step out at a close carrier. */
export function positionKeeper(ctx, keeper) {
  const { state } = ctx;
  const ball = state.ball;
  const attackDir = state.attackDir[keeper.team];
  const goalX = ctx.defendingGoalX(attackDir);
  const mouthHalf = GOAL.mouth / 2 + 26;
  let targetX = goalX + attackDir * 20;
  let targetY = ctx.clamp(PITCH.cy + (ball.y - PITCH.cy) * 0.66, PITCH.cy - mouthHalf, PITCH.cy + mouthHalf);
  if (ball.owner && ball.owner.team !== keeper.team && ctx.distanceBetween(keeper, ball) < 150) {
    targetX = goalX + attackDir * 52;
    targetY = ctx.clamp(ball.y, PITCH.cy - mouthHalf, PITCH.cy + mouthHalf);
  }
  return { targetX, targetY, speed: PLAYER.keeperSpeed };
}

/** After a catch, hold briefly, then roll the ball out to the midfielder or forward. */
export function distributeFromKeeper(ctx, keeper, dt, events) {
  const { state } = ctx;
  const ball = state.ball;
  const attackDir = state.attackDir[keeper.team];
  keeper.keeperHoldTimer += dt;
  ball.x = keeper.x + attackDir * 16;
  ball.y = keeper.y;
  if (keeper.keeperHoldTimer > 0.75 && state.phase === ctx.PHASE_PLAY) {
    keeper.keeperHoldTimer = 0;
    const target = ctx.random() < 0.5 ? ctx.playerAt(keeper.team, 3) : ctx.playerAt(keeper.team, 4);
    ball.passTarget = target;
    ball.shotBy = -1;
    state.stats.passes[keeper.team] += 1;
    ctx.kickBall(keeper, target.x, target.y, BALL.passSpeed * 1.05, 0.12, events);
  }
}

/** Keeper contact with a free ball: catch a tame one, parry a fierce one away. */
export function keeperTouchBall(ctx, keeper, events) {
  const { state } = ctx;
  const ball = state.ball;
  const speed = Math.hypot(ball.vx, ball.vy);
  const attackDir = state.attackDir[keeper.team];
  if (speed <= BALL.keeperCatchSpeed) {
    ball.owner = keeper;
    ball.lastTouch = keeper.team;
    ball.vx = 0;
    ball.vy = 0;
    ball.curve = 0;
    ball.shotBy = -1;
    ball.passTarget = null;
    keeper.keeperHoldTimer = 0;
    events.value |= ctx.EVENT_SAVE;
    state.crowdExcite = Math.max(state.crowdExcite, 0.4);
  } else {
    const away = ball.y < keeper.y ? -1 : 1;
    const weakParry = ctx.random() < 0.3;
    ball.vx = attackDir * (weakParry ? randomRange(ctx.random, 110, 190) : randomRange(ctx.random, 260, 380));
    ball.vy = away * randomRange(ctx.random, 140, 320);
    ball.curve = 0;
    ball.lastTouch = keeper.team;
    ball.shotBy = -1;
    ball.rise = 0.15;
    events.value |= ctx.EVENT_SAVE;
    state.crowdExcite = Math.max(state.crowdExcite, 0.6);
  }
}

/** One keeper step: dive at a shot, otherwise hold position; distribute when holding. */
export function updateKeeper(ctx, keeper, dt, events) {
  const { state } = ctx;
  keeper.diveTimer = Math.max(0, keeper.diveTimer - dt);
  let intent = null;
  if (shotIsComingAtGoal(ctx, keeper)) intent = updateKeeperDive(ctx, keeper, dt);
  if (!intent) intent = positionKeeper(ctx, keeper);
  ctx.movePlayerToward(keeper, intent.targetX, intent.targetY, intent.speed, dt);
  if (state.ball.owner === keeper) distributeFromKeeper(ctx, keeper, dt, events);
  else keeper.keeperHoldTimer = 0;
}
