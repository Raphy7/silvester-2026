import { el, icon, link } from "./ui.js";

function embedUrl(query, zoom) {
  return `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=${zoom}&output=embed`;
}

function searchUrl(query) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function mapFrame(query, zoom) {
  const frame = el("iframe", "map");
  frame.src = embedUrl(query, zoom);
  frame.title = `Google Maps: ${query}`;
  frame.loading = "lazy";
  frame.referrerPolicy = "no-referrer-when-downgrade";
  frame.allowFullscreen = true;
  return frame;
}

export function mapPanel(day, selected, offline) {
  const focus = day.items[selected]?.[2];
  const query = focus || day.city;
  const label = el("p", "muted grow", query);
  const open = link("In Maps öffnen", searchUrl(query));
  open.className = "link";
  return el(
    "aside",
    "map-panel",
    // An open map is kept when the connection drops. A new one could not load.
    offline
      ? el("div", "map map-offline", "Die Karte erscheint, sobald du wieder Netz hast.")
      : mapFrame(query, focus ? 16 : 13),
    el("div", "map-caption", icon("pin"), label, open),
  );
}

// Shows while typing which place Google Maps finds for the text.
export function mapPreview(input) {
  const node = el("div", "map-preview");
  let shown = "";
  let timer;
  const update = () => {
    const query = input.value.trim();
    if (query === shown) return;
    shown = query;
    node.hidden = query.length < 3;
    // A fresh frame keeps the lookups out of the browser history.
    node.replaceChildren(...(node.hidden ? [] : [mapFrame(query, 15)]));
  };
  node.hidden = true;
  update();
  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(update, 700);
  });
  input.addEventListener("change", update);
  return node;
}
