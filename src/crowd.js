// Crowd painter. Static spectators are pre-baked into 16 sector layers (one
// canvas per sector) so a few thousand fans can bounce, flag-wave and cheer at
// 60 fps. A small set of "active" fans is drawn live on top for extra life.

import { TEAMS, SECTOR_COUNT } from './config.js';
import {
  BANNERS,
  cheerEnvelope,
  waveRise,
} from './crowd-model.js';
import {
  TAU,
  clamp,
  rr,
  FONT_CONDENSED,
} from './utils.js';
import { drawCrest } from './crests.js';

const HOME = TEAMS.baercelona.colors;
const AWAY = TEAMS.bavaria.colors;

// ---------------------------------------------------------------------------
// Baking
// ---------------------------------------------------------------------------

export function bakeCrowdLayers(crowd, scale = 2) {
  if (crowd.layerOrder) return crowd.layers;

  const layers = [];
  for (let sector = 0; sector < SECTOR_COUNT; sector++) {
    const list = crowd.fans
      .filter((f) => f.sector === sector && !f.active)
      .sort((a, b) => a.y - b.y);
    if (!list.length) {
      layers.push(null);
      continue;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const f of list) {
      if (f.x < minX) minX = f.x;
      if (f.x > maxX) maxX = f.x;
      if (f.y < minY) minY = f.y;
      if (f.y > maxY) maxY = f.y;
    }
    const pad = 16;
    minX -= pad;
    maxX += pad;
    minY -= pad;
    maxY += pad;

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil((maxX - minX) * scale);
    canvas.height = Math.ceil((maxY - minY) * scale);
    const c = canvas.getContext('2d');
    c.setTransform(scale, 0, 0, scale, -minX * scale, -minY * scale);

    for (const f of list) paintFan(c, f, f.x, f.y, f.size);

    layers.push({
      sector,
      canvas,
      x: minX,
      y: minY,
      w: canvas.width / scale,
      h: canvas.height / scale,
    });
  }

  crowd.layers = layers;
  crowd.layerOrder = layers
    .filter(Boolean)
    .sort((a, b) => a.y + a.h - (b.y + b.h));
  crowd.activeSorted = [...crowd.activeFans].sort((a, b) => a.y - b.y);
  crowd.flagsSorted = [...crowd.flags].sort((a, b) => a.y - b.y);
  return layers;
}

function paintFan(c, f, x, y, s) {
  const w = 6.6 * s;
  const h = 8.8 * s;
  const top = y - 1.7 * s;

  // Dark rim so overlapping fans separate cleanly.
  c.fillStyle = 'rgba(3,7,15,0.42)';
  rr(c, x - w / 2 - 0.7, top - 0.6, w + 1.4, h + 1.5, 2.9 * s);
  c.fill();

  // Jersey.
  c.fillStyle = f.shirt;
  rr(c, x - w / 2, top, w, h, 2.4 * s);
  c.fill();

  // Shoulder highlight.
  c.fillStyle = 'rgba(255,255,255,0.13)';
  rr(c, x - w / 2 + 0.7, top + 0.4, w - 1.4, h * 0.3, 1.5 * s);
  c.fill();

  // Scarf.
  if (f.accent) {
    c.fillStyle = f.accent;
    rr(c, x - w / 2 + 0.25, top + 0.25 * s, w - 0.5, 1.7 * s, 0.8 * s);
    c.fill();
  }

  // Head + hair / cap.
  const hy = y - 4.15 * s;
  c.fillStyle = 'rgba(3,7,15,0.4)';
  c.beginPath();
  c.arc(x, hy, 2.8 * s, 0, TAU);
  c.fill();
  c.fillStyle = f.skin;
  c.beginPath();
  c.arc(x, hy, 2.5 * s, 0, TAU);
  c.fill();
  c.fillStyle = f.cap || f.hair;
  c.beginPath();
  c.arc(x, hy - 0.3 * s, 2.5 * s, Math.PI * 1.02, Math.PI * 1.98);
  c.closePath();
  c.fill();
}

// ---------------------------------------------------------------------------
// Live animated fans
// ---------------------------------------------------------------------------

