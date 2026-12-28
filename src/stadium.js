// Stadium painter: night sky, roof ring, floodlights, seating bowl, pitch,
// goals, LED boards, tunnel and the hanging scoreboard.
//
// Everything that never moves is pre-rendered once into a full-screen
// "backdrop" canvas. Each frame then draws the backdrop plus the dynamic
// layers (light beams, crowd, LED boards, floodlight bloom, scoreboard).

import {
  SCENE,
  STADIUM,
  TEAMS,
  AISLE_US,
  AISLE_HALF_ANGLE,
  LED_PANELS,
} from './config.js';
import {
  TAU,
  mulberry32,
  rr,
  traceRoundRect,
  insetRect,
  formatNumber,
  FONT_CONDENSED,
  FONT_SANS,
} from './utils.js';
import { renderCrowd } from './crowd.js';
import { renderMatch } from './match-render.js';
import { drawCrest } from './crests.js';
import { phaseLabel, formatClock } from './match.js';

const PITCH = STADIUM.pitch;
const PLAY = STADIUM.play;
const APRON = STADIUM.apron;
const BOWL = STADIUM.bowl;
const ROOF = STADIUM.roof;
const PCX = STADIUM.pitchCenter.x;
const PCY = STADIUM.pitchCenter.y;

const SCOREBOARD = { x: 528, y: 16, w: 544, h: 132 };

export const LED_BOARDS = [
  { x: 434, y: 238, w: 732, h: 11, vertical: false, dir: -1 },
  { x: 434, y: 727, w: 732, h: 11, vertical: false, dir: 1 },
  { x: 416, y: 258, w: 12, h: 460, vertical: true, dir: 1 },
  { x: 1172, y: 258, w: 12, h: 460, vertical: true, dir: -1 },
];

const CORNER_FLAGS = [
  { x: PLAY.x + 3, y: PLAY.y + 3, team: 'baercelona', phase: 0.2 },
  { x: PLAY.x + PLAY.w - 3, y: PLAY.y + 3, team: 'bavaria', phase: 1.4 },
  { x: PLAY.x + PLAY.w - 3, y: PLAY.y + PLAY.h - 3, team: 'bavaria', phase: 2.7 },
  { x: PLAY.x + 3, y: PLAY.y + PLAY.h - 3, team: 'baercelona', phase: 4.0 },
];

// Four floodlight banks on the roof corners.
const RIGS = [
  { x: 136, y: 100, rot: -0.58, phase: 0.2, target: { x: 610, y: 330 }, spread: 195 },
  { x: 1464, y: 100, rot: 0.58, phase: 1.7, target: { x: 990, y: 330 }, spread: 195 },
  { x: 136, y: 812, rot: 0.58, phase: 3.1, target: { x: 610, y: 646 }, spread: 195 },
  { x: 1464, y: 812, rot: -0.58, phase: 4.6, target: { x: 990, y: 646 }, spread: 195 },
];

// ---------------------------------------------------------------------------
// View helpers
// ---------------------------------------------------------------------------

export function computeView(cw, ch) {
  const scale = Math.min(cw / SCENE.width, ch / SCENE.height);
  return {
    scale,
    ox: (cw - SCENE.width * scale) / 2,
    oy: (ch - SCENE.height * scale) / 2,
  };
}

// ---------------------------------------------------------------------------
// Static backdrop
// ---------------------------------------------------------------------------

function makeGlow(stops) {
  const cv = document.createElement('canvas');
  cv.width = 96;
  cv.height = 96;
  const c = cv.getContext('2d');
  const g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  c.fillStyle = g;
  c.fillRect(0, 0, 96, 96);
  return cv;
}

let glowWarm = null;

function getWarmGlow() {
  if (!glowWarm) {
    glowWarm = makeGlow([
      [0, 'rgba(255,248,224,1)'],
      [0.22, 'rgba(255,230,160,0.6)'],
      [0.58, 'rgba(255,202,110,0.15)'],
      [1, 'rgba(255,190,90,0)'],
    ]);
  }
  return glowWarm;
}

function fillInset(c, rect, d, fill) {
  const r = insetRect(rect, d);
  rr(c, r.x, r.y, r.w, r.h, r.r);
  c.fillStyle = fill;
  c.fill();
}

function strokeInset(c, rect, d, stroke, lineWidth = 1) {
  const r = insetRect(rect, d);
  rr(c, r.x, r.y, r.w, r.h, r.r);
  c.strokeStyle = stroke;
  c.lineWidth = lineWidth;
  c.stroke();
}

