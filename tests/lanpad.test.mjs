import test from 'node:test';
import assert from 'node:assert/strict';
import { createLanServer } from '../server.mjs';

async function withServer(fn) {
  const { server } = createLanServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test('LAN pad server: serves game + controller page and relays pad state', async () => {
  await withServer(async (base) => {
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /Bären Arena/);

    const controller = await fetch(`${base}/controller`);
    assert.equal(controller.status, 200);
    assert.match(await controller.text(), /Player 2 Controller/);

    const manifest = await fetch(`${base}/manifest.webmanifest`);
    assert.equal(manifest.status, 200);
    assert.match(manifest.headers.get('content-type') || '', /manifest\+json/);

    // No controller yet -> disconnected.
    let state = await (await fetch(`${base}/api/pad`)).json();
    assert.equal(state.connected, false);

    // Controller presses pass while moving and holding shoot.
    const post = await fetch(`${base}/api/pad`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ moveX: 0.5, moveY: -1, sprint: true, shootHeld: true, pass: true }),
    });
    assert.equal(post.status, 200);

    state = await (await fetch(`${base}/api/pad`)).json();
    assert.equal(state.connected, true);
    assert.equal(state.moveX, 0.5);
    assert.equal(state.moveY, -1);
    assert.equal(state.sprint, true);
    assert.equal(state.shootHeld, true);
    assert.equal(state.pass, true, 'one-shot pass delivered');

    // The queued one-shot is cleared after being read once.
    state = await (await fetch(`${base}/api/pad`)).json();
    assert.equal(state.pass, false);
    assert.equal(state.shootHeld, true, 'held state persists across reads');

    // Values are clamped to [-1, 1].
    await fetch(`${base}/api/pad`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ moveX: 99, moveY: -99 }),
    });
    state = await (await fetch(`${base}/api/pad`)).json();
    assert.equal(state.moveX, 1);
    assert.equal(state.moveY, -1);
  });
});
