// Input handling: keyboard (WASD / arrows, Shift, J, Space, Q, C, O, V, P,
// L, M, Esc, Enter), desktop dock buttons, pace buttons and touch controls
// (virtual joystick + hold-to-shoot buttons).
//
// All DOM event wiring lives here; `main.js` supplies the action callbacks.

export function createControls({ stage, input, actions }) {
  const $ = (id) => document.getElementById(id);

  const btnPass = $('btn-pass');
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
  const btnTouchSprint = $('btn-touch-sprint');
  const btnTouchCheer = $('btn-touch-cheer');
  const btnTouchOla = $('btn-touch-ola');
  const joystick = $('joystick');
  const knob = $('joystick-knob');
  const paceButtons = [...document.querySelectorAll('button[data-pace]')];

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
  function update() {
    const left = keys.has('KeyA') || keys.has('ArrowLeft');
    const right = keys.has('KeyD') || keys.has('ArrowRight');
    const up = keys.has('KeyW') || keys.has('ArrowUp');
    const down = keys.has('KeyS') || keys.has('ArrowDown');

    let mx = (right ? 1 : 0) - (left ? 1 : 0) + joyX;
    let my = (down ? 1 : 0) - (up ? 1 : 0) + joyY;
    const m = Math.hypot(mx, my);
    if (m > 1) {
      mx /= m;
      my /= m;
    }
    input.moveX = mx;
    input.moveY = my;
    input.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || btnSprintHeld || touchSprint;
    input.shootHeld = keys.has('Space') || keys.has('KeyK') || btnShootHeld || touchShootHeld;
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
    for (const el of [btnShoot, btnTouchShoot, btnTouchSprint, btnTouchPass, btnPass]) {
      el?.classList.remove('is-held');
    }
    input.moveX = 0;
    input.moveY = 0;
    input.sprint = false;
    input.shootHeld = false;
    input.passPressed = false;
    input.switchPressed = false;
  }

  // ---- Keyboard ------------------------------------------------------------
  const MOVE_CODES = new Set([
    'KeyW', 'KeyA', 'KeyS', 'KeyD',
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
      if (key === 'Escape' || code === 'KeyL' || key === 'l' || key === 'L') {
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

    if (key === 'Enter') {
      if (onControl) return;
      if (actions.fulltime()) {
        event.preventDefault();
        if (!event.repeat) actions.rematch();
      }
      return;
    }

    if (MOVE_CODES.has(code)) {
      if (code.startsWith('Arrow')) event.preventDefault();
      keys.add(code);
      update();
      return;
    }

    if (event.repeat) return;

    switch (code) {
      case 'KeyJ':
      case 'KeyX':
        event.preventDefault();
        input.passPressed = true;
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
      case 'KeyL':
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
      case 'KeyP':
        event.preventDefault();
        actions.cyclePace();
        break;
      default:
        // Some browsers report KeyK for shoot; treat it as an alternate.
        if (code === 'KeyK') {
          event.preventDefault();
          keys.add('KeyK');
          update();
        }
    }
  });

  window.addEventListener('keyup', (event) => {
    if (keys.delete(event.code)) update();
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
  bindTapButton(btnPass, passPress);
  bindTapButton(btnTouchPass, passPress);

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

  return { input, update, clear };
}
