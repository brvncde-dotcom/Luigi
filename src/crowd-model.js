// Pure crowd model: seating, team sections, flags, camera flashes, confetti
// and the timing curves for Cheer / La Ola. No DOM access in this file, so the
// whole model can be unit-tested in Node.

import {
  STADIUM,
  SECTOR_COUNT,
  AISLE_US,
  AISLE_HALF_ANGLE,
  TEAMS,
} from './config.js';
import {
  TAU,
  clamp,
  smoothstep,
  mulberry32,
  pick,
  weightedPick,
  unitCircleDiff,
  sdRoundRect,
} from './utils.js';

export const CHEER_DURATION = 4.2;
export const WAVE = {
  speed: 4.2, // sectors per second
  distance: SECTOR_COUNT * 2 + 2.1, // two laps plus a tail
};
WAVE.duration = WAVE.distance / WAVE.speed;

export const FLAG_COUNT = 28;
export const FLASH_COUNT = 32;
export const PHONE_COUNT = 84;
export const CONFETTI_COUNT = 220;

// Large tifo banners in the two ends. Also used to keep flags out of their way.
export const BANNERS = [
  { id: 'home', teamId: 'baercelona', x: 242, y: 488, w: 64, h: 404 },
  { id: 'away', teamId: 'bavaria', x: 1358, y: 488, w: 64, h: 404 },
];

const SKIN_TONES = ['#f3c9a8', '#e5b189', '#cb8f68', '#a56d4a', '#7b4d33', '#5c3826'];
const HAIR_COLORS = ['#17110e', '#2d2018', '#4b3423', '#7a5a36', '#c49a58', '#8f8f96', '#d7d2c8'];

const HOME_GENERAL = [
  ['#0b3f96', 0.4],
  ['#a30d47', 0.34],
  ['#182a63', 0.1],
  ['#f5c84c', 0.06],
  ['#f2f5ff', 0.05],
  ['#1d4fb8', 0.05],
];
const HOME_END = [
  ['#0b3f96', 0.38],
  ['#a30d47', 0.36],
  ['#f5c84c', 0.09],
  ['#ffffff', 0.07],
  ['#0a1e4f', 0.1],
];
const AWAY_GENERAL = [
  ['#d20a2e', 0.5],
  ['#eef2f8', 0.24],
  ['#0c1f45', 0.1],
  ['#8c1020', 0.08],
  ['#1683c9', 0.08],
];
const AWAY_END = [
  ['#d20a2e', 0.42],
  ['#eef2f8', 0.4],
  ['#1683c9', 0.1],
  ['#8c1020', 0.08],
];
const NEUTRAL_GENERAL = [
  ['#3b4a63', 0.24],
  ['#8b93a3', 0.2],
  ['#5d4a3a', 0.14],
  ['#2f3a4d', 0.18],
  ['#c9c2b2', 0.12],
  ['#6e7f99', 0.12],
];

// Angle around the bowl, 0 at the top, increasing clockwise.
export function computeAngleU(x, y) {
  const ang = Math.atan2(y - STADIUM.center.y, x - STADIUM.center.x);
  return (((ang + Math.PI / 2) / TAU) % 1 + 1) % 1;
}

export function sectorFromPoint(x, y) {
  return Math.floor(computeAngleU(x, y) * SECTOR_COUNT) % SECTOR_COUNT;
}

export function sectorCenterU(sector) {
  return (sector + 0.5) / SECTOR_COUNT;
}

function isOnAisle(u) {
  for (const aisle of AISLE_US) {
    if (Math.abs(unitCircleDiff(u, aisle)) < AISLE_HALF_ANGLE) return true;
  }
  return false;
}

// 1 at the start of a cheer, smoothly ramps in, then decays to 0.
export function cheerEnvelope(elapsed) {
  if (!(elapsed >= 0) || elapsed > CHEER_DURATION) return 0;
  const ramp = 0.22;
  if (elapsed < ramp) return smoothstep(elapsed / ramp);
  const decay = (elapsed - ramp) / (CHEER_DURATION - ramp);
  return Math.pow(1 - decay, 1.7);
}

