import { minutes, parseDate, parseTime } from "./model.js";
import { el, icon } from "./ui.js";

// Phones have good native wheels. With a mouse the browser's own time and date fields follow the
// browser language (06:30 PM) and are slow to use, so desktops get a text field with suggestions.
export const nativePicker = () => matchMedia("(pointer: coarse)").matches;

let count = 0;

function picker(label, value, { parse, format, options, placeholder, symbol, optional }) {
  const id = `picker-${++count}`;
  const input = el("input");
  const list = el("div", "options");
  input.id = id;
  input.value = value ? format(value) : "";
  input.placeholder = placeholder;
  input.maxLength = 16;
  input.required = !optional;
  input.autocomplete = "off";
  input.role = "combobox";
  input.ariaExpanded = "false";
  input.setAttribute("aria-controls", `${id}-list`);
  list.id = `${id}-list`;
  list.role = "listbox";
  list.popover = "manual";
  const caption = el("label", "", label);
  caption.htmlFor = id;
  const node = el("div", "field picker", caption, el("div", "picker-box", input, icon(symbol)), list);

  const opened = () => list.matches(":popover-open");
  let active;
  const activate = (row) => {
    active?.classList.remove("active");
    active = row;
    active?.classList.add("active");
    if (active) input.setAttribute("aria-activedescendant", active.id);
    else input.removeAttribute("aria-activedescendant");
    active?.scrollIntoView({ block: "nearest" });
  };
  const close = () => {
    if (!opened()) return;
    list.hidePopover();
    input.ariaExpanded = "false";
    activate(null);
  };
  let choosing = false;
  const choose = (option) => {
    input.value = format(option);
    close();
    choosing = true;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    choosing = false;
  };
  // Center the current or closest suggestion.
  const reveal = () => {
    const current = parse(input.value);
    let near;
    for (const row of list.children) {
      row.ariaSelected = String(row.dataset.value === current);
      if (current && row.dataset.order <= order(current)) near = row;
    }
    if (near) list.scrollTop = near.offsetTop - (list.clientHeight - near.offsetHeight) / 2;
    return near;
  };
  const order = (option) => String(options.order?.(option) ?? option).padStart(5, "0");
  const open = () => {
    if (opened() || !list.showPopover) return;
    list.replaceChildren(
      ...options().map(({ value: option, detail }, index) => {
        const row = el("div", "option", el("span", "", format(option)), detail && el("small", "", detail));
        row.id = `${id}-${index}`;
        row.role = "option";
        row.dataset.value = option;
        row.dataset.order = order(option);
        row.onclick = () => choose(option);
        return row;
      }),
    );
    if (!list.children.length) return;
    const box = input.getBoundingClientRect();
    const below = innerHeight - box.bottom - 12;
    const up = below < 200 && box.top > below;
    list.style.left = `${box.left}px`;
    list.style.width = `${Math.max(box.width, 190)}px`;
    list.style.maxHeight = `${Math.min(264, (up ? box.top : below + 12) - 14)}px`;
    list.style.top = up ? "auto" : `${box.bottom + 4}px`;
    list.style.bottom = up ? `${innerHeight - box.top + 4}px` : "auto";
    list.showPopover();
    input.ariaExpanded = "true";
    // The list is placed once, so it must not stay behind when the dialog moves.
    node.closest(".sheet-body")?.addEventListener("scroll", close, { once: true });
    addEventListener("resize", close, { once: true });
    reveal();
  };
  // Keep the focus in the field while the list is used.
  list.onpointerdown = (event) => event.preventDefault();
  input.onfocus = () => input.select();
  input.onclick = () => {
    // Place an open list again, the dialog may have moved because of a message.
    close();
    open();
  };
  input.addEventListener("input", () => {
    if (choosing || document.activeElement !== input) return;
    open();
    activate(null);
    reveal();
  });
  input.onkeydown = (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!opened()) {
        open();
        activate(reveal() ?? list.firstElementChild);
      } else if (!active) activate(reveal() ?? list.firstElementChild);
      else {
        const next = event.key === "ArrowDown" ? active.nextElementSibling : active.previousElementSibling;
        if (next) activate(next);
      }
    } else if (event.key === "Enter" && opened()) {
      event.preventDefault();
      const option = active?.dataset.value ?? parse(input.value);
      if (option) choose(option);
      else close();
    } else if (event.key === "Escape" && opened()) {
      // Close only the list, not the dialog around it.
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  };
  input.onblur = () => {
    close();
    const option = parse(input.value);
    if (option) input.value = format(option);
  };
  return {
    node,
    input,
    close,
    get value() {
      return parse(input.value) ?? input.value.trim();
    },
  };
}

const clock = (value) =>
  `${String(Math.floor(value / 60) % 24).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;

function span(value) {
  const hours = Math.floor(value / 60);
  return [hours && `${hours} Std.`, value % 60 && `${value % 60} Min.`].filter(Boolean).join(" ");
}

// The day starts at 5:00, as in the plan. With `after` the list continues from that time.
export function timePicker(label, value, after) {
  const options = () => {
    const start = parseTime(after?.() ?? "");
    const from = start ? minutes(start) : 285;
    return Array.from({ length: start ? 32 : 96 }, (_, index) => {
      const step = (index + 1) * 15;
      return { value: clock(from + step), detail: start ? span(step) : null };
    });
  };
  // After a start time in the evening, times of the next morning belong to the end of the list.
  options.order = (time) => {
    const start = parseTime(after?.() ?? "");
    const at = minutes(time);
    return start && at < minutes(start) ? at + 1440 : at;
  };
  return picker(label, value, {
    parse: parseTime,
    format: (time) => time,
    options,
    placeholder: "--:--",
    symbol: "clock",
    optional: true,
  });
}

const dayName = new Intl.DateTimeFormat("de-DE", { weekday: "long", timeZone: "UTC" });

export function datePicker(label, value, dates) {
  return picker(label, value, {
    parse: (text) => parseDate(text, value),
    format: (date) => date.split("-").reverse().join("."),
    options: () =>
      [...new Set([value, ...dates])]
        .sort()
        .map((date) => ({ value: date, detail: dayName.format(new Date(date)) })),
    placeholder: "TT.MM.JJJJ",
    symbol: "plan",
  });
}
