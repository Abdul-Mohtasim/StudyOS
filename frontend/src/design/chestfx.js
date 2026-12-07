/* The chest opening, copied from the reference videos.
   Three kinds of chest page: a purple one (Early Bird / Night Owl), a blue RARE one and an orange MEGA one.
   - The chest shakes all the time with a steady hard buzz; knock on it 3 times (tap anywhere) and it opens.
   - Every knock is stronger than the one before. The prize is only asked from the server on the third knock, so nothing is lost
     if the player leaves before opening.
   - Opening: the lid pops, light and sparkles, the page goes dark, the prize pops in, bubbles flood the screen and the prize page
     (with bubbles that rise, pop and come back) takes over. Every pop and every new bubble has a small haptic tap.

   const fx = createChestFx({ host, hap, esc, call, icons, toast, setBack, opened, failed, done });
   fx.open('early' | 'night' | 'rare' | 'mega' | 'league' | 'streak7' ...)

   call(kind)  -> Promise<{ ok, reward, message }>   (the server decides the prize)
   icons()     -> { gem, freeze } svg strings
   done()      -> called when the player taps CONTINUE */
import cCl from './assets/cx_c_closed.png';
import cTp from './assets/cx_c_tap.png';
import cO2 from './assets/cx_c_open2.png';
import rCl from './assets/cx_r_closed.png';
import rTp from './assets/cx_r_tap.png';
import rO2 from './assets/cx_r_open2.png';
import eCl from './assets/cx_e_closed.png';
import eTp from './assets/cx_e_tap.png';
import eO2 from './assets/cx_e_open2.png';
import cLid from './assets/cx_c_lid.png';
import cBase from './assets/cx_c_base.png';
import cIn from './assets/cx_c_in.png';
import rLid from './assets/cx_r_lid.png';
import rBase from './assets/cx_r_base.png';
import rIn from './assets/cx_r_in.png';
import eLid from './assets/cx_e_lid.png';
import eBase from './assets/cx_e_base.png';
import eIn from './assets/cx_e_in.png';
import potionUrl from './assets/potion.png';
import { playSfx, preloadSfx, fadeSfx, loopStart, loopStop } from './sfx.js';
const CX_SOUNDS = ['cxT1', 'cxT2', 'cxT3', 'cxUp1', 'cxUp2', 'cxOpen', 'cxGems', 'cxEpic'];
import { translate as tr } from '../i18n';

const STAR = '<svg viewBox="-1 -1 2 2" aria-hidden="true"><path d="M0 -1Q.09 -.09 1 0Q.09 .09 0 1Q-.09 .09 -1 0Q-.09 -.09 0 -1Z" fill="currentColor"/></svg>';
const BOLT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.6 2.6 5.2 13.1c-.5.6-.1 1.5.7 1.5h4.2l-1.3 6.2c-.2.8.8 1.2 1.3.6l8.6-10.6c.5-.6.1-1.5-.7-1.5h-4.2l1.2-5.7c.2-.8-.8-1.2-1.4-.5z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V5M5.5 11.5L12 5l6.5 6.5" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const rnd = (a, b) => a + Math.random() * (b - a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/* The three chests, split at the seam between the lid and the body (rows measured from the art, in image pixels).
   [lid picture, body picture (starts 5 px above the seam so the two overlap), inside-of-the-open-lid picture, fully open picture] */
const OPEN_ART = { c: [cLid, cBase, cIn, cO2], r: [rLid, rBase, rIn, rO2], e: [eLid, eBase, eIn, eO2] };
const OPEN_DIM = { c: { w: 374, h: 288, s: 160, b: 155 }, r: { w: 374, h: 288, s: 160, b: 155 }, e: { w: 372, h: 301, s: 158, b: 153 } };
const hexA = (h, a) => { const v = parseInt(h.slice(1), 16); return `rgba(${v >> 16},${(v >> 8) & 255},${v & 255},${a})`; };
const OPEN_COL = { c: ['#ffb347', '#fff0b8'], r: ['#ffd23f', '#fff6c8'], e: ['#b66bff', '#f1dcff'] };
/* The lid is a spring: it starts slowly (the hinge creaks), swings up fast, overshoots a little and settles. x(0)=0, x'(0)=0. */
export const lidSpring = (t) => 1 - Math.exp(-4.5 * t) * (Math.cos(6.5 * t) + (4.5 / 6.5) * Math.sin(6.5 * t));
/* One flying piece (coin, gem or star) as keyframes: gravity, spin, and a fade at the end. All numbers are in px for a chest W px wide.
   r = random(). Pure function (no DOM), so it can be tested. */
export function flyKeys(ox, oy, W, r = Math.random, flip = false) {
  const ang = -Math.PI / 2 + (r() - .5) * 1.7, sp = (1.5 + r() * 1.2) * W, vx = Math.cos(ang) * sp * .55, vy = Math.sin(ang) * sp, g = 3.2 * W;
  const T = .8 + r() * .3, spin = (r() - .5) * 900, M = 12, kf = [];
  for (let i = 0; i <= M; i++) {
    const t = (i / M) * T;
    kf.push({ offset: i / M, x: ox + vx * t, y: oy + vy * t + .5 * g * t * t, rot: spin * t, sx: flip ? Math.cos(t * 14) : 1,
      s: i === 0 ? .3 : i < 3 ? 1 : 1 - .35 * (i / M), o: i === 0 ? 0 : i < M - 4 ? 1 : Math.max(0, (M - i) / 4) });
  }
  return { kf, ms: T * 1000 };
}

/* Device quality: 1 = normal, .5 = a weaker phone (little memory or few cores). On a weaker phone there are about half as many stars,
   dust specks and flying pieces, and the stars do not twinkle, so the animation stays at full frame rate. Pure function (testable). */
export const qualityOf = (mem, cores) => ((mem && mem <= 3) || (cores && cores <= 4) ? .5 : 1);
const QL = (() => { try { return qualityOf(navigator.deviceMemory, navigator.hardwareConcurrency); } catch (e) { return 1; } })();
/* The pictures used by the opening are decoded once, before the first tap, so the lid never waits for an image. */
const WARM = [];
const warmArt = () => {
  if (WARM.length) return;
  [cLid, cBase, cIn, cO2, rLid, rBase, rIn, rO2, eLid, eBase, eIn, eO2, cTp, rTp, eTp].forEach((u) => { const i = new Image(); i.src = u; WARM.push(i); if (i.decode) i.decode().catch(() => {}); });
};
/* Sound switch (set by the app before each opening). When off, no recorded or synthesized chest sound plays. */
let MUTE = false;
const escH = (s) => String(s == null ? '' : s).split('&').join('&amp;').split('<').join('&lt;').split('>').join('&gt;').split('"').join('&quot;').split("'").join('&#39;');
const TIER_NAMES = ['COMMON', 'RARE', 'EPIC'];
const RAR = { common: ['#8fd3ff', '#2b8cc9', 'COMMON'], rare: ['#d6b8ff', '#7a4fd0', 'RARE'], legendary: ['#ffe27a', '#e08a00', 'LEGENDARY'] };
const CAT_LABEL = { avatar: 'Flame accessory', outfit: 'Flame outfit', deco: 'Profile decoration', frame: 'Profile frame', room: 'Focus Room', ambient: 'Ambient sound', quote: 'Quote card', planner: 'Planner', celebration: 'Celebration effect' };
// A collectible is shown as a coloured card (name, kind, rarity). No icons: the colour and the text carry it.
const itemTile = (r) => { const c = RAR[r.rarity] || RAR.common; return `<div class="cx-tile" style="--a:${c[0]};--b:${c[1]}"><i>${escH(CAT_LABEL[r.cat] || 'Collectible')}</i><b>${escH(r.name || '')}</b><u>${c[2]}</u></div>`; };
/* Fixed chests (earned by a task, a focus session, the daily goal or a badge): the chest is exactly the rarity the server gave, never upgraded.
   kind looks like "rw:<claim id>:rare" or "bd:<badge key>:epic". fixedOf gives the stage (0 Common, 1 Rare, 2 Epic) or -1 for the old chests. */
export const fixedOf = (kind) => { const m = /^(?:rw|bd):[^:]+:(common|rare|epic)$/.exec(String(kind || '')); return m ? ['common', 'rare', 'epic'].indexOf(m[1]) : -1; };
// Common and Rare: tap, tap, then the third tap opens it (three taps). Epic: the first tap opens it (TAP TO OPEN).
export function fixedStep(stage, used) {
  if (stage >= 2 || used >= 2) return { stage, used: 3, action: 'open' };
  return { stage, used: used + 1, action: 'tap' };
}

const calmMode = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const tierOf = (k) => {
  if (k === 'rare' || k === 'mega') return k;
  if (k === 'league') return 'mega';
  const m = /^streak(\d+)$/.exec(k || '');
  if (m) return +m[1] >= 14 ? 'mega' : 'rare';
  return 'plain';
};
const ITEM_NAME = {
  sound: 'Focus Soundscapes', focusplus: 'Focus Plus', report: 'Weekly Report Plus', exam: 'Exam Mode Pro', widgets: 'Widget Pack',
  badges: 'Badge Showcase', frames: 'Avatar Frames', theme_ocean: 'Ocean theme', theme_forest: 'Forest theme', theme_sunset: 'Sunset theme', theme_mono: 'Mono theme',
};
const THEME_COL = { theme_ocean: ['#0e3a5c', '#2b8cc9', '#8fd3ff'], theme_forest: ['#10311f', '#2f9a5b', '#a6e3b8'], theme_sunset: ['#4a1c2e', '#e8643a', '#ffc27a'], theme_mono: ['#15181b', '#6b7782', '#e6e9ec'] };

