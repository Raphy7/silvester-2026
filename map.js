import { CITY } from "./data.js";
import { el } from "./ui.js";

// Approximate orientation points, not routing waypoints. Free-form searches
// stay on the device until the traveller explicitly opens a directions link.
const locations = new Map([
  ["Tallinn Airport", [24.798, 59.416]],
  ["Vabaduse väljak, Tallinn", [24.744, 59.434]],
  ["Kiek in de Kök, Tallinn", [24.7415, 59.4347]],
  ["Kohtuotsa viewing platform, Tallinn", [24.7422, 59.4377]],
  ["Alexander Nevsky Cathedral, Tallinn", [24.7394, 59.4358]],
  ["Raekoja plats, Tallinn", [24.7453, 59.4374]],
  ["Rataskaevu 16, Tallinn", [24.7425, 59.437]],
  ["Whisper Sister, Tallinn", [24.748, 59.433]],
  ["Viru Gate, Tallinn", [24.7497, 59.4366]],
  ["Fat Margaret, Tallinn", [24.7498, 59.4425]],
  ["Telliskivi Creative City, Tallinn", [24.7296, 59.4397]],
  ["Kalamaja, Tallinn", [24.731, 59.447]],
  ["Balti Jaama Turg, Tallinn", [24.735, 59.441]],
  ["Noblessner, Tallinn", [24.727, 59.451]],
  ["Tallinn D-Terminal", [24.766, 59.442]],
  ["West Terminal 2, Helsinki", [24.915, 60.15]],
  ["Kauppatori, Helsinki", [24.952, 60.168]],
  ["Esplanadi Park, Helsinki", [24.947, 60.1675]],
  ["Senate Square, Helsinki", [24.952, 60.1695]],
  ["Helsinki Cathedral", [24.952, 60.1704]],
  ["Oodi Helsinki Central Library", [24.938, 60.174]],
  ["Punavuori, Helsinki", [24.936, 60.161]],
  ["Suomenlinna", [24.987, 60.145]],
  ["Helsinki City Centre", [24.94, 60.169]],
  ["Löyly, Helsinki", [24.924, 60.152]],
  ["Helsinki Airport", [24.963, 60.317]],
]);

export function mapPanel(day, selected, choose) {
  const container = el("div", "map");
  const message = el("p", "muted", "Karte wird geladen …");
  const panel = el("aside", "map-panel", container, message);
  let map;
  const points = new Map();
  day.items.forEach((item, index) => {
    if (locations.has(item[2]) && !points.has(item[2])) points.set(item[2], index);
  });
  const focus = day.items[selected]?.[2];
  async function init() {
    const {
      Map: MapLibre,
      Marker,
      NavigationControl,
      LngLatBounds,
    } = await import("./vendor/maplibre-gl.mjs");
    if (!container.isConnected) return;
    map = new MapLibre({
      container,
      center: [...CITY[day.c]].reverse(),
      zoom: 12,
      scrollZoom: false,
      style: {
        version: 8,
        sources: {
          streets: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            maxzoom: 19,
            attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          },
        },
        layers: [
          {
            id: "streets",
            source: "streets",
            type: "raster",
            paint: { "raster-saturation": -0.55, "raster-contrast": -0.07 },
          },
        ],
      },
    });
    map.addControl(new NavigationControl({ showCompass: false }));
    const bounds = new LngLatBounds();
    for (const name of points.keys()) bounds.extend(locations.get(name));
    if (locations.has(focus)) map.jumpTo({ center: locations.get(focus), zoom: 15 });
    else if (points.size) map.fitBounds(bounds, { padding: 56, maxZoom: 14, duration: 0 });
    const markers = [];
    function drawStops() {
      markers.splice(0).forEach((marker) => marker.remove());
      const groups = [];
      for (const [name, index] of points) {
        const coords = locations.get(name);
        const pixel = map.project(coords);
        const nearby = groups.find((group) => group.pixel.dist(pixel) < 36);
        if (nearby) nearby.names.push(name);
        else groups.push({ pixel, coords, index, names: [name] });
      }
      for (const { coords, index, names } of groups) {
        const group = names.length > 1;
        const marker = el(
          "button",
          `marker${names.includes(focus) ? " selected" : ""}`,
          group ? `+${names.length}` : String(index + 1),
        );
        marker.title = group ? `${names.length} Orte vergrößern` : names[0];
        marker.ariaLabel = marker.title;
        marker.onclick = () => {
          if (group) map.easeTo({ center: coords, zoom: map.getZoom() + 2 });
          else choose(index);
        };
        markers.push(new Marker({ element: marker }).setLngLat(coords).addTo(map));
      }
    }
    drawStops();
    map.on("zoomend", drawStops);
    message.textContent =
      focus && !locations.has(focus) ? "Genauer Ort über Google Maps" : "Übersicht · Orte zur Orientierung";
    map.on("error", unavailable);
  }
  function unavailable() {
    message.textContent = "Karte nicht verfügbar. Die Routenlinks funktionieren weiterhin.";
  }
  const observer = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) {
      observer.disconnect();
      init().catch(unavailable);
    }
  });
  observer.observe(container);
  return {
    panel,
    dispose() {
      observer.disconnect();
      map?.remove();
    },
  };
}
