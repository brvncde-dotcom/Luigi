// 3D presentation of the match (Canvas 2D perspective renderer, no external
// 3D library). World coordinates: X = pitch length (-52.5 .. 52.5), Y = pitch
// width (-34 far .. 34 near), Z = height in metres. The camera sits in the
// near stand, elevated, looking down at the centre spot.
//
// This module has two halves:
//   1. Pure projection helpers + a pre-baked stadium backdrop (sky, 3D stands
//      with thousands of fans, tiered roofs, pitch, markings, goals, boards).
//   2. Per-frame rendering of players (upright billboards sorted by depth),
//      ball, ground markers, crowd wave / phone lights / flashes and confetti.

import { SCENE, TEAMS, STADIUM, LED_PANELS } from './config.js';
import { TAU, clamp, mulberry32, rr, rgba, FONT_CONDENSED, FONT_SANS } from './utils.js';
import { waveRise, cheerEnvelope, CONFETTI_COUNT, PHONE_COUNT, FLASH_COUNT } from './crowd-model.js';
import { getUserPlayer, getUser2Player, playerById } from './match.js';

const HOME = TEAMS.baercelona.colors;
const AWAY = TEAMS.bavaria.colors;

const PITCH = {
  halfL: 52.5,
  halfW: 34,
  goalHalf: 3.66,
  goalH: 2.44,
  goalDepth: 2.0,
};

export const CAM3D = {
  pos: { x: 0, y: 56, z: 66 },
  target: { x: 0, y: 0, z: 0 },
  focal: 640,
  cx: 800,
  cy: 472,
};

// ---- Pure vector math ------------------------------------------------------

