// Rendering, input, sound and HUD. The rules live in combat.js.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { ROSTER, RING, MOVES, createMatch, step, distance } from './combat.js';
import { createAI, think } from './ai.js';

const $ = (id) => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0a12);
scene.fog = new THREE.Fog(0x0b0a12, 22, 45);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.75 });
function mesh(geo, color, x = 0, y = 0, z = 0, parent = scene) {
  const m = new THREE.Mesh(geo, mat(color));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// ---------- arena ----------
scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x302030, 1.3));
const sun = new THREE.DirectionalLight(0xfff1d6, 2);
sun.position.set(4, 12, 6);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
scene.add(sun);

const edge = RING + 0.6;
mesh(box(edge * 2, 0.9, edge * 2), 0x1f1b33, 0, -0.47);
mesh(box(edge * 2 - 0.2, 0.04, edge * 2 - 0.2), 0xd9dbe6, 0, -0.02);
mesh(new THREE.CircleGeometry(1.6, 32).rotateX(-Math.PI / 2), 0xfacc15, 0, 0.005);
mesh(box(60, 0.1, 60), 0x14121f, 0, -0.95);
const posts = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
posts.forEach(([sx, sz], i) => mesh(box(0.25, 2, 0.25), i % 2 ? 0x2563eb : 0xdc2626, sx * edge, 0.9, sz * edge));
for (const y of [0.6, 1.1, 1.6]) {
  const color = y === 1.1 ? 0xffffff : 0xdc2626;
  mesh(box(edge * 2, 0.06, 0.06), color, 0, y, -edge);
  mesh(box(0.06, 0.06, edge * 2), color, -edge, y, 0);
  mesh(box(0.06, 0.06, edge * 2), color, edge, y, 0);
  const front = mesh(box(edge * 2, 0.04, 0.04), color, 0, y, edge);
  Object.assign(front.material, { transparent: true, opacity: 0.25 });
  front.castShadow = false;
}

// Crowd: instanced blocks in tiers behind and beside the ring.
const seats = [];
for (let row = 0; row < 5; row++) {
  for (let s = -22; s <= 22; s++) seats.push([s * 0.62, row * 0.55 - 0.4, -9 - row * 1.1]);
  for (let s = -12; s <= 12; s++) for (const side of [-1, 1]) seats.push([side * (9 + row * 1.1), row * 0.55 - 0.4, s * 0.62]);
}
const crowd = new THREE.InstancedMesh(box(0.38, 0.8, 0.3), mat(0xffffff), seats.length);
const dummy = new THREE.Object3D();
seats.forEach((s, i) => crowd.setColorAt(i, new THREE.Color().setHSL(Math.random(), 0.45, 0.3)));
scene.add(crowd);
let hype = 0;
function animateCrowd(time) {
  seats.forEach(([x, y, z], i) => {
    dummy.position.set(x, y + Math.max(0, Math.sin(time * (3 + (i % 5)) + i)) * (0.05 + hype * 0.3), z);
    dummy.updateMatrix();
    crowd.setMatrixAt(i, dummy.matrix);
  });
  crowd.instanceMatrix.needsUpdate = true;
}

// ---------- wrestlers ----------
function limb(parent, x, y, length, width, upper, lower) {
  const top = new THREE.Group();
  top.position.set(x, y, 0);
  parent.add(top);
  mesh(box(width, length, width), upper, 0, -length / 2, 0, top);
  const bottom = new THREE.Group();
  bottom.position.y = -length;
  top.add(bottom);
  mesh(box(width * 0.85, length, width * 0.85), lower, 0, -length / 2, 0, bottom);
  return { top, bottom };
}

