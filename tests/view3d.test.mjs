import test from 'node:test';
import assert from 'node:assert/strict';

import { TEAMS, FORMATION_SLOTS, PACE_PRESETS, PACE_ORDER } from '../src/config.js';
import { createMatch } from '../src/match.js';
import {
  CAM3D,
  project3D,
  sceneToWorld,
  worldToScene,
  worldSectorU,
} from '../src/view3d.js';

test('Luigi is Bavaria Munich goalkeeper #1 (and still 11 v 11)', () => {
  const homeSquad = TEAMS.baercelona.squad;
  const awaySquad = TEAMS.bavaria.squad;
  assert.equal(homeSquad.length, 11);
  assert.equal(awaySquad.length, 11);
  assert.deepEqual(homeSquad[0], { number: 1, name: 'Lino Baerwart', position: 'GK' });
  assert.deepEqual(awaySquad[0], { number: 1, name: 'Luigi', position: 'GK' });
  assert.equal(FORMATION_SLOTS[TEAMS.baercelona.formation][0].role, 'GK');
  assert.equal(FORMATION_SLOTS[TEAMS.bavaria.formation][0].role, 'GK');
  assert.equal(homeSquad.filter((p) => p.position === 'GK').length, 1);
  assert.equal(awaySquad.filter((p) => p.position === 'GK').length, 1);

  const m = createMatch({ seed: 1 });
  const keepers = m.players.filter((p) => p.gk);
  assert.equal(keepers.length, 2);
  const luigi = keepers.find((p) => p.team === 'away');
  assert.equal(luigi.name, 'Luigi');
  assert.equal(luigi.number, 1);
  assert.equal(luigi.idx, 0);
  assert.equal(keepers.find((p) => p.team === 'home').name, 'Lino Baerwart');
  assert.equal(m.players.length, 22);
});

test('pace presets offer slow, medium and high with sensible multipliers', () => {
  assert.deepEqual(PACE_ORDER, ['slow', 'medium', 'high']);
  assert.equal(PACE_PRESETS.slow.label, 'Slow');
  assert.equal(PACE_PRESETS.medium.label, 'Medium');
  assert.equal(PACE_PRESETS.high.label, 'High');
  assert.ok(PACE_PRESETS.slow.multiplier < 1, 'slow is slower than medium');
  assert.equal(PACE_PRESETS.medium.multiplier, 1, 'medium is the baseline');
  assert.ok(PACE_PRESETS.high.multiplier > 1, 'high is faster than medium');
  assert.ok(PACE_PRESETS.slow.multiplier >= 0.5 && PACE_PRESETS.high.multiplier <= 1.5);
});

test('3D camera projects the pitch in a sane perspective trapezoid', () => {
  const c = project3D(0, 0, 0);
  assert.ok(Math.abs(c.x - CAM3D.cx) < 0.01);
  assert.ok(Math.abs(c.y - CAM3D.cy) < 0.01);
  assert.ok(c.depth > 0 && c.ppm > 0);

  const nearL = project3D(-52.5, 34, 0);
  const nearR = project3D(52.5, 34, 0);
  const farL = project3D(-52.5, -34, 0);
  const farR = project3D(52.5, -34, 0);

  // Near touchline is lower on screen and wider than the far touchline.
  assert.ok(nearL.y > farL.y + 300, 'near touchline sits well below far touchline');
  assert.ok(Math.abs(nearL.y - nearR.y) < 0.01);
  assert.ok(Math.abs(farL.y - farR.y) < 0.01);
  assert.ok(nearR.x - nearL.x > farR.x - farL.x, 'perspective widens the near side');
  assert.ok(nearL.x > 150 && nearR.x < 1450 && farL.x > 400 && farR.x < 1200);
  assert.ok(farL.y > 250 && nearL.y < 800);
  assert.ok(nearL.depth < farL.depth, 'near side is closer to camera');

  // Higher points project higher on screen.
  assert.ok(project3D(0, -34, 2.44).y < project3D(0, -34, 0).y);

  // Left goal projects left of centre, right goal right of centre.
  assert.ok(project3D(-54.5, 0, 1.2).x < 500);
  assert.ok(project3D(54.5, 0, 1.2).x > 1100);
});

test('engine pitch <-> world mapping round-trips and sectors line up', () => {
  const points = [
    [452, 266], [1148, 710], [800, 488], [620, 400], [1040, 620],
  ];
  for (const [px, py] of points) {
    const w = sceneToWorld(px, py);
    const back = worldToScene(w.x, w.y);
    assert.ok(Math.abs(back.x - px) < 1e-6, 'x round-trip');
    assert.ok(Math.abs(back.y - py) < 1e-6, 'y round-trip');
  }
  // Corners map to the world pitch corners.
  const tl = sceneToWorld(452, 266);
  assert.ok(Math.abs(tl.x + 52.5) < 1e-6 && Math.abs(tl.y + 34) < 1e-6);
  const br = sceneToWorld(1148, 710);
  assert.ok(Math.abs(br.x - 52.5) < 1e-6 && Math.abs(br.y - 34) < 1e-6);

  // Sector 0 = far/top, 4 = right, 8 = near/bottom, 12 = left.
  assert.equal(Math.floor(worldSectorU(0, -50) * 16) % 16, 0);
  assert.equal(Math.floor(worldSectorU(50, 0) * 16) % 16, 4);
  assert.equal(Math.floor(worldSectorU(0, 50) * 16) % 16, 8);
  assert.equal(Math.floor(worldSectorU(-50, 0) * 16) % 16, 12);
});

test('every player and the ball project on screen for a kickoff match', () => {
  const m = createMatch({ seed: 20261227 });
  for (const p of m.players) {
    const w = sceneToWorld(p.x, p.y);
    const s = project3D(w.x, w.y, 0);
    assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y), `${p.name} projects`);
    assert.ok(s.depth > 40 && s.ppm > 3, `${p.name} has usable scale`);
    assert.ok(s.x > 150 && s.x < 1450, `${p.name} x on screen (${s.x.toFixed(1)})`);
    assert.ok(s.y > 290 && s.y < 780, `${p.name} y on screen (${s.y.toFixed(1)})`);
  }
  const bw = sceneToWorld(m.ball.x, m.ball.y);
  const bs = project3D(bw.x, bw.y, 0.45);
  assert.ok(Number.isFinite(bs.x) && Number.isFinite(bs.y));
  assert.ok(Math.abs(bs.x - CAM3D.cx) < 1 && Math.abs(bs.y - (CAM3D.cy - 4)) < 8);

  // Goalkeepers sit in front of their own goals (Lino left, Luigi right).
  const lino = m.players.find((p) => p.team === 'home' && p.gk);
  const luigi = m.players.find((p) => p.team === 'away' && p.gk);
  const lw = sceneToWorld(lino.x, lino.y);
  const luw = sceneToWorld(luigi.x, luigi.y);
  assert.ok(project3D(lw.x, lw.y, 0).x < 500, 'Lino Baerwart projects near the left goal');
  assert.ok(project3D(luw.x, luw.y, 0).x > 1100, 'Luigi projects near the right goal');
});
