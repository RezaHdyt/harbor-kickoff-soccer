// Keyboard and mouse input: reads the keys and pointer once per frame and hands the
// game a plain intent object (move direction, sprint, aim point, pass/shoot/tackle
// presses). One-shot presses are queued as action bits and consumed with takeActions.

export const ACTION_PASS = 1;
export const ACTION_SHOOT_PRESS = 2;
export const ACTION_SHOOT_RELEASE = 4;
export const ACTION_TACKLE = 8;
export const ACTION_SWITCH = 16;
export const ACTION_CONFIRM = 32;
export const ACTION_PAUSE = 64;
export const ACTION_RESTART = 128;
export const ACTION_THROUGH = 256;

const MOVE_KEYS = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

export function createInput(canvas, toLogical) {
  const held = new Set();
  const pointer = { x: 640, y: 360, inside: false };
  let queuedActions = 0;
  let shootHeld = false;
  // Sideways mouse travel since the last readIntent: sweeping the mouse while
  // a shot charges is how the player curls it (A/D works too, via curlKey).
  let curlDelta = 0;

  function queueAction(action) {
    queuedActions |= action;
  }

  function onKeyDown(event) {
    if (event.repeat) return;
    held.add(event.code);
    if (event.code === 'Space') {
      event.preventDefault();
      if (!shootHeld) { shootHeld = true; queueAction(ACTION_SHOOT_PRESS); }
      queueAction(ACTION_CONFIRM);
    }
    if (event.code === 'KeyJ') { queueAction(ACTION_PASS); queueAction(ACTION_TACKLE); }
    if (event.code === 'KeyL') queueAction(ACTION_THROUGH);
    if (event.code === 'KeyK') {
      if (!shootHeld) { shootHeld = true; queueAction(ACTION_SHOOT_PRESS); }
    }
    if (event.code === 'KeyQ' || event.code === 'Tab') { event.preventDefault(); queueAction(ACTION_SWITCH); }
    if (event.code === 'Enter') queueAction(ACTION_CONFIRM);
    if (event.code === 'KeyP' || event.code === 'Escape') queueAction(ACTION_PAUSE);
    if (event.code === 'KeyR') queueAction(ACTION_RESTART);
    if (MOVE_KEYS[event.code]) event.preventDefault();
  }

  function onKeyUp(event) {
    held.delete(event.code);
    if ((event.code === 'Space' || event.code === 'KeyK') && shootHeld) {
      shootHeld = false;
      queueAction(ACTION_SHOOT_RELEASE);
    }
  }

  function onPointerMove(event) {
    const point = toLogical(event.clientX, event.clientY);
    curlDelta += point.x - pointer.x;
    pointer.x = point.x;
    pointer.y = point.y;
    pointer.inside = true;
  }

  function onPointerDown(event) {
    onPointerMove(event);
    queueAction(ACTION_CONFIRM);
    if (event.button === 0) { queueAction(ACTION_PASS); queueAction(ACTION_TACKLE); }
    if (event.button === 2) {
      event.preventDefault();
      if (!shootHeld) { shootHeld = true; queueAction(ACTION_SHOOT_PRESS); }
    }
  }

  function onPointerUp(event) {
    if (event.button === 2 && shootHeld) {
      shootHeld = false;
      queueAction(ACTION_SHOOT_RELEASE);
    }
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    /** Current movement intent: direction (not normalised past 1), sprint flag, aim point. */
    readIntent() {
      let dx = 0;
      let dy = 0;
      for (const code of held) {
        const move = MOVE_KEYS[code];
        if (move) { dx += move[0]; dy += move[1]; }
      }
      const length = Math.hypot(dx, dy);
      if (length > 1) { dx /= length; dy /= length; }
      const swept = curlDelta;
      curlDelta = 0;
      return {
        dx,
        dy,
        sprint: held.has('ShiftLeft') || held.has('ShiftRight'),
        aimX: pointer.x,
        aimY: pointer.y,
        shootHeld,
        curlDelta: swept,
        curlKey: (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0) - (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0),
      };
    },
    /** The queued one-shot actions since the last call; reading clears the queue. */
    takeActions() {
      const actions = queuedActions;
      queuedActions = 0;
      return actions;
    },
  };
}
