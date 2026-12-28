// Live match renderer: draws the 22 players, the ball, the selected-player
// marker, pass hint and shot-charge ring on top of the pitch.

import { TEAMS } from './config.js';
import { MATCH, getUserPlayer, getUser2Player, playerById } from './match.js';
import { TAU, clamp, rr, FONT_CONDENSED, FONT_SANS, rgba } from './utils.js';

const HOME = TEAMS.baercelona.colors;
const AWAY = TEAMS.bavaria.colors;
const GOLD = '#ffd166';

function teamColors(team) {
  return team === 'home' ? HOME : AWAY;
}

function drawShadow(c, x, y, rx, ry, alpha = 0.42) {
  c.fillStyle = `rgba(0,8,6,${alpha})`;
  c.beginPath();
  c.ellipse(x + 3.0, y + 4.0, rx, ry, 0, 0, TAU);
  c.fill();
}

function drawSelectionRing(c, x, y, time, charging, variant = 'gold') {
  const rose = variant === 'rose';
  const pulse = 0.5 + 0.5 * Math.sin(time * 5.2);
  c.save();
  c.translate(x, y);
  c.strokeStyle = rose
    ? `rgba(255,159,181,${(0.58 + pulse * 0.35).toFixed(3)})`
    : `rgba(255,209,102,${(0.55 + pulse * 0.35).toFixed(3)})`;
  c.lineWidth = 2.6;
  c.shadowColor = rose ? 'rgba(255,120,150,0.8)' : 'rgba(255,200,80,0.75)';
  c.shadowBlur = 9;
  c.beginPath();
  c.ellipse(0, 2.8, 17.4 + pulse * 1.2, 11.6 + pulse * 0.8, 0, 0, TAU);
  c.stroke();
  // Small rotating gaps.
  c.shadowBlur = 0;
  c.strokeStyle = 'rgba(8,16,30,0.7)';
  c.lineWidth = 2.2;
  for (let i = 0; i < 4; i++) {
    const a = time * 1.8 + (i * TAU) / 4;
    c.beginPath();
    c.ellipse(0, 2.8, 18.7, 12.6, 0, a, a + 0.14);
    c.stroke();
  }
  c.restore();
  if (charging) {
    c.save();
    c.translate(x, y);
    c.lineWidth = 3.8;
    c.strokeStyle = 'rgba(4,10,20,0.55)';
    c.beginPath();
    c.arc(0, 0, 19.6, 0, TAU);
    c.stroke();
    const charge = clamp(charging, 0, 1);
    if (rose) c.strokeStyle = charge > 0.85 ? '#ff5c82' : charge > 0.5 ? '#ff8fa8' : '#ffd1dc';
    else c.strokeStyle = charge > 0.85 ? '#ff7a45' : charge > 0.5 ? '#ffb84a' : '#ffe08a';
    c.lineCap = 'round';
    c.beginPath();
    c.arc(0, 0, 19.6, -Math.PI / 2, -Math.PI / 2 + charge * TAU);
    c.stroke();
    c.restore();
  }
}

