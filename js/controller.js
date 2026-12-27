// Phone side: pick a wrestler, then send stick and button input to the screen.
import { ROSTER } from './combat.js';
import { joinPad } from './net.js';

const $ = (id) => document.getElementById(id);
const room = new URLSearchParams(location.search).get('room');
const input = { x: 0, z: 0, block: false };
let link = null, pick = null;

const send = (data) => link?.send(data);
const sendMove = () => send({ type: 'move', ...input });

const PROBLEMS = {
  full: 'This game already has 2 players',
  gone: 'Game not found. Scan the code on the screen again.',
  retry: 'Reconnecting…',
};
function closed(reason) {
  $('lobby').hidden = $('play').hidden = true;
  $('who').textContent = PROBLEMS[reason];
  $('status').textContent = '';
}

function receive(m) {
  if (m.type === 'joined') {
    $('who').textContent = `You are Player ${m.slot + 1}`;
    $('lobby').hidden = false;
    if (pick) send({ type: 'pick', id: pick });
  } else if (m.type === 'screen') {
    $('lobby').hidden = m.playing;
    $('play').hidden = !m.playing;
    $('go').disabled = !m.canStart;
    $('status').textContent = m.text;
  } else if (m.type === 'buzz') {
    navigator.vibrate?.(m.ms);
  }
}

for (const def of ROSTER) {
  const button = document.createElement('button');
  button.textContent = `${def.name} · ${def.style}`;
  button.onclick = () => {
    pick = def.id;
    for (const b of $('roster').children) b.classList.toggle('on', b === button);
    send({ type: 'pick', id: pick });
  };
  $('roster').append(button);
}
$('go').onclick = () => send({ type: 'start' });

for (const button of document.querySelectorAll('#acts button')) {
  const block = 'block' in button.dataset;
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    button.classList.add('on');
    if (block) { input.block = true; sendMove(); }
    send({ type: 'press', action: button.dataset.action || null });
  });
  const release = () => {
    button.classList.remove('on');
    if (block && input.block) { input.block = false; sendMove(); }
  };
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
}

// Stick: drag anywhere in the left pad; distance from the middle sets direction.
const stick = $('stick');
let finger = null;
function drag(e) {
  if (e.pointerId !== finger) return;
  const r = stick.getBoundingClientRect();
  let x = (e.clientX - r.left - r.width / 2) / 60, z = (e.clientY - r.top - r.height / 2) / 60;
  const len = Math.hypot(x, z);
  if (len > 1) { x /= len; z /= len; }
  $('knob').style.transform = `translate(${x * 50}px, ${z * 50}px)`;
  // Small dead zone so a resting thumb does not walk.
  input.x = len < 0.25 ? 0 : Math.round(x * 100) / 100;
  input.z = len < 0.25 ? 0 : Math.round(z * 100) / 100;
  sendMove();
}
function lift(e) {
  if (e && e.pointerId !== finger) return;
  finger = null;
  input.x = input.z = 0;
  $('knob').style.transform = '';
  sendMove();
}
stick.addEventListener('pointerdown', (e) => { e.preventDefault(); finger = e.pointerId; stick.setPointerCapture(finger); drag(e); });
stick.addEventListener('pointermove', drag);
stick.addEventListener('pointerup', lift);
stick.addEventListener('pointercancel', lift);
document.addEventListener('visibilitychange', () => { if (document.hidden) { input.block = false; lift(); } });
document.addEventListener('contextmenu', (e) => e.preventDefault());

// iPhone Safari zooms even when the page asks it not to: two thumbs look like a
// pinch and fast taps look like a double-tap. Cancel both. Pointer events, which
// drive the controls, still arrive; the lobby keeps its normal taps.
const stop = (e) => e.preventDefault();
for (const type of ['gesturestart', 'gesturechange', 'touchmove', 'dblclick']) {
  document.addEventListener(type, stop, { passive: false });
}
for (const type of ['touchstart', 'touchend']) $('play').addEventListener(type, stop, { passive: false });

link = joinPad(room, { data: receive, closed });
