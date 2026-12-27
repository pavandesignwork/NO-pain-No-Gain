// Match rules. No rendering here, so it also runs under Node for tests.
export const RING = 4.6;           // fighters stay within +/- RING on x and z
export const COUNT_TIME = 0.9;     // seconds per pin count

export const ROSTER = [
  { id: 'mule',    name: 'Iron Mule',       style: 'Slow and very strong',  finisher: 'Anvil Drop',
    speed: 2.6, power: 1.2,  regen: 13, color: 0xc0392b, skin: 0xc98e63, size: 1.14 },
  { id: 'viper',   name: 'Neon Viper',      style: 'Fast hands and feet',   finisher: 'Voltage Splash',
    speed: 3.8, power: 0.9,  regen: 18, color: 0x17c964, skin: 0x8d5a3b, size: 0.96 },
  { id: 'thunder', name: 'Grandpa Thunder', style: 'Hard to keep down',     finisher: 'The Rocking Chair',
    speed: 3.0, power: 1.0,  regen: 16, color: 0x3b6fd4, skin: 0xe8b894, size: 1.02 },
];

export const MOVES = {
  punch:    { damage: 6,  range: 1.55, windup: 0.14, recover: 0.24, cost: 8,  blockable: true },
  kick:     { damage: 10, range: 1.85, windup: 0.28, recover: 0.38, cost: 14, blockable: true },
  grab:     { damage: 15, range: 1.35, windup: 0.22, recover: 0.55, cost: 20, blockable: false, knockdown: true },
  finisher: { damage: 32, range: 1.7,  windup: 0.45, recover: 0.7,  cost: 0,  blockable: false, knockdown: true },
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export const MAX_FIGHTERS = 4;
const STARTS = {
  2: [[-2.2, 0], [2.2, 0]],
  3: [[-2.4, 0.8], [2.4, 0.8], [0, -2.2]],
  4: [[-2.4, -2], [2.4, 2], [2.4, -2], [-2.4, 2]],
};

export function createFighter(def, x, z = 0) {
  return { def, x, z, yaw: Math.atan2(-x, -z), out: false,
    pain: { head: 0, body: 0, legs: 0 },
    hp: 100, stamina: 100, gain: 0, state: 'idle', t: 0, duration: 0,
    move: null, landed: false, blocking: false, walking: false, escape: 0 };
}

export function createMatch(...defs) {
  return { fighters: defs.map((def, i) => createFighter(def, ...STARTS[defs.length][i])),
    pin: null, winner: null, events: [], time: 0 };
}

// The closest opponent still in the match that passes the test, or null.
export function nearest(match, i, test = () => true) {
  const me = match.fighters[i];
  let best = null;
  for (const f of match.fighters) {
    if (f === me || f.out || !test(f)) continue;
    if (!best || distance(me, f) < distance(me, best)) best = f;
  }
  return best;
}

const onFeet = (f) => f.state !== 'down' && f.state !== 'getup' && f.state !== 'pinned';
const PART = { punch: 'head', kick: 'legs', grab: 'body', finisher: 'body' };

function setState(f, state, duration = 0) {
  f.state = state; f.t = 0; f.duration = duration; f.blocking = false; f.walking = false;
}

function startMove(match, i, name) {
  const f = match.fighters[i], m = MOVES[name];
  if (name === 'finisher') {
    if (f.gain < 100) return false;
    f.gain = 0;
  } else if (f.stamina < m.cost) {
    return false;
  }
  f.stamina -= m.cost;
  setState(f, 'attack', m.windup + m.recover);
  f.move = name; f.landed = false;
  match.events.push({ type: 'swing', who: i, move: name });
  return true;
}

function land(match, i) {
  const a = match.fighters[i], m = MOVES[a.move];
  const b = nearest(match, i, (f) => onFeet(f) && distance(a, f) <= m.range
    && Math.sin(a.yaw) * (f.x - a.x) + Math.cos(a.yaw) * (f.z - a.z) >= 0);
  if (!b) {
    match.events.push({ type: 'miss', who: i, move: a.move });
    return;
  }
  let damage = m.damage * a.def.power;
  const blocked = m.blockable && b.blocking;
  if (blocked) {
    damage *= 0.15;
    b.stamina = Math.max(0, b.stamina - m.damage);
  }
  b.hp = Math.max(0, b.hp - damage);
  b.pain[PART[a.move]] += damage;
  // Pain becomes Gain: getting hit charges the meter faster than hitting does.
  b.gain = Math.min(100, b.gain + damage * 1.6);
  if (a.move !== 'finisher') a.gain = Math.min(100, a.gain + damage * 0.7);
  match.events.push({ type: blocked ? 'block' : 'hit', who: i, target: match.fighters.indexOf(b), move: a.move, damage });
  if (blocked) return;
  // Hitting the one who is covering someone saves the pinned fighter.
  if (match.pin && match.fighters[match.pin.by] === b) {
    setState(match.fighters[match.pin.on], 'getup', 0.6);
    match.pin = null;
    match.events.push({ type: 'breakup', who: i });
  }
  if (m.knockdown || b.hp === 0) {
    setState(b, 'down', 1.4 + (100 - b.hp) / 45);
  } else {
    setState(b, 'hurt', a.move === 'kick' ? 0.42 : 0.3);
  }
}

function startPin(match, i) {
  if (match.pin) return false; // one referee, one count
  const a = match.fighters[i];
  const b = nearest(match, i, (f) => f.state === 'down' && distance(a, f) <= 1.8);
  if (!b) return false;
  setState(a, 'pinning');
  setState(b, 'pinned');
  b.escape = 0;
  // The more hurt you are, the harder it is to kick out.
  const need = b.hp === 0 ? 40 : 3 + Math.pow(1 - b.hp / 100, 2) * 26;
  match.pin = { by: i, on: match.fighters.indexOf(b), t: 0, count: 0, need };
  match.events.push({ type: 'pin', who: i, on: match.pin.on });
  return true;
}

function updatePin(match, inputs, dt) {
  const pin = match.pin, a = match.fighters[pin.by], b = match.fighters[pin.on];
  pin.t += dt;
  if (inputs[pin.on].mash) b.escape += 1;
  if (b.escape >= pin.need) {
    match.pin = null;
    setState(a, 'hurt', 0.8);
    setState(b, 'getup', 0.6);
    match.events.push({ type: 'kickout', who: pin.on });
    return;
  }
  const count = Math.floor(pin.t / COUNT_TIME);
  if (count <= pin.count) return;
  pin.count = count;
  match.events.push({ type: 'count', count });
  if (count < 3) return;
  b.out = true;
  setState(b, 'out');
  match.events.push({ type: 'out', who: pin.on });
  if (match.fighters.filter((f) => !f.out).length === 1) {
    match.winner = pin.by;
    match.events.push({ type: 'win', who: pin.by });
  } else {
    match.pin = null;
    setState(a, 'idle');
  }
}

// input: { x, z, block, action: 'punch'|'kick'|'grab'|'finisher'|'pin'|null, mash }
export function step(match, inputs, dt) {
  match.events = [];
  if (match.winner !== null) return match;
  match.time += dt;
  if (match.pin) updatePin(match, inputs, dt);
  if (match.winner !== null) return match;

  for (let i = 0; i < match.fighters.length; i++) {
    const f = match.fighters[i], input = inputs[i];
    if (f.out) continue;
    f.t += dt;
    if (f.state === 'attack') {
      if (!f.landed && f.t >= MOVES[f.move].windup) { f.landed = true; land(match, i); }
      if (f.state === 'attack' && f.t >= f.duration) setState(f, 'idle');
    } else if (f.state === 'hurt' || f.state === 'getup') {
      if (f.t >= f.duration) setState(f, 'idle');
    } else if (f.state === 'down') {
      if (input.mash) f.t += 0.07;
      if (f.t >= f.duration) setState(f, 'getup', 0.6);
    }

    if (f.state !== 'idle') continue;
    const foe = nearest(match, i, onFeet);
    if (foe) f.yaw = Math.atan2(foe.x - f.x, foe.z - f.z);
    f.blocking = !!input.block && f.stamina > 0;
    f.stamina = clamp(f.stamina + f.def.regen * (f.blocking ? 0.35 : 1) * dt, 0, 100);
    if (input.action === 'pin' && startPin(match, i)) continue;
    if (MOVES[input.action] && startMove(match, i, input.action)) continue;

    const len = Math.hypot(input.x || 0, input.z || 0);
    f.walking = len > 0 && !f.blocking;
    if (f.walking) {
      f.x += (input.x / len) * f.def.speed * dt;
      f.z += (input.z / len) * f.def.speed * dt;
    }
  }

  // Keep standing fighters apart, and everyone inside the ropes.
  const standing = match.fighters.filter((f) => !f.out && !['down', 'pinned', 'pinning'].includes(f.state));
  const min = 0.85;
  standing.forEach((a, n) => standing.slice(n + 1).forEach((b) => {
    const d = distance(a, b);
    if (d >= min) return;
    const nx = d ? (b.x - a.x) / d : 1, nz = d ? (b.z - a.z) / d : 0, push = (min - d) / 2;
    a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
  }));
  for (const f of match.fighters) { f.x = clamp(f.x, -RING, RING); f.z = clamp(f.z, -RING, RING); }
  return match;
}
