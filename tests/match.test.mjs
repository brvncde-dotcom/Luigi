import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MATCH,
  createMatch,
  stepMatch,
  createEmptyInput,
  getUserPlayer,
  playerById,
  formatClock,
  phaseLabel,
  pickPassTarget,
  pickUserShotAim,
  shootBall,
  tryTackle,
} from '../src/match.js';

const DT = 1 / 60;

function run(match, input, seconds) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) stepMatch(match, DT, input);
}

function drain(match) {
  return match.events.splice(0);
}

function assertFinite(match) {
  for (const p of match.players) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.vx) && Number.isFinite(p.vy), `${p.name} finite`);
  }
  assert.ok(Number.isFinite(match.ball.x) && Number.isFinite(match.ball.y), 'ball finite');
}

// A controlled shooting scenario: Baercelona striker clean through on goal,
// everyone else parked out of the way, keeper on his line.
function shotScenario({ fromX = 1040, fromY = 488, gkY = 488, seed = 42 } = {}) {
  const m = createMatch({ seed });
  const input = createEmptyInput();
  run(m, input, 1.4); // kickoff delay
  const striker = getUserPlayer(m);
  striker.x = fromX;
  striker.y = fromY;
  striker.vx = 0;
  striker.vy = 0;
  striker.facing = 0;
  m.ball.x = fromX + 11;
  m.ball.y = fromY;
  let k = 0;
  for (const p of m.players) {
    p.captureCooldown = 0;
    p.tackleCooldown = 5;
    p.recover = 0;
    if (p.team === 'away' && !p.gk) {
      p.x = 640 + (k % 5) * 20;
      p.y = 300 + k * 22;
      p.vx = 0;
      p.vy = 0;
      k++;
    } else if (p.team === 'home' && !p.gk && p.id !== striker.id) {
      p.x = 560 + p.idx * 8;
      p.y = 320 + p.idx * 22;
      p.vx = 0;
      p.vy = 0;
    }
  }
  const gk = m.players.find((p) => p.team === 'away' && p.gk);
  gk.x = 1122;
  gk.y = gkY;
  gk.vx = 0;
  gk.vy = 0;
  return { m, input, striker, gk };
}

test('createMatch builds 11 v 11 with correct squads and formations', () => {
  const m = createMatch({ seed: 1 });
  assert.equal(m.players.length, 22);
  const home = m.players.filter((p) => p.team === 'home');
  const away = m.players.filter((p) => p.team === 'away');
  assert.equal(home.length, 11);
  assert.equal(away.length, 11);
  assert.equal(home.filter((p) => p.gk).length, 1);
  assert.equal(away.filter((p) => p.gk).length, 1);
  assert.equal(home.find((p) => p.gk).name, 'Luigi');
  assert.equal(away.find((p) => p.gk).name, 'Manuel Berg');
  assert.equal(home.find((p) => p.role === 'ST').name, 'Dario Montes');
  assert.equal(away.find((p) => p.role === 'ST').name, 'Niklas Strom');
  assert.deepEqual(m.score, { home: 0, away: 0 });
  assert.equal(m.clock, 0);
  assert.equal(m.state, 'kickoff');
  assert.equal(m.userId, home.find((p) => p.role === 'ST').id);

  // Everyone starts in their own half.
  for (const p of m.players) {
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
    if (p.team === 'home') assert.ok(p.x < MATCH.cx, `${p.name} in home half`);
    else assert.ok(p.x > MATCH.cx, `${p.name} in away half`);
  }
  assertFinite(m);
});

test('kickoff gives the ball to the kicking team striker; clock then runs', () => {
  const m = createMatch({ seed: 2 });
  const input = createEmptyInput();
  run(m, input, MATCH.kickoffDelay + 0.1);
  assert.equal(m.state, 'play');
  const user = getUserPlayer(m);
  assert.equal(user.name, 'Dario Montes');
  assert.equal(m.ball.owner, user);
  assert.equal(phaseLabel(m), '1ST HALF');
  assert.ok(m.clock > 0);
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(2700), '45:00');
  assert.equal(formatClock(5400), '90:00');
});

test('move + sprint: player advances, stamina drains, then recovers', () => {
  const m = createMatch({ seed: 3 });
  const input = createEmptyInput();
  run(m, input, 1.4);
  const user = getUserPlayer(m);
  const x0 = user.x;
  input.moveX = 1;
  input.sprint = true;
  run(m, input, 1.0);
  assert.ok(user.x > x0 + 100, `sprinted forward (dx=${(user.x - x0).toFixed(1)})`);
  assert.ok(user.stamina < 90, `stamina drained (${user.stamina.toFixed(1)})`);
  const drained = user.stamina;
  input.sprint = false;
  input.moveX = 0;
  run(m, input, 1.0);
  assert.ok(user.stamina > drained, 'stamina recovers when not sprinting');
  assertFinite(m);
});