function sub(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function cross(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function norm(v) {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

const FWD = norm(sub(CAM3D.target, CAM3D.pos));
const RIGHT = norm(cross({ x: 0, y: 0, z: 1 }, FWD));
const UP = cross(FWD, RIGHT);

/** Project a world point (metres) to scene coordinates (1600 x 900). */
export function project3D(wx, wy, wz = 0) {
  const rx = wx - CAM3D.pos.x;
  const ry = wy - CAM3D.pos.y;
  const rz = wz - CAM3D.pos.z;
  const depth = rx * FWD.x + ry * FWD.y + rz * FWD.z;
  if (depth <= 0.5) return { x: NaN, y: NaN, depth, ppm: 0 };
  const xc = rx * RIGHT.x + ry * RIGHT.y + rz * RIGHT.z;
  const yc = rx * UP.x + ry * UP.y + rz * UP.z;
  const ppm = CAM3D.focal / depth;
  return {
    x: CAM3D.cx + xc * ppm,
    y: CAM3D.cy - yc * ppm,
    depth,
    ppm,
  };
}

const PLAY = STADIUM.play;

/** Engine scene pitch coordinates -> 3D world metres. */
export function sceneToWorld(px, py) {
  return {
    x: ((px - PLAY.x) / PLAY.w - 0.5) * PITCH.halfL * 2,
    y: ((py - PLAY.y) / PLAY.h - 0.5) * PITCH.halfW * 2,
  };
}

/** 3D world metres -> engine scene pitch coordinates. */
export function worldToScene(wx, wy) {
  return {
    x: PLAY.x + (wx / (PITCH.halfL * 2) + 0.5) * PLAY.w,
    y: PLAY.y + (wy / (PITCH.halfW * 2) + 0.5) * PLAY.h,
  };
}

/** Sector index (0..15) around the pitch as seen from above (0 = far/top). */
export function worldSectorU(wx, wy) {
  const ang = Math.atan2(wy, wx);
  return ((((ang + Math.PI / 2) / TAU) % 1) + 1) % 1;
}

// ---------------------------------------------------------------------------
// Stand geometry & crowd (pre-baked into the 3D backdrop)
// ---------------------------------------------------------------------------

const ROWS = 16;
const CONCOURSE_FROM = 7;
const CONCOURSE_TO = 9;

const FAR_STAND = { x0: -66.5, x1: 66.5, yFront: -37.6, yBack: -61.6, z0: 0.95, zTop: 13.1 };
const SIDE_STAND = { xFront: 56.6, xBack: 79.4, yFar: -61.6, yNear: 44.0, z0: 0.95, zTop: 13.1 };

const SKIN = ['#f3c9a8', '#e5b189', '#cb8f68', '#a56d4a', '#7b4d33', '#5c3826'];
const HAIR = ['#17110e', '#2d2018', '#4b3423', '#7a5a36', '#c49a58', '#2b2b30'];
const PALETTE = {
  home: ['#0b3f96', '#0b3f96', '#a30d47', '#a30d47', '#f5c84c', '#f2f5ff', '#182a63'],
  homeEnd: ['#0b3f96', '#a30d47', '#f5c84c', '#ffffff', '#182a63'],
  away: ['#d20a2e', '#d20a2e', '#eef2f8', '#eef2f8', '#0c1f45', '#1683c9'],
  awayEnd: ['#d20a2e', '#eef2f8', '#eef2f8', '#1683c9', '#8c1020'],
  neutral: ['#3b4a63', '#8b93a3', '#5d4a3a', '#2f3a4d', '#c9c2b2'],
};
const HOME_ACCENTS = ['#f5c84c', '#ffffff', '#a30d47', '#ffd166'];
const AWAY_ACCENTS = ['#ffffff', '#d20a2e', '#0c1f45', '#9bd1ff'];

function pickFrom(rng, list) {
  return list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
}

function farRow(r) {
  const t = r / ROWS;
  return {
    y: FAR_STAND.yFront + (FAR_STAND.yBack - FAR_STAND.yFront) * t,
    z: FAR_STAND.z0 + (FAR_STAND.zTop - FAR_STAND.z0) * t,
  };
}

function sideRow(sign, r) {
  const t = r / ROWS;
  return {
    x: sign * (SIDE_STAND.xFront + (SIDE_STAND.xBack - SIDE_STAND.xFront) * t),
    z: SIDE_STAND.z0 + (SIDE_STAND.zTop - SIDE_STAND.z0) * t,
  };
}

function makeFan3D(rng, x, y, z, team, stand, row, along) {
  let shirt;
  let accent = null;
  if (team === 'home' && stand === 'left') {
    const band = (Math.floor(along / 7) + Math.floor(row / 3)) % 2;
    shirt = rng() < 0.88
      ? (band === 0 ? '#0b3f96' : '#a30d47')
      : pickFrom(rng, PALETTE.homeEnd);
    if (rng() < 0.36) accent = pickFrom(rng, HOME_ACCENTS);
  } else if (team === 'away' && stand === 'right') {
    const checker = (Math.floor(along / 4.5) + row) % 2;
    shirt = rng() < 0.88
      ? (checker === 0 ? '#d20a2e' : '#eef2f8')
      : pickFrom(rng, PALETTE.awayEnd);
    if (rng() < 0.32) accent = pickFrom(rng, AWAY_ACCENTS);
  } else {
    shirt = pickFrom(rng, PALETTE[team]);
    if (rng() < 0.3) accent = team === 'home' ? pickFrom(rng, HOME_ACCENTS) : pickFrom(rng, AWAY_ACCENTS);
  }
  const flag = rng() < 0.03;
  return {
    x,
    y,
    z,
    team,
    shirt,
    accent,
    skin: pickFrom(rng, SKIN),
    hair: pickFrom(rng, HAIR),
    flag,
    flagColor: team === 'home' ? pickFrom(rng, ['#0b3f96', '#a30d47', '#f5c84c']) : pickFrom(rng, ['#d20a2e', '#eef2f8', '#1683c9']),
    flagPhase: rng() * TAU,
  };
}

function generateFans3D() {
  const rng = mulberry32(0x33d5eed);
  const fans = [];
  const AISLE_EVERY = 10.6;

  // Far stand (mixed: home left, away right, a neutral seam).
  const span = FAR_STAND.x1 - FAR_STAND.x0 - 3.2;
  const seats = Math.floor(span / 1.02);
  for (let r = 0; r < ROWS; r++) {
    if (r >= CONCOURSE_FROM && r < CONCOURSE_TO) continue;
    const row = farRow(r + 0.5);
    for (let s = 0; s <= seats; s++) {
      const along = -span / 2 + (s / seats) * span;
      if (Math.abs(along - Math.round(along / AISLE_EVERY) * AISLE_EVERY) < 0.52) continue;
      if (rng() < 0.045) continue;
      const x = along + (rng() - 0.5) * 0.36;
      const y = row.y + (rng() - 0.5) * 0.28;
      const z = row.z + 0.36 + (rng() - 0.5) * 0.12;
      const pHome = clamp(0.5 - (x / 66) * 0.62, 0.05, 0.95);
      const roll = rng();
      const team = roll < pHome ? 'home' : roll < 0.96 ? 'away' : 'neutral';
      fans.push(makeFan3D(rng, x, y, z, team, 'far', r, x));
    }
  }

  // Left (home end) and right (away end) stands.
  for (const side of ['left', 'right']) {
    const sign = side === 'left' ? -1 : 1;
    const team = side === 'left' ? 'home' : 'away';
    const ySpan = SIDE_STAND.yNear - SIDE_STAND.yFar - 3.0;
    const yMid = (SIDE_STAND.yNear + SIDE_STAND.yFar) / 2;
    const seats = Math.floor(ySpan / 1.02);
    for (let r = 0; r < ROWS; r++) {
      if (r >= CONCOURSE_FROM && r < CONCOURSE_TO) continue;
      const row = sideRow(sign, r + 0.5);
      for (let s = 0; s <= seats; s++) {
        const along = yMid - ySpan / 2 + (s / seats) * ySpan;
        if (Math.abs(along - Math.round(along / AISLE_EVERY) * AISLE_EVERY) < 0.52) continue;
        if (rng() < 0.045) continue;
        const x = row.x + sign * (rng() - 0.5) * 0.3;
        const y = along + (rng() - 0.5) * 0.36;
        const z = row.z + 0.36 + (rng() - 0.5) * 0.12;
        fans.push(makeFan3D(rng, x, y, z, team, side, r, along));
      }
    }
  }

  for (const f of fans) {
    const p = project3D(f.x, f.y, f.z);
    f.depth = p.depth;
  }
  fans.sort((a, b) => b.depth - a.depth);
  return fans;
}

function drawFansBackdrop(c, fans) {
  for (const f of fans) {
    const p = project3D(f.x, f.y, f.z);
    if (!Number.isFinite(p.x)) continue;
    const h = clamp(p.ppm * 0.8, 2.7, 9.4);
    const w = h * 0.72;

    // Seat shadow.
    c.fillStyle = 'rgba(3,7,14,0.5)';
    c.beginPath();
    c.ellipse(p.x, p.y + h * 0.1, w * 0.62, h * 0.2, 0, 0, TAU);
    c.fill();

    if (f.flag) {
      const topY = p.y - h * 2.55;
      c.strokeStyle = 'rgba(225,235,250,0.72)';
      c.lineWidth = Math.max(0.7, h * 0.1);
      c.beginPath();
      c.moveTo(p.x + w * 0.2, p.y - h * 0.4);
      c.lineTo(p.x + w * 0.2, topY);
      c.stroke();
      c.fillStyle = f.flagColor;
      c.beginPath();
      c.moveTo(p.x + w * 0.2, topY);
      c.lineTo(p.x + w * 0.2 + h * 1.15, topY + h * 0.32);
      c.lineTo(p.x + w * 0.2, topY + h * 0.7);
      c.closePath();
      c.fill();
    }

    // Torso.
    c.fillStyle = f.shirt;
    c.beginPath();
    c.ellipse(p.x, p.y - h * 0.42, w * 0.56, h * 0.5, 0, 0, TAU);
    c.fill();
    if (f.accent) {
      c.fillStyle = f.accent;
      c.fillRect(p.x - w * 0.5, p.y - h * 0.56, w, h * 0.2);
    }
    // Head + hair.
    c.fillStyle = f.skin;
    c.beginPath();
    c.arc(p.x, p.y - h * 1.02, Math.max(1.2, w * 0.36), 0, TAU);
    c.fill();
    c.fillStyle = f.hair;
    c.beginPath();
    c.arc(p.x, p.y - h * 1.08, Math.max(1.2, w * 0.36), Math.PI, TAU);
    c.fill();
  }
}

// ---- Generic 3D polygon helpers --------------------------------------------

function tracePoly3(c, pts) {
  c.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const p = project3D(pts[i][0], pts[i][1], pts[i][2]);
    if (i === 0) c.moveTo(p.x, p.y);
    else c.lineTo(p.x, p.y);
  }
  c.closePath();
}

function fillPoly3(c, pts, fill) {
  tracePoly3(c, pts);
  c.fillStyle = fill;
  c.fill();
}

function strokePoly3(c, pts, stroke, lw = 1, closed = false) {
  c.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const p = project3D(pts[i][0], pts[i][1], pts[i][2]);
    if (i === 0) c.moveTo(p.x, p.y);
    else c.lineTo(p.x, p.y);
  }
  if (closed) c.closePath();
  c.strokeStyle = stroke;
  c.lineWidth = lw;
  c.stroke();
}

function line3(c, ax, ay, az, bx, by, bz, stroke, lw = 1) {
  const a = project3D(ax, ay, az);
  const b = project3D(bx, by, bz);
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.lineTo(b.x, b.y);
  c.strokeStyle = stroke;
  c.lineWidth = lw;
  c.stroke();
}

function drawRimGradient(c, ax, ay, az, bx, by, bz, lw = 2.4, alpha = 0.85) {
  const a = project3D(ax, ay, az);
  const b = project3D(bx, by, bz);
  const g = c.createLinearGradient(a.x, a.y, b.x, b.y);
  g.addColorStop(0, `rgba(56,189,248,${alpha})`);
  g.addColorStop(0.36, `rgba(129,140,248,${alpha})`);
  g.addColorStop(0.68, `rgba(192,132,252,${alpha})`);
  g.addColorStop(1, `rgba(251,113,133,${alpha})`);
  c.strokeStyle = g;
  c.lineWidth = lw;
  c.beginPath();
  c.moveTo(a.x, a.y);
  c.lineTo(b.x, b.y);
  c.stroke();
}

function drawStandsBackdrop(c) {
  // Far back wall silhouette behind the roofs.
  fillPoly3(c, [[-99, -79, 0], [99, -79, 0], [99, -79, 17.2], [-99, -79, 17.2]], '#07101e');

  // Outer side walls (fill corner gaps).
  fillPoly3(c, [[-96, -79, 17.2], [-96, 46, 17.2], [-96, 46, 0], [-96, -79, 0]], '#07101e');
  fillPoly3(c, [[96, -79, 17.2], [96, 46, 17.2], [96, 46, 0], [96, -79, 0]], '#07101e');

  // ---- Far stand ----
  const fx0 = FAR_STAND.x0;
  const fx1 = FAR_STAND.x1;
  fillPoly3(c, [[fx0, FAR_STAND.yFront, 0], [fx1, FAR_STAND.yFront, 0], [fx1, FAR_STAND.yFront, FAR_STAND.z0], [fx0, FAR_STAND.yFront, FAR_STAND.z0]], '#14233d');
  for (let r = 0; r < ROWS; r++) {
    const a = farRow(r);
    const b = farRow(r + 1);
    const concourse = r >= CONCOURSE_FROM && r < CONCOURSE_TO;
    const fill = concourse ? '#2b3d5c' : r % 2 === 0 ? '#0f1b31' : '#0d172b';
    fillPoly3(c, [[fx0, a.y, a.z], [fx1, a.y, a.z], [fx1, b.y, b.z], [fx0, b.y, b.z]], fill);
  }
  for (let r = 0; r <= ROWS; r++) {
    const a = farRow(r);
    strokePoly3(c, [[fx0, a.y, a.z], [fx1, a.y, a.z]], 'rgba(185,212,255,0.075)', 1.1);
  }
  drawRimGradient(c, fx0, FAR_STAND.yFront, FAR_STAND.z0 + 0.03, fx1, FAR_STAND.yFront, FAR_STAND.z0 + 0.03, 2.6, 0.9);

  // Far roof.
  fillPoly3(c, [[-73, -62.0, 13.9], [73, -62.0, 13.9], [73, -62.0, 15.2], [-73, -62.0, 15.2]], '#12213a');
  fillPoly3(c, [[-73, -62.0, 15.2], [73, -62.0, 15.2], [73, -78, 16.2], [-73, -78, 16.2]], '#0a1427');
  drawRimGradient(c, -72, -62.0, 15.25, 72, -62.0, 15.25, 2.8, 0.9);
  for (let x = -66; x <= 66; x += 11) {
    line3(c, x, -62.4, 15.2, x, -77, 16.15, 'rgba(120,150,205,0.12)', 1);
  }

  // ---- Side stands (left = home end, right = away end) ----
  for (const sign of [-1, 1]) {
    const xF = sign * SIDE_STAND.xFront;
    const yF = SIDE_STAND.yFar;
    const yN = SIDE_STAND.yNear;
    fillPoly3(c, [[xF, yF, 0], [xF, yN, 0], [xF, yN, SIDE_STAND.z0], [xF, yF, SIDE_STAND.z0]], '#14233d');
    for (let r = 0; r < ROWS; r++) {
      const a = sideRow(sign, r);
      const b = sideRow(sign, r + 1);
      const concourse = r >= CONCOURSE_FROM && r < CONCOURSE_TO;
      const fill = concourse ? '#2b3d5c' : r % 2 === 0 ? '#0f1b31' : '#0d172b';
      fillPoly3(c, [[a.x, yF, a.z], [a.x, yN, a.z], [b.x, yN, b.z], [b.x, yF, b.z]], fill);
    }
    for (let r = 0; r <= ROWS; r++) {
      const a = sideRow(sign, r);
      strokePoly3(c, [[a.x, yF, a.z], [a.x, yN, a.z]], 'rgba(185,212,255,0.075)', 1.1);
    }
    c.save();
    drawRimGradient(c, xF, sign < 0 ? yF : yN, SIDE_STAND.z0 + 0.03, xF, sign < 0 ? yN : yF, SIDE_STAND.z0 + 0.03, 2.6, 0.85);
    c.restore();

    // Side roof.
    const roofXFront = sign * 78.0;
    const roofXBack = sign * 95.0;
    fillPoly3(c, [[roofXFront, -64, 13.5], [roofXFront, 45, 13.5], [roofXFront, 45, 14.8], [roofXFront, -64, 14.8]], '#12213a');
    fillPoly3(c, [[roofXFront, -64, 14.8], [roofXFront, 45, 14.8], [roofXBack, 45, 15.8], [roofXBack, -64, 15.8]], '#0a1427');
    drawRimGradient(c, roofXFront, sign < 0 ? -63 : 44, 14.85, roofXFront, sign < 0 ? 44 : -63, 14.85, 2.6, 0.85);
  }
}

// ---- Floodlights ------------------------------------------------------------

const RIGS_3D = [
  { x: -58, y: -63.5, z: 15.45, r: 112, phase: 0.2 },
  { x: 58, y: -63.5, z: 15.45, r: 112, phase: 1.7 },
  { x: -78, y: -24, z: 14.9, r: 100, phase: 3.1 },
  { x: 78, y: -24, z: 14.9, r: 100, phase: 4.6 },
];

function drawRigs3D(c, time = 0, dynamicOnly = false) {
  c.save();
  for (const rig of RIGS_3D) {
    const p = project3D(rig.x, rig.y, rig.z);
    if (!Number.isFinite(p.x)) continue;
    if (!dynamicOnly) {
      // Small lamp housing.
      const w = 34;
      const h = 12;
      c.save();
      c.translate(p.x, p.y);
      c.fillStyle = '#0a1424';
      rr(c, -w / 2, -h / 2, w, h, 4);
      c.fill();
      c.strokeStyle = 'rgba(96,130,190,0.65)';
      c.lineWidth = 1.2;
      c.stroke();
      for (let i = 0; i < 4; i++) {
        c.fillStyle = '#fff6d8';
        c.beginPath();
        c.arc(-w / 2 + 5 + i * (w - 10) / 3, 0, 2.4, 0, TAU);
        c.fill();
      }
      c.restore();
    }
  }
  // Warm bloom (static bake or subtle live pulse).
  c.globalCompositeOperation = 'lighter';
  for (const rig of RIGS_3D) {
    const p = project3D(rig.x, rig.y, rig.z);
    if (!Number.isFinite(p.x)) continue;
    const pulse = dynamicOnly ? 0.86 + 0.14 * Math.sin(time * 1.6 + rig.phase) : 1;
    const r = rig.r * pulse;
    const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, `rgba(255,246,214,${0.72 * pulse})`);
    g.addColorStop(0.2, `rgba(255,228,158,${0.36 * pulse})`);
    g.addColorStop(0.55, `rgba(255,202,112,${0.1 * pulse})`);
    g.addColorStop(1, 'rgba(255,190,90,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(p.x, p.y, r, 0, TAU);
    c.fill();
  }
  c.restore();
}

// ---- Pitch, markings, goals, boards & foreground ---------------------------

function fillPitch3D(c) {
  const L = PITCH.halfL;
  const W = PITCH.halfW;

  // Apron / track around the pitch.
  fillPoly3(c, [[-60, -39.6, 0], [60, -39.6, 0], [60, 48.6, 0], [-60, 48.6, 0]], '#142035');
  strokePoly3(c, [[-56.8, -36.8, 0], [56.8, -36.8, 0], [56.8, 36.8, 0], [-56.8, 36.8, 0]], 'rgba(255,255,255,0.035)', 1.2, true);

  // Pitch base + mowing stripes.
  fillPoly3(c, [[-L, -W, 0], [L, -W, 0], [L, W, 0], [-L, W, 0]], '#2b8346');
  const stripes = 12;
  const sw = (L * 2) / stripes;
  for (let i = 0; i < stripes; i++) {
    const xa = -L + i * sw;
    const xb = xa + sw;
    fillPoly3(
      c,
      [[xa, -W, 0], [xb, -W, 0], [xb, W, 0], [xa, W, 0]],
      i % 2 === 0 ? '#2f8d4a' : '#287c42',
    );
  }

  // Screen-space light wash clipped to the pitch quad.
  c.save();
  tracePoly3(c, [[-L, -W, 0], [L, -W, 0], [L, W, 0], [-L, W, 0]]);
  c.clip();
  const centre = project3D(0, 2, 0);
  const wash = c.createRadialGradient(centre.x, centre.y, 40, centre.x, centre.y, 680);
  wash.addColorStop(0, 'rgba(255,249,205,0.15)');
  wash.addColorStop(0.5, 'rgba(255,249,205,0.05)');
  wash.addColorStop(1, 'rgba(0,12,22,0.3)');
  c.fillStyle = wash;
  c.fillRect(150, 250, 1300, 560);

  const topShade = c.createLinearGradient(0, 300, 0, 430);
  topShade.addColorStop(0, 'rgba(0,12,24,0.3)');
  topShade.addColorStop(1, 'rgba(0,12,24,0)');
  c.fillStyle = topShade;
  c.fillRect(150, 290, 1300, 160);
  c.restore();

  drawMarkings3D(c);
}

function arcPoints(cx, cy, r, a0, a1, n = 20) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0]);
  }
  return pts;
}

