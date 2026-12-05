/* Short sound effects (chest opening, nudge, league climb) played with Web Audio so they start at an exact moment.
   preloadSfx(name)   fetch + decode once (cached)
   playSfx(name)      start it now; if it is still loading it starts as soon as it is ready (up to 700 ms later) */
import chestUrl from './assets/chest_open.mp3';
import nudgeUrl from './assets/nudge.mp3';
import leagueUrl from './assets/league_up.mp3';
import lpLoopUrl from './assets/lp_loop.wav';
import lpGoUrl from './assets/lp_go.wav';
import timerEndUrl from './assets/timer_end.mp3';
import cxT1 from './assets/cx_t1.wav';
import cxT2 from './assets/cx_t2.wav';
import cxT3 from './assets/cx_t3.wav';
import cxUp1 from './assets/cx_up1.wav';
import cxUp2 from './assets/cx_up2.wav';
import cxOpen from './assets/cx_open.wav';
import cxGems from './assets/cx_gems.wav';
import cxEpic from './assets/cx_epic.wav';

const URLS = { chest: chestUrl, nudge: nudgeUrl, league: leagueUrl, lpLoop: lpLoopUrl, lpGo: lpGoUrl, timerEnd: timerEndUrl, cxT1, cxT2, cxT3, cxUp1, cxUp2, cxOpen, cxGems, cxEpic };
let AC = null;
const BUF = {}, LOAD = {};
const ctx = () => {
  if (AC) return AC;
  const C = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!C) return null;
  try { AC = new C({ latencyHint: 'interactive' }); } catch (e) { try { AC = new C(); } catch (e2) { AC = null; } }
  return AC;
};
export function preloadSfx(name) {
  if (BUF[name]) return Promise.resolve(BUF[name]);
  if (LOAD[name]) return LOAD[name];
  const c = ctx();
  if (!c || !URLS[name]) return Promise.resolve(null);
  LOAD[name] = fetch(URLS[name]).then((r) => r.arrayBuffer())
    .then((b) => new Promise((res, rej) => { const p = c.decodeAudioData(b, res, rej); if (p && p.catch) p.catch(rej); }))
    .then((buf) => { BUF[name] = buf; return buf; })
    .catch(() => { LOAD[name] = null; return null; });
  return LOAD[name];
}
/* Fade a playing sound out quickly (no click) so two chest sounds never pile on top of each other. */
export function fadeSfx(s, ms = 45) {
  try {
    if (!s || !s._g) return;
    const c = ctx(), t = c.currentTime, g = s._g.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + ms / 1000);
    s.stop(t + ms / 1000 + .02);
  } catch (e) { /* already stopped */ }
}
export function playSfx(name, volume = 1, rate = 1) {
  const c = ctx();
  if (!c) return null;
  try { if (c.state === 'suspended') c.resume(); } catch (e) { /* ignore */ }
  const start = (buf) => {
    if (!buf) return null;
    try {
      const s = c.createBufferSource(), g = c.createGain();
      s.buffer = buf; s.playbackRate.value = rate; g.gain.value = volume; s.connect(g); g.connect(c.destination); s.start(0);
      s._g = g;
      return s;
    } catch (e) { return null; }
  };
  if (BUF[name]) return start(BUF[name]);
  const t0 = Date.now();
  preloadSfx(name).then((buf) => { if (buf && Date.now() - t0 < 700) start(buf); });
  return null;
}

/* ---- Learning path sounds: a looping sound while a lesson card is open, and a hit when you press CONTINUE ----
   Both clips are decoded ahead of time and the audio engine is woken by the very first touch anywhere, so
   playing them later starts on the next audio frame (no waiting for loading or for the engine to start). */
