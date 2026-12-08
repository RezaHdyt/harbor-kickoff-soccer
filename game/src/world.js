// The match simulation core: ball physics (including curl shots), stamina,
// restarts (kickoff, throw-in, corner, goal kick, free kick), the clock, the
// score and the human's controlled player. Team intelligence lives in ai/:
// pressing.js (coordinated press/contain/mark), keeper.js (positioning, dives,
// distribution) and teammates.js (forward runs, through balls, AI dribbling).
// Drawing lives in render.js; this file only moves numbers. step() returns
// event bits so main.js can play the matching sound.

import { BALL, FORMATION, GOAL, MARKINGS, MATCH, PITCH, PLAYER, STAMINA, STEP } from './config.js';
import { ACTION_PASS, ACTION_SHOOT_PRESS, ACTION_SHOOT_RELEASE, ACTION_SWITCH, ACTION_TACKLE, ACTION_THROUGH } from './input.js';
import { randomRange } from './random.js';
import { applyPressingRole, coordinatePressing } from './ai/pressing.js';
import { keeperTouchBall, updateKeeper } from './ai/keeper.js';
import { bestThroughBallRunner, makeForwardRuns, teammateRunIntent, updateAiCarrier } from './ai/teammates.js';

export const EVENT_KICK = 1;
export const EVENT_GOAL = 2;
export const EVENT_WHISTLE = 4;
export const EVENT_POST = 8;
export const EVENT_SAVE = 16;
export const EVENT_FULLTIME = 32;
export const EVENT_CROWD_GROAN = 64;

export const PHASE_PLAY = 'play';
export const PHASE_GOAL = 'goal';
export const PHASE_HALFTIME = 'halftime';
export const PHASE_FULLTIME = 'fulltime';
export const PHASE_SETPIECE = 'setpiece';

