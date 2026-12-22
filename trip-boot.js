import { connect } from "./trip-sync.js";
import { tripIdPattern } from "./model.js";
import { $, icon, copyId } from "./ui.js";

const trip = $("trip");
const password = $("password");
const confirmation = $("confirmation");
let creating = false;
let active;
let dispose;
let attempt = 0;

function previousId() {
  try {
    const id = JSON.parse(localStorage.getItem("trip-sync"))?.tripId;
    return tripIdPattern.test(id) ? id : "";
  } catch {
    return "";
  }
}

// Only offer an old on-device copy in the trip it originally belonged to.
// A local-only plan must be explicitly exported/imported if no trip was paired.
function legacyId() {
  try {
    if (!localStorage.getItem("trip-v2") && !localStorage.getItem("plan")) return null;
    if (localStorage.getItem("trip-legacy-owner") === null) {
      localStorage.setItem("trip-legacy-owner", previousId());
    }
    return localStorage.getItem("trip-legacy-owner");
  } catch {
    return null;
  }
}

function theme(dark) {
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]').content = dark ? "#0d2031" : "#faf9f6";
  $("theme").replaceChildren(icon(dark ? "sun" : "moon"));
  $("theme").ariaLabel = dark ? "Helle Darstellung" : "Dunkle Darstellung";
}

function reveal(show) {
  password.type = show ? "text" : "password";
  $("reveal").replaceChildren(icon(show ? "hide" : "eye"));
  $("reveal").ariaLabel = show ? "Passphrase verbergen" : "Passphrase anzeigen";
}

function busy(pending) {
  for (const control of $("login").elements) control.disabled = pending;
  confirmation.disabled = pending || !creating;
  $("submit").replaceChildren(
    pending ? "Verbinde …" : creating ? "Reise erstellen" : "Anmelden",
    icon("arrow"),
  );
}

function mode(create, id = previousId()) {
  creating = create;
  trip.value = create ? crypto.randomUUID() : id;
  trip.readOnly = create;
  $("copy").hidden = !create;
  password.value = "";
  $("repeat").hidden = !create;
  confirmation.value = "";
  confirmation.required = create;
  password.autocomplete = create ? "new-password" : "current-password";
  password.minLength = create ? 12 : 6;
  password.placeholder = create ? "Mindestens 12 Zeichen" : "Deine Passphrase";
  $("welcome").textContent = create ? "Reise erstellen" : "Willkommen zurück";
  $("intro").textContent = create
    ? "Sichere die neue Trip-ID und wähle eine gemeinsame Passphrase. Beides brauchst du für jede Anmeldung."
    : "Melde dich an, um eure gemeinsame Reise zu öffnen.";
  $("question").textContent = create ? "Schon eine Trip-ID?" : "Noch keine Trip-ID?";
  $("mode").textContent = create ? "Zur Anmeldung" : "Reise erstellen";
  $("issue").textContent = "";
  reveal(false);
  busy(false);
}

function message(error) {
  if (error.code === "permission-denied")
    return "Cloud-Zugriff verweigert. Bitte prüfe die Firestore-Regeln.";
  if (error.code || error instanceof TypeError || error instanceof SyntaxError) {
    return "Verbindung zur Cloud fehlgeschlagen. Prüfe dein Netz und versuche es erneut.";
  }
  return error.message || "Anmeldung fehlgeschlagen.";
}

function lock(reason = "") {
  attempt++;
  active?.close();
  active = null;
  dispose?.();
  dispose = null;
  $("app").hidden = true;
  $("app").replaceChildren();
  $("dialog").close();
  $("dialog").oncancel = null;
  $("dialog").onclose = null;
  $("dialog").replaceChildren();
  $("toast").textContent = "";
  $("gate").hidden = false;
  mode(false);
  $("issue").textContent = reason;
  scrollTo(0, 0);
}

async function submit(event) {
  event.preventDefault();
  const id = trip.value.trim().toLowerCase();
  if (!tripIdPattern.test(id)) {
    $("issue").textContent = "Bitte gib die vollständige Trip-ID ein.";
    trip.focus();
    return;
  }
  if (creating && password.value !== confirmation.value) {
    $("issue").textContent = "Die Passphrasen stimmen nicht überein.";
    confirmation.focus();
    return;
  }
  if (!navigator.onLine) {
    $("issue").textContent = "Für die Anmeldung benötigst du eine Internetverbindung.";
    return;
  }
  const token = ++attempt;
  const credentials = { id, passphrase: password.value, create: creating };
  reveal(false);
  busy(true);
  $("issue").textContent = "";
  try {
    const [{ openStore }, { mount }] = await Promise.all([import("./firebase-store.js"), import("./app.js")]);
    const store = await openStore();
    if (token !== attempt) return;
    const session = await connect(store, credentials);
    credentials.passphrase = "";
    if (token !== attempt) {
      session.close();
      return;
    }
    active = session;
    password.value = "";
    confirmation.value = "";
    const legacyAvailable = legacyId() === id;
    try {
      localStorage.setItem("trip-sync", JSON.stringify({ tripId: id }));
    } catch {
      /* optional */
    }
    $("gate").hidden = true;
    $("app").hidden = false;
    const fail = (error) => {
      if (token === attempt) lock(message(error));
    };
    const view = mount({ session, id, created: creating, legacyAvailable, logout: () => lock(), fail });
    dispose = view.dispose;
    session.watch(view.receive, fail, view.connection);
  } catch (error) {
    if (token !== attempt) return;
    if (active) return lock(message(error));
    busy(false);
    $("issue").textContent = message(error);
    password.focus();
  }
}

document.querySelectorAll("[data-icon]").forEach((node) => node.append(icon(node.dataset.icon)));
$("copy").append(icon("copy"));
$("copy").onclick = () => copyId(trip.value);
$("reveal").onclick = () => reveal(password.type === "password");
$("mode").onclick = () => {
  mode(!creating);
  (trip.value ? password : trip).focus();
};
$("login").onsubmit = submit;
theme(false);
try {
  theme(localStorage.getItem("trip-theme") === "dark");
  sessionStorage.removeItem("trip-sync-pass");
  localStorage.removeItem("trip-local-at");
} catch {
  /* Storage is optional. */
}
$("theme").onclick = () => {
  theme(document.documentElement.dataset.theme !== "dark");
  try {
    localStorage.setItem("trip-theme", document.documentElement.dataset.theme);
  } catch {
    /* optional */
  }
};
mode(false);
// iOS lays the keyboard over the page. Dialogs use the part that remains visible.
function measure() {
  const { style } = document.documentElement;
  style.setProperty("--view-height", `${visualViewport.height}px`);
  style.setProperty("--view-top", `${visualViewport.offsetTop}px`);
}
if (window.visualViewport) {
  visualViewport.addEventListener("resize", () => {
    measure();
    const field = document.activeElement;
    if (field?.matches("dialog :is(input, textarea)")) field.scrollIntoView({ block: "nearest" });
  });
  visualViewport.addEventListener("scroll", measure);
  measure();
}
// An open trip stays readable without a connection. Only a pending login is cancelled.
addEventListener("offline", () => {
  if (!active && $("submit").disabled) lock("Kein Netz. Melde dich wieder an, sobald du online bist.");
});
addEventListener("pagehide", () => lock());
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
