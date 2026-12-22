import { DEFAULTS, FACTS, PHRASES } from "./data.js";
import { categories, localTime, normalize, parseAmount, parseDate, settle } from "./model.js";
import { datePicker, nativePicker } from "./picker.js";
import { el, button, copyId, icon, note, toast } from "./ui.js";
import { check, edit, field, locateEntry, progress, remove, select } from "./editor.js";

const euros = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const money = (cents) => euros.format(cents / 100);
const heading = (title, action) => el("div", "line", el("h2", "", title), action);
const panel = (...content) => el("section", "panel stack", ...content);
const del = (action) => button("Löschen", action, "trash", "icon danger");

function editExpense(ctx, index) {
  const item = ctx.data.expenses[index];
  const amount = field("Betrag in Euro", item ? item.a.toFixed(2).replace(".", ",") : "", {
    decimal: true,
    placeholder: "0,00",
  });
  const name = field("Beschreibung", item?.t, { optional: true, placeholder: "z. B. Abendessen" });
  const payer = select("Bezahlt von", ctx.data.people, item?.p ?? ctx.payer);
  const category = select("Kategorie", categories, item ? categories.indexOf(item.c) : 0);
  const today = localTime(ctx.now()).date;
  const date = nativePicker()
    ? field("Datum", item?.d ?? today, { type: "date" })
    : datePicker("Datum", item?.d ?? today, [today, ...ctx.data.days.map((day) => day.date)]);
  edit(
    ctx,
    item ? "Ausgabe bearbeiten" : "Neue Ausgabe",
    [amount.node, name.node, el("div", "pair", payer.node, category.node), date.node],
    (draft) => {
      const value = parseAmount(amount.value);
      if (!value)
        throw new Error("Bitte gib einen positiven Betrag mit höchstens zwei Nachkommastellen ein.");
      if (!parseDate(date.value, today))
        throw new Error("Bitte gib das Datum zum Beispiel als 31.12.2026 ein.");
      draft.expenses[item ? index : draft.expenses.length] = {
        a: value,
        t: name.value,
        p: payer.input.selectedIndex,
        c: category.input.value,
        d: date.value,
      };
    },
    { focus: !item },
  );
}

function editPeople(ctx) {
  const names = field("Namen, durch Komma getrennt", ctx.data.people.join(", "), { limit: 1640 });
  edit(
    ctx,
    "Reisende",
    [
      names.node,
      el(
        "p",
        "muted",
        "Die Kosten werden gleichmäßig aufgeteilt. Bei bestehenden Ausgaben bleibt die Reihenfolge erhalten.",
      ),
    ],
    (draft) => {
      const people = names.value.split(",").map((name) => name.trim());
      if (draft.expenses.length && draft.people.some((name, index) => people[index] !== name)) {
        throw new Error("Bei bestehenden Ausgaben kannst du nur weitere Personen anhängen.");
      }
      draft.people = people;
    },
  );
}