test('passing: pass leaves the foot, receiver is selected, teammate collects', () => {
  const m = createMatch({ seed: 4 });
  const input = createEmptyInput();
  run(m, input, 1.4);
  const user = getUserPlayer(m);
  // Put two teammates in clear space ahead with no opponents nearby.
  const mates = m.players.filter((p) => p.team === 'home' && !p.gk && p.id !== user.id);
  const receiver = mates[0];
  for (const p of m.players) {
    if (p.team === 'away') {
      p.x = 1100 + (p.id % 5) * 8;
      p.y = 600 + (p.id % 6) * 12;
      p.vx = 0;
      p.vy = 0;
    }
  }
  for (const q of mates) {
    q.x = 620 + q.idx * 10;
    q.y = 600 + q.idx * 10;
    q.vx = 0;
    q.vy = 0;
  }
  receiver.x = user.x + 90;
  receiver.y = user.y + 10;
  receiver.vx = 0;
  receiver.vy = 0;
  const target = pickPassTarget(m, user, { dir: { x: 1, y: 0.1 } });
  assert.equal(target.id, receiver.id, 'direction-weighted pass picks the teammate ahead');
  pressPass(input);
  stepMatch(m, DT, input);
  assert.equal(m.stats.passes.home, 1);
  assert.equal(m.ball.owner, null);
  assert.ok(m.ball.vx > 150, 'ball travels forward');
  assert.equal(m.userId, receiver.id, 'control switches to the receiver');

  run(m, input, 1.2);
  assert.equal(m.ball.owner, receiver, 'receiver collects the pass');
  assert.equal(getUserPlayer(m), receiver);
  assertFinite(m);
});

function pressPass(input) {
  input.passPressed = true;
}

test('shooting: charged top-corner shot beats the keeper and scores', () => {
  const { m, input } = shotScenario({ fromX: 1040, fromY: 488, seed: 42 });
  input.shootHeld = true;
  run(m, input, 40 * DT);
  assert.ok(m.shotCharge > 0.5, 'shot charge builds while Space is held');
  input.moveY = -1;
  input.shootHeld = false;
  stepMatch(m, DT, input);
  input.moveY = 0;
  assert.equal(m.stats.shots.home, 1);
  run(m, input, 1.6);
  const events = drain(m);
  const goal = events.find((e) => e.type === 'goal');
  assert.ok(goal, 'goal event fired');
  assert.equal(goal.team, 'home');
  assert.equal(goal.scorerName, 'Dario Montes');
  assert.equal(goal.scorerNumber, 9);
  assert.ok(goal.minute >= 1 && goal.minute <= 90);
  assert.deepEqual(m.score, { home: 1, away: 0 });

  // After the celebration pause the conceding team kicks off. Step until play
  // resumes, then check that Bavaria Munich's striker has the ball.
  let guard = 0;
  while (m.state !== 'play' && guard++ < 60 * 10) stepMatch(m, DT, input);
  assert.equal(m.state, 'play');
  assert.equal(m.kickoffTeam, 'away');
  const awayStriker = m.players.find((p) => p.team === 'away' && p.role === 'ST');
  assert.equal(m.ball.owner.id, awayStriker.id, 'Bavaria Munich restart with the ball');
  assert.deepEqual(m.score, { home: 1, away: 0 }, 'score persists after the restart');
});

test('user shot aim: default aims at the far post away from the keeper', () => {
  const m = createMatch({ seed: 1 });
  const u = getUserPlayer(m);
  const gk = m.players.find((p) => p.team === 'away' && p.gk);
  const CY = MATCH.cy;

  // Keeper low -> shoot high; keeper high -> shoot low.
  gk.y = CY + 12;
  assert.ok(pickUserShotAim(m, u, {}) < CY - 25, 'keeper low -> top corner');
  gk.y = CY - 12;
  assert.ok(pickUserShotAim(m, u, {}) > CY + 25, 'keeper high -> bottom corner');

  // Keeper central -> far post from the shooter's side.
  gk.y = CY;
  u.y = CY - 20;
  assert.ok(pickUserShotAim(m, u, {}) > CY + 25, 'shooter high + keeper central -> low corner');
  u.y = CY + 20;
  assert.ok(pickUserShotAim(m, u, {}) < CY - 25, 'shooter low + keeper central -> high corner');
  u.y = CY;
  assert.ok(Math.abs(pickUserShotAim(m, u, {}) - CY) > 25, 'central shooter never aims at the keeper');

  // Explicit up/down always wins.
  gk.y = CY + 15;
  assert.ok(pickUserShotAim(m, u, { moveY: -1 }) < CY - 25);
  gk.y = CY - 15;
  assert.ok(pickUserShotAim(m, u, { moveY: 1 }) > CY + 25);
});