function createModel(def) {
  const root = new THREE.Group(), body = new THREE.Group(), torso = new THREE.Group();
  root.add(body);
  body.add(torso);
  root.scale.setScalar(def.size);
  torso.position.y = 0.95;
  mesh(box(0.5, 0.28, 0.32), def.color, 0, 0, 0, torso);
  mesh(box(0.66, 0.62, 0.38), def.skin, 0, 0.45, 0, torso);
  const head = mesh(box(0.34, 0.36, 0.34), def.skin, 0, 0.98, 0, torso);
  mesh(box(0.36, 0.12, 0.36), def.color, 0, 0.1, 0, head);
  for (const x of [-0.08, 0.08]) mesh(box(0.06, 0.04, 0.02), 0x111111, x, 0, 0.175, head);
  if (def.id === 'thunder') mesh(box(0.3, 0.16, 0.08), 0xf1f5f9, 0, -0.16, 0.17, head);
  const arms = [-1, 1].map((s) => limb(torso, s * 0.45, 0.72, 0.38, 0.19, def.skin, def.color));
  const legs = [-1, 1].map((s) => limb(body, s * 0.17, 0.95, 0.46, 0.23, def.color, 0x1c1c28));
  scene.add(root);
  return { root, body, torso, arms, legs };
}

// Target joint angles for the fighter's state; the model eases toward them.
function pose(model, f, match, i, time, dt) {
  const p = { tilt: 0, lift: 0, lean: 0.12, twist: 0, al: -0.7, ar: -0.7, el: -1.5, er: -1.5, ll: -0.12, lr: 0.12, kl: 0.18, kr: 0.18 };
  if (f.walking) {
    const swing = Math.sin(time * f.def.speed * 3.2) * 0.6;
    Object.assign(p, { ll: swing, lr: -swing, kl: Math.max(0, -swing), kr: Math.max(0, swing) });
  }
  if (f.blocking) Object.assign(p, { al: -1.5, ar: -1.5, el: -2, er: -2, lean: 0.2 });
  if (f.state === 'attack') {
    const windup = MOVES[f.move].windup, out = f.t >= windup * 0.65 && f.t < windup + 0.14;
    if (f.move === 'punch') Object.assign(p, out ? { ar: -1.55, er: 0, twist: -0.5, lean: 0.25 } : { ar: -0.3, er: -2, twist: 0.3 });
    if (f.move === 'kick') Object.assign(p, out ? { lr: -1.6, kr: 0, lean: -0.3 } : { lr: -0.5, kr: 1.4 });
    if (f.move === 'grab') Object.assign(p, out ? { al: -2.7, ar: -2.7, el: -0.3, er: -0.3, lean: -0.35 } : { al: -1.4, ar: -1.4, el: -0.4, er: -0.4, lean: 0.4 });
    if (f.move === 'finisher') Object.assign(p, f.t < windup
      ? { al: -3, ar: -3, el: 0, er: 0, lift: Math.sin((f.t / windup) * Math.PI) * 1.1 }
      : { al: -0.8, ar: -0.8, el: 0, er: 0, lean: 0.9, kl: 0.8, kr: 0.8, ll: -0.6, lr: -0.6 });
  }
  if (f.state === 'hurt') Object.assign(p, { lean: -0.45, al: 0.3, ar: 0.3, el: -0.6, er: -0.6 });
  if (f.state === 'down' || f.state === 'pinned') Object.assign(p, { tilt: -Math.PI / 2, lift: 0.22, al: -0.2, ar: -0.2, el: 0, er: 0, lean: 0 });
  if (f.state === 'getup') Object.assign(p, { lean: 0.8, ll: -1, lr: -0.4, kl: 1.6, kr: 1 });
  if (match.winner === i) Object.assign(p, { al: -2.9, ar: -2.9, el: -0.2, er: -0.2, lean: -0.1, lift: Math.abs(Math.sin(time * 5)) * 0.3 });

  let x = f.x, z = f.z, yaw = f.yaw;
  if (f.state === 'pinning') {
    // Cover the pinned opponent: lie across their chest.
    const foe = match.fighters[1 - i];
    yaw = foe.yaw + Math.PI / 2;
    x = foe.x - Math.sin(foe.yaw) * 0.9 - Math.sin(yaw) * 0.8;
    z = foe.z - Math.cos(foe.yaw) * 0.9 - Math.cos(yaw) * 0.8;
    Object.assign(p, { tilt: Math.PI / 2, lift: 0.55, al: -2.6, ar: -2.6, el: 0, er: 0, lean: 0 });
  }

  const k = Math.min(1, dt * 18);
  const ease = (obj, key, v) => { obj[key] += (v - obj[key]) * k; };
  model.root.position.set(x, 0, z);
  model.root.rotation.y = yaw;
  ease(model.body.rotation, 'x', p.tilt);
  ease(model.body.position, 'y', p.lift);
  ease(model.torso.rotation, 'x', p.lean);
  ease(model.torso.rotation, 'y', p.twist);
  [['al', 'el'], ['ar', 'er']].forEach(([a, e], n) => { ease(model.arms[n].top.rotation, 'x', p[a]); ease(model.arms[n].bottom.rotation, 'x', p[e]); });
  [['ll', 'kl'], ['lr', 'kr']].forEach(([a, e], n) => { ease(model.legs[n].top.rotation, 'x', p[a]); ease(model.legs[n].bottom.rotation, 'x', p[e]); });
}