// How high a sector rises for La Ola at `elapsed` seconds after the trigger.
export function waveRise(elapsed, sector) {
  if (!(elapsed >= 0) || elapsed > WAVE.duration) return 0;
  const travel = elapsed * WAVE.speed;
  const head = ((travel % SECTOR_COUNT) + SECTOR_COUNT) % SECTOR_COUNT;
  let d = Math.abs(sector + 0.5 - head);
  d = Math.min(d, SECTOR_COUNT - d);
  const raw = 1 - d / 2.35;
  if (raw <= 0) return 0;
  const fade = Math.min(1, elapsed / 0.25, (WAVE.duration - elapsed) / 0.45);
  return smoothstep(raw) * clamp(fade);
}

function isInsideBannerZone(x, y) {
  for (const b of BANNERS) {
    if (
      Math.abs(x - b.x) < b.w / 2 + 14 &&
      Math.abs(y - b.y) < b.h / 2 + 14
    ) {
      return true;
    }
  }
  return false;
}

function shirtFor(rng, team, x, y) {
  if (team === 'home') {
    if (x < 575) {
      // Blaugrana mosaic: alternating blue and crimson bands with a wavy edge.
      const wave = 9 * Math.sin((x - 110) / 52);
      const band = ((Math.floor((y + wave) / 27) % 2) + 2) % 2;
      if (rng() < 0.88) return band === 0 ? '#0b3f96' : '#a30d47';
      return weightedPick(rng, HOME_END);
    }
    return weightedPick(rng, HOME_GENERAL);
  }
  if (team === 'away') {
    if (x > 1025) {
      // Red / white lozenge-style checker for the away end.
      const band = ((Math.floor(y / 21) + Math.floor((x - 1025) / 27)) % 2 + 2) % 2;
      if (rng() < 0.88) return band === 0 ? '#eef2f8' : '#d20a2e';
      return weightedPick(rng, AWAY_END);
    }
    return weightedPick(rng, AWAY_GENERAL);
  }
  return weightedPick(rng, NEUTRAL_GENERAL);
}

function accentFor(rng, team) {
  if (team === 'home' && rng() < 0.4) {
    return pick(rng, ['#f5c84c', '#ffffff', '#0b3f96', '#a30d47', '#ffd166']);
  }
  if (team === 'away' && rng() < 0.4) {
    return pick(rng, ['#ffffff', '#d20a2e', '#0c1f45', '#9bd1ff']);
  }
  if (team === 'neutral' && rng() < 0.16) return pick(rng, ['#94a3b8', '#e2e8f0']);
  return null;
}

function capFor(rng, team) {
  if (rng() > 0.22) return null;
  if (team === 'home') return pick(rng, ['#0b3f96', '#a30d47', '#f5c84c', '#0a1e4f']);
  if (team === 'away') return pick(rng, ['#d20a2e', '#f4f7fc', '#0c1f45', '#1683c9']);
  return pick(rng, ['#1f2937', '#475569', '#94a3b8', '#7c2d12']);
}

const TEAM_COLORS = TEAMS.baercelona.colors;
const AWAY_COLORS = TEAMS.bavaria.colors;

