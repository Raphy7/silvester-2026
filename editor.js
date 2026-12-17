import { $, el, button } from "./ui.js";

export function field(label, value = "", options = {}) {
  const node = el("label", "field", label);
  const input = el(options.multiline ? "textarea" : "input");
  input.value = value;
  input.maxLength = options.limit ?? 256;
  input.required = !options.optional;
  input.placeholder = options.placeholder ?? "";
  if (options.multiline) input.rows = 4;
  if (options.decimal) input.inputMode = "decimal";
  node.append(input);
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

// Each dialog owns an isolated draft and the revision on which it was based.
export function edit(ctx, title, content, apply, submitText = "Speichern") {
  const revision = ctx.revision;
  const dialog = $("dialog");
  const error = el("p", "error");
  error.role = "alert";
  const close = () => dialog.close();
  const submit = el("button", "primary", submitText);
  const form = el(
    "form",
    "stack",
    el("div", "line", el("h2", "", title), button("Schließen", close, "close", "icon")),
    ...content,
    error,
    el("div", "actions", button("Abbrechen", close), submit),
  );
  dialog.replaceChildren(form);
  dialog.setAttribute("aria-label", title);
  dialog.onclose = () => dialog.replaceChildren();
  dialog.oncancel = (event) => {
    if (submit.disabled) event.preventDefault();
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    form.inert = true;
    submit.textContent = "Speichert …";
    try {
      await ctx.save(apply, revision);
      if (form.isConnected) close();
    } catch (problem) {
      error.textContent = problem.message;
    } finally {
      form.inert = false;
      submit.textContent = submitText;
      submit.disabled = false;
    }
  };
  const first = form.querySelector("input, textarea");
  if (first) first.autofocus = true;
  dialog.showModal();
}

export function remove(ctx, name, action) {
  edit(
    ctx,
    "Eintrag löschen?",
    [el("p", "", `„${name}“ wird für alle Reisenden gelöscht.`)],
    action,
    "Löschen",
  );
}

export function check(ctx, label, done, change) {
  const input = el("input");
  input.type = "checkbox";
  input.checked = done;
  input.ariaLabel = label;
  input.onchange = async () => {
    const checked = input.checked;
    input.checked = done;
    await ctx.change((draft) => change(draft, checked));
  };
  return input;
}

export function progress(items, index) {
  const done = items.filter((item) => item[index]).length;
  const meter = el("progress");
  meter.value = done;
  meter.max = items.length || 1;
  meter.ariaLabel = "Fortschritt";
  return el("div", "meter", meter, `${done} / ${items.length}`);
}