/* ---- prize art (vector) ---- */
const TUBE = '<svg viewBox="0 0 120 220" aria-hidden="true"><rect x="38" y="8" width="44" height="16" rx="6" fill="#ece3f7"/><path d="M44 24h32v146a16 16 0 0 1-16 16h0a16 16 0 0 1-16-16z" fill="#d9c8ef" opacity=".55"/><path d="M44 96h32v74a16 16 0 0 1-16 16h0a16 16 0 0 1-16-16z" fill="#b480e6"/><circle cx="56" cy="130" r="6" fill="#8e55c9"/><circle cx="66" cy="156" r="4" fill="#8e55c9"/><circle cx="60" cy="52" r="5" fill="#ece3f7" opacity=".8"/><path d="M50 30v110" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".5"/></svg>';
const GEMPILE = '<svg viewBox="0 0 220 170" aria-hidden="true"><defs><linearGradient id="gpA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6fd2ff"/><stop offset="1" stop-color="#1c7fe0"/></linearGradient></defs>' +
  '<ellipse cx="110" cy="158" rx="96" ry="10" fill="#000" opacity=".25"/>' +
  [[110, 38, 1], [74, 62, .9], [146, 62, .9], [44, 96, .85], [110, 84, 1.05], [176, 96, .85], [76, 116, .95], [144, 116, .95], [30, 134, .75], [110, 132, 1], [190, 134, .75], [62, 146, .7], [160, 146, .7]]
    .map(([x, y, s]) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-22 -8L-10 -22H10L22 -8L0 22Z" fill="url(#gpA)"/><path d="M-22 -8H22L0 22Z" fill="#1c7fe0" opacity=".55"/><path d="M-10 -22L-4 -8L-22 -8Z" fill="#a8e6ff"/><path d="M10 -22L4 -8L22 -8Z" fill="#46b4f4"/></g>`).join('') + '</svg>';
const WIDGETIC = '<svg viewBox="0 0 120 120" aria-hidden="true"><rect x="10" y="22" width="100" height="76" rx="20" fill="#2a2f52"/><rect x="10" y="22" width="100" height="76" rx="20" fill="none" stroke="#c9b8ff" stroke-width="3"/><path d="M42 40c2 8 14 12 14 26a14 14 0 0 1-28 0c0-6 4-10 6-13 1 3 3 5 5 5-1-7 0-13 3-18z" fill="#ff8a1c"/><rect x="64" y="42" width="34" height="8" rx="4" fill="#c9b8ff"/><rect x="64" y="58" width="26" height="8" rx="4" fill="#8f7ae8"/><rect x="64" y="74" width="30" height="8" rx="4" fill="#c9b8ff" opacity=".6"/></svg>';
const STARIC = '<svg viewBox="0 0 120 120" aria-hidden="true"><path d="M60 8l15 33 36 4-27 24 8 36-32-19-32 19 8-36L9 45l36-4z" fill="#ffc83a" stroke="#e5a21c" stroke-width="4" stroke-linejoin="round"/></svg>';
const themeIc = (k) => { const c = THEME_COL[k] || ['#2a2f52', '#8f7ae8', '#fff']; return `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" fill="${c[0]}" stroke="#fff" stroke-opacity=".6" stroke-width="4"/><path d="M60 8a52 52 0 0 1 0 104z" fill="${c[1]}"/><circle cx="60" cy="60" r="22" fill="${c[2]}"/></svg>`; };

/* Small synthesized sounds that sit on the moments the recorded chest sound does not cover (dark wipe, prize pop, bubble flood, bubble pops). */
let AC = null;
const actx = () => {
  if (MUTE) return null;
  try {
    if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C(); }
    if (AC.state === 'suspended') AC.resume();
    return AC;
  } catch (e) { return null; }
};
const tone = (f, d, o = {}) => {
  const c = actx(); if (!c) return;
  const t = c.currentTime + (o.t || 0), os = c.createOscillator(), g = c.createGain();
  os.type = o.type || 'sine'; os.frequency.setValueAtTime(f, t); if (o.f2) os.frequency.exponentialRampToValueAtTime(o.f2, t + d);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(o.g || .15, t + (o.a || .01)); g.gain.exponentialRampToValueAtTime(.0001, t + d);
  os.connect(g); g.connect(c.destination); os.start(t); os.stop(t + d + .05);
};
const noiseBurst = (d, o = {}) => {
  const c = actx(); if (!c) return;
  const n = Math.floor(c.sampleRate * d), buf = c.createBuffer(1, n, c.sampleRate), a = buf.getChannelData(0);
  for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, o.p || 1.5);
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + (o.t || 0);
  s.buffer = buf; f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f1 || 800, t); if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + d);
  g.gain.value = o.g || .2; s.connect(f); f.connect(g); g.connect(c.destination); s.start(t);
};
const CUE = {
  down() { noiseBurst(.7, { f1: 3200, f2: 260, g: .22, type: 'lowpass', p: 1 }); tone(180, .6, { f2: 70, g: .18, type: 'triangle' }); },
  prize() { [660, 880, 1175, 1568].forEach((f, i) => tone(f, .34, { t: i * .07, g: .11, type: 'triangle' })); tone(330, .4, { g: .12, f2: 440 }); },
  flood() { noiseBurst(.8, { f1: 300, f2: 3800, g: .2, type: 'bandpass', p: .7 }); tone(220, .7, { f2: 520, g: .08 }); },
  reveal() { [784, 988, 1319].forEach((f, i) => tone(f, .4, { t: i * .09, g: .1, type: 'triangle' })); },
  pop() { const f = 520 + Math.random() * 520; tone(f, .09, { f2: f * 1.9, g: .055 }); noiseBurst(.04, { f1: 2400, f2: 5200, g: .05, type: 'highpass', p: 2 }); },
  tick() { tone(1400, .03, { g: .04 }); },
  tap() { tone(760, .07, { f2: 1020, g: .055, type: 'triangle' }); },
  // the same two cues for every big button: a soft thud as the finger goes down, a bright rising chime when it is confirmed
  press() { tone(250, .07, { f2: 170, g: .1, type: 'triangle' }); },
  go() { tone(660, .13, { g: .1, type: 'triangle' }); tone(990, .2, { t: .07, g: .11, type: 'triangle' }); tone(1480, .24, { t: .14, g: .05 }); },
  trash() { tone(430, .24, { f2: 110, g: .12, type: 'triangle' }); noiseBurst(.14, { f1: 2600, f2: 300, g: .06, type: 'lowpass', p: 1 }); },
  sheet() { noiseBurst(.32, { f1: 500, f2: 2400, g: .08, type: 'bandpass', p: 1.2 }); tone(300, .25, { f2: 520, g: .05, type: 'triangle' }); },
  cheer() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, .42, { t: i * .075, g: .12, type: 'triangle' }));
    [1568, 2093].forEach((f, i) => tone(f, .3, { t: .34 + i * .09, g: .06 }));
    noiseBurst(.45, { f1: 2200, f2: 7000, g: .09, type: 'highpass', p: 2.2, t: .05 });
  },
  confetti() { for (let i = 0; i < 7; i++) { noiseBurst(.05, { f1: 1800 + Math.random() * 2400, g: .06, type: 'highpass', p: 2, t: .08 + i * .07 + Math.random() * .04 }); tone(900 + Math.random() * 900, .06, { t: .1 + i * .07, g: .03 }); } },
  ping() { tone(1320, .18, { g: .07 }); tone(1980, .22, { t: .08, g: .05 }); },
  // key and lock: a small metal knock when the key goes in, a click-clack with a bright chime when it turns
  // the hinge creaks as the lid starts to move
  creak() { tone(150, .22, { f2: 270, g: .045, type: 'sawtooth' }); noiseBurst(.2, { f1: 900, f2: 2600, g: .03, type: 'bandpass', p: 1 }); },
  // the lid reaches the top: a soft wooden thump
  whump() { tone(95, .16, { f2: 55, g: .16, type: 'triangle' }); },
  // the burst: a short airy swoosh and a rising glassy chime
  sparkle() { noiseBurst(.3, { f1: 1800, f2: 7000, g: .05, type: 'highpass', p: 1.4 }); [1568, 2093, 2637].forEach((f, i) => tone(f, .26, { t: .02 + i * .05, g: .04, type: 'triangle' })); },
  keyIn() { noiseBurst(.04, { f1: 3800, f2: 5200, g: .09, type: 'highpass', p: 2 }); tone(1500, .05, { g: .06, type: 'triangle' }); tone(180, .09, { f2: 120, g: .12, type: 'triangle' }); },
  keyTurn() { tone(2300, .03, { g: .08 }); tone(950, .06, { t: .05, g: .1, type: 'square' }); noiseBurst(.05, { f1: 3000, g: .08, type: 'highpass', p: 2, t: .05 }); [1319, 1760, 2349].forEach((f, i) => tone(f, .32, { t: .12 + i * .06, g: .07, type: 'triangle' })); },
};
export const chestCue = CUE;
const KEY_SVG = '<svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="cxkA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".5" stop-color="#ffc83a"/><stop offset="1" stop-color="#d98a00"/></linearGradient></defs><rect x="4" y="47" width="112" height="26" rx="13" fill="url(#cxkA)" stroke="#b86e00" stroke-width="3"/><circle cx="14" cy="60" r="7" fill="#fff3b0" opacity=".7"/><circle cx="106" cy="60" r="7" fill="#fff3b0" opacity=".7"/><circle cx="60" cy="60" r="33" fill="url(#cxkA)" stroke="#b86e00" stroke-width="3.5"/><circle cx="60" cy="60" r="21" fill="#7d55d6" stroke="#fff3b0" stroke-width="3.5"/><path d="M50 52q10-9 20 0" fill="none" stroke="#e3d0ff" stroke-width="3.5" stroke-linecap="round"/></svg>';

/* One rising star as keyframes (pure function, so it can be tested). d = depth 0..1 (far/small .. near/big), r = random().
   The star starts below, rises quickly and then slows down, sways left and right, flickers, spins a little and fades out. */
export function starKeys(x, y0, y1, d, r = Math.random) {
  const N = 6, A = (6 + r() * 20) * (r() < .5 ? -1 : 1), ph = r() * 6.28, rot = (r() - .5) * 160, peak = .45 + .55 * d, kf = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, e = 1 - Math.pow(1 - t, 1.7);
    kf.push({ offset: t, x: x + Math.sin(ph + t * 5) * A * Math.min(1, t * 3), y: y0 + (y1 - y0) * e,
      s: i === 0 ? .2 : i === N ? .45 : .75 + .45 * Math.abs(Math.sin(t * 9 + ph)), rot: t * rot,
      o: i === 0 || i === N ? 0 : peak * (.55 + .45 * r()) });
  }
  return kf;
}
/* The Epic chest trembles like it is about to burst: small but very fast. k = 0..1 is how long it has been waiting (it builds up). */
export function shakeKeys(k, r = Math.random) {
  const amp = 1.1 + 2.3 * k, out = [{ transform: 'none' }];
  for (let i = 0; i < 12; i++) out.push({ transform: `translate(${((r() * 2 - 1) * amp * 1.5).toFixed(2)}px,${((r() * 2 - 1) * amp).toFixed(2)}px) rotate(${((r() * 2 - 1) * amp * .55).toFixed(2)}deg) scale(${(1 + k * .012 + r() * .012).toFixed(3)})` });
  out.push({ transform: 'none' });
  return out;
}

/* Where every gem of the pile lands. The pile is a mountain: a smooth, slightly bumpy outline with the gems scattered at RANDOM
   positions inside it (some along the outline so the edge looks full, some on the ground, the rest inside), each with its own size,
   turn, mirror and brightness (deeper = darker). Pure function (no DOM): pass a seeded rng to test it.
   Returns { gw, gh, items (in drawing order, back to front), cx, baseY, topY } for N gems on a W x H page.
   Each item: { tx, ty, s (size), rot, fl (mirror), sh (brightness 0..4), c (height above the ground, used for the landing order) } */