function drawMarkings3D(c) {
  const L = PITCH.halfL;
  const W = PITCH.halfW;
  const white = 'rgba(245,250,244,0.9)';
  const lw = 2.05;
  const boxHalf = 20.16;
  const boxD = 16.5;
  const sixHalf = 9.16;
  const sixD = 5.5;
  const spotD = 11.0;
  const arcR = 9.15;

  c.save();
  c.lineCap = 'butt';
  c.lineJoin = 'round';

  // Outer boundary + halfway line.
  strokePoly3(c, [[-L, -W, 0], [L, -W, 0], [L, W, 0], [-L, W, 0]], white, lw, true);
  line3(c, 0, -W, 0, 0, W, 0, white, lw);

  // Centre circle + spot.
  strokePoly3(c, arcPoints(0, 0, 9.15, 0, TAU, 56), white, lw, true);
  const cdot = project3D(0, 0, 0);
  c.fillStyle = white;
  c.beginPath();
  c.arc(cdot.x, cdot.y, 2.4, 0, TAU);
  c.fill();

  // Penalty & six-yard boxes.
  for (const s of [-1, 1]) {
    const gx = s * L;
    const bx = gx - s * boxD;
    strokePoly3(c, [[gx, -boxHalf, 0], [bx, -boxHalf, 0], [bx, boxHalf, 0], [gx, boxHalf, 0]], white, lw);
    const sx = gx - s * sixD;
    strokePoly3(c, [[gx, -sixHalf, 0], [sx, -sixHalf, 0], [sx, sixHalf, 0], [gx, sixHalf, 0]], white, lw);

    const spotX = gx - s * spotD;
    const sp = project3D(spotX, 0, 0);
    c.fillStyle = white;
    c.beginPath();
    c.arc(sp.x, sp.y, 2.1, 0, TAU);
    c.fill();

    // Penalty arc: the part of the 9.15 m circle outside the box.
    const cosA = (boxD - spotD) / arcR;
    const ang = Math.acos(clamp(cosA, -1, 1));
    const base = s < 0 ? 0 : Math.PI;
    strokePoly3(c, arcPoints(spotX, 0, arcR, base - ang, base + ang, 18), white, lw);
  }

  // Corner arcs.
  const cr = 1.0;
  strokePoly3(c, arcPoints(L, -W, cr, Math.PI / 2, Math.PI, 6), white, lw);
  strokePoly3(c, arcPoints(L, W, cr, Math.PI, Math.PI * 1.5, 6), white, lw);
  strokePoly3(c, arcPoints(-L, -W, cr, 0, Math.PI / 2, 6), white, lw);
  strokePoly3(c, arcPoints(-L, W, cr, Math.PI * 1.5, TAU, 6), white, lw);

  c.restore();
}

