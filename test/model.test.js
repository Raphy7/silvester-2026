import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS } from "../data.js";
import {
  formatRange,
  localTime,
  locate,
  minutes,
  normalize,
  parseAmount,
  parseDate,
  parseRange,
  parseTime,
  schedule,
  settle,
} from "../model.js";

test("the six days and v1 shorthand survive a JSON round trip", () => {
  const data = structuredClone(DEFAULTS);
  data.days[0].title = "🇪🇪 Ankunft Tallinn";
  data.days[0].items[1][4] = true;
  data.expenses.push({ a: 9.99, t: "Test", c: "🍽️", p: 1, d: "2026-12-31" });
  const output = normalize(JSON.parse(JSON.stringify(data)));
  assert.deepEqual(
    output.days.map((day) => day.items.length),
    [10, 12, 9, 18, 11, 8],
  );
  assert.equal(output.days[0].title, "Ankunft Tallinn");
  assert.deepEqual(output.days[0].items[1], ["13:15–14:15", "Airbnb / Gepäck", "", "", true]);
  assert.equal(output.expenses[0].c, "Essen");
  assert.deepEqual(normalize(output), output);
});

test("invalid imports cannot replace the shared plan", () => {
  for (const invalid of [
    { days: [] },
    { people: [] },
    { people: ["A", "A"] },
    { packing: [[{}, true]] },
    { bookings: [{ k: "a", v: "x".repeat(8193) }] },
    { expenses: [{ p: 2, a: 20, t: "Test", c: "Essen", d: "2027-01-02" }] },
  ])
    assert.throws(() => normalize({ ...DEFAULTS, ...invalid }));
});

test("Tallinn midnight belongs to the evening of New Year's Eve", () => {
  const local = localTime(new Date("2026-12-31T22:05:00Z"));
  assert.deepEqual(local, { date: "2027-01-01", minute: 5 });
  assert.deepEqual(locate(DEFAULTS.days, local), { index: 1, current: 10, next: 11, remaining: 25 });
  assert.equal(minutes("00:30–03:00"), 1470);
  assert.equal(minutes("ca. 12:30"), 750);
  assert.equal(minutes("28:10"), null);
  assert.equal(locate(DEFAULTS.days, { ...local, minute: 301 }).index, 2);
});

test("stops are always ordered by time, with the night at the end of the day", () => {
  const titles = (items) => schedule(items).map((item) => item[1]);
  const day = [["00:30–03:00", "Club"], ["ca. 12:30", "Essen"], ["9:15", "Café"], ["22:00", "Bar"]];
  assert.deepEqual(titles(day), ["Café", "Essen", "Bar", "Club"]);
  // Untimed stops keep following their predecessor and can lead the day.
  assert.deepEqual(titles([["", "A"], ["14:00", "B"], ["", "C"], ["10:00", "D"]]), ["A", "D", "B", "C"]);
  assert.deepEqual(titles([["", "A"], ["", "B"]]), ["A", "B"]);
  const data = structuredClone(DEFAULTS);
  data.days[0].items.reverse();
  assert.deepEqual(normalize(data).days[0].items, normalize(DEFAULTS).days[0].items);
});

test("stored times convert to time inputs and back", () => {
  assert.deepEqual(parseRange("13:15–14:15"), { start: "13:15", end: "14:15" });
  assert.deepEqual(parseRange("ca. 9:30"), { start: "09:30", end: "" });
  assert.deepEqual(parseRange("nachmittags"), { start: "", end: "" });
  assert.equal(formatRange("13:15", "14:15"), "13:15–14:15");
  assert.equal(formatRange("13:15", ""), "13:15");
  assert.equal(formatRange("", ""), "");
  assert.equal(formatRange("22:00", "06:00"), "22:00–06:00");
  assert.equal(formatRange("03:00", "06:00"), "03:00–06:00");
  assert.throws(() => formatRange("14:00", "13:00"), /Ende/);
  assert.throws(() => formatRange("", "13:00"), /Startzeit/);
});

test("typed times and dates are understood or rejected, never guessed", () => {
  const times = { "18:30": "18:30", 1830: "18:30", 930: "09:30", "9.05": "09:05", 18: "18:00", "18 Uhr": "18:00" };
  for (const [text, time] of Object.entries(times)) assert.equal(parseTime(text), time);
  for (const text of ["", "24:00", "183", "12:60", "abc", "12:3", "18:30:00"]) assert.equal(parseTime(text), null);
  assert.equal(parseDate("31.12.", "2027-01-02"), "2026-12-31");
  assert.equal(parseDate("2.1", "2026-12-30"), "2027-01-02");
  assert.equal(parseDate("02.01.27", "2026-12-30"), "2027-01-02");
  assert.equal(parseDate("2027-01-02", "2026-12-30"), "2027-01-02");
  for (const text of ["", "31.2.2027", "12/31/2026", "31", "1.13."]) assert.equal(parseDate(text, "2026-12-30"), null);
});

test("money input is exact and never silently truncated", () => {
  assert.equal(parseAmount("17,4"), 17.4);
  assert.equal(parseAmount("0.01"), 0.01);
  for (const invalid of ["0", "3abc", "2.333", "-1", "1e2", "1,2,3", "Infinity"]) {
    assert.equal(parseAmount(invalid), null);
  }
});

test("settlement accounts for each cent including uneven splits", () => {
  const result = settle({ people: ["A", "B", "C"], expenses: [{ a: 1, p: 2 }] });
  assert.equal(result.total, 100);
  assert.deepEqual(result.transfers, [
    { from: 0, to: 2, amount: 34 },
    { from: 1, to: 2, amount: 33 },
  ]);
});