function drawSky(c, cw, ch) {
  const base = c.createRadialGradient(
    cw * 0.5, ch * 0.44, 0,
    cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.72,
  );
  base.addColorStop(0, '#142b54');
  base.addColorStop(0.42, '#0a1730');
  base.addColorStop(1, '#030711');
  c.fillStyle = base;
  c.fillRect(0, 0, cw, ch);

  // Soft light-pollution washes.
  const wash1 = c.createRadialGradient(cw * 0.12, ch * 0.08, 0, cw * 0.12, ch * 0.08, Math.max(cw, ch) * 0.45);
  wash1.addColorStop(0, 'rgba(76,120,220,0.24)');
  wash1.addColorStop(1, 'rgba(76,120,220,0)');
  c.fillStyle = wash1;
  c.fillRect(0, 0, cw, ch);

  const wash2 = c.createRadialGradient(cw * 0.9, ch * 0.14, 0, cw * 0.9, ch * 0.14, Math.max(cw, ch) * 0.42);
  wash2.addColorStop(0, 'rgba(170,80,160,0.18)');
  wash2.addColorStop(1, 'rgba(170,80,160,0)');
  c.fillStyle = wash2;
  c.fillRect(0, 0, cw, ch);

  // Stars.
  const rng = mulberry32(0xc0ffee);
  const count = Math.round((cw * ch) / 9000);
  for (let i = 0; i < count; i++) {
    const x = rng() * cw;
    const y = rng() * ch * 0.86;
    const r = 0.45 + rng() * 1.25;
    const a = 0.2 + rng() * 0.65;
    c.fillStyle = rng() < 0.18
      ? `rgba(185,214,255,${a.toFixed(3)})`
      : `rgba(255,244,224,${a.toFixed(3)})`;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
  }

  // Vignette.
  const vg = c.createRadialGradient(cw * 0.5, ch * 0.5, Math.min(cw, ch) * 0.35, cw * 0.5, ch * 0.5, Math.max(cw, ch) * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.42)');
  c.fillStyle = vg;
  c.fillRect(0, 0, cw, ch);
}

function drawRig(c, rig) {
  c.save();
  c.translate(rig.x, rig.y);
  c.rotate(rig.rot);

  // Truss housing.
  c.fillStyle = '#091322';
  rr(c, -44, -17, 88, 34, 8);
  c.fill();
  c.strokeStyle = 'rgba(96,130,190,0.6)';
  c.lineWidth = 1.5;
  c.stroke();

  c.fillStyle = '#101d34';
  rr(c, -36, -12, 72, 24, 5);
  c.fill();

  // 8 lamps.
  for (const row of [-1, 1]) {
    for (let col = 0; col < 4; col++) {
      const lx = -24 + col * 16;
      const ly = row * 6.2;
      c.save();
      c.shadowColor = 'rgba(255,240,190,0.95)';
      c.shadowBlur = 10;
      c.fillStyle = '#fff9e0';
      c.beginPath();
      c.arc(lx, ly, 3.25, 0, TAU);
      c.fill();
      c.restore();
    }
  }
  c.restore();
}

function drawRoof(c) {
  c.save();

  // Ambient halo behind the stadium.
  c.save();
  c.globalCompositeOperation = 'lighter';
  const halo = c.createRadialGradient(PCX, 460, 260, PCX, 460, 980);
  halo.addColorStop(0, 'rgba(76,128,236,0.22)');
  halo.addColorStop(0.55, 'rgba(50,90,190,0.08)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = halo;
  c.fillRect(-360, -260, 2320, 1420);
  c.restore();

  // Soft drop shadow under the stadium shell.
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.72)';
  c.shadowBlur = 38;
  c.shadowOffsetY = 20;
  rr(c, ROOF.x, ROOF.y, ROOF.w, ROOF.h, ROOF.r);
  c.fillStyle = '#081120';
  c.fill();
  c.restore();

  // Roof ring (outer roof minus the seating bowl).
  c.beginPath();
  traceRoundRect(c, ROOF.x, ROOF.y, ROOF.w, ROOF.h, ROOF.r);
  traceRoundRect(c, BOWL.x, BOWL.y, BOWL.w, BOWL.h, BOWL.r);
  const ringGrad = c.createLinearGradient(ROOF.x, ROOF.y, ROOF.x + ROOF.w, ROOF.y + ROOF.h);
  ringGrad.addColorStop(0, '#1f3760');
  ringGrad.addColorStop(0.3, '#12233f');
  ringGrad.addColorStop(0.62, '#0a162a');
  ringGrad.addColorStop(1, '#172c4c');
  c.fillStyle = ringGrad;
  c.fill('evenodd');

  // Truss ribs clipped to the roof ring.
  c.save();
  c.beginPath();
  traceRoundRect(c, ROOF.x, ROOF.y, ROOF.w, ROOF.h, ROOF.r);
  traceRoundRect(c, BOWL.x, BOWL.y, BOWL.w, BOWL.h, BOWL.r);
  c.clip('evenodd');

  const cx = 800;
  const cy = 460;
  for (let k = 0; k < 72; k++) {
    const ang = (k / 72) * TAU + 0.02;
    c.beginPath();
    c.moveTo(cx + Math.cos(ang) * 170, cy + Math.sin(ang) * 170);
    c.lineTo(cx + Math.cos(ang) * 1120, cy + Math.sin(ang) * 1120);
    c.strokeStyle = k % 2 === 0 ? 'rgba(150,185,245,0.08)' : 'rgba(150,185,245,0.035)';
    c.lineWidth = k % 2 === 0 ? 1.3 : 0.8;
    c.stroke();
  }
  for (const d of [10, 21]) {
    strokeInset(c, ROOF, d, 'rgba(165,200,255,0.075)', 1);
  }
  c.restore();

  // Crisp outer edge.
  rr(c, ROOF.x, ROOF.y, ROOF.w, ROOF.h, ROOF.r);
  c.strokeStyle = 'rgba(82,118,172,0.6)';
  c.lineWidth = 2;
  c.stroke();

  // Colour LED rim.
  const rim = c.createLinearGradient(ROOF.x, 0, ROOF.x + ROOF.w, 0);
  rim.addColorStop(0, '#38bdf8');
  rim.addColorStop(0.35, '#818cf8');
  rim.addColorStop(0.65, '#c084fc');
  rim.addColorStop(1, '#fb7185');
  c.save();
  c.globalAlpha = 0.8;
  c.strokeStyle = rim;
  c.lineWidth = 2;
  rr(c, ROOF.x + 6, ROOF.y + 6, ROOF.w - 12, ROOF.h - 12, ROOF.r - 6);
  c.stroke();
  c.restore();

  // Bowl rim highlight.
  rr(c, BOWL.x, BOWL.y, BOWL.w, BOWL.h, BOWL.r);
  c.strokeStyle = 'rgba(118,158,228,0.55)';
  c.lineWidth = 2.4;
  c.stroke();

  // Inner shadow of the roof overhang.
  c.save();
  rr(c, BOWL.x + 2, BOWL.y + 2, BOWL.w - 4, BOWL.h - 4, BOWL.r - 2);
  c.strokeStyle = 'rgba(0,0,0,0.55)';
  c.lineWidth = 5;
  c.stroke();
  c.restore();

  // Floodlight rigs sit on the roof corners.
  for (const rig of RIGS) drawRig(c, rig);

  c.restore();
}

