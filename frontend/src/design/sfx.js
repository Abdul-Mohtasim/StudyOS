/* Short sound effects (chest opening, nudge, league climb) played with Web Audio so they start at an exact moment.
   preloadSfx(name)   fetch + decode once (cached)
   playSfx(name)      start it now; if it is still loading it starts as soon as it is ready (up to 700 ms later) */
import chestUrl from './assets/chest_open.mp3';
import nudgeUrl from './assets/nudge.mp3';
import leagueUrl from './assets/league_up.mp3';
import lpLoopUrl from './assets/lp_loop.wav';
import lpGoUrl from './assets/lp_go.wav';

const URLS = { chest: chestUrl, nudge: nudgeUrl, league: leagueUrl, lpLoop: lpLoopUrl, lpGo: lpGoUrl };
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
export function playSfx(name, volume = 1) {
  const c = ctx();
  if (!c) return null;
  try { if (c.state === 'suspended') c.resume(); } catch (e) { /* ignore */ }
  const start = (buf) => {
    if (!buf) return null;
    try {
      const s = c.createBufferSource(), g = c.createGain();
      s.buffer = buf; g.gain.value = volume; s.connect(g); g.connect(c.destination); s.start(0);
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
