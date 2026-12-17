import { BACK, LAND, NY } from "./data.js";
import { localTime, locate, normalize } from "./model.js";
import { conflict } from "./trip-sync.js";
import { $, button, copyId, el, icon, toast } from "./ui.js";
import { plan } from "./plan.js";
import { expenses, packing, info, settings } from "./sections.js";

const pages = {
  plan: ["Reiseplan", plan],
  money: ["Kasse", expenses],
  pack: ["Packliste", packing],
  info: ["Infos", info],
  settings: ["Zugang", settings],
};

function countdown(now) {
  if (now >= NY) return now < BACK ? "Head uut aastat!" : "Schön war’s";
  const target = now < LAND ? LAND : NY;
  const left = Math.floor((target - now) / 1000);
  const time = [Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
  const days = Math.floor(left / 86400);
  return `${days ? `${days} ${days === 1 ? "Tag" : "Tage"} · ` : ""}${time} ${target === LAND ? "bis Tallinn" : "bis 2027"}`;
}

function fireworks() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const layer = el("div", "fireworks");
  $("app").append(layer);
  for (let burst = 0; burst < 7; burst++) {
    const x = 10 + Math.random() * 80;
    const y = 10 + Math.random() * 48;
    for (let n = 0; n < 32; n++) {
      const particle = el("i");
      particle.style.left = `${x}%`;
      particle.style.top = `${y}%`;
      layer.append(particle);
      const angle = (Math.PI * n) / 16;
      const radius = 45 + Math.random() * 100;
      const dx = Math.cos(angle) * radius,
        dy = Math.sin(angle) * radius;
      particle.animate(
        [
          { opacity: 1, transform: "translate(0,0)" },
          { opacity: 0.95, transform: `translate(${dx}px,${dy}px)`, offset: 0.45 },
          { opacity: 0, transform: `translate(${dx * 1.1}px,${dy * 1.1 + 50}px)` },
        ],
        { duration: 1500, delay: burst * 430, easing: "ease-out" },
      );
    }
  }
  setTimeout(() => layer.remove(), 4300);
}

export function mount({ session, id, created, legacyAvailable, logout, fail }) {
  const root = $("app");
  const main = el("main", "content");
  const navigation = el("nav", "navigation");
  navigation.ariaLabel = "Hauptmenü";
  const status = el("span", "status", "Synchronisiert");
  status.role = "status";
  const timer = button("Feuerwerk anzeigen", fireworks, null, "countdown");
  const banner = el(
    "section",
    "banner",
    el("p", "eyebrow", "Silvester 26/27"),
    el("h1", "", "Tallinn & Helsinki"),
    timer,
  );
  const header = el("header", "top", el("div", "brand", icon("compass"), "Nordreise"), navigation, status);
  root.append(header, banner, main);

  const simulation = new URLSearchParams(location.search).get("now");
  const offset = Date.parse(`${simulation}+02:00`) - Date.now();
  const now = () => new Date(Date.now() + (Number.isFinite(offset) ? offset : 0));
  const hash = session.data.days.findIndex((day) => `#${day.id}` === location.hash);
  const initialDay = hash >= 0 ? hash : (locate(session.data.days, localTime(now()))?.index ?? 0);
  let page = "plan",
    saving = false,
    disposed = false,
    fired = false;
  let cleanup;
  let minute = localTime(now()).minute;
  const ctx = {
    id,
    data: session.data,
    day: initialDay,
    revision: session.revision,
    payer: 0,
    selected: null,
    editing: false,
    legacyAvailable,
    render,
    showDay,
    save,
    change,
    logout,
    now,
  };
  try {
    const payer = Number(localStorage.getItem("trip-me"));
    if (ctx.data.people[payer]) ctx.payer = payer;
  } catch {
    /* optional */
  }

  function render() {
    if (disposed) return;
    cleanup?.();
    main.replaceChildren();
    cleanup = pages[page][1](ctx, main);
  }
  function showDay(index) {
    if (!ctx.data.days[index]) return;
    ctx.day = index;
    ctx.selected = null;
    history.replaceState(null, "", `#${ctx.data.days[index].id}`);
    render();
    if (scrollY > main.offsetTop) main.scrollIntoView();
  }
  function visit(name) {
    page = name;
    ctx.selected = null;
    ctx.editing = false;
    for (const tab of navigation.children) tab.ariaCurrent = tab.dataset.page === page ? "page" : null;
    render();
    scrollTo(0, 0);
  }
  function receive(data) {
    if (disposed) return;
    ctx.data = data;
    ctx.revision = session.revision;
    if (!data.people[ctx.payer]) ctx.payer = 0;
    ctx.selected = null;
    render();
  }
  async function save(apply, revision = ctx.revision) {
    if (disposed || saving || revision !== ctx.revision) throw new Error(conflict);
    const draft = structuredClone(ctx.data);
    apply(draft);
    const data = normalize(draft);
    saving = true;
    status.textContent = "Speichert …";
    root.inert = true;
    try {
      if (await session.save(data, revision)) receive(data);
      if (!disposed && !matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate?.(10);
    } catch (error) {
      if (error.code && error.code !== "aborted") fail(error);
      throw new Error(error.code === "aborted" ? conflict : error.message);
    } finally {
      saving = false;
      if (!disposed) root.inert = false;
      status.textContent = "Synchronisiert";
    }
  }
  async function change(apply) {
    try {
      await save(apply);
    } catch (error) {
      if (!disposed) toast(error.message);
    }
  }
  function tick() {
    const date = now();
    timer.textContent = countdown(date);
    timer.ariaLabel = `${timer.textContent} · Feuerwerk anzeigen`;
    if (!fired && date >= NY && date - NY < 120000) {
      fired = true;
      fireworks();
    }
    const next = localTime(date).minute;
    if (next !== minute && page === "plan" && !ctx.editing && locate(ctx.data.days, localTime(date)))
      render();
    minute = next;
  }

  for (const [key, [label]] of Object.entries(pages)) {
    const tab = button(label, () => visit(key), key);
    tab.dataset.page = key;
    navigation.append(tab);
  }
  if (created) {
    const invitation = el(
      "div",
      "invite",
      el("div", "grow", el("strong", "", "Sichere deine Trip-ID"), el("p", "", id)),
      button("Kopieren", () => copyId(id), "copy"),
      button("Schließen", () => invitation.remove(), "close", "icon"),
    );
    main.before(invitation);
  }
  visit("plan");
  tick();
  const interval = setInterval(tick, 1000);
  return {
    receive,
    dispose() {
      disposed = true;
      clearInterval(interval);
      cleanup?.();
      root.inert = false;
    },
  };
}
