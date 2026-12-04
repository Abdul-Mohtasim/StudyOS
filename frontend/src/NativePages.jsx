import { useEffect, useMemo, useRef, useState } from "react";
import { GRADES, describeNext, generateCardsFromNote, isDue } from "./srs";
import { haptic } from "./haptics";
import { translate as tr } from "./i18n";
import { letter, neededScore, predictSubject, subjectPriority } from "./brain";
import "./native-pages.css";

// App-only pages in the StudyOS design language: Flashcards (3D), Notes & subjects, Grades (with a result forecast).
// Texts with numbers use {0} {1} templates so every language can order the words its own way.

const T = (tpl, ...v) => tr(tpl).replace(/\{(\d)\}/g, (_m, i) => (v[+i] === undefined ? "" : v[+i]));
const TYPES = [["quiz", "Quiz"], ["exam", "Exam"], ["assignment", "Assignment"], ["other", "Other"]];
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const lc = (s) => String(s || "").trim().toLowerCase();
const PAL = ["#e8a83a", "#7fa8ff", "#6fcf97", "#ff9aa2", "#b18cff", "#4fb3e8", "#e08a5a"];
const colOf = (s) => { let h = 0; for (const c of String(s || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PAL[h % PAL.length]; };
const ago = (iso) => { const d = (Date.now() - new Date(iso).getTime()) / 864e5; return Number.isFinite(d) ? d : 0; };
const inTime = (ms) => {
  const m = Math.max(1, Math.round(ms / 60000));
  if (m < 60) return T("{0} min", m);
  const h = Math.round(m / 60);
  if (h < 24) return T(h === 1 ? "{0} hour" : "{0} hours", h);
  const d = Math.round(h / 24);
  return T(d === 1 ? "{0} day" : "{0} days", d);
};

function Skeleton() {
  return (
    <div role="status" aria-label="Loading" className="np-skel">
      <div className="np-sk" style={{ height: 70, borderRadius: 20 }} />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="np-skc">
          <div className="np-sk" style={{ width: 26, height: 26, borderRadius: 9, flex: "none" }} />
          <div style={{ flex: 1, display: "grid", gap: 8 }}>
            <div className="np-sk" style={{ width: i % 2 ? "62%" : "76%", height: 13 }} />
            <div className="np-sk" style={{ width: "36%", height: 10 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Shell({ dark, title, sub, onBack, children, footer, loading, icon }) {
  return (
    <div className={`np${dark ? " np-dark" : ""}`}>
      <div className="np-head">
        <button type="button" className="np-back" onClick={() => { haptic.tap?.(); onBack(); }} aria-label="Back"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        <h1 className="np-title">{icon && <img className="np-ticon" src={icon} alt="" draggable="false" />}<span>{title}</span></h1>
        <span className="np-hspace" aria-hidden="true" />
      </div>
      <div className="np-scroll">
        {sub && <p className="np-sub">{sub}</p>}
        {loading ? <Skeleton /> : children}
      </div>
      {loading ? null : footer}
    </div>
  );
}

const Chips = ({ value, options, onChange, colored }) => (
  <div className="np-chips">
    {options.map((o) => {
      const [v, label] = Array.isArray(o) ? o : [o, o];
      return (
        <button type="button" key={v} className={`np-chip${value === v ? " on" : ""}`} style={colored ? { "--sc": colOf(v) } : undefined} onClick={() => { haptic.tap?.(); onChange(v); }}>
          {colored && <i className="np-dot" />}{tr(label)}
        </button>
      );
    })}
  </div>
);
const Empty = ({ children }) => <div className="np-empty">{children}</div>;
const Tip = ({ icon, title, text, action, onAction }) => (
  <div className="np-tip">
    <span className="np-tipi" aria-hidden="true">{icon}</span>
    <div><b>{title}</b><small>{text}</small></div>
    {action && <button type="button" onClick={() => { haptic.tap?.(); onAction(); }}>{action}</button>}
  </div>
);
const BULB = <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.500 10.900c.6.5 1 1.200 1 2.100h5c0-.9.4-1.600 1-2.100A6 6 0 0012 3z" /></svg>;

function Ring({ pct, size = 64, stroke = 8, children }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <div className="np-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--chip)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--mv)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, pct)))} transform={`rotate(-90 ${size / 2} ${size / 2})`} style={{ transition: "stroke-dashoffset .6s cubic-bezier(.3,.8,.3,1)" }} />
      </svg>
      <div className="np-ringc">{children}</div>
    </div>
  );
}

/* ---------------------------------------------------------------- Flashcards */
function Deck({ card, shown, setShown, onGrade, left }) {
  const tilt = useRef(null);
  const [out, setOut] = useState("");
  const [spark, setSpark] = useState(0);
  const move = (e) => {
    const el = tilt.current; if (!el) return;
    const r = el.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width - 0.5) * 2, y = ((e.clientY - r.top) / r.height - 0.5) * 2;
    el.style.setProperty("--ry", `${(x * 7).toFixed(2)}deg`);
    el.style.setProperty("--rx", `${(-y * 6).toFixed(2)}deg`);
    el.style.setProperty("--gx", `${((x + 1) * 50).toFixed(0)}%`);
    el.style.setProperty("--gy", `${((y + 1) * 50).toFixed(0)}%`);
    el.style.setProperty("--sx", `${(-x * 14).toFixed(1)}px`);
  };
  const rest = () => { const el = tilt.current; if (el) { el.style.setProperty("--ry", "0deg"); el.style.setProperty("--rx", "0deg"); } };
  const grade = (g) => {
    haptic[g === 0 ? "press" : g === 3 ? "success" : "tap"]?.();
    setOut(g === 0 ? "again" : "ok");
    if (g >= 2) setSpark((n) => n + 1);
    setTimeout(() => { setOut(""); onGrade(g); }, 260);
  };
  return (
    <div className="fc3">
      <div className="fc3-stage">
        {left > 2 && <i className="fc3-under u2" />}
        {left > 1 && <i className="fc3-under u1" />}
        <i className="fc3-shadow" />
        {spark > 0 && <span key={spark} className="fc3-sparks" aria-hidden="true">{Array.from({ length: 14 }).map((_, i) => <i key={i} style={{ "--a": `${i * (360 / 14)}deg`, "--d": `${70 + (i % 3) * 26}px`, "--dl": `${(i % 4) * 25}ms` }} />)}</span>}
        <div key={card.id} className={`fc3-tilt${out ? " out-" + out : ""}`} ref={tilt} onPointerMove={move} onPointerLeave={rest} onPointerUp={rest}>
          <button type="button" className={`fc3-card${shown ? " flip" : ""}`} onClick={() => { if (!shown) { setShown(true); haptic.tap?.(); } }} aria-label={tr("Show answer")} style={{ "--sc": colOf(card.subject) }}>
            <span className="fc3-face fc3-front">
              <span className="np-tag"><i className="np-dot" />{card.subject || tr("Personal")}</span>
              <span className="fc3-q">{card.front}</span>
              <span className="fc3-hint">{tr("Tap to flip")}</span>
              <i className="fc3-glare" />
            </span>
            <span className="fc3-face fc3-back">
              <span className="np-tag"><i className="np-dot" />{card.subject || tr("Personal")}</span>
              <span className="fc3-a">{card.back}</span>
              <i className="fc3-glare" />
            </span>
          </button>
        </div>
      </div>
      <div className={`np-grades fc3-gr${shown ? " on" : ""}`} aria-hidden={!shown}>
        {GRADES.map((g) => (
          <button type="button" key={g.value} disabled={!shown} className={`np-g np-g${g.value}`} onClick={() => grade(g.value)}>
            {tr(g.label)}<small>{describeNext(card, g.value)}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

export function NativeFlashcards({ dark, fc, notes, subjects, initSubject = "", onBack, setNotice }) {
  const [tab, setTab] = useState("review");
  const [shown, setShown] = useState(false);
  const [subject, setSubject] = useState(initSubject || "All");
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [cardSubject, setCardSubject] = useState(subjects[0] || "Personal");
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [reviewed, setReviewed] = useState(0);
  const [good, setGood] = useState(0);

  // the cards that are due, hardest first (most lapses, then the longest overdue)
  const due = useMemo(
    () => fc.cards.filter((c) => isDue(c) && (subject === "All" || c.subject === subject)).sort((a, b) => (b.lapses || 0) - (a.lapses || 0) || new Date(a.dueAt) - new Date(b.dueAt)),
    [fc.cards, subject]
  );
  const card = due[0];
  const mastered = fc.cards.filter((c) => (c.interval || 0) >= 21).length;
  const learning = fc.cards.length - mastered;
  const next = useMemo(() => {
    const f = fc.cards.filter((c) => !isDue(c)).map((c) => new Date(c.dueAt).getTime()).sort((a, b) => a - b);
    return f.length ? f[0] : 0;
  }, [fc.cards]);
  const tomorrow = fc.cards.filter((c) => { const t = new Date(c.dueAt).getTime(); return t > Date.now() && t < Date.now() + 864e5; }).length;
  const weak = useMemo(() => {
    const m = {};
    fc.cards.forEach((c) => { const k = c.subject || "Personal"; m[k] = m[k] || { n: 0, l: 0 }; m[k].n += 1; m[k].l += c.lapses || 0; });
    return Object.entries(m).filter(([, v]) => v.n >= 3).map(([k, v]) => [k, v.l / v.n]).sort((a, b) => b[1] - a[1])[0];
  }, [fc.cards]);
  const fromNotes = useMemo(() => notes.filter((n) => !fc.cards.some((c) => c.noteId === n.id) && generateCardsFromNote(n).length).length, [notes, fc.cards]);

  const goal = Math.max(1, reviewed + due.length);

  async function addCard() {
    if (front.trim().length < 2 || back.trim().length < 2) { setNotice(tr("Write both sides of the card.")); return; }
    setBusy(true);
    try {
      await fc.add({ front: front.trim(), back: back.trim(), subject: cardSubject });
      setFront(""); setBack(""); haptic.add?.();
    } catch (e) { setNotice(e.message || tr("Could not add the card.")); }
    setBusy(false);
  }
  async function fromNote(note) {
    const made = generateCardsFromNote(note).map((c) => ({ ...c, subject: note.subject, noteId: note.id }));
    if (!made.length) { setNotice(tr("No question and answer pairs found. Write lines like “Term: meaning”.")); return; }
    setBusy(true);
    try { const n = await fc.addMany(made); setNotice(T("{0} cards added.", n)); haptic.success?.(); setTab("cards"); }
    catch (e) { setNotice(e.message || tr("Could not make cards.")); }
    setBusy(false);
  }
  async function allNotes() {
    const made = [];
    notes.forEach((n) => { if (!fc.cards.some((c) => c.noteId === n.id)) generateCardsFromNote(n).forEach((c) => made.push({ ...c, subject: n.subject, noteId: n.id })); });
    if (!made.length) return;
    setBusy(true);
    try { const n = await fc.addMany(made.slice(0, 200)); setNotice(T("{0} cards added.", n)); haptic.success?.(); setTab("cards"); }
    catch (e) { setNotice(e.message || tr("Could not make cards.")); }
    setBusy(false);
  }
  const shownCards = fc.cards.filter((c) => !q.trim() || `${c.front} ${c.back} ${c.subject}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <Shell dark={dark} icon="/icons/qa-cards.png" title={tr("Flashcards")} sub={tr("Cards come back at growing intervals.")} onBack={onBack} loading={Boolean(fc.loading) && !fc.cards.length}>
      <div className="np-stats">
        <div><b>{fc.dueCount}</b><small>{tr("Due now")}</small></div>
        <div><b>{learning}</b><small>{tr("Learning")}</small></div>
        <div><b>{mastered}</b><small>{tr("Mastered")}</small></div>
      </div>
      <div className="np-tabs">
        {[["review", "Review"], ["cards", "My cards"], ["notes", "From notes"]].map(([k, l]) => (
          <button type="button" key={k} className={tab === k ? "on" : ""} onClick={() => { setTab(k); setShown(false); haptic.tap?.(); }}>{tr(l)}</button>
        ))}
      </div>

      {tab === "review" && (
        <>
          {subjects.length > 0 && <Chips value={subject} options={["All", ...subjects]} onChange={(v) => { setSubject(v); setShown(false); }} />}
          {card ? (
            <>
              <div className="fc3-prog"><div className="np-bar"><i style={{ width: `${Math.round((reviewed / goal) * 100)}%` }} /></div><span>{T("{0} of {1}", Math.min(reviewed + 1, goal), goal)}</span></div>
              <Deck card={card} shown={shown} setShown={setShown} left={due.length} onGrade={(g) => { fc.review(card.id, g); setShown(false); setReviewed((n) => n + 1); if (g >= 2) setGood((n) => n + 1); }} />
            </>
          ) : (
            <div className="np-card fc3-done">
              <Ring pct={1} size={84} stroke={9}><svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5.500 12.500l4.500 4.500L18.500 7.500" /></svg></Ring>
              <b>{fc.cards.length ? tr(reviewed ? "Great session!" : "All caught up!") : tr("No cards yet")}</b>
              <small>
                {fc.cards.length
                  ? (reviewed ? T("You reviewed {0} cards and knew {1} of them.", reviewed, good) + " " : "") + (next ? T("Next card in {0}.", inTime(next - Date.now())) : "")
                  : tr("Add a card in My cards, or make cards from a note.")}
              </small>
              {!fc.cards.length && fromNotes > 0 && <button type="button" className="np-primary" disabled={busy} onClick={allNotes}>{T("Make cards from {0} notes", fromNotes)}</button>}
            </div>
          )}
          {tomorrow > 0 && !card && <Tip icon={BULB} title={T("{0} cards tomorrow", tomorrow)} text={tr("A short review each day beats a long one before the exam.")} />}
          {weak && weak[1] >= 0.5 && <Tip icon={BULB} title={T("{0} needs more practice", weak[0])} text={tr("You forget these cards most often. Review them first.")} action={tr("FOCUS")} onAction={() => { setSubject(weak[0]); setShown(false); }} />}
        </>
      )}

      {tab === "cards" && (
        <>
          <div className="np-card">
            <label className="np-label">{tr("Question")}</label>
            <textarea className="np-input" rows={2} maxLength={300} value={front} onChange={(e) => setFront(e.target.value)} placeholder={tr("What is mitosis?")} />
            <label className="np-label">{tr("Answer")}</label>
            <textarea className="np-input" rows={3} maxLength={900} value={back} onChange={(e) => setBack(e.target.value)} placeholder={tr("Cell division that makes two identical cells")} />
            <Chips value={cardSubject} options={subjects.length ? subjects : ["Personal"]} onChange={setCardSubject} colored />
            <button type="button" className="np-primary" disabled={busy} onClick={addCard}>{tr("Add card")}</button>
          </div>
          {fc.cards.length > 6 && <input className="np-input np-find" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search cards")} />}
          {shownCards.slice(0, 100).map((c) => (
            <div className="np-row" key={c.id} style={{ "--sc": colOf(c.subject) }}>
              <i className="np-bullet" />
              <div className="np-rowtxt"><b>{c.front}</b><small>{c.subject} · {c.back}</small></div>
              <span className={`np-lv${(c.interval || 0) >= 21 ? " m" : ""}`}>{(c.interval || 0) >= 21 ? tr("Mastered") : T("{0} d", c.interval || 0)}</span>
              <button type="button" className="np-x" aria-label={tr("Delete card")} onClick={() => fc.remove(c.id).catch((e) => setNotice(e.message))}>✕</button>
            </div>
          ))}
        </>
      )}

      {tab === "notes" && (
        notes.length ? (
          <>
            {fromNotes > 1 && <button type="button" className="np-primary np-top" disabled={busy} onClick={allNotes}>{T("Make cards from {0} notes", fromNotes)}</button>}
            {notes.slice(0, 60).map((n) => {
              const k = generateCardsFromNote(n).length, has = fc.cards.some((c) => c.noteId === n.id);
              return (
                <div className="np-row" key={n.id} style={{ "--sc": colOf(n.subject) }}>
                  <i className="np-bullet" />
                  <div className="np-rowtxt"><b>{n.title}</b><small>{n.subject} · {has ? tr("Cards made") : k ? T("{0} cards can be made", k) : tr("Write lines like “Term: meaning”")}</small></div>
                  <button type="button" className="np-mini" disabled={busy || !k} onClick={() => fromNote(n)}>{tr("Make cards")}</button>
                </div>
              );
            })}
          </>
        ) : <Empty>{tr("Write a note first, then turn it into cards.")}</Empty>
      )}
    </Shell>
  );
}

/* -------------------------------------------------------------------- Grades */
function Spark({ pts, w = 96, h = 34 }) {
  if (pts.length < 2) return <svg width={w} height={h} aria-hidden="true"><line x1="4" x2={w - 4} y1={h / 2} y2={h / 2} stroke="var(--line)" strokeWidth="2" strokeDasharray="3 4" /></svg>;
  const lo = Math.min(...pts, 40), hi = Math.max(...pts, 100), x = (i) => 4 + (i * (w - 8)) / (pts.length - 1), y = (v) => h - 4 - ((v - lo) / (hi - lo || 1)) * (h - 8);
  const d = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  return <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><path d={d} fill="none" stroke="var(--mv)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /><circle cx={x(pts.length - 1)} cy={y(pts[pts.length - 1])} r="3.6" fill="var(--ink)" /></svg>;
}
const feel = (p) => (p >= 85 ? "Excellent" : p >= 70 ? "Good" : p >= 55 ? "Okay" : "Needs work");

export function NativeGrades({ dark, gr, subjects, tasks = [], initSubject = "", onBack, setNotice }) {
  const [adding, setAdding] = useState(!!initSubject);
  const [subject, setSubject] = useState(initSubject || subjects[0] || "");
  const [title, setTitle] = useState("");
  const [type, setType] = useState("quiz");
  const [score, setScore] = useState("");
  const [max, setMax] = useState("100");
  const [date, setDate] = useState(todayKey());
  const [busy, setBusy] = useState(false);
  const [goalSub, setGoalSub] = useState("");
  const [target, setTarget] = useState(80);
  const [outOf, setOutOf] = useState("50");
  const [pick, setPick] = useState("");

  const list = gr.grades;
  const allSubs = useMemo(() => [...new Set([...subjects, ...list.map((g) => g.subject)].filter(Boolean))], [subjects, list]);
  const rows = useMemo(() => allSubs.map((s) => {
    const mine = list.filter((g) => lc(g.subject) === lc(s)).slice().sort((a, b) => new Date(a.date) - new Date(b.date));
    const p = predictSubject(list, tasks, s);
    return { s, n: mine.length, pts: mine.map((g) => g.percent), avg: mine.length ? mine.reduce((a, g) => a + g.percent, 0) / mine.length : null, p };
  }).filter((r) => r.n > 0).sort((a, b) => (a.p ? a.p.next : 100) - (b.p ? b.p.next : 100)), [allSubs, list, tasks]);
  const overall = useMemo(() => predictSubject(list, tasks, ""), [list, tasks]);
  const avg = list.length ? Math.round((list.reduce((s, g) => s + g.percent, 0) / list.length) * 10) / 10 : null;
  const prio = useMemo(() => subjectPriority({ subjects: allSubs, tasks, exams: [] }, list).filter((x) => x.avg !== null && x.avg < 70)[0], [allSubs, tasks, list]);
  const gs = goalSub || (rows[0] && rows[0].s) || allSubs[0] || "";
  const need = gs ? neededScore(list, gs, target, Number(outOf) || 100) : null;

  async function save() {
    const s = Number(score), m = Number(max);
    if (!subject.trim()) { setNotice(tr("Choose or type a subject.")); return; }
    if (!Number.isFinite(s) || s < 0 || !Number.isFinite(m) || m <= 0 || s > m) { setNotice(tr("Enter a score between 0 and the maximum.")); return; }
    setBusy(true);
    try {
      await gr.add({ subject: subject.trim(), title: title.trim(), type, score: s, maxScore: m, date });
      setTitle(""); setScore(""); setAdding(false); haptic.success?.();
    } catch (e) { setNotice(e.message || tr("Could not save the grade.")); }
    setBusy(false);
  }
  const trendTxt = (p) => (!p ? "" : p.slope > 1.5 ? tr("Going up") : p.slope < -1.5 ? tr("Going down") : tr("Steady"));

  return (
    <Shell dark={dark} title={tr("Grades")} sub={tr("Log your marks. See where you are heading.")} onBack={onBack} loading={Boolean(gr.loading) && !list.length}>
      {overall ? (
        <div className="np-card gp-hero">
          <Ring pct={overall.next / 100} size={104} stroke={11}><b>{Math.round(overall.next)}%</b><small>{overall.letter}</small></Ring>
          <div className="gp-ht">
            <small>{tr("YOUR LIKELY RESULT")}</small>
            <b>{T("About {0}%", Math.round(overall.next))}</b>
            <span>{T("Probably between {0}% and {1}%", overall.low, overall.high)}</span>
            <em className={`gp-c ${overall.conf}`}>{tr(overall.conf === "high" ? "Reliable guess" : overall.conf === "medium" ? "Fair guess" : "Early guess: log more marks")}</em>
          </div>
        </div>
      ) : (
        <div className="np-card gp-start">
          <b>{tr("Start here")}</b>
          <ol><li>{tr("Tap “Log a mark” after a quiz, test or exam.")}</li><li>{tr("Type the score you got and the total marks.")}</li><li>{tr("StudyOS shows your average and predicts your next result.")}</li></ol>
        </div>
      )}
      <div className="np-stats">
        <div><b>{avg === null ? "—" : `${avg}%`}</b><small>{tr("Average")}</small></div>
        <div><b>{list.length}</b><small>{tr("Marks")}</small></div>
        <div><b>{rows.length}</b><small>{tr("Subjects")}</small></div>
      </div>

      {prio && <Tip icon={BULB} title={T("{0} needs your attention", prio.subject)} text={T("Your average there is {0}%. A few short tasks this week can lift it.", Math.round(prio.avg))} />}

      {!adding && <button type="button" className="np-primary np-top" onClick={() => { setAdding(true); haptic.tap?.(); }}>{tr("Log a mark")}</button>}
      {adding && (
        <div className="np-card">
          <label className="np-label">{tr("Subject")}</label>
          {subjects.length > 0 && <Chips value={subject} options={subjects} onChange={setSubject} colored />}
          <input className="np-input" value={subject} maxLength={100} onChange={(e) => setSubject(e.target.value)} placeholder={tr("Subject")} />
          <div className="np-two">
            <div><label className="np-label">{tr("Your score")}</label><input className="np-input" inputMode="decimal" value={score} onChange={(e) => setScore(e.target.value)} placeholder="42" /></div>
            <div><label className="np-label">{tr("Total marks")}</label><input className="np-input" inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} placeholder="50" /></div>
          </div>
          {Number(score) >= 0 && Number(max) > 0 && Number(score) <= Number(max) && score !== "" && <div className="gp-live">{T("That is {0}%", Math.round((Number(score) / Number(max)) * 1000) / 10)}</div>}
          <Chips value={type} options={TYPES} onChange={setType} />
          <label className="np-label">{tr("Title (optional)")}</label>
          <input className="np-input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder={tr("Chapter 3 quiz")} />
          <label className="np-label">{tr("Date")}</label>
          <input className="np-input" type="date" value={date} max={todayKey()} onChange={(e) => setDate(e.target.value)} />
          <button type="button" className="np-primary" disabled={busy} onClick={save}>{tr("Save mark")}</button>
          <button type="button" className="np-danger gp-cancel" onClick={() => setAdding(false)}>{tr("Cancel")}</button>
        </div>
      )}

      {rows.map((r) => (
        <div className="np-card gp-sub" key={r.s} style={{ "--sc": colOf(r.s) }}>
          <div className="gp-top"><span className="np-tag"><i className="np-dot" />{r.s}</span><b>{tr(feel(r.p ? r.p.next : r.avg))}</b></div>
          <div className="gp-mid">
            <div><small>{tr("Average")}</small><b>{Math.round(r.avg)}%</b></div>
            <div><small>{tr("Next result")}</small><b>{r.p ? `${Math.round(r.p.next)}%` : "—"}</b></div>
            <Spark pts={r.pts.slice(-8)} />
          </div>
          <small className="gp-foot">{r.p ? `${trendTxt(r.p)} · ${T("{0} marks", r.n)}${r.p.effort > 0.4 ? " · " + tr("Your finished tasks are helping") : r.p.effort < -0.4 ? " · " + tr("Fewer tasks done lately") : ""}` : T("{0} marks", r.n)}</small>
        </div>
      ))}

      {list.length > 0 && (
        <div className="np-card gp-goal">
          <b>{tr("What do I need next?")}</b>
          {allSubs.length > 1 && <Chips value={gs} options={allSubs} onChange={setGoalSub} colored />}
          <label className="np-label">{tr("I want an average of")}</label>
          <div className="np-chips">{[60, 70, 80, 90].map((v) => <button type="button" key={v} className={`np-chip${target === v && !pick ? " on" : ""}`} onClick={() => { setTarget(v); setPick(""); haptic.tap?.(); }}>{v}%</button>)}
            <input className="np-input np-short" inputMode="numeric" placeholder={tr("Other")} value={pick} onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 3); setPick(v); if (Number(v) >= 1 && Number(v) <= 100) setTarget(Number(v)); }} /></div>
          <label className="np-label">{tr("Next paper is out of")}</label>
          <input className="np-input" inputMode="numeric" value={outOf} onChange={(e) => setOutOf(e.target.value.replace(/\D/g, "").slice(0, 4))} />
          {need && (
            <div className={`gp-need${need.ok ? "" : " no"}`}>
              {need.ok
                ? <><b>{need.need <= 0 ? tr("You are already there!") : T("You need {0}% on the next paper", Math.max(0, need.need))}</b>{need.need > 0 && <span>{T("That is about {0} out of {1}", Math.max(0, need.score), Number(outOf) || 100)}</span>}</>
                : <><b>{tr("Not possible with one paper")}</b><span>{tr("Try a lower target, or plan two or more papers.")}</span></>}
            </div>
          )}
        </div>
      )}

      {list.length ? (<><div className="np-sec">{tr("All marks")}</div>{list.slice(0, 100).map((g) => (
        <div className="np-row" key={g.id} style={{ "--sc": colOf(g.subject) }}>
          <i className="np-bullet" />
          <div className="np-rowtxt"><b>{g.title || g.subject}</b><small>{g.subject} · {tr(TYPES.find((t) => t[0] === g.type)?.[1] || "Other")} · {String(g.date || "").slice(0, 10)}</small></div>
          <span className="np-score">{g.percent}% <em>{letter(g.percent)}</em></span>
          <button type="button" className="np-x" aria-label={tr("Delete grade")} onClick={() => gr.remove(g.id).catch((e) => setNotice(e.message))}>✕</button>
        </div>
      ))}</>) : <Empty>{tr("No marks yet. Tap “Log a mark” to add your first one.")}</Empty>}
    </Shell>
  );
}

/* --------------------------------------------------------- Notes & subjects */
const TEMPLATES = [
  ["Summary", "# Topic\n\nKey points:\n- \n- \n- \n\nSummary: "],
  ["Q&A", "Question: Answer\nQuestion: Answer\n"],
  ["Cornell", "# Topic\n\nQuestions: \n\nNotes: \n\nSummary: "],
  ["Definitions", "Term: meaning\nTerm: meaning\nTerm: meaning\n"],
];

export function NativeNotes({ dark, loading, notes, setNotes, subjects, tasks, exams, setExams, api, normalizeNote, normalizeExam, onBack, setNotice, examsOn = true, fc, onAddSubject, grades = [] }) {
  const [tab, setTab] = useState("notes");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("All");
  const [edit, setEdit] = useState(null); // {id?, title, subject, content}
  const [busy, setBusy] = useState(false);
  const [examSubject, setExamSubject] = useState("");
  const [examDate, setExamDate] = useState("");
  const [newSub, setNewSub] = useState("");
  const tabs = [["notes", "Notes"], ["subjects", "Subjects"], ...(examsOn ? [["exams", "Exams"]] : [])];
  const curTab = !examsOn && tab === "exams" ? "notes" : tab;
  const ta = useRef(null);

  const shown = notes.filter((n) => {
    const s = q.trim().toLowerCase();
    return (filter === "All" || n.subject === filter) && (!s || `${n.title} ${n.subject} ${n.content}`.toLowerCase().includes(s));
  }).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
  const prio = useMemo(() => subjectPriority({ subjects, tasks: tasks.map((t) => ({ ...t, done: t.completed, when: t.dueDate && t.dueDate < todayKey() && !t.completed ? "overdue" : "", completedAt: t.completedAt })), exams: examsOn ? exams.map((x) => ({ subject: x.subject, days: Math.round((new Date(x.date) - Date.now()) / 864e5) })) : [] }, grades), [subjects, tasks, exams, examsOn, grades]);
  const noNotes = subjects.filter((s) => !notes.some((n) => lc(n.subject) === lc(s)))[0];
  const stale = notes.filter((n) => ago(n.updatedAt || n.createdAt) > 14).length;

  async function saveNote() {
    if (!edit.title.trim()) { setNotice(tr("Give the note a title.")); return; }
    setBusy(true);
    const body = { title: edit.title.trim().slice(0, 120), subject: edit.subject || "Personal", content: String(edit.content || "").slice(0, 20000), tags: [] };
    const { ok, data } = await api(edit.id ? `/api/notes/${encodeURIComponent(edit.id)}` : "/api/notes", edit.id ? "PATCH" : "POST", body);
    setBusy(false);
    if (!ok || !data.note) { setNotice(data.message || tr("Could not save the note.")); return; }
    const saved = normalizeNote(data.note);
    setNotes((cur) => [saved, ...cur.filter((x) => x.id !== saved.id)]);
    setEdit(null); haptic.success?.();
  }
  async function removeNote(id) {
    const { ok, data } = await api(`/api/notes/${encodeURIComponent(id)}`, "DELETE");
    if (!ok) { setNotice(data.message || tr("Could not delete the note.")); return; }
    setNotes((cur) => cur.filter((x) => x.id !== id)); setEdit(null);
  }
  async function pinNote(n) {
    const { ok, data } = await api(`/api/notes/${encodeURIComponent(n.id)}`, "PATCH", { pinned: !n.pinned });
    if (ok && data.note) { const saved = normalizeNote(data.note); setNotes((cur) => cur.map((x) => (x.id === saved.id ? saved : x))); haptic.tap?.(); }
  }
  async function makeCards(n) {
    const made = generateCardsFromNote(n).map((c) => ({ ...c, subject: n.subject, noteId: n.id }));
    if (!made.length || !fc) { setNotice(tr("No question and answer pairs found. Write lines like “Term: meaning”.")); return; }
    try { const k = await fc.addMany(made); setNotice(T("{0} cards added.", k)); haptic.success?.(); } catch (e) { setNotice(e.message || tr("Could not make cards.")); }
  }
  async function addExam() {
    if (!examSubject.trim() || !examDate) { setNotice(tr("Choose a subject and an exam date.")); return; }
    const { ok, data } = await api("/api/exams", "PUT", { subject: examSubject.trim(), date: examDate });
    if (!ok || !data.exam) { setNotice(data.message || tr("Could not save the exam.")); return; }
    const saved = normalizeExam(data.exam);
    setExams((cur) => [...cur.filter((x) => x.id !== saved.id && String(x.subject).toLowerCase() !== String(saved.subject).toLowerCase()), saved].sort((a, b) => String(a.date).localeCompare(String(b.date))));
    setExamDate(""); haptic.success?.();
  }
  async function removeExam(id) {
    const { ok } = await api(`/api/exams/${encodeURIComponent(id)}`, "DELETE");
    if (ok) setExams((cur) => cur.filter((x) => x.id !== id));
  }
  const insert = (text) => { setEdit((e) => ({ ...e, content: (e.content ? e.content + (e.content.endsWith("\n") ? "" : "\n") : "") + text })); haptic.tap?.(); setTimeout(() => ta.current && ta.current.focus(), 30); };
  const words = edit ? String(edit.content || "").trim().split(/\s+/).filter(Boolean).length : 0;
  const possible = edit ? generateCardsFromNote({ content: edit.content }).length : 0;

  if (edit) {
    return (
      <Shell dark={dark} icon="/icons/qa-note.png" title={tr(edit.id ? "Edit note" : "New note")} onBack={() => setEdit(null)}>
        <div className="np-card">
          <label className="np-label">{tr("Title")}</label>
          <input className="np-input" maxLength={120} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} placeholder={tr("Photosynthesis")} />
          <Chips value={edit.subject} options={subjects.length ? subjects : ["Personal"]} onChange={(v) => setEdit({ ...edit, subject: v })} colored />
          <label className="np-label">{tr("Start from")}</label>
          <div className="np-chips">{TEMPLATES.map(([n, t]) => <button type="button" className="np-chip" key={n} onClick={() => insert(t)}>{tr(n)}</button>)}</div>
          <label className="np-label">{tr("Note")}</label>
          <textarea ref={ta} className="np-input" rows={10} maxLength={20000} value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} placeholder={tr("Write here. Lines like “Term: meaning” become flashcards.")} />
          <div className="np-meta"><span>{T("{0} words", words)}</span>{possible > 0 && <span className="ok">{T("{0} cards can be made", possible)}</span>}</div>
          <button type="button" className="np-primary" disabled={busy} onClick={saveNote}>{tr("Save note")}</button>
          {edit.id && possible > 0 && fc && <button type="button" className="np-mini np-wide" onClick={() => makeCards({ id: edit.id, subject: edit.subject, content: edit.content })}>{tr("Make flashcards from this note")}</button>}
          {edit.id && <button type="button" className="np-danger" onClick={() => removeNote(edit.id)}>{tr("Delete note")}</button>}
        </div>
      </Shell>
    );
  }

  return (
    <Shell dark={dark} title={tr("Notes & subjects")} sub={tr("Everything you write and study.")} onBack={onBack} loading={Boolean(loading) && !notes.length}>
      <div className="np-tabs">
        {tabs.map(([k, l]) => (
          <button type="button" key={k} className={curTab === k ? "on" : ""} onClick={() => { setTab(k); haptic.tap?.(); }}>{tr(l)}</button>
        ))}
      </div>

      {curTab === "notes" && (
        <>
          <div className="np-search">
            <input className="np-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search notes")} />
            <button type="button" className="np-mini" onClick={() => setEdit({ title: "", subject: (filter !== "All" ? filter : subjects[0]) || "Personal", content: "" })}>{tr("New")}</button>
          </div>
          {subjects.length > 1 && <Chips value={filter} options={["All", ...subjects]} onChange={setFilter} />}
          {!q && noNotes && notes.length > 0 && <Tip icon={BULB} title={T("No notes for {0} yet", noNotes)} text={tr("Write a short summary after each lesson. It makes revision much faster.")} action={tr("WRITE")} onAction={() => setEdit({ title: "", subject: noNotes, content: "" })} />}
          {!q && stale > 2 && <Tip icon={BULB} title={T("{0} notes are older than 2 weeks", stale)} text={tr("Open one and turn it into flashcards so you do not forget it.")} />}
          {shown.length ? shown.slice(0, 100).map((n) => {
            const k = generateCardsFromNote(n).length;
            return (
              <div className="np-row np-note" key={n.id} style={{ "--sc": colOf(n.subject) }}>
                <button type="button" className="np-tapfill" onClick={() => setEdit({ id: n.id, title: n.title, subject: n.subject, content: n.content || "" })} aria-label={n.title} />
                <i className="np-bullet" />
                <div className="np-rowtxt"><b>{n.title}</b><small>{n.subject}{n.content ? ` · ${String(n.content).replace(/\s+/g, " ").slice(0, 60)}` : ""}</small>{k > 0 && <em className="np-pill">{T("{0} cards", k)}</em>}</div>
                <button type="button" className={`np-pin${n.pinned ? " on" : ""}`} onClick={() => pinNote(n)} aria-label={tr("Pin")}><svg viewBox="0 0 24 24" width="18" height="18" fill={n.pinned ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"><path d="M12 3l2.700 5.600 6.100.9-4.400 4.300 1 6.100L12 17l-5.400 2.900 1-6.100L3.200 9.500l6.100-.9z" /></svg></button>
              </div>
            );
          }) : <Empty>{notes.length ? tr("No notes match your search.") : tr("No notes yet. Tap New to write one.")}</Empty>}
        </>
      )}

      {curTab === "subjects" && (
        <>
          {prio[0] && prio[0].score > 1 && (
            <Tip icon={BULB} title={T("Start with {0}", prio[0].subject)} text={prio[0].why.map(([w, v]) => (w === "exam" ? T("Exam in {0} days", v) : w === "overdue" ? T(v === 1 ? "{0} overdue task" : "{0} overdue tasks", v) : w === "weak" ? T("Average {0}%", v) : w === "idle" ? tr("Not studied this week") : tr("No tasks yet"))).slice(0, 2).join(" · ")} />
          )}
          {onAddSubject && (
            <div className="np-search">
              <input className="np-input" value={newSub} maxLength={40} onChange={(e) => setNewSub(e.target.value)} placeholder={tr("Add a subject")} />
              <button type="button" className="np-mini" onClick={async () => { const v = newSub.trim(); if (!v) return; const ok = await onAddSubject({ name: v }); if (ok) { setNewSub(""); haptic.success?.(); } }}>{tr("Add")}</button>
            </div>
          )}
          {subjects.length ? prio.map((p) => {
            const s = p.subject, mine = tasks.filter((t) => lc(t.subject) === lc(s)), done = mine.filter((t) => t.completed).length, pct = mine.length ? Math.round((done / mine.length) * 100) : 0, nn = notes.filter((n) => lc(n.subject) === lc(s)).length;
            return (
              <div className="np-card np-subj" key={s} style={{ "--sc": colOf(s) }}>
                <div className="np-subjhead"><span className="np-tag"><i className="np-dot" />{s}</span><span>{pct}%</span></div>
                <div className="np-bar"><i style={{ width: `${pct}%` }} /></div>
                <small>{T("{0} of {1} tasks done", done, mine.length)} · {T("{0} notes", nn)}{p.avg !== null ? ` · ${T("Average {0}%", Math.round(p.avg))}` : ""}</small>
                <div className="np-subjact"><button type="button" className="np-mini" onClick={() => setEdit({ title: "", subject: s, content: "" })}>{tr("Add note")}</button><button type="button" className="np-mini" onClick={() => { setFilter(s); setTab("notes"); }}>{tr("Open notes")}</button></div>
              </div>
            );
          }) : <Empty>{tr("Subjects appear here when you add tasks or notes.")}</Empty>}
        </>
      )}

      {curTab === "exams" && examsOn && (
        <>
          <div className="np-card">
            <label className="np-label">{tr("Subject")}</label>
            {subjects.length > 0 && <Chips value={examSubject} options={subjects} onChange={setExamSubject} colored />}
            <input className="np-input" value={examSubject} maxLength={100} onChange={(e) => setExamSubject(e.target.value)} placeholder={tr("Subject")} />
            <label className="np-label">{tr("Exam date")}</label>
            <input className="np-input" type="date" value={examDate} min={todayKey()} onChange={(e) => setExamDate(e.target.value)} />
            <button type="button" className="np-primary" onClick={addExam}>{tr("Add exam")}</button>
          </div>
          {exams.length ? exams.map((x) => {
            const days = Math.round((new Date(String(x.date).slice(0, 10) + "T12:00:00") - Date.now()) / 864e5);
            const open = tasks.filter((t) => !t.completed && lc(t.subject) === lc(x.subject)).reduce((a, t) => a + (parseInt(t.time, 10) || 25), 0);
            const perDay = days > 0 ? Math.max(15, Math.ceil(open / days / 5) * 5) : 0;
            return (
              <div className="np-row" key={x.id} style={{ "--sc": colOf(x.subject) }}>
                <i className="np-bullet" />
                <div className="np-rowtxt"><b>{x.subject}</b><small>{String(x.date).slice(0, 10)} · {days <= 0 ? tr("Today") : T(days === 1 ? "{0} day" : "{0} days", days)}{perDay ? ` · ${T("Study {0} min a day", perDay)}` : ""}</small></div>
                <button type="button" className="np-x" aria-label={tr("Delete exam")} onClick={() => removeExam(x.id)}>✕</button>
              </div>
            );
          }) : <Empty>{tr("No exams yet.")}</Empty>}
        </>
      )}
    </Shell>
  );
}
