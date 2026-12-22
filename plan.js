import { CITY, SUN } from "./data.js";
import { localTime, locate, minutes, sameStop, schedule } from "./model.js";
import { el, button, link, note, icon, reducedMotion } from "./ui.js";
import { check, edit, field, locateEntry, progress, remove, timeRange } from "./editor.js";
import { mapPanel, mapPreview } from "./map.js";

const mobile = matchMedia("(max-width: 840px)");
const weather = new Map();
const dateFormat = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "short" });
const weekday = new Intl.DateTimeFormat("de-DE", { weekday: "short" });

async function forecast(day, node) {
  const distance = (Date.parse(day.date) - Date.parse(localTime().date)) / 86400000;
  if (distance < -30 || distance > 15) return;
  if (!weather.has(day.date)) {
    const [latitude, longitude] = CITY[day.c];
    const params = new URLSearchParams({
      latitude,
      longitude,
      start_date: day.date,
      end_date: day.date,
      timezone: "Europe/Tallinn",
      daily: "temperature_2m_max,temperature_2m_min",
    });
    try {
      const result = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
      if (!result.ok) return;
      const { daily } = await result.json();
      const high = daily.temperature_2m_max[0],
        low = daily.temperature_2m_min[0];
      if (Number.isFinite(high) && Number.isFinite(low)) {
        weather.set(day.date, `${Math.round(high)}° / ${Math.round(low)}°`);
      }
    } catch {
      return;
    }
  }
  if (weather.has(day.date)) node.textContent = weather.get(day.date);
}

function editStop(ctx, index) {
  const day = ctx.day;
  const item = ctx.data.days[day].items[index];
  const [when, title, where, text, done] = item ?? ["", "", "", "", false];
  const place = field("Ort", where, {
    optional: true,
    limit: 512,
    placeholder: "Name oder Adresse",
    hint: "Der Name genügt, Google Maps findet den Ort.",
  });
  const name = field("Titel", title, { optional: true });
  const time = timeRange(when);
  const details = field("Notiz oder Link", text, { multiline: true, optional: true, limit: 4096, rows: 2 });
  const fallback = () => place.value.split(",")[0].trim().slice(0, 256);
  const suggest = () => {
    name.input.placeholder = fallback() || "z. B. Frühstück";
  };
  place.input.addEventListener("input", suggest);
  suggest();
  let position;
  edit(
    ctx,
    item ? "Stopp bearbeiten" : "Neuer Stopp",
    [place.node, mapPreview(place.input), name.node, time.node, details.node],
    (draft) => {
      if (!name.value && !fallback()) throw new Error("Bitte gib einen Ort oder einen Titel ein.");
      const items = draft.days[day].items;
      const entry = [time.value, name.value || fallback(), place.value, details.value, done];
      items[item ? index : items.length] = entry;
      draft.days[day].items = schedule(items);
      position = draft.days[day].items.indexOf(entry);
    },
    {
      focus: !item,
      saved() {
        ctx.selected = place.value ? position : null;
        ctx.reveal = position;
      },
    },
  );
}

function editDay(ctx, day) {
  const name = field("Tagesüberschrift", day.title);
  edit(ctx, "Tag umbenennen", [name.node], (draft) => {
    if (!name.value) throw new Error("Bitte gib eine Überschrift ein.");
    draft.days[ctx.day].title = name.value;
  });
}

const duration = (value) =>
  value < 60 ? `in ${value} Min.` : `in ${Math.floor(value / 60)} Std.${value % 60 ? ` ${value % 60} Min.` : ""}`;

