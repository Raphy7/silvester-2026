import { DEFAULTS } from "./data.js";

export const categories = ["Essen", "Drinks", "Transport", "Eintritt", "Shopping", "Sonstiges"];
const legacyCategories = ["🍽️", "🍸", "🚕", "🎟️", "🛍️", "💫"];
export const tripIdPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function check(condition) {
  if (!condition) throw new Error("Ungültiges Reiseformat. Bitte prüfe die Daten.");
}

function text(value, max = 256) {
  check(typeof value === "string" && value.length <= max);
  return value;
}

function list(value, max = 500) {
  check(Array.isArray(value) && value.length <= max);
  return value;
}

function checked(value = false) {
  check(typeof value === "boolean");
  return value;
}

// Legacy backups can have short tuples, null holes and decorative title prefixes.
function title(value) {
  return (
    text(value).replace(/^(?:[\p{Extended_Pictographic}\p{Regional_Indicator}\uFE0F\u200D]+→?\s*)+/u, "") ||
    value
  );
}

export function normalize(input) {
  const source = Array.isArray(input) ? { ...DEFAULTS, days: input } : input;
  check(source && list(source.days, 6).length === DEFAULTS.days.length);
  const days = source.days.map((day, i) => {
    const template = DEFAULTS.days[i];
    check(day?.id === template.id && (day.date ?? template.date) === template.date);
    const items = list(day.items, 150).map((item) => {
      check(list(item, 5).length >= 2);
      return [
        text(item[0], 48),
        title(item[1]),
        text(item[2] ?? "", 512),
        text(item[3] ?? "", 4096),
        checked(item[4]),
      ];
    });
    return { ...template, title: title(day.title), items: schedule(items) };
  });
  const people = list(source.people, 20).map((name) => text(name, 80).trim());
  check(people.length && people.every(Boolean) && new Set(people).size === people.length);
  const expenses = list(source.expenses, 2000).map(({ a, t, p, c, d }) => {
    check(Number.isInteger(p) && p >= 0 && p < people.length);
    check(Number.isFinite(a) && a > 0 && a < 1e7 && Math.abs(Math.round(a * 100) - a * 100) < 0.00001);
    check(/^\d{4}-\d{2}-\d{2}$/.test(text(d, 10)));
    const category = legacyCategories.includes(c) ? categories[legacyCategories.indexOf(c)] : c;
    check(categories.includes(category));
    return { a, t: text(t), p, c: category, d };
  });
  const packing = list(source.packing).map((entry) => {
    check(list(entry, 2).length === 2);
    return [text(entry[0]), checked(entry[1])];
  });
  const bookings = list(source.bookings, 100).map(({ k, v }) => ({ k: title(k), v: text(v, 8192) }));
  return { days, people, expenses, packing, bookings };
}

