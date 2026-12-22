import { BACK, LAND, NY } from "./data.js";
import { localTime, locate, normalize, sameStop } from "./model.js";
import { conflict, unconfirmed } from "./trip-sync.js";
import { $, button, copyId, el, icon, reducedMotion, toast } from "./ui.js";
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
  if (reducedMotion()) return;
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
  const notice = el("p", "offline-notice");
  root.append(header, banner, main, notice);

  const simulation = new URLSearchParams(location.search).get("now");
  const offset = Date.parse(`${simulation}+02:00`) - Date.now();
  const now = () => new Date(Date.now() + (Number.isFinite(offset) ? offset : 0));
  const hash = session.data.days.findIndex((day) => `#${day.id}` === location.hash);
  const initialDay = hash >= 0 ? hash : (locate(session.data.days, localTime(now()))?.index ?? 0);
  let page,
    disposed = false,
    fired = false;
  let view;
  let minute = localTime(now()).minute;
  const positions = {};
  // `confirmed` is the cloud state. `pending` holds local operations still on their way there.
  let confirmed = session.data;
  let pending = [];
  let inFlight;
  let queue = Promise.resolve();
  let writes = 0;
  const ctx = {
    id,
    data: session.data,
    day: initialDay,
    version: 0,
    payer: 0,
    selected: null,
    editing: false,
    legacyAvailable,
    offline: false,
    blocked,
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

  // Build the page off-screen and swap it in one step, so the document never collapses and scrolls up.
  function render() {
    if (disposed) return;
    const top = scrollY;
    const active = document.activeElement;
    const label = main.contains(active) ? active.ariaLabel : null;
    const twins = () => [...main.querySelectorAll("[aria-label]")].filter((node) => node.ariaLabel === label);
    const focused = label ? twins().indexOf(active) : -1;
    view?.dispose?.();
    const content = document.createDocumentFragment();
    view = pages[page][1](ctx, content);
    main.replaceChildren(content);
    if (focused >= 0) twins()[focused]?.focus({ preventScroll: true });
    if (scrollY !== top) scrollTo(0, top);
    view?.mounted?.();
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
    if (name === page) {
      scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" });
      return;
    }
    if (page) positions[page] = scrollY;
    page = name;
    root.dataset.page = name;
    ctx.editing = false;
    for (const tab of navigation.children) tab.ariaCurrent = tab.dataset.page === page ? "page" : null;
    render();
    scrollTo(0, positions[name] ?? 0);
  }

  // Derive the visible state and keep the opened stop open even if its position changed.
  function adopt() {
    const selected = ctx.data.days[ctx.day].items[ctx.selected];
    let data = confirmed;
    for (const apply of pending) {
      try {
        const draft = structuredClone(data);
        apply(draft);
        data = normalize(draft);
      } catch {
        /* The queued save reports this problem. */
      }
    }
    ctx.data = data;
    if (!data.people[ctx.payer]) ctx.payer = 0;
    const index = selected ? data.days[ctx.day].items.findIndex((item) => sameStop(item, selected)) : -1;
    ctx.selected = index < 0 ? null : index;
  }
  function receive(data) {
    // The listener can deliver our own write before the save resolves.
    if (disposed || JSON.stringify(data) === inFlight) return;
    confirmed = data;
    ctx.version++;
    adopt();
    render();
  }
  // Without a connection the trip is read-only. Nothing is queued for later, so an old change can
  // never overwrite a newer one. The device and Firestore both have to report a connection.
  let reachable = true;
  function connection(online = reachable) {
    if (disposed) return;
    reachable = online;
    const offline = !online || !navigator.onLine;
    if (offline === ctx.offline) return;
    ctx.offline = offline;
    root.toggleAttribute("data-offline", offline);
    const time = new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    notice.textContent = offline ? `Offline · nur lesen · Stand ${time}` : "";
    showStatus();
    if (!offline && main.querySelector(".map-offline")) render();
  }
  function showStatus() {
    status.textContent = ctx.offline ? "Offline" : writes ? "Speichert …" : "Synchronisiert";
  }
  function blocked() {
    if (ctx.offline) toast("Kein Netz. Änderungen sind möglich, sobald du wieder online bist.");
    return ctx.offline;
  }
  const network = () => connection();
  addEventListener("online", network);
  addEventListener("offline", network);
  function commit(apply, version) {
    const run = queue.then(async () => {
      if (ctx.offline)
        throw new Error("Kein Netz. Deine Eingaben bleiben hier stehen, bis du wieder online bist.");
      if (disposed || (version != null && version !== ctx.version)) throw new Error(conflict);
      const before = confirmed;
      const draft = structuredClone(confirmed);
      apply(draft);
      const data = normalize(draft);
      inFlight = JSON.stringify(data);
      try {
        await session.save(data, session.revision);
        // Keep a newer state that arrived from another device in the meantime.
        if (confirmed === before) confirmed = data;
      } catch (error) {
        // Only a refused access ends the session. Everything else can be tried again.
        if (error.code === "permission-denied" || error.code === "unauthenticated") fail(error);
        if (error.code === "aborted") throw new Error(conflict);
        throw new Error(error.code ? unconfirmed : error.message);
      } finally {
        inFlight = null;
        pending = pending.filter((entry) => entry !== apply);
      }
    });
    writes++;
    showStatus();
    queue = run
      .catch(() => {})
      .then(() => {
        writes--;
        showStatus();
      });
    return run;
  }
  // Dialogs wait for the server and reject drafts that are based on an outdated state.
  async function save(apply, version, saved) {
    await commit(apply, version);
    if (disposed) return;
    adopt();
    saved?.();
    render();
  }
  // Small actions show up at once and are rolled back if the server rejects them. They have to find
  // their entry by content, because other changes can be saved first.
  async function change(apply, painted = false) {
    pending.push(apply);
    adopt();
    if (!painted) render();
    if (!reducedMotion()) navigator.vibrate?.(10);
    try {
      await commit(apply);
      if (!disposed) adopt();
    } catch (error) {
      pending = pending.filter((entry) => entry !== apply);
      if (disposed) return;
      ctx.version++;
      adopt();
      render();
      toast(error.message);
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
    if (next !== minute) view?.refresh?.();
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
    connection,
    dispose() {
      disposed = true;
      removeEventListener("online", network);
      removeEventListener("offline", network);
      root.removeAttribute("data-offline");
      clearInterval(interval);
      view?.dispose?.();
    },
  };
}
