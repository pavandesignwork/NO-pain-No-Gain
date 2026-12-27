// Rendering, input, sound and HUD. The rules live in combat.js.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { ROSTER, MOVES, MAX_FIGHTERS, CLIMB_TIME, createMatch, step, distance, nearest, heldBy, ladderInReach, tableNear } from './combat.js';
import { createAI, think } from './ai.js';
import { hostScreen } from './net.js';
import { music } from './music.js';
import { walkIn, ENTRANCE_TIME } from './entrance.js';
import { buildArena, mesh, createPropModel } from './arena.js';
import { createModel, createReferee, LOOKS } from './models.js';

const $ = (id) => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101117);
scene.fog = new THREE.Fog(0x101117, 24, 48);
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const animateCrowd = buildArena(scene);
let hype = 0;
const referee = createReferee();
referee.root.position.set(-3.5, 0, -3);
scene.add(referee.root);

const propModels = { table: createPropModel('table'), ladder: createPropModel('ladder') };
for (const model of Object.values(propModels)) { model.visible = false; scene.add(model); }

function drawProps(dt) {
  for (const item of match.props) {
    const model = propModels[item.type];
    // A broken table stays folded on the mat for a couple of seconds, then is cleared away.
    model.visible = !item.broken || (item.type === 'table' && item.broken > 11);
    if (item.type === 'table') {
      model.position.set(item.x, 0, item.z);
      model.userData.halves.forEach((half, n) => {
        const fold = item.broken ? (n ? 0.7 : -0.7) : 0;
        half.rotation.z += (fold - half.rotation.z) * Math.min(1, dt * 14);
      });
    } else if (item.holder === null) {
      model.userData.frames.forEach((frame, n) => {
        const side = n ? 1 : -1;
        frame.position.z = item.up ? side * 0.26 : 0;
        frame.rotation.x = item.up ? -side * 0.27 : 0;
      });
      if (item.up) {
        model.position.set(item.x, 0.97, item.z);
        model.rotation.set(0, 0, 0);
        continue;
      }
      model.position.set(item.x, 0.06, item.z);
      model.rotation.set(-Math.PI / 2, 0, item.yaw, 'YXZ');
    } else {
      // Carried across the chest; a swing whips it round from the side.
      const f = match.fighters[item.holder];
      let turn = 0;
      if (f.state === 'attack' && f.move === 'swing') {
        const k = THREE.MathUtils.clamp((f.t - MOVES.swing.windup * 0.7) / 0.2, 0, 1);
        turn = 1.5 - k * 2.6;
      }
      const yaw = f.yaw + turn;
      model.position.set(f.x + Math.sin(yaw) * 0.65, 1.35 * f.def.size, f.z + Math.cos(yaw) * 0.65);
      model.rotation.set(0, yaw, Math.PI / 2, 'YXZ');
    }
  }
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
  if (heldBy(match, i)) Object.assign(p, { al: -1.4, ar: -1.4, el: -0.5, er: -0.5 });
  if (f.state === 'lift') Object.assign(p, { lean: 0.9, al: -0.6, ar: -0.6, el: 0, er: 0, kl: 1, kr: 1, ll: -0.6, lr: -0.6 });
  if (f.state === 'attack' && f.move === 'swing') Object.assign(p, { al: -1.6, ar: -1.6, el: -0.2, er: -0.2, twist: f.t < MOVES.swing.windup ? 0.7 : -0.6 });
  if (f.state === 'hurt') Object.assign(p, { lean: -0.45, al: 0.3, ar: 0.3, el: -0.6, er: -0.6 });
  if (f.state === 'down' || f.state === 'pinned') Object.assign(p, { tilt: -Math.PI / 2, lift: 0.22, al: -0.2, ar: -0.2, el: 0, er: 0, lean: 0 });
  if (f.state === 'getup') Object.assign(p, { lean: 0.8, ll: -1, lr: -0.4, kl: 1.6, kr: 1 });
  const PERCH = 1.45; // feet height at the top of the ladder
  if (f.state === 'climb') {
    const step_ = Math.sin(time * 12);
    Object.assign(p, { lift: PERCH * Math.min(1, f.t / CLIMB_TIME), al: -2.4 + step_ * 0.4, ar: -2.4 - step_ * 0.4, el: -0.6, er: -0.6,
      ll: -0.6 - step_ * 0.5, lr: -0.6 + step_ * 0.5, kl: 1.1, kr: 1.1 });
  }
  if (f.state === 'perch') Object.assign(p, { lift: PERCH, al: -2.8, ar: -2.8, el: -0.3, er: -0.3, kl: 0.6, kr: 0.6, ll: -0.4, lr: -0.4 });
  if (f.state === 'dive') {
    const k = Math.min(1, f.t / f.duration);
    Object.assign(p, { lift: PERCH * (1 - k) + Math.sin(k * Math.PI) * 1.1 + 0.2 * k, tilt: k * Math.PI / 2, al: -2.9, ar: -2.9, el: 0, er: 0, ll: 0.2, lr: -0.2, kl: 0.3, kr: 0.3, lean: 0 });
  }
  if (match.winner === i) Object.assign(p, { al: -2.9, ar: -2.9, el: -0.2, er: -0.2, lean: -0.1, lift: Math.abs(Math.sin(time * 5)) * 0.3 });

  let x = f.x, z = f.z, yaw = f.yaw;
  if (f.state === 'pinning' && match.pin) {
    // Cover the pinned opponent: lie across their chest.
    const foe = match.fighters[match.pin.on];
    yaw = foe.yaw + Math.PI / 2;
    x = foe.x - Math.sin(foe.yaw) * 0.9 - Math.sin(yaw) * 0.8;
    z = foe.z - Math.cos(foe.yaw) * 0.9 - Math.cos(yaw) * 0.8;
    Object.assign(p, { tilt: Math.PI / 2, lift: 0.55, al: -2.6, ar: -2.6, el: 0, er: 0, lean: 0 });
  }

  model.root.visible = !f.out;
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
const pads = Array(MAX_FIGHTERS).fill(null);
const COLORS = [0xf43f5e, 0x38bdf8, 0xfacc15, 0xa78bfa];
let link = null;
const newPad = () => ({ x: 0, z: 0, block: false, presses: [], pick: null, sent: '' });
const tell = (slot, data) => link?.send(slot, data);

function connectScreen() {
  link = hostScreen({
    room(url, qrImage) {
      $('join').hidden = false;
      $('qr').src = qrImage;
      $('joinurl').textContent = url;
      $('wifi').hidden = url.startsWith('https:'); // hosted online
    },
    join(slot) { pads[slot] = newPad(); lobby(); },
    leave(slot) { pads[slot] = null; lobby(); }, // the computer takes over mid-match
    data(slot, message) { if (pads[slot] && message) { padMessage(pads[slot], message); lobby(); } },
    lost() { pads.fill(null); $('join').hidden = true; lobby(); },
  });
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
  $('slots').textContent = pads.map((p, i) => `P${i + 1}: ${p ? p.pick?.name || 'picking…' : 'open'}`).join('   ·   ');
  pads.forEach((pad, i) => {
    if (!pad) return;
    let text = pad.pick ? (canStart() ? 'Ready. Press Start.' : 'Waiting for the other players…') : 'Pick your wrestler';
    const n = seats.indexOf(i);
    if (playing()) {
      if (n < 0) text = 'Match in progress. You join the next one.';
      else if (intro) text = 'Entrances. Press any button to skip.';
      else text = match.fighters[n].out ? "You're out!" : promptFor(n, ['Block', 'Pin', 'Finisher', 'Grab', 'Punch']) || 'Fight!';
    }
    const state = { type: 'screen', playing: playing() && n >= 0, canStart: canStart() && !playing(), text };
    const json = JSON.stringify(state);
    if (json !== pad.sent) { pad.sent = json; tell(i, state); }
  });
}

// ---------- match flow ----------
// seats[n] says who controls fighter n: a phone slot, 'keys', or null for the computer.
let match = null, seats = [], ai = [], models = [], shake = 0, bannerTime = 0, overTime = 0, wanted = 2;

function banner(text, seconds = 0.9) { $('banner').textContent = text; bannerTime = seconds; }

function unlockAudio() {
  try { audio ||= new AudioContext(); audio.resume(); } catch { audio = null; }
  music.attach(audio);
}
// Browsers stay silent until somebody clicks or presses a key on this screen.
addEventListener('pointerdown', unlockAudio);
addEventListener('keydown', unlockAudio);

function showSound() {
  const locked = !audio || audio.state !== 'running';
  const label = music.muted ? '🔇 Sound off' : locked ? '🔈 Click for sound' : '🔊 Sound on';
  if ($('sound').textContent !== label) $('sound').textContent = label;
}
$('skip').onclick = () => { if (intro) beginFight(); };
$('sound').onclick = () => {
  const wasLocked = !audio || audio.state !== 'running';
  unlockAudio();
  if (!wasLocked || music.muted) music.toggle();
  $('sound').blur();
};
// The first press on the button must unlock, not mute.
$('sound').addEventListener('pointerdown', (e) => e.stopPropagation());
addEventListener('keydown', (e) => { if (e.code === 'KeyM' && !e.repeat) music.toggle(); });

// ---------- entrances ----------
let intro = null; // { n: who is walking out, t: seconds into their walk, age }

const sparkGeo = new THREE.BufferGeometry(), sparkAt = new Float32Array(240 * 3), sparkSpeed = new Float32Array(240 * 3);
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkAt, 3));
const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({ size: 0.16, transparent: true }));
sparks.visible = false;
sparks.frustumCulled = false;
scene.add(sparks);
let sparkLife = 0;
function fireworks(color) {
  for (let i = 0; i < 240; i++) {
    sparkAt.set([i % 2 ? -2.3 : 2.3, -0.6, -16], i * 3);
    sparkSpeed.set([(Math.random() - 0.5) * 2.5, 4 + Math.random() * 6, (Math.random() - 0.5) * 2.5], i * 3);
  }
  sparks.material.color.setHex(color);
  sparks.visible = true;
  sparkLife = 1.6;
}
function moveSparks(dt) {
  if (sparkLife <= 0) { sparks.visible = false; return; }
  sparkLife -= dt;
  for (let i = 0; i < 240; i++) {
    sparkSpeed[i * 3 + 1] -= 9 * dt;
    for (let k = 0; k < 3; k++) sparkAt[i * 3 + k] += sparkSpeed[i * 3 + k] * dt;
  }
  sparks.material.opacity = Math.min(1, sparkLife);
  sparkGeo.attributes.position.needsUpdate = true;
}