export function expenses(ctx, main) {
  const { people, expenses } = ctx.data;
  const { total, paid, transfers } = settle(ctx.data);
  const summary = panel(
    el(
      "div",
      "line",
      el(
        "div",
        "grow",
        el("p", "eyebrow", "Gesamt"),
        el("h2", "", money(total)),
        el("p", "muted", `${money(total / people.length)} pro Person`),
      ),
      button("Ausgabe", () => editExpense(ctx), "plus", "primary"),
    ),
  );
  for (const category of categories) {
    const sum = expenses
      .filter((e) => e.c === category)
      .reduce((value, e) => value + Math.round(e.a * 100), 0);
    if (!sum) continue;
    const meter = el("progress");
    meter.max = total;
    meter.value = sum;
    meter.ariaLabel = category;
    summary.append(el("div", "stat", category, meter, money(sum)));
  }
  const split = panel(
    heading(
      "Ausgleich",
      button("Reisende bearbeiten", () => editPeople(ctx), "edit", "icon"),
    ),
  );
  people.forEach((name, index) =>
    split.append(el("p", "line muted", `${name} bezahlt`, el("b", "", money(paid[index])))),
  );
  for (const { from, to, amount } of transfers) {
    split.append(el("p", "line", `${people[from]} an ${people[to]}`, el("strong", "", money(amount))));
  }
  if (!transfers.length) split.append(el("p", "muted", "Alles ausgeglichen."));
  const payer = select("Standardzahler auf diesem Gerät", people, ctx.payer);
  payer.input.onchange = () => {
    ctx.payer = payer.input.selectedIndex;
    try {
      localStorage.setItem("trip-me", String(ctx.payer));
    } catch {
      /* optional */
    }
  };
  split.append(payer.node);
  const list = el("ul", "rows");
  const ledger = panel(heading("Ausgaben"), list);
  // Newest first. Entries of the same day keep the order in which they were added.
  const recent = expenses
    .map((expense, index) => ({ expense, index }))
    .sort((a, b) => b.expense.d.localeCompare(a.expense.d) || b.index - a.index);
  for (const { expense, index } of recent) {
    const label = expense.t || expense.c;
    const date = expense.d.slice(5).split("-").reverse().join(".") + ".";
    const entry = button(`${label} bearbeiten`, () => editExpense(ctx, index), null, "entry-button");
    entry.replaceChildren(
      el(
        "span",
        "grow",
        el("strong", "", label),
        el("span", "muted", `${people[expense.p]} · ${date} · ${expense.c}`),
      ),
      el("span", "amount", euros.format(expense.a)),
    );
    list.append(
      el(
        "li",
        "line",
        entry,
        del(() => remove(ctx, label, (draft) => draft.expenses.splice(index, 1))),
      ),
    );
  }
  if (!expenses.length)
    ledger.append(
      el("p", "muted", "Noch keine Ausgaben. Trage die erste Zahlung ein, um die Kosten aufzuteilen."),
    );
  main.append(el("div", "columns", el("div", "stack", summary, split), ledger));
}

export function packing(ctx, main) {
  const list = el("ul", "rows");
  const meter = progress(ctx.data.packing, 1);
  const input = el("input");
  input.ariaLabel = input.placeholder = "Neuer Gegenstand";
  input.maxLength = 256;
  input.enterKeyHint = "done";
  // The draft survives a render that is triggered by another device.
  input.value = ctx.packingDraft ?? "";
  input.oninput = () => {
    ctx.packingDraft = input.value;
  };
  const submit = el("button", "primary icon-button", icon("plus"));
  submit.ariaLabel = submit.title = "Hinzufügen";
  // Keep the keyboard open so that several items can be entered in a row.
  submit.onpointerdown = (event) => event.preventDefault();
  const add = el("form", "quick-add", input, submit);
  add.onsubmit = (event) => {
    event.preventDefault();
    const name = input.value.trim();
    if (!name) return input.focus();
    if (ctx.blocked()) return;
    ctx.packingDraft = "";
    input.focus({ preventScroll: true });
    ctx.change((draft) => draft.packing.unshift([name, false]));
  };
  ctx.data.packing.forEach(([name, packed], index) => {
    const label = el("label", packed ? "packed" : "");
    label.append(
      check(
        ctx,
        name,
        packed,
        (draft, value) => {
          const at = locateEntry(draft.packing, index, (entry) => entry[0] === name);
          draft.packing[at][1] = value;
        },
        (value) => {
          label.classList.toggle("packed", value);
          meter.update(ctx.data.packing);
        },
      ),
      name,
    );
    list.append(
      el(
        "li",
        "line",
        label,
        del(() => remove(ctx, name, (draft) => draft.packing.splice(index, 1))),
      ),
    );
  });
  main.append(el("div", "narrow", panel(heading("Packliste"), meter.node, add, list)));
}

function booking(ctx, index) {
  const item = ctx.data.bookings[index];
  const name = field("Titel", item?.k);
  const text = field("Buchungsdaten und Adresse", item?.v, { optional: true, multiline: true, limit: 8192 });
  edit(
    ctx,
    item ? "Buchung bearbeiten" : "Neue Buchung",
    [name.node, text.node],
    (draft) => {
      if (!name.value) throw new Error("Bitte gib einen Titel ein.");
      draft.bookings[index ?? draft.bookings.length] = { k: name.value, v: text.value };
    },
    { focus: !item },
  );
}

