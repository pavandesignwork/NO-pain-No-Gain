import test from 'node:test';
import assert from 'node:assert/strict';
import { ROSTER, RING, createMatch, step } from '../js/combat.js';
import { createAI, think } from '../js/ai.js';
import { walkIn, ENTRANCE_TIME } from '../js/entrance.js';
import { TRACKS } from '../js/music.js';

const DT = 1 / 60;
const idle = { x: 0, z: 0, block: false, action: null, mash: false };
const run = (m, a, b, seconds) => { for (let t = 0; t < seconds; t += DT) step(m, [a, b], DT); };
function close() {
  const m = createMatch(ROSTER[2], ROSTER[2]);
  m.fighters[0].x = -0.6; m.fighters[1].x = 0.6;
  return m;
}

test('a punch hurts and feeds the victim more Gain than the attacker', () => {
  const m = close();
  step(m, [{ ...idle, action: 'punch' }, idle], DT);
  run(m, idle, idle, 0.5);
  const [a, b] = m.fighters;
  assert.equal(b.hp, 94);
  assert.ok(b.gain > a.gain);
});

test('blocking cuts punch damage but not grab damage', () => {
  for (const [action, hp] of [['punch', 99.1], ['grab', 85]]) {
    const m = close(), guard = { ...idle, block: true };
    step(m, [idle, guard], DT);
    step(m, [{ ...idle, action }, guard], DT);
    run(m, idle, guard, 0.4);
    assert.ok(Math.abs(m.fighters[1].hp - hp) < 0.01, `${action}: ${m.fighters[1].hp}`);
  }
});

test('finisher needs a full meter', () => {
  const m = close();
  step(m, [{ ...idle, action: 'finisher' }, idle], DT);
  assert.equal(m.fighters[0].state, 'idle');
});

test('pinning a worn-out opponent wins; a fresh one can kick out', () => {
  const worn = close();
  Object.assign(worn.fighters[1], { hp: 0, state: 'down', duration: 9 });
  step(worn, [{ ...idle, action: 'pin' }, idle], DT);
  run(worn, idle, idle, 3);
  assert.equal(worn.winner, 0);

  const fresh = close();
  Object.assign(fresh.fighters[1], { state: 'down', duration: 9 });
  step(fresh, [{ ...idle, action: 'pin' }, idle], DT);
  for (let i = 0; i < 3; i++) step(fresh, [idle, { ...idle, mash: true }], DT);
  assert.equal(fresh.pin, null);
  assert.equal(fresh.winner, null);
});

test('computer vs computer matches finish inside the ropes', () => {
  let seed = 7;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const lengths = [];
  for (let n = 0; n < 30; n++) {
    const m = createMatch(ROSTER[n % 3], ROSTER[(n + 1) % 3]);
    const ais = [createAI(rng), createAI(rng)];
    while (m.winner === null && m.time < 600) {
      step(m, [think(ais[0], m, 0, DT), think(ais[1], m, 1, DT)], DT);
      for (const f of m.fighters) assert.ok(Math.abs(f.x) <= RING && Math.abs(f.z) <= RING);
    }
    assert.notEqual(m.winner, null, `match ${n} never ended`);
    lengths.push(m.time);
  }
  console.log('match seconds: min', Math.min(...lengths).toFixed(0), 'max', Math.max(...lengths).toFixed(0),
    'avg', (lengths.reduce((a, b) => a + b) / lengths.length).toFixed(0));
});

test('three or four computer fighters: eliminations until one is left', () => {
  let seed = 11;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 40; n++) {
    const size = 3 + (n % 2);
    const m = createMatch(...Array.from({ length: size }, (_, i) => ROSTER[(n + i) % 3]));
    const ais = m.fighters.map(() => createAI(rng));
    let outs = 0;
    while (m.winner === null && m.time < 900) {
      step(m, ais.map((ai, i) => think(ai, m, i, DT)), DT);
      outs += m.events.filter((e) => e.type === 'out').length;
      for (const f of m.fighters) assert.ok(Number.isFinite(f.x) && Math.abs(f.x) <= RING && Math.abs(f.z) <= RING);
    }
    assert.notEqual(m.winner, null, `match ${n} never ended`);
    assert.equal(outs, size - 1);
    assert.equal(m.fighters[m.winner].out, false);
  }
});

test('hitting the pinner breaks up the pin', () => {
  const m = createMatch(ROSTER[2], ROSTER[2], ROSTER[2]);
  const [a, b, c] = m.fighters;
  Object.assign(a, { x: 0, z: 0 });
  Object.assign(b, { x: 1, z: 0, hp: 0, state: 'down', duration: 9 });
  Object.assign(c, { x: -1, z: 0 });
  step(m, [{ ...idle, action: 'pin' }, idle, idle], DT);
  step(m, [idle, idle, { ...idle, action: 'punch' }], DT);
  for (let t = 0; t < 4; t += DT) step(m, [idle, idle, idle], DT);
  assert.equal(m.pin, null);
  assert.equal(b.out, false);
});

test('a slam beside the table puts the victim through it for extra damage', () => {
  const m = close();
  Object.assign(m.props[0], { x: 1.4, z: 0 });
  step(m, [{ ...idle, action: 'grab' }, idle], DT);
  run(m, idle, idle, 0.5);
  assert.equal(m.fighters[1].hp, 100 - 15 - 14);
  assert.ok(m.props[0].broken > 0);
  run(m, idle, idle, 15);
  assert.equal(m.props[0].broken, 0);
});

