import { formatRange, parseRange, parseTime } from "./model.js";
import { nativePicker, timePicker } from "./picker.js";
import { conflict } from "./trip-sync.js";
import { $, el, button } from "./ui.js";

export function field(label, value = "", options = {}) {
  const input = el(options.multiline ? "textarea" : "input");
  if (options.type) input.type = options.type;
  input.value = value;
  if (!options.type) input.maxLength = options.limit ?? 256;
  input.required = !options.optional;
  input.placeholder = options.placeholder ?? "";
  if (options.multiline) input.rows = options.rows ?? 4;
  if (options.decimal) input.inputMode = "decimal";
  const node = el("label", "field", label, input, options.hint && el("small", "hint", options.hint));
  return {
    node,
    input,
    get value() {
      return input.value.trim();
    },
  };
}

export function select(label, values, index = 0) {
  const input = el("select");
  values.forEach((text) => input.add(new Option(text)));
  input.selectedIndex = index;
  return { node: el("label", "field", label, input), input };
}

// Time fields for a stored text. Wording such as "ca. 12:30" survives until the time is changed.
export function timeRange(text) {
  const before = parseRange(text);
  const time = (label, value, after) =>
    nativePicker() ? field(label, value, { type: "time", optional: true }) : timePicker(label, value, after);
  const start = time("Von", before.start);
  const end = time("Bis (optional)", before.end, () => start.value);
  const hint = el("small", "hint");
  let cleared = false;
  const update = () => {
    const unknown = text && !before.start && !cleared && !start.value;
    // Keep the space reserved, so the fields do not change their width while typing.
    clear.style.visibility = start.value || end.value || unknown ? "" : "hidden";
    // Wait for a complete time: the "1" of "18:30" is not one o'clock yet.
    const night = start.value === start.input.value && start.value && start.value < "05:00";
    hint.textContent = unknown
      ? `Bisher „${text}“. Wähle eine Uhrzeit, damit der Stopp einsortiert wird.`
      : night
        ? "Vor 5 Uhr zählt zur Nacht am Ende dieses Tages."
        : "";
  };
  const clear = button(
    "Uhrzeit entfernen",
    () => {
      cleared = true;
      start.input.value = end.input.value = "";
      update();
    },
    "close",
    "icon",
  );
  for (const { input } of [start, end]) {
    input.addEventListener("input", update);
    input.addEventListener("blur", update);
  }
  update();
  return {
    node: el("div", "times", start.node, end.node, clear, hint),
    get value() {
      if (!cleared && start.value === before.start && end.value === before.end) return text;
      for (const { value } of [start, end]) {
        if (value && !parseTime(value))
          throw new Error(`„${value}“ ist keine Uhrzeit. Schreibe sie zum Beispiel als 18:30.`);
      }
      return formatRange(start.value, end.value);
    },
  };
}

// Each dialog owns an isolated draft and the version on which it was based.
export function edit(ctx, title, content, apply, options = {}) {
  if (ctx.blocked()) return;
  const { submitText = "Speichern", danger = false, focus = true, saved } = options;
  const version = ctx.version;
  const dialog = $("dialog");
  const error = el("p", "error");
  error.role = "alert";
  const close = () => dialog.close();
  const submit = el("button", danger ? "primary destructive" : "primary", submitText);
  const form = el(
    "form",
    "sheet",
    el("div", "line sheet-head", el("h2", "", title), button("Schließen", close, "close", "icon")),
    el("div", "stack sheet-body", ...content),
    el("div", "sheet-foot", error, el("div", "actions", button("Abbrechen", close), submit)),
  );
  dialog.replaceChildren(form);
  dialog.setAttribute("aria-label", title);
  // The event arrives late, possibly after the next dialog has already opened.
  dialog.onclose = () => {
    if (!dialog.open) dialog.replaceChildren();
  };
  dialog.oncancel = (event) => {
    if (submit.disabled) event.preventDefault();
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    form.inert = true;
    submit.textContent = "Speichert …";
    error.textContent = "";
    try {
      await ctx.save(apply, version, saved);
      if (form.isConnected) close();
    } catch (problem) {
      error.textContent = problem.message;
    } finally {
      form.inert = false;
      submit.textContent = submitText;
      submit.disabled = false;
    }
  };
  // Do not cover an existing entry with the keyboard before the user picks a field.
  const first = focus && form.querySelector("input, textarea");
  if (first) first.autofocus = true;
  else form.querySelector("h2").tabIndex = -1;
  dialog.showModal();
  if (!first) form.querySelector("h2").focus();
}

export function remove(ctx, name, action) {
  edit(ctx, "Eintrag löschen?", [el("p", "", `„${name}“ wird für alle Reisenden gelöscht.`)], action, {
    submitText: "Löschen",
    danger: true,
  });
}

// Other changes may be saved before a queued action, so look its entry up again.
export function locateEntry(list, index, same) {
  if (list[index] && same(list[index])) return index;
  const found = list.findIndex(same);
  if (found < 0) throw new Error(conflict);
  return found;
}

export function check(ctx, label, done, change, paint) {
  const input = el("input");
  input.type = "checkbox";
  input.checked = done;
  input.ariaLabel = label;
  input.onchange = () => {
    const checked = input.checked;
    if (ctx.blocked()) {
      input.checked = !checked;
      return;
    }
    ctx.change((draft) => change(draft, checked), true);
    paint(checked);
  };
  return input;
}

export function progress(items, index) {
  const meter = el("progress");
  meter.max = items.length || 1;
  meter.ariaLabel = "Fortschritt";
  const text = el("span");
  const update = (list) => {
    meter.value = list.filter((item) => item[index]).length;
    text.textContent = `${meter.value} / ${list.length}`;
  };
  update(items);
  return { node: el("div", "meter", meter, text), update };
}