function stop(ctx, item, index, live, choose, painted) {
  const [time, title, place, details, done] = item;
  const day = ctx.day;
  const find = (items) => locateEntry(items, index, (entry) => sameStop(entry, item));
  const current = live?.current === index;
  const row = el("li", `stop${done ? " done" : ""}${current ? " current" : ""}`);
  row.id = `stop-${index}`;
  const heading = el("div", "line", el("span", "time", time || "Offen"));
  if (current) heading.append(el("span", "badge", "Jetzt"));
  if (live?.next === index) heading.append(el("span", "badge upcoming", duration(live.remaining)));
  const body = el("div", "grow", heading);
  const open = ctx.selected === index && !ctx.editing;
  if (ctx.editing) {
    // Timed stops are ordered automatically. Only stops without a time can be placed by hand.
    if (minutes(time) === null) {
      const move = (delta) =>
        ctx.change((draft) => {
          const { items } = draft.days[day];
          const from = find(items);
          if (!items[from + delta]) return;
          [items[from], items[from + delta]] = [items[from + delta], items[from]];
        });
      heading.append(
        el(
          "span",
          "moves",
          index > 0 ? button("Nach oben", () => move(-1), "up", "icon") : null,
          index < ctx.data.days[day].items.length - 1
            ? button("Nach unten", () => move(1), "down", "icon")
            : null,
        ),
      );
    }
    const change = button(title, () => editStop(ctx, index), null, "stop-title");
    change.ariaLabel = change.title = `${title} bearbeiten`;
    change.append(icon("edit"));
    body.append(change);
  } else if (place) {
    const toggle = button(title, () => choose(index), null, "stop-title");
    toggle.append(icon(open ? "up" : "pin"));
    toggle.ariaExpanded = String(open);
    body.append(toggle);
  } else body.append(el("strong", "", title));
  if (details) body.append(note(details));
  if (open && place) {
    const query = encodeURIComponent(place);
    body.append(
      el(
        "div",
        "actions",
        link(
          "Navigation",
          `https://www.google.com/maps/dir/?api=1&destination=${query}&travelmode=walking`,
          "route",
        ),
        // On phones the map right below has the same link.
        mobile.matches
          ? null
          : link("Google Maps", `https://www.google.com/maps/search/?api=1&query=${query}`, "pin"),
      ),
    );
  }
  row.append(
    el("span", "number", String(index + 1)),
    body,
    ctx.editing
      ? button(
          `${title} löschen`,
          () => remove(ctx, title, (draft) => draft.days[day].items.splice(index, 1)),
          "trash",
          "icon danger",
        )
      : check(
          ctx,
          `${title} erledigt`,
          done,
          (draft, value) => {
            const { items } = draft.days[day];
            items[find(items)][4] = value;
          },
          (value) => {
            row.classList.toggle("done", value);
            painted();
          },
        ),
  );
  return row;
}

function dayTab(entry, action) {
  const date = new Date(`${entry.date}T12:00:00`);
  const tab = button(dateFormat.format(date), action);
  const city = entry.c === "ee" ? "Tallinn" : "Helsinki";
  tab.ariaLabel = `${tab.title}, ${city}`;
  // All six days fit on a phone with the short form.
  tab.replaceChildren(
    el("span", "wide", tab.title),
    el("span", "narrow-only", `${weekday.format(date)} ${date.getDate()}.`),
    el("small", "", city),
  );
  return tab;
}