function drawBowl(c) {
  c.save();
  rr(c, BOWL.x, BOWL.y, BOWL.w, BOWL.h, BOWL.r);
  c.clip();

  // Base concrete.
  c.fillStyle = '#0b1425';
  c.fillRect(BOWL.x, BOWL.y, BOWL.w, BOWL.h);

  // Outer tier.
  fillInset(c, BOWL, 14, '#15233d');
  fillInset(c, BOWL, 26, '#101c32');
  for (const d of [34, 46]) strokeInset(c, BOWL, d, 'rgba(0,0,0,0.25)', 1.3);

  // Concourse band (bright separator).
  fillInset(c, BOWL, 60, '#2a3c5b');
  strokeInset(c, BOWL, 62, 'rgba(190,215,252,0.2)', 1.3);
  strokeInset(c, BOWL, 72, 'rgba(0,0,0,0.4)', 2.2);

  // Lower tier with stepped rows.
  fillInset(c, BOWL, 74, '#13213b');
  for (let d = 86; d <= 152; d += 11) {
    strokeInset(c, BOWL, d, 'rgba(0,0,0,0.3)', 1.5);
    strokeInset(c, BOWL, d + 1.5, 'rgba(170,200,250,0.065)', 1);
  }
  fillInset(c, BOWL, 160, '#0e1a30');

  // Floodlight spill on the seating.
  const spill = c.createRadialGradient(PCX, PCY, 180, PCX, PCY, 770);
  spill.addColorStop(0, 'rgba(110,160,232,0.16)');
  spill.addColorStop(0.6, 'rgba(70,120,210,0.05)');
  spill.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = spill;
  c.fillRect(BOWL.x, BOWL.y, BOWL.w, BOWL.h);

  // Radial stairways.
  const ctr = STADIUM.center;
  const R = 1280;
  for (const u of AISLE_US) {
    const ang = -Math.PI / 2 + u * TAU;
    const a0 = ang - AISLE_HALF_ANGLE;
    const a1 = ang + AISLE_HALF_ANGLE;
    c.beginPath();
    c.moveTo(ctr.x, ctr.y);
    c.lineTo(ctr.x + Math.cos(a0) * R, ctr.y + Math.sin(a0) * R);
    c.lineTo(ctr.x + Math.cos(a1) * R, ctr.y + Math.sin(a1) * R);
    c.closePath();
    c.fillStyle = '#2d3f5f';
    c.fill();

    // Handrail.
    c.beginPath();
    c.moveTo(ctr.x + Math.cos(ang) * 250, ctr.y + Math.sin(ang) * 250);
    c.lineTo(ctr.x + Math.cos(ang) * R, ctr.y + Math.sin(ang) * R);
    c.strokeStyle = 'rgba(190,215,250,0.3)';
    c.lineWidth = 1.2;
    c.stroke();
  }

  // Inner shadow around the bowl edge.
  rr(c, BOWL.x, BOWL.y, BOWL.w, BOWL.h, BOWL.r);
  c.strokeStyle = 'rgba(0,0,0,0.55)';
  c.lineWidth = 16;
  c.stroke();

  c.restore();
}

function drawApron(c) {
  c.save();
  rr(c, APRON.x - 5, APRON.y - 5, APRON.w + 10, APRON.h + 10, APRON.r + 5);
  c.fillStyle = '#081120';
  c.fill();

  rr(c, APRON.x - 2, APRON.y - 2, APRON.w + 4, APRON.h + 4, APRON.r + 2);
  c.strokeStyle = 'rgba(112,152,222,0.32)';
  c.lineWidth = 2;
  c.stroke();

  const g = c.createLinearGradient(0, APRON.y, 0, APRON.y + APRON.h);
  g.addColorStop(0, '#1e2c46');
  g.addColorStop(0.5, '#18243a');
  g.addColorStop(1, '#121c2f');
  rr(c, APRON.x, APRON.y, APRON.w, APRON.h, APRON.r);
  c.fillStyle = g;
  c.fill();

  c.save();
  rr(c, APRON.x, APRON.y, APRON.w, APRON.h, APRON.r);
  c.clip();
  strokeInset(c, APRON, 7, 'rgba(255,255,255,0.035)', 1.2);
  strokeInset(c, APRON, 14, 'rgba(0,0,0,0.22)', 1.5);

  // Little apron dashes for texture.
  c.fillStyle = 'rgba(255,255,255,0.035)';
  for (let x = APRON.x + 34; x < APRON.x + APRON.w - 20; x += 46) {
    c.fillRect(x, APRON.y + 8, 18, 2);
    c.fillRect(x, APRON.y + APRON.h - 10, 18, 2);
  }
  c.restore();
  c.restore();
}

