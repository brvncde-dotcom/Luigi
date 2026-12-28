import { TEAMS, TEAM_ORDER, PACE_PRESETS, PACE_ORDER } from './config.js';
import { generateCrowd } from './crowd-model.js';
import { bakeCrowdLayers } from './crowd.js';
import { createStadiumRenderer, drawScoreboardOverlay } from './stadium.js';
import { createView3DRenderer } from './view3d.js';
import { CrowdAudio } from './audio.js';
import { drawCrest } from './crests.js';
import { clamp } from './utils.js';
import {
  createMatch,
  stepMatch,
  createEmptyInput,
  getUserPlayer,
  getUser2Player,
  setAwayManual,
  formatClock,
  phaseLabel,
} from './match.js';
import { createControls } from './controls.js';
import { createLanPad } from './lanpad.js';

const stage = document.getElementById('stage');
const canvas = document.getElementById('scene');
const ctx = canvas.getContext('2d', { alpha: false });
if (!ctx) throw new Error('Canvas 2D is not supported in this browser.');

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const INITIAL_SEED = 20261227;
const crowd = generateCrowd();
bakeCrowdLayers(crowd, 2);
const renderer = createStadiumRenderer(crowd);
const view3d = createView3DRenderer();
const audio = new CrowdAudio();
const urlParams = new URLSearchParams(window.location.search);
const initialView3D = urlParams.get('view') === '3d';
const initialPace = PACE_PRESETS[urlParams.get('pace')] ? urlParams.get('pace') : 'medium';
// mode=2p deep link starts in both-teams-manual mode.
const initialMode = urlParams.get('mode') === '2p' ? 'manual' : 'auto';
const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

const inputState = createEmptyInput();
const input2State = createEmptyInput();
let controls = null;

let drawerOpen = false;
let lastFocus = null;
let rematchCount = 0;

const app = {
  time: 0,
  cheerStart: -Infinity,
  waveStart: -Infinity,
  reducedMotion: motionQuery.matches,
  soundOn: false,
  view3d: initialView3D,
  pace: initialPace,
  playMode: initialMode,
  match: createMatch({ seed: INITIAL_SEED, awayManual: initialMode === 'manual' }),
};

// DOM references.
const btnCheer = document.getElementById('btn-cheer');
const btnOla = document.getElementById('btn-ola');
const btnLineups = document.getElementById('btn-lineups');
const btnSound = document.getElementById('btn-sound');
const btnView3d = document.getElementById('btn-view3d');
const btnCloseLineups = document.getElementById('btn-close-lineups');
const btnRematch = document.getElementById('btn-rematch');
const legendEl = document.getElementById('legend');
const drawer = document.getElementById('lineups');
const scrim = document.getElementById('scrim');
const lineupsBody = document.getElementById('lineups-body');
const banner = document.getElementById('match-banner');
const bannerKicker = document.getElementById('banner-kicker');
const bannerTitle = document.getElementById('banner-title');
const bannerDetail = document.getElementById('banner-detail');
const toastEl = document.getElementById('match-toast');

// ---------------------------------------------------------------------------
// Viewport & render loop
// ---------------------------------------------------------------------------

let cw = 0;
let ch = 0;
let dpr = 1;
let view = null;
let backdrop = null;
let backdrop3d = null;

function resize() {
  cw = Math.max(1, window.innerWidth);
  ch = Math.max(1, window.innerHeight);
  dpr = clamp(window.devicePixelRatio || 1, 1, 2);
  const bw = Math.max(1, Math.round(cw * dpr));
  const bh = Math.max(1, Math.round(ch * dpr));
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const result = renderer.ensureBackdrop({ cw, ch, dpr });
  backdrop = result.backdrop;
  view = result.view;
  if (app.view3d) {
    backdrop3d = view3d.ensureBackdrop({ cw, ch, dpr, view });
  }
}

let resizeTimer = 0;
function scheduleResize() {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(resize, 80);
}

window.addEventListener('resize', scheduleResize);
window.addEventListener('orientationchange', scheduleResize);

if (typeof motionQuery.addEventListener === 'function') {
  motionQuery.addEventListener('change', (event) => {
    app.reducedMotion = event.matches;
  });
}

