// Pure football match simulation for Step 2 (no DOM access).
// 11 v 11 on the Bären Arena pitch: formations, dribbling, passing, shooting,
// tackling, goalkeepers, restarts, clock, half-time and full-time.
// `stepMatch(match, dt, input)` advances the match; events are pushed onto
// `match.events` for the UI to drain.

import { STADIUM, TEAMS, FORMATION_SLOTS } from './config.js';
import { TAU, clamp, mulberry32 } from './utils.js';

export const MATCH = {
  x0: STADIUM.play.x,
  y0: STADIUM.play.y,
  x1: STADIUM.play.x + STADIUM.play.w,
  y1: STADIUM.play.y + STADIUM.play.h,
  cx: STADIUM.pitchCenter.x,
  cy: STADIUM.pitchCenter.y,
  goalHalf: 44,
  goalDepth: 20,
  // 150 real seconds per half, 2700 match seconds per half (18x).
  halfRealSeconds: 150,
  halfSeconds: 2700,
  clockRate: 18,
  kickoffDelay: 1.25,
  goalPause: 2.9,
  halftimePause: 2.4,
  restartDelay: 0.85,
  userSpeed: 134,
  userSprint: 1.3,
  userAccel: 920,
  aiAccel: 640,
  captureR: 11.8,
  gkCaptureR: 18.5,
  tackleR: 18,
  ballFriction: 1.0,
  dribbleOffset: 11.5,
  sprintDrain: 21,
  staminaRegen: 12,
  shotChargeTime: 0.75,
  teamNames: { home: TEAMS.baercelona.displayName, away: TEAMS.bavaria.displayName },
};

const X0 = MATCH.x0;
const Y0 = MATCH.y0;
const X1 = MATCH.x1;
const Y1 = MATCH.y1;
const CX = MATCH.cx;
const CY = MATCH.cy;
const W = X1 - X0;
const H = Y1 - Y0;
const SIDES = ['home', 'away'];

const SKIN = ['#f3c9a8', '#e5b189', '#cb8f68', '#a56d4a', '#7b4d33', '#5c3826'];
const HAIR = ['#17110e', '#2d2018', '#4b3423', '#7a5a36', '#c49a58', '#2b2b30'];

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function pointSegmentDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function other(team) {
  return team === 'home' ? 'away' : 'home';
}

function attackDir(team) {
  return team === 'home' ? 1 : -1;
}

function goalXFor(team) {
  return team === 'home' ? X1 : X0;
}

function ownGoalXFor(team) {
  return team === 'home' ? X0 : X1;
}

export function playerById(match, id) {
  return id == null ? null : match.players.find((p) => p.id === id) || null;
}

export function getUserPlayer(match) {
  return match.autoPilot ? null : playerById(match, match.userId);
}

// Second human controller (Player 2, Bavaria Munich) — only active in the
// "2 Players" / both-teams-manual mode.
export function getUser2Player(match) {
  return match.awayManual ? playerById(match, match.userId2) : null;
}

function controlKeys(team) {
  return team === 'home'
    ? { id: 'userId', lock: 'userSwitchLock', charge: 'shotCharge', held: 'shotHeldPrev', hints: 'passHints' }
    : { id: 'userId2', lock: 'userSwitchLock2', charge: 'shotCharge2', held: 'shotHeldPrev2', hints: 'passHints2' };
}

function isHumanTeam(match, team) {
  if (team === 'home') return !match.autoPilot;
  return Boolean(match.awayManual);
}

function isHumanControlledPlayer(match, p) {
  return (match.userId === p.id && !match.autoPilot)
    || (match.awayManual && match.userId2 === p.id);
}

