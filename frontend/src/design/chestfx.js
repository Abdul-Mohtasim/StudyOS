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
import lidUrl from './assets/chest_lid.png';
import baseUrl from './assets/chest_base.png';
import lidRare from './assets/chest_lid_rare.png';
import baseRare from './assets/chest_base_rare.png';
import lidMega from './assets/chest_lid_mega.png';
import baseMega from './assets/chest_base_mega.png';
import potionUrl from './assets/potion.png';
import { playSfx, preloadSfx, fadeSfx } from './sfx.js';
const CX_SOUNDS = ['cxT1', 'cxT2', 'cxT3', 'cxUp1', 'cxUp2', 'cxOpen', 'cxGems'];
import { translate as tr } from '../i18n';

const STAR = '<svg viewBox="-1 -1 2 2" aria-hidden="true"><path d="M0 -1Q.09 -.09 1 0Q.09 .09 0 1Q-.09 .09 -1 0Q-.09 -.09 0 -1Z" fill="currentColor"/></svg>';
const BOLT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.6 2.6 5.2 13.1c-.5.6-.1 1.5.7 1.5h4.2l-1.3 6.2c-.2.8.8 1.2 1.3.6l8.6-10.6c.5-.6.1-1.5-.7-1.5h-4.2l1.2-5.7c.2-.8-.8-1.2-1.4-.5z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
const COMMON_CHEST = '<svg viewBox="0 0 347 280" aria-hidden="true"><ellipse cx="173" cy="262" rx="150" ry="9" fill="#000" opacity=".16"/><rect x="38" y="206" width="271" height="62" rx="24" fill="#404f4e"/><rect x="70" y="14" width="207" height="214" rx="9" fill="#d27c08"/><path d="M70 52H277V66H70Z" fill="#bd6c05"/><path d="M70 120H277V132H70Z" fill="#bd6c05" opacity=".9"/><path d="M70 176H277V190H70Z" fill="#bd6c05"/><path d="M70 52H277" stroke="#dc8d1c" stroke-width="3"/><path d="M70 120H277" stroke="#dc8d1c" stroke-width="3"/><rect x="14" y="2" width="68" height="240" rx="24" fill="#fcd3a3"/><rect x="265" y="2" width="68" height="240" rx="24" fill="#fcd3a3"/><rect x="0" y="48" width="42" height="150" rx="21" fill="#fcd3a3"/><rect x="305" y="48" width="42" height="150" rx="21" fill="#fcd3a3"/><path d="M14 142H82V218A24 24 0 0 1 58 242H38A24 24 0 0 1 14 218Z" fill="#f2b686"/><path d="M265 142H333V218A24 24 0 0 1 309 242H289A24 24 0 0 1 265 218Z" fill="#f2b686"/><path d="M0 142H42V178A21 21 0 0 1 21 198A21 21 0 0 1 0 178Z" fill="#f2b686"/><path d="M305 142H347V178A21 21 0 0 1 326 198A21 21 0 0 1 305 178Z" fill="#f2b686"/><rect x="44" y="132" width="259" height="58" rx="10" fill="#f2b686"/><rect x="44" y="132" width="259" height="9" rx="4.5" fill="#fde3c8"/><circle cx="173" cy="164" r="33" fill="#f4b88a"/><circle cx="173" cy="164" r="24" fill="#fde6d0"/></svg>';
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V5M5.5 11.5L12 5l6.5 6.5" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const rnd = (a, b) => a + Math.random() * (b - a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const calmMode = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const ART = { plain: [lidUrl, baseUrl], rare: [lidRare, baseRare], mega: [lidMega, baseMega] };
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
  ping() { tone(1320, .18, { g: .07 }); tone(1980, .22, { t: .08, g: .05 }); }
};
export const chestCue = CUE;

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
  if (stage >= 2) return { stage: 2, used: 3, action: 'open' };
  const u = used + 1;
  if (u < 3) return { stage, used: u, action: 'tap' };
  return { stage: stage + 1, used: stage + 1 === 1 ? 1 : 3, action: 'up' };
}
export const chainMsg = (stage, used) => (stage === 0 ? 'Tap! Tap!' : stage === 1 ? (used >= 2 ? '1 chance left!' : 'Tap! Tap!') : 'Tap to open!');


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
  const petal = (box, x, y) => {
    const p = document.createElement('i');
    p.className = 'cx-pt';
    p.style.cssText = `left:${x}%;top:${y}%;--r:${Math.round(rnd(-50, 50))}deg;--d:${rnd(3.2, 5.2).toFixed(2)}s;animation-delay:${rnd(0, 3).toFixed(2)}s`;
    box.appendChild(p);
  };
  const idleFx = (box) => {
    const spots = [[-14, 18, 20], [96, 14, 14], [112, 54, 18], [-8, 78, 14], [86, 100, 22], [8, -10, 12], [60, -14, 16], [38, 112, 12], [102, 86, 10]];
    spots.forEach(([x, y, sz], i) => {
      const s = sparkle(box, x, y, sz, { cls: 'tw' });
      s.style.setProperty('--d', (1.6 + (i % 4) * .45).toFixed(2) + 's');
      s.style.animationDelay = (i * 0.37).toFixed(2) + 's';
    });
    for (let i = 0; i < 6; i++) petal(box, rnd(-10, 108), rnd(-4, 100));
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
      const en = m >= 3 ? 'XP Boost activated! Earn triple XP for the next {n} minutes.' : m >= 2 ? 'XP Boost activated! Earn double XP for the next {n} minutes.' : 'Good job! Earn extra XP for the next {n} minutes.';
      return { img: art, big: 'x' + m, html: sent(en, min), btn: 'CONTINUE', tube: art === TUBE };
    }
    if (k === 'unlock') {
      const it = rw.item, nm = tr(ITEM_NAME[it] || 'a new item');
      const art = /^theme_/.test(it) ? themeIc(it) : it === 'widgets' ? WIDGETIC : STARIC;
      const isTheme = /^theme_/.test(it);
      return { img: art, big: tr('NEW'), html: tr(isTheme ? 'You unlocked the {n}! Find it in your theme settings.' : 'You unlocked {n}! It is yours to keep.').replace('{n}', `<em>${esc(nm)}</em>`), btn: 'CONTINUE' };
    }
    if (k === 'freeze') return { img: icons.freeze, big: 'x1', html: tr('Streak Freeze added. Your streak is safer now.'), btn: 'CONTINUE' };
    if (k === 'double') { const h = Math.round((rw.doubleMin || 60) / 60); return { img: icons.gem, big: 'x2', html: sent(h === 1 ? 'Double Gems is on for the next {n} hour.' : 'Double Gems is on for the next {n} hours.', h), btn: 'CONTINUE' }; }
    const g = (rw && rw.gems) || 0;
    return { img: GEMPILE, big: '', html: sent('You earned {n} gems! Great work sticking with it.', g), btn: 'I CAN DO IT', dark: true };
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

  /* ---- the whole experience ---- */
  async function open(kind) {
    if (busy) return;
    busy = true;
    const calm = calmMode();
    const tier = tierOf(kind);
    const [lidSrc, baseSrc] = ART.plain;
    const ov = document.createElement('div');
    ov.className = 'cx chain bg0 s0';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-label', 'Chest');
    ov.innerHTML = `<div class="cx-bg"></div><div class="cx-dk"></div><div class="cx-fin"><div class="cx-fb"></div></div>
<div class="cx-lab">${esc(tr('COMMON'))}</div>
<div class="cx-st"><div class="cx-glow"></div><div class="cx-cone"></div><i class="cx-sh"></i>
<div class="cx-sc c0">${COMMON_CHEST}</div>
<div class="cx-sc c1"><img class="cx-base" src="${ART.rare[1]}" alt="" draggable="false" decoding="async"><img class="cx-lid" src="${ART.rare[0]}" alt="" draggable="false" decoding="async"></div>
<div class="cx-ch"><i class="cx-in"></i><img class="cx-base" src="${baseSrc}" alt="" draggable="false" decoding="async"><img class="cx-lid" src="${lidSrc}" alt="" draggable="false" decoding="async"></div>
<div class="cx-fx"></div></div>
<div class="cx-tap">${esc(tr('Tap! Tap!'))}</div>
<div class="cx-pips" aria-hidden="true"><i>${ARROW}</i><i>${ARROW}</i><i>${ARROW}</i></div>
<div class="cx-wipe"></div>
<div class="cx-pz"><div class="cx-pot"></div><div class="cx-rw"><b class="cx-big"></b><p class="cx-cap"></p></div></div>
<button class="cx-go" type="button">${esc(tr('CONTINUE'))}</button>`;
    host.appendChild(ov);
    const q = (s) => ov.querySelector(s);
    const st = q('.cx-st'), ch = q('.cx-ch'), lid = q('.cx-lid'), inn = q('.cx-in'), fx = q('.cx-fx'), glow = q('.cx-glow'), cone = q('.cx-cone');
    const dk = q('.cx-dk'), fin = q('.cx-fin'), pot = q('.cx-pot'), wipe = q('.cx-wipe'), big = q('.cx-big'), cap = q('.cx-cap'), go = q('.cx-go'), tapEl = q('.cx-tap');
    const pips = [...ov.querySelectorAll('.cx-pips i')];
    idleFx(fx);
    CX_SOUNDS.forEach((n) => preloadSfx(n));   // every recorded sound is decoded before the first tap
    requestAnimationFrame(() => ov.classList.add('on'));
    hap('light');

    // the chest never stops shaking and the phone keeps buzzing until it is open; every knock makes both stronger
    let spr = null;
    const startLoops = () => { spr = setInterval(() => spray(fx, 2), 900); };
    const stopLoops = () => { clearInterval(spr); spr = null; };
    let stop = { fn: null };
    let finished = false;
    const close = () => {
      stopLoops();
      if (stop.fn) { stop.fn(); stop.fn = null; }
      ov.classList.remove('on');
      setTimeout(() => { ov.remove(); busy = false; }, 280);
      env.setBack && env.setBack(null);
      env.done && env.done();
    };
    // leaving before the third knock costs nothing: the prize has not been asked for yet
    env.setBack && env.setBack(() => { if (ov.classList.contains('fin') && go.onclick) go.onclick(); else if (!finished && !ov.classList.contains('go')) close(); return true; });

    // Common -> Rare -> Epic -> open. One tap = one step (see chainStep). The prize is only asked from the server on the last tap.
    const labEl = q('.cx-lab'), sc0 = q('.c0'), sc1 = q('.c1');
    const NAMES = ['COMMON', 'RARE', 'EPIC'];
    let stage = 0, used = 0, lock = false, pending = null, cur = null;
    // one recorded sound at a time: a new one fades the previous one out in 45 ms (no clicks, no pile-up)
    const snd = (n) => { if (cur) fadeSfx(cur); cur = playSfx(n); };
    const paint = () => {
      pips.forEach((p, i) => { p.className = i < used ? 'sp' : i === used ? 'cur' : 'rm'; });
      tapEl.textContent = tr(stage === 2 ? 'TAP TO OPEN' : chainMsg(stage, used));
    };
    paint();
    const squash = (el) => { if (!calm) el.animate([{ transform: 'none' }, { transform: 'translateY(4%) scale(1.06,.92)' }, { transform: 'translateY(-1.5%) scale(.99,1.03)' }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.3,.9,.4,1)' }); };
    const flash = () => { const w = document.createElement('i'); w.className = 'cx-fl'; ov.appendChild(w); w.animate([{ opacity: .55 }, { opacity: 0 }], { duration: 300, easing: 'ease-out' }).onfinish = () => w.remove(); };
    await new Promise((res) => {
      const f = (e) => {
        e.stopPropagation();
        if (lock) return;
        const r = chainStep(stage, used);
        const cur = stage === 0 ? sc0 : stage === 1 ? sc1 : ch;
        if (r.action === 'tap') {
          used = r.used; paint();
          hap(stage === 0 ? 'light' : 'medium'); snd(stage === 0 ? (used === 1 ? 'cxT1' : 'cxT2') : 'cxT3');
          squash(cur);
          if (!calm) spray(fx, 3 + stage * 2);
        } else if (r.action === 'up') {
          lock = true;
          stage = r.stage; used = r.used;
          hap('heavy'); setTimeout(() => hap('success'), 90); snd(stage === 1 ? 'cxUp1' : 'cxUp2');
          ov.classList.remove('bg0', 'bg1', 'bg2'); ov.classList.add('bg' + stage);   // the page colour starts changing on the tap itself
          if (!calm) { flash(); A0(cur, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.1)', opacity: 1, offset: .4 }, { transform: 'scale(.7)', opacity: 0 }], { duration: 240, easing: 'ease-in' }); }
          setTimeout(() => {
            ov.classList.remove('s0', 's1', 's2'); ov.classList.add('s' + stage);
            labEl.textContent = tr(NAMES[stage]); paint();
            const to = stage === 1 ? sc1 : ch;
            if (!calm) { A0(to, [{ transform: 'scale(.55)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: .6 }, { transform: 'scale(1)', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.2,.9,.3,1)' }); burst(fx, stage === 2 ? 18 : 12, stage === 2); }
            if (stage === 2) { ch.classList.add('shake'); if (!calm) startLoops(); }
          }, 230);
          setTimeout(() => { lock = false; }, 560);
        } else {
          lock = true;
          hap('heavy'); squash(ch);
          // the server is asked on this very tap, so the prize is usually ready by the time the opening sound has to start
          pending = Promise.resolve().then(() => env.call(kind)).catch(() => ({ ok: false, message: 'Could not open the chest. Try again.' }));
          ov.removeEventListener('click', f); res();
        }
      };
      ov.addEventListener('click', f);
    });
    ov.classList.add('go');
    stopLoops();
    // the server decides the prize (asked on the last tap)
    const result = await Promise.race([pending, wait(7000).then(() => null)]);
    if (!result || !result.ok) {
      env.toast && env.toast((result && result.message) || tr('Could not open the chest. Try again.'));
      env.failed && env.failed(kind, result);
      ov.classList.remove('on'); setTimeout(() => { ov.remove(); busy = false; }, 280);
      env.setBack && env.setBack(null);
      env.done && env.done();
      return;
    }
    finished = true;
    env.opened && env.opened(kind, result);
    const rewardPage = prizeOf(result.reward, env.icons(), tier);
    const A = (el, k, o) => el.animate(k, Object.assign({ fill: 'both', easing: 'cubic-bezier(.2,.9,.3,1)' }, o));
    ch.classList.remove('shake', 'k1', 'k2');
    // t = 0: the recorded opening sound starts. Its loud burst begins 50 ms in, so the lid pops on that exact moment.
    snd('cxOpen');
    await wait(50);
    hap('heavy'); setTimeout(() => hap('success'), 140);
    A(lid, [{ transform: 'translateY(0) rotate(0)' }, { transform: 'translateY(-27%) rotate(-5deg)', offset: .5 }, { transform: 'translateY(-21%) rotate(-3deg)' }], { duration: 520 });
    A(inn, [{ transform: 'scaleY(0)', opacity: 0 }, { transform: 'scaleY(1)', opacity: 1 }], { duration: 360 });
    A(glow, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.4)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }], { duration: 600 });
    A(cone, [{ opacity: 0 }, { opacity: 1 }], { duration: 700 });
    if (!calm) burst(fx, 22, true);
    await wait(420);
    // 0.95  the chest floats up while the light grows
    if (!calm) { A(ch, [{ transform: 'translateY(0) scale(1)', opacity: 1 }, { transform: 'translateY(-14%) scale(1.04)', opacity: 1, offset: .35 }, { transform: 'translateY(-170%) scale(1.25)', opacity: 1 }], { duration: 900, easing: 'cubic-bezier(.5,0,.8,.5)' }); burst(fx, 8, false); }
    A(glow, [{ opacity: 1 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1.25)' }], { duration: 800 });
    await wait(300);
    // t = 0.8 s  the dark comes down from the top while the recorded sound dies away (it ends at about 2.1 s)
    A(dk, [{ transform: 'translateY(-100%)' }, { transform: 'translateY(0)' }], { duration: 850, easing: 'cubic-bezier(.4,0,.2,1)' });
    A(st, [{ opacity: 1, transform: 'translateX(-50%) scale(1)' }, { opacity: 0, transform: 'translateX(-50%) scale(.92)' }], { duration: 750, delay: 250, easing: 'ease-in' });
    await wait(1050);
    ov.classList.add('dark');
    if (rewardPage.dark) ov.classList.add('gemp');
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
      go.onclick = () => { go.onclick = null; hap('light'); close(); };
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
    if (!rewardPage.dark) stop.fn = bubbles(q('.cx-fb'), ov.clientHeight || 700, ov.clientWidth || 360, () => { const n = performance.now(); if (n - lastTick > 90) { lastTick = n; hap('tick'); } });
    go.onclick = () => { go.onclick = null; hap('light'); close(); };
  }
  return { open, busy: () => busy };
}