function drawPitch(c) {
  c.save();

  // Frame shadow.
  rr(c, PITCH.x - 5, PITCH.y - 5, PITCH.w + 10, PITCH.h + 10, 4);
  c.fillStyle = 'rgba(0,0,0,0.4)';
  c.fill();

  // Grass.
  c.save();
  rr(c, PITCH.x, PITCH.y, PITCH.w, PITCH.h, 2);
  c.clip();

  const stripes = 10;
  const sw = PITCH.w / stripes;
  for (let i = 0; i < stripes; i++) {
    c.fillStyle = i % 2 === 0 ? '#2f8c4a' : '#287b41';
    c.fillRect(PITCH.x + i * sw, PITCH.y, sw + 0.6, PITCH.h);
  }

  // Turf speckle.
  const rng = mulberry32(4242);
  for (let i = 0; i < 440; i++) {
    const x = PITCH.x + rng() * PITCH.w;
    const y = PITCH.y + rng() * PITCH.h;
    c.fillStyle = rng() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,20,10,0.055)';
    c.fillRect(x, y, 1.4, 1 + rng() * 2);
  }

  // Floodlight wash.
  const wash = c.createRadialGradient(PCX, 452, 40, PCX, 470, 560);
  wash.addColorStop(0, 'rgba(255,248,200,0.14)');
  wash.addColorStop(0.55, 'rgba(255,248,200,0.04)');
  wash.addColorStop(1, 'rgba(255,248,200,0)');
  c.fillStyle = wash;
  c.fillRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);

  // Edge vignette (roof shadow).
  const vg = c.createLinearGradient(0, PITCH.y, 0, PITCH.y + PITCH.h);
  vg.addColorStop(0, 'rgba(0,12,22,0.34)');
  vg.addColorStop(0.14, 'rgba(0,12,22,0)');
  vg.addColorStop(0.86, 'rgba(0,12,22,0)');
  vg.addColorStop(1, 'rgba(0,12,22,0.36)');
  c.fillStyle = vg;
  c.fillRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);

  const hg = c.createLinearGradient(PITCH.x, 0, PITCH.x + PITCH.w, 0);
  hg.addColorStop(0, 'rgba(0,12,22,0.32)');
  hg.addColorStop(0.1, 'rgba(0,12,22,0)');
  hg.addColorStop(0.9, 'rgba(0,12,22,0)');
  hg.addColorStop(1, 'rgba(0,12,22,0.32)');
  c.fillStyle = hg;
  c.fillRect(PITCH.x, PITCH.y, PITCH.w, PITCH.h);

  c.restore();

  // Markings.
  const x0 = PLAY.x;
  const y0 = PLAY.y;
  const x1 = PLAY.x + PLAY.w;
  const y1 = PLAY.y + PLAY.h;
  const cy = PCY;

  c.save();
  c.strokeStyle = 'rgba(244,250,244,0.9)';
  c.fillStyle = 'rgba(244,250,244,0.9)';
  c.lineWidth = 2.3;
  c.lineJoin = 'miter';

  c.strokeRect(x0, y0, PLAY.w, PLAY.h);

  // Halfway line + centre circle.
  c.beginPath();
  c.moveTo(PCX, y0);
  c.lineTo(PCX, y1);
  c.stroke();
  c.beginPath();
  c.arc(PCX, cy, 56, 0, TAU);
  c.stroke();
  c.beginPath();
  c.arc(PCX, cy, 2.6, 0, TAU);
  c.fill();

  const boxD = 104;
  const boxHalf = 122;
  const sixD = 38;
  const sixHalf = 66;
  const spotD = 70;
  const arcR = 50;
  const arcAng = Math.acos((boxD - spotD) / arcR);

  // Left side.
  c.strokeRect(x0, cy - boxHalf, boxD, boxHalf * 2);
  c.strokeRect(x0, cy - sixHalf, sixD, sixHalf * 2);
  c.beginPath();
  c.arc(x0 + spotD, cy, 2.3, 0, TAU);
  c.fill();
  c.beginPath();
  c.arc(x0 + spotD, cy, arcR, -arcAng, arcAng);
  c.stroke();

  // Right side.
  c.strokeRect(x1 - boxD, cy - boxHalf, boxD, boxHalf * 2);
  c.strokeRect(x1 - sixD, cy - sixHalf, sixD, sixHalf * 2);
  c.beginPath();
  c.arc(x1 - spotD, cy, 2.3, 0, TAU);
  c.fill();
  c.beginPath();
  c.arc(x1 - spotD, cy, arcR, Math.PI - arcAng, Math.PI + arcAng);
  c.stroke();

  // Corner arcs.
  const cr = 9;
  c.beginPath();
  c.arc(x0, y0, cr, 0, Math.PI / 2);
  c.stroke();
  c.beginPath();
  c.arc(x1, y0, cr, Math.PI / 2, Math.PI);
  c.stroke();
  c.beginPath();
  c.arc(x1, y1, cr, Math.PI, Math.PI * 1.5);
  c.stroke();
  c.beginPath();
  c.arc(x0, y1, cr, Math.PI * 1.5, TAU);
  c.stroke();

  c.restore();
  c.restore();
}