function drawActiveFan(c, f, time, excited, rise, reduced) {
  const s = f.size;
  const idle = Math.sin(time * 2.4 + f.phase) * (reduced ? 0.18 : 0.55);
  const hop = excited * Math.abs(Math.sin(time * 8.2 + f.phase)) * 1.6;
  const bob = -(rise + idle + hop);
  const x = f.x;
  const y = f.y + bob;

  const armsUp = f.armed && (excited > 0.12 || rise > 0.45);
  if (armsUp) {
    const armLift = Math.min(1, Math.max(excited, rise / 4));
    const top = y - 4.6 * s - 2.5 * s * armLift;
    c.fillStyle = f.shirt;
    rr(c, x - 5.05 * s, top, 1.9 * s, y - top - 0.4 * s, 0.95 * s);
    c.fill();
    rr(c, x + 3.15 * s, top, 1.9 * s, y - top - 0.4 * s, 0.95 * s);
    c.fill();
    c.fillStyle = f.skin;
    c.beginPath();
    c.arc(x - 4.1 * s, top - 0.25 * s, 1.2 * s, 0, TAU);
    c.fill();
    c.beginPath();
    c.arc(x + 4.1 * s, top - 0.25 * s, 1.2 * s, 0, TAU);
    c.fill();
  }

  paintFan(c, f, x, y, s);
}

// Positive lift (upwards) for a whole sector.
function sectorLift(sector, time, cheerElapsed, waveElapsed, reduced) {
  const wave = waveRise(waveElapsed, sector);
  const cheer = cheerEnvelope(cheerElapsed);
  const idleAmp = reduced ? 0.12 : 0.42;
  const idle = Math.sin(time * 2.1 + sector * 1.7) * idleAmp;
  const bounce = cheer * (0.7 + 1.1 * (0.5 + 0.5 * Math.sin(time * 10.5 + sector * 1.3)));
  return wave * (reduced ? 3.2 : 7.5) + bounce * (reduced ? 0.35 : 1) + idle;
}

// ---------------------------------------------------------------------------
// Flags
// ---------------------------------------------------------------------------

function traceFlag(c, topX, topY, dir, L, H, t) {
  const segs = 5;
  c.beginPath();
  c.moveTo(topX, topY);
  for (let i = 1; i <= segs; i++) {
    const u = i / segs;
    c.lineTo(topX + dir * L * u, topY + Math.sin(t + u * 3.3) * H * 0.3 * u);
  }
  for (let i = segs; i >= 0; i--) {
    const u = i / segs;
    c.lineTo(
      topX + dir * L * u,
      topY + H + Math.sin(t + u * 3.3 + 0.7) * H * 0.32 * u,
    );
  }
  c.closePath();
}

function fillFlagBands(c, x0, x1, y0, y1, colors) {
  const n = colors.length;
  for (let i = 0; i < n; i++) {
    c.fillStyle = colors[i];
    const a = x0 + ((x1 - x0) * i) / n;
    const b = x0 + ((x1 - x0) * (i + 1)) / n;
    c.fillRect(Math.min(a, b) - 0.5, y0, Math.abs(b - a) + 1, y1 - y0);
  }
}