export function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function pileLayout(N, W, H, rng = Math.random) {
  const R = (a, b) => a + rng() * (b - a);
  const cx = W / 2, baseY = H * 0.66;
  const gw = Math.min(Math.round(W * 0.125), 56), gh = Math.round(gw * 1.21);
  const halfW = W * 0.42, peakH = Math.min(H * 0.3, halfW * 1.25);
  const p1 = R(0, 6.28), p2 = R(0, 6.28);
  const f = (dx) => {
    const u = Math.min(1, Math.abs(dx) / halfW);
    const k = Math.pow(1 - Math.pow(u, 1.35), 1.1);
    return Math.max(0, peakH * k * (1 + 0.07 * Math.sin(dx / 23 + p1) + 0.05 * Math.sin(dx / 11 + p2)));
  };
  const low = gh * 0.4;
  const items = [];
  const add = (dx, c) => {
    const s = R(0.82, 1.2), ratio = Math.min(1, c / (f(dx) + 1));
    const lum = 0.82 + 0.3 * ratio + R(-0.05, 0.05);
    items.push({ tx: cx + dx, ty: baseY - c, s, rot: R(-38, 38), fl: rng() < 0.5 ? -1 : 1, sh: Math.max(0, Math.min(4, Math.round((lum - 0.76) / 0.1))), c });
  };
  const nSurf = Math.round(N * 0.3), nBase = Math.round(N * 0.1), nIn = N - nSurf - nBase;
  const step = (2 * halfW) / Math.max(1, nSurf);
  for (let i = 0; i < nSurf; i++) { const dx = -halfW + (i + 0.5) * step + R(-0.4, 0.4) * step; add(dx, Math.max(low, f(dx) - gh * 0.35)); }
  for (let i = 0; i < nBase; i++) add(R(-halfW, halfW), low + R(0, gh * 0.08));
  // inside the mountain: jittered grid spots (so there are no hollow holes), a random subset of them gets a gem
  const cand = [], sx = gw * 0.6, sy = gh * 0.42;
  for (let dx = -halfW + sx / 2; dx < halfW; dx += sx) {
    const top = f(dx) - gh * 0.55;
    for (let c = low + sy * 0.5; c < top; c += sy) cand.push([dx + R(-0.38, 0.38) * sx, Math.min(top, c + R(-0.35, 0.35) * sy)]);
  }
  for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = cand[i]; cand[i] = cand[j]; cand[j] = t; }
  for (let i = 0; i < nIn; i++) {
    if (i < cand.length) add(cand[i][0], Math.max(low, cand[i][1]));
    else { const dx = R(-halfW * 0.8, halfW * 0.8); add(dx, low + Math.max(0, f(dx) - gh * 0.7) * rng()); }
  }
  items.sort((a, b) => a.ty - b.ty);
  const topY = Math.min(...items.map((i) => i.ty - (gh * i.s) / 2));
  return { gw, gh, items, cx, baseY, topY };
}
/* How many gems are drawn (the number shown to the student is always the exact prize). */
export const pileCount = (gems) => Math.min(84, Math.max(52, 34 + Math.round(Math.sqrt(Math.max(1, gems)) * 6)));
/* The same gem art in 5 brightness steps (cached), so a pile can look lit from above without any CSS filter. */
const SHADE_CACHE = {};
export function gemShades(svg) {
  if (SHADE_CACHE[svg]) return SHADE_CACHE[svg];
  const mk = (fct) => svg.replace(/#([0-9a-fA-F]{6})/g, (m, h) => {
    const v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    const o = v.map((c) => Math.max(0, Math.min(255, Math.round(fct <= 1 ? c * fct : c + (255 - c) * (fct - 1) * 1.6))));
    return '#' + o.map((c) => c.toString(16).padStart(2, '0')).join('');
  });
  return (SHADE_CACHE[svg] = [0.74, 0.86, 1, 1.07, 1.14].map(mk));
}
/* The Common -> Rare -> Epic chain. One tap = one step. Returns the new { stage, used, action }.
   stage 0 Common: 3 chances. stage 1 Rare: 3 slots, the first one is already spent (2 chances). stage 2 Epic: one tap opens it.
   action: 'tap' (a chance was used), 'up' (the chest upgraded), 'open' (Epic was tapped). */
export function chainStep(stage, used) {
  if (stage >= 2) return { stage: 2, used: 3, action: 'open' };                // Epic: the next tap opens it
  if (stage === 0) return { stage: 1, used: 0, action: 'up' };                 // Common: ONE tap and it becomes Rare
  const u = used + 1;                                                          // Rare: 3 chances (the 2nd tap shows "1 chance left!")
  if (u < 3) return { stage, used: u, action: 'tap' };
  return { stage: 2, used: 3, action: 'up' };                                  // the 3rd tap makes it Epic
}
export const chainMsg = (stage, used) => (used >= 3 || stage >= 2 ? 'Tap to open!' : stage === 0 ? 'Tap for a chance to upgrade!' : used >= 2 ? '1 chance left!' : 'Tap! Tap!');


/* How fast the student is tapping: 1 = normal, up to 2.4 = very fast. Looks at the taps of the last 1.5 s (average gap; 650 ms apart = 1). */
export function tempoOf(times, now) {
  const t = times.filter((x) => now - x < 1500);
  if (t.length < 2) return 1;
  let s = 0;
  for (let i = 1; i < t.length; i++) s += t[i] - t[i - 1];
  return Math.max(1, Math.min(2.4, 650 / Math.max(120, s / (t.length - 1))));
}

