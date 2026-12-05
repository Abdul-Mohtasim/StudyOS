"use strict";

/* Transparent forecasts. No machine learning: a recency-weighted average of the student's last weekly totals, with a spread taken from
   how much those weeks varied, checked against a rolling back-test. Every forecast carries its range, its sample and its check.
   A forecast is never shown with fewer than 4 weeks of history, and it is not a promise. */
const { addDays, clamp } = require("./features");
const round5 = (m) => Math.round(m / 5) * 5;

function weeklySeries(daily, today, weeks = 8) {
  const out = [];
  for (let w = weeks - 1; w >= 0; w -= 1) {
    let minutes = 0, days = 0;
    for (let i = 0; i < 7; i += 1) { const v = daily.get(addDays(today, -(w * 7 + i))) || 0; minutes += v; if (v > 0) days += 1; }
    out.push({ minutes, days });
  }
  const first = out.findIndex((x) => x.minutes > 0);
  return first < 0 ? [] : out.slice(first);                    // weeks before the first study week are not real zeros
}
const wmean = (v) => { let s = 0, w = 0; v.forEach((x, i) => { const k = Math.pow(0.6, v.length - 1 - i); s += k * x; w += k; }); return w ? s / w : 0; };
const wsd = (v, m) => { let s = 0, w = 0; v.forEach((x, i) => { const k = Math.pow(0.6, v.length - 1 - i); s += k * (x - m) * (x - m); w += k; }); return w ? Math.sqrt(s / w) : 0; };

function forecastWeek(f, goalMin) {
  const series = weeklySeries(f.dailyMinutes, f.today).map((x) => x.minutes);
  if (series.length < 4) return { available: false, basis: "estimate", reason: `Needs 4 weeks of study history (${series.length} so far).` };
  const m = wmean(series), sd = wsd(series, m);
  let eM = 0, eN = 0, n = 0;
  for (let i = 3; i < series.length; i += 1) { eM += Math.abs(wmean(series.slice(0, i)) - series[i]); eN += Math.abs(series[i - 1] - series[i]); n += 1; }
  const goalWeek = Math.max(1, goalMin) * 7, hit = series.filter((x) => x >= goalWeek).length;
  const out = {
    available: true, basis: "estimate", method: "recency-weighted average of weekly totals", weeks: series.length,
    expectedMinutes: round5(m), low: Math.max(0, round5(m - 1.28 * sd)), high: round5(m + 1.28 * sd), rangeNote: "About 8 in 10 similar weeks fall in this range, if your habits stay the same.",
    backtest: { n, maeModel: Math.round(eM / n), maeNaive: Math.round(eN / n), beatsLastWeek: eM <= eN, note: "Each past week was predicted from the weeks before it and compared with a simple 'same as last week' guess." },
    goalWeekMinutes: goalWeek, weeksReachedGoal: hit, goalLikelihood: series.length >= 6 ? Math.round(((hit + 1) / (series.length + 2)) * 20) * 5 : null,
    goalNote: `You reached ${goalWeek} min (your daily goal x 7) in ${hit} of the last ${series.length} weeks.`,
  };
  return out;
}

// Next 7 days of task minutes against the daily capacity (overdue work counts today). Task minutes are the student's estimate, or the
// measured adjustment when there is one.
function workloadAhead(f, ranked, capacity) {
  const days = [];
  for (let i = 0; i < 7; i += 1) {
    const day = addDays(f.today, i);
    const mins = ranked.filter((t) => (i === 0 ? t.due !== null && t.due <= day : t.due === day)).reduce((a, t) => a + t.minutes, 0);
    days.push({ day, minutes: mins, over: mins > capacity.minutes });
  }
  return { days, capacity: capacity.minutes, overloaded: days.filter((d) => d.over).map((d) => d.day), basis: "measured", note: "Task minutes due each day, compared with your usual study day." };
}
module.exports = { weeklySeries, forecastWeek, workloadAhead };