function drawGoal(c, side) {
  const top = PCY - 44;
  const bottom = PCY + 44;
  const height = 88;
  const depth = 20;
  const frontX = side === 'left' ? PLAY.x : PLAY.x + PLAY.w;
  const backX = side === 'left' ? frontX - depth : frontX + depth;
  const left = Math.min(frontX, backX);

  c.save();
  // Shadow.
  rr(c, left - 2, top - 2, depth + 4, height + 4, 2);
  c.fillStyle = 'rgba(0,0,0,0.25)';
  c.fill();

  // Net fill.
  c.fillStyle = 'rgba(245,250,255,0.07)';
  c.fillRect(left, top, depth, height);

  // Net mesh.
  c.save();
  c.beginPath();
  c.rect(left, top, depth, height);
  c.clip();
  c.strokeStyle = 'rgba(235,245,255,0.34)';
  c.lineWidth = 0.65;
  for (let gx = left + 4; gx < left + depth; gx += 5) {
    c.beginPath();
    c.moveTo(gx, top);
    c.lineTo(gx, bottom);
    c.stroke();
  }
  for (let gy = top + 5; gy < bottom; gy += 6) {
    c.beginPath();
    c.moveTo(left, gy);
    c.lineTo(left + depth, gy);
    c.stroke();
  }
  c.restore();

  // Frame (back + sides).
  c.strokeStyle = 'rgba(236,243,255,0.92)';
  c.lineWidth = 2.2;
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(frontX, top);
  c.lineTo(backX, top);
  c.lineTo(backX, bottom);
  c.lineTo(frontX, bottom);
  c.stroke();

  // Posts.
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(frontX, top, 2.7, 0, TAU);
  c.fill();
  c.beginPath();
  c.arc(frontX, bottom, 2.7, 0, TAU);
  c.fill();

  c.restore();
}

function drawGoals(c) {
  drawGoal(c, 'left');
  drawGoal(c, 'right');
}