// ---------- sound (synthesised, no files) ----------
let audio;
function tone(freq, length, type = 'square', volume = 0.12, slide = 0.5) {
  if (!audio) return;
  const osc = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(freq * slide, now + length);
  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + length);
  osc.connect(gain).connect(audio.destination);
  osc.start(now);
  osc.stop(now + length);
}

// ---------- input ----------
const held = new Set();
let pressed = [];
const ACTIONS = { KeyJ: 'punch', KeyK: 'kick', KeyL: 'grab', KeyI: 'finisher', KeyP: 'pin' };
function press(code) { if (!held.has(code)) pressed.push(code); held.add(code); }
addEventListener('keydown', (e) => {
  if (!match || !$('menu').hidden) return;
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
  if (!e.repeat) press(e.code);
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());
for (const button of document.querySelectorAll('#touch button')) {
  const code = button.dataset.key;
  button.addEventListener('pointerdown', (e) => { e.preventDefault(); button.setPointerCapture(e.pointerId); press(code); });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, () => held.delete(code));
}
const down = (...codes) => codes.some((c) => held.has(c));
function playerInput() {
  const action = pressed.map((c) => ACTIONS[c]).find(Boolean) || null;
  const mash = pressed.some((c) => c === 'Space' || c in ACTIONS);
  pressed = [];
  return {
    x: down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft'),
    z: down('KeyS', 'ArrowDown') - down('KeyW', 'ArrowUp'),
    block: down('Space'), action, mash,
  };
}

// ---------- phones ----------
// pads[n] is set while a phone is player n + 1. Without the game server this stays empty.
const pads = [null, null];
let socket = null;
const newPad = () => ({ x: 0, z: 0, block: false, presses: [], pick: null, sent: '' });
const tell = (slot, data) => socket?.readyState === 1 && socket.send(JSON.stringify({ to: slot, data }));

