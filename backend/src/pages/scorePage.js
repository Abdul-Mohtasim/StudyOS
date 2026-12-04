"use strict";

// The public page a LinkedIn credential link points to. It shows only the student's name and Study Score numbers,
// and only while the student has the public link turned on.
const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hm = (m) => { m = Math.max(0, Math.round(m)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`; };
const fmtDate = (iso) => { try { return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); } catch { return ""; } };

const SHELL = (title, desc, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website"><meta property="og:site_name" content="StudyOS">
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#17324d;background:linear-gradient(180deg,#1a5fd1 0,#3b8ff0 45%,#8fcdfb 100%);display:flex;align-items:flex-start;justify-content:center;padding:28px 16px 40px}
main{width:100%;max-width:440px}.card{background:#fff;border-radius:26px;padding:26px 22px 22px;box-shadow:0 18px 50px rgba(8,40,100,.35)}
.brand{display:flex;align-items:center;gap:8px;color:#1a5fd1;font-weight:800;letter-spacing:.02em;font-size:14px}.dot{width:10px;height:10px;border-radius:50%;background:#1a5fd1}
h1{margin:16px 0 2px;font-size:22px;line-height:1.25;overflow-wrap:anywhere}.sub{margin:0;color:#5b7288;font-size:14px}
.score{display:flex;align-items:baseline;gap:8px;margin:22px 0 4px}.score b{font-size:72px;line-height:1;color:#1a5fd1;letter-spacing:-.02em}.score span{font-size:22px;color:#7d93a8;font-weight:700}
.chip{display:inline-block;margin:0 0 18px;padding:5px 12px;border-radius:999px;background:#e5f1ff;color:#1a5fd1;font-weight:800;font-size:13px}
.row{display:flex;justify-content:space-between;gap:12px;padding:11px 0;border-top:1px solid #e6eef6;font-size:15px}.row span{color:#5b7288}.row b{text-align:right}
.how{margin:16px 0 0;padding:12px 14px;border-radius:14px;background:#f2f7fc;color:#4a6178;font-size:13px;line-height:1.5}
.foot{margin:18px 4px 0;color:rgba(255,255,255,.9);font-size:12.5px;text-align:center;line-height:1.5}
</style></head><body><main>${body}</main></body></html>`;

function scorePage(student, s) {
  const name = student.displayName || student.name || "A StudyOS student";
  const rows = [
    ["Focus time", hm(s.focusMinutes)],
    ["Tasks finished", String(s.tasksDone)],
    ["Study days", `${s.activeDays} of ${s.windowDays}`],
    ["Finished on time", s.onTimePct == null ? "Not counted yet" : `${s.onTimePct}% of ${s.datedTasks} tasks with a deadline`],
  ];
  return SHELL(`${name}: StudyOS Study Score ${s.score}/100`, `${name} has a StudyOS Study Score of ${s.score} out of 100 for the last ${s.windowDays} days.`,
    `<div class="card"><div class="brand"><i class="dot"></i>StudyOS</div><h1>${esc(name)}</h1><p class="sub">Study Score, last ${s.windowDays} days</p>
<div class="score"><b>${s.score}</b><span>/ 100</span></div><span class="chip">${esc(s.level)}</span>
${rows.map(([k, v]) => `<div class="row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")}
<p class="how">The score is worked out from the student's own study activity in StudyOS: focus time (40 points), finished tasks (30), study days (20) and tasks finished on time (10).</p></div>
<p class="foot">Updated ${esc(fmtDate(s.asOf))}. A self-reported StudyOS score, not an exam result or an official certificate.</p>`);
}

const notFound = () => SHELL("Score not available", "This StudyOS score link is not available.",
  `<div class="card"><div class="brand"><i class="dot"></i>StudyOS</div><h1>This score is not available</h1><p class="sub">The link may have been turned off or replaced by the student.</p></div>`);

module.exports = { scorePage, notFound };
