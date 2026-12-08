// Drawing only: the match state and current screen in, pixels out. The 1280x720
// logical field is scaled to fit the window and centred. Everything is canvas
// shapes and text: striped pitch with full markings, two netted goals, a crowd
// strip that jumps when excited, players with facing and numbers, a rising-shot
// ball effect, the scoreboard/clock/stamina HUD, banners and the end screens.

import { BALL, CROWD, FIELD, FONT, GOAL, MARKINGS, PALETTE, PITCH, PLAYER, STAMINA, TEAMS } from './config.js';
import { PHASE_FULLTIME, PHASE_GOAL, PHASE_HALFTIME } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function formatMatchClock(state) {
  const total = Math.floor((state.half - 1) * 60 + state.clock);
  const minutes = String(Math.floor(total / 60)).padStart(2, '0');
  const seconds = String(total % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

function possessionPercent(state, team) {
  const total = state.stats.possession[0] + state.stats.possession[1];
  if (total <= 0) return 50;
  return Math.round((state.stats.possession[team] / total) * 100);
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  let tick = 0;

  function resizeRenderer() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  /** Convert browser client coordinates into logical field coordinates (for mouse aim). */
  function clientToLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const px = (clientX - rect.left) * ratio;
    const py = (clientY - rect.top) * ratio;
    return { x: (px - view.x) / view.scale, y: (py - view.y) / view.scale };
  }

  function drawText(value, x, y, size, colour, align = 'center', weight = '700') {
    context.font = `${weight} ${size}px ${FONT}`;
    context.fillStyle = colour;
    context.textAlign = align;
    context.textBaseline = 'middle';
    context.fillText(value, x, y);
  }

  function drawRoundedPanel(x, y, width, height, radius, fill) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
    context.fillStyle = fill;
    context.fill();
  }

  /**
   * The supporters' strip above the top touchline. A Mexican wave rolls
   * across the stand every few seconds; at a goal the whole strip leaps with
   * arms up, flags wave, and the strip flashes gold.
   */
  function drawCrowdStrip(state) {
    context.fillStyle = PALETTE.crowdBack;
    context.fillRect(0, CROWD.y - 6, FIELD.width, CROWD.height + 10);
    const excite = state.crowdExcite;
    const colours = ['#2563eb', '#dc2626', '#f8fafc', '#facc15', '#38bdf8', '#fca5a5'];
    // The wave: a crest of raised, jumping fans travelling left to right,
    // strongest while the crowd is excited, a gentle roll the rest of the time.
    const waveStrength = 0.35 + excite * 0.9;
    for (let row = 0; row < CROWD.rows; row += 1) {
      const y = CROWD.y + 10 + row * 17;
      for (let x = 14 + (row % 2) * 8; x < FIELD.width - 8; x += CROWD.spacing) {
        const seed = Math.sin(x * 12.9898 + row * 78.233) * 43758.5453;
        const pick = Math.abs(seed - Math.floor(seed));
        const wave = Math.max(0, Math.sin(tick * 0.07 - x * 0.011 + 8.6 + row * 0.5)) ** 3;
        const jump = excite > 0.05 ? Math.abs(Math.sin(tick * 0.35 + x * 0.11 + row)) * 13 * excite : 0;
        const lift = jump + wave * 9 * waveStrength;
        const bob = Math.sin(tick * 0.05 + x * 0.2 + row * 2) * 1.2;
        const fanY = y - lift + bob;
        context.fillStyle = colours[Math.floor(pick * colours.length)];
        context.beginPath();
        context.arc(x, fanY, 5.2, 0, Math.PI * 2);
        context.fill();
        // Arms shoot up at the wave crest and during goal celebrations.
        if (lift > 5) {
          context.strokeStyle = colours[Math.floor(pick * colours.length)];
          context.lineWidth = 2;
          context.beginPath();
          context.moveTo(x - 4, fanY + 2);
          context.lineTo(x - 7, fanY - 6);
          context.moveTo(x + 4, fanY + 2);
          context.lineTo(x + 7, fanY - 6);
          context.stroke();
        }
        context.fillStyle = 'rgba(0,0,0,0.25)';
        context.fillRect(x - 5, y + 5 - lift + bob, 10, 3);
      }
    }
    // Flags dotted along the stand, fluttering harder when excited.
    for (let i = 0; i < 7; i += 1) {
      const fx = 90 + i * 175;
      const fy = CROWD.y + 6;
      const flutter = Math.sin(tick * 0.3 + i * 1.7) * (2 + excite * 3);
      context.strokeStyle = '#e2e8f0';
      context.lineWidth = 1.6;
      context.beginPath();
      context.moveTo(fx, fy + 16);
      context.lineTo(fx, fy - 8);
      context.stroke();
      context.fillStyle = i % 2 === 0 ? '#2563eb' : '#dc2626';
      context.beginPath();
      context.moveTo(fx, fy - 8);
      context.lineTo(fx + 16, fy - 5 + flutter);
      context.lineTo(fx, fy - 1);
      context.fill();
    }
    if (excite > 0.4) {
      context.fillStyle = `rgba(250,204,21,${0.1 * excite})`;
      context.fillRect(0, CROWD.y - 6, FIELD.width, CROWD.height + 10);
    }
  }

  function drawGoalNet(goalX, facing) {
    const top = PITCH.cy - GOAL.mouth / 2;
    const bottom = PITCH.cy + GOAL.mouth / 2;
    const backX = goalX + facing * GOAL.depth;
    context.fillStyle = 'rgba(248,250,252,0.14)';
    context.fillRect(Math.min(goalX, backX), top, GOAL.depth, GOAL.mouth);
    context.strokeStyle = PALETTE.net;
    context.lineWidth = 1;
    for (let i = 0; i <= 5; i += 1) {
      const x = goalX + facing * (GOAL.depth / 5) * i;
      context.beginPath();
      context.moveTo(x, top);
      context.lineTo(x, bottom);
      context.stroke();
    }
    for (let i = 0; i <= 7; i += 1) {
      const y = top + (GOAL.mouth / 7) * i;
      context.beginPath();
      context.moveTo(goalX, y);
      context.lineTo(backX, y);
      context.stroke();
    }
    context.strokeStyle = PALETTE.post;
    context.lineWidth = 4;
    context.beginPath();
    context.moveTo(goalX, top);
    context.lineTo(backX, top);
    context.lineTo(backX, bottom);
    context.lineTo(goalX, bottom);
    context.stroke();
    context.fillStyle = PALETTE.post;
    for (const y of [top, bottom]) {
      context.beginPath();
      context.arc(goalX, y, GOAL.postRadius + 1, 0, Math.PI * 2);
      context.fill();
    }
  }

  /** Striped grass, all markings, both goals: the complete pitch. */
  function drawPitch() {
    context.fillStyle = PALETTE.grassEdge;
    context.fillRect(PITCH.x - 26, PITCH.y - 10, PITCH.width + 52, PITCH.height + 20);
    const stripes = 14;
    const stripeWidth = PITCH.width / stripes;
    for (let i = 0; i < stripes; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.grassLight : PALETTE.grassDark;
      context.fillRect(PITCH.x + i * stripeWidth, PITCH.y, stripeWidth + 1, PITCH.height);
    }
    drawGoalNet(PITCH.x, -1);
    drawGoalNet(PITCH.right, 1);
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(PITCH.x, PITCH.y, PITCH.width, PITCH.height);
    context.beginPath();
    context.moveTo(PITCH.cx, PITCH.y);
    context.lineTo(PITCH.cx, PITCH.bottom);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.cx, PITCH.cy, MARKINGS.circle, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH.cx, PITCH.cy, 4, 0, Math.PI * 2);
    context.fill();
    for (const side of [-1, 1]) {
      const lineX = side < 0 ? PITCH.x : PITCH.right;
      const boxX = side < 0 ? lineX : lineX - MARKINGS.boxDepth;
      const sixX = side < 0 ? lineX : lineX - MARKINGS.sixDepth;
      context.strokeRect(boxX, PITCH.cy - MARKINGS.boxHeight / 2, MARKINGS.boxDepth, MARKINGS.boxHeight);
      context.strokeRect(sixX, PITCH.cy - MARKINGS.sixHeight / 2, MARKINGS.sixDepth, MARKINGS.sixHeight);
      context.beginPath();
      context.arc(lineX - side * MARKINGS.spot, PITCH.cy, 4, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.arc(lineX - side * MARKINGS.spot, PITCH.cy, 52, side < 0 ? -0.93 : Math.PI - 0.93, side < 0 ? 0.93 : Math.PI + 0.93);
      context.stroke();
    }
    for (const [cx, cy, start] of [
      [PITCH.x, PITCH.y, 0],
      [PITCH.right, PITCH.y, Math.PI / 2],
      [PITCH.right, PITCH.bottom, Math.PI],
      [PITCH.x, PITCH.bottom, Math.PI * 1.5],
    ]) {
      context.beginPath();
      context.arc(cx, cy, MARKINGS.cornerArc, start, start + Math.PI / 2);
      context.stroke();
    }
  }

  function drawPlayerShadow(player) {
    context.fillStyle = PALETTE.shadow;
    context.beginPath();
    context.ellipse(player.x + 3, player.y + PLAYER.radius * 0.85, PLAYER.radius * 0.95, PLAYER.radius * 0.42, 0, 0, Math.PI * 2);
    context.fill();
  }

  /** One player: shadow, kit circle with facing nose, shirt number, keeper gloves. */
  function drawPlayer(player, state, isActive) {
    const team = TEAMS[player.team];
    const celebrating = state.phase === PHASE_GOAL && state.ball.lastTouch === player.team;
    const jump = celebrating ? Math.abs(Math.sin(tick * 0.3 + player.celebratePhase)) * 7 : 0;
    const y = player.y - jump;
    drawPlayerShadow(player);
    if (isActive) {
      context.strokeStyle = PALETTE.accent;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(player.x, y, PLAYER.radius + 6 + Math.sin(tick * 0.2) * 1.5, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = PALETTE.accent;
      context.beginPath();
      context.moveTo(player.x - 7, y - PLAYER.radius - 18);
      context.lineTo(player.x + 7, y - PLAYER.radius - 18);
      context.lineTo(player.x, y - PLAYER.radius - 9);
      context.fill();
    }
    const shirt = player.role === 'GK' ? team.keeper : team.shirt;
    context.fillStyle = shirt;
    context.beginPath();
    context.arc(player.x, y, PLAYER.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = player.role === 'GK' ? '#713f12' : team.shirtDark;
    context.lineWidth = 2.5;
    context.stroke();
    context.fillStyle = team.shorts;
    context.beginPath();
    context.arc(player.x, y + PLAYER.radius * 0.45, PLAYER.radius * 0.55, 0.15 * Math.PI, 0.85 * Math.PI);
    context.fill();
    const noseX = player.x + Math.cos(player.dir) * (PLAYER.radius + 3);
    const noseY = y + Math.sin(player.dir) * (PLAYER.radius + 3);
    context.fillStyle = '#fde68a';
    context.beginPath();
    context.arc(noseX, noseY, 4.2, 0, Math.PI * 2);
    context.fill();
    if (player.role === 'GK') {
      context.fillStyle = '#111827';
      for (const side of [-1, 1]) {
        const gx = player.x + Math.cos(player.dir + side * 1.9) * (PLAYER.radius + 2);
        const gy = y + Math.sin(player.dir + side * 1.9) * (PLAYER.radius + 2);
        context.beginPath();
        context.arc(gx, gy, 3.4, 0, Math.PI * 2);
        context.fill();
      }
    }
    drawText(String(player.number), player.x, y - 1, 12, player.role === 'GK' ? '#111827' : '#ffffff');
    // Every player carries a stamina bar: green fresh, yellow tired, red spent.
    // The controlled player's bar is larger so it reads at a glance.
    if (isActive) drawStaminaBar(player.x - 22, y + PLAYER.radius + 8, 44, 6, player.stamina);
    else drawStaminaBar(player.x - 15, y + PLAYER.radius + 6, 30, 4, player.stamina);
    // Pressing markers: an orange chevron over the presser, a yellow ring
    // under the container, so the coordinated press reads on screen.
    if (player.pressRole === 'press' || player.pressRole === 'chase') {
      context.fillStyle = '#fb923c';
      context.beginPath();
      context.moveTo(player.x - 6, y - PLAYER.radius - 14);
      context.lineTo(player.x + 6, y - PLAYER.radius - 14);
      context.lineTo(player.x, y - PLAYER.radius - 6);
      context.fill();
    } else if (player.pressRole === 'contain') {
      context.strokeStyle = 'rgba(250,204,21,0.9)';
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(player.x, y, PLAYER.radius + 4, 0.3, Math.PI - 0.3);
      context.stroke();
    }
  }

  /**
   * Forward-run arrows and the through-ball lane: while a carrier holds the
   * ball, each teammate sprinting into space shows a dashed run arrow toward
   * the run target, and the best runner's lane glows as the through-ball line.
   */
  function drawRunIndicators(state) {
    const carrier = state.ball.owner;
    if (!carrier || carrier.role === 'GK') return;
    let bestRunner = null;
    let bestScore = -Infinity;
    for (const mate of state.players) {
      if (mate.team !== carrier.team || mate === carrier || !mate.makingRun || !mate.runTarget) continue;
      const dist = Math.hypot(mate.runTarget.x - mate.x, mate.runTarget.y - mate.y);
      if (dist < 24) continue;
      const colour = carrier.team === 0 ? '#22d3ee' : '#fb923c';
      context.strokeStyle = colour;
      context.lineWidth = 2.5;
      context.setLineDash([6, 5]);
      context.beginPath();
      context.moveTo(mate.x, mate.y);
      context.lineTo(mate.runTarget.x, mate.runTarget.y);
      context.stroke();
      context.setLineDash([]);
      const angle = Math.atan2(mate.runTarget.y - mate.y, mate.runTarget.x - mate.x);
      context.fillStyle = colour;
      context.beginPath();
      context.moveTo(mate.runTarget.x, mate.runTarget.y);
      context.lineTo(mate.runTarget.x - Math.cos(angle - 0.45) * 12, mate.runTarget.y - Math.sin(angle - 0.45) * 12);
      context.lineTo(mate.runTarget.x - Math.cos(angle + 0.45) * 12, mate.runTarget.y - Math.sin(angle + 0.45) * 12);
      context.fill();
      const score = dist - Math.hypot(mate.x - carrier.x, mate.y - carrier.y) * 0.2;
      if (score > bestScore) {
        bestScore = score;
        bestRunner = mate;
      }
    }
    if (bestRunner) {
      context.strokeStyle = 'rgba(34,211,238,0.55)';
      context.lineWidth = 2;
      context.setLineDash([3, 6]);
      context.beginPath();
      context.moveTo(state.ball.x, state.ball.y);
      context.lineTo(bestRunner.runTarget.x, bestRunner.runTarget.y);
      context.stroke();
      context.setLineDash([]);
    }
  }

  function drawStaminaBar(x, y, width, height, stamina) {
    const ratio = stamina / STAMINA.max;
    context.fillStyle = 'rgba(15,23,42,0.75)';
    context.fillRect(x - 1, y - 1, width + 2, height + 2);
    context.fillStyle = ratio > 0.5 ? '#22c55e' : ratio > 0.25 ? '#facc15' : '#ef4444';
    context.fillRect(x, y, width * ratio, height);
  }

  /** The ball: ground shadow that separates as a hard shot rises and grows. */
  function drawBall(state) {
    const ball = state.ball;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (!ball.owner && speed > 320) {
      for (let i = 1; i <= 3; i += 1) {
        context.fillStyle = `rgba(248,250,252,${0.16 - i * 0.04})`;
        context.beginPath();
        context.arc(ball.x - ball.vx * 0.012 * i, ball.y - ball.vy * 0.012 * i, BALL.radius - i, 0, Math.PI * 2);
        context.fill();
      }
    }
    const rise = ball.rise;
    const lift = rise * 26;
    context.fillStyle = PALETTE.shadow;
    context.beginPath();
    context.ellipse(ball.x + 3 + lift * 0.3, ball.y + 6 + lift * 0.2, BALL.radius * (1 - rise * 0.25), BALL.radius * 0.45, 0, 0, Math.PI * 2);
    context.fill();
    const drawY = ball.y - lift;
    const radius = BALL.radius * (1 + rise * 0.8);
    context.fillStyle = '#f8fafc';
    context.beginPath();
    context.arc(ball.x, drawY, radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = '#334155';
    context.lineWidth = 1.6;
    context.stroke();
    context.fillStyle = '#1e293b';
    for (let i = 0; i < 5; i += 1) {
      const angle = ball.spin + (i / 5) * Math.PI * 2;
      context.beginPath();
      context.arc(ball.x + Math.cos(angle) * radius * 0.55, drawY + Math.sin(angle) * radius * 0.55, radius * 0.24, 0, Math.PI * 2);
      context.fill();
    }
    context.beginPath();
    context.arc(ball.x, drawY, radius * 0.26, 0, Math.PI * 2);
    context.fill();
  }

  /**
   * Simulate the charged shot's flight (friction + decaying curl force, the
   * same physics as world.js) and return its path points for the preview.
   */
  function simulateShotPath(state, aimX, aimY) {
    const ball = state.ball;
    const power = Math.max(0.25, state.charge);
    const speed = BALL.shotMinSpeed + (BALL.shotMaxSpeed - BALL.shotMinSpeed) * power;
    const angle = Math.atan2(aimY - ball.y, aimX - ball.x) - state.curl * BALL.curveAimComp;
    let x = ball.x;
    let y = ball.y;
    let vx = Math.cos(angle) * speed;
    let vy = Math.sin(angle) * speed;
    let curve = state.curl;
    const points = [{ x, y }];
    const dt = 1 / 30;
    for (let i = 0; i < 42; i += 1) {
      const flightSpeed = Math.hypot(vx, vy);
      if (curve && flightSpeed > 1) {
        const perpX = -vy / flightSpeed;
        const perpY = vx / flightSpeed;
        vx += perpX * curve * BALL.curveAccel * dt;
        vy += perpY * curve * BALL.curveAccel * dt;
        curve *= Math.exp(-BALL.curveDecay * dt);
      }
      x += vx * dt;
      y += vy * dt;
      const decay = Math.exp(-BALL.friction * dt);
      vx *= decay;
      vy *= decay;
      points.push({ x, y });
      if (x < PITCH.x - 24 || x > PITCH.right + 24 || y < PITCH.y - 16 || y > PITCH.bottom + 16) break;
    }
    return points;
  }

  /** Aim preview (curved while charging), target reticle, power and curl meters. */
  function drawAimAndPower(state) {
    const active = state.players[state.activeIndex];
    if (!active || state.ball.owner !== active) return;
    const aimX = Math.min(PITCH.right + 20, Math.max(PITCH.x - 20, state.aimX));
    const aimY = Math.min(PITCH.bottom + 10, Math.max(PITCH.y - 10, state.aimY));
    context.strokeStyle = state.charging ? '#f97316' : 'rgba(250,204,21,0.85)';
    context.lineWidth = 2.5;
    context.setLineDash([8, 7]);
    context.beginPath();
    if (state.charging) {
      // Dotted curved trajectory: the bend the shot will actually take.
      const path = simulateShotPath(state, aimX, aimY);
      context.moveTo(path[0].x, path[0].y);
      for (const point of path) context.lineTo(point.x, point.y);
    } else {
      context.moveTo(state.ball.x, state.ball.y);
      context.lineTo(aimX, aimY);
    }
    context.stroke();
    context.setLineDash([]);
    context.beginPath();
    context.arc(aimX, aimY, 9, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.moveTo(aimX - 13, aimY);
    context.lineTo(aimX + 13, aimY);
    context.moveTo(aimX, aimY - 13);
    context.lineTo(aimX, aimY + 13);
    context.stroke();
    if (state.charging) {
      const barX = active.x - 30;
      const barY = active.y - PLAYER.radius - 34;
      context.fillStyle = 'rgba(15,23,42,0.8)';
      context.fillRect(barX - 2, barY - 2, 64, 12);
      const gradient = context.createLinearGradient(barX, 0, barX + 60, 0);
      gradient.addColorStop(0, '#22c55e');
      gradient.addColorStop(0.6, '#facc15');
      gradient.addColorStop(1, '#ef4444');
      context.fillStyle = gradient;
      context.fillRect(barX, barY, 60 * state.charge, 8);
      drawText('POWER', active.x, barY - 10, 10, '#f8fafc');
      // Curl meter: centre is straight, the marker slides toward the bend side.
      const curlY = barY + 14;
      context.fillStyle = 'rgba(15,23,42,0.8)';
      context.fillRect(barX - 2, curlY - 2, 64, 11);
      context.fillStyle = '#334155';
      context.fillRect(barX, curlY, 60, 7);
      context.fillStyle = '#f8fafc';
      context.fillRect(barX + 29, curlY, 2, 7);
      context.fillStyle = '#38bdf8';
      context.fillRect(barX + 30 + state.curl * 28 - 3, curlY, 6, 7);
      drawText('CURL', active.x, curlY + 16, 9, '#bae6fd');
    }
  }

  function drawConfetti(state) {
    for (const piece of state.confetti) {
      context.save();
      context.translate(piece.x, piece.y);
      context.rotate(piece.rotation);
      context.fillStyle = piece.colour;
      context.globalAlpha = Math.min(1, piece.life);
      context.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
      context.restore();
    }
    context.globalAlpha = 1;
  }

  /** Top scoreboard: team names, score, match clock, half — always visible. */
  function drawScoreboard(state) {
    context.fillStyle = PALETTE.hudBar;
    context.fillRect(0, 0, FIELD.width, 52);
    const centreX = FIELD.width / 2;
    drawRoundedPanel(centreX - 330, 6, 660, 40, 8, PALETTE.hudPanel);
    drawText(TEAMS[0].name.toUpperCase(), centreX - 190, 26, 17, '#93c5fd');
    drawText(TEAMS[1].name.toUpperCase(), centreX + 190, 26, 17, '#fca5a5');
    drawRoundedPanel(centreX - 62, 9, 124, 34, 6, '#020617');
    drawText(`${state.score[0]}  :  ${state.score[1]}`, centreX, 27, 24, '#f8fafc');
    drawRoundedPanel(centreX + 356, 6, 150, 40, 8, PALETTE.hudPanel);
    drawText(formatMatchClock(state), centreX + 408, 20, 20, '#facc15');
    drawText(state.phase === PHASE_HALFTIME ? 'HALF TIME' : state.phase === PHASE_FULLTIME ? 'FULL TIME' : state.half === 1 ? '1ST HALF' : '2ND HALF', centreX + 408, 38, 11, '#cbd5e1');
    drawText('HARBOR KICKOFF · 5v5', 118, 26, 15, '#e2e8f0', 'left');
  }

  /** Bottom strip: the controlled player's stamina and the control hints. */
  function drawBottomHud(state) {
    const active = state.players[state.activeIndex];
    context.fillStyle = 'rgba(15,23,42,0.92)';
    context.fillRect(0, FIELD.height - 34, FIELD.width, 34);
    if (active) {
      drawText(`#${active.number} STAMINA`, 16, FIELD.height - 17, 12, '#e2e8f0', 'left');
      drawStaminaBar(128, FIELD.height - 22, 150, 10, active.stamina);
      const label = active.stamina <= STAMINA.exhaustedBelow ? 'EXHAUSTED — ease off!' : active.stamina <= STAMINA.tiredBelow ? 'TIRED' : 'FRESH';
      drawText(label, 288, FIELD.height - 17, 12, active.stamina <= STAMINA.tiredBelow ? '#fca5a5' : '#86efac', 'left');
    }
    drawText('WASD move · Shift sprint · Click/J pass · L through ball · Hold Space shoot, sweep mouse/A/D to curl · Q switch · P pause', FIELD.width - 14, FIELD.height - 17, 12.5, '#cbd5e1', 'right', '600');
  }

  function drawBanner(state) {
    if (state.bannerTimer <= 0 || !state.bannerText) return;
    const isGoal = state.bannerText === 'GOAL!';
    const scale = isGoal ? 1 + Math.sin(tick * 0.4) * 0.04 : 1;
    const width = isGoal ? 660 : 460;
    const height = isGoal ? 158 : 96;
    const x = FIELD.width / 2 - (width * scale) / 2;
    const y = 250 - (height * scale) / 2;
    drawRoundedPanel(x, y, width * scale, height * scale, 16, isGoal ? 'rgba(250,204,21,0.95)' : 'rgba(15,23,42,0.88)');
    drawText(state.bannerText, FIELD.width / 2, y + height * scale * 0.38, (isGoal ? 82 : 40) * scale, isGoal ? '#7c2d12' : '#f8fafc');
    drawText(state.bannerSub, FIELD.width / 2, y + height * scale * 0.76, isGoal ? 19 : 16, isGoal ? '#7c2d12' : '#cbd5e1', 'center', '600');
  }

  function drawTitleScreen(state) {
    context.fillStyle = 'rgba(2,6,23,0.55)';
    context.fillRect(0, 52, FIELD.width, FIELD.height - 52);
    drawRoundedPanel(290, 120, 700, 470, 20, 'rgba(15,23,42,0.94)');
    drawText('HARBOR KICKOFF', FIELD.width / 2, 178, 56, '#facc15');
    drawText('5v5 top-down soccer — Harbor Blues vs Ember Reds', FIELD.width / 2, 222, 19, '#e2e8f0', 'center', '600');
    drawText('Two 60-second halves. Outscore the Ember Reds!', FIELD.width / 2, 250, 16, '#94a3b8', 'center', '600');
    const lines = [
      'WASD / Arrows — move your highlighted player',
      'Shift — sprint (drains stamina; tired legs run slower)',
      'Mouse — aim passes and shots',
      'Left click / J — pass  ·  L — through ball into a forward run',
      'Hold Space / right-click — charge a shot; sweep mouse or A/D to curl it',
      'Q / Tab — switch player  ·  P — pause  ·  R — rematch',
      'Watch the run arrows: play the runner in, and mind every stamina bar.',
    ];
    lines.forEach((line, index) => {
      drawText(line, FIELD.width / 2, 296 + index * 30, 16.5, '#e2e8f0', 'center', '600');
    });
    drawRoundedPanel(FIELD.width / 2 - 190, 516, 380, 48, 10, '#2563eb');
    drawText('CLICK OR PRESS ENTER TO KICK OFF', FIELD.width / 2, 541, 17, '#ffffff');
  }

  function drawFullTimeScreen(state) {
    context.fillStyle = 'rgba(2,6,23,0.5)';
    context.fillRect(0, 52, FIELD.width, FIELD.height - 52);
    drawRoundedPanel(300, 108, 680, 492, 20, 'rgba(15,23,42,0.95)');
    drawText('FULL TIME', FIELD.width / 2, 152, 40, '#facc15');
    drawText(`${TEAMS[0].name}  ${state.score[0]} : ${state.score[1]}  ${TEAMS[1].name}`, FIELD.width / 2, 202, 27, '#f8fafc');
    const result = state.score[0] > state.score[1] ? 'HARBOR BLUES WIN — CHAMPIONS!' : state.score[0] < state.score[1] ? 'EMBER REDS WIN — REMATCH?' : 'A DRAW — SO CLOSE!';
    drawText(result, FIELD.width / 2, 238, 19, state.score[0] > state.score[1] ? '#86efac' : '#fca5a5');
    const rows = [
      ['Shots', state.stats.shots[0], state.stats.shots[1]],
      ['Shots on target', state.stats.shotsOnTarget[0], state.stats.shotsOnTarget[1]],
      ['Possession', `${possessionPercent(state, 0)}%`, `${possessionPercent(state, 1)}%`],
      ['Passes', state.stats.passes[0], state.stats.passes[1]],
      ['Tackles won', state.stats.tackles[0], state.stats.tackles[1]],
      ['Fouls', state.stats.fouls[0], state.stats.fouls[1]],
    ];
    drawText('HBR', FIELD.width / 2 - 170, 282, 15, '#93c5fd');
    drawText('EMB', FIELD.width / 2 + 170, 282, 15, '#fca5a5');
    rows.forEach((row, index) => {
      const y = 312 + index * 34;
      if (index % 2 === 0) drawRoundedPanel(FIELD.width / 2 - 240, y - 15, 480, 30, 6, 'rgba(30,41,59,0.8)');
      drawText(String(row[1]), FIELD.width / 2 - 170, y, 17, '#f8fafc');
      drawText(row[0], FIELD.width / 2, y, 15, '#cbd5e1', 'center', '600');
      drawText(String(row[2]), FIELD.width / 2 + 170, y, 17, '#f8fafc');
    });
    drawRoundedPanel(FIELD.width / 2 - 170, 532, 340, 46, 10, '#2563eb');
    drawText('PRESS R OR CLICK FOR REMATCH', FIELD.width / 2, 556, 16, '#ffffff');
  }

  function drawPausedScreen() {
    context.fillStyle = 'rgba(2,6,23,0.55)';
    context.fillRect(0, 52, FIELD.width, FIELD.height - 52);
    drawRoundedPanel(FIELD.width / 2 - 220, 290, 440, 140, 16, 'rgba(15,23,42,0.95)');
    drawText('PAUSED', FIELD.width / 2, 340, 36, '#f8fafc');
    drawText('Press P or click to resume', FIELD.width / 2, 385, 16, '#cbd5e1', 'center', '600');
  }

  /** Paint one frame: crowd, pitch, players, ball, effects, HUD, then any screen overlay. */
  function draw(state, screen) {
    tick += 1;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawCrowdStrip(state);
    drawPitch();
    drawRunIndicators(state);
    drawAimAndPower(state);
    const sorted = [...state.players].sort((a, b) => a.y - b.y);
    for (const player of sorted) {
      drawPlayer(player, state, state.players[state.activeIndex] === player && screen === SCREEN_PLAY);
    }
    drawBall(state);
    drawConfetti(state);
    drawScoreboard(state);
    drawBottomHud(state);
    if (screen === SCREEN_PLAY) drawBanner(state);
    if (screen === SCREEN_TITLE) drawTitleScreen(state);
    if (screen === SCREEN_PAUSED) drawPausedScreen();
    if (screen === SCREEN_OVER || state.phase === PHASE_FULLTIME) drawFullTimeScreen(state);
  }

  resizeRenderer();
  window.addEventListener('resize', resizeRenderer);
  return { draw, clientToLogical };
}
