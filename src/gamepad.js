// Gamepad support (Gamepad API, W3C "standard" mapping).
// Works with Nintendo Switch Pro Controller, DualSense, DualShock 4/5 and
// Xbox controllers over Bluetooth or USB. Standard mapping is position-based:
//   0 = bottom face button  -> Pass      (A / Cross / Switch B)
//   1 = right face button   -> Shoot     (B / Circle / Switch A, hold to charge)
//   2 = left face button    -> Dribble   (X / Square / Switch Y)
//   3 = top face button     -> Switch    (Y / Triangle / Switch X)
//   5/7 = RB/R1 or RT/R2    -> Sprint
//   left stick (axes 0/1) or D-pad (12..15) -> Move
// The module is DOM-free for the pure mapper so it can be unit-tested in Node.

export const GAMEPAD_DEADZONE = 0.22;

function buttonValue(buttons, i) {
  const b = buttons && buttons[i];
  if (b == null) return 0;
  if (typeof b === 'number') return Math.max(0, Math.min(1, b));
  if (typeof b.value === 'number' && b.value > 0) return Math.max(0, Math.min(1, b.value));
  return b.pressed ? 1 : 0;
}

function buttonDown(buttons, i) {
  const b = buttons && buttons[i];
  if (b == null) return false;
  if (typeof b === 'number') return b > 0.5;
  return Boolean(b.pressed) || (typeof b.value === 'number' && b.value > 0.5);
}

// Map one polled gamepad snapshot to the engine's input shape.
// `prev` is the previous `next` snapshot (for edge-triggered press flags).
export function mapGamepadState(pad, prev = {}) {
  const buttons = pad && pad.buttons ? pad.buttons : [];
  const axes = pad && pad.axes ? pad.axes : [];

  const rawX = Number.isFinite(axes[0]) ? axes[0] : 0;
  const rawY = Number.isFinite(axes[1]) ? axes[1] : 0;
  let mx = Math.abs(rawX) > GAMEPAD_DEADZONE ? rawX : 0;
  let my = Math.abs(rawY) > GAMEPAD_DEADZONE ? rawY : 0;
  mx += (buttonDown(buttons, 15) ? 1 : 0) - (buttonDown(buttons, 14) ? 1 : 0);
  my += (buttonDown(buttons, 13) ? 1 : 0) - (buttonDown(buttons, 12) ? 1 : 0);
  const m = Math.hypot(mx, my);
  if (m > 1) {
    mx /= m;
    my /= m;
  }

  const pass = buttonDown(buttons, 0);
  const shoot = buttonDown(buttons, 1) || buttonValue(buttons, 7) > 0.4;
  const dribble = buttonDown(buttons, 2);
  const sw = buttonDown(buttons, 3);
  const sprint = buttonDown(buttons, 5) || buttonValue(buttons, 7) > 0.4;

  return {
    input: {
      moveX: mx,
      moveY: my,
      sprint,
      shootHeld: shoot,
      passPressed: pass && !prev.pass,
      dribblePressed: dribble && !prev.dribble,
      switchPressed: sw && !prev.sw,
    },
    next: { pass, shoot, dribble, sw },
  };
}

// Live reader for connected gamepads. Keeps per-pad previous-button state and
// edge-triggered one-shot flags until the engine consumes them.
export function createGamepadReader({ onChange } = {}) {
  const states = new Map(); // pad.index -> { prev, input, id }
  let lastCount = -1;
  let attached = false;

  function rawPads() {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
    let list = [];
    try {
      list = navigator.getGamepads() || [];
    } catch {
      return [];
    }
    return [...list].filter(Boolean);
  }

  function sync(onChangeCb) {
    const pads = rawPads();
    const seen = new Set();
    for (const pad of pads) {
      seen.add(pad.index);
      const id = pad.id || `pad-${pad.index}`;
      const mapped = mapGamepadState(pad, states.get(pad.index)?.prev || {});
      states.set(pad.index, { prev: mapped.next, input: mapped.input, id });
    }
    for (const idx of [...states.keys()]) {
      if (!seen.has(idx)) states.delete(idx);
    }
    if (pads.length !== lastCount) {
      lastCount = pads.length;
      if (typeof onChangeCb === 'function') onChangeCb(pads.length);
    }
    return pads;
  }

  function attach() {
    if (attached || typeof window === 'undefined') return;
    attached = true;
    window.addEventListener('gamepadconnected', () => {
      sync(onChange);
    });
    window.addEventListener('gamepaddisconnected', () => {
      sync(onChange);
    });
  }

  return {
    // Poll every connected pad; returns an array of input objects ordered by
    // pad index. Call once per frame (one-shot flags stay set until read).
    poll() {
      attach();
      const pads = rawPads();
      // If a pad vanished, drop it so the UI updates even without an event.
      sync(onChange);
      const out = [];
      for (const pad of pads) {
        const s = states.get(pad.index);
        if (s) out.push({ index: pad.index, id: pad.id || s.id, input: s.input });
      }
      out.sort((a, b) => a.index - b.index);
      return out;
    },
    count() {
      return states.size;
    },
    consume(padIndex) {
      const s = states.get(padIndex);
      if (!s) return null;
      const out = s.input;
      // Clear one-shot flags after the caller copies them into the engine input.
      s.input = {
        ...s.input,
        passPressed: false,
        dribblePressed: false,
        switchPressed: false,
      };
      return out;
    },
  };
}