let LOOP = null, LOOP_WANT = '';
const wake = () => {
  const c = ctx();
  if (!c) return;
  try { if (c.state === 'suspended') c.resume(); } catch (e) { /* ignore */ }
  try { const b = c.createBuffer(1, 1, 22050), s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start(0); } catch (e) { /* ignore */ }
};
if (typeof window !== 'undefined') {
  const once = () => { wake(); window.removeEventListener('pointerdown', once, true); window.removeEventListener('touchstart', once, true); };
  window.addEventListener('pointerdown', once, true);
  window.addEventListener('touchstart', once, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) loopStop(30); else wake(); });
}
export function sfxWake() { wake(); }
export function loopStart(name, volume = 1, fadeMs = 25) {
  if (LOOP && !LOOP.stopping && LOOP.name === name) return true; // already playing: keep it going
  const c = ctx();
  if (!c) return false;
  try { if (c.state === 'suspended') c.resume(); } catch (e) { /* ignore */ }
  LOOP_WANT = name;
  const begin = (buf) => {
    if (!buf || LOOP_WANT !== name) return;
    if (LOOP && !LOOP.stopping && LOOP.name === name) return;
    try {
      if (LOOP) { try { LOOP.s.stop(); } catch (e) { /* ignore */ } LOOP = null; }
      const s = c.createBufferSource(), g = c.createGain(), t = c.currentTime;
      s.buffer = buf; s.loop = true; s.loopStart = 0; s.loopEnd = buf.duration;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(volume, t + fadeMs / 1000);
      s.connect(g); g.connect(c.destination); s.start(0);
      LOOP = { name, s, g, stopping: false };
    } catch (e) { LOOP = null; }
  };
  if (BUF[name]) begin(BUF[name]);
  else { const t0 = Date.now(); preloadSfx(name).then((buf) => { if (Date.now() - t0 < 2000) begin(buf); }); }
  return true;
}
export function loopStop(fadeMs = 60) {
  LOOP_WANT = '';
  const L = LOOP;
  if (!L || L.stopping) return;
  L.stopping = true;
  const c = ctx();
  try {
    const t = c.currentTime, f = Math.max(0.01, fadeMs / 1000);
    L.g.gain.cancelScheduledValues(t);
    L.g.gain.setValueAtTime(L.g.gain.value, t);
    L.g.gain.linearRampToValueAtTime(0, t + f);
    L.s.stop(t + f + 0.03);
  } catch (e) { try { L.s.stop(); } catch (e2) { /* ignore */ } }
  setTimeout(() => { if (LOOP === L) LOOP = null; }, fadeMs + 80);
}
export function loopPlaying() { return !!(LOOP && !LOOP.stopping); }
export function sfxReady(name) { return !!BUF[name]; }


/* ---- Focus timer: the last 10 seconds ----
   dreadStart(secondsLeft) schedules the whole countdown on the audio clock (so it stays exact even if the screen is busy):
   a clock that ticks once a second, then faster and faster, under a dark growing drone and, in the last
   3 seconds, a rising alarm siren. It ends the very moment the timer reaches zero. dreadStop() cuts it at once. */