function announce(n) {
  const def = match.fighters[n].def;
  intro.n = n;
  intro.t = 0;
  $('entrant').hidden = false;
  $('entrant').style.setProperty('--c', '#' + COLORS[n].toString(16).padStart(6, '0'));
  $('entrant').innerHTML = `<small>${playerName(n)} · now entering</small><strong></strong><small></small>`;
  $('entrant').querySelector('strong').textContent = def.name;
  $('entrant').querySelectorAll('small')[1].textContent = 'Finisher: ' + def.finisher;
  music.play(def.id);
  fireworks(def.color);
  tone(70, 0.8, 'sawtooth', 0.25, 0.4);
  hype = 1;
}

function beginFight() {
  intro = null;
  $('entrant').hidden = true;
  $('hud').hidden = false;
  $('touch').hidden = !!pads.some(Boolean) || !matchMedia('(pointer: coarse)').matches;
  held.clear();
  pressed = [];
  pads.forEach((p) => { if (p) p.presses = []; });
  music.play('fight');
  banner('FIGHT!', 1.2);
  for (const n of [0, 1]) setTimeout(() => tone(880, 0.5, 'triangle', 0.25, 1), n * 180); // the bell
  lobby();
}

function runEntrances(time, dt) {
  intro.t += dt;
  intro.age += dt;
  // Any button skips, after a moment so the Start press doesn't count.
  const asked = pressed.length > 0 || pads.some((p) => p && p.presses.length);
  pressed = [];
  pads.forEach((p) => { if (p) p.presses = []; });
  if (asked && intro.age > 1) return beginFight();
  if (intro.t >= ENTRANCE_TIME) {
    if (intro.n + 1 >= match.fighters.length) return beginFight();
    announce(intro.n + 1);
  }
  match.fighters.forEach((f, i) => {
    models[i].root.visible = i <= intro.n;
    if (i > intro.n) return;
    const at = i === intro.n ? walkIn(intro.t, f) : { x: f.x, y: 0, z: f.z, yaw: f.yaw, walking: false, taunt: false };
    const actor = { ...f, x: at.x, z: at.z, yaw: at.yaw, walking: at.walking, state: 'idle' };
    pose(models[i], actor, { ...match, winner: at.taunt ? i : null }, i, time, dt);
    models[i].root.position.y = at.y;
  });
}

