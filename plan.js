import { CITY, SUN } from "./data.js";
import { localTime, locate, minutes } from "./model.js";
import { el, button, link, note, icon } from "./ui.js";
import { check, edit, field, progress, remove } from "./editor.js";
import { mapPanel } from "./map.js";

const mobile = matchMedia("(max-width: 840px)");
const weather = new Map();
const dateFormat = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "short" });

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
  const item = ctx.data.days[day].items[index] ?? ["", "", "", "", false];
  const time = field("Zeit", item[0], { optional: true, limit: 48, placeholder: "z. B. 13:00–14:30" });
  const name = field("Titel", item[1]);
  const place = field("Ort für Google Maps", item[2], { optional: true, limit: 512 });
  const details = field("Notiz oder Link", item[3], { multiline: true, optional: true, limit: 4096 });
  edit(
    ctx,
    index == null ? "Neuer Stopp" : "Stopp bearbeiten",
    [time.node, name.node, place.node, details.node],
    (draft) => {
      if (!name.value) throw new Error("Bitte gib einen Titel ein.");
      const items = draft.days[day].items;
      items[index ?? items.length] = [time.value, name.value, place.value, details.value, item[4]];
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

function stop(ctx, item, index, live, choose) {
  const [time, title, place, details, done] = item;
  const current = live?.current === index;
  const row = el("li", `stop${done ? " done" : ""}${current ? " current" : ""}`);
  row.id = `stop-${index}`;
  const heading = el("div", "line", el("span", "time", time || "Offen"));
  if (current) heading.append(el("span", "badge", "Jetzt"));
  if (live?.next === index) heading.append(el("span", "badge", `in ${live.remaining} Min.`));
  const body = el("div", "grow", heading);
  const open = ctx.selected === index;
  if (place && !ctx.editing) {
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
        link("Google Maps", `https://www.google.com/maps/search/?api=1&query=${query}`, "pin"),
      ),
    );
  }
  if (ctx.editing) {
    const move = (delta) =>
      ctx.change((draft) => {
        const items = draft.days[ctx.day].items;
        const target = index + delta;
        [items[index], items[target]] = [items[target], items[index]];
      });
    const controls = el(
      "div",
      "actions",
      button("Bearbeiten", () => editStop(ctx, index), "edit"),
      index > 0 ? button("Nach oben", () => move(-1), "up", "icon") : null,
      index < ctx.data.days[ctx.day].items.length - 1
        ? button("Nach unten", () => move(1), "down", "icon")
        : null,
      button(
        "Löschen",
        () => remove(ctx, title, (draft) => draft.days[ctx.day].items.splice(index, 1)),
        "trash",
        "icon danger",
      ),
    );
    body.append(controls);
  }
  row.append(
    el("span", "number", String(index + 1)),
    body,
    check(ctx, `${title} erledigt`, done, (draft, value) => {
      draft.days[ctx.day].items[index][4] = value;
    }),
  );
  return row;
}

export function plan(ctx, main) {
  const { days } = ctx.data;
  const day = days[ctx.day];
  const live = locate(days, localTime(ctx.now()));
  const tabs = el("nav", "days");
  tabs.ariaLabel = "Reisetage";
  days.forEach((entry, index) => {
    const tab = button(dateFormat.format(new Date(`${entry.date}T12:00:00`)), () => ctx.showDay(index));
    tab.append(el("small", "", entry.c === "ee" ? "Tallinn" : "Helsinki"));
    if (index === ctx.day) tab.ariaCurrent = "date";
    if (index === live?.index) tab.classList.add("today");
    tabs.append(tab);
  });
  main.append(tabs);
  const selected = tabs.children[ctx.day];
  tabs.scrollLeft = selected.offsetLeft + (selected.offsetWidth - tabs.clientWidth) / 2;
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
  const actions = el("div", "actions");
  if (ctx.editing) {
    actions.append(
      button("Stopp", () => editStop(ctx), "plus"),
      button("Nach Zeit sortieren", () =>
        ctx.change((draft) => {
          draft.days[ctx.day].items.sort((a, b) => (minutes(a[0]) ?? Infinity) - (minutes(b[0]) ?? Infinity));
        }),
      ),
    );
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
    progress(day.items, 4),
    actions,
    list,
  );
  const choose = (index) => {
    ctx.selected = ctx.selected === index ? null : index;
    ctx.render();
    document.getElementById(`stop-${index}`)?.scrollIntoView({ block: "nearest" });
  };
  const map = mapPanel(day, ctx.selected, choose);
  day.items.forEach((item, index) => {
    const row = stop(ctx, item, index, live?.index === ctx.day ? live : null, choose);
    list.append(row);
    if (mobile.matches && ctx.selected === index) row.append(map.panel);
  });
  main.append(el("div", "columns plan", column, mobile.matches ? null : map.panel));
  let start;
  column.ontouchstart = (event) => {
    start = event.target.closest(".map-panel") || event.touches.length !== 1 ? null : event.touches[0];
  };
  column.ontouchend = (event) => {
    if (ctx.editing || !start) return;
    const dx = event.changedTouches[0].clientX - start.clientX;
    const dy = event.changedTouches[0].clientY - start.clientY;
    if (Math.abs(dx) > 70 && Math.abs(dy) < 60) ctx.showDay(ctx.day + Math.sign(-dx));
  };
  mobile.addEventListener("change", ctx.render);
  return () => {
    map.dispose();
    mobile.removeEventListener("change", ctx.render);
  };
}