function drawTunnel(c) {
  c.save();
  const topY = 744;
  const botY = 816;
  const topHalf = 27;
  const botHalf = 38;

  c.beginPath();
  c.moveTo(800 - topHalf, topY);
  c.lineTo(800 + topHalf, topY);
  c.lineTo(800 + botHalf, botY);
  c.lineTo(800 - botHalf, botY);
  c.closePath();
  c.fillStyle = '#040913';
  c.fill();

  const g = c.createLinearGradient(0, topY, 0, botY);
  g.addColorStop(0, 'rgba(255,222,150,0.34)');
  g.addColorStop(0.35, 'rgba(255,222,150,0.08)');
  g.addColorStop(1, 'rgba(255,222,150,0)');
  c.fillStyle = g;
  c.fill();

  c.strokeStyle = 'rgba(120,155,215,0.42)';
  c.lineWidth = 2;
  c.stroke();

  // Canopy ribs.
  for (let i = 1; i <= 4; i++) {
    const tt = i / 5;
    const yy = topY + (botY - topY) * tt;
    const hw = topHalf + (botHalf - topHalf) * tt;
    c.beginPath();
    c.moveTo(800 - hw, yy);
    c.lineTo(800 + hw, yy);
    c.strokeStyle = 'rgba(120,155,215,0.16)';
    c.lineWidth = 1;
    c.stroke();
  }

  // Tunnel sign.
  rr(c, 800 - 30, topY - 7, 60, 10, 3);
  c.fillStyle = '#0b1a33';
  c.fill();
  c.strokeStyle = 'rgba(120,170,255,0.42)';
  c.lineWidth = 1;
  c.stroke();
  c.fillStyle = '#cfe1ff';
  c.font = `700 5.6px ${FONT_SANS}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if ('letterSpacing' in c) c.letterSpacing = '0.8px';
  c.fillText('TUNNEL', 800, topY - 2);
  if ('letterSpacing' in c) c.letterSpacing = '0px';
  c.restore();
}

function drawBoardBases(c) {
  for (const b of LED_BOARDS) {
    rr(c, b.x - 1.5, b.y - 1.5, b.w + 3, b.h + 3, 3.5);
    c.fillStyle = '#040812';
    c.fill();
    rr(c, b.x - 2.5, b.y - 2.5, b.w + 5, b.h + 5, 4);
    c.strokeStyle = 'rgba(90,130,200,0.22)';
    c.lineWidth = 1;
    c.stroke();
  }
}

function drawStadiumStatic(c) {
  drawRoof(c);
  drawBowl(c);
  drawApron(c);
  drawPitch(c);
  drawGoals(c);
  drawTunnel(c);
  drawBoardBases(c);
}

function buildBackdrop({ cw, ch, dpr, view }) {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(cw * dpr));
  cv.height = Math.max(1, Math.round(ch * dpr));
  const c = cv.getContext('2d');

  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawSky(c, cw, ch);

  c.setTransform(
    dpr * view.scale, 0, 0,
    dpr * view.scale,
    dpr * view.ox, dpr * view.oy,
  );
  drawStadiumStatic(c);
  return cv;
}

// ---------------------------------------------------------------------------
// Dynamic layers
// ---------------------------------------------------------------------------

function drawFloodlightBeams(c, time, reduced) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (const rig of RIGS) {
    const dx = rig.target.x - rig.x;
    const dy = rig.target.y - rig.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    const spread = rig.spread * (reduced ? 1 : 0.94 + 0.06 * Math.sin(time * 0.7 + rig.phase));

    const g = c.createLinearGradient(rig.x, rig.y, rig.target.x, rig.target.y);
    g.addColorStop(0, 'rgba(255,244,210,0.17)');
    g.addColorStop(0.45, 'rgba(255,244,210,0.055)');
    g.addColorStop(1, 'rgba(255,244,210,0)');
    c.fillStyle = g;

    c.beginPath();
    c.moveTo(rig.x, rig.y);
    c.lineTo(rig.target.x + px * spread, rig.target.y + py * spread);
    c.lineTo(rig.target.x - px * spread * 0.72, rig.target.y - py * spread * 0.72);
    c.closePath();
    c.fill();
  }
  c.restore();
}

function drawFloodlightGlows(c, time, reduced) {
  const glow = getWarmGlow();
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (const rig of RIGS) {
    const pulse = reduced ? 1 : 0.92 + 0.08 * Math.sin(time * 1.6 + rig.phase);
    const r = 190 * pulse;
    c.globalAlpha = 0.55;
    c.drawImage(glow, rig.x - r, rig.y - r, r * 2, r * 2);
    c.globalAlpha = 0.95;
    const r2 = 40 * pulse;
    c.drawImage(glow, rig.x - r2, rig.y - r2, r2 * 2, r2 * 2);
  }
  c.restore();
}

function drawCornerFlags(c, time, reduced) {
  for (const cf of CORNER_FLAGS) {
    const col = TEAMS[cf.team].colors;
    const t = time * (reduced ? 0.8 : 3.2) + cf.phase;
    const x = cf.x;
    const y = cf.y;
    const topY = y - 15;

    c.strokeStyle = 'rgba(3,7,15,0.45)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x + 0.8, y + 0.6);
    c.lineTo(x + 0.8, topY + 0.6);
    c.stroke();

    c.strokeStyle = 'rgba(240,246,255,0.9)';
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x, topY);
    c.stroke();

    c.beginPath();
    c.moveTo(x, topY);
    c.lineTo(x + 9.5, topY + 1.8 + Math.sin(t) * 1.6);
    c.lineTo(x, topY + 6.4);
    c.closePath();
    c.fillStyle = col.primary;
    c.fill();
    c.fillStyle = col.secondary;
    c.beginPath();
    c.moveTo(x, topY + 3.2);
    c.lineTo(x + 5.8, topY + 3.1 + Math.sin(t) * 0.8);
    c.lineTo(x, topY + 6.4);
    c.closePath();
    c.fill();
  }
}

function drawLedBoards(c, time) {
  const panelW = 112;
  const fontFamily = FONT_SANS;

  for (const b of LED_BOARDS) {
    c.save();
    rr(c, b.x, b.y, b.w, b.h, 2);
    c.clip();
    c.translate(b.x + b.w / 2, b.y + b.h / 2);
    if (b.vertical) c.rotate(-Math.PI / 2);

    const len = b.vertical ? b.h : b.w;
    const th = b.vertical ? b.w : b.h;
    const halfLen = len / 2;
    const halfTh = th / 2;
    const cycle = panelW * LED_PANELS.length;
    const off = (((time * 26 * b.dir) % cycle) + cycle) % cycle;
    const tiles = Math.ceil((len + off) / cycle) + 1;

    for (let n = 0; n < tiles; n++) {
      const start = -halfLen - off + n * cycle;
      if (start > halfLen) break;
      for (let p = 0; p < LED_PANELS.length; p++) {
        const px = start + p * panelW;
        if (px + panelW < -halfLen || px > halfLen) continue;
        const panel = LED_PANELS[p];

        c.fillStyle = panel.bg;
        c.fillRect(px, -halfTh, panelW, th);

        const gloss = c.createLinearGradient(0, -halfTh, 0, halfTh);
        gloss.addColorStop(0, 'rgba(255,255,255,0.22)');
        gloss.addColorStop(0.5, 'rgba(255,255,255,0.02)');
        gloss.addColorStop(1, 'rgba(0,0,0,0.3)');
        c.fillStyle = gloss;
        c.fillRect(px, -halfTh, panelW, th);

        const baseSize = Math.max(5.8, th * 0.62);
        const fontSize = panel.text.length > 12 ? baseSize * 0.8 : baseSize;
        c.fillStyle = panel.fg;
        c.font = `800 ${fontSize}px ${fontFamily}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        if ('letterSpacing' in c) c.letterSpacing = '0.9px';
        c.fillText(panel.text, px + panelW / 2, 0.5);
        if ('letterSpacing' in c) c.letterSpacing = '0px';

        c.fillStyle = 'rgba(0,0,0,0.4)';
        c.fillRect(px + panelW - 1, -halfTh, 1.5, th);
      }
    }

    // Subtle LED scanlines.
    c.globalAlpha = 0.16;
    c.fillStyle = '#000000';
    for (let yy = -halfTh; yy < halfTh; yy += 2.2) {
      c.fillRect(-halfLen, yy, len, 0.8);
    }
    c.globalAlpha = 1;

    // Glass highlight along the top edge.
    c.fillStyle = 'rgba(255,255,255,0.1)';
    c.fillRect(-halfLen, -halfTh, len, 1.4);

    c.restore();
  }
}

