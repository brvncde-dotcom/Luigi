// Input handling.
// Player 1 (Baercelona): arrows move, Left Shift sprint, P pass, D dribble,
//   Space shoot/tackle, Q switch.
// Player 2 (Bavaria Munich, only in "2 Players" mode): I/J/K/L move, Right
//   Shift sprint, U pass, H dribble, Enter shoot/tackle, N switch.
// Shared: C cheer, O La Ola, V 2D/3D, T pace, B toggle 1P/2P, G line-ups,
//   M sound, Esc close, Enter rematch at full-time.
// Also wires the desktop dock, pace/mode buttons and touch controls.
//
// All DOM event wiring lives here; `main.js` supplies the action callbacks.

import { createGamepadReader } from './gamepad.js';

export function createControls({ stage, input, input2, actions }) {
  const $ = (id) => document.getElementById(id);

  // Gamepads (Switch Pro / DualSense / DualShock / Xbox): first pad -> P1,
  // in 2 Players mode a second pad -> P2. Legend row appears while connected.
  const gamepads = createGamepadReader({
    onChange: (count) => {
      stage.classList.toggle('has-gamepad', count > 0);
      if (typeof actions.gamepadsChanged === 'function') actions.gamepadsChanged(count);
    },
  });

  const btnPass = $('btn-pass');
  const btnDribble = $('btn-dribble');
  const btnShoot = $('btn-shoot');
  const btnCheer = $('btn-cheer');
  const btnOla = $('btn-ola');
  const btnLineups = $('btn-lineups');
  const btnSound = $('btn-sound');
  const btnView3d = $('btn-view3d');
  const btnCloseLineups = $('btn-close-lineups');
  const btnRematch = $('btn-rematch');
  const scrim = $('scrim');

  const btnTouchShoot = $('btn-touch-shoot');
  const btnTouchPass = $('btn-touch-pass');
  const btnTouchDribble = $('btn-touch-dribble');
  const btnTouchSprint = $('btn-touch-sprint');
  const btnTouchCheer = $('btn-touch-cheer');
  const btnTouchOla = $('btn-touch-ola');
  const joystick = $('joystick');
  const knob = $('joystick-knob');
  const paceButtons = [...document.querySelectorAll('button[data-pace]')];
  const modeButtons = [...document.querySelectorAll('button[data-mode]')];

  const keys = new Set();
  let joyX = 0;
  let joyY = 0;
  let joyPointer = null;
  let joyCx = 0;
  let joyCy = 0;
  let joyRadius = 36;

  let btnShootHeld = false;
  let btnSprintHeld = false;
  let touchShootHeld = false;
  let touchSprint = false;

  // ---- Is this a touch device? Show the touch HUD right away if so. -------
  const coarse = window.matchMedia('(pointer: coarse)').matches
    || window.matchMedia('(hover: none)').matches;
  if (coarse) stage.classList.add('is-touch');

  function enableTouch() {
    if (!stage.classList.contains('is-touch')) stage.classList.add('is-touch');
  }

  // ---- Input aggregation ---------------------------------------------------
  function clampVec(x, y) {
    const m = Math.hypot(x, y);
    if (m > 1) return [x / m, y / m];
    return [x, y];
  }

  // Called once per frame (and on input events) so gamepads and the LAN pad
  // are polled continuously. Keyboard one-shot flags are only ever set here
  // (never cleared) — the engine clears them when it consumes the step.
  function update() {
    const manual = actions.manualMode();
    const pads = gamepads.poll();
    const pad1 = pads.length > 0 ? gamepads.consume(pads[0].index) : null;
    const pad2 = manual && pads.length > 1 ? gamepads.consume(pads[1].index) : null;
    const lan = typeof actions.readLanPad === 'function' ? actions.readLanPad() : null;

    // Player 1 — arrow keys, touch joystick, gamepad 1.
    const left = keys.has('ArrowLeft');
    const right = keys.has('ArrowRight');
    const up = keys.has('ArrowUp');
    const down = keys.has('ArrowDown');

    let mx = (right ? 1 : 0) - (left ? 1 : 0) + joyX + (pad1 ? pad1.moveX : 0);
    let my = (down ? 1 : 0) - (up ? 1 : 0) + joyY + (pad1 ? pad1.moveY : 0);
    [mx, my] = clampVec(mx, my);
    input.moveX = mx;
    input.moveY = my;
    input.sprint = keys.has('ShiftLeft')
      || (!manual && keys.has('ShiftRight'))
      || btnSprintHeld
      || touchSprint
      || Boolean(pad1 && pad1.sprint);
    input.shootHeld = keys.has('Space') || btnShootHeld || touchShootHeld
      || Boolean(pad1 && pad1.shootHeld);
    if (pad1) {
      if (pad1.passPressed) input.passPressed = true;
      if (pad1.dribblePressed) input.dribblePressed = true;
      if (pad1.switchPressed) input.switchPressed = true;
    }

    // Player 2 — IJKL + Right Shift + Enter (keyboard), gamepad 2, LAN pad.
    if (manual) {
      let mx2 = (keys.has('KeyL') ? 1 : 0) - (keys.has('KeyJ') ? 1 : 0)
        + (pad2 ? pad2.moveX : 0) + (lan ? lan.moveX : 0);
      let my2 = (keys.has('KeyK') ? 1 : 0) - (keys.has('KeyI') ? 1 : 0)
        + (pad2 ? pad2.moveY : 0) + (lan ? lan.moveY : 0);
      [mx2, my2] = clampVec(mx2, my2);
      input2.moveX = mx2;
      input2.moveY = my2;
      input2.sprint = keys.has('ShiftRight')
        || Boolean(pad2 && pad2.sprint)
        || Boolean(lan && lan.sprint);
      input2.shootHeld = keys.has('Enter')
        || Boolean(pad2 && pad2.shootHeld)
        || Boolean(lan && lan.shootHeld);
      if (pad2) {
        if (pad2.passPressed) input2.passPressed = true;
        if (pad2.dribblePressed) input2.dribblePressed = true;
        if (pad2.switchPressed) input2.switchPressed = true;
      }
      if (lan) {
        if (lan.passPressed) input2.passPressed = true;
        if (lan.dribblePressed) input2.dribblePressed = true;
        if (lan.switchPressed) input2.switchPressed = true;
      }
    } else {
      input2.moveX = 0;
      input2.moveY = 0;
      input2.sprint = false;
      input2.shootHeld = false;
    }
  }

  function clear() {
    keys.clear();
    joyPointer = null;
    joyX = 0;
    joyY = 0;
    if (knob) knob.style.transform = 'translate(0px, 0px)';
    btnShootHeld = false;
    btnSprintHeld = false;
    touchShootHeld = false;
    touchSprint = false;
    for (const el of [btnShoot, btnTouchShoot, btnTouchSprint, btnTouchPass, btnTouchDribble, btnPass, btnDribble]) {
      el?.classList.remove('is-held');
    }
    input.moveX = 0;
    input.moveY = 0;
    input.sprint = false;
    input.shootHeld = false;
    input.passPressed = false;
    input.switchPressed = false;
    input.dribblePressed = false;
    input2.moveX = 0;
    input2.moveY = 0;
    input2.sprint = false;
    input2.shootHeld = false;
    input2.passPressed = false;
    input2.switchPressed = false;
    input2.dribblePressed = false;
  }

  // ---- Keyboard ------------------------------------------------------------
  const MOVE_CODES = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
    'ShiftLeft', 'ShiftRight',
  ]);

  function isControlTarget(target) {
    return target instanceof Element
      && Boolean(target.closest('button, a, input, textarea, select, [contenteditable="true"]'));
  }

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const code = event.code;
    const key = event.key;
    const onControl = isControlTarget(event.target);

    // Line-up drawer is modal: only close shortcuts are handled here.
    if (actions.drawerOpen()) {
      if (key === 'Escape' || code === 'KeyG' || key === 'g' || key === 'G') {
        event.preventDefault();
        actions.closeLineups();
      }
      return;
    }

    if (code === 'Space' || key === ' ') {
      if (onControl) return; // let the focused button handle Space
      event.preventDefault();
      if (!event.repeat) {
        keys.add('Space');
        update();
      }
      return;
    }

    if (code === 'Enter' || code === 'NumpadEnter') {
      if (onControl) return;
      if (actions.fulltime()) {
        event.preventDefault();
        if (!event.repeat) actions.rematch();
        return;
      }
      // Player 2 shoot / tackle (hold to charge, release to fire).
      if (actions.manualMode()) {
        event.preventDefault();
        if (!event.repeat) {
          keys.add('Enter');
          update();
        }
      }
      return;
    }

    // Player 2 movement (IJKL) — only in 2 Players (both manual) mode.
    if (actions.manualMode() && (code === 'KeyI' || code === 'KeyJ' || code === 'KeyK' || code === 'KeyL')) {
      event.preventDefault();
      keys.add(code);
      update();
      return;
    }

    if (MOVE_CODES.has(code)) {
      if (code.startsWith('Arrow')) event.preventDefault();
      keys.add(code);
      update();
      return;
    }

    if (event.repeat) return;

    // Player 2 one-shot actions (U pass, H dribble, N switch).
    if (actions.manualMode()) {
      if (code === 'KeyU') {
        event.preventDefault();
        input2.passPressed = true;
        return;
      }
      if (code === 'KeyH') {
        event.preventDefault();
        input2.dribblePressed = true;
        return;
      }
      if (code === 'KeyN') {
        event.preventDefault();
        input2.switchPressed = true;
        return;
      }
    }

    switch (code) {
      case 'KeyP':
        event.preventDefault();
        input.passPressed = true;
        break;
      case 'KeyD':
        event.preventDefault();
        input.dribblePressed = true;
        break;
      case 'KeyQ':
        event.preventDefault();
        input.switchPressed = true;
        break;
      case 'KeyC':
        event.preventDefault();
        actions.cheer();
        break;
      case 'KeyO':
        event.preventDefault();
        actions.ola();
        break;
      case 'KeyG':
        event.preventDefault();
        actions.openLineups();
        break;
      case 'KeyM':
        event.preventDefault();
        actions.toggleSound();
        break;
      case 'KeyV':
        event.preventDefault();
        actions.toggleView3d();
        break;
      case 'KeyT':
        event.preventDefault();
        actions.cyclePace();
        break;
      case 'KeyB':
        event.preventDefault();
        actions.toggleManualMode();
        break;
      default:
        break;
    }
  });

  window.addEventListener('keyup', (event) => {
    const code = event.code === 'NumpadEnter' ? 'Enter' : event.code;
    if (keys.delete(code)) update();
  });

  // ---- Hold buttons (Shoot / Sprint) --------------------------------------
  function makeHoldButton(el, onChange, onTap) {
    if (!el) return;
    let pointerId = null;

    el.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (pointerId !== null) return;
      if (event.pointerType === 'touch') enableTouch();
      pointerId = event.pointerId;
      try {
        el.setPointerCapture(pointerId);
      } catch {
        // ignore
      }
      el.classList.add('is-held');
      onChange(true);
      update();
      event.preventDefault();
    });

    const release = (event) => {
      if (pointerId === null) return;
      if (event.pointerId !== undefined && event.pointerId !== pointerId) return;
      pointerId = null;
      el.classList.remove('is-held');
      onChange(false);
      update();
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('lostpointercapture', release);

    // Keyboard activation (Enter / Space on the focused button) or a plain
    // accessibility click: perform a short charged tap.
    el.addEventListener('click', (event) => {
      if (event.detail !== 0) return;
      if (onTap) {
        onTap();
        return;
      }
      el.classList.add('is-held');
      onChange(true);
      update();
      window.setTimeout(() => {
        el.classList.remove('is-held');
        onChange(false);
        update();
      }, 160);
    });
  }

  makeHoldButton(btnShoot, (held) => { btnShootHeld = held; });
  makeHoldButton(btnTouchShoot, (held) => { touchShootHeld = held; }, () => {
    // Assistive tap: a short charged shot.
    touchShootHeld = true;
    update();
    window.setTimeout(() => { touchShootHeld = false; update(); }, 160);
  });
  makeHoldButton(btnTouchSprint, (held) => { touchSprint = held; });

  // ---- Tap buttons (Pass / crowd / menus) ----------------------------------
  function bindTapButton(el, onPress, options = {}) {
    if (!el) return;
    el.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (event.pointerType === 'touch') enableTouch();
      el.classList.add('is-held');
      onPress(event);
      event.preventDefault();
    });
    const release = () => el.classList.remove('is-held');
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('pointerleave', release);
    el.addEventListener('click', (event) => {
      if (event.detail === 0) onPress(event);
      if (options.blurOnPointer && event.detail > 0) el.blur();
    });
  }

  const passPress = () => {
    input.passPressed = true;
  };
  const dribblePress = () => {
    input.dribblePressed = true;
  };
  bindTapButton(btnPass, passPress);
  bindTapButton(btnTouchPass, passPress);
  bindTapButton(btnDribble, dribblePress);
  bindTapButton(btnTouchDribble, dribblePress);

  function bindClick(el, handler, options = {}) {
    if (!el) return;
    el.addEventListener('click', (event) => {
      if (options.blurOnPointer && event.detail > 0) el.blur();
      handler(event);
    });
  }

  bindClick(btnCheer, () => actions.cheer(), { blurOnPointer: true });
  bindClick(btnOla, () => actions.ola(), { blurOnPointer: true });
  bindClick(btnTouchCheer, () => actions.cheer());
  bindClick(btnTouchOla, () => actions.ola());
  bindClick(btnLineups, () => actions.openLineups(), { blurOnPointer: true });
  bindClick(btnSound, () => actions.toggleSound(), { blurOnPointer: true });
  bindClick(btnView3d, () => actions.toggleView3d(), { blurOnPointer: true });
  for (const btn of paceButtons) {
    bindClick(btn, () => actions.setPace(btn.dataset.pace), { blurOnPointer: true });
  }
  for (const btn of modeButtons) {
    bindClick(btn, () => actions.setMode(btn.dataset.mode), { blurOnPointer: true });
  }
  bindClick(btnCloseLineups, () => actions.closeLineups());
  bindClick(scrim, () => actions.closeLineups());
  bindClick(btnRematch, () => actions.rematch(), { blurOnPointer: true });

  // ---- Virtual joystick ----------------------------------------------------
  function joystickMove(event) {
    if (event.pointerId !== joyPointer) return;
    let dx = event.clientX - joyCx;
    let dy = event.clientY - joyCy;
    const dist = Math.hypot(dx, dy);
    if (dist > joyRadius) {
      dx = (dx / dist) * joyRadius;
      dy = (dy / dist) * joyRadius;
    }
    if (knob) knob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    const nx = dx / joyRadius;
    const ny = dy / joyRadius;
    if (Math.hypot(nx, ny) < 0.14) {
      joyX = 0;
      joyY = 0;
    } else {
      joyX = nx;
      joyY = ny;
    }
    update();
  }

  if (joystick) {
    joystick.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (joyPointer !== null) return;
      enableTouch();
      joyPointer = event.pointerId;
      const rect = joystick.getBoundingClientRect();
      joyCx = rect.left + rect.width / 2;
      joyCy = rect.top + rect.height / 2;
      joyRadius = Math.max(24, rect.width * 0.33);
      try {
        joystick.setPointerCapture(joyPointer);
      } catch {
        // ignore
      }
      joystickMove(event);
      event.preventDefault();
    });
    joystick.addEventListener('pointermove', joystickMove);
    const joyEnd = (event) => {
      if (event.pointerId !== joyPointer) return;
      joyPointer = null;
      joyX = 0;
      joyY = 0;
      if (knob) knob.style.transform = 'translate(0px, 0px)';
      update();
    };
    joystick.addEventListener('pointerup', joyEnd);
    joystick.addEventListener('pointercancel', joyEnd);
    joystick.addEventListener('lostpointercapture', joyEnd);
  }

  // Any real touch reveals the touch controls (covers hybrid devices).
  window.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch') enableTouch();
  }, { capture: true, passive: true });

  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clear();
  });

  return { input, input2, update, clear };
}