let lastFrame = performance.now();
let started = false;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
  lastFrame = now;
  app.time += dt;

  // Pause the match while the line-up drawer is open. Pace scales the whole
  // simulation step (players, ball, timers and the match clock). controls.update()
  // polls gamepads + the LAN pad every frame before the engine step.
  if (!drawerOpen && controls) {
    controls.update();
    const pace = PACE_PRESETS[app.pace] || PACE_PRESETS.medium;
    stepMatch(app.match, dt * pace.multiplier, controls.input, controls.input2);
    handleMatchEvents();
  }

  if (backdrop && view) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    const s = dpr * view.scale;
    if (app.view3d) {
      if (!backdrop3d) backdrop3d = view3d.ensureBackdrop({ cw, ch, dpr, view });
      ctx.drawImage(backdrop3d, 0, 0);
      ctx.setTransform(s, 0, 0, s, dpr * view.ox, dpr * view.oy);
      view3d.render(ctx, app, app.time);
      drawScoreboardOverlay(ctx, app, app.time);
    } else {
      ctx.drawImage(backdrop, 0, 0);
      ctx.setTransform(s, 0, 0, s, dpr * view.ox, dpr * view.oy);
      renderer.render(ctx, app, app.time);
    }

    if (!started) {
      started = true;
      stage.classList.add('is-ready');
    }
  }

  requestAnimationFrame(frame);
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) lastFrame = performance.now();
});

// ---------------------------------------------------------------------------
// Banner / toast
// ---------------------------------------------------------------------------

let bannerTimer = 0;
let toastTimer = 0;

function showBanner({ kicker, title, detail = '', tone = 'neutral', hold = 2400, rematch = false }) {
  if (!banner) return;
  window.clearTimeout(bannerTimer);
  bannerKicker.textContent = kicker;
  bannerTitle.textContent = title;
  bannerDetail.textContent = detail;
  banner.classList.remove('tone-home', 'tone-away', 'tone-neutral');
  banner.classList.add(`tone-${tone}`);
  if (btnRematch) btnRematch.hidden = !rematch;
  banner.dataset.rematch = rematch ? 'true' : 'false';
  banner.classList.add('is-visible');
  if (!rematch) {
    bannerTimer = window.setTimeout(() => {
      banner.classList.remove('is-visible');
    }, hold);
  }
}

function hideBanner() {
  if (!banner) return;
  window.clearTimeout(bannerTimer);
  banner.classList.remove('is-visible');
  banner.dataset.rematch = 'false';
  if (btnRematch) btnRematch.hidden = true;
}

function showToast(text, hold = 1200) {
  if (!toastEl) return;
  window.clearTimeout(toastTimer);
  toastEl.textContent = text;
  toastEl.classList.add('is-visible');
  toastTimer = window.setTimeout(() => toastEl.classList.remove('is-visible'), hold);
}

function showKickoffBanner() {
  const manual = app.playMode === 'manual';
  showBanner({
    kicker: 'KICK-OFF',
    title: manual ? '2 Players: Baercelona vs Bavaria Munich' : 'Baercelona get us underway',
    detail: manual
      ? 'P1: arrows · P pass · D dribble · Space shoot   |   P2: IJKL · U pass · H dribble · Enter shoot'
      : 'You control Baercelona  ·  Beat Bavaria Munich',
    tone: 'home',
    hold: manual ? 3200 : 2500,
  });
}

// ---------------------------------------------------------------------------
// Crowd & audio actions
// ---------------------------------------------------------------------------

function pulseButton(btn) {
  if (!btn) return;
  btn.classList.remove('is-fired');
  // Force a reflow so the animation restarts on repeated presses.
  void btn.offsetWidth;
  btn.classList.add('is-fired');
  window.setTimeout(() => btn.classList.remove('is-fired'), 460);
}

function triggerCheer(options = {}) {
  app.cheerStart = app.time;
  audio.cheer();
  pulseButton(btnCheer);
  if (options.horn) audio.goalHorn();
}

function triggerOla() {
  app.waveStart = app.time;
  audio.ola();
  pulseButton(btnOla);
}

// ---- 2D / 3D view switch ---------------------------------------------------