function drawScoreboard(c, time, reduced, match) {
  const { x, y, w, h } = SCOREBOARD;
  const cx = x + w / 2;

  c.save();

  // Hanging supports.
  c.fillStyle = '#1a2b47';
  c.fillRect(x + 96, 0, 10, y + 10);
  c.fillRect(x + w - 106, 0, 10, y + 10);
  c.fillStyle = 'rgba(140,175,235,0.25)';
  c.fillRect(x + 96, 0, 2, y + 10);
  c.fillRect(x + w - 106, 0, 2, y + 10);

  // Board body.
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.62)';
  c.shadowBlur = 26;
  c.shadowOffsetY = 10;
  rr(c, x, y, w, h, 17);
  c.fillStyle = '#070d1a';
  c.fill();
  c.restore();

  const bg = c.createLinearGradient(0, y, 0, y + h);
  bg.addColorStop(0, '#0e1a33');
  bg.addColorStop(0.5, '#081123');
  bg.addColorStop(1, '#050b16');
  rr(c, x + 2, y + 2, w - 4, h - 4, 15);
  c.fillStyle = bg;
  c.fill();

  // Bezels.
  rr(c, x, y, w, h, 17);
  c.lineWidth = 1.6;
  c.strokeStyle = 'rgba(86,124,190,0.6)';
  c.stroke();
  rr(c, x + 3, y + 3, w - 6, h - 6, 14);
  c.lineWidth = 1;
  c.strokeStyle = 'rgba(255,255,255,0.05)';
  c.stroke();

  // Top bevel gloss.
  c.save();
  rr(c, x + 10, y + 1.5, w - 20, h - 3, 16);
  c.clip();
  const bevel = c.createLinearGradient(0, y, 0, y + 28);
  bevel.addColorStop(0, 'rgba(255,255,255,0.13)');
  bevel.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = bevel;
  c.fillRect(x, y, w, 28);
  c.restore();

  // Club colour strip along the bottom edge.
  c.save();
  rr(c, x, y, w, h, 17);
  c.clip();
  const la = c.createLinearGradient(x, 0, x + w / 2, 0);
  la.addColorStop(0, '#0b3f96');
  la.addColorStop(0.65, '#a30d47');
  la.addColorStop(1, 'rgba(163,13,71,0)');
  c.fillStyle = la;
  c.fillRect(x, y + h - 3.5, w / 2, 3.5);
  const ra = c.createLinearGradient(x + w / 2, 0, x + w, 0);
  ra.addColorStop(0, 'rgba(210,10,46,0)');
  ra.addColorStop(0.4, '#d20a2e');
  ra.addColorStop(1, '#f4f7fc');
  c.fillStyle = ra;
  c.fillRect(x + w / 2, y + h - 3.5, w / 2, 3.5);
  c.restore();

  // Top strip.
  c.textBaseline = 'middle';
  if ('letterSpacing' in c) c.letterSpacing = '1.6px';
  c.font = `700 8.5px ${FONT_SANS}`;
  c.fillStyle = '#8ea4c8';
  c.textAlign = 'left';
  c.fillText(STADIUM.name, x + 20, y + 18);
  c.textAlign = 'center';
  c.fillText(`${STADIUM.matchday}  ·  ATT ${formatNumber(STADIUM.capacity)}`, cx, y + 18);
  c.textAlign = 'right';
  c.fillText(STADIUM.kickoff, x + w - 20, y + 18);
  if ('letterSpacing' in c) c.letterSpacing = '0px';

  // Divider.
  c.fillStyle = 'rgba(130,165,225,0.16)';
  c.fillRect(x + 16, y + 29, w - 32, 1);

  // Crests.
  drawCrest(c, 'baercelona', x + 36, y + 66, 38);
  drawCrest(c, 'bavaria', x + w - 36, y + 66, 38);

  // Team names (18px keeps a clear gap between the score and both names).
  const nameSize = 18;
  c.fillStyle = '#f2f6ff';
  c.font = `800 ${nameSize}px ${FONT_CONDENSED}`;
  if ('letterSpacing' in c) c.letterSpacing = '0.6px';
  c.textAlign = 'left';
  c.fillText(TEAMS.baercelona.name, x + 60, y + 59);
  c.textAlign = 'right';
  c.fillText(TEAMS.bavaria.name, x + w - 60, y + 59);

  // Side / formation labels.
  if ('letterSpacing' in c) c.letterSpacing = '1.3px';
  c.font = `700 7.6px ${FONT_SANS}`;
  c.fillStyle = '#8ea4c8';
  c.textAlign = 'left';
  c.fillText(`${TEAMS.baercelona.side} · ${TEAMS.baercelona.formation}`, x + 60, y + 77);
  c.textAlign = 'right';
  c.fillText(`${TEAMS.bavaria.side} · ${TEAMS.bavaria.formation}`, x + w - 60, y + 77);
  if ('letterSpacing' in c) c.letterSpacing = '0px';

  // Live score (shrinks a little if a score ever reaches double digits).
  const homeScore = match ? match.score.home : 0;
  const awayScore = match ? match.score.away : 0;
  const scoreText = `${homeScore} : ${awayScore}`;
  let scoreSize = 42;
  c.fillStyle = '#ffffff';
  c.font = `900 ${scoreSize}px ${FONT_CONDENSED}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  while (c.measureText(scoreText).width > 146 && scoreSize > 28) {
    scoreSize -= 2;
    c.font = `900 ${scoreSize}px ${FONT_CONDENSED}`;
  }
  c.save();
  c.shadowColor = 'rgba(130,170,255,0.45)';
  c.shadowBlur = 14;
  c.fillText(scoreText, cx, y + 61);
  c.restore();

  // Match state / clock pill.
  let statusText = 'PRE-MATCH';
  let liveState = false;
  let goalState = false;
  if (match) {
    const label = phaseLabel(match);
    if (match.state === 'play' || match.state === 'restart') {
      statusText = `${label}  ·  ${formatClock(match.clock)}`;
      liveState = true;
    } else if (match.state === 'goal') {
      statusText = `GOAL!  ·  ${formatClock(match.clock)}`;
      goalState = true;
    } else {
      statusText = label;
    }
  }
  const pulseSpeed = goalState ? 10 : liveState ? 3.2 : 2;
  const pulse = reduced ? 1 : 0.72 + 0.28 * Math.sin(time * pulseSpeed);
  if ('letterSpacing' in c) c.letterSpacing = '1.3px';
  c.font = `800 7.6px ${FONT_SANS}`;
  const statusW = c.measureText(statusText).width;
  const pillW = Math.max(86, statusW + 36);
  const pillX = cx - pillW / 2;
  const pillY = y + 84;
  if ('letterSpacing' in c) c.letterSpacing = '0px';

  rr(c, pillX, pillY, pillW, 17, 8.5);
  c.fillStyle = goalState ? 'rgba(255,209,102,0.22)' : 'rgba(245,200,76,0.12)';
  c.fill();
  c.strokeStyle = goalState
    ? `rgba(255,209,102,${(0.55 + 0.45 * pulse).toFixed(3)})`
    : `rgba(245,200,76,${(0.55 * pulse).toFixed(3)})`;
  c.lineWidth = 1;
  c.stroke();

  // Live dot.
  c.fillStyle = `rgba(255,209,102,${pulse.toFixed(3)})`;
  c.beginPath();
  c.arc(pillX + 11.5, pillY + 8.5, 2, 0, TAU);
  c.fill();

  c.fillStyle = '#ffd166';
  c.font = `800 7.6px ${FONT_SANS}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if ('letterSpacing' in c) c.letterSpacing = '1.3px';
  c.fillText(statusText, pillX + 17 + statusW / 2, pillY + 9);
  if ('letterSpacing' in c) c.letterSpacing = '0px';

  // Ticker.
  c.fillStyle = 'rgba(130,165,225,0.14)';
  c.fillRect(x + 16, y + 105, w - 32, 1);
  c.save();
  c.beginPath();
  c.rect(x + 16, y + 106, w - 32, 20);
  c.clip();
  const ticker =
    'WELCOME TO BÄREN ARENA  ·  BAERCELONA VS BAVARIA MUNICH  ·  78,420 FANS INSIDE  ·  MATCHDAY 01  ·  ';
  c.font = `700 7.8px ${FONT_SANS}`;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  if ('letterSpacing' in c) c.letterSpacing = '1.2px';
  const tw = c.measureText(ticker).width;
  const off = (((time * 24) % tw) + tw) % tw;
  c.fillStyle = 'rgba(150,176,220,0.85)';
  c.fillText(ticker, x + 18 - off, y + 115.5);
  c.fillText(ticker, x + 18 - off + tw, y + 115.5);
  if ('letterSpacing' in c) c.letterSpacing = '0px';
  c.restore();

  c.restore();
}