test('the ladder can be picked up, swung, and breaks after three hits', () => {
  const m = createMatch(ROSTER[2], ROSTER[2]);
  const [a, b] = m.fighters, ladder = m.props[1];
  Object.assign(a, { x: ladder.x, z: ladder.z });
  step(m, [{ ...idle, action: 'grab' }, idle], DT);
  assert.equal(ladder.holder, 0);
  for (let hit = 1; hit <= 3; hit++) {
    run(m, idle, idle, 1);
    Object.assign(a, { x: 0, z: 0, state: 'idle', stamina: 100 });
    Object.assign(b, { x: 1.8, z: 0, state: 'idle' });
    step(m, [{ ...idle, action: 'punch' }, idle], DT);
    run(m, idle, idle, 0.5);
    assert.equal(b.hp, 100 - 17 * hit);
  }
  assert.ok(ladder.broken > 0);
  assert.equal(ladder.holder, null);
});

test('computer fighters use both the ladder and the table', () => {
  let seed = 3;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const seen = {};
  for (let n = 0; n < 40; n++) {
    const m = createMatch(ROSTER[n % 3], ROSTER[(n + 1) % 3], ROSTER[(n + 2) % 3]);
    const ais = m.fighters.map(() => createAI(rng));
    while (m.winner === null && m.time < 900) {
      step(m, ais.map((ai, i) => think(ai, m, i, DT)), DT);
      for (const e of m.events) seen[e.type] = (seen[e.type] || 0) + 1;
    }
    assert.notEqual(m.winner, null);
  }
  console.log('pickups', seen.pickup, 'table slams', seen.table);
  assert.ok(seen.pickup > 0 && seen.table > 0);
});

function onLadder() {
  const m = createMatch(ROSTER[2], ROSTER[2]);
  const [a, b] = m.fighters, ladder = m.props[1];
  Object.assign(a, { x: ladder.x, z: ladder.z });
  Object.assign(b, { x: ladder.x + 3, z: ladder.z });
  for (const action of ['grab', 'grab', 'grab']) { // pick up, stand up, climb
    step(m, [{ ...idle, action }, idle], DT);
    run(m, idle, idle, 0.5);
  }
  run(m, idle, idle, 0.7);
  assert.equal(a.state, 'perch');
  return { m, a, b, ladder };
}

test('dive from the ladder hurts the target and topples the ladder', () => {
  const { m, a, b, ladder } = onLadder();
  step(m, [{ ...idle, action: 'punch' }, idle], DT);
  run(m, idle, idle, 0.75);
  assert.equal(b.hp, 74);
  assert.equal(b.state, 'down');
  assert.equal(ladder.up, false);
  assert.equal(ladder.user, null);
  assert.ok(a.hp === 100);
});

test('a dive can be dodged, and a climber can be knocked off', () => {
  const miss = onLadder();
  step(miss.m, [{ ...idle, action: 'punch' }, idle], DT);
  miss.b.z -= 3;
  run(miss.m, idle, idle, 0.75);
  assert.equal(miss.a.hp, 90);
  assert.equal(miss.b.hp, 100);

  const hit = onLadder();
  Object.assign(hit.b, { x: hit.a.x + 1.2, z: hit.a.z, yaw: -Math.PI / 2 });
  step(hit.m, [idle, { ...idle, action: 'punch' }], DT);
  run(hit.m, idle, idle, 0.4);
  assert.equal(hit.a.state, 'down');
  assert.equal(hit.a.hp, 86);
  assert.equal(hit.ladder.user, null);
});

test('computer fighters climb and dive', () => {
  let seed = 5;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let dives = 0;
  for (let n = 0; n < 60; n++) {
    const m = createMatch(ROSTER[n % 3], ROSTER[(n + 1) % 3], ROSTER[(n + 2) % 3]);
    const ais = m.fighters.map(() => createAI(rng));
    while (m.winner === null && m.time < 900) {
      step(m, ais.map((ai, i) => think(ai, m, i, DT)), DT);
      dives += m.events.filter((e) => e.type === 'dive').length;
    }
    assert.notEqual(m.winner, null);
  }
  console.log('dives', dives);
  assert.ok(dives > 0);
});

test('an entrance ends on the starting spot, without jumps', () => {
  const home = { x: 2.4, z: -2 };
  let last = walkIn(0, home);
  for (let t = DT; t <= ENTRANCE_TIME; t += DT) {
    const at = walkIn(t, home);
    assert.ok(Math.hypot(at.x - last.x, at.y - last.y, at.z - last.z) < 0.3, `jump at ${t.toFixed(2)}`);
    last = at;
  }
  assert.deepEqual([last.x, last.y, last.z], [2.4, 0, -2]);
});

test('every wrestler has a theme, and the patterns are well formed', () => {
  for (const id of [...ROSTER.map((d) => d.id), 'menu', 'fight']) {
    const t = TRACKS[id];
    assert.ok(t, id);
    for (const drum of [t.kick, t.snare, t.hat]) assert.equal(drum.length, 16, id);
    for (const line of [t.bass, t.lead]) {
      assert.equal(line.length, 32, id);
      assert.ok(line.every((n) => n === null || Number.isFinite(n)), id);
    }
  }
});