function setView3D(enabled, options = {}) {
  const next = Boolean(enabled);
  const changed = app.view3d !== next;
  app.view3d = next;
  stage.classList.toggle('view-3d', next);
  if (btnView3d) {
    btnView3d.setAttribute('aria-pressed', String(next));
    btnView3d.title = next ? 'Switch to 2D view (V)' : 'Switch to 3D view (V)';
  }
  if (next && view) {
    backdrop3d = view3d.ensureBackdrop({ cw, ch, dpr, view });
  }
  if (changed) {
    lastFrame = performance.now();
    if (options.announce !== false) {
      showToast(next ? '3D view on' : '2D view on', 1000);
    }
  }
}

function toggleView3D() {
  setView3D(!app.view3d);
}

// ---- Match pace: Slow / Medium / High --------------------------------------

function setPace(pace, options = {}) {
  const preset = PACE_PRESETS[pace];
  if (!preset) return;
  const changed = app.pace !== pace;
  app.pace = pace;
  stage.dataset.pace = pace;
  for (const btn of document.querySelectorAll('button[data-pace]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.pace === pace));
  }
  if (changed && options.announce !== false) {
    showToast(`Match pace: ${preset.label} (${preset.multiplier}×)`, 1000);
  }
}

function cyclePace() {
  const idx = PACE_ORDER.indexOf(app.pace);
  setPace(PACE_ORDER[(idx + 1 + PACE_ORDER.length) % PACE_ORDER.length]);
}

// ---- Play mode: 1P vs AI (one team auto) <-> 2 Players (both manual) -------

function setPlayMode(mode, options = {}) {
  const next = mode === 'manual' ? 'manual' : 'auto';
  const changed = app.playMode !== next;
  app.playMode = next;
  stage.classList.toggle('mode-manual', next === 'manual');
  for (const btn of document.querySelectorAll('button[data-mode]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === next));
  }
  setAwayManual(app.match, next === 'manual');
  controls?.clear();
  if (changed && options.announce !== false) {
    showToast(
      next === 'manual'
        ? '2 Players · P1 Baercelona (arrows)  ·  P2 Bavaria Munich (IJKL)'
        : '1P vs AI · Bavaria Munich is AI again',
      1700,
    );
  }
  lastFrame = performance.now();
}

function togglePlayMode() {
  setPlayMode(app.playMode === 'manual' ? 'auto' : 'manual');
}

async function toggleSound(force) {
  const want = typeof force === 'boolean' ? force : !app.soundOn;
  const on = await audio.setEnabled(want);
  app.soundOn = on;

  if (btnSound) {
    btnSound.setAttribute('aria-pressed', String(on));
    btnSound.title = on ? 'Mute crowd sound (M)' : 'Turn crowd sound on (M)';
    const label = btnSound.querySelector('.chip-btn__label');
    if (label) label.textContent = on ? 'Sound on' : 'Sound off';
  }
  if (want && !on && !audio.supported) {
    showToast('Crowd sound is not supported here', 1600);
  }
  return on;
}

function handleMatchEvents() {
  const m = app.match;
  for (const ev of m.events.splice(0)) {
    if (ev.type === 'goal') {
      const teamName = ev.team === 'home' ? TEAMS.baercelona.displayName : TEAMS.bavaria.displayName;
      showBanner({
        kicker: 'GOAL!',
        title: `${teamName} score!`,
        detail: `${ev.ownGoal ? 'Own goal · ' : ''}${ev.scorerName} (#${ev.scorerNumber}) · ${ev.minute}' · ${ev.score.home} : ${ev.score.away}`,
        tone: ev.team,
        hold: 2550,
      });
      triggerCheer({ horn: true });
    } else if (ev.type === 'save') {
      showToast(`Save! ${ev.keeper}`, 1050);
      audio.ooh();
    } else if (ev.type === 'halftime') {
      showBanner({
        kicker: 'HALF-TIME',
        title: `${ev.score.home} : ${ev.score.away}`,
        detail: `${TEAMS.baercelona.displayName} vs ${TEAMS.bavaria.displayName}`,
        tone: 'neutral',
        hold: 2150,
      });
      audio.whistle(false);
    } else if (ev.type === 'secondHalf') {
      showBanner({
        kicker: 'SECOND HALF',
        title: 'Bavaria Munich kick off',
        detail: 'Back under way at the Bären Arena',
        tone: 'neutral',
        hold: 1700,
      });
    } else if (ev.type === 'fulltime') {
      const { home, away } = ev.score;
      const tone = home > away ? 'home' : away > home ? 'away' : 'neutral';
      const detail = home > away
        ? 'Baercelona win at the Bären Arena!'
        : away > home
          ? 'Bavaria Munich take the win!'
          : 'A hard-fought draw at the Bären Arena';
      showBanner({
        kicker: 'FULL-TIME',
        title: `${home} : ${away}`,
        detail,
        tone,
        rematch: true,
      });
      triggerCheer();
      audio.whistle(true);
    }
  }
}

// ---------------------------------------------------------------------------
// Rematch
// ---------------------------------------------------------------------------

function rematch() {
  window.clearTimeout(bannerTimer);
  window.clearTimeout(toastTimer);
  hideBanner();
  toastEl?.classList.remove('is-visible');
  rematchCount += 1;
  app.match = createMatch({
    seed: INITIAL_SEED + rematchCount * 7919,
    awayManual: app.playMode === 'manual',
  });
  setAwayManual(app.match, app.playMode === 'manual');
  controls?.clear();
  lastFrame = performance.now();
  showKickoffBanner();
}

// ---------------------------------------------------------------------------
// Line-up drawer
// ---------------------------------------------------------------------------

function makeCrestCanvas(teamId, size) {
  const cv = document.createElement('canvas');
  const scale = 2;
  cv.width = size * scale;
  cv.height = size * scale;
  cv.style.width = `${size}px`;
  cv.style.height = `${size}px`;
  cv.setAttribute('aria-hidden', 'true');
  const c = cv.getContext('2d');
  c.scale(scale, scale);
  drawCrest(c, teamId, size / 2, size / 2, size * 0.92);
  return cv;
}

function buildLineups() {
  if (!lineupsBody) return;
  const frag = document.createDocumentFragment();

  for (const id of TEAM_ORDER) {
    const team = TEAMS[id];
    const isUserTeam = id === 'baercelona';
    const section = document.createElement('section');
    section.className = 'lineup';
    section.style.setProperty('--team-primary', team.colors.primary);
    section.style.setProperty('--team-secondary', team.colors.secondary);
    section.setAttribute('aria-labelledby', `lineup-${id}`);

    const head = document.createElement('div');
    head.className = 'lineup__head';

    const crestWrap = document.createElement('div');
    crestWrap.className = 'lineup__crest';
    crestWrap.appendChild(makeCrestCanvas(id, 44));

    const meta = document.createElement('div');
    meta.className = 'lineup__meta';
    const side = document.createElement('p');
    side.className = 'lineup__side';
    side.textContent = `${team.side} · Starting XI${isUserTeam ? ' · Your team' : ''}`;
    const name = document.createElement('h3');
    name.className = 'lineup__team';
    name.id = `lineup-${id}`;
    name.textContent = team.displayName;
    const motto = document.createElement('p');
    motto.className = 'lineup__motto';
    motto.textContent = `“${team.motto}”`;
    meta.append(side, name, motto);

    const formation = document.createElement('div');
    formation.className = 'lineup__formation';
    formation.append(team.formation);
    const formationLabel = document.createElement('small');
    formationLabel.textContent = 'Formation';
    formation.append(formationLabel);

    head.append(crestWrap, meta, formation);

    const list = document.createElement('ul');
    list.className = 'lineup__list';
    for (const player of team.squad) {
      const li = document.createElement('li');
      li.className = 'lineup__player';

      const num = document.createElement('span');
      num.className = 'lineup__num';
      num.textContent = String(player.number);

      const playerName = document.createElement('span');
      playerName.className = 'lineup__player-name';
      playerName.textContent = player.name;

      const pos = document.createElement('span');
      pos.className = 'lineup__pos';
      pos.textContent = player.position;

      li.append(num, playerName, pos);
      list.append(li);
    }

    section.append(head, list);
    frag.append(section);
  }

  lineupsBody.replaceChildren(frag);
}

function openLineups() {
  if (drawerOpen || !drawer || !scrim) return;
  drawerOpen = true;
  controls?.clear();
  lastFocus = document.activeElement instanceof HTMLElement && document.activeElement !== document.body
    ? document.activeElement
    : null;

  // Keep the full-time banner (and its Rematch button) for when the drawer closes.
  if (app.match.state !== 'fulltime') hideBanner();
  drawer.classList.add('is-open');
  drawer.removeAttribute('inert');
  drawer.setAttribute('aria-hidden', 'false');
  scrim.classList.add('is-visible');
  scrim.setAttribute('aria-hidden', 'false');
  btnLineups?.setAttribute('aria-expanded', 'true');

  window.setTimeout(() => btnCloseLineups?.focus({ preventScroll: true }), 80);
}

function closeLineups() {
  if (!drawerOpen || !drawer || !scrim) return;
  drawerOpen = false;

  drawer.classList.remove('is-open');
  drawer.setAttribute('inert', '');
  drawer.setAttribute('aria-hidden', 'true');
  scrim.classList.remove('is-visible');
  scrim.setAttribute('aria-hidden', 'true');
  btnLineups?.setAttribute('aria-expanded', 'false');

  if (lastFocus && lastFocus !== btnLineups && document.contains(lastFocus)) {
    lastFocus.focus({ preventScroll: true });
  }
  lastFocus = null;
  controls?.clear();
  lastFrame = performance.now();
}

// Keep keyboard focus inside the modal drawer while it is open.
drawer?.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab' || !drawerOpen) return;
  const focusables = drawer.querySelectorAll('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])');
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});

