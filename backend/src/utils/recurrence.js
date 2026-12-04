"use strict";

// Recurring tasks: when a repeating task is finished, the next one is created for the next due date.
// Dates are "YYYY-MM-DD" text (no time zones), so everything here works on plain calendar days.
const REPEATS = ["none", "daily", "weekdays", "weekly", "monthly"];

const toUtc = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
};
const toKey = (dt) => dt.toISOString().slice(0, 10);

function addOnce(key, repeat) {
  const dt = toUtc(key);
  if (repeat === "daily") dt.setUTCDate(dt.getUTCDate() + 1);
  else if (repeat === "weekly") dt.setUTCDate(dt.getUTCDate() + 7);
  else if (repeat === "weekdays") {
    do dt.setUTCDate(dt.getUTCDate() + 1); while ([0, 6].includes(dt.getUTCDay()));
  } else if (repeat === "monthly") {
    const day = dt.getUTCDate();
    dt.setUTCDate(1);
    dt.setUTCMonth(dt.getUTCMonth() + 1);
    const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0, 12)).getUTCDate();
    dt.setUTCDate(Math.min(day, last));
  } else return null;
  return toKey(dt);
}

// The next due date after `dueDate`. If the task was finished late, skip the dates that are already gone,
// so finishing a week-old daily task does not create six overdue copies. `today` is "YYYY-MM-DD".
function nextDueDate(dueDate, repeat, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dueDate || "")) || !REPEATS.includes(repeat) || repeat === "none") return null;
  let next = addOnce(dueDate, repeat);
  for (let i = 0; i < 800 && next && today && next < today; i += 1) next = addOnce(next, repeat);
  return next;
}

module.exports = { REPEATS, nextDueDate };