test('bug regression: default (no aim input) shots can beat the keeper', () => {
  // Before the fix, a central shooter with no up/down aim hit the near post
  // (straight at the keeper): 0 goals in 40 identical trials. With far-post
  // aim the same shot converts regularly.
  const outcomes = { goal: 0, save: 0, other: 0 };
  for (let seed = 1; seed <= 20; seed++) {
    const m = createMatch({ seed });
    const input = createEmptyInput();
    run(m, input, 1.4);
    const u = getUserPlayer(m);
    const gk = m.players.find((p) => p.team === 'away' && p.gk);
    let k = 0;
    for (const p of m.players) {
      p.captureCooldown = 0;
      p.tackleCooldown = 5;
      p.recover = 0;
      if (p.team === 'away' && !p.gk) {
        p.x = 640 + (k % 5) * 20;
        p.y = 300 + k * 22;
        p.vx = 0;
        p.vy = 0;
        k++;
      } else if (p.team === 'home' && !p.gk && p.id !== u.id) {
        p.x = 560 + p.idx * 8;
        p.y = 320 + p.idx * 22;
        p.vx = 0;
        p.vy = 0;
      }
    }
    gk.x = 1122;
    gk.y = MATCH.cy;
    gk.vx = 0;
    gk.vy = 0;
    u.x = 1000;
    u.y = MATCH.cy;
    u.vx = 0;
    u.vy = 0;
    u.facing = 0;
    m.ball.owner = u;
    m.ball.x = 1011;
    m.ball.y = MATCH.cy;
    m.ball.vx = 0;
    m.ball.vy = 0;
    m.teamShootCooldown.home = 0;
    m.teamShootCooldown.away = 0;
    m.userSwitchLock = 3;
    m.events.length = 0;
    run(m, input, 0.4); // keeper and striker settle; no movement keys held

    input.shootHeld = true;
    run(m, input, 0.4);
    input.shootHeld = false;
    stepMatch(m, DT, input);

    let outcome = null;
    for (let i = 0; i < 140 && !outcome; i++) {
      stepMatch(m, DT, input);
      for (const e of m.events.splice(0)) {
        if (e.type === 'goal' || e.type === 'save') outcome = e.type;
      }
    }
    if (outcome === 'goal') outcomes.goal++;
    else if (outcome === 'save') outcomes.save++;
    else outcomes.other++;
  }
  assert.ok(outcomes.goal >= 5, `default shots score regularly (got ${JSON.stringify(outcomes)})`);
  assert.ok(outcomes.save >= 1, `keeper still saves some shots (got ${JSON.stringify(outcomes)})`);
  assert.ok(outcomes.goal + outcomes.save >= 15, `most shots are on target (got ${JSON.stringify(outcomes)})`);
});

test('goalkeeper: a straight central shot is saved and recorded', () => {
  const { m, input, striker } = shotScenario({ fromX: 1000, fromY: 488, seed: 42 });
  // Default user shots now aim for a corner, so aim this one explicitly at
  // the keeper (centre of the goal) to exercise the save path.
  m.teamShootCooldown.home = 0;
  shootBall(m, striker, { aimY: MATCH.cy, power: 0.8, accuracy: 0 });
  run(m, input, 1.2);
  const events = drain(m);
  const save = events.find((e) => e.type === 'save');
  assert.ok(save, 'save event fired');
  assert.equal(save.keeper, 'Manuel Berg');
  assert.equal(m.stats.saves.away, 1);
  assert.equal(m.score.home, 0);
  assert.ok(m.stats.shots.home >= 1);
  assertFinite(m);
});