function drawGoal3D(c, side) {
  const gx = side * PITCH.halfL;
  const bx = side * (PITCH.halfL + PITCH.goalDepth);
  const yH = PITCH.goalHalf;
  const H = PITCH.goalH;
  const backTop = 1.9;

  // Net panels (very subtle fill).
  fillPoly3(c, [[bx, -yH, 0], [bx, yH, 0], [bx, yH, backTop], [bx, -yH, backTop]], 'rgba(232,244,255,0.08)');
  fillPoly3(c, [[gx, -yH, H], [gx, yH, H], [bx, yH, backTop], [bx, -yH, backTop]], 'rgba(232,244,255,0.055)');
  fillPoly3(c, [[gx, yH, 0], [bx, yH, 0], [bx, yH, backTop], [gx, yH, H]], 'rgba(232,244,255,0.04)');
  fillPoly3(c, [[gx, -yH, 0], [bx, -yH, 0], [bx, -yH, backTop], [gx, -yH, H]], 'rgba(232,244,255,0.04)');

  // Net mesh.
  const net = 'rgba(232,244,255,0.3)';
  for (let i = 1; i < 12; i++) {
    const y = -yH + (i / 12) * yH * 2;
    line3(c, bx, y, 0, bx, y, backTop, net, 0.75);
  }
  for (let i = 1; i < 4; i++) {
    const z = (i / 4) * backTop;
    line3(c, bx, -yH, z, bx, yH, z, net, 0.75);
  }
  for (const s of [-1, 1]) {
    for (let i = 1; i < 5; i++) {
      const t = i / 5;
      line3(c, gx, s * yH, H * (1 - t * 0.22), bx, s * yH, backTop * t, net, 0.65);
    }
  }

  // Frame: front posts + crossbar (thick white), back frame thinner.
  const white = '#f3f7ff';
  line3(c, gx, -yH, 0, gx, -yH, H, white, 3.2);
  line3(c, gx, yH, 0, gx, yH, H, white, 3.2);
  line3(c, gx, -yH, H, gx, yH, H, white, 3.0);
  const backWhite = 'rgba(238,246,255,0.82)';
  line3(c, bx, -yH, 0, bx, -yH, backTop, backWhite, 1.8);
  line3(c, bx, yH, 0, bx, yH, backTop, backWhite, 1.8);
  line3(c, bx, -yH, backTop, bx, yH, backTop, backWhite, 1.8);
  line3(c, bx, -yH, 0, bx, yH, 0, backWhite, 1.4);
  line3(c, gx, -yH, 0, bx, -yH, 0, backWhite, 1.6);
  line3(c, gx, yH, 0, bx, yH, 0, backWhite, 1.6);
  line3(c, gx, -yH, H, bx, -yH, backTop, backWhite, 1.7);
  line3(c, gx, yH, H, bx, yH, backTop, backWhite, 1.7);
}

function drawCornerFlags3D(c) {
  const corners = [
    [-PITCH.halfL + 0.35, -PITCH.halfW + 0.35, '#0b3f96', '#a30d47'],
    [PITCH.halfL - 0.35, -PITCH.halfW + 0.35, '#d20a2e', '#eef2f8'],
    [PITCH.halfL - 0.35, PITCH.halfW - 0.35, '#d20a2e', '#eef2f8'],
    [-PITCH.halfL + 0.35, PITCH.halfW - 0.35, '#0b3f96', '#a30d47'],
  ];
  for (const [x, y, c1, c2] of corners) {
    line3(c, x, y, 0, x, y, 1.55, 'rgba(242,246,255,0.9)', 1.6);
    const top = project3D(x, y, 1.55);
    const tip = project3D(x + (x < 0 ? 1.0 : -1.0), y, 1.5);
    const bottom = project3D(x, y, 1.05);
    c.fillStyle = c1;
    c.beginPath();
    c.moveTo(top.x, top.y);
    c.lineTo(tip.x, tip.y);
    c.lineTo(bottom.x, bottom.y);
    c.closePath();
    c.fill();
    c.fillStyle = c2;
    c.beginPath();
    c.moveTo(top.x, top.y);
    c.lineTo((top.x + tip.x) / 2, (top.y + tip.y) / 2);
    c.lineTo(bottom.x, bottom.y);
    c.closePath();
    c.fill();
  }
}