export function info(ctx, main) {
  const bookings = panel(
    heading(
      "Buchungen",
      button("Eintrag", () => booking(ctx), "plus", "primary"),
    ),
  );
  ctx.data.bookings.forEach(({ k, v }, index) => {
    bookings.append(
      el(
        "article",
        "booking",
        el(
          "div",
          "line",
          el("h3", "grow", k),
          button("Bearbeiten", () => booking(ctx, index), "edit", "icon"),
          del(() => remove(ctx, k, (draft) => draft.bookings.splice(index, 1))),
        ),
        note(v),
      ),
    );
  });
  const table = el("table", "phrases");
  for (const [i, row] of [["Deutsch", "Estnisch", "Finnisch"], ...PHRASES].entries()) {
    table.append(el("tr", "", ...row.map((word) => el(i ? "td" : "th", "", word))));
  }
  main.append(
    el(
      "div",
      "columns",
      bookings,
      el(
        "div",
        "stack",
        panel(heading("Gut zu wissen"), el("ul", "facts", ...FACTS.map((fact) => el("li", "", fact)))),
        panel(heading("Sprachführer"), table),
      ),
    ),
  );
}

function download(data) {
  const anchor = el("a");
  anchor.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  anchor.download = "reiseplan.json";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 10000);
}

function replace(ctx, input, title) {
  const data = normalize(input);
  edit(
    ctx,
    title,
    [
      el(
        "p",
        "",
        `Der gemeinsame Stand wird für alle Geräte ersetzt. Neuer Stand: ${data.expenses.length} Ausgaben, ${data.packing.length} Packeinträge und ${data.bookings.length} Buchungen.`,
      ),
    ],
    (draft) => Object.assign(draft, data),
    { submitText: "Alles ersetzen", danger: true },
  );
}

function legacy(ctx) {
  if (!ctx.legacyAvailable) return null;
  try {
    const old = localStorage.getItem("trip-v2") || localStorage.getItem("plan");
    if (!old) return null;
    const notice = panel(
      heading("Lokale Altdaten"),
      el(
        "p",
        "muted",
        "Die vorige App hat auf diesem Gerät eine unverschlüsselte Kopie hinterlassen. Prüfe zuerst, ob der Cloud-Stand vollständig ist.",
      ),
    );
    notice.append(
      button("Alten Stand übernehmen", () => {
        try {
          replace(ctx, JSON.parse(old), "Altdaten übernehmen?");
        } catch {
          toast("Der alte Stand ist nicht lesbar.");
        }
      }),
      button(
        "Lokale Kopie löschen",
        () => {
          if (!confirm("Alte lokale Reisedaten endgültig von diesem Gerät löschen?")) return;
          localStorage.removeItem("trip-v2");
          localStorage.removeItem("plan");
          localStorage.removeItem("trip-legacy-owner");
          notice.remove();
        },
        "trash",
        "danger",
      ),
    );
    return notice;
  } catch {
    return null;
  }
}

export function settings(ctx, main) {
  const file = el("input");
  file.type = "file";
  file.accept = ".json,application/json";
  file.hidden = true;
  file.onchange = async () => {
    const source = file.files[0];
    file.value = "";
    if (!source) return;
    try {
      if (source.size > 1000000) throw new Error();
      const data = JSON.parse(await source.text());
      if (file.isConnected) replace(ctx, data, "Backup importieren?");
    } catch {
      toast("Ungültiges Backup oder Datei größer als 1 MB.");
    }
  };
  main.append(
    el(
      "div",
      "narrow stack",
      panel(
        heading("Reisezugang"),
        el(
          "p",
          "muted",
          "Die Reise wird automatisch synchronisiert. Teile die Trip-ID und die Passphrase getrennt und nur mit deinen Mitreisenden.",
        ),
        el(
          "div",
          "line code",
          el("code", "", ctx.id),
          button("Trip-ID kopieren", () => copyId(ctx.id), "copy", "icon"),
        ),
        button("Abmelden", ctx.logout, "logout"),
      ),
      legacy(ctx),
      panel(
        heading("Backup"),
        el(
          "p",
          "muted",
          "Die JSON-Datei enthält eure Reise einschließlich aller Buchungsdaten im Klartext. Bewahre sie sicher auf.",
        ),
        file,
        el(
          "div",
          "actions",
          button("Exportieren", () => download(ctx.data)),
          button("Importieren", () => file.click()),
        ),
      ),
      panel(
        heading("Zurücksetzen"),
        el("p", "muted", "Ersetzt alle gemeinsamen Daten durch den ursprünglichen Reiseplan."),
        button("Reise zurücksetzen", () => replace(ctx, DEFAULTS, "Reise zurücksetzen?"), "trash", "danger"),
      ),
    ),
  );
}
