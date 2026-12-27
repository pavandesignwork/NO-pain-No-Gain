// Original theme tunes, played by the browser's synthesiser. No audio files.
// Each pattern is 16 steps per bar; numbers are semitones above A (55 Hz), '.' is a rest.
const bars = (text) => text.trim().split(/\s+/).map((n) => (n === '.' ? null : Number(n)));

export const TRACKS = {
  menu: { bpm: 96, volume: 0.7,
    bass: bars('0 . . . 0 . . . 3 . . . 5 . . . -4 . . . -4 . . . -2 . . . 2 . . .'),
    lead: bars('24 . 27 . 31 . 27 . 29 . . . 27 . . . 20 . 24 . 27 . 24 . 26 . . . 29 . . .'),
    kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.' },
  // Iron Mule: slow, heavy stomp.
  mule: { bpm: 84, volume: 1,
    bass: bars('0 0 . 0 . . 3 . 0 0 . 0 . . -2 . 0 0 . 0 . . 3 . 5 . 3 . 1 . -2 .'),
    lead: bars('12 . . . . . . . 15 . . . 13 . . . 12 . . . . . . . 17 . 15 . 13 . 10 .'),
    kick: 'x..x....x..x....', snare: '....x.......x..x', hat: 'x...x...x...x...' },
  // Neon Viper: fast and electric.
  viper: { bpm: 140, volume: 0.85,
    bass: bars('5 . 17 5 . 5 17 . 8 . 20 8 . 8 20 . 3 . 15 3 . 3 15 . 10 . 22 10 12 . 24 12'),
    lead: bars('29 32 36 32 29 32 36 . 32 36 39 36 32 36 39 . 27 31 34 31 27 31 34 . 34 . 36 . 39 . 41 .'),
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'xxx.xxx.xxx.xxxx' },
  // Grandpa Thunder: a rolling boogie.
  thunder: { bpm: 112, volume: 0.9,
    bass: bars('3 . 7 . 10 . 12 . 13 . 12 . 10 . 7 . 8 . 12 . 15 . 17 . 10 . 14 . 17 . 14 .'),
    lead: bars('. . 27 . . . 27 30 . . 31 . 27 . . . . . 32 . . . 32 35 34 . 31 . 29 . . .'),
    kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx' },
  fight: { bpm: 124, volume: 0.45,
    bass: bars('0 . 0 12 0 . 0 . 0 . 0 12 3 . 5 . -4 . -4 8 -4 . -4 . -2 . -2 10 -2 . 2 .'),
    lead: bars('. . . . . . . . 24 . . . . . . . . . . . . . . . 22 . . . 26 . . .'),
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.' },
};

let ctx = null, out = null, noise = null, timer = null;
let track = null, name = null, step_ = 0, next = 0, muted = false;
try { muted = localStorage.getItem('npng-muted') === '1'; } catch { /* storage blocked */ }

const hz = (n) => 55 * Math.pow(2, n / 12);

function note(type, freq, at, length, volume, endFreq = freq) {
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  osc.frequency.exponentialRampToValueAtTime(endFreq, at + length);
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + length);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + length);
}

function hiss(at, length, volume, cutoff) {
  const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  src.buffer = noise;
  filter.type = 'highpass';
  filter.frequency.value = cutoff;
  gain.gain.setValueAtTime(volume, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + length);
  src.connect(filter).connect(gain).connect(out);
  src.start(at);
  src.stop(at + length);
}

// Queue the notes that fall in the next fraction of a second.
function schedule() {
  if (!track || ctx.state !== 'running') return;
  const length = 60 / track.bpm / 4, v = track.volume;
  if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
  while (next < ctx.currentTime + 0.2) {
    const bass = track.bass[step_ % track.bass.length], lead = track.lead[step_ % track.lead.length], s = step_ % 16;
    if (bass !== null) note('sawtooth', hz(bass), next, length * 1.6, 0.09 * v);
    if (lead !== null) note('square', hz(lead), next, length * 1.8, 0.035 * v);
    if (track.kick[s] === 'x') note('sine', 130, next, 0.16, 0.3 * v, 40);
    if (track.snare[s] === 'x') hiss(next, 0.12, 0.13 * v, 1500);
    if (track.hat[s] === 'x') hiss(next, 0.035, 0.05 * v, 7000);
    next += length;
    step_ += 1;
  }
}

export const music = {
  attach(context) {
    if (ctx === context || !context) return;
    ctx = context;
    out = ctx.createGain();
    out.gain.value = muted ? 0 : 1;
    out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    timer ||= setInterval(schedule, 50);
  },
  play(wanted) {
    if (wanted === name) return;
    name = wanted;
    track = TRACKS[wanted] || null;
    step_ = 0;
    next = 0;
  },
  get playing() { return name; },
  get muted() { return muted; },
  toggle() {
    muted = !muted;
    if (out) out.gain.value = muted ? 0 : 1;
    try { localStorage.setItem('npng-muted', muted ? '1' : '0'); } catch { /* storage blocked */ }
  },
};
