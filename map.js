import { el, icon, link } from "./ui.js";

function embedUrl(query, zoom) {
  return `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=${zoom}&output=embed`;
}

function searchUrl(query) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function mapPanel(day, selected) {
  const focus = day.items[selected]?.[2];
  const query = focus || day.city;
  const zoom = focus ? 16 : 13;

  const frame = el("iframe", "map");
  frame.src = embedUrl(query, zoom);
  frame.title = `Google Maps: ${query}`;
  frame.loading = "lazy";
  frame.referrerPolicy = "no-referrer-when-downgrade";
  frame.allowFullscreen = true;

  const label = el("p", "muted grow", query);
  const open = link("In Maps öffnen", searchUrl(query));
  open.className = "link";

  const panel = el("aside", "map-panel", frame, el("div", "map-caption", icon("pin"), label, open));

  return {
    panel,
    dispose() {},
  };
}