function drawFlag(c, flag, time, lift, reduced) {
  const t = time * (reduced ? 0.45 : 1) * flag.waveSpeed + flag.phase;
  const baseX = flag.x;
  const baseY = flag.y + 3 - lift;
  const topX = baseX + Math.sin(t * 0.55) * 1.3;
  const topY = baseY - flag.pole;
  const dir = flag.flip ? -1 : 1;
  const L = flag.length;
  const H = flag.height;

  // Pole.
  c.strokeStyle = 'rgba(4,8,16,0.45)';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(baseX + 0.8, baseY);
  c.lineTo(topX + 0.8, topY);
  c.stroke();
  c.strokeStyle = 'rgba(226,235,250,0.9)';
  c.lineWidth = 1.25;
  c.beginPath();
  c.moveTo(baseX, baseY);
  c.lineTo(topX, topY);
  c.stroke();

  // Cloth.
  traceFlag(c, topX, topY, dir, L, H, t);
  c.save();
  c.clip();

  const xA = topX;
  const xB = topX + dir * L;
  const x0 = Math.min(xA, xB) - 3;
  const x1 = Math.max(xA, xB) + 3;
  const y0 = topY - H * 0.5 - 3;
  const y1 = topY + H * 1.6 + 3;

  if (flag.team === 'home') {
    if (flag.kind === 'gold') {
      c.fillStyle = HOME.accent;
      c.fillRect(x0, y0, x1 - x0, y1 - y0);
      // diagonal blue sash
      c.fillStyle = HOME.primary;
      c.beginPath();
      c.moveTo(topX + dir * L * 0.22, y0);
      c.lineTo(topX + dir * L * 0.4, y0);
      c.lineTo(topX + dir * L * 0.64, y1);
      c.lineTo(topX + dir * L * 0.46, y1);
      c.closePath();
      c.fill();
    } else if (flag.kind === 'half') {
      c.fillStyle = HOME.primary;
      c.fillRect(x0, y0, x1 - x0, y1 - y0);
      c.fillStyle = HOME.secondary;
      c.fillRect(x0, topY + H * 0.45, x1 - x0, H * 2);
    } else {
      fillFlagBands(c, xA, xB, y0, y1, [HOME.primary, HOME.secondary, HOME.primary]);
    }
  } else if (flag.kind === 'solid') {
    c.fillStyle = AWAY.primary;
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
    c.fillStyle = AWAY.secondary;
    c.beginPath();
    c.moveTo(topX + dir * L * 0.22, y0);
    c.lineTo(topX + dir * L * 0.4, y0);
    c.lineTo(topX + dir * L * 0.64, y1);
    c.lineTo(topX + dir * L * 0.46, y1);
    c.closePath();
    c.fill();
  } else if (flag.kind === 'half') {
    c.fillStyle = AWAY.primary;
    c.fillRect(x0, y0, x1 - x0, y1 - y0);
    c.fillStyle = AWAY.accent;
    c.fillRect(x0, topY + H * 0.45, x1 - x0, H * 2);
  } else {
    fillFlagBands(c, xA, xB, y0, y1, [AWAY.primary, AWAY.secondary, AWAY.primary]);
  }

  // Small emblem dot.
  c.fillStyle = flag.team === 'home' ? 'rgba(255,255,255,0.82)' : 'rgba(255,255,255,0.78)';
  c.beginPath();
  c.arc(topX + dir * L * 0.5, topY + H * 0.95, H * 0.2, 0, TAU);
  c.fill();

  // Fold shading: darker at the pole, lighter at the waving tip.
  const g = c.createLinearGradient(topX, topY, topX + dir * L, topY);
  g.addColorStop(0, 'rgba(0,0,0,0.32)');
  g.addColorStop(0.42, 'rgba(0,0,0,0)');
  g.addColorStop(0.8, 'rgba(255,255,255,0.1)');
  g.addColorStop(1, 'rgba(255,255,255,0.2)');
  c.fillStyle = g;
  c.fillRect(x0, y0, x1 - x0, y1 - y0);

  c.restore();

  // Outline.
  traceFlag(c, topX, topY, dir, L, H, t);
  c.strokeStyle = 'rgba(3,7,15,0.35)';
  c.lineWidth = 0.8;
  c.stroke();
}

// ---------------------------------------------------------------------------
// Phones & camera flashes
// ---------------------------------------------------------------------------

let sprites = null;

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

function getSprites() {
  if (!sprites) {
    sprites = {
      warm: makeGlow([
        [0, 'rgba(255,248,224,1)'],
        [0.16, 'rgba(255,224,150,0.9)'],
        [0.45, 'rgba(255,196,96,0.26)'],
        [1, 'rgba(255,180,70,0)'],
      ]),
      cool: makeGlow([
        [0, 'rgba(240,248,255,1)'],
        [0.16, 'rgba(190,224,255,0.88)'],
        [0.45, 'rgba(120,180,255,0.24)'],
        [1, 'rgba(90,150,255,0)'],
      ]),
      flash: makeGlow([
        [0, 'rgba(255,255,255,1)'],
        [0.14, 'rgba(226,240,255,0.88)'],
        [0.42, 'rgba(150,200,255,0.22)'],
        [1, 'rgba(120,170,255,0)'],
      ]),
    };
  }
  return sprites;
}

function drawCrowdLights(c, crowd, time, cheerAmt, reduced) {
  const { warm, cool, flash } = getSprites();
  c.save();
  c.globalCompositeOperation = 'lighter';

  // Phone flashlights.
  for (const p of crowd.phones) {
    const tw = 0.5 + 0.5 * Math.sin(time * p.speed + p.phase);
    let a = 0.24 + 0.3 * tw + cheerAmt * 0.34;
    if (reduced) a *= 0.55;
    const sprite = p.warm ? warm : cool;
    const r = p.size * (1 + 0.16 * tw);
    c.globalAlpha = clamp(a, 0, 1);
    c.drawImage(sprite, p.x - r, p.y - r, r * 2, r * 2);
  }

  // Camera flashes.
  for (const fl of crowd.flashes) {
    const cyc = (((time + fl.offset) / fl.period) % 1 + 1) % 1;
    let a = cyc < 0.06 ? Math.sin((cyc / 0.06) * Math.PI) : 0;
    if (cheerAmt > 0.05) {
      const cyc2 = (((time * 1.8 + fl.offset * 1.37) / fl.period) % 1 + 1) % 1;
      if (cyc2 < 0.075) {
        a = Math.max(a, Math.sin((cyc2 / 0.075) * Math.PI) * (0.35 + cheerAmt * 0.65));
      }
    }
    if (reduced) a *= 0.55;
    if (a > 0.02) {
      const r = fl.size * (0.85 + 0.4 * a);
      c.globalAlpha = a;
      c.drawImage(flash, fl.x - r, fl.y - r, r * 2, r * 2);
      c.strokeStyle = `rgba(255,255,255,${(a * 0.8).toFixed(3)})`;
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(fl.x - r * 1.05, fl.y);
      c.lineTo(fl.x + r * 1.05, fl.y);
      c.moveTo(fl.x, fl.y - r * 1.05);
      c.lineTo(fl.x, fl.y + r * 1.05);
      c.stroke();
    }
  }

  c.restore();
}

