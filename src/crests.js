// Fictional club crests for Baercelona and Bavaria Munich.
// Shared by the scoreboard, the crowd banners and the line-up drawer badges.

import { FONT_CONDENSED } from './utils.js';

function traceShield(c, cx, cy, w, h) {
  c.beginPath();
  c.moveTo(cx - w / 2, cy - h / 2 + h * 0.05);
  c.quadraticCurveTo(cx, cy - h / 2 - h * 0.045, cx + w / 2, cy - h / 2 + h * 0.05);
  c.lineTo(cx + w / 2, cy + h * 0.08);
  c.quadraticCurveTo(cx + w / 2, cy + h * 0.37, cx, cy + h * 0.52);
  c.quadraticCurveTo(cx - w / 2, cy + h * 0.37, cx - w / 2, cy + h * 0.08);
  c.closePath();
}

// Blaugrana striped shield with a gold band and a bold "B".
export function drawBaercelonaCrest(c, cx, cy, s) {
  const w = s * 0.84;
  const h = s;
  c.save();

  traceShield(c, cx, cy, w, h);
  c.save();
  c.clip();

  // Vertical blaugrana stripes.
  const stripes = 6;
  for (let i = 0; i < stripes; i++) {
    c.fillStyle = i % 2 === 0 ? '#0b3f96' : '#a30d47';
    c.fillRect(cx - w / 2 + (i * w) / stripes - 0.4, cy - h / 2 - 3, w / stripes + 0.9, h + 6);
  }

  // Light / shade for a little volume.
  const shade = c.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
  shade.addColorStop(0, 'rgba(255,255,255,0.22)');
  shade.addColorStop(0.45, 'rgba(255,255,255,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.3)');
  c.fillStyle = shade;
  c.fillRect(cx - w / 2 - 2, cy - h / 2 - 3, w + 4, h + 6);

  // Gold band across the middle.
  const bandTop = cy - h * 0.115;
  const bandH = h * 0.28;
  c.fillStyle = '#f5c84c';
  c.fillRect(cx - w / 2 - 2, bandTop, w + 4, bandH);
  c.fillStyle = 'rgba(255,255,255,0.28)';
  c.fillRect(cx - w / 2 - 2, bandTop, w + 4, h * 0.045);
  c.fillStyle = 'rgba(0,0,0,0.18)';
  c.fillRect(cx - w / 2 - 2, bandTop + bandH - h * 0.045, w + 4, h * 0.045);

  c.restore();

  // Gold border.
  traceShield(c, cx, cy, w, h);
  c.lineWidth = Math.max(1.8, s * 0.075);
  c.strokeStyle = '#f5c84c';
  c.lineJoin = 'round';
  c.stroke();

  // Letter on the band.
  c.fillStyle = '#071c47';
  c.font = `900 ${s * 0.35}px ${FONT_CONDENSED}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('B', cx, cy + h * 0.03);

  c.restore();
}

// Red shield with a Bavarian lozenge panel and white "BM".
export function drawBavariaCrest(c, cx, cy, s) {
  const w = s * 0.84;
  const h = s;
  c.save();

  traceShield(c, cx, cy, w, h);
  c.save();
  c.clip();

  // Base red.
  c.fillStyle = '#d20a2e';
  c.fillRect(cx - w / 2 - 3, cy - h / 2 - 3, w + 6, h + 6);

  // Lozenge panel (white with blue diamonds).
  const panelBottom = cy - h * 0.015;
  c.save();
  c.beginPath();
  c.rect(cx - w / 2 - 3, cy - h / 2 - 3, w + 6, panelBottom - (cy - h / 2 - 3));
  c.clip();
  c.fillStyle = '#f4f7fc';
  c.fillRect(cx - w / 2 - 3, cy - h / 2 - 3, w + 6, h * 0.6);

  const dw = s * 0.118;
  const dh = s * 0.086;
  const rowH = dh * 2;
  c.fillStyle = '#1179c9';
  for (let r = -1; r < 7; r++) {
    const ry = cy - h / 2 + r * rowH;
    const offset = r % 2 === 0 ? 0 : dw;
    for (let col = -1; col < 7; col++) {
      const rx = cx - w / 2 + offset + col * dw * 2;
      c.beginPath();
      c.moveTo(rx, ry - dh);
      c.lineTo(rx + dw, ry);
      c.lineTo(rx, ry + dh);
      c.lineTo(rx - dw, ry);
      c.closePath();
      c.fill();
    }
  }
  c.restore();

  // Divider + shaded lower half.
  c.fillStyle = 'rgba(0,0,0,0.28)';
  c.fillRect(cx - w / 2 - 2, panelBottom, w + 4, Math.max(1, s * 0.035));
  const shade = c.createLinearGradient(0, panelBottom, 0, cy + h / 2);
  shade.addColorStop(0, 'rgba(255,255,255,0.14)');
  shade.addColorStop(0.5, 'rgba(255,255,255,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.28)');
  c.fillStyle = shade;
  c.fillRect(cx - w / 2 - 2, panelBottom, w + 4, h);

  c.restore();

  // White border.
  traceShield(c, cx, cy, w, h);
  c.lineWidth = Math.max(1.8, s * 0.07);
  c.strokeStyle = '#f4f7fc';
  c.lineJoin = 'round';
  c.stroke();

  // Monogram.
  c.fillStyle = '#ffffff';
  c.font = `900 ${s * 0.31}px ${FONT_CONDENSED}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  if ('letterSpacing' in c) c.letterSpacing = `${-s * 0.02}px`;
  c.fillText('BM', cx, cy + h * 0.2);
  if ('letterSpacing' in c) c.letterSpacing = '0px';

  c.restore();
}

export function drawCrest(c, teamId, cx, cy, size) {
  if (teamId === 'baercelona') drawBaercelonaCrest(c, cx, cy, size);
  else drawBavariaCrest(c, cx, cy, size);
}