const randomDef = (taken) => {
  const left = ROSTER.filter((d) => !taken.includes(d));
  const from = left.length ? left : ROSTER;
  return from[Math.floor(Math.random() * from.length)];
};

function startFromPads() {
  const joined = pads.map((p, slot) => (p ? slot : null)).filter((slot) => slot !== null);
  start(joined, joined.map((slot) => pads[slot].pick));
}

// Body figure whose parts turn from blue to yellow to red as they take punishment.
const FIGURE = `<svg viewBox="0 0 40 64" aria-hidden="true">
  <circle data-part="head" cx="20" cy="8" r="7"/>
  <path data-part="body" d="M11 17h18l-2 22H13z"/>
  <path data-part="arms" d="M9 17l-7 17 5 2 6-13zM31 17l7 17-5 2-6-13z"/>
  <path data-part="legs" d="M13 41h6l-1 22h-7zM21 41h6l2 22h-7z"/></svg>`;
const hurtColor = (pain) => (pain < 15 ? '#1e9bff' : pain < 35 ? '#e5c619' : pain < 60 ? '#f97316' : '#dc2626');

function buildHud() {
  const plates = match.fighters.map((f, i) => {
    const plate = document.createElement('div');
    plate.className = `plate p${i}` + (i % 2 ? ' right' : '');
    plate.style.setProperty('--c', '#' + COLORS[i].toString(16).padStart(6, '0'));
    plate.innerHTML = `<div class="figure">${FIGURE}</div>
      <div class="info"><div class="name"></div>
        <div class="row"><span class="tag"></span><div class="bar hp"><i></i></div></div>
        <div class="row"><div class="bar st"><i></i></div></div>
        <div class="bolts">${'<i></i>'.repeat(5)}</div></div>`;
    return plate;
  });
  const left = Object.assign(document.createElement('div'), { id: 'left' });
  const clock = Object.assign(document.createElement('div'), { id: 'clock' });
  $('hud').replaceChildren(...plates, left, clock);
  $('hud').dataset.n = plates.length;
}