// ---------------------------------------------------------------------------
// Renderer factory
// ---------------------------------------------------------------------------

export function createStadiumRenderer(crowd) {
  let backdrop = null;
  let lastViewSig = '';

  return {
    /**
     * Rebuild the static backdrop only when the viewport / dpr changes.
     * Returns the cached canvas otherwise.
     */
    ensureBackdrop({ cw, ch, dpr }) {
      const view = computeView(cw, ch);
      const sig = `${cw}x${ch}@${dpr}`;
      if (!backdrop || sig !== lastViewSig) {
        backdrop = buildBackdrop({ cw, ch, dpr, view });
        lastViewSig = sig;
      }
      return { backdrop, view };
    },

    dropBackdrop() {
      backdrop = null;
      lastViewSig = '';
    },

    /** Draw one frame in scene coordinates (after the backdrop was blitted). */
    render(c, app, time) {
      const reduced = app.reducedMotion;
      const cheerElapsed = Number.isFinite(app.cheerStart) ? time - app.cheerStart : Infinity;
      const waveElapsed = Number.isFinite(app.waveStart) ? time - app.waveStart : Infinity;

      drawFloodlightBeams(c, time, reduced);
      drawCornerFlags(c, time, reduced);

      renderCrowd(c, crowd, time, {
        cheerElapsed,
        waveElapsed,
        reducedMotion: reduced,
      });

      drawLedBoards(c, time);
      renderMatch(c, app.match, time, { reducedMotion: reduced });
      drawFloodlightGlows(c, time, reduced);
      drawScoreboard(c, time, reduced, app.match);
    },
  };
}

// Screen-space scoreboard overlay reused by the 3D view.
export function drawScoreboardOverlay(c, app, time) {
  drawScoreboard(c, time, Boolean(app.reducedMotion), app.match);
}
