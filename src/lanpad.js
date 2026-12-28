// Same-Wi-Fi LAN controller bridge (phone / tablet / handheld browser -> P2).
// Talks to the tiny built-in server (`server.mjs`): the game polls GET /api/pad
// and the controller page POSTs its state. When the game is hosted statically
// (e.g. GitHub Pages) the probe gets 404 and this module stays disabled.

const POLL_MS = 40;

function emptyInput() {
  return {
    moveX: 0,
    moveY: 0,
    sprint: false,
    shootHeld: false,
    passPressed: false,
    switchPressed: false,
    dribblePressed: false,
  };
}

export function createLanPad({ onChange } = {}) {
  let available = false;
  let connected = false;
  let started = false;
  let timer = 0;
  let inflight = false;
  let held = { moveX: 0, moveY: 0, sprint: false, shootHeld: false };
  let oneshot = { passPressed: false, switchPressed: false, dribblePressed: false };
  let last = { available: false, connected: false };

  function notify(force = false) {
    if (!force && last.available === available && last.connected === connected) return;
    last = { available, connected };
    if (typeof onChange === 'function') onChange({ available, connected });
  }

  async function poll() {
    if (inflight) return;
    inflight = true;
    try {
      const res = await fetch('/api/pad', { cache: 'no-store' });
      if (!res.ok) throw new Error(`lan pad ${res.status}`);
      const data = await res.json();
      available = true;
      if (data.connected) {
        const mx = Number(data.moveX);
        const my = Number(data.moveY);
        held = {
          moveX: Number.isFinite(mx) ? Math.max(-1, Math.min(1, mx)) : 0,
          moveY: Number.isFinite(my) ? Math.max(-1, Math.min(1, my)) : 0,
          sprint: Boolean(data.sprint),
          shootHeld: Boolean(data.shootHeld),
        };
        if (data.pass) oneshot.passPressed = true;
        if (data.switch) oneshot.switchPressed = true;
        if (data.dribble) oneshot.dribblePressed = true;
        connected = true;
      } else {
        held = { moveX: 0, moveY: 0, sprint: false, shootHeld: false };
        connected = false;
      }
      notify();
    } catch {
      // Server gone (static hosting or offline): stop polling, hide the row.
      available = false;
      connected = false;
      held = { moveX: 0, moveY: 0, sprint: false, shootHeld: false };
      notify();
      stop();
    } finally {
      inflight = false;
    }
  }

  function start() {
    if (started || typeof fetch !== 'function') return;
    started = true;
    timer = window.setInterval(poll, POLL_MS);
    poll();
  }

  function stop() {
    started = false;
    window.clearInterval(timer);
    timer = 0;
  }

  // Snapshot for the controls layer; one-shot presses are cleared on read.
  function read() {
    if (!available || !connected) return null;
    const out = {
      ...emptyInput(),
      moveX: held.moveX,
      moveY: held.moveY,
      sprint: held.sprint,
      shootHeld: held.shootHeld,
      passPressed: oneshot.passPressed,
      switchPressed: oneshot.switchPressed,
      dribblePressed: oneshot.dribblePressed,
    };
    oneshot = { passPressed: false, switchPressed: false, dribblePressed: false };
    return out;
  }

  return {
    start,
    stop,
    read,
    isAvailable: () => available,
    isConnected: () => connected,
  };
}