export function generateCrowd(seed = 20261227) {
  const rng = mulberry32(seed);
  const bowl = STADIUM.bowl;
  const apron = STADIUM.apron;
  const bowlCx = bowl.x + bowl.w / 2;
  const bowlCy = bowl.y + bowl.h / 2;
  const apronCx = apron.x + apron.w / 2;
  const apronCy = apron.y + apron.h / 2;

  /** @type {Array<object>} */
  const fans = [];
  const activeFans = [];
  const stats = { total: 0, home: 0, away: 0, neutral: 0, active: 0 };
  const sectorCounts = new Array(SECTOR_COUNT).fill(0);

  const stepX = 9.0;
  const stepY = 9.3;

  for (let gy = bowl.y + 14; gy <= bowl.y + bowl.h - 6; gy += stepY) {
    for (let gx = bowl.x + 12; gx <= bowl.x + bowl.w - 12; gx += stepX) {
      const x = gx + (rng() - 0.5) * 1.7;
      const y = gy + (rng() - 0.5) * 1.4;

      const sdOuter = sdRoundRect(x, y, bowlCx, bowlCy, bowl.w / 2, bowl.h / 2, bowl.r);
      if (sdOuter > -14) continue; // perimeter wall

      const sdApron = sdRoundRect(x, y, apronCx, apronCy, apron.w / 2, apron.h / 2, apron.r);
      if (sdApron < 6) continue; // apron + lower wall

      const dOuter = -sdOuter;
      const t = sdApron / (sdApron + dOuter);
      if (t < 0.085 || t > 0.965) continue;
      if (t > 0.455 && t < 0.545) continue; // mid-tier concourse

      // Player tunnel at the bottom centre.
      if (Math.abs(x - 800) < 48 && y > 722) continue;
      // Hidden behind the hanging scoreboard.
      if (x > 516 && x < 1084 && y < 158) continue;

      const u = computeAngleU(x, y);
      if (isOnAisle(u)) continue;
      if (rng() < 0.03) continue; // a few empty seats

      const sector = Math.floor(u * SECTOR_COUNT) % SECTOR_COUNT;

      // Team mix: home end on the left, away end on the right, mixed centre.
      const pNeutral = 0.06 + 0.1 * (1 - Math.min(1, Math.abs(x - 800) / 330));
      const shareHome = clamp((790 - x) / 300 * 0.58 + 0.5, 0, 1);
      const roll = rng();
      let team;
      if (roll < (1 - pNeutral) * shareHome) team = 'home';
      else if (roll < 1 - pNeutral) team = 'away';
      else team = 'neutral';

      const shirt = shirtFor(rng, team, x, y);
      const active = rng() < 0.055;
      const fan = {
        x,
        y,
        sector,
        depthT: t,
        team,
        shirt,
        accent: accentFor(rng, team),
        skin: pick(rng, SKIN_TONES),
        hair: pick(rng, HAIR_COLORS),
        cap: capFor(rng, team),
        phase: rng() * TAU,
        size: 0.9 + rng() * 0.18,
        active,
        armed: rng() < 0.62,
      };

      fans.push(fan);
      stats.total += 1;
      stats[team] += 1;
      sectorCounts[sector] += 1;
      if (active) {
        activeFans.push(fan);
        stats.active += 1;
      }
    }
  }

  // ---- Flags -------------------------------------------------------------
  const flagRng = mulberry32(seed ^ 0x5f3759df);
  const perSector = Array.from({ length: SECTOR_COUNT }, () => []);
  for (const fan of fans) {
    if (fan.depthT < 0.28) continue;
    if (isInsideBannerZone(fan.x, fan.y)) continue;
    // Prefer the ends and the outer corners where flags read well.
    const inEnd = fan.x < 390 || fan.x > 1210;
    const inCorner = (fan.y < 232 || fan.y > 762) && (fan.x < 590 || fan.x > 1010);
    if (!inEnd && !inCorner) continue;
    perSector[fan.sector].push(fan);
  }
  for (const list of perSector) {
    // Fisher–Yates with the dedicated flag RNG.
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(flagRng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
  }
  const flags = [];
  const flagSectorOrder = [];
  for (let s = 0; s < SECTOR_COUNT; s++) flagSectorOrder.push(s);
  for (let i = flagSectorOrder.length - 1; i > 0; i--) {
    const j = Math.floor(flagRng() * (i + 1));
    [flagSectorOrder[i], flagSectorOrder[j]] = [flagSectorOrder[j], flagSectorOrder[i]];
  }
  const addFlag = (fan) => {
    if (!fan) return;
    const team = fan.team === 'neutral' ? (fan.x < 800 ? 'home' : 'away') : fan.team;
    const kinds = team === 'home'
      ? ['stripes', 'stripes', 'gold', 'half']
      : ['stripes', 'stripes', 'solid', 'half'];
    flags.push({
      x: fan.x,
      y: fan.y,
      sector: fan.sector,
      team,
      kind: pick(flagRng, kinds),
      pole: 21 + flagRng() * 9,
      length: 23 + flagRng() * 11,
      height: 12 + flagRng() * 4,
      phase: flagRng() * TAU,
      flip: flagRng() < 0.5,
      waveSpeed: 3.4 + flagRng() * 1.6,
    });
    fan.hasFlag = true;
  };
  for (const s of flagSectorOrder) addFlag(perSector[s].shift());
  for (const s of flagSectorOrder) {
    if (flags.length >= FLAG_COUNT) break;
    if (perSector[s].length) addFlag(perSector[s].shift());
  }
  stats.flags = flags.length;

  // ---- Camera flashes & phone lights ------------------------------------
  const lightRng = mulberry32(seed ^ 0x9e3779b9);
  const flashes = [];
  for (let i = 0; i < FLASH_COUNT; i++) {
    const fan = fans[Math.floor(lightRng() * fans.length)];
    flashes.push({
      x: fan.x,
      y: fan.y - 5,
      phase: lightRng() * TAU,
      period: 2.6 + lightRng() * 3.6,
      offset: lightRng() * 30,
      size: 16 + lightRng() * 14,
    });
  }
  const phones = [];
  for (let i = 0; i < PHONE_COUNT; i++) {
    const fan = fans[Math.floor(lightRng() * fans.length)];
    phones.push({
      x: fan.x + (lightRng() - 0.5) * 4,
      y: fan.y - 7 + (lightRng() - 0.5) * 3,
      phase: lightRng() * TAU,
      speed: 0.7 + lightRng() * 1.3,
      size: 5 + lightRng() * 3.5,
      warm: lightRng() < 0.75,
    });
  }

  // ---- Confetti (fired by Cheer) ----------------------------------------
  const confettiRng = mulberry32(seed ^ 0x2545f491);
  const confettiColors = [
    TEAM_COLORS.primary, TEAM_COLORS.secondary, TEAM_COLORS.accent,
    AWAY_COLORS.primary, AWAY_COLORS.secondary, '#ffffff', '#ffd166',
  ];
  const confetti = [];
  for (let i = 0; i < CONFETTI_COUNT; i++) {
    const sideRoll = confettiRng();
    let x;
    let y;
    let vx;
    let vy;
    if (sideRoll < 0.62) {
      const left = confettiRng() < 0.5;
      x = left ? 150 + confettiRng() * 220 : 1230 + confettiRng() * 220;
      y = 290 + confettiRng() * 390;
      const inward = (left ? 1 : -1) * (50 + confettiRng() * 105);
      vx = inward;
      vy = -(95 + confettiRng() * 125);
    } else {
      x = 430 + confettiRng() * 740;
      y = 150 + confettiRng() * 70;
      vx = (confettiRng() - 0.5) * 130;
      vy = -(90 + confettiRng() * 120);
    }
    confetti.push({
      x,
      y,
      vx,
      vy,
      g: 165 + confettiRng() * 35,
      w: 3.4 + confettiRng() * 2.8,
      h: 5.6 + confettiRng() * 4.0,
      rot: confettiRng() * TAU,
      vr: (confettiRng() - 0.5) * 9,
      sway: 5 + confettiRng() * 12,
      swaySpeed: 2.4 + confettiRng() * 2.6,
      phase: confettiRng() * TAU,
      delay: confettiRng() * 0.28,
      color: pick(confettiRng, confettiColors),
      alpha: 0.75 + confettiRng() * 0.25,
    });
  }

  stats.sectorCounts = sectorCounts;

  return {
    fans,
    activeFans,
    flags,
    flashes,
    phones,
    confetti,
    stats,
    seed,
  };
}
