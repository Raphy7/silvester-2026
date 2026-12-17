import { DEFAULTS, FACTS, PHRASES } from "./data.js";
import { categories, localTime, normalize, parseAmount, settle } from "./model.js";
import { el, button, copyId, note, toast } from "./ui.js";
import { check, edit, field, progress, remove, select } from "./editor.js";

const euros = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const money = (cents) => euros.format(cents / 100);
const heading = (title, action) => el("div", "line", el("h2", "", title), action);
const panel = (...content) => el("section", "panel stack", ...content);
const del = (action) => button("Löschen", action, "trash", "icon danger");

function addExpense(ctx) {
  const amount = field("Betrag in Euro", "", { decimal: true, placeholder: "0,00" });
  const name = field("Beschreibung", "", { optional: true, placeholder: "z. B. Abendessen" });
  const payer = select("Bezahlt von", ctx.data.people, ctx.payer);
  const category = select("Kategorie", categories);
  edit(ctx, "Neue Ausgabe", [amount.node, name.node, payer.node, category.node], (draft) => {
    const value = parseAmount(amount.value);
    if (!value) throw new Error("Bitte gib einen positiven Betrag mit höchstens zwei Nachkommastellen ein.");
    draft.expenses.push({
      a: value,
      t: name.value,
      p: payer.input.selectedIndex,
      c: category.input.value,
      d: localTime().date,
    });
  });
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
    el("p", "eyebrow", "Gesamtausgaben"),
    el("h2", "", money(total)),
    el("p", "muted", `${money(total / people.length)} pro Person im Durchschnitt`),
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
  const ledger = panel(
    heading(
      "Ausgaben",
      button("Ausgabe", () => addExpense(ctx), "plus", "primary"),
    ),
    list,
  );
  expenses.forEach((expense, index) => {
    const label = expense.t || expense.c;
    const date = expense.d.slice(5).split("-").reverse().join(".") + ".";
    list.prepend(
      el(
        "li",
        "line",
        el(
          "div",
          "grow",
          el("strong", "", label),
          el("p", "muted", `${people[expense.p]} · ${date} · ${expense.c}`),
        ),
        el("span", "amount", euros.format(expense.a)),
        del(() => remove(ctx, label, (draft) => draft.expenses.splice(index, 1))),
      ),
    );
  });
  if (!expenses.length)
    ledger.append(
      el("p", "muted", "Noch keine Ausgaben. Trage die erste Zahlung ein, um die Kosten aufzuteilen."),
    );
  main.append(el("div", "columns", el("div", "stack", summary, split), ledger));
}

export function packing(ctx, main) {
  const list = el("ul", "rows");
  const add = () => {
    const name = field("Gegenstand");
    edit(ctx, "Neu auf die Packliste", [name.node], (draft) => {
      if (!name.value) throw new Error("Bitte gib einen Gegenstand ein.");
      draft.packing.push([name.value, false]);
    });
  };
  ctx.data.packing.forEach(([name, packed], index) => {
    const box = check(ctx, name, packed, (draft, value) => {
      draft.packing[index][1] = value;
    });
    list.append(
      el(
        "li",
        "line",
        el("label", packed ? "packed" : "", box, name),
        del(() => remove(ctx, name, (draft) => draft.packing.splice(index, 1))),
      ),
    );
  });
  main.append(
    el(
      "div",
      "narrow",
      panel(
        heading("Packliste", button("Hinzufügen", add, "plus", "primary")),
        progress(ctx.data.packing, 1),
        list,
      ),
    ),
  );
}

function booking(ctx, index) {
  const item = ctx.data.bookings[index];
  const name = field("Titel", item?.k);
  const text = field("Buchungsdaten und Adresse", item?.v, { optional: true, multiline: true, limit: 8192 });
  edit(ctx, item ? "Buchung bearbeiten" : "Neue Buchung", [name.node, text.node], (draft) => {
    if (!name.value) throw new Error("Bitte gib einen Titel ein.");
    draft.bookings[index ?? draft.bookings.length] = { k: name.value, v: text.value };
  });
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
    "Alles ersetzen",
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