function drawBoard3D(c, ax, ay, bx, by, height, panels, withText = false) {
  const dx = bx - ax;
  const dy = by - ay;
  // Base frame.
  fillPoly3(c, [[ax, ay, 0], [bx, by, 0], [bx, by, height + 0.12], [ax, ay, height + 0.12]], 'rgba(4,8,16,0.9)');
  for (let i = 0; i < panels; i++) {
    const t0 = i / panels;
    const t1 = (i + 1) / panels;
    const x0 = ax + dx * t0;
    const x1 = ax + dx * t1;
    const y0 = ay + dy * t0;
    const y1 = ay + dy * t1;
    const panel = LED_PANELS[i % LED_PANELS.length];
    fillPoly3(c, [[x0, y0, 0.04], [x1, y1, 0.04], [x1, y1, height], [x0, y0, height]], panel.bg);
    // Glass gloss.
    line3(c, x0, y0, height, x1, y1, height, 'rgba(255,255,255,0.3)', 1.1);
    line3(c, x0, y0, 0.06, x1, y1, 0.06, 'rgba(0,0,0,0.45)', 1.2);
    if (withText) {
      const tm = (t0 + t1) / 2;
      const pm = project3D(ax + dx * tm, ay + dy * tm, height * 0.55);
      if (!Number.isFinite(pm.x)) continue;
      const fs = clamp(pm.ppm * height * 0.44, 4.8, 7.6);
      c.save();
      c.fillStyle = panel.fg;
      c.font = `800 ${fs}px ${FONT_SANS}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      if ('letterSpacing' in c) c.letterSpacing = `${(fs * 0.1).toFixed(2)}px`;
      c.fillText(panel.text, pm.x, pm.y);
      if ('letterSpacing' in c) c.letterSpacing = '0px';
      c.restore();
    }
  }
}

function drawForeground3D(c) {
  // Deep foreground floor (below the near apron).
  fillPoly3(c, [[-85, 46.5, 0], [85, 46.5, 0], [85, 74, 0], [-85, 74, 0]], '#070e1b');
  fillPoly3(c, [[-62, 44, 0], [62, 44, 0], [62, 48.6, 0], [-62, 48.6, 0]], '#101b2e');

  // Technical-area dashes.
  for (const [xa, xb] of [[-30, -12], [12, 30]]) {
    const steps = 8;
    for (let i = 0; i < steps; i += 2) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      line3(c, xa + (xb - xa) * t0, 36.3, 0, xa + (xb - xa) * t1, 36.3, 0, 'rgba(235,244,255,0.3)', 1.4);
    }
  }

  // Near touchline LED board (facing the camera).
  drawBoard3D(c, -52, 35.2, 52, 35.2, 0.95, 12, true);

  // Dugouts: home (left, blaugrana roof) and away (right, red/white roof).
  for (const side of [-1, 1]) {
    const cx = side * 21;
    const x0 = cx - 8;
    const x1 = cx + 8;
    const yF = 38.0;
    const yB = 41.2;
    const h = 2.35;
    // Back glass wall.
    fillPoly3(c, [[x0, yB, 0], [x1, yB, 0], [x1, yB, h], [x0, yB, h]], 'rgba(18,38,66,0.72)');
    strokePoly3(c, [[x0, yB, 0], [x1, yB, 0], [x1, yB, h], [x0, yB, h]], 'rgba(135,175,235,0.45)', 1.2, true);
    // Side glass panels.
    fillPoly3(c, [[x0, yF, 0], [x0, yB, 0], [x0, yB, h], [x0, yF, h * 0.85]], 'rgba(18,38,66,0.5)');
    fillPoly3(c, [[x1, yF, 0], [x1, yB, 0], [x1, yB, h], [x1, yF, h * 0.85]], 'rgba(18,38,66,0.5)');
    // Seat strip.
    fillPoly3(c, [[x0 + 0.6, 39.0, 0.45], [x1 - 0.6, 39.0, 0.45], [x1 - 0.6, 40.2, 0.45], [x0 + 0.6, 40.2, 0.45]], side < 0 ? '#0b3f96' : '#d20a2e');
    for (let k = 0; k < 8; k++) {
      const sx = x0 + 1.4 + k * 1.85;
      fillPoly3(c, [[sx, 39.2, 0.45], [sx + 1.2, 39.2, 0.45], [sx + 1.2, 39.2, 1.05], [sx, 39.2, 1.05]], side < 0 ? (k % 2 ? '#a30d47' : '#0b3f96') : (k % 2 ? '#f4f7fc' : '#d20a2e'));
    }
    // Roof (translucent) + frame.
    fillPoly3(c, [[x0 - 0.3, 37.4, h], [x1 + 0.3, 37.4, h], [x1 + 0.3, 42.2, h + 0.25], [x0 - 0.3, 42.2, h + 0.25]], 'rgba(14,28,50,0.86)');
    strokePoly3(c, [[x0 - 0.3, 37.4, h], [x1 + 0.3, 37.4, h], [x1 + 0.3, 42.2, h + 0.25], [x0 - 0.3, 42.2, h + 0.25]], 'rgba(140,178,238,0.55)', 1.3, true);
    drawRimGradient(c, x0, 37.42, h + 0.03, x1, 37.42, h + 0.03, 2, 0.82);
    // Front posts.
    line3(c, x0, 37.8, 0, x0, 37.8, h, 'rgba(150,188,246,0.6)', 1.4);
    line3(c, x1, 37.8, 0, x1, 37.8, h, 'rgba(150,188,246,0.6)', 1.4);
  }
}

// ---------------------------------------------------------------------------
// Sky & backdrop builder
// ---------------------------------------------------------------------------

function drawSky3D(c, cw, ch) {
  const base = c.createLinearGradient(0, 0, 0, ch);
  base.addColorStop(0, '#040a18');
  base.addColorStop(0.35, '#0b1b38');
  base.addColorStop(0.62, '#1a355f');
  base.addColorStop(0.82, '#0c1c37');
  base.addColorStop(1, '#050c19');
  c.fillStyle = base;
  c.fillRect(0, 0, cw, ch);

  const glow = c.createRadialGradient(cw * 0.5, ch * 0.62, 0, cw * 0.5, ch * 0.62, Math.max(cw, ch) * 0.62);
  glow.addColorStop(0, 'rgba(86,140,246,0.34)');
  glow.addColorStop(0.5, 'rgba(64,104,204,0.12)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = glow;
  c.fillRect(0, 0, cw, ch);

  const rose = c.createRadialGradient(cw * 0.86, ch * 0.08, 0, cw * 0.86, ch * 0.08, Math.max(cw, ch) * 0.4);
  rose.addColorStop(0, 'rgba(190,84,176,0.22)');
  rose.addColorStop(1, 'rgba(190,84,176,0)');
  c.fillStyle = rose;
  c.fillRect(0, 0, cw, ch);

  const rng = mulberry32(0x3d57a2);
  const count = Math.round((cw * ch) / 7600);
  for (let i = 0; i < count; i++) {
    const x = rng() * cw;
    const y = rng() * ch * 0.82;
    const r = 0.45 + rng() * 1.3;
    const a = 0.22 + rng() * 0.68;
    c.fillStyle = rng() < 0.2
      ? `rgba(185,214,255,${a.toFixed(3)})`
      : `rgba(255,244,224,${a.toFixed(3)})`;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
  }

  const vg = c.createRadialGradient(cw * 0.5, ch * 0.5, Math.min(cw, ch) * 0.36, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.8);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.45)');
  c.fillStyle = vg;
  c.fillRect(0, 0, cw, ch);
}

function generateExtras3D(fans) {
  const rng = mulberry32(0x77aa11);
  const usable = fans.filter((f) => !f.flag && f.depth < 118);
  const phones = [];
  for (let i = 0; i < PHONE_COUNT; i++) {
    const f = usable[Math.floor(rng() * usable.length)];
    phones.push({
      x: f.x, y: f.y, z: f.z + 0.45,
      phase: rng() * TAU,
      speed: 0.7 + rng() * 1.3,
      warm: rng() < 0.75,
      size: 0.5 + rng() * 0.35,
    });
  }
  const flashes = [];
  for (let i = 0; i < FLASH_COUNT; i++) {
    const f = usable[Math.floor(rng() * usable.length)];
    flashes.push({
      x: f.x, y: f.y, z: f.z + 0.55,
      phase: rng() * TAU,
      period: 2.6 + rng() * 3.6,
      offset: rng() * 30,
      size: 1.8 + rng() * 1.3,
    });
  }

  // 3D confetti starting above the stands and drifting over the pitch.
  const colors = [HOME.primary, HOME.secondary, HOME.accent, AWAY.primary, AWAY.secondary, '#ffffff', '#ffd166'];
  const confetti = [];
  for (let i = 0; i < CONFETTI_COUNT; i++) {
    const zone = rng();
    let x; let y; let z; let vx; let vy; let vz;
    if (zone < 0.42) {
      x = -56 + rng() * 112; y = -52 + rng() * 13; z = 11.5 + rng() * 4.5;
      vx = (rng() - 0.5) * 2.6; vy = 0.4 + rng() * 2.2; vz = 2.2 + rng() * 3.2;
    } else if (zone < 0.7) {
      x = -71 + rng() * 12; y = -36 + rng() * 74; z = 12 + rng() * 4.5;
      vx = 2.4 + rng() * 3.8; vy = (rng() - 0.5) * 1.6; vz = 2.2 + rng() * 3.2;
    } else if (zone < 0.96) {
      x = 59 + rng() * 12; y = -36 + rng() * 74; z = 12 + rng() * 4.5;
      vx = -(2.4 + rng() * 3.8); vy = (rng() - 0.5) * 1.6; vz = 2.2 + rng() * 3.2;
    } else {
      x = -40 + rng() * 80; y = 39 + rng() * 4; z = 10 + rng() * 4;
      vx = (rng() - 0.5) * 2.4; vy = -(1.4 + rng() * 2.0); vz = 2.4 + rng() * 3.2;
    }
    confetti.push({
      x, y, z, vx, vy, vz,
      g: 4.2 + rng() * 1.3,
      size: 0.4 + rng() * 0.3,
      rot: rng() * TAU,
      vr: (rng() - 0.5) * 9,
      sway: 0.5 + rng() * 1.2,
      swaySpeed: 2.4 + rng() * 2.6,
      phase: rng() * TAU,
      delay: rng() * 0.26,
      color: pickFrom(rng, colors),
      alpha: 0.78 + rng() * 0.22,
    });
  }

  return { phones, flashes, confetti };
}

function buildBackdrop3D({ cw, ch, dpr, view }) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(cw * dpr));
  canvas.height = Math.max(1, Math.round(ch * dpr));
  const c = canvas.getContext('2d');

  // Sky fills the whole viewport; the 3D scene lives in the 1600 x 900 letterbox.
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawSky3D(c, cw, ch);

  c.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, dpr * view.ox, dpr * view.oy);

  // Keep the 3D scene inside the 1600 x 900 band (portrait / ultrawide
  // letterboxing must show sky outside it, not overflow from the foreground
  // or the side roofs).
  c.save();
  c.beginPath();
  c.rect(0, 0, SCENE.width, SCENE.height);
  c.clip();

  drawStandsBackdrop(c);
  const fans = generateFans3D();
  drawFansBackdrop(c, fans);
  drawRigs3D(c);

  fillPitch3D(c);

  // Boards: far touchline and behind both goal lines.
  drawBoard3D(c, -52, -35.2, 52, -35.2, 0.95, 12, false);
  drawBoard3D(c, -55.4, -29.5, -55.4, 29.5, 0.95, 7, false);
  drawBoard3D(c, 55.4, -29.5, 55.4, 29.5, 0.95, 7, false);

  // Goals + corner flags.
  drawGoal3D(c, -1);
  drawGoal3D(c, 1);
  drawCornerFlags3D(c);

  drawForeground3D(c);
  c.restore();

  const extras = generateExtras3D(fans);
  return { canvas, fans, ...extras };
}

// ---------------------------------------------------------------------------
// Dynamic 3D rendering: billboards, ball, ground markers, crowd FX, confetti
// ---------------------------------------------------------------------------

let sprites3d = null;

function makeGlow3D(stops) {
  const cv = document.createElement('canvas');
  cv.width = 96;
  cv.height = 96;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
  for (const [o, col] of stops) g.addColorStop(o, col);
  c.fillStyle = g;
  c.fillRect(0, 0, 96, 96);
  return cv;
}

function getSprites3D() {
  if (!sprites3d) {
    sprites3d = {
      warm: makeGlow3D([
        [0, 'rgba(255,248,224,1)'],
        [0.16, 'rgba(255,224,150,0.9)'],
        [0.45, 'rgba(255,196,96,0.26)'],
        [1, 'rgba(255,180,70,0)'],
      ]),
      cool: makeGlow3D([
        [0, 'rgba(240,248,255,1)'],
        [0.16, 'rgba(190,224,255,0.88)'],
        [0.45, 'rgba(120,180,255,0.24)'],
        [1, 'rgba(90,150,255,0)'],
      ]),
      flash: makeGlow3D([
        [0, 'rgba(255,255,255,1)'],
        [0.14, 'rgba(226,240,255,0.88)'],
        [0.42, 'rgba(150,200,255,0.22)'],
        [1, 'rgba(120,170,255,0)'],
      ]),
    };
  }
  return sprites3d;
}

function buildFansBySector(fans) {
  const groups = Array.from({ length: 16 }, () => []);
  for (const f of fans) {
    const sector = Math.floor(worldSectorU(f.x, f.y) * 16) % 16;
    groups[sector].push(f);
  }
  return groups;
}

function drawCrowdFX3D(c, state, time, cheerAmt, waveElapsed, reduced) {
  const { warm, cool, flash } = getSprites3D();
  c.save();
  c.globalCompositeOperation = 'lighter';

  // La Ola: light up the fans of each sector as the wave passes.
  for (let s = 0; s < 16; s++) {
    const wv = waveRise(waveElapsed, s);
    if (wv < 0.06) continue;
    const list = state.fansBySector[s];
    for (const f of list) {
      const p = project3D(f.x, f.y, f.z + 0.45 * wv);
      if (!Number.isFinite(p.x)) continue;
      const r = clamp(p.ppm * 0.34, 1.0, 3.4);
      c.globalAlpha = clamp(wv * 0.62, 0, 1);
      c.fillStyle = '#fff2c8';
      c.beginPath();
      c.arc(p.x, p.y - p.ppm * 0.35, r, 0, TAU);
      c.fill();
    }
  }

  // Phone lights.
  for (const ph of state.phones) {
    const p = project3D(ph.x, ph.y, ph.z);
    if (!Number.isFinite(p.x)) continue;
    const tw = 0.5 + 0.5 * Math.sin(time * ph.speed + ph.phase);
    let a = 0.24 + 0.3 * tw + cheerAmt * 0.34;
    if (reduced) a *= 0.55;
    const r = clamp(p.ppm * ph.size, 1.7, 6.6) * (1 + 0.16 * tw);
    c.globalAlpha = clamp(a, 0, 1);
    c.drawImage(ph.warm ? warm : cool, p.x - r, p.y - r, r * 2, r * 2);
  }

  // Camera flashes.
  for (const fl of state.flashes) {
    const cyc = (((time + fl.offset) / fl.period) % 1 + 1) % 1;
    let a = cyc < 0.06 ? Math.sin((cyc / 0.06) * Math.PI) : 0;
    if (cheerAmt > 0.05) {
      const cyc2 = (((time * 1.8 + fl.offset * 1.37) / fl.period) % 1 + 1) % 1;
      if (cyc2 < 0.075) {
        a = Math.max(a, Math.sin((cyc2 / 0.075) * Math.PI) * (0.35 + cheerAmt * 0.65));
      }
    }
    if (reduced) a *= 0.55;
    if (a <= 0.02) continue;
    const p = project3D(fl.x, fl.y, fl.z);
    if (!Number.isFinite(p.x)) continue;
    const r = clamp(p.ppm * fl.size, 3.5, 13) * (0.85 + 0.4 * a);
    c.globalAlpha = a;
    c.drawImage(flash, p.x - r, p.y - r, r * 2, r * 2);
    c.strokeStyle = `rgba(255,255,255,${(a * 0.8).toFixed(3)})`;
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(p.x - r * 1.05, p.y);
    c.lineTo(p.x + r * 1.05, p.y);
    c.moveTo(p.x, p.y - r * 1.05);
    c.lineTo(p.x, p.y + r * 1.05);
    c.stroke();
  }

  c.restore();
}

function drawConfetti3D(c, elapsed, state, reduced) {
  if (!(elapsed >= 0) || elapsed > 4.7) return;
  const fade = clamp((4.7 - elapsed) / 0.75, 0, 1);
  c.save();
  for (const p of state.confetti) {
    const t = elapsed - p.delay;
    if (t <= 0) continue;
    const x = p.x + p.vx * t + Math.sin(t * p.swaySpeed + p.phase) * p.sway * Math.min(1, t);
    const y = p.y + p.vy * t + Math.cos(t * p.swaySpeed * 0.8 + p.phase) * p.sway * 0.5 * Math.min(1, t);
    const z = p.z + p.vz * t - 0.5 * p.g * t * t;
    if (z < 0.05 || z > 34) continue;
    const pt = project3D(x, y, z);
    if (!Number.isFinite(pt.x)) continue;
    const w = clamp(pt.ppm * p.size, 2.0, 9.0);
    const flip = Math.abs(Math.cos(t * p.swaySpeed * 1.4 + p.phase));
    c.globalAlpha = p.alpha * fade * Math.min(1, t / 0.12);
    c.save();
    c.translate(pt.x, pt.y);
    c.rotate(p.rot + p.vr * t * (reduced ? 0.4 : 1));
    c.fillStyle = p.color;
    c.fillRect(-w / 2, (-w * 1.25 * flip) / 2, w, w * 1.25 * flip + 0.7);
    c.restore();
  }
  c.restore();
}

// ---- Ground markers (flat on the pitch) ------------------------------------

function drawGroundRing3D(c, wx, wy, radius, style, lw, options = {}) {
  const { rot = 0, dashed = false, dash = [5, 4], glow = 0, glowColor = 'rgba(255,205,90,0.8)', fill = null, alpha = 1 } = options;
  const segs = 32;
  const pts = [];
  for (let i = 0; i < segs; i++) {
    const a = rot + (i / segs) * TAU;
    const p = project3D(wx + Math.cos(a) * radius, wy + Math.sin(a) * radius, 0.02);
    pts.push(p);
  }
  c.save();
  c.globalAlpha = alpha;
  c.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) c.moveTo(pts[i].x, pts[i].y);
    else c.lineTo(pts[i].x, pts[i].y);
  }
  c.closePath();
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (style) {
    c.strokeStyle = style;
    c.lineWidth = lw;
    if (dashed) c.setLineDash(dash);
    if (glow > 0) {
      c.shadowColor = glowColor;
      c.shadowBlur = glow;
    }
    c.stroke();
  }
  c.restore();
}

// ---- Player billboards -------------------------------------------------------

function drawPlayer3D(c, match, p, time, reduced, controller = 0) {
  const isUser = controller > 0;
  const col = p.team === 'home' ? HOME : AWAY;
  const w = sceneToWorld(p.x, p.y);
  const g = project3D(w.x, w.y, 0);
  if (!Number.isFinite(g.x)) return;

  const speed = Math.hypot(p.vx, p.vy);
  const moving = speed > 18;
  // Slightly exaggerated billboard size so numbers and kits stay readable.
  const h = clamp(g.ppm * 4.25, 24, 58);
  const bodyW = h * 0.36;
  const groundY = g.y;
  const run = moving && !reduced ? Math.sin(p.runPhase) : 0;
  const bob = moving && !reduced ? Math.abs(Math.sin(p.runPhase)) * h * 0.025 : 0;

  // Kit colours.
  let shirt = col.primary;
  let trim = col.secondary;
  let sockColor = p.team === 'home' ? '#0b3f96' : '#7c0a1e';
  let shortsColor = p.team === 'home' ? '#071c47' : '#f4f7fc';
  let numberColor = '#ffffff';
  if (p.gk) {
    if (p.team === 'home') {
      shirt = '#c7f24a';
      trim = '#22431a';
      sockColor = '#22431a';
      shortsColor = '#1a3413';
      numberColor = '#14260b';
    } else {
      shirt = '#ff9a2f';
      trim = '#53250a';
      sockColor = '#53250a';
      shortsColor = '#3a1a05';
      numberColor = '#2a1202';
    }
  }

  // Ground shadow.
  c.fillStyle = 'rgba(0,8,6,0.44)';
  c.beginPath();
  c.ellipse(g.x + h * 0.09, groundY + h * 0.03, h * 0.27, h * 0.075, 0, 0, TAU);
  c.fill();

  // Legs + boots.
  const hipY = groundY - h * 0.42;
  const legW = Math.max(2.2, h * 0.095);
  for (const s of [-1, 1]) {
    const swing = s * run * h * 0.11;
    const legX = g.x + s * bodyW * 0.22;
    c.fillStyle = sockColor;
    rr(c, legX - legW * 0.5 + swing * 0.35, hipY + h * 0.04, legW, h * 0.3, legW * 0.45);
    c.fill();
    c.fillStyle = '#0a101c';
    c.beginPath();
    c.ellipse(legX + swing + s * h * 0.025, groundY - h * 0.018, h * 0.085, h * 0.045, 0, 0, TAU);
    c.fill();
  }

  // Shorts.
  c.fillStyle = shortsColor;
  rr(c, g.x - bodyW * 0.5, hipY - h * 0.035, bodyW, h * 0.2, h * 0.035);
  c.fill();
  if (p.team === 'away' && !p.gk) {
    c.fillStyle = '#d20a2e';
    c.fillRect(g.x - bodyW * 0.5 + 0.5, hipY - h * 0.035, bodyW - 1, Math.max(1.3, h * 0.04));
  }

  // Arms (sleeves + hands).
  const armSwing = run * h * 0.05;
  c.fillStyle = shirt;
  rr(c, g.x - bodyW * 0.63 - armSwing * 0.5, groundY - h * 0.78, bodyW * 0.21, h * 0.23, bodyW * 0.09);
  c.fill();
  rr(c, g.x + bodyW * 0.42 + armSwing * 0.5, groundY - h * 0.78, bodyW * 0.21, h * 0.23, bodyW * 0.09);
  c.fill();
  c.fillStyle = p.skin;
  c.beginPath();
  c.arc(g.x - bodyW * 0.525 - armSwing * 0.6, groundY - h * 0.535, Math.max(1.3, h * 0.055), 0, TAU);
  c.fill();
  c.beginPath();
  c.arc(g.x + bodyW * 0.525 + armSwing * 0.6, groundY - h * 0.535, Math.max(1.3, h * 0.055), 0, TAU);
  c.fill();

  // Torso jersey.
  const torsoTop = groundY - h * 0.83 - bob;
  const torsoH = h * 0.48;
  c.save();
  rr(c, g.x - bodyW * 0.5, torsoTop, bodyW, torsoH, bodyW * 0.2);
  c.fillStyle = shirt;
  c.fill();
  c.clip();
  if (!p.gk) {
    if (p.team === 'home') {
      for (let i = 0; i < 4; i++) {
        if (i % 2 === 0) continue;
        c.fillStyle = col.secondary;
        c.fillRect(g.x - bodyW * 0.5 + (i * bodyW) / 4, torsoTop, bodyW / 4 + 0.5, torsoH);
      }
      c.fillStyle = 'rgba(245,200,76,0.9)';
      c.fillRect(g.x - 0.7, torsoTop, 1.4, torsoH);
    } else {
      c.fillStyle = col.secondary;
      c.fillRect(g.x - bodyW * 0.13, torsoTop, bodyW * 0.26, torsoH);
      c.fillStyle = 'rgba(255,255,255,0.32)';
      c.fillRect(g.x - bodyW * 0.5, torsoTop, bodyW, torsoH * 0.11);
    }
  } else {
    c.fillStyle = rgba(trim, 0.78);
    c.fillRect(g.x - bodyW * 0.5, torsoTop + torsoH * 0.33, bodyW, torsoH * 0.2);
  }
  const grad = c.createLinearGradient(g.x - bodyW * 0.5, 0, g.x + bodyW * 0.5, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.3)');
  c.fillStyle = grad;
  c.fillRect(g.x - bodyW * 0.5, torsoTop, bodyW, torsoH);
  c.restore();

  c.strokeStyle = 'rgba(3,8,16,0.66)';
  c.lineWidth = Math.max(1, h * 0.032);
  rr(c, g.x - bodyW * 0.5, torsoTop, bodyW, torsoH, bodyW * 0.2);
  c.stroke();

  // Head + hair.
  const headR = Math.max(2.8, h * 0.125);
  const headY = torsoTop - headR * 0.72;
  c.fillStyle = 'rgba(3,8,16,0.55)';
  c.beginPath();
  c.arc(g.x, headY, headR * 1.12, 0, TAU);
  c.fill();
  c.fillStyle = p.skin;
  c.beginPath();
  c.arc(g.x, headY, headR, 0, TAU);
  c.fill();
  c.fillStyle = p.hair;
  c.beginPath();
  c.arc(g.x, headY - headR * 0.14, headR * 0.98, Math.PI * 0.98, Math.PI * 2.02);
  c.closePath();
  c.fill();

  // Shirt number.
  const numY = torsoTop + torsoH * 0.56;
  c.save();
  c.font = `800 ${Math.max(7, h * 0.35)}px ${FONT_CONDENSED}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = Math.max(1.8, h * 0.09);
  c.lineJoin = 'round';
  c.strokeStyle = 'rgba(3,8,16,0.8)';
  c.strokeText(String(p.number), g.x, numY);
  c.fillStyle = numberColor;
  c.fillText(String(p.number), g.x, numY);
  c.restore();

  // Goalkeeper name tag (Luigi in Bavaria's orange kit is easy to spot).
  if (p.gk) {
    const fs = Math.max(8, Math.min(10.5, h * 0.34));
    c.save();
    c.font = `700 ${fs}px ${FONT_SANS}`;
    if ('letterSpacing' in c) c.letterSpacing = '0.7px';
    const label = p.name.toUpperCase();
    const tw = c.measureText(label).width;
    const tagW = tw + 11;
    const tagH = fs + 5.5;
    const tagX = g.x - tagW / 2;
    const tagY = headY - headR - tagH - 6;
    rr(c, tagX, tagY, tagW, tagH, tagH / 2);
    c.fillStyle = 'rgba(5,12,24,0.82)';
    c.fill();
    c.strokeStyle = 'rgba(165,195,245,0.42)';
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = p.team === 'home' ? '#e8ff9a' : '#ffe0bd';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(label, g.x, tagY + tagH / 2 + 0.5);
    if ('letterSpacing' in c) c.letterSpacing = '0px';
    c.restore();
  }

  // Pass target badge above the best teammate: gold "P" for Player 1,
  // rose "U" for Player 2.
  const ownerTeam = match.ball.owner ? match.ball.owner.team : null;
  let passBadge = null;
  if (!isUser && match.state === 'play' && ownerTeam === p.team) {
    if (match.passHints && match.passHints.bestId === p.id) {
      passBadge = { text: 'P', bg: '#ffd166', fg: '#261600' };
    } else if (match.passHints2 && match.passHints2.bestId === p.id) {
      passBadge = { text: 'U', bg: '#ffb3c4', fg: '#3a0a15' };
    }
  }
  if (passBadge) {
    const fs = Math.max(9, Math.min(11, h * 0.34));
    const bx = g.x;
    const by = headY - headR - 9;
    rr(c, bx - 8, by - 8, 16, 15, 4.5);
    c.fillStyle = passBadge.bg;
    c.fill();
    c.strokeStyle = 'rgba(10,18,32,0.82)';
    c.lineWidth = 1.1;
    c.stroke();
    c.fillStyle = passBadge.fg;
    c.font = `800 ${fs}px ${FONT_SANS}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(passBadge.text, bx, by - 0.5);
  }

  // Selected-player chevron (gold for P1, rose for P2).
  if (isUser) {
    const bobMark = reduced ? 0 : Math.sin(time * 5) * 1.5;
    const my = headY - headR - 10 + bobMark;
    c.save();
    c.fillStyle = controller === 2 ? '#ff9fb5' : '#ffd166';
    c.strokeStyle = 'rgba(10,18,32,0.88)';
    c.lineWidth = 1.5;
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(g.x - 6.6, my - 6.4);
    c.lineTo(g.x + 6.6, my - 6.4);
    c.lineTo(g.x, my + 1.6);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
  }

  // Shot charge bar above the player.
  const charge = controller === 1 ? match.shotCharge : controller === 2 ? match.shotCharge2 : 0;
  if (isUser && charge > 0) {
    const barW = Math.max(28, h * 0.95);
    const barH = 5.5;
    const barX = g.x - barW / 2;
    const barY = headY - headR - 21 - (p.gk ? 18 : 0);
    rr(c, barX, barY, barW, barH, 2.6);
    c.fillStyle = 'rgba(4,10,20,0.75)';
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.28)';
    c.lineWidth = 1;
    c.stroke();
    const q = clamp(charge, 0, 1);
    rr(c, barX + 1, barY + 1, Math.max(1, (barW - 2) * q), barH - 2, 2);
    if (controller === 2) c.fillStyle = q > 0.85 ? '#ff5c82' : q > 0.5 ? '#ff8fa8' : '#ffd1dc';
    else c.fillStyle = q > 0.85 ? '#ff7a45' : q > 0.5 ? '#ffb84a' : '#ffe08a';
    c.fill();
  }
}

// ---- Ball -------------------------------------------------------------------

function drawBall3D(c, match, time, reduced) {
  const b = match.ball;
  const w = sceneToWorld(b.x, b.y);
  const ground = project3D(w.x, w.y, 0);
  const lifted = project3D(w.x, w.y, 0.45);
  if (!Number.isFinite(ground.x)) return;

  const r = clamp(lifted.ppm * 0.85, 4.4, 8.4);
  const speed = Math.hypot(b.vx, b.vy);

  // Shadow.
  c.fillStyle = 'rgba(0,8,6,0.45)';
  c.beginPath();
  c.ellipse(ground.x + r * 0.35, ground.y + r * 0.16, r * 0.95, r * 0.38, 0, 0, TAU);
  c.fill();

  // Trail for fast passes / shots (offset backwards in world X/Y).
  if (!b.owner && speed > 380) {
    const inv = 1 / speed;
    for (let i = 1; i <= 3; i++) {
      const back = i * 0.32;
      const gp = project3D(w.x - b.vx * inv * back, w.y - b.vy * inv * back, 0.45);
      c.fillStyle = `rgba(255,255,255,${(0.13 - i * 0.035).toFixed(3)})`;
      c.beginPath();
      c.arc(gp.x, gp.y, r * (1 - i * 0.14), 0, TAU);
      c.fill();
    }
  } else if (b.owner && b.owner.dribbleTimer > 0 && speed > 25) {
    // Teal trail while dribbling.
    const inv = 1 / speed;
    for (let i = 1; i <= 3; i++) {
      const back = i * 0.3;
      const gp = project3D(w.x - b.vx * inv * back, w.y - b.vy * inv * back, 0.45);
      c.fillStyle = `rgba(140,255,225,${(0.24 - i * 0.055).toFixed(3)})`;
      c.beginPath();
      c.arc(gp.x, gp.y, r * (1 - i * 0.12), 0, TAU);
      c.fill();
    }
  }

  c.save();
  c.translate(lifted.x, lifted.y);
  c.rotate(b.rot);
  const g = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.1);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.65, '#eef3f8');
  g.addColorStop(1, '#b3bfd1');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.fill();
  c.fillStyle = 'rgba(15,23,42,0.9)';
  c.beginPath();
  c.arc(0, 0, r * 0.33, 0, TAU);
  c.fill();
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5 + 0.3;
    c.beginPath();
    c.arc(Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68, r * 0.26, 0, TAU);
    c.fill();
  }
  c.strokeStyle = 'rgba(8,14,26,0.82)';
  c.lineWidth = 1.3;
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.stroke();
  c.restore();

  const glint = reduced ? 0.55 : 0.45 + 0.25 * Math.sin(time * 3.1 + b.x * 0.01);
  c.fillStyle = `rgba(255,255,255,${glint.toFixed(3)})`;
  c.beginPath();
  c.arc(lifted.x - r * 0.38, lifted.y - r * 0.42, Math.max(1, r * 0.23), 0, TAU);
  c.fill();
}

// ---------------------------------------------------------------------------
// Public 3D renderer factory
// ---------------------------------------------------------------------------

export function createView3DRenderer() {
  let backdrop = null;
  let sig = '';
  let state = null;

  return {
    ensureBackdrop({ cw, ch, dpr, view }) {
      const nextSig = `${cw}x${ch}@${dpr}`;
      if (!backdrop || nextSig !== sig) {
        const res = buildBackdrop3D({ cw, ch, dpr, view });
        backdrop = res.canvas;
        state = { ...res, fansBySector: buildFansBySector(res.fans) };
        sig = nextSig;
      }
      return backdrop;
    },

    /** Per-frame 3D overlay, drawn in scene coordinates after the backdrop. */
    render(c, app, time) {
      if (!state || !app.match) return;
      const match = app.match;
      const reduced = Boolean(app.reducedMotion);
      const cheerElapsed = Number.isFinite(app.cheerStart) ? time - app.cheerStart : Infinity;
      const waveElapsed = Number.isFinite(app.waveStart) ? time - app.waveStart : Infinity;
      const cheerAmt = cheerEnvelope(cheerElapsed);

      // Crowd life: wave highlights, phone lights, camera flashes.
      drawCrowdFX3D(c, state, time, cheerAmt, waveElapsed, reduced);

      const ball = match.ball;
      const user = getUserPlayer(match);
      const user2 = getUser2Player(match);

      // Ground markers: Player 1 gold, Player 2 rose.
      if (user) {
        const uw = sceneToWorld(user.x, user.y);
        const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);
        drawGroundRing3D(c, uw.x, uw.y, 1.75 + pulse * 0.12, `rgba(255,209,102,${(0.55 + pulse * 0.35).toFixed(3)})`, 3.0, {
          glow: 10,
          fill: 'rgba(255,205,90,0.07)',
        });
      }
      if (user2) {
        const uw = sceneToWorld(user2.x, user2.y);
        const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);
        drawGroundRing3D(c, uw.x, uw.y, 1.75 + pulse * 0.12, `rgba(255,159,181,${(0.58 + pulse * 0.35).toFixed(3)})`, 3.0, {
          glow: 10,
          glowColor: 'rgba(255,120,150,0.82)',
          fill: 'rgba(255,140,165,0.07)',
        });
      }

      // Pass options: P1 = cyan rings + gold best; P2 = pale rose + rose best.
      const drawHints3D = (ownerPlayer, hints, variant) => {
        if (!ownerPlayer || ball.owner !== ownerPlayer || match.state !== 'play' || !hints) return;
        const p2 = variant === 'p2';
        for (const opt of hints.options) {
          if (!opt.reachable || opt.id === hints.bestId) continue;
          const mate = playerById(match, opt.id);
          if (!mate) continue;
          const mw = sceneToWorld(mate.x, mate.y);
          drawGroundRing3D(c, mw.x, mw.y, 1.55, p2 ? 'rgba(255,170,196,0.68)' : 'rgba(125,235,255,0.64)', 2.3, {
            dashed: true,
            dash: [5, 5],
            rot: time * 0.6,
          });
        }
        if (hints.bestId != null) {
          const best = playerById(match, hints.bestId);
          if (best) {
            const tw = sceneToWorld(best.x, best.y);
            drawGroundRing3D(c, tw.x, tw.y, 1.74, p2 ? 'rgba(255,159,181,0.95)' : 'rgba(255,224,138,0.95)', 2.9, {
              dashed: true,
              dash: [6, 4],
              rot: time * 0.9,
              glow: 9,
              glowColor: p2 ? 'rgba(255,120,150,0.88)' : 'rgba(255,205,90,0.85)',
              fill: p2 ? 'rgba(255,140,165,0.07)' : 'rgba(255,205,90,0.07)',
            });
          }
        }
      };
      drawHints3D(user, match.passHints, 'p1');
      drawHints3D(user2, match.passHints2, 'p2');

      // Teal ring under any player in a dribble burst.
      for (const p of match.players) {
        if (p.dribbleTimer > 0) {
          const pw = sceneToWorld(p.x, p.y);
          const dp = 0.65 + 0.3 * Math.sin(time * 20);
          drawGroundRing3D(c, pw.x, pw.y, 1.82, `rgba(94,240,205,${dp.toFixed(3)})`, 2.9, {
            fill: 'rgba(60,230,190,0.08)',
          });
        }
      }

      // Drawables sorted far -> near (bigger depth first).
      const items = [];
      for (const p of match.players) {
        const pw = sceneToWorld(p.x, p.y);
        const depth = project3D(pw.x, pw.y, 0).depth;
        items.push({ kind: 'player', p, depth });
      }
      const bw = sceneToWorld(ball.x, ball.y);
      items.push({ kind: 'ball', depth: project3D(bw.x, bw.y, 0).depth });
      items.sort((a, b) => b.depth - a.depth);

      for (const item of items) {
        if (item.kind === 'ball') {
          drawBall3D(c, match, time, reduced);
        } else {
          const ctrl = match.state === 'fulltime' ? 0
            : user && item.p.id === user.id ? 1
              : user2 && item.p.id === user2.id ? 2 : 0;
          drawPlayer3D(c, match, item.p, time, reduced, ctrl);
        }
      }

      // Celebratory confetti drifting over the 3D pitch and stands.
      drawConfetti3D(c, cheerElapsed, state, reduced);
    },
  };
}
