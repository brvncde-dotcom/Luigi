import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SCENE,
  STADIUM,
  TEAMS,
  TEAM_ORDER,
  FORMATION_SLOTS,
  SECTOR_COUNT,
} from '../src/config.js';
import {
  generateCrowd,
  cheerEnvelope,
  waveRise,
  CHEER_DURATION,
  WAVE,
  FLASH_COUNT,
  PHONE_COUNT,
  CONFETTI_COUNT,
  BANNERS,
} from '../src/crowd-model.js';
import { LED_BOARDS } from '../src/stadium.js';
import { sdRoundRect, unitCircleDiff } from '../src/utils.js';

test('scene and stadium geometry are coherent', () => {
  assert.equal(SCENE.width, 1600);
  assert.equal(SCENE.height, 900);

  const { pitch, apron, bowl, roof } = STADIUM;
  assert.ok(pitch.w / pitch.h > 1.45 && pitch.w / pitch.h < 1.65, 'pitch is close to 105x68 proportions');

  const center = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  const inside = (inner, outer, margin = 0) => {
    const ci = center(inner);
    const co = center(outer);
    return sdRoundRect(ci.x, ci.y, co.x, co.y, outer.w / 2, outer.h / 2, outer.r) < -margin;
  };
  assert.ok(inside(pitch, apron, 10), 'pitch sits inside the apron');
  assert.ok(inside(apron, bowl, 50), 'apron sits inside the seating bowl');
  assert.ok(inside(bowl, roof, 10), 'seating bowl sits inside the roof ring');
});

test('two teams, each with exactly 11 players', () => {
  assert.deepEqual(TEAM_ORDER, ['baercelona', 'bavaria']);
  assert.equal(TEAMS.baercelona.name, 'BAERCELONA');
  assert.equal(TEAMS.bavaria.name, 'BAVARIA MUNICH');

  for (const id of TEAM_ORDER) {
    const team = TEAMS[id];
    assert.equal(team.squad.length, 11, `${team.name} has 11 players`);
    const numbers = team.squad.map((p) => p.number);
    assert.equal(new Set(numbers).size, 11, `${team.name} shirt numbers are unique`);
    assert.equal(team.squad.filter((p) => p.position === 'GK').length, 1, `${team.name} has one GK`);

    const slots = FORMATION_SLOTS[team.formation];
    assert.ok(Array.isArray(slots), `${team.name} formation exists`);
    assert.equal(slots.length, 11, `${team.name} formation has 11 slots`);

    // Squad order lines up with the formation slots so Step 2 can place them
    // without any extra mapping.
    for (let i = 0; i < 11; i++) {
      assert.equal(team.squad[i].position, slots[i].role, `${team.name} slot ${i}`);
      assert.ok(slots[i].x >= 0 && slots[i].x <= 1);
      assert.ok(slots[i].y >= 0 && slots[i].y <= 1);
      assert.ok(team.squad[i].name.length > 2);
    }
  }
});

test('crowd model: deterministic, full, and correctly segregated', () => {
  const a = generateCrowd();
  const b = generateCrowd();
  assert.deepEqual(a.stats, b.stats);
  assert.equal(a.stats.total, a.fans.length);
  assert.ok(a.stats.total >= 4000, `renders at least 4000 spectators (got ${a.stats.total})`);
  assert.ok(a.stats.home > 1500, 'home fans present');
  assert.ok(a.stats.away > 1500, 'away fans present');
  assert.ok(a.stats.neutral > 100, 'neutral fans present');
  assert.equal(a.stats.home + a.stats.away + a.stats.neutral, a.stats.total);
  assert.equal(a.stats.sectorCounts.length, SECTOR_COUNT);
  for (let s = 0; s < SECTOR_COUNT; s++) {
    assert.ok(a.stats.sectorCounts[s] > 20, `sector ${s} has a visible crowd`);
  }

  // Home end on the left, away end on the right.
  const left = a.fans.filter((f) => f.x < 350);
  const right = a.fans.filter((f) => f.x > 1250);
  const leftHome = left.filter((f) => f.team === 'home').length / left.length;
  const rightAway = right.filter((f) => f.team === 'away').length / right.length;
  assert.ok(leftHome > 0.85, `left end is a home end (${(leftHome * 100).toFixed(1)}%)`);
  assert.ok(rightAway > 0.85, `right end is an away end (${(rightAway * 100).toFixed(1)}%)`);

  // Every spectator sits in the stands: inside the bowl, outside the apron.
  const bowl = STADIUM.bowl;
  const apron = STADIUM.apron;
  for (const fan of a.fans) {
    const sdOuter = sdRoundRect(fan.x, fan.y, bowl.x + bowl.w / 2, bowl.y + bowl.h / 2, bowl.w / 2, bowl.h / 2, bowl.r);
    const sdApron = sdRoundRect(fan.x, fan.y, apron.x + apron.w / 2, apron.y + apron.h / 2, apron.w / 2, apron.h / 2, apron.r);
    assert.ok(sdOuter < -8, 'fan is inside the seating bowl');
    assert.ok(sdApron > 0, 'fan is outside the pitch apron');
  }

  // Nothing is generated behind the scoreboard or inside the player tunnel.
  assert.ok(!a.fans.some((f) => f.x > 530 && f.x < 1070 && f.y < 152));
  assert.ok(!a.fans.some((f) => Math.abs(f.x - 800) < 40 && f.y > 726));
});