// ---------------------------------------------------------------------------
// Tifo banners
// ---------------------------------------------------------------------------

function setSpacing(c, value) {
  if ('letterSpacing' in c) c.letterSpacing = value;
}

function drawBanner(c, b, time, reduced) {
  const team = TEAMS[b.teamId];
  const col = team.colors;
  const w = b.w;
  const h = b.h;
  const x = b.x - w / 2;
  const y = b.y - h / 2;
  const isHome = b.teamId === 'baercelona';

  c.save();

  // Drop shadow.
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.6)';
  c.shadowBlur = 14;
  c.shadowOffsetY = 7;
  rr(c, x, y, w, h, 5);
  c.fillStyle = col.primary;
  c.fill();
  c.restore();

  // Cloth.
  rr(c, x, y, w, h, 5);
  c.save();
  c.clip();

  if (isHome) {
    const bands = 4;
    for (let i = 0; i < bands; i++) {
      c.fillStyle = i % 2 === 0 ? HOME.primary : HOME.secondary;
      c.fillRect(x + (i * w) / bands - 0.5, y, w / bands + 1, h);
    }
  } else {
    c.fillStyle = AWAY.primary;
    c.fillRect(x, y, w, h);
    // Subtle lozenge watermark down the banner.
    c.fillStyle = 'rgba(255,255,255,0.085)';
    for (let row = -1; row < 24; row++) {
      const cy = y + row * 22;
      for (let colIdx = -1; colIdx < 3; colIdx++) {
        const cx = x + colIdx * 44 + (row % 2 === 0 ? 0 : 22);
        c.beginPath();
        c.moveTo(cx, cy - 11);
        c.lineTo(cx + 20, cy);
        c.lineTo(cx, cy + 11);
        c.lineTo(cx - 20, cy);
        c.closePath();
        c.fill();
      }
    }
  }

  // Long shading gradient for volume.
  const base = c.createLinearGradient(x, y, x + w, y);
  base.addColorStop(0, 'rgba(0,0,0,0.3)');
  base.addColorStop(0.35, 'rgba(0,0,0,0)');
  base.addColorStop(0.72, 'rgba(255,255,255,0.09)');
  base.addColorStop(1, 'rgba(0,0,0,0.24)');
  c.fillStyle = base;
  c.fillRect(x, y, w, h);

  // Cloth ripples moving gently.
  const speed = reduced ? 0.8 : 1.9;
  for (let yy = y; yy < y + h; yy += 12) {
    const wv = Math.sin(time * speed + yy * 0.05 + (isHome ? 0 : 1.3));
    if (wv > 0) c.fillStyle = `rgba(255,255,255,${(wv * 0.065).toFixed(3)})`;
    else c.fillStyle = `rgba(0,0,0,${(-wv * 0.15).toFixed(3)})`;
    c.fillRect(x, yy, w, 12.5);
  }

  // Inner trim.
  rr(c, x + 3, y + 3, w - 6, h - 6, 3.5);
  c.lineWidth = 1.5;
  c.strokeStyle = isHome ? 'rgba(245,200,76,0.9)' : 'rgba(255,255,255,0.82)';
  c.stroke();

  // Crest near the top of the vertical banner.
  drawCrest(c, b.teamId, b.x, y + 42, 44);

  // Club name, rotated to read bottom-to-top.
  const maxLen = h - 104;
  let fontSize = 42;
  c.font = `800 ${fontSize}px ${FONT_CONDENSED}`;
  setSpacing(c, '2px');
  while (c.measureText(team.name).width > maxLen && fontSize > 18) {
    fontSize -= 1;
    c.font = `800 ${fontSize}px ${FONT_CONDENSED}`;
  }

  c.save();
  c.translate(b.x, y + h / 2 + 28);
  c.rotate(-Math.PI / 2);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.shadowColor = 'rgba(0,0,0,0.5)';
  c.shadowBlur = 4;
  c.shadowOffsetY = 2;
  c.fillStyle = '#ffffff';
  c.fillText(team.name, 0, 0);
  c.shadowColor = 'transparent';
  if (isHome) {
    c.lineWidth = 0.8;
    c.strokeStyle = 'rgba(245,200,76,0.6)';
    c.strokeText(team.name, 0, 0);
  }
  c.restore();

  setSpacing(c, '0px');
  c.restore(); // clip

  // Outer trim + grommets.
  rr(c, x, y, w, h, 5);
  c.lineWidth = 2;
  c.strokeStyle = isHome ? 'rgba(245,200,76,0.95)' : 'rgba(244,247,252,0.92)';
  c.stroke();

  c.fillStyle = isHome ? '#f5c84c' : '#f4f7fc';
  for (const [gx, gy] of [
    [x + 7, y + 7],
    [x + w - 7, y + 7],
    [x + 7, y + h - 7],
    [x + w - 7, y + h - 7],
  ]) {
    c.beginPath();
    c.arc(gx, gy, 2, 0, TAU);
    c.fill();
  }

  c.restore();
}