test('tackling: a lunge can knock the ball off an opponent', () => {
  const m = createMatch({ seed: 5 });
  const input = createEmptyInput();
  run(m, input, 1.4);
  const user = getUserPlayer(m);
  // Give the ball to an away player right next to the user.
  const carrier = m.players.find((p) => p.team === 'away' && p.role === 'CAM');
  m.ball.x = user.x + 22;
  m.ball.y = user.y;
  m.ball.owner = carrier;
  carrier.x = user.x + 12;
  carrier.y = user.y;
  carrier.vx = 0;
  carrier.vy = 0;
  carrier.stun = 0.6; // hold him still for the test
  m.rng = () => 0.01; // force the tackle roll
  const before = m.stats.tackles.home;
  tryTackle(m, user, 1, 0, true);
  stepMatch(m, DT, input);
  assert.equal(m.stats.tackles.home, before + 1, 'tackle counted');
  assert.notEqual(m.ball.owner, carrier, 'ball won from the opponent');
  assert.ok(m.ball.owner === null || m.ball.owner === user, 'ball is loose or with the tackler');
  assert.equal(m.ball.lastTouchTeam, 'home');
  assertFinite(m);
});

test('switch player: Q cycles control when defending', () => {
  const m = createMatch({ seed: 6 });
  const input = createEmptyInput();
  run(m, input, 1.4);
  // Give the ball to the away keeper so the user does not own it.
  const awayGk = m.players.find((p) => p.team === 'away' && p.gk);
  m.ball.owner = awayGk;
  m.ball.passTeam = null;
  m.ball.passTimer = 0;
  stepMatch(m, DT, input);
  const first = getUserPlayer(m);
  input.switchPressed = true;
  stepMatch(m, DT, input);
  const second = getUserPlayer(m);
  assert.notEqual(second.id, first.id, 'control switched to another outfield player');
  assert.equal(second.gk, false);
});

test('full match AI vs AI reaches 90:00 with a coherent scoreline', () => {
  const m = createMatch({ autoPilot: true, seed: 123 });
  const input = createEmptyInput();
  const events = [];
  let steps = 0;
  while (m.state !== 'fulltime' && steps < 60 * 600) {
    stepMatch(m, DT, input);
    for (const e of m.events.splice(0)) events.push(e);
    steps++;
    if (steps % 97 === 0) assertFinite(m);
  }
  assert.equal(m.state, 'fulltime');
  assert.equal(m.clock, 5400);
  assert.equal(formatClock(m.clock), '90:00');
  assert.equal(phaseLabel(m), 'FULL-TIME');
  assert.equal(m.userId, -1);
  assert.ok(m.score.home + m.score.away >= 1, 'AI teams create and score chances');
  assert.ok(m.score.home + m.score.away <= 12, 'scoreline stays plausible for a 5-minute match');
  assert.equal(m.stats.goals.home, m.score.home);
  assert.equal(m.stats.goals.away, m.score.away);
  assert.ok(m.stats.shots.home + m.stats.shots.away >= 4, 'shots were taken');
  assert.ok(m.stats.passes.home + m.stats.passes.away > 80, 'passes were completed');
  assert.equal(events.filter((e) => e.type === 'halftime').length, 1);
  assert.equal(events.filter((e) => e.type === 'secondHalf').length, 1);
  assert.equal(events.filter((e) => e.type === 'fulltime').length, 1);
  assert.ok(events.some((e) => e.type === 'goal'), 'at least one goal event');
  assertFinite(m);

  // After full-time, stepping does nothing more.
  const clock = m.clock;
  run(m, input, 1);
  assert.equal(m.state, 'fulltime');
  assert.equal(m.clock, clock);
});

test('goals create kickoffs and restarts do not loop forever', () => {
  const m = createMatch({ autoPilot: true, seed: 42 });
  const input = createEmptyInput();
  let restartRun = 0;
  let maxRestartRun = 0;
  let goals = 0;
  for (let i = 0; i < 60 * 120 && m.state !== 'fulltime'; i++) {
    stepMatch(m, DT, input);
    for (const e of m.events.splice(0)) {
      if (e.type === 'restart') {
        restartRun++;
        maxRestartRun = Math.max(maxRestartRun, restartRun);
      } else if (e.type === 'play') {
        restartRun = 0;
      } else if (e.type === 'goal') {
        goals++;
        assert.ok(e.minute >= 1 && e.minute <= 90);
      }
    }
    assert.ok(m.stateTimer > -1e-6 || m.state === 'play' || m.state === 'fulltime', 'state timer sane');
  }
  assert.ok(maxRestartRun <= 2, `no restart loop (max run ${maxRestartRun})`);
  if (goals > 0) {
    assert.equal(m.score.home + m.score.away, goals);
  }
  assertFinite(m);
});
