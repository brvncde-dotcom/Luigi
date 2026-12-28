import test from 'node:test';
import assert from 'node:assert/strict';
import { mapGamepadState, GAMEPAD_DEADZONE } from '../src/gamepad.js';

function pad({ axes = [0, 0], pressed = [] } = {}) {
  return {
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
  };
}

test('gamepad mapping: stick inside deadzone does nothing, beyond it moves', () => {
  const idle = mapGamepadState(pad({ axes: [GAMEPAD_DEADZONE * 0.5, -GAMEPAD_DEADZONE * 0.5] }));
  assert.equal(idle.input.moveX, 0);
  assert.equal(idle.input.moveY, 0);
  const moved = mapGamepadState(pad({ axes: [0.8, -0.5] }));
  assert.equal(moved.input.moveX, 0.8);
  assert.equal(moved.input.moveY, -0.5);
});

test('gamepad mapping: stick + D-pad combine and clamp to unit length', () => {
  const m = mapGamepadState(pad({ axes: [1, 0], pressed: [12] })); // right + up
  assert.ok(m.input.moveX > 0);
  assert.ok(m.input.moveY < 0);
  assert.ok(Math.abs(Math.hypot(m.input.moveX, m.input.moveY) - 1) < 1e-9, 'diagonal is unit length');
  const dpad = mapGamepadState(pad({ pressed: [14, 13] })); // left + down
  assert.ok(Math.abs(dpad.input.moveX + Math.SQRT1_2) < 1e-9);
  assert.ok(Math.abs(dpad.input.moveY - Math.SQRT1_2) < 1e-9);
  const right = mapGamepadState(pad({ axes: [1, 0] }));
  assert.equal(right.input.moveX, 1);
});

test('gamepad mapping: face buttons map to pass/shoot/dribble/switch and are edge-triggered', () => {
  // 0 = bottom (A / Cross / Switch B), 1 = right (B / Circle / Switch A),
  // 2 = left (X / Square / Switch Y), 3 = top (Y / Triangle / Switch X).
  const first = mapGamepadState(pad({ pressed: [0, 1, 2, 3] }));
  assert.equal(first.input.passPressed, true);
  assert.equal(first.input.shootHeld, true);
  assert.equal(first.input.dribblePressed, true);
  assert.equal(first.input.switchPressed, true);

  // Holding the same buttons on the next poll does not re-trigger one-shots.
  const held = mapGamepadState(pad({ pressed: [0, 1, 2, 3] }), first.next);
  assert.equal(held.input.passPressed, false);
  assert.equal(held.input.dribblePressed, false);
  assert.equal(held.input.switchPressed, false);
  assert.equal(held.input.shootHeld, true, 'shoot stays held for charge');

  // Release + press again re-triggers.
  const up = mapGamepadState(pad({}), held.next);
  assert.equal(up.input.passPressed, false);
  const again = mapGamepadState(pad({ pressed: [0] }), up.next);
  assert.equal(again.input.passPressed, true);
});

test('gamepad mapping: RB/R1 or right trigger sprints', () => {
  const rb = mapGamepadState(pad({ pressed: [5] }));
  assert.equal(rb.input.sprint, true);
  assert.equal(rb.input.shootHeld, false);
  const rt = mapGamepadState(pad({ pressed: [7] }));
  assert.equal(rt.input.sprint, true);
  assert.equal(rt.input.shootHeld, true);
});
