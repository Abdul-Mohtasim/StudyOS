/* eslint-disable */
/* StudyOS flame mascot: Word Match story poses.
   gameWaveR / gameWaveL  the flame hangs on the right / left edge of the screen, looks at the speech bubble, blinks, smiles and waves.
   gameCry                sitting square-on with its feet showing, hands hidden, teary eyes, sad brows and a wobbling mouth.
   Added next to the other actions without changing them; the rig draws no arms when a keyframe says arms:0. */
import "./flame_rig.js";
import "./flame_actions.js";

const G = typeof window !== "undefined" ? window : globalThis;
const ACT = G.FLAME_ACTIONS;
const m = (...o) => Object.assign({}, ...o);

const HANG = { y: 4, sx: 1.02, sy: .98, lfx: -8, rfx: 8, hair: 1.15, lidB: .28, shine: 1.3 };
const SITQ = { y: 30, sx: 1.07, sy: .93, lfx: -30, rfx: 30, lfy: 0, rfy: 0, lfa: -8, rfa: 8, arms: 0 };

const NEW = {
  /* on the right edge: looks left at the bubble, left hand waves, little bounce, happy eyes */
  gameWaveR: { loop: 1, k: [
    { p: m(HANG, { rot: -7, tilt: -6, look: -.9, mouth: 'smile', lhx: -52, lhy: -30 }), d: 500, e: 'inout' },
    { p: m(HANG, { rot: -9, tilt: -8, look: -.9, mouth: 'open', eyes: 'happy', lhx: -86, lhy: -104, y: 0 }), d: 300, e: 'back' },
    { p: m(HANG, { rot: -8, tilt: -6, look: -.9, mouth: 'big', eyes: 'happy', lhx: -62, lhy: -122, y: 2 }), d: 240, e: 'inout' },
    { p: m(HANG, { rot: -9, tilt: -8, look: -.9, mouth: 'open', eyes: 'happy', lhx: -86, lhy: -104, y: 0 }), d: 240, e: 'inout' },
    { p: m(HANG, { rot: -8, tilt: -6, look: -.9, mouth: 'big', eyes: 'happy', lhx: -62, lhy: -122, y: 2 }), d: 240, e: 'inout' },
    { p: m(HANG, { rot: -9, tilt: -8, look: -.9, mouth: 'open', eyes: 'happy', lhx: -86, lhy: -104, y: 0 }), d: 240, e: 'inout' },
    { p: m(HANG, { rot: -7, tilt: -5, look: -.7, mouth: 'smile', lhx: -56, lhy: -40 }), d: 520, e: 'out' },
    { p: m(HANG, { rot: -6, tilt: -4, look: -1, lookY: .2, mouth: 'smile', lhx: -54, lhy: -26, squint: .12 }), d: 900, e: 'inout' }
  ] },
  /* on the left edge: the same, mirrored */
  gameWaveL: { loop: 1, k: [
    { p: m(HANG, { rot: 7, tilt: 6, look: .9, mouth: 'smile', rhx: 52, rhy: -30 }), d: 500, e: 'inout' },
    { p: m(HANG, { rot: 9, tilt: 8, look: .9, mouth: 'open', eyes: 'happy', rhx: 86, rhy: -104, y: 0 }), d: 300, e: 'back' },
    { p: m(HANG, { rot: 8, tilt: 6, look: .9, mouth: 'big', eyes: 'happy', rhx: 62, rhy: -122, y: 2 }), d: 240, e: 'inout' },
    { p: m(HANG, { rot: 9, tilt: 8, look: .9, mouth: 'open', eyes: 'happy', rhx: 86, rhy: -104, y: 0 }), d: 240, e: 'inout' },
    { p: m(HANG, { rot: 8, tilt: 6, look: .9, mouth: 'big', eyes: 'happy', rhx: 62, rhy: -122, y: 2 }), d: 240, e: 'inout' },
    { p: m(HANG, { rot: 9, tilt: 8, look: .9, mouth: 'open', eyes: 'happy', rhx: 86, rhy: -104, y: 0 }), d: 240, e: 'inout' },
    { p: m(HANG, { rot: 7, tilt: 5, look: .7, mouth: 'smile', rhx: 56, rhy: -40 }), d: 520, e: 'out' },
    { p: m(HANG, { rot: 6, tilt: 4, look: 1, lookY: .2, mouth: 'smile', rhx: 54, rhy: -26, squint: .12 }), d: 900, e: 'inout' }
  ] },
  /* sitting and crying: teary eyes, sad brows, a wobbling mouth, a small sob, tears falling */
  gameCry: { loop: 1, k: [
    { p: m(SITQ, { eyes: 'teary', brows: 'sad', extra: 'tears', mouth: 'wobble', lidT: .22, lidA: -14, pup: 1.12, lookY: .9, tilt: -3, hair: .5 }), d: 700, e: 'inout' },
    { p: m(SITQ, { eyes: 'teary', brows: 'sad', extra: 'tears', mouth: 'frown', lidT: .26, lidA: -16, pup: 1.1, lookY: 1, tilt: 3, hair: .45, y: 33, sy: .91 }), d: 650, e: 'inout' },
    { p: m(SITQ, { eyes: 'teary', brows: 'sad', extra: 'tears', mouth: 'wobble', lidT: .22, lidA: -14, pup: 1.12, lookY: .9, tilt: -2, hair: .5, y: 30 }), d: 500, e: 'inout' },
    { p: m(SITQ, { eyes: 'teary', brows: 'sad', extra: 'tears', mouth: 'wobble', lidT: .3, lidA: -18, pup: 1.1, lookY: 1, look: -.5, tilt: 4, hair: .4, y: 34, sy: .9, shake: .5 }), d: 420, e: 'inout' },
    { p: m(SITQ, { eyes: 'teary', brows: 'sad', extra: 'tears', mouth: 'frown', lidT: .24, lidA: -14, pup: 1.12, lookY: .9, look: .5, tilt: -3, hair: .5 }), d: 800, e: 'inout' }
  ] }
};
// the waving hand is open, the other one rests
NEW.gameWaveR.k.forEach((f) => { f.p.hands = ["open", "relax"]; });
NEW.gameWaveL.k.forEach((f) => { f.p.hands = ["relax", "open"]; });
for (const k in NEW) if (!ACT[k]) ACT[k] = NEW[k];