export function createChestFx(env) {
  const { host, hap, esc } = env;
  let busy = false;
  const A0 = (el, k, o) => el.animate(k, Object.assign({ fill: 'none' }, o));

  /* ---- little helpers ---- */
  const sparkle = (box, x, y, size, o = {}) => {
    const s = document.createElement('i');
    s.className = 'cx-sp' + (o.cls ? ' ' + o.cls : '');
    s.style.cssText = `left:${x}%;top:${y}%;width:${size}px;height:${size}px;`;
    s.innerHTML = STAR;
    box.appendChild(s);
    return s;
  };
  // sparkles and little white petals that fly off the chest every time it is knocked (and all the time while it shakes)
  const spray = (box, n) => {
    for (let i = 0; i < n; i++) {
      const isP = i % 3 === 0;
      const el = isP ? document.createElement('i') : sparkle(box, 50, 52, rnd(8, 20));
      if (isP) { el.className = 'cx-pt up'; el.style.cssText = `left:50%;top:52%;--r:${Math.round(rnd(-60, 60))}deg`; box.appendChild(el); }
      const a = rnd(-Math.PI * .95, -Math.PI * .05), r = rnd(70, 190);
      const dx = Math.cos(a) * r, dy = Math.sin(a) * r;
      el.animate([
        { transform: `translate(-50%,-50%) rotate(var(--r,0deg)) scale(.2)`, opacity: 0 },
        { opacity: 1, offset: .2 },
        { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) rotate(calc(var(--r,0deg) * 2)) scale(1)`, opacity: 0 },
      ], { duration: rnd(700, 1200), easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' }).onfinish = () => el.remove();
    }
  };
  const burst = (box, n, big) => {
    for (let i = 0; i < n; i++) {
      const sz = big && i < 2 ? rnd(34, 48) : rnd(10, 26);
      const s = sparkle(box, 50, 46, sz);
      const a = rnd(0, Math.PI * 2), r = rnd(90, 190) * (big && i < 2 ? .5 : 1);
      const dx = Math.cos(a) * r, dy = Math.sin(a) * r - 40;
      s.animate([
        { transform: 'translate(-50%,-50%) scale(.1) rotate(0deg)', opacity: 0 },
        { transform: 'translate(-50%,-50%) scale(1.2) rotate(20deg)', opacity: 1, offset: .22 },
        { transform: `translate(calc(-50% + ${dx}px),calc(-50% + ${dy}px)) scale(.5) rotate(90deg)`, opacity: 0 },
      ], { duration: rnd(900, 1500), delay: rnd(0, 160), easing: 'cubic-bezier(.15,.8,.3,1)', fill: 'both' }).onfinish = () => s.remove();
    }
    for (let i = 0; i < Math.round(n / 2); i++) {
      const p = document.createElement('i');
      p.className = 'cx-pt up';
      p.style.cssText = `left:${rnd(20, 80)}%;top:${rnd(30, 60)}%;--r:${Math.round(rnd(-40, 40))}deg`;
      box.appendChild(p);
      p.animate([
        { transform: 'translateY(0) rotate(var(--r)) scale(.6)', opacity: 0 },
        { opacity: 1, offset: .2 },
        { transform: `translateY(${-rnd(150, 300)}px) rotate(calc(var(--r) * 2)) scale(1)`, opacity: 0 },
      ], { duration: rnd(1100, 1800), delay: rnd(0, 300), easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' }).onfinish = () => p.remove();
    }
  };

  /* ---- the prize page ---- */
  // A sentence is translated as a whole, then the number in it is highlighted in yellow.
  const sent = (en, n) => { const out = tr(en.replace('{n}', n)); return out.replace(String(n), `<em>${n}</em>`); };
  const prizeOf = (rw, icons, tier) => {
    const k = rw && rw.kind;
    if (k === 'xp') {
      const m = rw.mult || 2, min = rw.minutes || 10;
      const art = tier === 'rare' || m === 1.5 ? TUBE : `<img src="${potionUrl}" alt="" draggable="false" decoding="async">`;
      const en = m >= 3 ? 'XP Boost activated! Earn triple XP for the next {n} minutes.' : m >= 2 ? 'XP Boost activated! Earn double XP for the next {n} minutes.' : 'XP Boost activated! Earn 1.5x XP for the next {n} minutes.';
      return { img: art, big: 'x' + m, html: sent(en, min), btn: 'CONTINUE', tube: art === TUBE };
    }
    if (k === 'unlock') {
      const it = rw.item, nm = tr(ITEM_NAME[it] || 'a new item');
      const art = /^theme_/.test(it) ? themeIc(it) : it === 'widgets' ? WIDGETIC : STARIC;
      const isTheme = /^theme_/.test(it);
      return { img: art, big: tr('NEW'), html: tr(isTheme ? 'You unlocked the {n}! Find it in your theme settings.' : 'You unlocked {n}! It is yours to keep.').replace('{n}', `<em>${esc(nm)}</em>`), btn: 'CONTINUE' };
    }
    if (k === 'freeze') return { img: icons.freeze, big: 'x1', html: tr('Streak Freeze added. Your streak is safer now.'), btn: 'CONTINUE' };
    if (k === 'double') { const h = Math.round((rw.doubleMin || 60) / 60); return { img: icons.gem, big: 'x2', html: sent(h === 1 ? 'Double Gems is on for the next {n} hour.' : 'Double Gems is on for the next {n} hours.', h), btn: 'CONTINUE', gem: true }; }
    if (k === 'collectible') {
      const rar = (RAR[rw.rarity] || RAR.common)[2];
      return { img: itemTile(rw), big: rar, html: tr('You found {n}! It is in your Reward collection.').replace('{n}', `<em>${esc(rw.name || '')}</em>`), btn: 'CONTINUE', tile: true };
    }
    const g = (rw && rw.gems) || 0;
    const cv = rw && rw.conv;
    // A prize that could not be given (a 3rd Streak Freeze, something already owned) is paid as gems, and the student is told why.
    const en = cv ? (cv.from === 'freeze' ? 'You already hold 2 Streak Freezes, so you got {n} gems instead!' : 'You already own {x}, so it became {n} gems!') : 'You earned {n} gems! Great work sticking with it.';
    return { img: GEMPILE, big: '', html: sent(en.replace('{x}', esc((cv && (cv.name || ITEM_NAME[cv.item])) || 'that item')), g), btn: 'I CAN DO IT', dark: true };
  };

  /* ---- bubbles on the prize page: they rise, pop, and new ones appear (a tiny haptic for each) ---- */
  const bubbles = (layer, H, W, tickHap) => {
    let alive = true, count = 0;
    const live = new Set();
    const spawn = (initial) => {
      if (!alive || count >= 24) return;
      const size = Math.round(rnd(38, 170)), bare = Math.random() < .22;
      const sz = bare ? Math.round(rnd(22, 38)) : size;
      const x = rnd(-.08, .95) * W;
      const y0 = initial ? rnd(.08, .95) * H : H + sz + 10, y1 = -sz - 30;
      const el = document.createElement('div');
      el.className = 'cx-b' + (bare ? ' bare' : '');
      el.style.cssText = `width:${sz}px;height:${sz}px;left:${Math.round(x)}px;top:0`;
      const inner = document.createElement('div');
      inner.className = 'cx-bi';
      inner.innerHTML = bare ? BOLT : (Math.random() < .6 ? '<i></i><span>' + BOLT + '</span>' : '<i></i><u></u>');
      el.appendChild(inner);
      layer.appendChild(el);
      count++;
      const sway = rnd(10, 34) * (Math.random() < .5 ? -1 : 1), dist = y0 - y1;
      const dur = Math.max(2600, dist / rnd(.045, .085));
      const a = el.animate([
        { transform: `translate3d(0,${y0}px,0)`, opacity: initial ? 1 : 0 },
        { transform: `translate3d(${sway * .5}px,${y0 - dist * .12}px,0)`, opacity: 1, offset: .08 },
        { transform: `translate3d(${-sway * .6}px,${y0 - dist * .55}px,0)`, offset: .55 },
        { transform: `translate3d(${sway * .3}px,${y1}px,0)`, opacity: 1 },
      ], { duration: dur, easing: 'linear', fill: 'forwards' });
      let gone = false;
      const remove = () => { if (gone) return; gone = true; live.delete(rec); try { a.cancel(); } catch (e) { /* ignore */ } el.remove(); count--; };
      const rec = { remove };
      live.add(rec);
      const popAt = Math.random() < .8 ? dur * rnd(.18, .85) : dur;
      const t = setTimeout(() => {
        if (!alive || gone) return;
        if (popAt >= dur) { remove(); setTimeout(() => spawn(false), rnd(150, 500)); return; }
        tickHap(); CUE.pop();
        inner.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.28)', opacity: .9, offset: .4 }, { transform: 'scale(1.5)', opacity: 0 }], { duration: 190, easing: 'ease-out', fill: 'forwards' }).onfinish = remove;
        setTimeout(() => { if (alive) { spawn(false); if (Math.random() < .6) spawn(false); } }, rnd(160, 520));
      }, popAt);
      rec.t = t;
    };
    for (let i = 0; i < 17; i++) setTimeout(() => spawn(true), i * 55);
    const keep = setInterval(() => { if (alive && count < 18) { spawn(false); if (count < 14) spawn(false); } }, 420);
    return () => { alive = false; clearInterval(keep); live.forEach((r) => { clearTimeout(r.t); r.remove(); }); };
  };

  /* ---- the Double Gems page: the app's OWN gem picture (the same art as the gem counter) scattered large and small on a deep wine page, with a few slow sparkles ---- */
  const SPARK4 = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0c.9 6.200 3.800 9.100 12 12-8.200 2.900-11.100 5.800-12 12-.9-6.200-3.800-9.100-12-12 8.200-2.900 11.100-5.800 12-12z" fill="currentColor"/></svg>';
  const gemDecor = (layer, gemArt) => {
    if (!layer) return;
    // [left %, top %, width px, rotation deg, opacity, blur px]: the big ones are dim and a little blurred, so they sit behind the prize
    const G = [[-9, 3, 112, -18, .30, 1.5], [74, 1, 84, 16, .34, 1], [86, 34, 58, -12, .42, 0], [-5, 38, 70, 14, .38, .5], [6, 70, 118, 18, .28, 1.5], [70, 66, 130, -16, .30, 1.5], [44, 86, 52, 8, .30, 0], [30, 14, 34, -20, .5, 0], [58, 27, 30, 22, .5, 0], [20, 56, 36, 10, .45, 0]];
    const S = [[18, 22, 14, 0], [66, 18, 11, 1.1], [88, 28, 9, 2.1], [10, 44, 10, 1.6], [30, 62, 12, .6], [80, 56, 13, 2.6], [56, 78, 9, 1.9], [24, 88, 10, .9]];
    layer.innerHTML = '<i class="gd-glow"></i><i class="gd-floor"></i>'
      + G.map((g) => `<span class="gd-g" style="left:${g[0]}%;top:${g[1]}%;width:${g[2]}px;transform:rotate(${g[3]}deg);opacity:${g[4]}${g[5] ? `;filter:blur(${g[5]}px)` : ''}">${gemArt}</span>`).join('')
      + S.map((s) => `<span class="gd-s" style="left:${s[0]}%;top:${s[1]}%;width:${s[2]}px;animation-delay:${s[3]}s">${SPARK4}</span>`).join('');
  };

  /* ---- the whole experience ---- */
  async function open(kind) {
    if (busy) return;
    busy = true;
    warmArt();
    const calm = calmMode();
    const fixedStage = fixedOf(kind), fixed = fixedStage >= 0, startStage = fixed ? fixedStage : 0;
    const tier = fixed ? ['plain', 'rare', 'mega'][startStage] : tierOf(kind);
    const ov = document.createElement('div');
    ov.className = `cx chain bg${startStage} s${startStage}` + (QL < 1 ? ' lowq' : '');
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-label', 'Chest');
    ov.innerHTML = `<div class="cx-bg"></div><div class="cx-dk"></div><div class="cx-fin"><div class="cx-fb"></div></div>
<div class="cx-lab">${esc(tr(TIER_NAMES[startStage]))}</div>
<div class="cx-st"><div class="cx-glow"></div><div class="cx-cone"></div><i class="cx-sh"></i>
<div class="cx-sc c0"><img class="fr f-cl" src="${cCl}" alt="" draggable="false" decoding="async"><img class="fr f-tp" src="${cTp}" alt="" draggable="false" decoding="async"><img class="fr f-o2" src="${cO2}" alt="" draggable="false" decoding="async"></div>
<div class="cx-sc c1"><img class="fr f-cl" src="${rCl}" alt="" draggable="false" decoding="async"><img class="fr f-tp" src="${rTp}" alt="" draggable="false" decoding="async"><img class="fr f-o2" src="${rO2}" alt="" draggable="false" decoding="async"></div>
<div class="cx-ch c2"><img class="fr f-cl" src="${eCl}" alt="" draggable="false" decoding="async"><img class="fr f-tp" src="${eTp}" alt="" draggable="false" decoding="async"><img class="fr f-o2" src="${eO2}" alt="" draggable="false" decoding="async"></div>
<div class="cx-fx"></div></div>
<div class="cx-tap">${esc(tr('Tap! Tap!'))}</div>
<div class="cx-pips" aria-hidden="true"><i>${ARROW}</i><i>${ARROW}</i><i>${ARROW}</i></div>
<div class="cx-wipe"></div>
<div class="cx-pz"><div class="cx-pot"></div><div class="cx-rw"><b class="cx-big"></b><p class="cx-cap"></p></div></div>
<button class="cx-go" type="button">${esc(tr('CONTINUE'))}</button>`;
    host.appendChild(ov);
    const q = (s) => ov.querySelector(s);
    const st = q('.cx-st'), ch = q('.cx-ch'), fx = q('.cx-fx'), glow = q('.cx-glow'), cone = q('.cx-cone');
    const dk = q('.cx-dk'), fin = q('.cx-fin'), pot = q('.cx-pot'), wipe = q('.cx-wipe'), big = q('.cx-big'), cap = q('.cx-cap'), go = q('.cx-go'), tapEl = q('.cx-tap');
    const pips = [...ov.querySelectorAll('.cx-pips i')];
    const gemsBefore = env.gems ? (+env.gems() || 0) : 0;   // the balance when the chest was opened (the counter counts up from here)
    CX_SOUNDS.forEach((n) => preloadSfx(n));   // every recorded sound is decoded before the first tap
    requestAnimationFrame(() => ov.classList.add('on'));
    hap('light');

    // the chest never stops shaking and the phone keeps buzzing until it is open; every knock makes both stronger
    let spr = null, idleOff = () => {};
        const stopLoops = () => { clearInterval(spr); spr = null; };
    let stop = { fn: null };
    let finished = false, bonusGo = null, bonusShown = false;
    const close = () => {
      idleOff();
      stopLoops();
      if (stop.fn) { stop.fn(); stop.fn = null; }
      ov.classList.remove('on');
      setTimeout(() => { ov.remove(); busy = false; }, 280);
      env.setBack && env.setBack(null);
      env.done && env.done();
    };
    // leaving before the third knock costs nothing: the prize has not been asked for yet
    env.setBack && env.setBack(() => { if (bonusGo) { bonusGo(); return true; } if (ov.classList.contains('fin') && go.onclick) go.onclick(); else if (!finished && !ov.classList.contains('go')) close(); return true; });

    // Common -> Rare -> Epic -> open. One tap = one step (see chainStep). The prize is only asked from the server on the last tap.
    const labEl = q('.cx-lab'), sc0 = q('.c0'), sc1 = q('.c1');
    const NAMES = ['COMMON', 'RARE', 'EPIC'];
    let stage = startStage, used = 0, lock = false, pending = null, cur = null;
    const OPEN_AT = fixed ? 2 : 3;      // taps that are 'build-up' taps before the opening tap
    // one recorded sound at a time: a new one fades the previous one out in 45 ms (no clicks, no pile-up)
    const snd = (n, rt = 1) => { if (cur) fadeSfx(cur); cur = MUTE ? null : playSfx(n, 1, rt); };
    const appear = () => { if (startStage === 0) CUE.ping(); else snd(startStage === 1 ? 'cxUp1' : 'cxUp2'); };   // the chest appears
    const paint = () => {
      pips.forEach((p, i) => { p.className = i < used ? 'sp' : i === used ? 'cur' : 'rm'; });
      tapEl.textContent = tr(stage === 2 || used >= OPEN_AT ? 'TAP TO OPEN' : chainMsg(stage, used));
    };
    paint();
    if (fixed) appear();
    let sp = 1;                                              // tap tempo (1 = normal, up to 2.4 = very fast): shortens every animation of a step
    const D = (ms) => Math.max(90, Math.round(ms / sp));
    const shEl = q('.cx-sh');
    const squash = (el) => {
      el.classList.add('tp'); setTimeout(() => el.classList.remove('tp'), D(190));   // the tap picture (with the little action lines) shows for a moment
      if (calm) return;
      el.animate([{ transform: 'translateY(0) scale(1) rotate(0)' }, { transform: 'translateY(-12px) scale(.9) rotate(-6deg)', offset: .35 }, { transform: 'translateY(0) scale(1.05) rotate(5deg)', offset: .7 }, { transform: 'translateY(0) scale(1) rotate(0)' }], { duration: D(350), easing: 'cubic-bezier(.3,.9,.4,1)' });
      if (shEl) shEl.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(.84)', offset: .35 }, { transform: 'scaleX(1)' }], { duration: D(350), easing: 'ease-out' });
    };
    const ringFx = () => { if (calm) return; const r = document.createElement('i'); r.className = 'cx-ring'; st.appendChild(r); r.animate([{ transform: 'translate(-50%,-50%) scale(.4)', opacity: .9 }, { transform: 'translate(-50%,-50%) scale(2.2)', opacity: 0 }], { duration: D(600), easing: 'ease-out' }).onfinish = () => r.remove(); };
    const flash = () => { const w = document.createElement('i'); w.className = 'cx-fl'; ov.appendChild(w); w.animate([{ opacity: .55 }, { opacity: 0 }], { duration: D(300), easing: 'ease-out' }).onfinish = () => w.remove(); };
    // ---- idle life, until the student taps ----
    // Common / Rare: the chest rocks (one corner lifts and drops, left and right in turn) as if something inside wants out; the recorded
    //   knock repeats on every drop (a small musical step up and down each time); the SHADOW stays on the floor and only reacts: on the side that
    //   lifts it shrinks and fades, then it comes back with a small bounce when the chest lands.
    // Epic: no rocking, but a very fast small tremble that builds up like a blast is coming, a buzzing phone, the video's Epic chord looping underneath.
    // Stars rise from below the chest and fade out around its height: far ones small, slow and dim, near ones big, quick and bright, all swaying and flickering.
    const IDLE = [
      { per: 2000, ang: 7, hap: 'medium', rate: 150, dust: 380, life: [2800, 4400] },
      { per: 1700, ang: 8, hap: 'heavy', rate: 95, dust: 260, life: [2400, 3800] },
      { per: 0, ang: 0, hap: 'buzz', rate: 42, dust: 130, life: [1500, 2600] },
    ];
    const LIFT = 380;                    // ms from the start of a rock to the drop. The recorded knock peaks 250 ms into its clip.
    const KNOCK = [0, 2, 4, 2];          // semitones: the knock climbs a tiny melody instead of repeating one flat note
    const COLS = [['#f4cf72', '#ffe9a6', '#e8a83a'], ['#ffffff', '#e6f6ff', '#fff6d8'], ['#ffffff', '#efe3ff', '#ffe9a8']];
    let idleT = [], idleAnim = null, idleShA = null, idleGl = null, idleOn = false, side = 1, noteI = 0;
    let starT = null, dustT = null, starsOn = false, starN = 0, dustN = 0, epicH = null, epicT0 = 0;
    const layer = document.createElement('div');
    layer.className = 'cx-stars';
    ov.insertBefore(layer, q('.cx-st'));
    const nowEl = () => (stage === 0 ? sc0 : stage === 1 ? sc1 : ch);
    function idleStop() {
      idleOn = false;
      idleT.forEach(clearTimeout); idleT = [];
      clearInterval(epicH); epicH = null;
      [idleAnim, idleShA, idleGl].forEach((x) => { if (x) { try { x.cancel(); } catch (e) { /* already done */ } } });
      idleAnim = idleShA = idleGl = null;
      [sc0, sc1, ch].forEach((el) => { el.style.transformOrigin = ''; });
      if (shEl) shEl.style.transformOrigin = '';
    }
    const starsStop = () => { clearInterval(starT); clearInterval(dustT); starT = dustT = null; starsOn = false; };
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const spawnStar = () => {
      if (starN > 90 * QL || document.hidden || !ov.isConnected) return;
      const P = IDLE[stage], W = ov.clientWidth || 360, H = ov.clientHeight || 700;
      const r = st.getBoundingClientRect(), o = ov.getBoundingClientRect();
      const top = r.top - o.top, bot = r.bottom - o.top, mid = r.left - o.left + r.width / 2;
      const d = Math.pow(Math.random(), 1.4);
      const g = (rnd(-1, 1) + rnd(-1, 1) + rnd(-1, 1)) / 3;
      const x = Math.max(10, Math.min(W - 10, mid + g * W * (stage === 2 ? .66 : .52)));
      const y0 = Math.min(H - 8, bot + rnd(-r.height * .1, H * .22)), y1 = top + rnd(-H * .05, r.height * .35);
      const size = 6 + d * (14 + stage * 7);
      const dur = (P.life[1] - (P.life[1] - P.life[0]) * d) * rnd(.85, 1.15);
      const kf = starKeys(x, y0, y1, d);
      const petal = stage === 2 && Math.random() < .28;
      const el = document.createElement('i');
      if (petal) { el.className = 'cx-pt up'; el.style.cssText = 'left:0;top:0'; }
      else { el.className = 'cx-s1'; el.style.cssText = `width:${size.toFixed(1)}px;height:${size.toFixed(1)}px;color:${pick(COLS[stage])};--tw:${rnd(.25, .8).toFixed(2)}s`; el.innerHTML = '<u></u>' + STAR; }
      layer.appendChild(el); starN++;
      el.animate(kf.map((k) => ({ offset: k.offset, opacity: k.o, transform: `translate3d(${k.x.toFixed(1)}px,${k.y.toFixed(1)}px,0) translate(-50%,-50%) scale(${k.s.toFixed(2)}) rotate(${k.rot.toFixed(0)}deg)` })), { duration: dur, easing: 'linear' }).onfinish = () => { el.remove(); starN--; };
    };
    const spawnDust = () => {
      if (dustN > 44 * QL || document.hidden || !ov.isConnected) return;
      const W = ov.clientWidth || 360, H = ov.clientHeight || 700;
      const x = rnd(0, W), y0 = rnd(H * .3, H * 1.02), rise = rnd(H * .16, H * .5), sw = rnd(8, 30) * (Math.random() < .5 ? -1 : 1), pk = rnd(.25, .7);
      const dur = rnd(5000, 9000) * (stage === 2 ? .6 : 1), z = rnd(2, 4.2);
      const el = document.createElement('i'); el.className = 'cx-dt';
      el.style.cssText = `width:${z.toFixed(1)}px;height:${z.toFixed(1)}px;${stage === 0 ? 'background:#e9c874' : ''}`;
      layer.appendChild(el); dustN++;
      el.animate([
        { transform: `translate3d(${x}px,${y0}px,0)`, opacity: 0 },
        { transform: `translate3d(${x + sw * .5}px,${y0 - rise * .3}px,0)`, opacity: pk, offset: .2 },
        { transform: `translate3d(${x - sw * .3}px,${y0 - rise * .65}px,0)`, opacity: pk * .8, offset: .6 },
        { transform: `translate3d(${x + sw * .2}px,${y0 - rise}px,0)`, opacity: 0 },
      ], { duration: dur, easing: 'linear' }).onfinish = () => { el.remove(); dustN--; };
    };
    const starsStart = () => {
      if (calm) return;
      clearInterval(starT); clearInterval(dustT);
      const first = !starsOn; starsOn = true;
      starT = setInterval(spawnStar, IDLE[stage].rate / QL); dustT = setInterval(spawnDust, IDLE[stage].dust / QL);
      if (first) { for (let i = 0; i < Math.round(9 * QL); i++) setTimeout(spawnStar, i * 80); for (let i = 0; i < Math.round(14 * QL); i++) spawnDust(); }
    };
    const cycle = () => {
      if (!idleOn || !ov.isConnected) return;
      const P = IDLE[stage], el = nowEl();
      const rt = Math.pow(2, KNOCK[noteI++ % KNOCK.length] / 12);
      idleT.push(setTimeout(() => { if (idleOn) snd('cxT1', rt); }, Math.max(0, LIFT - 250 / rt)));   // the knock's loud hit lands on the drop
      idleT.push(setTimeout(() => { if (idleOn) hap(P.hap); }, LIFT));                                   // so does the buzz
      if (!calm) {
        const pv = '100%';
        el.style.transformOrigin = side > 0 ? `0% ${pv}` : `100% ${pv}`;               // right corner lifts (pivot bottom-left), then the left corner
        const a = -side * P.ang;
        idleAnim = el.animate([
          { transform: 'rotate(0deg)', easing: 'cubic-bezier(.2,.7,.3,1)' },
          { transform: `rotate(${a}deg)`, offset: .464, easing: 'linear' },
          { transform: `rotate(${(a * .96).toFixed(2)}deg)`, offset: .536, easing: 'cubic-bezier(.6,0,1,.7)' },
          { transform: 'rotate(0deg)', offset: .679, easing: 'cubic-bezier(.2,.7,.3,1)' },
          { transform: `rotate(${(-a * .14).toFixed(2)}deg)`, offset: .839, easing: 'ease-in-out' },
          { transform: 'rotate(0deg)' },
        ], { duration: 560 });
        if (shEl) {   // the floor shadow does not move, it only changes: the lifted side loses its shadow, the landing brings it back with a bounce
          shEl.style.transformOrigin = side > 0 ? '0% 50%' : '100% 50%';
          idleShA = shEl.animate([
            { transform: 'scaleX(1) scaleY(1)', opacity: 1, easing: 'cubic-bezier(.2,.7,.3,1)' },
            { transform: 'scaleX(.84) scaleY(.9)', opacity: .62, offset: .464, easing: 'linear' },
            { transform: 'scaleX(.85) scaleY(.9)', opacity: .62, offset: .536, easing: 'cubic-bezier(.6,0,1,.7)' },
            { transform: 'scaleX(1.035) scaleY(1.06)', opacity: 1, offset: .679, easing: 'ease-out' },
            { transform: 'scaleX(.99) scaleY(.99)', opacity: 1, offset: .839 },
            { transform: 'scaleX(1) scaleY(1)', opacity: 1 },
          ], { duration: 560 });
        }
      }
      idleT.push(setTimeout(() => { side = -side; cycle(); }, P.per));
    };
    const epicShake = () => {
      if (!idleOn || stage !== 2 || !ov.isConnected) return;
      idleAnim = ch.animate(shakeKeys(Math.min(1, (performance.now() - epicT0) / 6000)), { duration: 300, easing: 'linear' });
      idleT.push(setTimeout(epicShake, 300));
    };
    const idleStart = (delay) => {
      idleStop(); idleOn = true;
      if (stage === 2) {
        epicT0 = performance.now();
        if (!MUTE) loopStart('cxEpic', .55, 350);                                             // the Epic chord from the video, until the student taps
        idleT.push(setTimeout(epicShake, delay));
        epicH = setInterval(() => hap('buzz'), 140);                               // the phone trembles with the chest
        if (!calm) idleGl = glow.animate([{ opacity: 0, transform: 'translate(-50%,-50%) scale(.6)' }, { opacity: .55, transform: 'translate(-50%,-50%) scale(.95)', offset: .5 }, { opacity: 0, transform: 'translate(-50%,-50%) scale(.6)' }], { duration: 900, iterations: Infinity, easing: 'ease-in-out' });
      } else idleT.push(setTimeout(cycle, delay));
      starsStart();
    };
    idleOff = () => { idleStop(); starsStop(); loopStop(60); };
    Promise.race([preloadSfx('cxT1'), wait(700)]).then(() => { if (!lock) idleStart(120); });
    // Every tap is counted. Fast tapping makes each step quicker (sp), and a tap pressed while a step is still animating is kept
    // (up to 3) and played the moment that step is done, so no tap is ever lost and nothing is cut in the middle.
    // ---- THE OPENING (all three chests): a real hinged lid + glowing mouth + light + a burst of things + a camera punch ----
    //   t = 0      the chest crouches (anticipation), the hinge creaks, the lock glows
    //   t = pre    the lid swings up on a spring (3D, hinged D px behind the front, so the front face rises, tilts and shows its inside)
    //   t = +10 %  the burst: bloom, lens streak, a column of light, the god rays, coins / gems / stars fly out with gravity, the camera punches
    //   t = +80 %  it crossfades to the real "fully open" picture of your art (no jump) and holds
    const open3D = (el, n, o = {}) => {
      const pre = o.pre == null ? 70 : o.pre, T = D(720), W = st.clientWidth || 260, Hs = st.clientHeight || 220;
      const dm = OPEN_DIM[n], art = OPEN_ART[n], col = OPEN_COL[n], sF = dm.s / dm.h, dd = W * .2, kk = (760 + dd) / 760;
      if (calm) { if (stage === 2) el.classList.add('o2'); return; }
      const old = el.querySelector('.o3'); if (old) old.remove();
      const o3 = document.createElement('div');
      o3.className = 'o3'; o3.style.cssText = `--c1:${col[0]};--c2:${col[1]};perspective-origin:50% ${(sF * 100).toFixed(2)}%`;
      const img = (cls, src, css) => `<img class="${cls}" src="${src}" alt="" draggable="false" decoding="async" style="${css}">`;
      o3.innerHTML = `<i class="o3-mo" style="top:${((sF - .15) * 100).toFixed(2)}%;height:${(.17 * 100).toFixed(1)}%"></i>`
        + img('o3-in', art[2], `height:${((dm.s + 8) / dm.h * 100).toFixed(3)}%;transform-origin:50% ${(dm.s / (dm.s + 8) * 100).toFixed(2)}%;opacity:0`)
        + `<i class="o3-co" style="top:${(sF * 100 - 200).toFixed(1)}%"></i>`
        + img('o3-lf', art[0], `height:${(sF * 100).toFixed(3)}%;transform-origin:50% 100%`)
        + img('o3-bs', art[1], `top:${(dm.b / dm.h * 100).toFixed(3)}%;height:${((dm.h - dm.b) / dm.h * 100).toFixed(3)}%`)
        + img('o3-fu', art[3], 'opacity:0')
        + `<i class="o3-bl" style="top:${(sF * 100).toFixed(2)}%"></i><i class="o3-ls" style="top:${(sF * 100).toFixed(2)}%"></i>`;
      el.appendChild(o3);
      const rays = document.createElement('i'); rays.className = 'cx-rays o3-ry'; rays.style.cssText = `background:repeating-conic-gradient(from 0deg,${hexA(col[0], .55)} 0 7deg,rgba(0,0,0,0) 7deg 22deg);top:${(sF * 100).toFixed(1)}%`;
      st.insertBefore(rays, st.firstChild);
      const an = (node, kf, opt) => node.animate(kf, Object.assign({ fill: 'both' }, opt));
      const [mo, inn, co, lf, fu, bl, ls] = ['.o3-mo', '.o3-in', '.o3-co', '.o3-lf', '.o3-fu', '.o3-bl', '.o3-ls'].map((s) => o3.querySelector(s));
      // 1. anticipation: the chest crouches, the hinge creaks, the whole thing glows from inside
      if (sp <= 1.6) CUE.creak();
      hap('light');
      an(el, [{ transform: 'translateY(0) scale(1,1)' }, { transform: 'translateY(2.5%) scale(1.045,.93)', offset: .6 }, { transform: 'translateY(0) scale(1,1)' }], { duration: Math.max(60, pre), easing: 'ease-out', fill: 'none' });
      // 2. the lid: 30 keyframes of the spring, the exact 3D transform (translateZ(-d) rotateX(th) translateZ(d)) for the front, and the inside swinging up behind it
      const N = 30, lfK = [], inK = [], moK = [], coK = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N, th = 100 * lidSpring(t);
        lfK.push({ offset: t, opacity: th < 72 ? 1 : Math.max(0, 1 - (th - 72) / 18), transform: `translate3d(0,0,${-dd}px) rotateX(${th.toFixed(2)}deg) translate3d(0,0,${dd}px)` });
        inK.push({ offset: t, opacity: th < 55 ? 0 : Math.min(1, (th - 55) / 28), transform: `translate3d(0,0,${-dd}px) rotateX(${(th - 90).toFixed(2)}deg) scale(${kk.toFixed(4)})` });
        moK.push({ offset: t, opacity: Math.min(1, .35 + Math.sin(Math.min(th, 90) * Math.PI / 180) * .9), transform: `scaleY(${Math.min(1, .2 + th / 50).toFixed(3)})` });
        coK.push({ offset: t, opacity: Math.min(1, th / 40) * (t > .55 ? Math.max(.5, 1 - (t - .55) * 1.1) : 1), transform: `scaleY(${Math.min(1, th / 55).toFixed(3)})` });
      }
      const lo = { duration: T, delay: pre, easing: 'linear' };
      an(lf, lfK, lo); an(inn, inK, lo); an(mo, moK, lo); an(co, coK, lo);
      // 3. the burst (10 % into the swing): bloom, lens streak, god rays, camera punch + shake, particles, haptics
      const tb = pre + T * .1;
      an(bl, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.3)' }, { opacity: .8, transform: 'translate(-50%,-50%) scale(1.15)', offset: .18 }, { opacity: .3, transform: 'translate(-50%,-50%) scale(1.8)', offset: .6 }, { opacity: .1, transform: 'translate(-50%,-50%) scale(1.6)' }], { duration: T * 1.1, delay: tb - 20, easing: 'ease-out' });
      an(ls, [{ opacity: 0, transform: 'translate(-50%,-50%) scaleX(0)' }, { opacity: .95, transform: 'translate(-50%,-50%) scaleX(1)', offset: .25 }, { opacity: 0, transform: 'translate(-50%,-50%) scaleX(1.25)' }], { duration: T * .8, delay: tb, easing: 'ease-out' });
      an(rays, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.3) rotate(0deg)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1) rotate(20deg)', offset: .3 }, { opacity: .85, transform: 'translate(-50%,-50%) scale(1.25) rotate(70deg)' }], { duration: T * 2.2, delay: tb, easing: 'ease-out' });
      const jit = () => (Math.random() - .5);
      an(st, [{ transform: 'translateX(-50%) scale(1)' }, { transform: `translateX(-50%) translate(${(jit() * 7).toFixed(1)}px,${(jit() * 5).toFixed(1)}px) scale(1.06)`, offset: .2 }, { transform: `translateX(-50%) translate(${(jit() * 6).toFixed(1)}px,${(jit() * 4).toFixed(1)}px) scale(1.035)`, offset: .45 }, { transform: `translateX(-50%) translate(${(jit() * 3).toFixed(1)}px,${(jit() * 2).toFixed(1)}px) scale(1.012)`, offset: .75 }, { transform: 'translateX(-50%) scale(1)' }], { duration: D(420), delay: tb, easing: 'ease-out', fill: 'none' });
      setTimeout(() => { hap('heavy'); ringFx(); flash(); if (sp <= 2) CUE.sparkle(); }, tb);
      setTimeout(() => hap('medium'), tb + D(120));
      // the lid reaches the top (about 45 % into the swing): a thump, a light buzz and a tiny settle of the whole chest
      setTimeout(() => { hap('light'); if (sp <= 2) CUE.whump(); }, pre + T * .46);
      an(el, [{ transform: 'scale(1,1)' }, { transform: 'scale(.99,1.02)', offset: .4 }, { transform: 'scale(1,1)' }], { duration: D(220), delay: pre + T * .44, easing: 'ease-out', fill: 'none' });
      // flying things: coins (Common), gems and stars (Rare / Epic) with real gravity; a few stars everywhere
      const gemArt = env.icons().gem, many = Math.round((o.epic ? 26 : 18) * QL), ox = W * .5, oy = Hs * sF - 6;
      setTimeout(() => {
        for (let i = 0; i < many; i++) {
          const kind = n === 'c' ? (i % 5 < 3 ? 'coin' : 'star') : (i % 5 < 3 ? 'gem' : 'star'), p = flyKeys(ox, oy, W, Math.random, kind === 'coin');
          const sz = kind === 'star' ? rnd(10, 22) : Math.round(W * rnd(.06, .1)), e = document.createElement('i');
          e.className = 'cx-pp ' + kind; e.style.cssText = `width:${sz}px;height:${kind === 'gem' ? Math.round(sz * 1.21) : sz}px;color:${Math.random() < .5 ? '#fff' : col[1]}`;
          if (kind === 'gem') e.innerHTML = gemArt; else if (kind === 'star') e.innerHTML = STAR;
          fx.appendChild(e);
          e.animate(p.kf.map((k) => ({ offset: k.offset, opacity: k.o, transform: `translate3d(${k.x.toFixed(1)}px,${k.y.toFixed(1)}px,0) translate(-50%,-50%) rotate(${k.rot.toFixed(0)}deg) scale(${(k.s).toFixed(2)}) scaleX(${k.sx.toFixed(2)})` })), { duration: p.ms / (sp > 1.6 ? 1.5 : 1), delay: rnd(0, 90), easing: 'linear' }).onfinish = () => e.remove();
          if (i % 4 === 0) setTimeout(() => hap('tick'), 40 + i * 12);
        }
      }, tb);
      // 4. the swing is done (about 80 % in): crossfade to the real fully-open picture
      an(fu, [{ opacity: 0 }, { opacity: 1 }], { duration: D(110), delay: pre + T * .8 });
      el._o3 = { o3, rays };
      Promise.all([...o3.querySelectorAll('img')].map((m) => (m.decode ? m.decode().catch(() => {}) : null))).then(() => { if (el._o3 && el._o3.o3 === o3) el.classList.add('o3on'); });
      return pre + T;
    };
    const close3D = (el) => {
      if (!el._o3) return;
      el._o3.o3.remove(); el._o3.rays.remove(); el._o3 = null; el.classList.remove('o3on');
    };
    const taps = [];
    let queued = 0, act = () => {};
    const release = (ms) => setTimeout(() => { lock = false; if (queued > 0) { queued--; act(); } }, ms);
    await new Promise((res) => {
      act = () => {
        idleStop();
        const r = fixed ? fixedStep(stage, used) : chainStep(stage, used);
        const tgt = stage === 0 ? sc0 : stage === 1 ? sc1 : ch;
        const fast = sp > 1.6;
        if (r.action === 'tap') {
          used = r.used; paint();
          hap(stage === 0 ? 'light' : 'medium'); snd(used === 1 ? 'cxT2' : 'cxT3', 1 + Math.min(.14, (sp - 1) * .1));
          squash(tgt);
          if (!calm) spray(fx, Math.max(2, Math.round((3 + stage * 2) / (fast ? 2 : 1))));
          idleStart(Math.round(650 / sp));
} else if (r.action === 'up') {
          lock = true;
          const was = stage;
          stage = r.stage; used = r.used;
          hap('heavy'); snd(stage === 1 ? 'cxUp1' : 'cxUp2', 1 + Math.min(.1, (sp - 1) * .07));
          ov.classList.remove('bg0', 'bg1', 'bg2'); ov.classList.add('bg' + stage);   // the page colour starts changing on the tap itself
          // THIS chest opens first: hinged lid, light, a burst, a camera punch (see open3D). It holds open for a moment, fades, then the next chest pops in.
          open3D(tgt, 'cre'[was], { pre: 50 });
          if (!calm) tgt.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.08)', opacity: 0 }], { duration: D(200), delay: D(760), fill: 'forwards', easing: 'ease-in' });
          setTimeout(() => {
            ov.classList.remove('s0', 's1', 's2'); ov.classList.add('s' + stage);
            close3D(tgt);
            labEl.textContent = tr(NAMES[stage]); paint();
            const to = stage === 1 ? sc1 : ch;
            if (!calm) { A0(to, [{ transform: 'scale(.55)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: .6 }, { transform: 'scale(1)', opacity: 1 }], { duration: D(380), easing: 'cubic-bezier(.2,.9,.3,1)' }); burst(fx, (stage === 2 ? 18 : 12) >> (fast ? 1 : 0), stage === 2); }
            idleStart(Math.round(420 / sp));
          }, D(960));
          release(D(1020));
        } else {
          lock = true; queued = 0;
          hap('heavy'); squash(tgt);
          // the server is asked on this very tap, so the prize is usually ready by the time the opening sound has to start
          pending = Promise.resolve().then(() => env.call(kind)).catch(() => ({ ok: false, message: 'Could not open the chest. Try again.' }));
          ov.removeEventListener('pointerdown', f); starsStop(); loopStop(120); res();
        }
      };
      const f = (e) => {
        e.stopPropagation();
        const n = performance.now();
        taps.push(n); if (taps.length > 8) taps.shift();
        sp = tempoOf(taps, n);
        if (lock) { if (queued < 3) queued++; return; }
        act();
      };
      ov.addEventListener('pointerdown', f);
      ov.addEventListener('click', (e) => e.stopPropagation());   // the click that follows the touch must not reach the page behind
    });
    // ---- Epic only: the key. It flies in from the viewer to the heart-shaped lock (3D), pushes in, turns, the lock lights up and clicks ----
    const animDone = (an) => new Promise((r) => { an.onfinish = r; an.oncancel = r; });
    const keyUnlock = async () => {
      const kw = Math.round((st.clientWidth || 260) * .3), P = 'perspective(700px) ';
      const lg = document.createElement('i'); lg.className = 'cx-lkg';
      const key = document.createElement('div'); key.className = 'cx-key';
      key.style.cssText = `width:${kw}px;height:${kw}px;margin:${-kw / 2}px 0 0 ${-kw / 2}px`;
      key.innerHTML = KEY_SVG;
      st.appendChild(lg); st.appendChild(key);
      if (calm) { hap('medium'); CUE.keyTurn(); await wait(220); key.remove(); lg.remove(); return; }
      hap('light');
      await animDone(key.animate([
        { transform: P + 'translateZ(360px) rotateY(40deg) rotateZ(-28deg)', opacity: 0 },
        { opacity: 1, offset: .3 },
        { transform: P + 'translateZ(0) rotateY(0deg) rotateZ(0deg)', opacity: 1 },
      ], { duration: D(380), easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'forwards' }));
      CUE.keyIn(); hap('medium');
      await animDone(key.animate([{ transform: P + 'translateZ(0)' }, { transform: P + 'translateZ(-28px) scale(.94)' }], { duration: D(130), easing: 'ease-in', fill: 'forwards' }));
      hap('heavy');
      const turn = key.animate([
        { transform: P + 'translateZ(-28px) scale(.94) rotateZ(0deg)' },
        { transform: P + 'translateZ(-28px) scale(.94) rotateZ(100deg)', offset: .72 },
        { transform: P + 'translateZ(-28px) scale(.94) rotateZ(90deg)' },
      ], { duration: D(340), easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
      setTimeout(() => {   // the moment the key reaches the end of its turn: click, chime, the lock lights up, the ring and the sparks
        CUE.keyTurn(); hap('success'); ringFx();
        lg.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'scale(1)', offset: .4 }, { opacity: .85, transform: 'scale(1.15)' }], { duration: 420, fill: 'forwards', easing: 'ease-out' });
        burst(fx, 12, true);
      }, D(240));
      await animDone(turn);
      await animDone(key.animate([{ opacity: 1, transform: P + 'translateZ(-28px) scale(.94) rotateZ(90deg)' }, { opacity: 0, transform: P + 'translateZ(-60px) scale(.5) rotateZ(90deg)' }], { duration: D(150), fill: 'forwards' }));
      key.remove(); setTimeout(() => lg.remove(), 400);
    };
    ov.classList.add('go');
    stopLoops();
    const keyP = stage === 2 ? keyUnlock() : Promise.resolve();     // the key belongs to the Epic lock; it plays while the server answers
    // the server decides the prize (asked on the last tap)
    const result = await Promise.race([pending, wait(fixed ? 15000 : 7000).then(() => null)]);
    if (!result || !result.ok) {
      env.toast && env.toast((result && result.message) || tr(fixed ? 'The connection is slow. Your chest is safe, tap it again.' : 'Could not open the chest. Try again.'));
      env.failed && env.failed(kind, result);
      ov.classList.remove('on'); setTimeout(() => { ov.remove(); busy = false; }, 280);
      env.setBack && env.setBack(null);
      env.done && env.done();
      return;
    }
    finished = true;
    env.opened && env.opened(kind, result);
    const rewardPage = prizeOf(result.reward, env.icons(), tier);
    // After the main prize: an extra bonus drop (a separate prize, never instead of the main one) gets its own reveal and celebration.
    const showBonus = (b) => {
      const bl = document.createElement('div');
      bl.className = 'cx-bn2';
      const isItem = b.kind === 'collectible', cv = b.conv;
      const art = isItem ? itemTile(b) : `<div class="cx-bgem">${env.icons().gem}</div>`;
      const line = isItem ? tr('A bonus find! {n} was added to your Reward collection.').replace('{n}', `<em>${esc(b.name || '')}</em>`)
        : cv ? tr('Bonus: you already had {x}, so it became {n} gems.').replace('{x}', `<em>${esc(cv.name || 'that item')}</em>`).replace('{n}', `<em>${b.gems}</em>`)
        : tr('A bonus drop! {n} extra gems fell out of the chest.').replace('{n}', `<em>${b.gems}</em>`);
      bl.innerHTML = `<div class="cx-bn2-bg"></div><div class="cx-bn2-c"><div class="cx-bn2-t">${esc(tr('BONUS REWARD!'))}</div><div class="cx-bn2-a">${art}</div><p>${line}</p></div><button class="cx-bn2-go" type="button">${esc(tr('CONTINUE'))}</button>`;
      ov.appendChild(bl);
      const btn = bl.querySelector('.cx-bn2-go'), card = bl.querySelector('.cx-bn2-c');
      if (!calm) {
        bl.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, fill: 'both' });
        card.animate([{ transform: 'scale(.55) translateY(30px)', opacity: 0 }, { transform: 'scale(1.08)', opacity: 1, offset: .6 }, { transform: 'scale(1)', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.2,.9,.3,1)', fill: 'both' });
        btn.animate([{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 380, fill: 'both' });
        burst(bl, 22, true);
      }
      hap('success'); CUE.cheer(); CUE.sparkle();
      bonusGo = () => { bonusGo = null; hap('light'); close(); };
      btn.onclick = () => { if (bonusGo) bonusGo(); };
    };
    const afterPrize = () => { if (result.bonus && !bonusShown) { bonusShown = true; showBonus(result.bonus); } else close(); };
    const A = (el, k, o) => el.animate(k, Object.assign({ fill: 'both', easing: 'cubic-bezier(.2,.9,.3,1)' }, o));
    ch.classList.remove('shake', 'k1', 'k2');
    await keyP;
    // t = 0: the key has turned and the lock has clicked. The recorded opening sound starts; its loud burst begins 50 ms in, so the lid opens on that exact moment.
    snd('cxOpen');
    await wait(50);
    hap('heavy'); setTimeout(() => hap('success'), 140);
    // the real opening: hinged 3D lid, glowing mouth, light column, god rays, coins / gems / stars, camera punch (see open3D)
    const oe = stage === 0 ? sc0 : stage === 1 ? sc1 : ch;      // the chest that was tapped
    open3D(oe, 'cre'[stage], { pre: 40, epic: stage === 2 });
    if (!calm) {
      // the background changes colour as the light comes out: purple -> deep violet -> warm dark -> the dark of the gem page
      A(q('.cx-bg'), [{ backgroundColor: ['#111c20', '#48befd', '#a87ff4'][stage] }, { backgroundColor: '#5a3a9e', offset: .2 }, { backgroundColor: '#2b2058', offset: .55 }, { backgroundColor: '#111c20' }], { duration: 1700, easing: 'ease-in-out' });
      const vg = document.createElement('i'); vg.className = 'cx-vg'; ov.insertBefore(vg, q('.cx-st'));
      A(vg, [{ opacity: 0 }, { opacity: 1 }], { duration: 700, easing: 'ease-out' });
    }
    A(glow, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.4)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1.05)' }], { duration: 600 });
    A(cone, [{ opacity: 0 }, { opacity: 1 }], { duration: 700 });
    if (!calm) {
      burst(fx, 24, true);
      // gems from inside the chest fly up and out of the screen (your own pink gem art)
      const gemArt = env.icons().gem, sw = st.clientWidth || 240;
      for (let i = 0; i < 9; i++) {
        const g = document.createElement('div'), sz = Math.round(sw * rnd(.1, .17));
        g.className = 'cx-fg'; g.style.cssText = `width:${sz}px;height:${Math.round(sz * 1.21)}px`; g.innerHTML = gemArt; fx.appendChild(g);
        const dx = rnd(-.85, .85) * sw, up = (ov.clientHeight || 700) * rnd(.45, .8), r1 = rnd(-300, 300), dl = i * 55 + rnd(0, 40);
        g.animate([
          { transform: 'translate(-50%,-50%) translate(0,0) scale(.3) rotate(0deg)', opacity: 0 },
          { transform: `translate(-50%,-50%) translate(${dx * .35}px,${-up * .55}px) scale(1) rotate(${r1 * .4}deg)`, opacity: 1, offset: .3, easing: 'cubic-bezier(.2,.7,.4,1)' },
          { transform: `translate(-50%,-50%) translate(${dx}px,${-up}px) scale(.8) rotate(${r1}deg)`, opacity: 0 },
        ], { duration: rnd(900, 1300), delay: dl, easing: 'cubic-bezier(.3,.6,.5,1)', fill: 'both' }).onfinish = () => g.remove();
        setTimeout(() => hap('tick'), 40 + dl);
      }
    }
    await wait(760);
    // the OPEN chest (light still pouring out of it) dips, then rises into the air, tilting and growing, trailing sparkles, and disappears at the top
    if (!calm) {
      hap('heavy');
      A(oe, [
        { transform: 'translateY(0) scale(1) rotate(0deg)', opacity: 1 },
        { transform: 'translateY(7%) scale(1.03,.96) rotate(0deg)', opacity: 1, offset: .13 },
        { transform: 'translateY(-14%) scale(1.06) rotate(-4deg)', opacity: 1, offset: .36 },
        { transform: 'translateY(-95%) scale(1.14) rotate(5deg)', opacity: 1, offset: .7 },
        { transform: 'translateY(-210%) scale(1.3) rotate(-6deg)', opacity: 0 },
      ], { duration: 1050, easing: 'cubic-bezier(.4,0,.7,.5)' });
      const sh = document.createElement('i'); sh.className = 'cx-shock'; ov.insertBefore(sh, q('.cx-st'));
      A(sh, [{ opacity: .9, transform: 'scale(.3)' }, { opacity: 0, transform: 'scale(4.2)' }], { duration: 900, easing: 'ease-out' }).onfinish = () => sh.remove();
      burst(fx, 10, false);
      // sparkle trail: little stars are left in the air where the chest has just been
      let trail = 0;
      const tt = setInterval(() => {
        if (++trail > Math.round(26 * QL) || !ov.isConnected) { clearInterval(tt); return; }
        const r = oe.getBoundingClientRect(), o = ov.getBoundingClientRect();
        const s = document.createElement('i'), z = rnd(7, 17);
        s.className = 'cx-s1'; s.style.cssText = `width:${z}px;height:${z}px;color:${Math.random() < .6 ? '#fff' : '#ffe08a'}`;
        s.innerHTML = '<u></u>' + STAR; layer.appendChild(s);
        const x = r.left - o.left + r.width * rnd(.2, .8), y = r.top - o.top + r.height * rnd(.55, .95);
        s.animate([
          { transform: `translate3d(${x}px,${y}px,0) translate(-50%,-50%) scale(.3)`, opacity: 0 },
          { transform: `translate3d(${x + rnd(-14, 14)}px,${y + 10}px,0) translate(-50%,-50%) scale(1)`, opacity: 1, offset: .25 },
          { transform: `translate3d(${x + rnd(-30, 30)}px,${y + rnd(40, 90)}px,0) translate(-50%,-50%) scale(.2)`, opacity: 0 },
        ], { duration: rnd(500, 800), easing: 'ease-out' }).onfinish = () => s.remove();
      }, 38);
    }
    A(glow, [{ opacity: 1 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1.25)' }], { duration: 800 });
    await wait(300);
    // t = 0.8 s  the dark comes down from the top while the recorded sound dies away (it ends at about 2.1 s)
    A(dk, [{ transform: 'translateY(-100%)' }, { transform: 'translateY(0)' }], { duration: 850, easing: 'cubic-bezier(.4,0,.2,1)' });
    A(st, [{ opacity: 1, transform: 'translateX(-50%) scale(1)' }, { opacity: 0, transform: 'translateX(-50%) scale(.92)' }], { duration: 750, delay: 250, easing: 'ease-in' });
    await wait(1050);
    ov.classList.add('dark');
    if (rewardPage.dark) ov.classList.add('gemp');
    if (rewardPage.gem) ov.classList.add('gemd');   // the Double Gems page: a gem-coloured page, no bubbles
    if (rewardPage.dark) {
      // Gem prize. The screen stays dark and quiet for a moment (as in the video), then your pink gems fall from above the screen
      // and land at random spots of a mountain-shaped pile. The recorded gem sound is started so that its first hit is the first landing.
      const gems = Math.max(0, +(result.reward && result.reward.gems) || 0);
      const W = ov.clientWidth || 360, H = ov.clientHeight || 700;
      const N = calm ? Math.min(28, pileCount(gems)) : pileCount(gems);
      const L = pileLayout(N, W, H);
      const shades = gemShades(env.icons().gem);
      const gemIc = env.icons().gem;
      const rain = document.createElement('div');
      rain.className = 'cx-rain';
      rain.innerHTML = '<i class="cx-pg"></i><i class="cx-ps"></i>';
      ov.insertBefore(rain, q('.cx-wipe'));
      const pg = rain.firstChild, ps = rain.children[1];
      ps.style.cssText = `left:${L.cx}px;top:${L.baseY + L.gh * .12}px;width:${Math.round(W * .84)}px`;
      pg.style.cssText = `left:${L.cx}px;top:${(L.topY + L.baseY) / 2}px;width:${Math.round(W * 1.05)}px;height:${Math.round(W * .8)}px`;
      ov.classList.add('fin', 'rainy'); fin.style.opacity = '1';
      big.innerHTML = `<span class="cx-bn">+0</span><span class="cx-gic">${gemIc}</span>`; big.style.opacity = '0';
      cap.innerHTML = `<span>${rewardPage.html}</span>`; cap.style.opacity = '0';
      go.textContent = tr(rewardPage.btn);
      // gem counter, top right: counts up while the gems land
      const cnt = document.createElement('div');
      cnt.className = 'cx-cnt';
      cnt.innerHTML = `<span class="cx-cg">${gemIc}</span><b>${gemsBefore.toLocaleString()}</b>`;
      ov.appendChild(cnt);
      const cb = cnt.querySelector('b');
      let counting = false;
      const startCount = () => {
        if (counting) return; counting = true;
        const c0 = performance.now(), to = gemsBefore + gems;
        const stp = () => { const k = Math.min(1, (performance.now() - c0) / 1200); cb.textContent = Math.round(gemsBefore + (to - gemsBefore) * (1 - Math.pow(1 - k, 3))).toLocaleString(); if (k < 1 && ov.isConnected) requestAnimationFrame(stp); };
        requestAnimationFrame(stp);
      };
      // the number and the sentence sit ABOVE the mountain (never on top of the gems)
      const rwEl = q('.cx-rw');
      rwEl.style.cssText = `position:absolute;left:0;right:0;width:100%;top:${Math.max(Math.round(H * .07), Math.round(L.topY - 168))}px;margin:0`;
      await wait(calm ? 200 : 520);
      // landing plan: the lowest gems land first, so the mountain grows from the ground up; everything lands inside about 1.2 s
      const span = 1200, order = L.items.map((it, i) => i).sort((a, b) => L.items[a].c - L.items[b].c);
      const plan = L.items.map(() => null);
      let firstLand = 1e9;
      order.forEach((idx, rank) => {
        const it = L.items[idx];
        const dly = (rank / N) * span + rnd(0, 70), dur = 480 + (it.ty / H) * 420 + rnd(0, 110);
        plan[idx] = { dly, dur }; firstLand = Math.min(firstLand, dly + dur);
      });
      let landed = 0, lastH = 0;
      setTimeout(() => snd('cxGems'), Math.max(0, firstLand - 50));
      setTimeout(() => hap('medium'), Math.max(0, firstLand));
      await new Promise((res) => {
        L.items.forEach((it, i) => {
          const wpx = Math.round(L.gw * it.s), hpx = Math.round(L.gh * it.s);
          const el = document.createElement('div'), inn2 = document.createElement('div');
          el.className = 'cx-g'; inn2.className = 'cx-gi';
          el.style.cssText = `width:${wpx}px;height:${hpx}px`;
          inn2.innerHTML = shades[it.sh];
          if (it.fl < 0) inn2.firstChild.style.transform = 'scaleX(-1)';
          el.appendChild(inn2); rain.appendChild(el);
          const x0 = it.tx + rnd(-46, 46), y0 = -hpx - rnd(10, 200), r0 = it.rot + rnd(-160, 160);
          const p = plan[i];
          el.animate([
            { transform: `translate3d(${x0 - wpx / 2}px,${y0}px,0) rotate(${r0}deg)` },
            { transform: `translate3d(${it.tx - wpx / 2}px,${it.ty - hpx / 2}px,0) rotate(${it.rot}deg)` },
          ], { duration: p.dur, delay: p.dly, easing: 'cubic-bezier(.45,0,.85,.55)', fill: 'both' }).onfinish = () => {
            landed++;
            startCount();
            if (!calm) cb.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.16)' }, { transform: 'scale(1)' }], { duration: 160 });
            const n = performance.now(); if (n - lastH > 70) { lastH = n; hap(landed > N * .85 ? 'light' : 'tick'); }
            if (!calm) {
              inn2.animate([{ transform: 'translateY(0) scale(1,1)' }, { transform: 'translateY(-10%) scale(.94,1.07)', offset: .35 }, { transform: 'translateY(0) scale(1.07,.93)', offset: .7 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
              if (landed % 3 === 0) {
                const d = document.createElement('i'); d.className = 'cx-dust';
                d.style.cssText = `left:${it.tx}px;top:${it.ty + hpx * .3}px`; rain.appendChild(d);
                d.animate([{ transform: 'translate(-50%,-50%) scale(.3)', opacity: .7 }, { transform: 'translate(-50%,-85%) scale(1.8)', opacity: 0 }], { duration: 460, easing: 'ease-out' }).onfinish = () => d.remove();
              }
            }
            if (landed >= N) res();
          };
        });
        // the soft glow and ground shadow grow with the pile
        if (!calm) { pg.animate([{ opacity: 0, transform: 'translate(-50%,-50%) scale(.6)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }], { duration: span + 700, easing: 'ease-out', fill: 'both' }); ps.animate([{ opacity: 0, transform: 'translate(-50%,0) scaleX(.4)' }, { opacity: 1, transform: 'translate(-50%,0) scaleX(1)' }], { duration: span, easing: 'ease-out', fill: 'both' }); }
        else { pg.style.opacity = '1'; ps.style.opacity = '1'; }
      });
      hap('success');
      // the number counts up while the pile settles, then the text and the button slide in
      big.style.opacity = '1';
      const bn = big.querySelector('.cx-bn');
      A(big, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1.15)', offset: .6 }, { opacity: 1, transform: 'scale(1)' }], { duration: 480 });
      const cs = performance.now(), cd = Math.min(900, 300 + gems * 6);
      const tick = () => { const k = Math.min(1, (performance.now() - cs) / cd); bn.textContent = '+' + Math.round(gems * (1 - Math.pow(1 - k, 3))); if (k < 1 && ov.isConnected) requestAnimationFrame(tick); };
      tick();
      if (!calm) for (let i = 0; i < 7; i++) {
        const g = L.items[Math.floor(rnd(0, N))], s = document.createElement('i');
        s.className = 'cx-sp tw'; s.style.cssText = `left:${g.tx - L.gw * .15}px;top:${g.ty - L.gh * .25}px;width:${Math.round(rnd(12, 22))}px;height:${Math.round(rnd(12, 22))}px;--d:${rnd(1.2, 2.2).toFixed(2)}s;animation-delay:${rnd(0, 1.2).toFixed(2)}s`;
        s.innerHTML = STAR; rain.appendChild(s);
      }
      await wait(170);
      A(cap, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 420 });
      await wait(260);
      A(go, [{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], { duration: 440 });
      go.style.pointerEvents = 'auto';
      go.onclick = () => { go.onclick = null; hap('light'); afterPrize(); };
      return;
    }
    // 2.35  the prize pops in on the dark page
    pot.innerHTML = rewardPage.img;
    pot.classList.toggle('wide', !!rewardPage.dark); pot.classList.toggle('tube', !!rewardPage.tube);
    big.textContent = rewardPage.big;
    cap.innerHTML = `<span>${rewardPage.html}</span>`;
    go.textContent = tr(rewardPage.btn);
    A(pot, [{ opacity: 0, transform: 'scale(.5)' }, { opacity: 1, transform: 'scale(1.1)', offset: .65 }, { opacity: 1, transform: 'scale(1)' }], { duration: 520 });
    hap('medium');
    CUE.prize();
    await wait(520);
    // 2.85  lavender bubbles rise from the bottom right and flood the page
    CUE.flood();
    const sizes = [[90, 78, 8], [150, 64, 22], [64, 88, 40], [270, 40, 4], [420, 30, 0], [620, 18, -6], [110, 8, 60], [180, 20, 80], [80, 55, 95], [230, 70, 70], [130, 4, 30]];
    sizes.forEach(([s, x, y], i) => {
      const b = document.createElement('i');
      b.className = 'cx-wb';
      b.style.cssText = `width:${s}px;height:${s}px;right:${-Math.round(s * (.15 + x / 400))}px;bottom:${-Math.round(s * (.3 - y / 200))}px`;
      wipe.appendChild(b);
      if (s > 100) setTimeout(() => hap('tick'), i * 95);
      A(b, [{ transform: 'scale(0)', opacity: .95 }, { transform: 'scale(1)', opacity: .95 }], { duration: 520 + i * 40, delay: i * 95, easing: 'cubic-bezier(.2,.75,.3,1)' });
    });
    const flood = document.createElement('i');
    flood.className = 'cx-flood';
    wipe.appendChild(flood);
    A(flood, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: 480, easing: 'ease-in' });
    fin.style.opacity = '0';
    await wait(700);
    // 3.55  the prize page appears under the bubbles
    ov.classList.add('fin');
    A(fin, [{ opacity: 0 }, { opacity: 1 }], { duration: 420 });
    A(wipe, [{ opacity: 1 }, { opacity: 0 }], { duration: 520, delay: 120 });
    await wait(250);
    big.style.opacity = '0';
    A(big, [{ opacity: 0, transform: 'scale(.5)' }, { opacity: 1, transform: 'scale(1.18)', offset: .6 }, { opacity: 1, transform: 'scale(1)' }], { duration: 480 });
    hap('success');
    CUE.reveal();
    await wait(170);
    A(cap, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 420 });
    await wait(260);
    A(go, [{ opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'none' }], { duration: 440 });
    go.style.pointerEvents = 'auto';
    let lastTick = 0;
    if (rewardPage.gem) gemDecor(q('.cx-fb'), env.icons().gem);
    else if (!rewardPage.dark) stop.fn = bubbles(q('.cx-fb'), ov.clientHeight || 700, ov.clientWidth || 360, () => { const n = performance.now(); if (n - lastTick > 90) { lastTick = n; hap('tick'); } });
    go.onclick = () => { go.onclick = null; hap('light'); afterPrize(); };
  }
  return { open, busy: () => busy, setMute: (m) => { MUTE = !!m; } };
}