function connectScreen() {
  if (!location.protocol.startsWith('http')) return;
  try { socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/?role=screen`); } catch { return; }
  let welcomed = false;
  socket.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === 'room') {
      welcomed = true;
      $('join').hidden = false;
      $('qr').src = '/qr?text=' + encodeURIComponent(m.url);
      $('joinurl').textContent = m.url;
      $('wifi').hidden = m.url.startsWith('https:'); // hosted online: any network works
    } else if (m.type === 'join') {
      pads[m.slot] = newPad();
    } else if (m.type === 'leave') {
      pads[m.slot] = null; // the computer takes over mid-match
    } else if (m.type === 'pad' && pads[m.slot]) {
      padMessage(pads[m.slot], m.data);
    }
    lobby();
  };
  socket.onclose = () => {
    pads.fill(null);
    $('join').hidden = true;
    lobby();
    if (welcomed) setTimeout(connectScreen, 2000);
  };
}

const unit = (v) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);
function padMessage(pad, data) {
  if (data.type === 'move') {
    pad.x = unit(data.x); pad.z = unit(data.z); pad.block = !!data.block;
  } else if (data.type === 'press' && pad.presses.length < 8) {
    pad.presses.push(data.action);
  } else if (data.type === 'pick') {
    pad.pick = ROSTER.find((d) => d.id === data.id) || null;
  } else if (data.type === 'start' && !playing() && canStart()) {
    startFromPads();
  }
}

const canStart = () => pads.some(Boolean) && pads.every((p) => !p || p.pick);
const playing = () => $('menu').hidden;

// Keep the lobby list and each phone's screen up to date.
function lobby() {
  $('slots').textContent = pads.map((p, i) => `P${i + 1}: ${p ? p.pick?.name || 'picking…' : 'waiting for phone'}`).join('   ·   ');
  pads.forEach((pad, i) => {
    if (!pad) return;
    let text = pad.pick ? (canStart() ? 'Ready. Press Start.' : 'Waiting for the other player…') : 'Pick your wrestler';
    if (playing()) text = promptFor(i, ['Block', 'Pin', 'Finisher']) || 'Fight!';
    const state = { type: 'screen', playing: playing(), canStart: canStart(), text };
    const json = JSON.stringify(state);
    if (json !== pad.sent) { pad.sent = json; tell(i, state); }
  });
}

// ---------- match flow ----------
let match = null, ai = [null, null], models = [], shake = 0, bannerTime = 0, overTime = 0, hadPhone = [false, false];

function banner(text, seconds = 0.9) { $('banner').textContent = text; bannerTime = seconds; }

function unlockAudio() {
  try { audio ||= new AudioContext(); audio.resume(); } catch { audio = null; }
}
addEventListener('pointerdown', unlockAudio);

const randomOther = (def) => {
  const others = ROSTER.filter((d) => d !== def);
  return others[Math.floor(Math.random() * others.length)];
};

function startFromPads() {
  const [a, b] = pads.map((p) => p?.pick);
  start(a || randomOther(b), b || randomOther(a));
}

function start(defA, defB) {
  unlockAudio();
  match = createMatch(defA, defB);
  ai = [createAI(), createAI()];
  hadPhone = [!!pads[0], !!pads[1]];
  pads.forEach((p) => { if (p) p.presses = []; });
  models.forEach((m) => scene.remove(m.root));
  models = match.fighters.map((f, i) => {
    const model = createModel(f.def);
    // Coloured ring under each player, so twins can be told apart.
    const marker = mesh(new THREE.RingGeometry(0.5, 0.62, 32).rotateX(-Math.PI / 2), i ? 0x38bdf8 : 0xf43f5e, 0, 0.015, 0, model.root);
    marker.castShadow = false;
    return model;
  });
  held.clear(); pressed = []; overTime = 0;
  $('menu').hidden = true;
  $('hud').hidden = false;
  $('touch').hidden = !!pads.some(Boolean) || !matchMedia('(pointer: coarse)').matches;
  banner('FIGHT!', 1.2);
  tone(660, 0.6, 'triangle', 0.25, 1);
}

for (const def of ROSTER) {
  const button = document.createElement('button');
  button.style.setProperty('--c', '#' + def.color.toString(16).padStart(6, '0'));
  button.innerHTML = `<strong>${def.name}</strong>${def.style}<br><small>Finisher: ${def.finisher}</small>`;
  button.onclick = () => { button.blur(); if (!pads.some(Boolean)) start(def, randomOther(def)); };
  $('roster').append(button);
}

const isHuman = (i) => !!pads[i] || (i === 0 && !hadPhone[0] && !hadPhone[1]);
function playerName(i) {
  if (pads[i]) return 'P' + (i + 1);
  return isHuman(i) ? 'YOU' : 'CPU';
}

function inputFor(i) {
  const pad = pads[i];
  if (pad) {
    const action = pad.presses.find((a) => Object.values(ACTIONS).includes(a)) || null;
    const mash = pad.presses.length > 0;
    pad.presses = [];
    return { x: pad.x, z: pad.z, block: pad.block, action, mash };
  }
  return isHuman(i) ? playerInput() : think(ai[i], match, i, DT);
}

function promptFor(i, [space, pinKey, finishKey]) {
  if (!match || match.winner !== null) return '';
  const me = match.fighters[i], foe = match.fighters[1 - i];
  if (me.state === 'pinned') return `TAP ${space.toUpperCase()} TO KICK OUT! ${Math.min(99, Math.floor((me.escape / match.pin.need) * 100))}%`;
  if (me.state === 'down') return `Tap ${space} to get up`;
  if (foe.state === 'down' && distance(me, foe) <= 1.8) return `Press ${pinKey} to pin`;
  if (me.gain >= 100) return `GAIN FULL! Get close and press ${finishKey} for ${me.def.finisher}`;
  return '';
}

function react(event) {
  if (event.type === 'hit') {
    const big = event.damage > 12;
    shake = big ? 0.35 : 0.1;
    hype = Math.min(1, hype + event.damage / 40);
    tone(big ? 90 : 160, big ? 0.35 : 0.12, 'sawtooth', big ? 0.3 : 0.18, 0.3);
    if (event.move === 'finisher') banner(match.fighters[event.who].def.finisher.toUpperCase() + '!', 1.6);
    else if (event.move === 'grab') banner('SLAM!');
    tell(1 - event.who, { type: 'buzz', ms: big ? 250 : 60 });
  } else if (event.type === 'block') tone(300, 0.08, 'square', 0.08);
  else if (event.type === 'swing' && event.move === 'finisher') tone(200, 0.45, 'triangle', 0.2, 5);
  else if (event.type === 'count') { banner(String(event.count), 0.8); tone(520, 0.18, 'square', 0.15, 1); hype = 1; }
  else if (event.type === 'kickout') banner('KICK OUT!', 1.2);
  else if (event.type === 'win') {
    const name = playerName(event.who);
    banner(name === 'YOU' ? '3! YOU WIN!' : `3! ${name} WINS!`, 99);
    for (const n of [0, 1, 2]) setTimeout(() => tone(660, 0.5, 'triangle', 0.25, 1), n * 250);
    hype = 1;
  }
}

function updateHud() {
  match.fighters.forEach((f, i) => {
    $('card' + i).querySelector('b').textContent = `${playerName(i)} · ${f.def.name}`;
    const bars = $('card' + i).querySelectorAll('.bar i');
    [f.hp, f.stamina, f.gain].forEach((v, n) => { bars[n].style.width = v + '%'; });
  });
  // Phone players read their hints on their own phone.
  const keys = $('touch').hidden ? ['Space', 'P', 'I'] : ['Block', 'Pin', 'Finisher'];
  const text = !pads[0] && isHuman(0) ? promptFor(0, keys) : '';
  if ($('prompt').textContent !== text) $('prompt').textContent = text;
}

const DT = 1 / 60;
let last = performance.now(), acc = 0;
const focus = new THREE.Vector3();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const time = now / 1000;
  if (match) {
    acc += dt;
    while (acc >= DT) {
      acc -= DT;
      if (match.winner === null) {
        step(match, [inputFor(0), inputFor(1)], DT);
        match.events.forEach(react);
      } else if ((overTime += DT) > 3.5 && $('menu').hidden) {
        $('menu').hidden = false;
        $('touch').hidden = true;
        $('banner').textContent = '';
        lobby();
      }
    }
    match.fighters.forEach((f, i) => pose(models[i], f, match, i, time, dt));
    updateHud();
    if (playing()) lobby();
    const [a, b] = match.fighters;
    focus.lerp(new THREE.Vector3((a.x + b.x) / 2, 0.8, (a.z + b.z) / 2), Math.min(1, dt * 4));
  } else {
    focus.set(0, 0.8, 0);
  }
  // Pull back on narrow screens and when the fighters are far apart.
  const spread = match ? distance(...match.fighters) : 6;
  const reach = (6.5 + spread * 0.55) * Math.max(1, 1.25 / camera.aspect);
  const sway = match ? 0 : Math.sin(time * 0.2) * 5;
  camera.position.lerp(new THREE.Vector3(focus.x * 0.7 + sway, reach * 0.52, focus.z * 0.6 + reach), Math.min(1, dt * 3));
  camera.lookAt(focus);
  camera.position.x += (Math.random() - 0.5) * shake;
  camera.position.y += (Math.random() - 0.5) * shake;
  shake = Math.max(0, shake - dt * 1.2);
  hype = Math.max(0, hype - dt * 0.35);
  if (bannerTime > 0 && (bannerTime -= dt) <= 0) $('banner').textContent = '';
  animateCrowd(time);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
lobby();
connectScreen();
