// Android Back (button, and the back swipe from the screen edge).
// ONE place decides what Back does, so no page can ever fall through to "close the app":
//   1. a sign-in / sign-up step open      -> one step back inside it
//   2. an older full page is open         -> the page you came from
//   3. a design screen, sheet or dialog   -> closes it / goes to the page before (Settings sub page -> Settings -> Profile -> Home)
//   4. Home with nothing left to close    -> a small hint; Back again within 2 seconds closes the app
// It returns true when the press was handled, so the Android side never closes the app on its own.

export const EXIT_WINDOW_MS = 2200;
const DEDUPE_MS = 250; // the same press can arrive twice (the system and the plugin): count it once
export const EXIT_HINT = "Swipe back again to close the app";

// A small message at the bottom of the screen (above the tab bar). It removes itself.
export function showBackHint(text, doc) {
  const d = doc || (typeof document !== "undefined" ? document : null);
  if (!d || !d.body) return null;
  try {
    const old = d.getElementById("studyos-back-hint");
    if (old) old.remove();
    const el = d.createElement("div");
    el.id = "studyos-back-hint";
    el.setAttribute("role", "status");
    el.textContent = text;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(104px + env(safe-area-inset-bottom,0px));transform:translate(-50%,8px);max-width:86vw;padding:12px 20px;border-radius:999px;background:rgba(32,38,46,.96);color:#fff;font:700 14px/1.3 system-ui,-apple-system,Roboto,sans-serif;text-align:center;letter-spacing:.01em;z-index:2147483000;pointer-events:none;opacity:0;transition:opacity .18s ease,transform .18s ease;box-shadow:0 6px 22px rgba(0,0,0,.35)";
    d.body.appendChild(el);
    const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (f) => setTimeout(f, 16);
    raf(() => { el.style.opacity = "1"; el.style.transform = "translate(-50%,0)"; });
    setTimeout(() => { el.style.opacity = "0"; el.style.transform = "translate(-50%,8px)"; }, EXIT_WINDOW_MS - 300);
    setTimeout(() => { try { el.remove(); } catch { /* already gone */ } }, EXIT_WINDOW_MS + 150);
    return el;
  } catch {
    return null;
  }
}

// deps: { now, getState, closeAuth, flowBack, introBack, popSection, goTab, designBack, designScreen, designHome, showHint, exitApp }
//   getState() -> { hasStudent, showAuthScreen, activeSection, designVisible }
export function createBackHandler(deps) {
  const d = deps || {};
  const now = d.now || Date.now;
  let lastAt = 0;
  let armedAt = 0;

  const done = () => { armedAt = 0; return true; };
  const exitStep = () => {
    const t = now();
    if (armedAt && t - armedAt <= EXIT_WINDOW_MS) { armedAt = 0; if (d.exitApp) d.exitApp(); return true; }
    armedAt = t;
    if (d.showHint) d.showHint(EXIT_HINT);
    return true;
  };

  return function onBack() {
    const t = now();
    if (t - lastAt < DEDUPE_MS) return true;
    lastAt = t;
    try {
      const st = (d.getState && d.getState()) || {};
      // 1. sign-in and sign-up
      if (!st.hasStudent && st.showAuthScreen) { if (d.closeAuth) d.closeAuth(); return done(); }
      if (d.flowBack && d.flowBack()) return done();
      if (!st.hasStudent) {
        if (d.introBack && d.introBack()) return done();
        return exitStep();
      }
      // 2. an older full page (Subjects, Flashcards, Grades, Notifications ...) covers the design screens
      if (st.designVisible === false) {
        const to = d.popSection ? d.popSection() : "";
        if (d.goTab) d.goTab(to || (st.activeSection === "notifications" ? "dashboard" : "study"));
        return done();
      }
      // 3. the design screens: sheets and dialogs first, then one page back
      if (d.designBack && d.designBack()) return done();
      const screen = d.designScreen ? d.designScreen() : "Home";
      if (screen && screen !== "Home" && d.designHome && d.designHome()) return done();
      // 4. Home, nothing left to close
      return exitStep();
    } catch (error) {
      if (typeof console !== "undefined") console.error("Back handler failed:", error && error.message);
      return exitStep();
    }
  };
}