// players: who is at the controls; picks: their wrestlers. The computer fills empty places.
function start(players, picks) {
  unlockAudio();
  seats = [...players];
  const defs = [...picks];
  while (seats.length < Math.max(2, wanted)) { seats.push(null); defs.push(randomDef(defs)); }
  match = createMatch(...defs);
  match.covering = []; // who is pinning whom, kept for drawing after the count
  ai = defs.map(() => createAI());
  pads.forEach((p) => { if (p) p.presses = []; });
  models.forEach((m) => scene.remove(m.root));
  models = match.fighters.map((f, i) => {
    const model = createModel(LOOKS[f.def.id]);
    // Coloured ring under each player, so twins can be told apart.
    mesh(model.root, new THREE.RingGeometry(0.5, 0.6, 32).rotateX(-Math.PI / 2), COLORS[i], 0, 0.015, 0).castShadow = false;
    scene.add(model.root);
    return model;
  });
  buildHud();
  held.clear(); pressed = []; overTime = 0;
  $('menu').hidden = true;
  $('hud').hidden = true;
  // Touch players get a Skip button instead of the pad while the walk-ins play.
  $('touch').hidden = true;
  $('banner').textContent = '';
  intro = { n: 0, t: 0, age: 0 };
  announce(0);
}

for (const button of document.querySelectorAll('#count button')) {
  button.onclick = () => {
    wanted = Number(button.dataset.n);
    for (const b of $('count').querySelectorAll('button')) b.classList.toggle('on', b === button);
    button.blur();
  };
}