// ---------------------------------------------------------------------------
// LAN controller bridge (same Wi-Fi phone/tablet controls Player 2)
// ---------------------------------------------------------------------------

let lanAutoSwitched = false;
const lanPad = createLanPad({
  onChange: ({ available, connected }) => {
    stage.classList.toggle('has-lanpad', available);
    const urlEl = document.getElementById('lan-url');
    if (available && urlEl) {
      urlEl.textContent = `${window.location.origin}/controller`;
    }
    if (connected && !lanAutoSwitched) {
      lanAutoSwitched = true;
      if (app.playMode !== 'manual') {
        setPlayMode('manual');
        showToast('Phone controller connected · 2 Players mode', 1900);
      }
    }
  },
});

// ---------------------------------------------------------------------------
// Controls & boot
// ---------------------------------------------------------------------------

controls = createControls({
  stage,
  input: inputState,
  input2: input2State,
  actions: {
    cheer: () => triggerCheer(),
    ola: () => triggerOla(),
    toggleSound: () => toggleSound(),
    toggleView3d: () => toggleView3D(),
    setPace: (pace) => setPace(pace),
    cyclePace: () => cyclePace(),
    setMode: (mode) => setPlayMode(mode),
    toggleManualMode: () => togglePlayMode(),
    manualMode: () => app.playMode === 'manual',
    readLanPad: () => lanPad.read(),
    gamepadsChanged: (count) => {
      if (count > 0) {
        showToast(count > 1
          ? `${count} gamepads connected · P1 + P2 ready`
          : 'Gamepad connected · P1 ready (add a 2nd pad or LAN pad for P2)', 1900);
      }
    },
    openLineups,
    closeLineups,
    rematch,
    drawerOpen: () => drawerOpen,
    fulltime: () => app.match.state === 'fulltime',
  },
});