export function createEmptyInput() {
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

export function formatClock(matchSeconds) {
  const s = Math.max(0, Math.min(5400, matchSeconds));
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function phaseLabel(match) {
  if (match.state === 'goal') return 'GOAL!';
  if (match.state === 'halftime') return 'HALF-TIME';
  if (match.state === 'fulltime') return 'FULL-TIME';
  if (match.state === 'kickoff') return 'KICK-OFF';
  return match.half === 1 ? '1ST HALF' : '2ND HALF';
}

// ---------------------------------------------------------------------------
// Create match
// ---------------------------------------------------------------------------

export function createMatch(options = {}) {
  const seed = options.seed ?? 20261227;
  const rng = mulberry32(seed);

  const match = {
    seed,
    rng,
    autoPilot: Boolean(options.autoPilot),
    // When true, away (Bavaria Munich) is controlled by Player 2 instead of AI.
    awayManual: Boolean(options.awayManual),
    userTeam: 'home',
    time: 0,
    clock: 0,
    half: 1,
    state: 'kickoff',
    stateTimer: MATCH.kickoffDelay,
    kickoffTeam: 'home',
    lastGoalTeam: null,
    lastScorerId: null,
    score: { home: 0, away: 0 },
    events: [],
    players: [],
    ball: {
      x: CX,
      y: CY,
      vx: 0,
      vy: 0,
      rot: 0,
      owner: null,
      lastTouchTeam: null,
      lastTouchPlayer: null,
      passTeam: null,
      passTargetId: null,
      passTimer: 0,
      shot: null,
    },
    userId: null,
    userSwitchLock: 0,
    shotCharge: 0,
    shotHeldPrev: false,
    // Player 2 (away / Bavaria Munich) state, used only while awayManual.
    userId2: null,
    userSwitchLock2: 0,
    shotCharge2: 0,
    shotHeldPrev2: false,
    teamShootCooldown: { home: 0, away: 0 },
    restart: null,
    // Filled each play step while a human player owns the ball: which
    // teammates can receive a pass (reachable = no opponent blocking the lane)
    // and the best target for the current movement direction.
    passHints: null,
    passHints2: null,
    stats: {
      shots: { home: 0, away: 0 },
      passes: { home: 0, away: 0 },
      saves: { home: 0, away: 0 },
      tackles: { home: 0, away: 0 },
      goals: { home: 0, away: 0 },
    },
  };

  let id = 0;
  for (const teamId of SIDES) {
    const team = TEAMS[teamId === 'home' ? 'baercelona' : 'bavaria'];
    const slots = FORMATION_SLOTS[team.formation];
    team.squad.forEach((entry, index) => {
      const slot = slots[index];
      const p = {
        id: id++,
        team: teamId,
        idx: index,
        number: entry.number,
        name: entry.name,
        role: entry.position,
        gk: entry.position === 'GK',
        slotU: clamp(slot.x, 0.04, 0.92),
        slotV: clamp(slot.y, 0.05, 0.95),
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        facing: teamId === 'home' ? 0 : Math.PI,
        baseSpeed: 123 + rng() * 7 + (teamId === 'home' ? 1.5 : 0),
        stamina: 100,
        captureCooldown: 0,
        tackleCooldown: 0,
        kickCooldown: 0,
        stun: 0,
        recover: 0,
        lungeTimer: 0,
        lungeDirX: 0,
        lungeDirY: 0,
        lungeResolved: false,
        lungeIsUser: false,
        dribbleTimer: 0,
        dribbleCooldown: 0,
        dribbleDirX: 0,
        dribbleDirY: 0,
        gkHold: 0,
        runPhase: rng() * TAU,
        skin: SKIN[(index + (teamId === 'away' ? 3 : 0)) % SKIN.length],
        hair: HAIR[(index * 2 + (teamId === 'away' ? 1 : 0)) % HAIR.length],
        aiPassTimer: 0.4 + rng() * 0.7,
        aiShootCooldown: 0,
      };
      match.players.push(p);
    });
  }

  startKickoff(match, 'home', { silent: true });
  return match;
}

export function rematch(match) {
  // Kept for convenience; callers usually just call createMatch again.
  return createMatch({ seed: match.seed + 7919, autoPilot: match.autoPilot });
}

// ---------------------------------------------------------------------------
// Positions, possession & ball actions
// ---------------------------------------------------------------------------

function slotToScene(team, u, v) {
  const uu = team === 'home' ? u : 1 - u;
  const vv = team === 'home' ? v : 1 - v;
  return { x: X0 + uu * W, y: Y0 + vv * H };
}

function nearestOpponent(match, p) {
  let d = Infinity;
  let who = null;
  for (const o of match.players) {
    if (o.team === p.team) continue;
    const dd = dist(p.x, p.y, o.x, o.y);
    if (dd < d) {
      d = dd;
      who = o;
    }
  }
  return { d, who };
}

function outfieldPlayers(match, team) {
  return match.players.filter((p) => p.team === team && !p.gk);
}

export function takePossession(match, p) {
  const ball = match.ball;
  ball.owner = p;
  ball.vx = 0;
  ball.vy = 0;
  ball.passTeam = null;
  ball.passTargetId = null;
  ball.passTimer = 0;
  ball.shot = null;
  ball.lastTouchTeam = p.team;
  ball.lastTouchPlayer = p.id;
  p.captureCooldown = 0;
  p.kickCooldown = Math.max(p.kickCooldown, 0.08);
  if (p.gk) p.gkHold = 0.55 + match.rng() * 0.35;
}

export function passBall(match, p, target, options = {}) {
  const ball = match.ball;
  const speed = clamp(240 + dist(p.x, p.y, target.x, target.y) * 1.2, 275, 525) * (options.power ?? 1);
  const lead = clamp(dist(p.x, p.y, target.x, target.y) / speed, 0.15, 0.6) * 0.55;
  const tx = clamp(target.x + target.vx * lead, X0 + 10, X1 - 10);
  const ty = clamp(target.y + target.vy * lead, Y0 + 10, Y1 - 10);
  const ang = Math.atan2(ty - p.y, tx - p.x) + (match.rng() - 0.5) * (options.noise ?? 0.045);

  ball.owner = null;
  ball.x = p.x + Math.cos(ang) * 12;
  ball.y = p.y + Math.sin(ang) * 12;
  ball.vx = Math.cos(ang) * speed;
  ball.vy = Math.sin(ang) * speed;
  ball.passTeam = p.team;
  ball.passTargetId = target.id;
  ball.passTimer = clamp(dist(p.x, p.y, target.x, target.y) / speed + 0.4, 0.4, 1.3);
  ball.shot = null;
  ball.lastTouchTeam = p.team;
  ball.lastTouchPlayer = p.id;
  p.kickCooldown = 0.3;
  p.captureCooldown = 0.25;
  match.stats.passes[p.team] += 1;

  // If a human-controlled team passes (including its AI goalkeeper), hand
  // control to the receiver. Works for Player 1 (home) and Player 2 (away).
  if (isHumanTeam(match, p.team) && !target.gk) {
    const k = controlKeys(p.team);
    if (match[k.id] !== target.id) {
      match[k.id] = target.id;
      match[k.charge] = 0;
    }
  }
}

function computeShotAim(match, p, options) {
  if (typeof options.aimY === 'number') return options.aimY;
  const gk = match.players.find((o) => o.team !== p.team && o.gk);
  const side = gk && gk.y > CY ? -1 : 1;
  return CY + side * (10 + match.rng() * 24);
}

export function shootBall(match, p, options = {}) {
  const ball = match.ball;
  const gx = goalXFor(p.team);
  const aimY = clamp(computeShotAim(match, p, options), CY - 40, CY + 40);
  const power = clamp(options.power ?? 0.75, 0, 1);
  const speed = 565 + 355 * power;
  const ang = Math.atan2(aimY - p.y, gx - p.x) + (match.rng() - 0.5) * (options.accuracy ?? 0.06);

  ball.owner = null;
  ball.x = p.x + Math.cos(ang) * 12;
  ball.y = p.y + Math.sin(ang) * 12;
  ball.vx = Math.cos(ang) * speed;
  ball.vy = Math.sin(ang) * speed;
  ball.passTeam = null;
  ball.passTargetId = null;
  ball.passTimer = 0;
  ball.shot = { by: p.id, team: p.team, age: 0 };
  ball.lastTouchTeam = p.team;
  ball.lastTouchPlayer = p.id;
  p.kickCooldown = 0.45;
  p.captureCooldown = 0.25;
  match.teamShootCooldown[p.team] = 1.8;
  match.stats.shots[p.team] += 1;
}

export function tryTackle(match, p, dirX, dirY, isUser = false) {
  if (p.tackleCooldown > 0 || p.recover > 0 || p.stun > 0 || p.lungeTimer > 0) return false;
  let m = Math.hypot(dirX, dirY);
  if (m < 0.01) {
    dirX = attackDir(p.team) * 1;
    dirY = 0;
    m = 1;
  }
  p.lungeDirX = dirX / m;
  p.lungeDirY = dirY / m;
  p.lungeTimer = 0.25;
  p.lungeResolved = false;
  p.lungeIsUser = isUser;
  p.tackleCooldown = isUser ? 0.95 : 1.45;
  p.vx = p.lungeDirX * 180;
  p.vy = p.lungeDirY * 180;
  return true;
}

// Dribble burst: a short close-control dash with the ball. The carrier gets a
// speed boost, knocks the ball further ahead and is roughly twice as hard to
// tackle for the duration. Direction = current movement input, or facing when
// no direction is held. Returns true if the burst started.
export function tryDribble(match, p, input = {}) {
  const ball = match.ball;
  if (!p || ball.owner !== p) return false;
  if (p.stun > 0 || p.recover > 0 || p.lungeTimer > 0) return false;
  if (p.dribbleCooldown > 0) return false;

  let dx = input.moveX || 0;
  let dy = input.moveY || 0;
  let m = Math.hypot(dx, dy);
  if (m < 0.2) {
    dx = Math.cos(p.facing);
    dy = Math.sin(p.facing);
    m = Math.hypot(dx, dy) || 1;
  }
  p.dribbleDirX = dx / m;
  p.dribbleDirY = dy / m;
  p.dribbleTimer = 0.34;
  p.dribbleCooldown = 0.95;
  p.stamina = Math.max(0, p.stamina - 4);
  return true;
}

function resolveLunge(match, p, dt) {
  const dur = 0.25;
  const speed = 242;
  p.x = clamp(p.x + p.lungeDirX * speed * dt, X0 + 5, X1 - 5);
  p.y = clamp(p.y + p.lungeDirY * speed * dt, Y0 + 5, Y1 - 5);
  p.vx = p.lungeDirX * speed;
  p.vy = p.lungeDirY * speed;
  p.runPhase += dt * 22;

  const ball = match.ball;
  const owner = ball.owner;
  if (!p.lungeResolved && owner && owner.team !== p.team) {
    const dBall = dist(p.x, p.y, ball.x, ball.y);
    const dOwner = dist(p.x, p.y, owner.x, owner.y);
    if (dOwner < MATCH.tackleR || dBall < 15) {
      p.lungeResolved = true;
      let chance = p.lungeIsUser ? 0.68 : 0.5;
      if (owner.dribbleTimer > 0) chance *= 0.5; // dribble burst shields the ball
      if (match.rng() < chance) {
        owner.stun = 0.34;
        ball.owner = null;
        ball.vx = p.lungeDirX * 46 + (match.rng() - 0.5) * 24;
        ball.vy = p.lungeDirY * 46 + (match.rng() - 0.5) * 24;
        ball.passTeam = null;
        ball.passTargetId = null;
        ball.passTimer = 0;
        ball.shot = null;
        ball.lastTouchTeam = p.team;
        ball.lastTouchPlayer = p.id;
        p.captureCooldown = 0;
        p.lungeTimer = Math.min(p.lungeTimer, 0.08);
        p.recover = 0.05;
        match.stats.tackles[p.team] += 1;
      } else {
        p.lungeTimer = 0;
        p.recover = 0.34;
      }
    }
  }
  p.lungeTimer -= dt;
  if (p.lungeTimer <= 0) {
    p.lungeTimer = 0;
    if (p.recover < 0.16) p.recover = 0.16;
  }
}

// ---------------------------------------------------------------------------
// Pass target selection
// ---------------------------------------------------------------------------

// All teammates currently in passing range, scored and sorted (best first).
// `reachable` means no opponent is standing in the passing lane.
export function getPassOptions(match, from, options = {}) {
  const dir = options.dir;
  const dirLen = dir ? Math.hypot(dir.x, dir.y) : 0;
  const useDir = Boolean(dir) && dirLen > 0.2;
  const aDir = attackDir(from.team);
  const goalX = goalXFor(from.team);
  const maxDist = options.maxDist ?? 325;
  const list = [];

  for (const q of match.players) {
    if (q.team !== from.team || q.id === from.id || q.gk) continue;
    const dx = q.x - from.x;
    const dy = q.y - from.y;
    const d = Math.hypot(dx, dy);
    if (d < 26 || d > maxDist) continue;

    let blocked = 0;
    for (const o of match.players) {
      if (o.team === from.team) continue;
      if (pointSegmentDist(o.x, o.y, from.x, from.y, q.x, q.y) < 13.5) blocked += 1;
    }
    const oppNearQ = nearestOpponent(match, q).d;
    const forward = dx * aDir;
    let score = forward * 0.9 - d * 0.22 - blocked * 95
      + Math.min(oppNearQ, 70) * 1.25
      + (Math.abs(goalX - from.x) - Math.abs(goalX - q.x)) * 0.28;

    if (useDir) {
      const dot = (dx * dir.x + dy * dir.y) / (d * dirLen);
      score += dot * (options.dirWeight ?? 150);
    }
    if (oppNearQ < 18) score -= 50;
    // Avoid square passes across our own penalty area.
    const ownBoxX = ownGoalXFor(from.team);
    if (Math.abs(q.x - ownBoxX) < 120 && Math.abs(q.y - CY) < 125) score -= 55;
    if (options.forAI && forward < -20) score -= 25;

    list.push({
      player: q,
      score,
      dist: d,
      blocked,
      oppNear: oppNearQ,
      reachable: blocked === 0,
    });
  }

  list.sort((a, b) => b.score - a.score);
  return { best: list.length ? list[0].player : null, options: list };
}

export function pickPassTarget(match, from, options = {}) {
  const { best } = getPassOptions(match, from, options);
  if (best) return best;
  // Fallback: nearest outfield teammate (e.g. everyone too close / too far).
  let nearest = null;
  let nd = Infinity;
  for (const q of outfieldPlayers(match, from.team)) {
    if (q.id === from.id) continue;
    const d = dist(from.x, from.y, q.x, q.y);
    if (d < nd) {
      nd = d;
      nearest = q;
    }
  }
  return nearest;
}

// ---------------------------------------------------------------------------
// Kickoff, restarts and state transitions
// ---------------------------------------------------------------------------

function resetPlayerForSetPiece(p, x, y, facing) {
  p.x = x;
  p.y = y;
  p.vx = 0;
  p.vy = 0;
  p.facing = facing;
  p.stun = 0;
  p.recover = 0;
  p.lungeTimer = 0;
  p.kickCooldown = 0;
  p.captureCooldown = 0;
  p.tackleCooldown = 0;
  p.gkHold = 0;
  p.aiPassTimer = 0.2;
  p.dribbleTimer = 0;
  p.dribbleCooldown = 0;
}

export function startKickoff(match, kickoffTeam, options = {}) {
  const ball = match.ball;
  match.state = 'kickoff';
  match.stateTimer = MATCH.kickoffDelay;
  match.kickoffTeam = kickoffTeam;
  match.restart = null;
  match.shotCharge = 0;
  match.shotHeldPrev = false;
  match.shotCharge2 = 0;
  match.shotHeldPrev2 = false;
  match.teamShootCooldown.home = 0;
  match.teamShootCooldown.away = 0;

  for (const p of match.players) {
    // Everyone starts in their own half: compress formation slots into 0..0.46
    // of the pitch, then put the kickoff taker on the centre spot.
    const pos = slotToScene(p.team, p.slotU * 0.46, p.slotV);
    const facing = p.team === 'home' ? 0 : Math.PI;
    resetPlayerForSetPiece(p, pos.x, pos.y, facing);
    if (p.role === 'ST' && p.team === kickoffTeam) {
      resetPlayerForSetPiece(p, CX + (p.team === 'home' ? -13 : 13), CY, p.team === 'home' ? 0 : Math.PI);
    }
    p.stamina = Math.min(100, p.stamina + 30);
  }

  ball.x = CX;
  ball.y = CY;
  ball.vx = 0;
  ball.vy = 0;
  ball.owner = null;
  ball.passTeam = null;
  ball.passTargetId = null;
  ball.passTimer = 0;
  ball.shot = null;
  ball.lastTouchTeam = kickoffTeam;
  ball.lastTouchPlayer = null;

  if (!options.silent) {
    match.events.push({ type: 'kickoff', team: kickoffTeam });
  }
  updateUserControl(match, true);
}

function findTaker(match, team, x, y, gkOnly = false) {
  let best = null;
  let bd = Infinity;
  for (const p of match.players) {
    if (p.team !== team) continue;
    if (gkOnly ? !p.gk : p.gk) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best || match.players.find((p) => p.team === team && p.gk);
}

function awardRestart(match, type, team, spot, takerTarget, takerFacing, gkOnly = false) {
  const ball = match.ball;
  const taker = findTaker(match, team, spot.x, spot.y, gkOnly);
  match.state = 'restart';
  match.stateTimer = MATCH.restartDelay;
  match.restart = {
    type,
    team,
    x: spot.x,
    y: spot.y,
    takerId: taker.id,
    takerX: takerTarget.x,
    takerY: takerTarget.y,
    takerFacing,
  };
  ball.owner = null;
  ball.x = spot.x;
  ball.y = spot.y;
  ball.vx = 0;
  ball.vy = 0;
  ball.passTeam = null;
  ball.passTargetId = null;
  ball.passTimer = 0;
  ball.shot = null;
  ball.lastTouchTeam = team;
  ball.lastTouchPlayer = null;
  match.shotCharge = 0;
  match.shotHeldPrev = false;
  match.shotCharge2 = 0;
  match.shotHeldPrev2 = false;
  match.events.push({ type: 'restart', restartType: type, team });
  updateUserControl(match, true);
}

function handleGoalLineOut(match, crossedRight) {
  const ball = match.ball;
  const last = ball.lastTouchTeam;
  const side = crossedRight ? 'right' : 'left';
  const defending = side === 'right' ? 'away' : 'home';
  const attacking = other(defending);
  const lastSideSign = ball.y < CY ? -1 : 1;

  if (last === attacking) {
    // Goal kick for the defending team.
    const spot = crossedRight
      ? { x: X1 - 42, y: CY + lastSideSign * 26 }
      : { x: X0 + 42, y: CY + lastSideSign * 26 };
    const facing = defending === 'home' ? 0 : Math.PI;
    awardRestart(match, 'goal-kick', defending, spot, { x: spot.x - attackDir(defending) * 9, y: spot.y }, facing, true);
  } else {
    // Corner for the attacking team.
    const cornerX = crossedRight ? X1 - 5 : X0 + 5;
    const cornerY = lastSideSign < 0 ? Y0 + 5 : Y1 - 5;
    const spot = { x: cornerX, y: cornerY };
    const facing = Math.atan2(CY - cornerY, CX - cornerX);
    awardRestart(
      match,
      'corner',
      attacking,
      spot,
      { x: cornerX + (crossedRight ? -9 : 9), y: cornerY + (lastSideSign < 0 ? 9 : -9) },
      facing,
    );
  }
}

function handleOutOfPlay(match) {
  const ball = match.ball;
  const ownerTeam = ball.owner ? ball.owner.team : ball.lastTouchTeam || 'home';

  // Goal line.
  if (ball.x + 2.5 < X0 || ball.x - 2.5 > X1) {
    const crossedRight = ball.x > CX;
    const scoringTeam = crossedRight ? 'home' : 'away';
    if (Math.abs(ball.y - CY) <= MATCH.goalHalf) {
      awardGoal(match, scoringTeam, crossedRight);
      return;
    }
    ball.lastTouchTeam = ownerTeam;
    handleGoalLineOut(match, crossedRight);
    return;
  }

  // Touchline.
  if (ball.y + 2.5 < Y0 || ball.y - 2.5 > Y1) {
    const top = ball.y < CY;
    const team = other(ownerTeam);
    const spot = {
      x: clamp(ball.x, X0 + 30, X1 - 30),
      y: top ? Y0 + 1 : Y1 - 1,
    };
    const facing = top ? Math.PI / 2 : -Math.PI / 2;
    awardRestart(
      match,
      'throw-in',
      team,
      spot,
      { x: spot.x, y: top ? Y0 + 10 : Y1 - 10 },
      facing,
    );
  }
}

function awardGoal(match, scoringTeam, crossedRight) {
  const ball = match.ball;
  const lastTeam = ball.lastTouchTeam;
  const lastPlayer = playerById(match, ball.lastTouchPlayer);
  const ownGoal = lastTeam !== scoringTeam;
  const scorer = lastPlayer && !ownGoal ? lastPlayer : null;
  const minute = Math.min(90, Math.floor(match.clock / 60) + 1);

  match.score[scoringTeam] += 1;
  match.stats.goals[scoringTeam] += 1;
  match.lastGoalTeam = scoringTeam;
  match.lastScorerId = scorer ? scorer.id : null;
  match.state = 'goal';
  match.stateTimer = MATCH.goalPause;
  match.shotCharge = 0;
  match.shotHeldPrev = false;
  match.shotCharge2 = 0;
  match.shotHeldPrev2 = false;

  ball.owner = null;
  ball.passTeam = null;
  ball.passTargetId = null;
  ball.passTimer = 0;
  ball.shot = null;
  ball.x = crossedRight ? X1 + 9 : X0 - 9;
  ball.y = clamp(ball.y, CY - MATCH.goalHalf + 8, CY + MATCH.goalHalf - 8);
  ball.vx *= 0.15;
  ball.vy *= 0.15;
  ball.lastTouchTeam = scoringTeam;

  for (const p of match.players) {
    p.vx = 0;
    p.vy = 0;
    p.lungeTimer = 0;
    p.stun = 0;
    p.recover = 0;
    p.captureCooldown = 0.4;
  }

  match.events.push({
    type: 'goal',
    team: scoringTeam,
    ownGoal,
    scorerName: scorer ? scorer.name : lastPlayer ? lastPlayer.name : 'Unknown',
    scorerNumber: scorer ? scorer.number : lastPlayer ? lastPlayer.number : 0,
    minute,
    score: { ...match.score },
  });

  updateUserControl(match, true);
}

function updateRestart(match, dt) {
  const r = match.restart;
  const ball = match.ball;
  match.stateTimer -= dt;

  for (const p of match.players) {
    if (p.gk && p.id !== r.takerId) continue; // keeper stays
    if (p.id === r.takerId) {
      steerToward(match, p, r.takerX, r.takerY, 1.08, dt);
      turnToward(p, r.takerFacing, dt);
      continue;
    }
    const t = formationTarget(match, p, r.team);
    // Human-controlled players drift back into shape during the short restart.
    const controlled = isHumanControlledPlayer(match, p);
    steerToward(match, p, t.x, t.y, controlled ? 0.55 : 0.8, dt);
  }
  // Keep the ball on the spot.
  ball.x = r.x;
  ball.y = r.y;
  ball.vx = 0;
  ball.vy = 0;
  ball.rot = 0;

  if (match.stateTimer <= 0) {
    const taker = playerById(match, r.takerId);
    taker.x = r.takerX;
    taker.y = r.takerY;
    taker.vx = 0;
    taker.vy = 0;
    taker.facing = r.takerFacing;
    match.state = 'play';
    match.restart = null;
    takePossession(match, taker);
    for (const o of match.players) {
      if (o.team !== taker.team && dist(o.x, o.y, taker.x, taker.y) < 52) {
        o.captureCooldown = 0.35;
      }
    }
    updateUserControl(match, true);
    match.events.push({ type: 'play', restartType: r.type, team: r.team });
  }
}

// ---------------------------------------------------------------------------
// Movement helpers, formation shape & user control
// ---------------------------------------------------------------------------

function turnToward(p, targetAngle, dt, rate = 14) {
  let delta = targetAngle - p.facing;
  while (delta > Math.PI) delta -= TAU;
  while (delta < -Math.PI) delta += TAU;
  const step = clamp(delta, -rate * dt, rate * dt);
  p.facing += step;
}

function clampPlayer(match, p) {
  if (p.gk) {
    if (p.team === 'home') {
      p.x = clamp(p.x, X0 + 8, X0 + 102);
      p.y = clamp(p.y, CY - 118, CY + 118);
    } else {
      p.x = clamp(p.x, X1 - 102, X1 - 8);
      p.y = clamp(p.y, CY - 118, CY + 118);
    }
    return;
  }
  p.x = clamp(p.x, X0 + 6, X1 - 6);
  p.y = clamp(p.y, Y0 + 6, Y1 - 6);
}

function accelerate(p, targetVx, targetVy, accel, dt) {
  const dvx = targetVx - p.vx;
  const dvy = targetVy - p.vy;
  const maxDv = accel * dt;
  p.vx += clamp(dvx, -maxDv, maxDv);
  p.vy += clamp(dvy, -maxDv, maxDv);
}

function moveWithVelocity(match, p, dt) {
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  clampPlayer(match, p);
  const sp = Math.hypot(p.vx, p.vy);
  if (sp > 12) {
    p.runPhase += sp * dt * 0.085;
    turnToward(p, Math.atan2(p.vy, p.vx), dt, 15);
  }
}

function steerToward(match, p, tx, ty, speedScale, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  let targetVx = 0;
  let targetVy = 0;
  if (d > 2.5) {
    const maxSpeed = p.baseSpeed * speedScale;
    const desired = Math.min(maxSpeed, d * 5.5 + 10);
    targetVx = (dx / d) * desired;
    targetVy = (dy / d) * desired;
  }
  accelerate(p, targetVx, targetVy, MATCH.aiAccel, dt);
  moveWithVelocity(match, p, dt);
}

// Dynamic formation target in scene coordinates. `possessionTeam` is the
// team currently attacking (or null when the ball is loose): the whole shape
// slides toward the ball, pushes up in possession and drops without it.
export function formationTarget(match, p, possessionTeam = null) {
  const ball = match.ball;
  const aDir = attackDir(p.team);
  let ub = (ball.x - X0) / W;
  let vb = (ball.y - Y0) / H;
  if (aDir < 0) {
    ub = 1 - ub;
    vb = 1 - vb;
  }
  const attacking = possessionTeam === p.team;
  const shiftU = attacking ? 0.46 : 0.42;
  const role = p.role;

  let roleFactor = 0.65;
  let push = 0;
  if (role === 'CDM') {
    roleFactor = 0.85;
  } else if (role === 'CM' || role === 'CAM' || role === 'RM' || role === 'LM') {
    roleFactor = 0.98;
    push = attacking ? 0.025 : 0;
  } else if (role === 'RW' || role === 'LW') {
    roleFactor = 1.08;
    push = attacking ? 0.045 : -0.015;
  } else if (role === 'ST') {
    roleFactor = 1.1;
    push = attacking ? 0.06 : -0.02;
  }

  let u = p.slotU + (ub - 0.5) * shiftU * roleFactor + push;
  let v = p.slotV + (vb - 0.5) * 0.3 * roleFactor;

  // Attackers make an extra run once the ball reaches the attacking half.
  if (attacking && ub > 0.56 && (role === 'ST' || role === 'RW' || role === 'LW' || role === 'CAM')) {
    u += 0.03;
    v += (p.slotV - 0.5) * -0.12;
  }

  u = clamp(u, 0.075, 0.9);
  v = clamp(v, 0.055, 0.945);
  return slotToScene(p.team, u, v);
}

function sortedOutfieldByBall(match, team) {
  const ball = match.ball;
  return outfieldPlayers(match, team).sort(
    (a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y),
  );
}

function updateTeamControl(match, team, force = false) {
  const k = controlKeys(team);
  if (!isHumanTeam(match, team)) {
    if (team === 'away') match.userId2 = null;
    return;
  }
  const ball = match.ball;
  const owner = ball.owner;

  // 1. Our outfield player has the ball: control him.
  if (owner && owner.team === team && !owner.gk) {
    if (match[k.id] !== owner.id) {
      match[k.id] = owner.id;
      match[k.charge] = 0;
    }
    return;
  }

  // 2. A pass is on its way to one of our players: control the receiver.
  if (
    !owner
    && ball.passTeam === team
    && ball.passTimer > 0
    && ball.passTargetId != null
  ) {
    const target = playerById(match, ball.passTargetId);
    if (target && !target.gk) {
      if (match[k.id] !== target.id) {
        match[k.id] = target.id;
        match[k.charge] = 0;
      }
      return;
    }
  }

  // 3. Otherwise control the outfield player nearest to the ball
  //    (with hysteresis so control does not flicker between two players).
  const list = sortedOutfieldByBall(match, team);
  if (!list.length) {
    match[k.id] = null;
    return;
  }
  const nearest = list[0];
  const cur = playerById(match, match[k.id]);

  if (force || !cur || cur.team !== team || cur.gk) {
    if (!cur || cur.id !== nearest.id || force) {
      match[k.id] = nearest.id;
      match[k.charge] = 0;
    }
    return;
  }
  if (match[k.lock] > 0) return;

  const curDist = dist(cur.x, cur.y, ball.x, ball.y);
  const nearDist = dist(nearest.x, nearest.y, ball.x, ball.y);
  if (nearest.id !== cur.id && nearDist + 14 < curDist) {
    match[k.id] = nearest.id;
    match[k.charge] = 0;
  }
}

// Update P1 (home) and, when enabled, P2 (away). Kept exported under its
// original name; every possession change, kickoff, goal and restart calls it.
export function updateUserControl(match, force = false) {
  if (match.autoPilot) {
    match.userId = -1;
  } else {
    updateTeamControl(match, 'home', force);
  }
  if (match.awayManual) updateTeamControl(match, 'away', force);
  else match.userId2 = null;
}

// Enable/disable Player 2 (both teams manual). Picks the away outfield player
// nearest to the ball when enabled and clears any stale P2 input state.
export function setAwayManual(match, enabled) {
  match.awayManual = Boolean(enabled);
  match.userId2 = null;
  match.userSwitchLock2 = 0;
  match.shotCharge2 = 0;
  match.shotHeldPrev2 = false;
  match.passHints2 = null;
  updateUserControl(match, true);
}

function switchTeamControl(match, team) {
  const k = controlKeys(team);
  if (!isHumanTeam(match, team)) return;
  const ball = match.ball;
  // Never take control away from our own ball carrier.
  if (ball.owner && ball.owner.team === team && !ball.owner.gk) return;
  const list = sortedOutfieldByBall(match, team);
  if (!list.length) return;
  const idx = list.findIndex((p) => p.id === match[k.id]);
  const next = list[(idx + 1 + list.length) % list.length];
  if (next) {
    match[k.id] = next.id;
    match[k.lock] = 1.3;
    match[k.charge] = 0;
  }
}

// ---------------------------------------------------------------------------
// Player updates: user and AI
// ---------------------------------------------------------------------------

function updateUserPlayer(match, p, input, dt) {
  let mx = input.moveX || 0;
  let my = input.moveY || 0;
  let m = Math.hypot(mx, my);
  const hasBall = match.ball.owner === p;
  const dribbling = hasBall && p.dribbleTimer > 0;

  // A dribble burst with no direction held carries the player along the
  // direction locked in when D was pressed.
  if (dribbling && m < 0.2) {
    mx = p.dribbleDirX;
    my = p.dribbleDirY;
    m = 1;
  }
  if (m > 1) {
    mx /= m;
    my /= m;
  }
  const moving = m > 0.08;
  const sprinting = input.sprint && moving && p.stamina > 1;
  if (sprinting) p.stamina = Math.max(0, p.stamina - MATCH.sprintDrain * dt);
  else p.stamina = Math.min(100, p.stamina + MATCH.staminaRegen * dt);

  const speed = MATCH.userSpeed
    * (hasBall ? 0.96 : 1)
    * (sprinting ? MATCH.userSprint : 1)
    * (dribbling ? 1.36 : 1)
    * (p.stamina < 8 ? 0.92 : 1);
  accelerate(p, mx * speed, my * speed, MATCH.userAccel * (dribbling ? 1.4 : 1), dt);
  moveWithVelocity(match, p, dt);
}

function aiWithBall(match, p, dt) {
  const ball = match.ball;
  if (ball.owner !== p) return;
  const rng = match.rng;
  const aDir = attackDir(p.team);
  const gx = goalXFor(p.team);
  const dGoal = Math.hypot(gx - p.x, CY - p.y);
  const pressure = nearestOpponent(match, p).d < 27;
  const inAttackingHalf = aDir > 0 ? p.x > CX - 30 : p.x < CX + 30;

  // Shoot?
  if (p.kickCooldown <= 0 && match.teamShootCooldown[p.team] <= 0 && inAttackingHalf) {
    const range = p.role === 'ST' ? 150 : 128;
    if (dGoal < range && Math.abs(p.y - CY) < 100) {
      const prob = pressure ? 1.8 : dGoal < 82 ? 2.4 : 0.9;
      if (rng() < prob * dt) {
        const gk = match.players.find((o) => o.team !== p.team && o.gk);
        const side = gk && gk.y > CY ? -1 : 1;
        const aimY = CY + side * (12 + rng() * 22);
        const power = clamp(0.35 + dGoal / 320 + rng() * 0.12, 0.35, 0.88);
        shootBall(match, p, { aimY, power, accuracy: 0.17 + (pressure ? 0.07 : 0) });
        return;
      }
    }
  }

  // Pass?
  p.aiPassTimer -= dt;
  if (p.aiPassTimer <= 0 && p.kickCooldown <= 0) {
    const target = pickPassTarget(match, p, { forAI: true });
    if (target) {
      const forwardGain = (target.x - p.x) * aDir;
      const open = nearestOpponent(match, target).d > 30;
      let want = false;
      if (pressure && rng() < 0.72) want = true;
      else if (forwardGain > 40 && open && rng() < 0.44) want = true;
      else if (open && rng() < 0.18) want = true;
      else if (rng() < 0.1) want = true;
      if (want) {
        passBall(match, p, target, { noise: pressure ? 0.09 : 0.065 });
        return;
      }
    }
    p.aiPassTimer = 0.6 + rng() * 0.8;
  }

  // Dribble toward goal, steering around opponents.
  let dx = gx - p.x;
  let dy = (CY + clamp((p.y - CY) * 0.3, -38, 38)) - p.y;
  const dl = Math.hypot(dx, dy) || 1;
  dx /= dl;
  dy /= dl;
  let ax = dx;
  let ay = dy;
  for (const o of match.players) {
    if (o.team === p.team) continue;
    const ox = p.x - o.x;
    const oy = p.y - o.y;
    const od = Math.hypot(ox, oy);
    if (od > 0.1 && od < 48) {
      const w = ((48 - od) / 48) * 1.35;
      ax += (ox / od) * w;
      ay += (oy / od) * w;
    }
  }
  if (p.y < Y0 + 26) ay += 0.6;
  else if (p.y > Y1 - 26) ay -= 0.6;
  const al = Math.hypot(ax, ay) || 1;
  const speed = p.baseSpeed * 0.96;
  accelerate(p, (ax / al) * speed, (ay / al) * speed, MATCH.aiAccel, dt);
  moveWithVelocity(match, p, dt);
}

function updateGoalkeeper(match, p, dt) {
  const ball = match.ball;
  const ownX = ownGoalXFor(p.team);
  const dir = attackDir(p.team);
  const inBox = (p.team === 'home' ? ball.x < X0 + 112 : ball.x > X1 - 112)
    && Math.abs(ball.y - CY) < 126;
  const oppHas = ball.owner && ball.owner.team !== p.team;
  const loose = !ball.owner;
  let tx;
  let ty;
  let speedScale = 1.0;

  if (ball.owner === p) {
    tx = ownX + dir * 30;
    ty = CY + clamp((ball.y - CY) * 0.25, -18, 18);
    speedScale = 0.6;
    p.gkHold -= dt;
    if (p.gkHold <= 0) {
      const target = pickPassTarget(match, p, { forAI: true, maxDist: 400 });
      if (target) {
        passBall(match, p, target, { noise: 0.055, power: 0.95 });
        return;
      }
    }
  } else if (inBox && loose) {
    // Come for a loose ball in the box, but never chase it out to the edge.
    tx = p.team === 'home'
      ? clamp(ball.x - 2, X0 + 12, X0 + 64)
      : clamp(ball.x + 2, X1 - 64, X1 - 12);
    ty = clamp(ball.y, CY - 92, CY + 92);
    speedScale = 1.08;
  } else {
    // Stay on the line between the ball and the centre of the goal, just off
    // the goal line (a little further out when an opponent is in the box),
    // so the near post is covered without smothering every close shot.
    const depth = inBox && oppHas ? 31 : 26;
    tx = ownX + dir * depth;
    const lineDist = Math.abs(ball.x - ownX) || 1;
    const t = Math.min(0.95, depth / lineDist);
    const lineY = ball.y + (CY - ball.y) * t;
    ty = CY + clamp(lineY - CY, -36, 36);
  }

  steerToward(match, p, tx, ty, speedScale, dt);
  if (Math.hypot(p.vx, p.vy) < 14) {
    turnToward(p, Math.atan2(ball.y - p.y, ball.x - p.x), dt, 9);
  }
}

function aiPlayer(match, p, ctx, dt) {
  const ball = match.ball;

  if (p.gk) {
    updateGoalkeeper(match, p, dt);
    return;
  }
  if (ctx.owner === p) {
    aiWithBall(match, p, dt);
    return;
  }

  let tx;
  let ty;
  let speedScale = 0.9;

  if (ctx.ownerTeam === p.team) {
    // Our team has the ball (or a pass is on its way to us).
    if (ctx.passing && ball.passTargetId === p.id) {
      tx = clamp(ball.x + ball.vx * 0.2, X0 + 8, X1 - 8);
      ty = clamp(ball.y + ball.vy * 0.2, Y0 + 8, Y1 - 8);
      speedScale = 1.04;
    } else {
      const t = formationTarget(match, p, ctx.ownerTeam);
      tx = t.x;
      ty = t.y;
      speedScale = 0.9;
    }
  } else if (ctx.ownerTeam === null) {
    // Loose ball: closest player chases hard; the next one joins if nearby.
    const chase = ctx.chase[p.team];
    if (chase[0] && chase[0].id === p.id) {
      tx = clamp(ball.x + ball.vx * 0.16, X0 + 6, X1 - 6);
      ty = clamp(ball.y + ball.vy * 0.16, Y0 + 6, Y1 - 6);
      speedScale = 1.12;
    } else if (chase[1] && chase[1].id === p.id && dist(p.x, p.y, ball.x, ball.y) < 160) {
      tx = clamp(ball.x + ball.vx * 0.12, X0 + 6, X1 - 6);
      ty = clamp(ball.y + ball.vy * 0.12, Y0 + 6, Y1 - 6);
      speedScale = 1.02;
    } else {
      const t = formationTarget(match, p, null);
      tx = t.x;
      ty = t.y;
    }
  } else {
    // Opponents have the ball (or their pass is in flight).
    const presser = ctx.presser[p.team];
    if (presser && presser.id === p.id) {
      tx = clamp(ball.x + ball.vx * 0.14, X0 + 4, X1 - 4);
      ty = clamp(ball.y + ball.vy * 0.14, Y0 + 4, Y1 - 4);
      speedScale = 1.08;
      const owner = ctx.owner;
      if (
        owner
        && !owner.gk
        && owner.team !== p.team
        && !ctx.passing
        && p.tackleCooldown <= 0
        && dist(p.x, p.y, ball.x, ball.y) < 21
        && match.rng() < 3.0 * dt
      ) {
        tryTackle(match, p, ball.x - p.x, ball.y - p.y, false);
        return;
      }
    } else {
      // Second-closest defender covers the shooting lane goal-side of the ball.
      const cover = ctx.chase[p.team][1];
      const t = formationTarget(match, p, ctx.ownerTeam);
      let handled = false;
      if (cover && cover.id === p.id && dist(p.x, p.y, ball.x, ball.y) < 210) {
        const ownX = ownGoalXFor(p.team);
        const dx = ownX - ball.x;
        const dy = CY - ball.y;
        const dl = Math.hypot(dx, dy) || 1;
        tx = clamp(ball.x + (dx / dl) * 46, X0 + 8, X1 - 8);
        ty = clamp(ball.y + (dy / dl) * 46, Y0 + 8, Y1 - 8);
        speedScale = 1.0;
        handled = true;
      }
      // Back four and holding midfielder mark the nearest opponent in their zone,
      // staying goal-side.
      if (!handled && (p.role === 'RB' || p.role === 'CB' || p.role === 'LB' || p.role === 'CDM')) {
        let mark = null;
        let md = Infinity;
        for (const o of match.players) {
          if (o.team === p.team || o.gk) continue;
          if (ctx.owner && o.id === ctx.owner.id) continue;
          const d = dist(t.x, t.y, o.x, o.y);
          if (d < 130 && d < md) {
            md = d;
            mark = o;
          }
        }
        if (mark) {
          const ownX = ownGoalXFor(p.team);
          const dx = ownX - mark.x;
          const dy = CY - mark.y;
          const dl = Math.hypot(dx, dy) || 1;
          tx = clamp(mark.x + (dx / dl) * 22, X0 + 6, X1 - 6);
          ty = clamp(mark.y + (dy / dl) * 22, Y0 + 6, Y1 - 6);
          speedScale = 0.95;
          handled = true;
        }
      }
      if (!handled) {
        tx = t.x;
        ty = t.y;
        speedScale = 0.92;
      }
    }
  }

  steerToward(match, p, tx, ty, speedScale, dt);
}

function separatePlayers(match) {
  const list = match.players;
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (a.lungeTimer > 0 || b.lungeTimer > 0) continue;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      if (d >= 15) continue;
      if (d < 0.01) {
        dx = a.id < b.id ? 0.5 : -0.5;
        dy = 0.3;
        d = 0.58;
      }
      const push = (15 - d) * 0.5;
      const ux = dx / d;
      const uy = dy / d;
      a.x -= ux * push;
      a.y -= uy * push;
      b.x += ux * push;
      b.y += uy * push;
      clampPlayer(match, a);
      clampPlayer(match, b);
    }
  }
}

function updateAllPlayers(match, dt, input, input2) {
  const ball = match.ball;
  const owner = ball.owner;
  const passing = !owner && Boolean(ball.passTeam) && ball.passTimer > 0;
  const ownerTeam = owner ? owner.team : passing ? ball.passTeam : null;
  const chase = {
    home: sortedOutfieldByBall(match, 'home'),
    away: sortedOutfieldByBall(match, 'away'),
  };
  const ctx = {
    owner,
    ownerTeam,
    passing,
    chase,
    presser: { home: chase.home[0], away: chase.away[0] },
  };

  for (const p of match.players) {
    if (p.lungeTimer > 0) {
      resolveLunge(match, p, dt);
      continue;
    }
    if (p.stun > 0) {
      accelerate(p, 0, 0, MATCH.aiAccel, dt);
      moveWithVelocity(match, p, dt);
      continue;
    }
    if (p.gk) {
      updateGoalkeeper(match, p, dt);
      continue;
    }
    const isHomeUser = !match.autoPilot && match.userId === p.id;
    const isAwayUser = match.awayManual && match.userId2 === p.id;
    if (isHomeUser) updateUserPlayer(match, p, input, dt);
    else if (isAwayUser) updateUserPlayer(match, p, input2, dt);
    else aiPlayer(match, p, ctx, dt);
  }

  separatePlayers(match);
}

// ---------------------------------------------------------------------------
// Ball physics, loose balls, saves and interceptions
// ---------------------------------------------------------------------------

function integrateBall(match, dt) {
  const ball = match.ball;
  if (ball.owner) {
    const p = ball.owner;
    // A dribble burst knocks the ball a little further ahead.
    const offset = MATCH.dribbleOffset + (p.dribbleTimer > 0 ? 4.4 : 0);
    const tx = p.x + Math.cos(p.facing) * offset;
    const ty = p.y + Math.sin(p.facing) * offset;
    const k = 1 - Math.exp(-26 * dt);
    ball.x += (tx - ball.x) * k;
    ball.y += (ty - ball.y) * k;
    ball.vx = p.vx;
    ball.vy = p.vy;
    ball.rot += Math.hypot(p.vx, p.vy) * dt * 0.045;
    return;
  }

  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const f = Math.exp(-MATCH.ballFriction * dt);
  ball.vx *= f;
  ball.vy *= f;
  if (Math.hypot(ball.vx, ball.vy) < 5) {
    ball.vx = 0;
    ball.vy = 0;
  }
  ball.rot += Math.hypot(ball.vx, ball.vy) * dt * 0.03;
  if (ball.shot) ball.shot.age += dt;
}

function resolveLooseBall(match, prevX, prevY) {
  const ball = match.ball;
  if (ball.owner) return;
  const speed = Math.hypot(ball.vx, ball.vy);
  const candidates = [];
  for (const p of match.players) {
    if (p.captureCooldown > 0 || p.stun > 0 || p.recover > 0.3) continue;
    const d = pointSegmentDist(p.x, p.y, prevX, prevY, ball.x, ball.y);
    candidates.push({ p, d });
  }
  candidates.sort((a, b) => a.d - b.d);

  for (const { p, d } of candidates) {
    const gk = p.gk;
    const ownBox = gk && (p.team === 'home'
      ? ball.x < X0 + 110 && Math.abs(ball.y - CY) < 126
      : ball.x > X1 - 110 && Math.abs(ball.y - CY) < 126);
    const rad = gk && ownBox ? MATCH.gkCaptureR : gk ? 10 : MATCH.captureR;
    if (d > rad) continue;
    if (ball.passTeam === p.team && ball.passTimer > 0 && p.id !== ball.passTargetId) continue;

    const isShotAtGoal = Boolean(ball.shot) && ball.shot.team !== p.team;

    // Goalkeeper save inside his own box.
    if (gk && ownBox && isShotAtGoal) {
      match.stats.saves[p.team] += 1;
      ball.shot = null;
      ball.lastTouchTeam = p.team;
      ball.lastTouchPlayer = p.id;
      if (match.rng() < 0.8) {
        ball.x = p.x;
        ball.y = p.y;
        takePossession(match, p);
      } else {
        const outDir = p.team === 'home' ? 1 : -1;
        ball.x = p.x + outDir * 10;
        ball.y = p.y + (match.rng() - 0.5) * 8;
        ball.vx = outDir * (190 + match.rng() * 150);
        ball.vy = (match.rng() * 2 - 1) * 230;
        ball.passTeam = null;
        ball.passTargetId = null;
        ball.passTimer = 0;
        p.captureCooldown = 0.28;
      }
      match.events.push({ type: 'save', keeper: p.name, keeperId: p.id, team: p.team });
      return;
    }

    // Outfield block of a powerful shot: deflected rather than controlled.
    if (!gk && isShotAtGoal && speed > 430) {
      ball.vx = ball.vx * (0.25 + match.rng() * 0.2) + (match.rng() - 0.5) * 130;
      ball.vy = ball.vy * (0.25 + match.rng() * 0.2) + (match.rng() - 0.5) * 130;
      ball.shot = null;
      ball.passTeam = null;
      ball.passTargetId = null;
      ball.passTimer = 0;
      ball.lastTouchTeam = p.team;
      ball.lastTouchPlayer = p.id;
      p.captureCooldown = 0.3;
      return;
    }

    // Too fast for a clean touch (outfield players only).
    if (!(gk && ownBox) && speed > 650) {
      const nx = ball.x - p.x;
      const ny = ball.y - p.y;
      const nl = Math.hypot(nx, ny) || 1;
      ball.vx = ball.vx * 0.35 + (nx / nl) * 55 + (match.rng() - 0.5) * 70;
      ball.vy = ball.vy * 0.35 + (ny / nl) * 55 + (match.rng() - 0.5) * 70;
      ball.shot = null;
      ball.passTeam = null;
      ball.passTargetId = null;
      ball.passTimer = 0;
      ball.lastTouchTeam = p.team;
      ball.lastTouchPlayer = p.id;
      p.captureCooldown = 0.26;
      return;
    }

    takePossession(match, p);
    return;
  }
}

// ---------------------------------------------------------------------------
// User actions
// ---------------------------------------------------------------------------

// Where a user shot is aimed. Holding up/down picks that corner explicitly;
// otherwise the shot is placed at the far post — away from the goalkeeper
// (previously the default aim pointed at the near post, straight at the
// keeper, which made central shots almost impossible to score).
export function pickUserShotAim(match, user, input = {}) {
  const moveY = input.moveY || 0;
  if (moveY < -0.35) return CY - 31; // explicit top corner
  if (moveY > 0.35) return CY + 31; // explicit bottom corner

  const gk = match.players.find((o) => o.team !== user.team && o.gk);
  let dir;
  if (gk && gk.y > CY + 2.5) dir = -1; // keeper is low -> shoot high
  else if (gk && gk.y < CY - 2.5) dir = 1; // keeper is high -> shoot low
  else dir = user.y >= CY ? -1 : 1; // keeper central -> far post from the shooter's side
  return CY + dir * 31;
}

// Input-driven actions for one human team: switch, pass (P / U), dribble
// (D / H), charged shot (Space / Enter) or lunge tackle when defending.
function handleTeamActions(match, team, input, flags, dt) {
  const ball = match.ball;
  const k = controlKeys(team);
  const currentUser = () => (team === 'home' ? getUserPlayer(match) : getUser2Player(match));
  let user = currentUser();
  if (!user) {
    match[k.charge] = 0;
    match[k.held] = input.shootHeld;
    return;
  }

  if (flags.switchPressed) {
    if (!(ball.owner && ball.owner.team === team)) switchTeamControl(match, team);
    user = currentUser();
  }

  let justPassed = false;
  if (flags.passPressed) {
    if (ball.owner === user) {
      const target = pickPassTarget(match, user, {
        dir: { x: input.moveX, y: input.moveY },
        dirWeight: 170,
      });
      if (target) passBall(match, user, target, { noise: 0.04 });
      match[k.charge] = 0;
      justPassed = true;
    } else {
      switchTeamControl(match, team);
    }
    user = currentUser();
  }

  // Dribble burst (D for P1 / H for P2): only while this player has the ball.
  if (flags.dribblePressed && user && ball.owner === user) {
    tryDribble(match, user, input);
  }

  const owns = Boolean(user) && ball.owner === user;
  if (owns) {
    if (input.shootHeld) {
      match[k.charge] = Math.min(1, match[k.charge] + dt / MATCH.shotChargeTime);
    } else if (match[k.held] || match[k.charge] > 0) {
      const gx = goalXFor(user.team);
      const pressure = nearestOpponent(match, user).d < 26 ? 1 : 0;
      const dGoal = dist(user.x, user.y, gx, CY);
      shootBall(match, user, {
        aimY: pickUserShotAim(match, user, input),
        power: 0.5 + 0.5 * clamp01(match[k.charge]),
        accuracy: 0.028 + pressure * 0.03 + dGoal * 0.00007,
      });
      match[k.charge] = 0;
    }
    match[k.held] = input.shootHeld;
    return;
  }

  match[k.charge] = 0;
  const teamOwnsBall = ball.owner && ball.owner.team === team;
  if (input.shootHeld && !match[k.held] && user && !justPassed && !teamOwnsBall) {
    const dx = ball.x - user.x;
    const dy = ball.y - user.y;
    const dd = Math.hypot(dx, dy) || 1;
    let dirX = dx / dd;
    let dirY = dy / dd;
    const mv = Math.hypot(input.moveX, input.moveY);
    if (mv > 0.3) {
      dirX = input.moveX / mv;
      dirY = input.moveY / mv;
    }
    tryTackle(match, user, dirX, dirY, true);
  }
  match[k.held] = input.shootHeld;
}

// ---------------------------------------------------------------------------
// State helpers
// ---------------------------------------------------------------------------

function tickTimers(match, dt) {
  for (const p of match.players) {
    if (p.captureCooldown > 0) p.captureCooldown = Math.max(0, p.captureCooldown - dt);
    if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
    if (p.kickCooldown > 0) p.kickCooldown = Math.max(0, p.kickCooldown - dt);
    if (p.stun > 0) p.stun = Math.max(0, p.stun - dt);
    if (p.recover > 0) p.recover = Math.max(0, p.recover - dt);
    if (p.dribbleTimer > 0) p.dribbleTimer = Math.max(0, p.dribbleTimer - dt);
    if (p.dribbleCooldown > 0) p.dribbleCooldown = Math.max(0, p.dribbleCooldown - dt);
    if (p.aiShootCooldown > 0) p.aiShootCooldown = Math.max(0, p.aiShootCooldown - dt);
    if (!isHumanControlledPlayer(match, p)) {
      p.stamina = Math.min(100, p.stamina + MATCH.staminaRegen * dt * 0.8);
    }
  }
  if (match.ball.passTimer > 0) match.ball.passTimer = Math.max(0, match.ball.passTimer - dt);
  if (match.userSwitchLock > 0) match.userSwitchLock = Math.max(0, match.userSwitchLock - dt);
  if (match.userSwitchLock2 > 0) match.userSwitchLock2 = Math.max(0, match.userSwitchLock2 - dt);
  for (const s of SIDES) {
    if (match.teamShootCooldown[s] > 0) match.teamShootCooldown[s] = Math.max(0, match.teamShootCooldown[s] - dt);
  }
}

function steerAllToShape(match, possTeam, dt, speedScale) {
  for (const p of match.players) {
    if (p.gk) {
      updateGoalkeeper(match, p, dt);
      continue;
    }
    const t = formationTarget(match, p, possTeam);
    steerToward(match, p, t.x, t.y, speedScale, dt);
  }
  separatePlayers(match);
}

function celebrate(match, dt) {
  const scoring = match.lastGoalTeam;
  const scorer = playerById(match, match.lastScorerId);
  for (const p of match.players) {
    if (p.gk) {
      updateGoalkeeper(match, p, dt);
      continue;
    }
    if (scoring && p.team === scoring) {
      if (p.id === match.lastScorerId) {
        const tx = p.team === 'home' ? X1 - 115 : X0 + 115;
        const ty = Y0 + 48;
        steerToward(match, p, tx, ty, 1.05, dt);
      } else {
        steerToward(match, p, scorer ? scorer.x : CX, scorer ? scorer.y : CY, 1.0, dt);
      }
    } else {
      const t = formationTarget(match, p, null);
      steerToward(match, p, t.x, t.y, 0.6, dt);
    }
  }
  separatePlayers(match);
}

// ---------------------------------------------------------------------------
// Main step
// ---------------------------------------------------------------------------

const IDLE_INPUT = {
  moveX: 0,
  moveY: 0,
  sprint: false,
  shootHeld: false,
  passPressed: false,
  switchPressed: false,
  dribblePressed: false,
};

function updatePassHintsFor(match, team, input) {
  const k = controlKeys(team);
  const user = team === 'home' ? getUserPlayer(match) : getUser2Player(match);
  const ball = match.ball;
  if (!user || ball.owner !== user) {
    match[k.hints] = null;
    return;
  }
  const { best, options } = getPassOptions(match, user, {
    dir: { x: input.moveX, y: input.moveY },
    dirWeight: 170,
  });
  match[k.hints] = {
    bestId: best ? best.id : null,
    options: options.map((o) => ({ id: o.player.id, reachable: o.reachable, blocked: o.blocked })),
  };
}

function takeInputFlags(input) {
  const flags = {
    passPressed: Boolean(input.passPressed),
    switchPressed: Boolean(input.switchPressed),
    dribblePressed: Boolean(input.dribblePressed),
  };
  input.passPressed = false;
  input.switchPressed = false;
  input.dribblePressed = false;
  return flags;
}

function parkCharges(match, input, inputB) {
  match.shotCharge = 0;
  match.shotHeldPrev = input.shootHeld;
  match.shotCharge2 = 0;
  match.shotHeldPrev2 = inputB.shootHeld;
}

// `input2` drives Player 2 (away / Bavaria Munich) while match.awayManual is
// true. Existing callers that only pass `input` keep the single-player
// behaviour (Player 1 home vs AI away).
export function stepMatch(match, dt, input, input2 = null) {
  const inputB = input2 || IDLE_INPUT;
  const flags = takeInputFlags(input);
  const flagsB = takeInputFlags(inputB);
  match.passHints = null;
  match.passHints2 = null;

  // Allow up to 0.08 s so High pace (1.35x) keeps its boost even if a slow
  // device renders below 60 fps (0.05 s frame cap * 1.35 = 0.0675 s).
  dt = Math.min(Math.max(dt, 0), 0.08);
  if (dt <= 0) return;

  match.time += dt;
  tickTimers(match, dt);

  if (match.state === 'fulltime') {
    parkCharges(match, input, inputB);
    return;
  }

  if (match.state === 'kickoff') {
    match.stateTimer -= dt;
    if (match.stateTimer <= 0) {
      const taker = match.players.find((p) => p.team === match.kickoffTeam && p.role === 'ST');
      if (taker) takePossession(match, taker);
      match.state = 'play';
      updateUserControl(match, true);
    }
    parkCharges(match, input, inputB);
    return;
  }

  if (match.state === 'goal') {
    const ball = match.ball;
    match.stateTimer -= dt;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const f = Math.exp(-2.4 * dt);
    ball.vx *= f;
    ball.vy *= f;
    celebrate(match, dt);
    if (match.stateTimer <= 0) startKickoff(match, other(match.lastGoalTeam));
    parkCharges(match, input, inputB);
    return;
  }

  if (match.state === 'halftime') {
    match.stateTimer -= dt;
    steerAllToShape(match, null, dt, 0.6);
    if (match.stateTimer <= 0) {
      match.half = 2;
      startKickoff(match, 'away', { silent: true });
      match.events.push({ type: 'secondHalf' });
    }
    parkCharges(match, input, inputB);
    return;
  }

  if (match.state === 'restart') {
    updateRestart(match, dt);
    match.shotHeldPrev = input.shootHeld;
    match.shotHeldPrev2 = inputB.shootHeld;
    return;
  }

  // ---- state === 'play' ----
  match.clock = Math.min(MATCH.halfSeconds * 2, match.clock + dt * MATCH.clockRate);

  if (match.half === 1 && match.clock >= MATCH.halfSeconds) {
    match.clock = MATCH.halfSeconds;
    match.state = 'halftime';
    match.stateTimer = MATCH.halftimePause;
    const ball = match.ball;
    ball.x = CX;
    ball.y = CY;
    ball.vx = 0;
    ball.vy = 0;
    ball.owner = null;
    ball.passTeam = null;
    ball.passTargetId = null;
    ball.passTimer = 0;
    ball.shot = null;
    parkCharges(match, input, inputB);
    match.events.push({ type: 'halftime', score: { ...match.score } });
    return;
  }
  if (match.half === 2 && match.clock >= MATCH.halfSeconds * 2) {
    match.clock = MATCH.halfSeconds * 2;
    match.state = 'fulltime';
    const ball = match.ball;
    ball.owner = null;
    ball.vx *= 0.2;
    ball.vy *= 0.2;
    ball.passTeam = null;
    ball.passTargetId = null;
    ball.passTimer = 0;
    ball.shot = null;
    parkCharges(match, input, inputB);
    match.events.push({ type: 'fulltime', score: { ...match.score } });
    return;
  }

  if (!match.autoPilot) handleTeamActions(match, 'home', input, flags, dt);
  if (match.awayManual) handleTeamActions(match, 'away', inputB, flagsB, dt);
  updateAllPlayers(match, dt, input, inputB);

  const prevX = match.ball.x;
  const prevY = match.ball.y;
  integrateBall(match, dt);
  handleOutOfPlay(match);
  if (match.state !== 'play') {
    match.shotHeldPrev = input.shootHeld;
    match.shotHeldPrev2 = inputB.shootHeld;
    return;
  }
  resolveLooseBall(match, prevX, prevY);
  updateUserControl(match);
  updatePassHintsFor(match, 'home', input);
  if (match.awayManual) updatePassHintsFor(match, 'away', inputB);
  else match.passHints2 = null;
  match.shotHeldPrev = input.shootHeld;
  match.shotHeldPrev2 = inputB.shootHeld;
}