test('crowd extras: flags, phones, flashes, confetti', () => {
  const c = generateCrowd();
  assert.ok(c.flags.length >= 18, `flag bearers (got ${c.flags.length})`);
  assert.ok(c.flags.some((f) => f.team === 'home'));
  assert.ok(c.flags.some((f) => f.team === 'away'));
  assert.equal(c.flashes.length, FLASH_COUNT);
  assert.equal(c.phones.length, PHONE_COUNT);
  assert.equal(c.confetti.length, CONFETTI_COUNT);
  assert.ok(c.activeFans.length >= 150, 'live-animated fans exist');
  assert.equal(c.activeFans.length, c.stats.active);
  assert.equal(c.activeFans.every((f) => f.active), true);

  // Flags stay out of the big tifo banners.
  for (const flag of c.flags) {
    for (const banner of BANNERS) {
      const inside = Math.abs(flag.x - banner.x) < banner.w / 2 + 10
        && Math.abs(flag.y - banner.y) < banner.h / 2 + 10;
      assert.equal(inside, false, 'flag does not sit under a tifo banner');
    }
  }
});

test('cheer and La Ola timing curves', () => {
  assert.equal(cheerEnvelope(Infinity), 0);
  assert.equal(cheerEnvelope(-1), 0);
  assert.equal(cheerEnvelope(0), 0);
  assert.ok(cheerEnvelope(0.22) > 0.99);
  assert.ok(cheerEnvelope(1.0) > 0.3 && cheerEnvelope(1.0) < 1);
  assert.equal(cheerEnvelope(CHEER_DURATION + 0.01), 0);

  // No wave before it is triggered or after it finishes.
  assert.equal(waveRise(Infinity, 0), 0);
  assert.equal(waveRise(-1, 0), 0);
  assert.equal(waveRise(0, 0), 0);
  assert.equal(waveRise(WAVE.duration + 0.01, 0), 0);

  // At ~1 s the wave head is at the right stand (sector 4); at ~2 s at the bottom.
  const at = (sector, time) => waveRise(time, sector);
  assert.ok(at(4, 1.0) > 0.7, 'sector 4 is up after ~1s');
  assert.ok(at(0, 1.0) < 0.05, 'sector 0 is back down after ~1s');
  assert.ok(at(8, 2.0) > 0.7, 'sector 8 is up after ~2s');
  assert.ok(at(12, 3.0) > 0.6, 'sector 12 is up after ~3s');

  // Waves make the full lap twice.
  assert.ok(WAVE.duration > 7, 'wave lasts two laps');
});

test('LED boards hug the pitch inside the apron', () => {
  assert.equal(LED_BOARDS.length, 4);
  const { pitch, apron } = STADIUM;
  for (const b of LED_BOARDS) {
    assert.ok(b.x >= apron.x && b.y >= apron.y, 'board starts inside apron');
    assert.ok(b.x + b.w <= apron.x + apron.w && b.y + b.h <= apron.y + apron.h, 'board ends inside apron');
    const overlapsPitch = b.x < pitch.x + pitch.w && b.x + b.w > pitch.x
      && b.y < pitch.y + pitch.h && b.y + b.h > pitch.y;
    assert.equal(overlapsPitch, false, 'board does not overlap the grass');
  }
});

test('aisles and sector mapping sanity', () => {
  // Top centre of the bowl is sector 0, right is 4, bottom 8, left 12.
  const c = STADIUM.center;
  const sectorOf = (x, y) => {
    const ang = Math.atan2(y - c.y, x - c.x);
    const u = ((ang + Math.PI / 2) / (Math.PI * 2) + 1) % 1;
    return Math.floor(u * SECTOR_COUNT) % SECTOR_COUNT;
  };
  assert.equal(sectorOf(c.x, c.y - 300), 0);
  assert.equal(sectorOf(c.x + 400, c.y), 4);
  assert.equal(sectorOf(c.x, c.y + 300), 8);
  assert.equal(sectorOf(c.x - 400, c.y), 12);
  assert.ok(Math.abs(unitCircleDiff(0.99, 0.01)) < 0.03);
});