// Pass rings: cyan = a reachable teammate (no opponent blocking the lane);
// gold rotating dashed ring with a small "P" badge = the best pass target for
// Player 1 (P passes). Player 2 gets the same idea in rose with a "U" badge.
function drawPassRing(c, target, time, isBest, variant = 'p1') {
  if (!target) return;
  const p2 = variant === 'p2';
  if (isBest) {
    const pulse = 0.75 + 0.25 * Math.sin(time * 6);
    c.save();
    c.translate(target.x, target.y + 1.8);
    c.rotate(time * 0.9);
    c.strokeStyle = p2
      ? `rgba(255,159,181,${(0.92 * pulse).toFixed(3)})`
      : `rgba(255,224,138,${(0.92 * pulse).toFixed(3)})`;
    c.lineWidth = 2.5;
    c.shadowColor = p2 ? 'rgba(255,120,150,0.88)' : 'rgba(255,205,90,0.85)';
    c.shadowBlur = 8;
    c.setLineDash([6, 4]);
    c.beginPath();
    c.ellipse(0, 0, 17.5, 12.2, 0, 0, TAU);
    c.stroke();
    c.restore();

    c.save();
    rr(c, target.x + 10, target.y - 27, 15, 13, 4);
    c.fillStyle = p2 ? '#ffb3c4' : '#ffd166';
    c.fill();
    c.strokeStyle = 'rgba(10,18,32,0.78)';
    c.lineWidth = 1;
    c.stroke();
    c.fillStyle = p2 ? '#3a0a15' : '#261600';
    c.font = `800 9px ${FONT_SANS}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(p2 ? 'U' : 'P', target.x + 17.5, target.y - 20);
    c.restore();
    return;
  }

  const pulse = 0.5 + 0.5 * Math.sin(time * 4.4 + target.x * 0.05);
  c.save();
  c.strokeStyle = p2
    ? `rgba(255,170,196,${(0.38 + pulse * 0.22).toFixed(3)})`
    : `rgba(125,235,255,${(0.36 + pulse * 0.22).toFixed(3)})`;
  c.lineWidth = 1.9;
  c.beginPath();
  c.ellipse(target.x, target.y + 1.8, 15.5, 10.6, 0, 0, TAU);
  c.stroke();
  c.restore();
}

function drawPlayer(c, match, p, time, reduced) {
  const col = teamColors(p.team);
  const user = getUserPlayer(match);
  const user2 = getUser2Player(match);
  // 1 = Player 1 (gold), 2 = Player 2 (rose), 0 = AI / neutral.
  const ctrl = match.state === 'fulltime' ? 0
    : user && user.id === p.id ? 1
      : user2 && user2.id === p.id ? 2 : 0;
  const isUser = ctrl > 0;
  const charge = ctrl === 1 ? match.shotCharge : ctrl === 2 ? match.shotCharge2 : 0;
  const owner = match.ball.owner === p;
  const speed = Math.hypot(p.vx, p.vy);
  const moving = speed > 18;
  const bob = moving && !reduced ? Math.abs(Math.sin(p.runPhase)) * 0.9 : 0;
  const x = p.x;
  const y = p.y;

  // Which shirt / trim?
  let shirt = col.primary;
  let trim = col.secondary;
  let accent = col.accent;
  let numberColor = '#ffffff';
  if (p.gk) {
    if (p.team === 'home') {
      shirt = '#c7f24a';
      trim = '#22431a';
      accent = '#f7ffd6';
      numberColor = '#14260b';
    } else {
      shirt = '#ff9a2f';
      trim = '#53250a';
      accent = '#ffe1b8';
      numberColor = '#2a1202';
    }
  }

  // Shadow.
  drawShadow(c, x, y, 11.3, 6.9, 0.42);

  // Dribble burst: teal ring + speed streaks behind the carrier.
  const dribbling = owner && p.dribbleTimer > 0;
  if (dribbling) {
    const pulse = 0.55 + 0.35 * Math.sin(time * 20);
    c.save();
    c.strokeStyle = `rgba(94,240,205,${pulse.toFixed(3)})`;
    c.lineWidth = 2.4;
    c.shadowColor = 'rgba(94,240,205,0.85)';
    c.shadowBlur = 9;
    c.beginPath();
    c.ellipse(x, y + 2.6, 18.5, 12.2, 0, 0, TAU);
    c.stroke();
    c.restore();
    if (speed > 20) {
      const ux = p.vx / speed;
      const uy = p.vy / speed;
      const px = -uy;
      const py = ux;
      c.save();
      c.strokeStyle = 'rgba(140,255,225,0.5)';
      c.lineWidth = 1.8;
      c.lineCap = 'round';
      for (const off of [-6, 0, 6]) {
        c.beginPath();
        c.moveTo(x - ux * 15 + px * off, y - uy * 15 + py * off);
        c.lineTo(x - ux * 27 + px * off * 1.35, y - uy * 27 + py * off * 1.35);
        c.stroke();
      }
      c.restore();
    }
  }

  // Feet + arms (rotate into facing frame; +x = forward, +y = right side).
  // Everything in this local frame is drawn at 1.32x for readability.
  const K = 1.32;
  const speedFactor = clamp(speed / 110, 0, 1.2);
  const stride = moving && !reduced ? Math.sin(p.runPhase) * 3.7 * speedFactor : 0.25;
  const armSwing = moving && !reduced ? Math.sin(p.runPhase + Math.PI) * 1.3 * speedFactor : 0;

  c.save();
  c.translate(x, y - bob * 0.35);
  c.rotate(p.facing);
  c.scale(K, K);

  // Shoes.
  c.fillStyle = '#0a101c';
  c.beginPath();
  c.ellipse(stride + 1.2, -3.2, 2.9, 2.0, 0, 0, TAU);
  c.fill();
  c.beginPath();
  c.ellipse(-stride + 1.2, 3.2, 2.9, 2.0, 0, 0, TAU);
  c.fill();

  // Hands / forearms.
  c.fillStyle = p.skin;
  c.strokeStyle = 'rgba(3,8,16,0.45)';
  c.lineWidth = 0.8;
  c.beginPath();
  c.arc(armSwing - 0.4, -7.3, 2.0, 0, TAU);
  c.fill();
  c.stroke();
  c.beginPath();
  c.arc(-armSwing - 0.4, 7.3, 2.0, 0, TAU);
  c.fill();
  c.stroke();

  // Torso.
  c.save();
  c.beginPath();
  c.ellipse(0, 0, 6.7, 8.3, 0, 0, TAU);
  c.fillStyle = shirt;
  c.fill();
  c.clip();

  if (!p.gk) {
    if (p.team === 'home') {
      // Blaugrana: one blue side, one crimson side, thin gold seam.
      c.fillStyle = col.secondary;
      c.fillRect(-9, 0, 18, 9.5);
      c.fillStyle = rgba(col.accent, 0.92);
      c.fillRect(-9, -0.85, 18, 1.7);
    } else {
      // Bavaria: red with a bright white central stripe.
      c.fillStyle = col.secondary;
      c.fillRect(-9, -2.0, 18, 4.0);
      c.fillStyle = rgba(col.accent, 0.55);
      c.fillRect(-9, -2.0, 18, 0.9);
    }
  } else {
    c.fillStyle = rgba(trim, 0.75);
    c.fillRect(-9, -2.2, 18, 4.4);
    c.fillStyle = rgba(accent, 0.85);
    c.fillRect(-9, -0.7, 18, 1.4);
  }

  // Soft highlight on the upper side.
  const hl = c.createLinearGradient(-7, -9, 6, 8);
  hl.addColorStop(0, 'rgba(255,255,255,0.28)');
  hl.addColorStop(0.5, 'rgba(255,255,255,0)');
  hl.addColorStop(1, 'rgba(0,0,0,0.28)');
  c.fillStyle = hl;
  c.fillRect(-9, -10, 18, 20);
  c.restore();

  // Torso outline.
  c.strokeStyle = 'rgba(3,8,16,0.68)';
  c.lineWidth = 1.05;
  c.beginPath();
  c.ellipse(0, 0, 6.7, 8.3, 0, 0, TAU);
  c.stroke();

  // If charging a shot, a tiny power glow around the ball foot.
  if (isUser && charge > 0) {
    c.strokeStyle = rgba(ctrl === 2 ? '#ff9fb5' : GOLD, 0.35 + charge * 0.5);
    c.lineWidth = 2;
    c.beginPath();
    c.arc(7.5, 0, 4.8, 0, TAU);
    c.stroke();
  }

  c.restore();

  // Head (slightly ahead in the facing direction, hair behind).
  const hx = x + Math.cos(p.facing) * 2.0;
  const hy = y - bob * 0.6 + Math.sin(p.facing) * 2.0;
  c.fillStyle = 'rgba(3,8,16,0.6)';
  c.beginPath();
  c.arc(hx, hy, 5.5, 0, TAU);
  c.fill();
  c.fillStyle = p.skin;
  c.beginPath();
  c.arc(hx, hy, 4.55, 0, TAU);
  c.fill();
  c.save();
  c.beginPath();
  c.arc(hx, hy, 4.55, 0, TAU);
  c.clip();
  c.fillStyle = p.hair;
  c.beginPath();
  c.arc(hx - Math.cos(p.facing) * 2.8, hy - Math.sin(p.facing) * 2.8, 4.35, 0, TAU);
  c.fill();
  c.restore();

  // Shirt number (upright, on the back half of the shirt so it clears the head).
  const nx = x - Math.cos(p.facing) * 3.3;
  const ny = y + 2.1 - Math.sin(p.facing) * 2.5 - bob * 0.5;
  c.save();
  c.font = `800 12.6px ${FONT_CONDENSED}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 2.9;
  c.strokeStyle = 'rgba(3,8,16,0.78)';
  c.lineJoin = 'round';
  c.strokeText(String(p.number), nx, ny);
  c.fillStyle = numberColor;
  c.fillText(String(p.number), nx, ny);
  c.restore();

  // Goalkeeper name tag (Luigi is easy to spot in Bavaria's orange kit).
  if (p.gk) {
    c.save();
    c.font = `700 8px ${FONT_SANS}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if ('letterSpacing' in c) c.letterSpacing = '0.8px';
    const label = p.name.toUpperCase();
    c.lineWidth = 2.6;
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(3,8,16,0.78)';
    c.strokeText(label, x, y + 18);
    c.fillStyle = p.team === 'home' ? '#eaff9e' : '#ffe0bd';
    c.fillText(label, x, y + 18);
    if ('letterSpacing' in c) c.letterSpacing = '0px';
    c.restore();
  }

  // Selected player marker: floating gold chevron.
  if (isUser) {
    const bobMark = reduced ? 0 : Math.sin(time * 5) * 1.3;
    const my = y - 27 + bobMark;
    c.save();
    c.fillStyle = ctrl === 2 ? '#ff9fb5' : GOLD;
    c.strokeStyle = 'rgba(10,18,32,0.85)';
    c.lineWidth = 1.6;
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(x - 6.6, my - 6.6);
    c.lineTo(x + 6.6, my - 6.6);
    c.lineTo(x, my + 1.8);
    c.closePath();
    c.fill();
    c.stroke();
    c.restore();
  }

  // Tiny "owner" tick if the AI goalkeeper is holding the ball.
  if (owner && p.gk) {
    c.fillStyle = 'rgba(255,255,255,0.88)';
    c.beginPath();
    c.arc(x + 12, y - 14, 2.6, 0, TAU);
    c.fill();
  }
}

function drawBall(c, match, time, reduced) {
  const b = match.ball;
  const r = 5.2;
  const speed = Math.hypot(b.vx, b.vy);

  // Motion trail for fast shots / passes.
  if (!b.owner && speed > 380) {
    const inv = 1 / speed;
    for (let i = 1; i <= 3; i++) {
      const back = i * 6.4;
      c.fillStyle = `rgba(255,255,255,${(0.12 - i * 0.03).toFixed(3)})`;
      c.beginPath();
      c.arc(b.x - b.vx * inv * back, b.y - b.vy * inv * back, r * (1 - i * 0.14), 0, TAU);
      c.fill();
    }
  } else if (b.owner && b.owner.dribbleTimer > 0 && speed > 25) {
    // Teal trail while dribbling.
    const inv = 1 / speed;
    for (let i = 1; i <= 3; i++) {
      const back = i * 5.6;
      c.fillStyle = `rgba(140,255,225,${(0.22 - i * 0.05).toFixed(3)})`;
      c.beginPath();
      c.arc(b.x - b.vx * inv * back, b.y - b.vy * inv * back, r * (1 - i * 0.12), 0, TAU);
      c.fill();
    }
  }

  // Shadow.
  c.fillStyle = 'rgba(0,8,6,0.45)';
  c.beginPath();
  c.ellipse(b.x + 2.6, b.y + 3.2, r * 1.02, r * 0.74, 0, 0, TAU);
  c.fill();

  // Ball body.
  c.save();
  c.translate(b.x, b.y);
  c.rotate(b.rot);
  const g = c.createRadialGradient(-1.5, -1.8, 0.4, 0, 0, r + 1);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.65, '#eef3f8');
  g.addColorStop(1, '#b9c4d4');
  c.fillStyle = g;
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.fill();

  // Pentagon pattern.
  c.fillStyle = 'rgba(15,23,42,0.9)';
  c.beginPath();
  c.arc(0, 0, 1.55, 0, TAU);
  c.fill();
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5 + 0.3;
    c.beginPath();
    c.arc(Math.cos(a) * 3.25, Math.sin(a) * 3.25, 1.3, 0, TAU);
    c.fill();
  }

  c.strokeStyle = 'rgba(8,14,26,0.8)';
  c.lineWidth = 1.25;
  c.beginPath();
  c.arc(0, 0, r, 0, TAU);
  c.stroke();
  c.restore();

  // Glint (pulsing slightly).
  const glint = reduced ? 0.55 : 0.45 + 0.25 * Math.sin(time * 3.1 + b.x * 0.01);
  c.fillStyle = `rgba(255,255,255,${glint.toFixed(3)})`;
  c.beginPath();
  c.arc(b.x - 1.9, b.y - 2.1, 1.2, 0, TAU);
  c.fill();
}

function drawGoalFlashRing(c, match, time) {
  if (match.state !== 'goal' || !match.lastGoalTeam) return;
  const scoringRight = match.lastGoalTeam === 'home';
  const x = scoringRight ? MATCH.x1 : MATCH.x0;
  const pulse = 0.5 + 0.5 * Math.sin(time * 8);
  c.save();
  c.strokeStyle = `rgba(255,209,102,${(0.25 + pulse * 0.3).toFixed(3)})`;
  c.lineWidth = 3;
  c.strokeRect(x > MATCH.cx ? x - 2 : x - MATCH.goalDepth + 2, MATCH.cy - MATCH.goalHalf, MATCH.goalDepth, MATCH.goalHalf * 2);
  c.restore();
}

/**
 * Render the live match in scene coordinates.
 */
export function renderMatch(c, match, time, options = {}) {
  if (!match) return;
  const reduced = Boolean(options.reducedMotion);
  const ball = match.ball;
  const user = getUserPlayer(match);
  const user2 = getUser2Player(match);

  // Under-player markers: Player 1 gold, Player 2 rose.
  if (user) {
    const charging = ball.owner === user ? match.shotCharge : 0;
    drawSelectionRing(c, user.x, user.y, time, charging, 'gold');
  }
  if (user2) {
    const charging = ball.owner === user2 ? match.shotCharge2 : 0;
    drawSelectionRing(c, user2.x, user2.y, time, charging, 'rose');
  }

  // Pass options (P1: cyan + gold "P" best; P2: pale rose + rose "U" best).
  const drawHints = (ownerPlayer, hints, variant) => {
    if (!ownerPlayer || ball.owner !== ownerPlayer || match.state !== 'play' || !hints) return;
    for (const opt of hints.options) {
      if (!opt.reachable || opt.id === hints.bestId) continue;
      const mate = playerById(match, opt.id);
      if (mate) drawPassRing(c, mate, time, false, variant);
    }
    if (hints.bestId != null) {
      const best = playerById(match, hints.bestId);
      if (best) drawPassRing(c, best, time, true, variant);
    }
  };
  drawHints(user, match.passHints, 'p1');
  drawHints(user2, match.passHints2, 'p2');

  drawGoalFlashRing(c, match, time);

  // Sort players + ball by y so overlapping figures stay believable.
  const drawables = match.players.map((p) => ({ y: p.y, kind: 'player', p }));
  drawables.push({ y: ball.y + 0.5, kind: 'ball' });
  drawables.sort((a, b) => a.y - b.y);

  for (const item of drawables) {
    if (item.kind === 'ball') drawBall(c, match, time, reduced);
    else drawPlayer(c, match, item.p, time, reduced);
  }
}