for (const def of ROSTER) {
  const button = document.createElement('button');
  button.style.setProperty('--c', '#' + def.color.toString(16).padStart(6, '0'));
  button.innerHTML = `<strong>${def.name}</strong>${def.style}<br><small>Finisher: ${def.finisher}</small>`;
  button.onclick = () => { button.blur(); if (!pads.some(Boolean)) start(['keys'], [def]); };
  $('roster').append(button);
}

const padOf = (n) => (typeof seats[n] === 'number' ? pads[seats[n]] : null);
function playerName(n) {
  if (padOf(n)) return 'P' + (seats[n] + 1);
  return seats[n] === 'keys' ? 'YOU' : 'COM';
}

function inputFor(n) {
  const pad = padOf(n);
  if (pad) {
    const action = pad.presses.find((a) => Object.values(ACTIONS).includes(a)) || null;
    const mash = pad.presses.length > 0;
    pad.presses = [];
    return { x: pad.x, z: pad.z, block: pad.block, action, mash };
  }
  return seats[n] === 'keys' ? playerInput() : think(ai[n], match, n, DT);
}

function promptFor(i, keys) {
  const [space, pinKey, finishKey] = keys;
  if (!match || match.winner !== null) return '';
  const me = match.fighters[i];
  if (me.out) return '';
  if (me.state === 'perch') return `Press ${keys[4]} to DIVE! (${space} climbs down)`;
  if (me.state === 'pinned') return `TAP ${space.toUpperCase()} TO KICK OUT! ${Math.min(99, Math.floor((me.escape / match.pin.need) * 100))}%`;
  if (me.state === 'down') return `Tap ${space} to get up`;
  const grabKey = keys[3];
  if (ladderInReach(match, me)?.up) return `Press ${grabKey} to climb the ladder`;
  if (!match.pin && nearest(match, i, (f) => f.state === 'down' && distance(me, f) <= 1.8)) return `Press ${pinKey} to pin`;
  if (me.gain >= 100) return `GAIN FULL! Get close and press ${finishKey} for ${me.def.finisher}`;
  if (heldBy(match, i)) return `${keys[4]}: swing the ladder. ${grabKey}: stand it up`;
  if (ladderInReach(match, me)) return `Press ${grabKey} to pick up the ladder`;
  if (nearest(match, i, (f) => distance(me, f) <= MOVES.grab.range && tableNear(match, f))) return `Press ${grabKey} to slam them through the table!`;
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
    else if (event.move === 'dive') banner('FROM THE TOP!', 1.5);
    if (padOf(event.target)) tell(seats[event.target], { type: 'buzz', ms: big ? 250 : 60 });
  } else if (event.type === 'block') tone(300, 0.08, 'square', 0.08);
  else if (event.type === 'swing' && event.move === 'finisher') tone(200, 0.45, 'triangle', 0.2, 5);
  else if (event.type === 'count') { banner(String(event.count), 0.8); tone(520, 0.18, 'square', 0.15, 1); hype = 1; }
  else if (event.type === 'table') { banner('THROUGH THE TABLE!', 1.6); shake = 0.5; hype = 1; }
  else if (event.type === 'break') { tone(120, 0.5, 'sawtooth', 0.3, 0.2); tone(700, 0.2, 'square', 0.12, 0.3); }
  else if (event.type === 'pickup') tone(420, 0.1, 'triangle', 0.15, 1.5);
  else if (event.type === 'dive') { tone(300, 0.7, 'triangle', 0.2, 3); hype = 1; }
  else if (event.type === 'fall') banner('KNOCKED OFF!', 1.3);
  else if (event.type === 'kickout') banner('KICK OUT!', 1.2);
  else if (event.type === 'breakup') banner('BROKEN UP!', 1);
  else if (event.type === 'pin') match.covering[event.who] = event.on;
  else if (event.type === 'out' && match.winner === null) banner(`${playerName(event.who)} IS OUT!`, 1.6);
  else if (event.type === 'win') {
    const name = playerName(event.who);
    banner(name === 'YOU' ? '3! YOU WIN!' : `3! ${name} WINS!`, 99);
    music.play(match.fighters[event.who].def.id);
    for (const n of [0, 1, 2]) setTimeout(() => tone(660, 0.5, 'triangle', 0.25, 1), n * 250);
    hype = 1;
  }
}