let DREAD = null, NOISE = null;
const noiseBuf = (c) => {
  if (NOISE && NOISE.sampleRate === c.sampleRate) return NOISE;
  const n = Math.floor(c.sampleRate * 0.12), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.2);
  NOISE = b;
  return b;
};
export function dreadActive() { const c = ctx(); return !!(DREAD && c && c.currentTime < DREAD.end + 0.15); }
export function dreadStop() {
  const D = DREAD; DREAD = null;
  if (!D) return;
  const c = ctx();
  try {
    const t = c.currentTime;
    D.master.gain.cancelScheduledValues(t);
    D.master.gain.setValueAtTime(D.master.gain.value, t);
    D.master.gain.linearRampToValueAtTime(0, t + 0.04);
    D.nodes.forEach((n) => { try { n.stop(t + 0.06); } catch (e) { /* ignore */ } });
  } catch (e) { /* ignore */ }
}
export function dreadStart(left) {
  const c = ctx();
  if (!c || !(left > 0.4)) return;
  try { if (c.state === 'suspended') c.resume(); } catch (e) { /* ignore */ }
  dreadStop();
  try {
    const L = Math.min(10.2, left), t0 = c.currentTime + 0.03, end = t0 + L;
    const master = c.createGain(), comp = c.createDynamicsCompressor();
    master.gain.value = 0.9; master.connect(comp); comp.connect(c.destination);
    const nodes = [];
    const prog = (t) => Math.min(1, Math.max(0, 1 - (end - t) / 10)); // 0 at 10 s left, 1 at zero
    // a clock tick or tock: a click of noise plus a short wooden knock
    const tick = (t, k, strong) => {
      const g = c.createGain();
      g.gain.value = (0.32 + 0.68 * prog(t)) * (strong ? 1 : 0.7); g.connect(master);
      const n = c.createBufferSource(); n.buffer = noiseBuf(c);
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = k ? 2400 : 1500; bp.Q.value = 2.2;
      n.connect(bp); bp.connect(g); n.start(t); nodes.push(n);
      const o = c.createOscillator(), og = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(k ? 220 : 150, t); o.frequency.exponentialRampToValueAtTime(k ? 110 : 70, t + 0.09);
      og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.9, t + 0.004); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      o.connect(og); og.connect(g); o.start(t); o.stop(t + 0.14); nodes.push(o);
    };
    let i = 0;
    for (let s = L; s > 0.12; ) {
      const frac = s - Math.floor(s);
      tick(end - s, i % 2, frac < 0.06 || frac > 0.94);
      i++;
      s -= s > 5 ? 1 : s > 3 ? 0.5 : 0.25; // faster and faster
    }
    // dark drone: slightly out-of-tune low saws that swell
    const dg = c.createGain(), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(140, t0); lp.frequency.exponentialRampToValueAtTime(520, end);
    dg.gain.setValueAtTime(0.0001, t0); dg.gain.exponentialRampToValueAtTime(0.5, end - 0.05);
    lp.connect(dg); dg.connect(master);
    [55, 58.3, 82.4].forEach((f, j) => {
      const o = c.createOscillator(); o.type = j === 2 ? 'square' : 'sawtooth';
      o.frequency.setValueAtTime(f, t0); o.frequency.linearRampToValueAtTime(f * 0.92, end);
      const og = c.createGain(); og.gain.value = j === 2 ? 0.18 : 0.4;
      o.connect(og); og.connect(lp); o.start(t0); o.stop(end + 0.05); nodes.push(o);
    });
    // the siren in the last 3 seconds
    if (L > 0.9) {
      const st = Math.max(t0, end - 3), si = c.createOscillator(), sg = c.createGain(), sw = c.createOscillator(), swg = c.createGain();
      si.type = 'sawtooth'; si.frequency.setValueAtTime(380, st); si.frequency.exponentialRampToValueAtTime(1250, end);
      sw.type = 'square'; sw.frequency.setValueAtTime(5, st); sw.frequency.linearRampToValueAtTime(14, end); swg.gain.value = 0.5;
      sg.gain.setValueAtTime(0.0001, st); sg.gain.linearRampToValueAtTime(0.5, st + 0.4);
      const am = c.createGain(); am.gain.value = 0.5; sw.connect(swg); swg.connect(am.gain);
      const sl = c.createBiquadFilter(); sl.type = 'lowpass'; sl.frequency.value = 2600;
      si.connect(am); am.connect(sg); sg.connect(sl); sl.connect(master);
      si.start(st); si.stop(end + 0.05); sw.start(st); sw.stop(end + 0.05); nodes.push(si, sw);
    }
    master.gain.setValueAtTime(0.9, end - 0.02); master.gain.linearRampToValueAtTime(0.0001, end + 0.06);
    DREAD = { master, nodes, end };
  } catch (e) { DREAD = null; }
}
