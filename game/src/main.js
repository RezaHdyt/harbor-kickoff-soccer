// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps, and the renderer paints what is there. Screens: title, play,
// paused, full time. ?shot=kickoff|attack|goal|fulltime (with &seed=N) stages a
// frozen scene for screenshots; ?auto=1&fast=N lets the headless playtest run a
// whole match at speed. World events drive the synthesised match sounds.

import { STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_CROWD_GROAN, EVENT_FULLTIME, EVENT_GOAL, EVENT_KICK, EVENT_POST, EVENT_SAVE, EVENT_WHISTLE, PHASE_FULLTIME } from './world.js';
import { ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_RESTART, ACTION_SHOOT_PRESS, ACTION_SHOOT_RELEASE, ACTION_TACKLE, ACTION_THROUGH, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { autopilotIntent, stageShot } from './shots.js';
import { createMatchAudio } from './audio.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const autoPlay = params.get('auto') === '1';
const fastFactor = Math.max(1, Number.parseInt(params.get('fast') ?? '1', 10) || 1);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createMatchAudio();

function announce(message) {
  status.textContent = message;
}

/** Turn world event bits into whistle, kick, post and crowd sounds. */
function playEventSounds(events) {
  if (events & EVENT_GOAL) audio.playGoalCheer();
  if (events & EVENT_POST) audio.playPostPing();
  if (events & EVENT_CROWD_GROAN) audio.playCrowdGroan();
  if (events & EVENT_SAVE) audio.playKeeperSave();
  if (events & EVENT_KICK) audio.playKick(world.state.kickPower);
  if (events & EVENT_FULLTIME) audio.playWhistle(3);
  else if (events & EVENT_WHISTLE) audio.playWhistle(1);
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, renderer.clientToLogical);
  let screen = autoPlay ? SCREEN_PLAY : SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();

  function startMatch() {
    world.resetMatch();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlockAudio();
    audio.playWhistle(1);
    announce('Kick off. Harbor Blues versus Ember Reds. First half.');
  }

  function handleScreenActions(actions) {
    if (actions & ACTION_CONFIRM) audio.unlockAudio();
    if (screen === SCREEN_TITLE && (actions & ACTION_CONFIRM)) startMatch();
    else if (screen === SCREEN_OVER && (actions & (ACTION_CONFIRM | ACTION_RESTART))) startMatch();
    else if (screen === SCREEN_PLAY && (actions & ACTION_PAUSE)) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (screen === SCREEN_PAUSED && (actions & (ACTION_PAUSE | ACTION_CONFIRM))) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    } else if (screen === SCREEN_PLAY && (actions & ACTION_RESTART)) {
      startMatch();
    }
  }

  /** One simulation step: human input normally, the autopilot under ?auto=1. */
  function stepMatch() {
    let intent;
    let actions;
    if (autoPlay) {
      const pilot = autopilotIntent(world.state);
      intent = pilot.intent;
      actions = 0;
      if (pilot.actions.pass) actions |= ACTION_PASS;
      if (pilot.actions.through) actions |= ACTION_THROUGH;
      if (pilot.actions.tackle) actions |= ACTION_TACKLE;
      if (pilot.actions.shoot) {
        if (world.state.charging) {
          world.state.charge = 0.85;
          world.state.curl = (intent.aimY < world.state.ball.y ? -0.5 : 0.5) * world.state.attackDir[0];
          actions |= ACTION_SHOOT_RELEASE;
          intent.shootHeld = false;
        } else {
          actions |= ACTION_SHOOT_PRESS;
          intent.shootHeld = true;
        }
      }
    } else {
      intent = input.readIntent();
      actions = input.takeActions();
      handleScreenActions(actions);
      if (screen !== SCREEN_PLAY) return;
    }
    const events = world.step(STEP, intent, actions);
    playEventSounds(events);
    if (events & EVENT_GOAL) announce(`Goal! Harbor Blues ${world.state.score[0]}, Ember Reds ${world.state.score[1]}.`);
    if (world.state.phase === PHASE_FULLTIME && screen !== SCREEN_OVER) {
      screen = SCREEN_OVER;
      announce(`Full time. Harbor Blues ${world.state.score[0]}, Ember Reds ${world.state.score[1]}.`);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME) * fastFactor;
    last = now;
    if (screen === SCREEN_TITLE) {
      handleScreenActions(input.takeActions());
    }
    if (screen === SCREEN_PLAY || screen === SCREEN_OVER) {
      let guard = 0;
      while (accumulator >= STEP && guard < 600) {
        stepMatch();
        accumulator -= STEP;
        guard += 1;
        if (screen === SCREEN_PAUSED) break;
      }
      if (guard >= 600) accumulator = 0;
    } else if (screen === SCREEN_PAUSED) {
      handleScreenActions(input.takeActions());
      accumulator = 0;
    }
    renderer.draw(world.state, screen);
    window.__matchState = {
      phase: world.state.phase,
      half: world.state.half,
      clock: world.state.clock,
      score: [...world.state.score],
      stats: world.state.stats,
    };
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY && !autoPlay) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Harbor Kickoff. Press Enter or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