const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
function updateHud() {
  match.fighters.forEach((f, i) => {
    const plate = $('hud').children[i];
    plate.classList.toggle('out', f.out);
    setText(plate.querySelector('.name'), f.def.name);
    setText(plate.querySelector('.tag'), seats[i] === null ? 'COM' : playerName(i));
    plate.querySelector('.hp i').style.width = f.hp + '%';
    plate.querySelector('.st i').style.width = f.stamina + '%';
    plate.querySelectorAll('.bolts i').forEach((bolt, n) => bolt.classList.toggle('lit', f.gain >= (n + 1) * 20));
    for (const part of plate.querySelectorAll('[data-part]')) {
      const name = part.dataset.part;
      part.style.fill = hurtColor(name === 'arms' ? f.pain.body * 0.6 : f.pain[name]);
    }
  });
  const standing = match.fighters.filter((f) => !f.out).length;
  $('left').hidden = match.fighters.length < 3;
  if ($('left').dataset.n !== String(standing)) { $('left').dataset.n = standing; $('left').innerHTML = `LEFT<b>${standing}</b>`; }
  const t = Math.floor(match.time);
  setText($('clock'), `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
  // Phone players read their hints on their own phone.
  const keys = $('touch').hidden ? ['Space', 'P', 'I', 'L', 'J'] : ['Block', 'Pin', 'Finisher', 'Grab', 'Punch'];
  const text = seats[0] === 'keys' ? promptFor(0, keys) : '';
  if ($('prompt').textContent !== text) $('prompt').textContent = text;
}

const DT = 1 / 60;
let last = performance.now(), acc = 0;
const focus = new THREE.Vector3();

// The referee keeps out of the way, and drops beside a pin to count it.
function moveReferee(time, dt) {
  const pin = match?.pin;
  let x = -3.8, z = -3.2, yaw = 0.8;
  if (pin) {
    const f = match.fighters[pin.on];
    x = THREE.MathUtils.clamp(f.x - 1.5, -4.4, 4.4);
    z = THREE.MathUtils.clamp(f.z - 0.6, -4.4, 4.4);
  }
  const pos = referee.root.position, step_ = Math.min(1, dt * (pin ? 7 : 2));
  if (match && !pin) {
    const mx = match.fighters.reduce((n, f) => n + f.x, 0) / match.fighters.length;
    x = mx > 0 ? -3.8 : 3.8;
    yaw = mx > 0 ? 0.8 : -0.8;
  }
  // Walk round the table, not through it.
  const table = match?.props.find((p) => p.type === 'table' && !p.broken);
  if (table) {
    const d = Math.hypot(pos.x - table.x, pos.z - table.z) || 1;
    if (d < 1.2) { x = table.x + ((pos.x - table.x) / d) * 1.5; z = table.z + ((pos.z - table.z) / d) * 1.5; }
  }
  const walking = Math.hypot(x - pos.x, z - pos.z) > 0.3;
  pos.x += (x - pos.x) * step_;
  pos.z += (z - pos.z) * step_;
  if (pin) yaw = Math.atan2(match.fighters[pin.on].x - pos.x, match.fighters[pin.on].z - pos.z);
  referee.root.rotation.y = yaw;
  const swing = walking ? Math.sin(time * 9) * 0.5 : 0;
  const slap = pin ? Math.abs(Math.sin((pin.t / 0.9) * Math.PI)) : 0;
  referee.body.position.y = pin ? -0.42 : 0;
  referee.torso.rotation.x = pin ? 0.9 : 0.05;
  referee.legs.forEach((leg, n) => {
    leg.top.rotation.x = pin ? -1.3 : (n ? -swing : swing);
    leg.bottom.rotation.x = pin ? 1.9 : 0.1;
  });
  referee.arms.forEach((arm, n) => {
    arm.top.rotation.x = pin && n ? -2.2 + slap * 1.6 : (n ? swing : -swing) * 0.6;
    arm.bottom.rotation.x = -0.3;
  });
}

// True while someone is on or off the ladder, so the camera can make room.
const aloft = () => !!match && match.fighters.some((f) => ['climb', 'perch', 'dive'].includes(f.state));

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const time = now / 1000;
  showSound();
  $('skip').hidden = !intro;
  moveSparks(dt);
  referee.root.visible = !intro; // keep the entrance shot clear
  if ($('menu').hidden === false && (!match || overTime > 3.5)) music.play('menu');
  if (intro) {
    runEntrances(time, dt);
    acc = 0;
  }
  if (match && !intro) {
    acc += dt;
    while (acc >= DT) {
      acc -= DT;
      if (match.winner === null) {
        step(match, match.fighters.map((f, n) => inputFor(n)), DT);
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
    const alive = match.fighters.filter((f) => !f.out);
    const mean = (key) => alive.reduce((sum, f) => sum + f[key], 0) / alive.length;
    focus.lerp(new THREE.Vector3(mean('x'), aloft() ? 1.9 : 0.6, mean('z')), Math.min(1, dt * 4));
  } else if (!match) {
    focus.set(0, 0.8, 0);
  }
  if (match) drawProps(dt);
  if (intro && playing()) lobby();
  // Pull back on narrow screens and when the fighters are far apart.
  const alive = match ? match.fighters.filter((f) => !f.out) : [];
  const spread = match ? Math.max(0, ...alive.flatMap((a) => alive.map((b) => distance(a, b)))) : 6;
  const reach = (6.5 + spread * 0.55 + (aloft() ? 2.2 : 0)) * Math.max(1, 1.25 / camera.aspect);
  const sway = match ? 0 : Math.sin(time * 0.2) * 5;
  if (intro) {
    // Low shot from the ring side, following whoever is walking out.
    const at = models[intro.n].root.position, back = Math.max(1, 1.2 / camera.aspect);
    camera.position.lerp(new THREE.Vector3(at.x + 2.6 * back, 1.9, at.z + 5.4 * back), Math.min(1, dt * (intro.t < 0.2 ? 30 : 4)));
    focus.set(at.x, at.y + 1.2, at.z);
  } else {
    camera.position.lerp(new THREE.Vector3(focus.x * 0.4 + sway, reach * 0.68, focus.z * 0.5 + reach * 0.92), Math.min(1, dt * 3));
  }
  camera.lookAt(focus);
  camera.position.x += (Math.random() - 0.5) * shake;
  camera.position.y += (Math.random() - 0.5) * shake;
  shake = Math.max(0, shake - dt * 1.2);
  hype = Math.max(0, hype - dt * 0.35);
  if (bannerTime > 0 && (bannerTime -= dt) <= 0) $('banner').textContent = '';
  moveReferee(time, dt);
  animateCrowd(time, hype);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
lobby();
connectScreen();