// Only probe the local bridge where it can exist (localhost/LAN or ?pad=lan);
// static hosts like GitHub Pages would otherwise log a 404 for /api/pad.
function shouldProbeLanPad() {
  const param = urlParams.get('pad');
  if (param === 'off') return false;
  if (param === 'lan') return true;
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]'
    || h.endsWith('.local')
    || /^10\./.test(h)
    || /^192\.168\./.test(h)
    || /^172\.(1[6-9]|2\d|3[01])\./.test(h);
}
if (shouldProbeLanPad()) lanPad.start();

buildLineups();
resize();
setView3D(app.view3d, { announce: false });
setPace(app.pace, { announce: false });
setPlayMode(app.playMode, { announce: false });
showKickoffBanner();
requestAnimationFrame(frame);

// Offline / installable PWA (GitHub Pages + any HTTPS/localhost host). Ignored
// silently on plain-HTTP LAN addresses where service workers are unavailable.
if ('serviceWorker' in navigator && (window.isSecureContext || location.hostname === 'localhost')
  && urlParams.get('sw') !== '0') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Debug / QA surface (used by the browser QA script; harmless in prod).
window.__soccer = {
  app,
  crowd,
  renderer,
  controls,
  input: controls.input,
  input2: controls.input2,
  triggerCheer,
  triggerOla,
  openLineups,
  closeLineups,
  toggleSound,
  rematch,
  getState() {
    const m = app.match;
    const u = getUserPlayer(m);
    const u2 = getUser2Player(m);
    const owner = m.ball.owner;
    return {
      time: app.time,
      drawerOpen,
      soundOn: app.soundOn,
      reducedMotion: app.reducedMotion,
      crowd: { ...crowd.stats },
      layers: crowd.layerOrder ? crowd.layerOrder.length : 0,
      backdrop: Boolean(backdrop),
      view3d: app.view3d,
      backdrop3d: Boolean(backdrop3d),
      view3dButton: {
        pressed: btnView3d ? btnView3d.getAttribute('aria-pressed') : null,
        title: btnView3d ? btnView3d.title : null,
      },
      pace: app.pace,
      paceMultiplier: (PACE_PRESETS[app.pace] || PACE_PRESETS.medium).multiplier,
      paceButtons: [...document.querySelectorAll('button[data-pace]')].map((b) => ({
        pace: b.dataset.pace,
        pressed: b.getAttribute('aria-pressed'),
      })),
      playMode: app.playMode,
      modeButtons: [...document.querySelectorAll('button[data-mode]')].map((b) => ({
        mode: b.dataset.mode,
        pressed: b.getAttribute('aria-pressed'),
      })),
      view: view ? { ...view } : null,
      canvas: { width: canvas.width, height: canvas.height, dpr },
      legend: legendEl ? legendEl.textContent.replace(/\s+/g, ' ').trim() : null,
      banner: {
        visible: Boolean(banner?.classList.contains('is-visible')),
        kicker: bannerKicker?.textContent || '',
        title: bannerTitle?.textContent || '',
        detail: bannerDetail?.textContent || '',
        rematchVisible: Boolean(btnRematch && !btnRematch.hidden),
      },
      toast: {
        visible: Boolean(toastEl?.classList.contains('is-visible')),
        text: toastEl?.textContent || '',
      },
      match: {
        state: m.state,
        clock: m.clock,
        clockText: formatClock(m.clock),
        half: m.half,
        phase: phaseLabel(m),
        score: { ...m.score },
        kickoffTeam: m.kickoffTeam,
        players: m.players.length,
        owner: owner ? { id: owner.id, name: owner.name, team: owner.team, gk: owner.gk } : null,
        user: u ? {
          id: u.id, name: u.name, number: u.number, x: u.x, y: u.y, stamina: u.stamina,
          dribbleTimer: +u.dribbleTimer.toFixed(3), dribbleCooldown: +u.dribbleCooldown.toFixed(3),
        } : null,
        userId: m.userId,
        user2: u2 ? {
          id: u2.id, name: u2.name, number: u2.number, x: u2.x, y: u2.y, stamina: u2.stamina,
          dribbleTimer: +u2.dribbleTimer.toFixed(3), dribbleCooldown: +u2.dribbleCooldown.toFixed(3),
        } : null,
        userId2: m.userId2,
        awayManual: m.awayManual,
        ball: { x: m.ball.x, y: m.ball.y, vx: m.ball.vx, vy: m.ball.vy, passTargetId: m.ball.passTargetId },
        passHints: m.passHints ? JSON.parse(JSON.stringify(m.passHints)) : null,
        passHints2: m.passHints2 ? JSON.parse(JSON.stringify(m.passHints2)) : null,
        shotCharge: m.shotCharge,
        shotCharge2: m.shotCharge2,
        stats: JSON.parse(JSON.stringify(m.stats)),
        eventsPending: m.events.length,
      },
      input: { ...controls.input },
      input2: { ...controls.input2 },
      lanPad: { available: lanPad.isAvailable(), connected: lanPad.isConnected() },
    };
  },
};