export function plan(ctx, main) {
  const { days } = ctx.data;
  const day = days[ctx.day];
  const live = locate(days, localTime(ctx.now()));
  const tabs = el("nav", "days");
  tabs.ariaLabel = "Reisetage";
  days.forEach((entry, index) => {
    const tab = dayTab(entry, () => ctx.showDay(index));
    if (index === ctx.day) tab.ariaCurrent = "date";
    if (index === live?.index) tab.classList.add("today");
    tabs.append(tab);
  });
  main.append(tabs);
  if (live && (live.current >= 0 || live.next >= 0)) {
    const item = days[live.index].items[live.current] ?? days[live.index].items[live.next];
    main.append(
      button(
        `${live.current >= 0 ? "Jetzt" : "Als Nächstes"} · ${item[0]}  ${item[1]}`,
        () => {
          ctx.showDay(live.index);
          document.querySelector(".current, .stop:has(.badge)")?.scrollIntoView({ block: "center" });
        },
        "pin",
        "live",
      ),
    );
  }
  const temperature = link("Typisch −1° / −6°", "https://open-meteo.com/");
  temperature.title = "Wetterdaten von Open-Meteo";
  forecast(day, temperature);
  const [rise, set] = SUN[day.date];
  const light = minutes(set) - minutes(rise);
  const meta = el(
    "div",
    "meta",
    temperature,
    icon("sun"),
    `${rise} – ${set} · ${Math.floor(light / 60)} h ${light % 60} min Licht`,
  );
  const places = [...new Set(day.items.map((item) => item[2]).filter(Boolean))];
  const actions = el("div", ctx.editing ? "actions edit-bar" : "actions");
  if (ctx.editing) {
    actions.append(button("Stopp", () => editStop(ctx), "plus"));
  } else if (places.length) {
    actions.append(
      link(
        "Tagesroute",
        `https://www.google.com/maps/dir/${places.map(encodeURIComponent).join("/")}/data=!4m2!4m1!3e2`,
        "route",
      ),
    );
  }
  actions.append(
    button(
      ctx.editing ? "Fertig" : "Bearbeiten",
      () => {
        ctx.editing = !ctx.editing;
        ctx.selected = null;
        ctx.render();
      },
      ctx.editing ? null : "edit",
      ctx.editing ? "primary" : "",
    ),
  );
  const list = el("ol", "timeline");
  const meter = progress(day.items, 4);
  const column = el(
    "section",
    "panel",
    el(
      "div",
      "line",
      el("h2", "", day.title),
      ctx.editing ? button("Tag umbenennen", () => editDay(ctx, day), "edit", "icon") : null,
    ),
    meta,
    meter.node,
    actions,
    day.items.length ? list : el("p", "muted empty", "Noch keine Stopps an diesem Tag."),
    button("Stopp hinzufügen", () => editStop(ctx), "plus", "add"),
  );
  const row = (index) => document.getElementById(`stop-${index}`);
  const show = (index) =>
    row(index)?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
  const choose = (index) => {
    const top = row(index).getBoundingClientRect().top;
    ctx.selected = ctx.selected === index ? null : index;
    ctx.render();
    // Another map closing above must not move the tapped stop away from the finger.
    scrollBy(0, row(index).getBoundingClientRect().top - top);
    if (ctx.selected === index) show(index);
  };
  const painted = () => meter.update(ctx.data.days[ctx.day].items);
  const today = live?.index === ctx.day ? live : null;
  day.items.forEach((item, index) => {
    const entry = stop(ctx, item, index, today, choose, painted);
    list.append(entry);
    if (mobile.matches && !ctx.editing && ctx.selected === index && item[2])
      entry.append(mapPanel(day, index, ctx.offline));
  });
  main.append(
    el("div", "columns plan", column, mobile.matches ? null : mapPanel(day, ctx.selected, ctx.offline)),
  );
  let start;
  column.ontouchstart = (event) => {
    const touch = event.touches[0];
    // Leave the screen edges to the browser's own back gesture.
    const edge = touch.clientX < 24 || touch.clientX > innerWidth - 24;
    start = edge || event.target.closest(".map-panel") || event.touches.length !== 1 ? null : touch;
  };
  column.ontouchend = (event) => {
    if (ctx.editing || !start) return;
    const dx = event.changedTouches[0].clientX - start.clientX;
    const dy = event.changedTouches[0].clientY - start.clientY;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 60) ctx.showDay(ctx.day + Math.sign(-dx));
  };
  mobile.addEventListener("change", ctx.render);
  return {
    mounted() {
      const tab = tabs.children[ctx.day];
      tabs.scrollLeft = tab.offsetLeft + (tab.offsetWidth - tabs.clientWidth) / 2;
      if (ctx.reveal == null) return;
      row(ctx.reveal)?.classList.add("flash");
      show(ctx.reveal);
      ctx.reveal = null;
    },
    // Called every minute. Rebuild only when another stop is due, so an open map is left alone.
    refresh() {
      const next = locate(days, localTime(ctx.now()));
      if (ctx.editing || (!live && !next)) return;
      if (["index", "current", "next"].some((key) => live?.[key] !== next?.[key])) return ctx.render();
      const badge = list.querySelector(".upcoming");
      if (badge) badge.textContent = duration(next.remaining);
    },
    dispose() {
      mobile.removeEventListener("change", ctx.render);
    },
  };
}