// ---------------------------------------------------------------------------
// Confetti
// ---------------------------------------------------------------------------

function drawConfetti(c, elapsed, crowd, reduced) {
  if (!(elapsed >= 0) || elapsed > 4.7) return;
  const fade = clamp((4.7 - elapsed) / 0.75, 0, 1);
  c.save();
  for (const p of crowd.confetti) {
    const t = elapsed - p.delay;
    if (t <= 0) continue;
    const x = p.x + p.vx * t + Math.sin(t * p.swaySpeed + p.phase) * p.sway * Math.min(1, t);
    const y = p.y + p.vy * t + 0.5 * p.g * t * t;
    if (y > 878) continue;
    const flip = Math.abs(Math.cos(t * p.swaySpeed * 1.4 + p.phase));
    c.globalAlpha = p.alpha * fade * Math.min(1, t / 0.12);
    c.save();
    c.translate(x, y);
    c.rotate(p.rot + p.vr * t * (reduced ? 0.4 : 1));
    c.fillStyle = p.color;
    c.fillRect(-p.w / 2, (-p.h * flip) / 2, p.w, p.h * flip + 0.6);
    c.restore();
  }
  c.restore();
}

// ---------------------------------------------------------------------------
// Public render entry
// ---------------------------------------------------------------------------

/**
 * Draw the whole crowd for the current frame in scene coordinates.
 * Options: cheerElapsed, waveElapsed (seconds since trigger, or Infinity), reducedMotion.
 */
export function renderCrowd(c, crowd, time, options) {
  const { cheerElapsed = Infinity, waveElapsed = Infinity, reducedMotion = false } = options;
  if (!crowd.layerOrder) bakeCrowdLayers(crowd);

  const cheerAmt = cheerEnvelope(cheerElapsed);
  const liftFor = (sector) => sectorLift(sector, time, cheerElapsed, waveElapsed, reducedMotion);

  // 1. Pre-baked sector layers with per-sector bounce / La Ola lift.
  for (const layer of crowd.layerOrder) {
    const dy = -liftFor(layer.sector);
    c.drawImage(layer.canvas, layer.x, layer.y + dy, layer.w, layer.h);
  }

  // 2. Flags.
  for (const flag of crowd.flagsSorted) {
    drawFlag(c, flag, time, liftFor(flag.sector) * 0.92, reducedMotion);
  }

  // 3. Individually animated fans (arms up while cheering or riding La Ola).
  for (const f of crowd.activeSorted) {
    const lift = liftFor(f.sector);
    const wv = waveRise(waveElapsed, f.sector);
    const excited = clamp(Math.max(cheerAmt, wv * 1.05), 0, 1);
    drawActiveFan(c, f, time, excited, lift, reducedMotion);
  }

  // 4. Phone lights and camera flashes.
  drawCrowdLights(c, crowd, time, cheerAmt, reducedMotion);

  // 5. Tifo banners.
  for (const b of BANNERS) drawBanner(c, b, time, reducedMotion);

  // 6. Confetti bursts on Cheer.
  drawConfetti(c, cheerElapsed, crowd, reducedMotion);
}