const CONFETTI_COLOURS = ['#facc15', '#2563eb', '#dc2626', '#f8fafc', '#22c55e', '#f472b6'];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function distanceBetween(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function angleDifference(a, b) {
  let diff = (a - b) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/** The x of the goal line `team` defends, given which way it attacks this half. */
function defendingGoalX(attackDir) {
  return attackDir > 0 ? PITCH.x : PITCH.right;
}

/** The goal-mouth centre a team attacks. */
function attackingGoalPoint(attackDir) {
  return { x: attackDir > 0 ? PITCH.right : PITCH.x, y: PITCH.cy };
}

export function createWorld(random) {
  const state = {
    phase: PHASE_PLAY,
    phaseTimer: 0,
    half: 1,
    clock: 0,
    score: [0, 0],
    attackDir: [1, -1],
    players: [],
    ball: { x: PITCH.cx, y: PITCH.cy, vx: 0, vy: 0, owner: null, lastTouch: 0, rise: 0, spin: 0, kickGrace: 0, passTarget: null, shotBy: -1, curve: 0 },
    activeIndex: 4,
    switchLock: 0,
    aimX: PITCH.right,
    aimY: PITCH.cy,
    charging: false,
    charge: 0,
    curl: 0,
    kickPower: 0.5,
    bannerText: '',
    bannerSub: '',
    bannerTimer: 0,
    crowdExcite: 0,
    confetti: [],
    frozen: false,
    stats: null,
  };

  function freshStats() {
    return {
      shots: [0, 0],
      shotsOnTarget: [0, 0],
      passes: [0, 0],
      tackles: [0, 0],
      fouls: [0, 0],
      possession: [0, 0],
    };
  }

  /** Home spot for a formation slot, mirrored by which goal the team defends. */
  function homePosition(team, slot) {
    const attackDir = state.attackDir[team];
    const defX = defendingGoalX(attackDir);
    return {
      x: defX + attackDir * slot.x * PITCH.width,
      y: PITCH.y + slot.y * PITCH.height,
    };
  }

  function buildPlayers() {
    state.players = [];
    for (let team = 0; team < 2; team += 1) {
      for (const slot of FORMATION) {
        const home = homePosition(team, slot);
        state.players.push({
          team,
          role: slot.role,
          number: slot.number,
          x: home.x,
          y: home.y,
          vx: 0,
          vy: 0,
          dir: team === 0 ? 0 : Math.PI,
          stamina: STAMINA.max,
          tackleCooldown: 0,
          lungeTimer: 0,
          lungeX: 0,
          lungeY: 0,
          keeperHoldTimer: 0,
          diveTimer: 0,
          diveTargetY: PITCH.cy,
          diveLockTimer: 0,
          makingRun: false,
          runTarget: null,
          pressRole: '',
          markTarget: null,
          decisionTimer: randomRange(random, 0.1, 0.5),
          celebratePhase: random() * Math.PI * 2,
        });
      }
    }
  }

  function playerAt(team, roleIndex) {
    return state.players[team * 5 + roleIndex];
  }

  function showBanner(text, sub, seconds) {
    state.bannerText = text;
    state.bannerSub = sub;
    state.bannerTimer = seconds;
  }

  /** Send everyone home, give the ball to the kickoff team's forward at the centre spot. */
  function setupKickoff(kickoffTeam) {
    for (let i = 0; i < state.players.length; i += 1) {
      const player = state.players[i];
      const home = homePosition(player.team, FORMATION[i % 5]);
      player.x = home.x;
      player.y = home.y;
      player.vx = 0;
      player.vy = 0;
      player.dir = state.attackDir[player.team] > 0 ? 0 : Math.PI;
      player.lungeTimer = 0;
    }
    for (const player of state.players) {
      if (player.team === kickoffTeam) continue;
      const ownSide = state.attackDir[player.team] > 0 ? PITCH.cx - 8 : PITCH.cx + 8;
      player.x = state.attackDir[player.team] > 0 ? Math.min(player.x, ownSide) : Math.max(player.x, ownSide);
      const dx = player.x - PITCH.cx;
      const dy = player.y - PITCH.cy;
      const dist = Math.hypot(dx, dy);
      if (dist < MARKINGS.circle + 22) {
        const push = (MARKINGS.circle + 22) / Math.max(1, dist);
        player.x = PITCH.cx + dx * push;
        player.y = PITCH.cy + dy * push;
        player.x = state.attackDir[player.team] > 0 ? Math.min(player.x, ownSide) : Math.max(player.x, ownSide);
      }
    }
    const taker = playerAt(kickoffTeam, 4);
    taker.x = PITCH.cx - state.attackDir[kickoffTeam] * 14;
    taker.y = PITCH.cy;
    taker.dir = state.attackDir[kickoffTeam] > 0 ? 0 : Math.PI;
    const ball = state.ball;
    ball.x = PITCH.cx;
    ball.y = PITCH.cy;
    ball.vx = 0;
    ball.vy = 0;
    ball.owner = taker;
    ball.lastTouch = kickoffTeam;
    ball.rise = 0;
    ball.curve = 0;
    ball.passTarget = null;
    ball.shotBy = -1;
    for (const player of state.players) {
      player.makingRun = false;
      player.runTarget = null;
      player.pressRole = '';
      player.markTarget = null;
    }
    state.activeIndex = state.players.indexOf(playerAt(0, 4));
    state.charging = false;
    state.charge = 0;
    state.curl = 0;
  }

  function resetMatch() {
    state.half = 1;
    state.clock = 0;
    state.score = [0, 0];
    state.attackDir = [1, -1];
    state.stats = freshStats();
    state.confetti = [];
    state.crowdExcite = 0;
    state.phase = PHASE_PLAY;
    state.phaseTimer = 0;
    buildPlayers();
    setupKickoff(0);
    showBanner('KICK OFF', 'Harbor Blues to kick off — first half', 2.2);
  }

  function spawnGoalConfetti(goalX) {
    for (let i = 0; i < 130; i += 1) {
      state.confetti.push({
        x: goalX + randomRange(random, -30, 30),
        y: PITCH.cy + randomRange(random, -80, 80),
        vx: randomRange(random, -160, 160),
        vy: randomRange(random, -260, -40),
        size: randomRange(random, 4, 8),
        colour: CONFETTI_COLOURS[Math.floor(random() * CONFETTI_COLOURS.length)],
        rotation: random() * Math.PI,
        spin: randomRange(random, -6, 6),
        life: randomRange(random, 1.6, 3.1),
      });
    }
  }

  function updateConfetti(dt) {
    for (let i = state.confetti.length - 1; i >= 0; i -= 1) {
      const piece = state.confetti[i];
      piece.life -= dt;
      if (piece.life <= 0) {
        state.confetti.splice(i, 1);
        continue;
      }
      piece.vy += 300 * dt;
      piece.vx *= 1 - 0.6 * dt;
      piece.x += piece.vx * dt;
      piece.y += piece.vy * dt;
      piece.rotation += piece.spin * dt;
    }
  }

  /** Stamina cost of sprinting and recovery while easing off; returns the speed factor. */
  function updateStamina(player, sprinting, moving, dt) {
    if (sprinting && moving) {
      player.stamina = Math.max(0, player.stamina - STAMINA.sprintDrain * dt);
    } else if (moving) {
      player.stamina = Math.min(STAMINA.max, player.stamina + STAMINA.recover * dt);
    } else {
      player.stamina = Math.min(STAMINA.max, player.stamina + STAMINA.recoverIdle * dt);
    }
    if (player.stamina <= STAMINA.exhaustedBelow) return STAMINA.exhaustedSpeedFactor;
    if (player.stamina <= STAMINA.tiredBelow) return STAMINA.tiredSpeedFactor;
    return 1;
  }

  function staminaSpeedFactor(player) {
    if (player.stamina <= STAMINA.exhaustedBelow) return STAMINA.exhaustedSpeedFactor;
    if (player.stamina <= STAMINA.tiredBelow) return STAMINA.tiredSpeedFactor;
    return 1;
  }

  /** Move a player toward a point at up to `speed`; returns true when close. */
  function movePlayerToward(player, targetX, targetY, speed, dt) {
    const dx = targetX - player.x;
    const dy = targetY - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 3) {
      player.vx = 0;
      player.vy = 0;
      return true;
    }
    const step = Math.min(dist, speed * dt);
    player.vx = (dx / dist) * speed;
    player.vy = (dy / dist) * speed;
    player.x += (dx / dist) * step;
    player.y += (dy / dist) * step;
    const wanted = Math.atan2(dy, dx);
    player.dir += angleDifference(wanted, player.dir) * Math.min(1, PLAYER.turnRate * dt);
    return dist < 10;
  }

  function keepPlayerOnPitch(player) {
    player.x = clamp(player.x, PITCH.x - 6, PITCH.right + 6);
    player.y = clamp(player.y, PITCH.y - 6, PITCH.bottom + 6);
  }

  function nearestPlayerTo(team, point, outfieldOnly) {
    let best = null;
    let bestDist = Infinity;
    for (const player of state.players) {
      if (player.team !== team) continue;
      if (outfieldOnly && player.role === 'GK') continue;
      const dist = distanceBetween(player, point);
      if (dist < bestDist) {
        bestDist = dist;
        best = player;
      }
    }
    return best;
  }

  function nearestOpponentTo(player) {
    return nearestPlayerTo(1 - player.team, player, true);
  }

  /** Kick the free ball toward a point; `rise` lifts a hard shot, `curve` bends it sideways. */
  function kickBall(owner, targetX, targetY, speed, rise, events, curve = 0) {
    const ball = state.ball;
    const dx = targetX - ball.x;
    const dy = targetY - ball.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    ball.vx = (dx / dist) * speed;
    ball.vy = (dy / dist) * speed;
    ball.owner = null;
    ball.lastTouch = owner.team;
    ball.rise = rise;
    ball.curve = clamp(curve, -1, 1);
    ball.kickGrace = 0.22;
    ball.kicker = owner;
    state.kickPower = clamp(speed / BALL.shotMaxSpeed, 0.15, 1);
    events.value |= EVENT_KICK;
  }

  /** Pass to the teammate best aligned with the aim direction, led slightly into space. */
  function passBall(owner, aimX, aimY, events) {
    const ball = state.ball;
    const aimAngle = Math.atan2(aimY - ball.y, aimX - ball.x);
    let best = null;
    let bestScore = -Infinity;
    for (const mate of state.players) {
      if (mate.team !== owner.team || mate === owner || mate.role === 'GK') continue;
      const dist = distanceBetween(owner, mate);
      const angle = Math.atan2(mate.y - ball.y, mate.x - ball.x);
      const alignment = Math.cos(angleDifference(angle, aimAngle));
      const openness = nearestOpponentTo(mate) ? distanceBetween(mate, nearestOpponentTo(mate)) : 200;
      const score = alignment * 2.2 - dist / 900 + Math.min(openness, 160) / 400;
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    state.stats.passes[owner.team] += 1;
    if (best && bestScore > -0.4) {
      // A teammate already sprinting into a forward run gets the ball led
      // further into the space ahead of the run, at through-ball pace.
      const lead = best.makingRun ? 0.55 : 0.32;
      const speed = best.makingRun ? BALL.throughPassSpeed : BALL.passSpeed;
      ball.passTarget = best;
      ball.shotBy = -1;
      kickBall(owner, best.x + best.vx * lead, best.y + best.vy * lead, speed, 0, events);
    } else {
      ball.passTarget = null;
      ball.shotBy = -1;
      kickBall(owner, aimX, aimY, BALL.passSpeed, 0, events);
    }
  }

  /**
   * Through ball: play the best forward runner into the space ahead of the run
   * (or, with no runner, lead the best-placed teammate well into space).
   */
  function throughBall(owner, aimX, aimY, events) {
    const ball = state.ball;
    const runner = bestThroughBallRunner(aiContext, owner);
    state.stats.passes[owner.team] += 1;
    if (runner) {
      ball.passTarget = runner;
      ball.shotBy = -1;
      const leadX = runner.runTarget.x + runner.vx * 0.25;
      const leadY = runner.runTarget.y + runner.vy * 0.25;
      kickBall(owner, leadX, leadY, BALL.throughPassSpeed, 0, events);
      return;
    }
    ball.passTarget = null;
    ball.shotBy = -1;
    kickBall(owner, aimX, aimY, BALL.throughPassSpeed, 0, events);
  }

  /**
   * Shoot toward a point with power 0..1 and curl -1..1. A hard shot rises;
   * a curled shot starts inside the aim point and bends back onto it under a
   * decaying lateral force (applied in updateFreeBall), around the keeper.
   */
  function shootBall(owner, aimX, aimY, power, events, curl = 0) {
    const ball = state.ball;
    const speed = BALL.shotMinSpeed + (BALL.shotMaxSpeed - BALL.shotMinSpeed) * power;
    state.stats.shots[owner.team] += 1;
    const goal = attackingGoalPoint(state.attackDir[owner.team]);
    const toGoal = Math.atan2(goal.y - ball.y, goal.x - ball.x);
    const shotAngle = Math.atan2(aimY - ball.y, aimX - ball.x);
    const mouthAngle = Math.atan2(GOAL.mouth / 2, Math.max(40, Math.abs(goal.x - ball.x)));
    if (Math.abs(angleDifference(shotAngle, toGoal)) < mouthAngle + 0.12) {
      state.stats.shotsOnTarget[owner.team] += 1;
    }
    ball.passTarget = null;
    ball.shotBy = owner.team;
    const strikeAngle = shotAngle - clamp(curl, -1, 1) * BALL.curveAimComp;
    const dist = Math.max(1, Math.hypot(aimX - ball.x, aimY - ball.y));
    kickBall(owner, ball.x + Math.cos(strikeAngle) * dist, ball.y + Math.sin(strikeAngle) * dist, speed, power * BALL.riseScale, events, curl);
    owner.dir = shotAngle;
  }

  /** A tackle: win the ball cleanly, knock it loose, or foul from behind sometimes. */
  function attemptTackle(tackler, events) {
    const ball = state.ball;
    if (tackler.tackleCooldown > 0) return;
    tackler.tackleCooldown = PLAYER.tackleCooldown;
    tackler.lungeTimer = PLAYER.tackleLunge;
    const carrier = ball.owner;
    const reachPoint = carrier ?? ball;
    const dx = reachPoint.x - tackler.x;
    const dy = reachPoint.y - tackler.y;
    const dist = Math.max(1, Math.hypot(dx, dy));
    tackler.lungeX = (dx / dist) * 320;
    tackler.lungeY = (dy / dist) * 320;
    tackler.dir = Math.atan2(dy, dx);
    tackler.stamina = Math.max(0, tackler.stamina - 4);
    if (dist > PLAYER.tackleReach + 10) return;
    state.stats.tackles[tackler.team] += 1;
    if (carrier && carrier.team !== tackler.team) {
      const fromBehind = Math.abs(angleDifference(carrier.dir, Math.atan2(tackler.y - carrier.y, tackler.x - carrier.x))) > 2.2;
      if (fromBehind && random() < 0.35) {
        awardFreeKick(carrier.team, ball.x, ball.y, events);
        return;
      }
      if (random() < 0.72) {
        ball.owner = tackler;
        ball.lastTouch = tackler.team;
        ball.vx = 0;
        ball.vy = 0;
        ball.passTarget = null;
        ball.shotBy = -1;
      } else {
        ball.owner = null;
        ball.vx = (dx / dist) * 240 + randomRange(random, -60, 60);
        ball.vy = (dy / dist) * 240 + randomRange(random, -60, 60);
        ball.lastTouch = tackler.team;
        ball.kickGrace = 0.15;
        ball.kicker = tackler;
      }
    } else if (!carrier && dist < PLAYER.tackleReach) {
      ball.owner = tackler;
      ball.lastTouch = tackler.team;
      ball.vx = 0;
      ball.vy = 0;
    }
  }

  /** Freeze briefly with a banner while the ball and taker are placed for a restart. */
  function beginSetPiece(text, sub, taker, ballX, ballY) {
    const ball = state.ball;
    ball.x = ballX;
    ball.y = ballY;
    ball.vx = 0;
    ball.vy = 0;
    ball.rise = 0;
    ball.curve = 0;
    ball.passTarget = null;
    ball.shotBy = -1;
    ball.owner = taker;
    ball.lastTouch = taker.team;
    taker.x = ballX - state.attackDir[taker.team] * 12;
    taker.y = ballY;
    taker.vx = 0;
    taker.vy = 0;
    state.phase = PHASE_SETPIECE;
    state.phaseTimer = MATCH.setPieceSeconds;
    state.charging = false;
    state.charge = 0;
    showBanner(text, sub, MATCH.setPieceSeconds + 0.4);
  }

  function awardFreeKick(team, x, y, events) {
    state.stats.fouls[1 - team] += 1;
    const taker = nearestPlayerTo(team, { x, y }, true);
    beginSetPiece('FREE KICK', `Foul — ${team === 0 ? 'Harbor Blues' : 'Ember Reds'} ball`, taker, clamp(x, PITCH.x + 16, PITCH.right - 16), clamp(y, PITCH.y + 16, PITCH.bottom - 16));
    events.value |= EVENT_WHISTLE;
  }

  function awardThrowIn(exitX, exitY, events) {
    const team = 1 - state.ball.lastTouch;
    const taker = nearestPlayerTo(team, { x: exitX, y: exitY }, true);
    beginSetPiece('THROW-IN', `${team === 0 ? 'Harbor Blues' : 'Ember Reds'} to throw`, taker, clamp(exitX, PITCH.x + 10, PITCH.right - 10), exitY < PITCH.cy ? PITCH.y + 10 : PITCH.bottom - 10);
    events.value |= EVENT_WHISTLE;
  }

  function awardCornerOrGoalKick(goalLineX, events) {
    const defendingTeam = goalLineX === PITCH.x
      ? (state.attackDir[0] < 0 ? 0 : 1)
      : (state.attackDir[0] > 0 ? 0 : 1);
    const attackingTeam = 1 - defendingTeam;
    if (state.ball.lastTouch === defendingTeam) {
      const cornerY = state.ball.y < PITCH.cy ? PITCH.y + 12 : PITCH.bottom - 12;
      const cornerX = goalLineX === PITCH.x ? PITCH.x + 12 : PITCH.right - 12;
      const taker = nearestPlayerTo(attackingTeam, { x: cornerX, y: cornerY }, true);
      beginSetPiece('CORNER', `${attackingTeam === 0 ? 'Harbor Blues' : 'Ember Reds'} corner kick`, taker, cornerX, cornerY);
    } else {
      const keeper = playerAt(defendingTeam, 0);
      const spotX = goalLineX + (goalLineX === PITCH.x ? MARKINGS.sixDepth : -MARKINGS.sixDepth);
      beginSetPiece('GOAL KICK', `${defendingTeam === 0 ? 'Harbor Blues' : 'Ember Reds'} goal kick`, keeper, spotX, PITCH.cy);
    }
    events.value |= EVENT_WHISTLE;
  }

  function awardGoal(scoringTeam, goalX, events) {
    state.score[scoringTeam] += 1;
    state.phase = PHASE_GOAL;
    state.phaseTimer = MATCH.celebrationSeconds;
    state.crowdExcite = 1;
    state.ball.vx = 0;
    state.ball.vy = 0;
    state.ball.owner = null;
    state.ball.x = goalX === PITCH.x ? PITCH.x - GOAL.depth * 0.55 : PITCH.right + GOAL.depth * 0.55;
    state.ball.curve = 0;
    state.charging = false;
    state.charge = 0;
    state.curl = 0;
    spawnGoalConfetti(goalX);
    showBanner('GOAL!', `${scoringTeam === 0 ? 'Harbor Blues' : 'Ember Reds'} score — ${state.score[0]} : ${state.score[1]}`, MATCH.celebrationSeconds);
    events.value |= EVENT_GOAL | EVENT_WHISTLE;
  }

  /** The four post positions, two per goal mouth on each goal line. */
  function postPositions() {
    const half = GOAL.mouth / 2;
    return [
      { x: PITCH.x, y: PITCH.cy - half },
      { x: PITCH.x, y: PITCH.cy + half },
      { x: PITCH.right, y: PITCH.cy - half },
      { x: PITCH.right, y: PITCH.cy + half },
    ];
  }

  function bounceBallOffPosts(events) {
    const ball = state.ball;
    for (const post of postPositions()) {
      const dx = ball.x - post.x;
      const dy = ball.y - post.y;
      const dist = Math.hypot(dx, dy);
      const minDist = BALL.radius + GOAL.postRadius;
      if (dist > 0 && dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        ball.x = post.x + nx * minDist;
        ball.y = post.y + ny * minDist;
        const dot = ball.vx * nx + ball.vy * ny;
        ball.vx = (ball.vx - 2 * dot * nx) * BALL.postBounce;
        ball.vy = (ball.vy - 2 * dot * ny) * BALL.postBounce;
        ball.lastTouch = ball.shotBy >= 0 ? ball.shotBy : ball.lastTouch;
        state.crowdExcite = Math.max(state.crowdExcite, 0.55);
        events.value |= EVENT_POST | EVENT_CROWD_GROAN;
      }
    }
  }

  /** Glue a dribbled ball just ahead of its owner's boots. */
  function keepBallAtFeet(owner, sprinting) {
    const ball = state.ball;
    const offset = sprinting ? BALL.dribbleSprintOffset : BALL.dribbleOffset;
    ball.x = owner.x + Math.cos(owner.dir) * offset;
    ball.y = owner.y + Math.sin(owner.dir) * offset;
    ball.vx = owner.vx;
    ball.vy = owner.vy;
    ball.rise = 0;
  }

  /**
   * Execute one AI movement intent: stamina drains on sprint (so pressing and
   * forward runs tire AI legs exactly like the human's), tired legs slow down,
   * then the player moves toward the target. The carrier keeps the ball glued.
   */
  function applyAiMovement(player, intent, dt) {
    if (!intent) return;
    const sprinting = intent.sprinting && player.stamina > STAMINA.exhaustedBelow;
    const moving = Math.hypot(intent.targetX - player.x, intent.targetY - player.y) > 8;
    const factor = updateStamina(player, sprinting, moving, dt);
    const speed = (sprinting ? PLAYER.aiSprintSpeed : PLAYER.aiSpeed) * factor;
    movePlayerToward(player, clamp(intent.targetX, PITCH.x + 8, PITCH.right - 8), clamp(intent.targetY, PITCH.y + 8, PITCH.bottom - 8), speed, dt);
    if (intent.dribble) keepBallAtFeet(player, sprinting);
  }

  /** The human's player: WASD movement with sprint stamina, mouse-aimed pass and charged shot. */
  function updateControlledPlayer(intent, actions, dt, events) {
    const ball = state.ball;
    const player = state.players[state.activeIndex];
    state.aimX = intent.aimX;
    state.aimY = intent.aimY;
    const moving = intent.dx !== 0 || intent.dy !== 0;
    const sprinting = intent.sprint && moving && player.stamina > STAMINA.exhaustedBelow;
    const factor = updateStamina(player, sprinting, moving, dt);
    const speed = (sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed) * factor;
    if (player.lungeTimer > 0) {
      player.x += player.lungeX * dt;
      player.y += player.lungeY * dt;
      player.vx = player.lungeX;
      player.vy = player.lungeY;
    } else if (moving) {
      player.vx = intent.dx * speed;
      player.vy = intent.dy * speed;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      const wanted = Math.atan2(intent.dy, intent.dx);
      player.dir += angleDifference(wanted, player.dir) * Math.min(1, PLAYER.turnRate * dt);
    } else {
      player.vx = 0;
      player.vy = 0;
      if (ball.owner === player) {
        const wanted = Math.atan2(intent.aimY - player.y, intent.aimX - player.x);
        player.dir += angleDifference(wanted, player.dir) * Math.min(1, PLAYER.turnRate * dt);
      }
    }
    if (ball.owner === player) {
      keepBallAtFeet(player, sprinting);
      if (actions & ACTION_THROUGH) {
        throughBall(player, intent.aimX, intent.aimY, events);
        state.charging = false;
        state.charge = 0;
        state.curl = 0;
      } else if (actions & ACTION_PASS) {
        passBall(player, intent.aimX, intent.aimY, events);
        state.charging = false;
        state.charge = 0;
        state.curl = 0;
      } else if (actions & ACTION_SHOOT_PRESS) {
        state.charging = true;
        state.charge = 0.12;
        state.curl = 0;
      } else if (state.charging && intent.shootHeld) {
        state.charge = clamp(state.charge + dt * 1.5, 0, 1);
        // Curl while charging: sweep the mouse sideways, or hold A/D, to bend
        // the shot. The bend is previewed live as a curved dotted trajectory.
        state.curl = clamp(state.curl + (intent.curlDelta ?? 0) * 0.0028 + (intent.curlKey ?? 0) * dt * 1.9, -1, 1);
      } else if (state.charging && (actions & ACTION_SHOOT_RELEASE)) {
        shootBall(player, intent.aimX, intent.aimY, Math.max(0.25, state.charge), events, state.curl);
        state.charging = false;
        state.charge = 0;
        state.curl = 0;
      }
    } else {
      state.charging = false;
      state.charge = 0;
      state.curl = 0;
      if (actions & (ACTION_TACKLE | ACTION_PASS)) attemptTackle(player, events);
      else if (actions & ACTION_SHOOT_PRESS) attemptTackle(player, events);
    }
  }

  /** Auto-switch control to the blue player nearest the ball, unless a manual switch just happened. */
  function chooseActivePlayer(actions, dt) {
    const ball = state.ball;
    state.switchLock = Math.max(0, state.switchLock - dt);
    if (ball.owner && ball.owner.team === 0 && ball.owner.role !== 'GK') {
      state.activeIndex = state.players.indexOf(ball.owner);
      return;
    }
    const candidates = state.players
      .filter((p) => p.team === 0 && p.role !== 'GK')
      .sort((a, b) => distanceBetween(a, ball) - distanceBetween(b, ball));
    if (actions & ACTION_SWITCH) {
      const current = state.players[state.activeIndex];
      const next = candidates.find((p) => p !== current) ?? candidates[0];
      state.activeIndex = state.players.indexOf(next);
      state.switchLock = 1.1;
      return;
    }
    if (state.switchLock <= 0 && candidates[0]) {
      state.activeIndex = state.players.indexOf(candidates[0]);
    }
  }

  /** Free-ball physics: travel, friction, posts, traps, deflections, goals and outs. */
  function updateFreeBall(dt, events) {
    const ball = state.ball;
    if (ball.owner) return;
    ball.kickGrace = Math.max(0, ball.kickGrace - dt);
    // Curl: a lateral force perpendicular to travel bends the flight, then
    // decays away so the ball straightens as it slows (Magnus-style bend).
    const flightSpeed = Math.hypot(ball.vx, ball.vy);
    if (ball.curve && flightSpeed > 1) {
      const perpX = -ball.vy / flightSpeed;
      const perpY = ball.vx / flightSpeed;
      ball.vx += perpX * ball.curve * BALL.curveAccel * dt;
      ball.vy += perpY * ball.curve * BALL.curveAccel * dt;
      ball.curve *= Math.exp(-BALL.curveDecay * dt);
      if (Math.abs(ball.curve) < 0.02) ball.curve = 0;
    }
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const decay = Math.exp(-BALL.friction * dt);
    ball.vx *= decay;
    ball.vy *= decay;
    ball.rise = Math.max(0, ball.rise - BALL.riseDecay * dt * Math.max(0.2, ball.rise));
    ball.spin += Math.hypot(ball.vx, ball.vy) * dt * 0.04;
    if (Math.hypot(ball.vx, ball.vy) < BALL.stopSpeed) {
      ball.vx = 0;
      ball.vy = 0;
    }
    bounceBallOffPosts(events);
    const speed = Math.hypot(ball.vx, ball.vy);
    for (const player of state.players) {
      const dist = distanceBetween(player, ball);
      const reach = PLAYER.radius + BALL.radius + (player.role === 'GK' && player.diveTimer > 0 ? 8 : 3);
      if (dist > reach) continue;
      if (ball.kicker === player && ball.kickGrace > 0) continue;
      if (player.role === 'GK') {
        if (ball.shotBy === 1 - player.team || speed > 200) {
          keeperTouchBall(aiContext, player, events);
        } else {
          ball.owner = player;
          ball.lastTouch = player.team;
          ball.vx = 0;
          ball.vy = 0;
          ball.curve = 0;
          ball.passTarget = null;
        }
        return;
      }
      const trapLimit = ball.passTarget === player ? 560 : 300;
      if (speed <= trapLimit) {
        ball.owner = player;
        ball.lastTouch = player.team;
        ball.vx = 0;
        ball.vy = 0;
        ball.curve = 0;
        ball.passTarget = null;
        ball.shotBy = -1;
        player.dir = Math.atan2(ball.y - player.y, ball.x - player.x);
        keepBallAtFeet(player, false);
        return;
      }
      const nx = (ball.x - player.x) / Math.max(1, dist);
      const ny = (ball.y - player.y) / Math.max(1, dist);
      ball.vx = nx * speed * 0.45;
      ball.vy = ny * speed * 0.45;
      ball.curve = 0;
      ball.lastTouch = player.team;
      ball.shotBy = -1;
      ball.x = player.x + nx * (PLAYER.radius + BALL.radius + 4);
      ball.y = player.y + ny * (PLAYER.radius + BALL.radius + 4);
      return;
    }
    const inMouth = Math.abs(ball.y - PITCH.cy) < GOAL.mouth / 2;
    if (ball.x < PITCH.x - BALL.radius * 0.4) {
      if (inMouth) awardGoal(state.attackDir[0] < 0 ? 0 : 1, PITCH.x, events);
      else awardCornerOrGoalKick(PITCH.x, events);
      return;
    }
    if (ball.x > PITCH.right + BALL.radius * 0.4) {
      if (inMouth) awardGoal(state.attackDir[0] > 0 ? 0 : 1, PITCH.right, events);
      else awardCornerOrGoalKick(PITCH.right, events);
      return;
    }
    if (ball.y < PITCH.y - BALL.radius * 0.4 || ball.y > PITCH.bottom + BALL.radius * 0.4) {
      awardThrowIn(ball.x, ball.y, events);
    }
  }

  function separatePlayers() {
    for (let i = 0; i < state.players.length; i += 1) {
      for (let j = i + 1; j < state.players.length; j += 1) {
        const a = state.players[i];
        const b = state.players[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = PLAYER.radius * 2 - 2;
        if (dist > 0 && dist < minDist) {
          const push = (minDist - dist) / 2;
          a.x -= (dx / dist) * push;
          a.y -= (dy / dist) * push;
          b.x += (dx / dist) * push;
          b.y += (dy / dist) * push;
        }
      }
    }
  }

  function endHalfOrMatch(events) {
    if (state.half === 1) {
      state.phase = PHASE_HALFTIME;
      state.phaseTimer = MATCH.halfTimeSeconds;
      showBanner('HALF TIME', `Harbor Blues ${state.score[0]} : ${state.score[1]} Ember Reds — teams swap ends`, MATCH.halfTimeSeconds);
      events.value |= EVENT_WHISTLE;
    } else {
      state.phase = PHASE_FULLTIME;
      state.phaseTimer = 0;
      state.crowdExcite = state.score[0] > state.score[1] ? 1 : 0.4;
      if (state.score[0] > state.score[1]) spawnGoalConfetti(PITCH.cx);
      events.value |= EVENT_FULLTIME | EVENT_WHISTLE;
    }
  }

  function startSecondHalf(events) {
    state.half = 2;
    state.clock = 0;
    state.attackDir = [-1, 1];
    for (const player of state.players) {
      player.stamina = Math.min(STAMINA.max, player.stamina + 35);
    }
    setupKickoff(1);
    state.phase = PHASE_PLAY;
    showBanner('SECOND HALF', 'Ember Reds kick off — Harbor Blues attack the left goal', 2.4);
    events.value |= EVENT_WHISTLE;
  }

  /** Advance the match one fixed step. Returns event bits for sound and announcements. */
  function step(dt, intent, actions) {
    const events = { value: 0 };
    if (state.frozen) {
      updateConfetti(dt);
      return events.value;
    }
    state.bannerTimer = Math.max(0, state.bannerTimer - dt);
    state.crowdExcite = Math.max(0, state.crowdExcite - dt * 0.22);
    updateConfetti(dt);
    for (const player of state.players) {
      player.tackleCooldown = Math.max(0, player.tackleCooldown - dt);
      player.lungeTimer = Math.max(0, player.lungeTimer - dt);
    }
    if (state.phase === PHASE_GOAL) {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        const conceding = state.ball.lastTouch === 0 ? 1 : 0;
        setupKickoff(conceding);
        state.phase = PHASE_PLAY;
        showBanner('KICK OFF', `${conceding === 0 ? 'Harbor Blues' : 'Ember Reds'} restart`, 1.6);
        events.value |= EVENT_WHISTLE;
      }
      return events.value;
    }
    if (state.phase === PHASE_HALFTIME) {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) startSecondHalf(events);
      return events.value;
    }
    if (state.phase === PHASE_FULLTIME) return events.value;
    if (state.phase === PHASE_SETPIECE) {
      state.phaseTimer -= dt;
      if (state.phaseTimer <= 0) {
        state.phase = PHASE_PLAY;
        events.value |= EVENT_WHISTLE;
      } else {
        return events.value;
      }
    }
    state.clock += dt;
    if (state.clock >= MATCH.halfSeconds) {
      state.clock = MATCH.halfSeconds;
      endHalfOrMatch(events);
      return events.value;
    }
    if (state.ball.owner) state.stats.possession[state.ball.owner.team] += dt;
    chooseActivePlayer(actions, dt);
    updateControlledPlayer(intent, actions, dt, events);
    // Team plans for this step: the side in possession plans forward runs,
    // the defending side coordinates its press/contain/mark roles; with a
    // loose ball both sides get a chase plan.
    const owner = state.ball.owner;
    let pressPlans = [null, null];
    if (owner) {
      makeForwardRuns(aiContext, owner.team);
      pressPlans[1 - owner.team] = coordinatePressing(aiContext, 1 - owner.team);
      for (const player of state.players) {
        if (player.team === owner.team) player.pressRole = '';
      }
    } else {
      for (const player of state.players) {
        player.makingRun = false;
        player.runTarget = null;
      }
      pressPlans = [coordinatePressing(aiContext, 0), coordinatePressing(aiContext, 1)];
    }
    for (const player of state.players) {
      if (player === state.players[state.activeIndex]) continue;
      if (player.role === 'GK') updateKeeper(aiContext, player, dt, events);
      else if (state.ball.owner === player) applyAiMovement(player, updateAiCarrier(aiContext, player, dt, events), dt);
      else if (owner && player.team === owner.team) applyAiMovement(player, teammateRunIntent(aiContext, player), dt);
      else applyAiMovement(player, applyPressingRole(aiContext, player, pressPlans[player.team]?.get(player) ?? 'zone', dt, events), dt);
      if (player.lungeTimer > 0 && player !== state.players[state.activeIndex]) {
        player.x += player.lungeX * dt;
        player.y += player.lungeY * dt;
      }
      keepPlayerOnPitch(player);
    }
    keepPlayerOnPitch(state.players[state.activeIndex]);
    separatePlayers();
    if (state.ball.owner && state.ball.owner.role !== 'GK' && state.ball.owner !== state.players[state.activeIndex]) {
      keepBallAtFeet(state.ball.owner, false);
    }
    updateFreeBall(dt, events);
    return events.value;
  }

  // The shared context handed to the ai/ modules: state plus the simulation
  // primitives they may use (movement, stamina, kicks, tackles, geometry).
  const aiContext = {
    state,
    random,
    PHASE_PLAY,
    EVENT_SAVE,
    clamp,
    distanceBetween,
    homePosition,
    defendingGoalX,
    attackingGoalPoint,
    playerAt,
    nearestPlayerTo,
    nearestOpponentTo,
    movePlayerToward,
    updateStamina,
    attemptTackle,
    kickBall,
    passBall,
    throughBall,
    shootBall,
  };

  resetMatch();

  return {
    state,
    step,
    resetMatch,
    setupKickoff,
    showBanner,
    spawnGoalConfetti,
    playerAt,
    nearestPlayerTo,
    staminaSpeedFactor,
  };
}