export function parseAmount(input) {
  const match = /^(\d{1,7})(?:[,.](\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents > 0 ? cents / 100 : null;
}

// Work in whole cents. Allocate the indivisible remainder to the first travellers.
export function settle({ people, expenses }) {
  const paid = people.map(() => 0);
  for (const e of expenses) paid[e.p] += Math.round(e.a * 100);
  const total = paid.reduce((sum, amount) => sum + amount, 0);
  const share = Math.floor(total / people.length);
  const balance = paid.map((amount, i) => amount - share - Number(i < total % people.length));
  const transfers = [];
  let to = 0;
  for (let from = 0; from < people.length; from++) {
    while (balance[from] < 0) {
      while (balance[to] <= 0) to++;
      const amount = Math.min(-balance[from], balance[to]);
      transfers.push({ from, to, amount });
      balance[from] += amount;
      balance[to] -= amount;
    }
  }
  return { total, paid, transfers };
}

export function minutes(time) {
  const match = /(?:^|\s)([01]?\d|2[0-3]):([0-5]\d)\b/.exec(time);
  if (!match) return null;
  const value = Number(match[1]) * 60 + Number(match[2]);
  return value < 300 ? value + 1440 : value;
}

// Everything except the done flag identifies a stop.
export const sameStop = (a, b) => [0, 1, 2, 3].every((i) => a[i] === b[i]);

// Order stops by start time. A stop without a time stays behind the stop it currently follows.
export function schedule(items) {
  let at = -Infinity;
  return items
    .map((item) => ({ item, at: (at = minutes(item[0]) ?? at) }))
    .sort((a, b) => (a.at === b.at ? 0 : a.at - b.at))
    .map(({ item }) => item);
}

// Stored times are text such as "13:15–14:15" or "ca. 12:30"; time inputs need HH:MM.
export function parseRange(text) {
  const [start = "", end = ""] = (text.match(/\b(?:[01]?\d|2[0-3]):[0-5]\d\b/g) ?? []).map((time) =>
    time.padStart(5, "0"),
  );
  return { start, end };
}

// Accepts what people type on a keyboard: 18:30, 18.30, 1830, 930, 18 or 18 Uhr.
export function parseTime(text) {
  const match = /^(\d{1,2})(?:[:.,h ]?(\d{2}))?$/.exec(text.trim().replace(/\s*uhr$/i, ""));
  if (!match || match[1] > 23 || match[2] > 59) return null;
  return `${match[1].padStart(2, "0")}:${match[2] ?? "00"}`;
}

// Accepts 31.12., 31.12.26, 31.12.2026 and ISO dates. A missing year is the one closest to `near`.
export function parseDate(text, near) {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  const match = iso ?? /^(\d{1,2})\.(\d{1,2})\.?(\d{4}|\d{2})?$/.exec(text.trim());
  if (!match) return null;
  const [year, month, day] = iso ? iso.slice(1) : [match[3], match[2], match[1]];
  const valid = (value) => {
    const date = `${value}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    const time = Date.parse(date);
    return !Number.isNaN(time) && new Date(time).toISOString().startsWith(date) ? date : null;
  };
  if (year) return valid(year.length === 2 ? `20${year}` : year);
  const base = Number(near.slice(0, 4));
  const distance = (date) => Math.abs(Date.parse(date) - Date.parse(near));
  return (
    [base - 1, base, base + 1]
      .map(valid)
      .filter(Boolean)
      .sort((a, b) => distance(a) - distance(b))[0] ?? null
  );
}

export function formatRange(start, end) {
  if (!end || end === start) return start;
  if (!start) throw new Error("Bitte gib auch eine Startzeit an.");
  // Ranges may cross midnight, but a longer span means that start and end are swapped.
  if ((minutes(end) - minutes(start) + 2880) % 1440 > 720)
    throw new Error("Das Ende liegt vor dem Beginn. Bitte prüfe die Uhrzeiten.");
  return `${start}–${end}`;
}

const clock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Tallinn",
  dateStyle: "short",
  timeStyle: "short",
});

export function localTime(now = new Date()) {
  const [date, time] = clock.format(now).split(" ");
  return { date, minute: Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) };
}

export function locate(days, { date, minute } = localTime()) {
  let index = days.findIndex((day) => day.date === date);
  if (minute < 300) {
    const yesterday = new Date(Date.parse(date) - 86400000).toISOString().slice(0, 10);
    const prev = days.findIndex((day) => day.date === yesterday);
    if (days[prev]?.items.some((item) => minutes(item[0]) >= 1440)) {
      index = prev;
      minute += 1440;
    }
  }
  if (index < 0) return null;
  let current = -1,
    next = -1,
    last = -1,
    ahead = Infinity;
  days[index].items.forEach(([time], i) => {
    const at = minutes(time);
    if (at === null) return;
    if (at <= minute && at > last) {
      current = i;
      last = at;
    }
    if (at > minute && at < ahead) {
      next = i;
      ahead = at;
    }
  });
  return { index, current, next, remaining: ahead - minute };
}
