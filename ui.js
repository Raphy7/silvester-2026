const paths = {
  compass:
    "M12 1l1.8 9.2L23 12l-9.2 1.8L12 23l-1.8-9.2L1 12l9.2-1.8Z M10 4a8 8 0 0 0-6 6m0 4a8 8 0 0 0 6 6m4 0a8 8 0 0 0 6-6m0-4a8 8 0 0 0-6-6",
  lock: "M7 10V7a5 5 0 0 1 10 0v3M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM12 14v3",
  shield: "M12 2c3 2 6 3 8 3v6c0 5-3 8-8 11-5-3-8-6-8-11V5c2 0 5-1 8-3Zm-3 10 2 2 4-5",
  ticket: "M3 5h18v5a2 2 0 1 0 0 4v5H3v-5a2 2 0 1 0 0-4Zm12 0v2m0 4v2m0 4v2",
  eye: "M2 12q10-16 20 0-10 16-20 0Zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  hide: "M3 3l18 18M9 5q7-2 13 7l-3 4M6 7l-4 5q5 9 13 7",
  arrow: "M3 12h17m-6-6 6 6-6 6",
  moon: "M20.9 13.4A9.2 9.2 0 0 1 10.6 3 9.1 9.1 0 1 0 20.9 13.4Z",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2",
  copy: "M8 8h13v13H8zM4 16H3V3h13v1",
  plan: "M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M7 14h2m4 0h2m-8 3h2",
  money: "M20 8H5a2 2 0 1 1 0-4h13v4M3 6v12a2 2 0 0 0 2 2h15V8m1 4h-5a2 2 0 0 0 0 4h5z",
  pack: "M9 5V2h6v3M4 12a8 8 0 0 1 16 0v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2ZM8 22v-8h8v8m-6-12h4",
  info: "M12 6Q7 3 2 5v15q5-2 10 1 5-3 10-1V5q-5-2-10 1v15",
  settings: "M3 6h3m4 0h11M3 18h11m4 0h3M10 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0m8 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  edit: "M4 16 17 3l4 4L8 20l-5 1Zm10-10 4 4",
  pin: "M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  route: "M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16",
  clock: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0",
  plus: "M5 12h14M12 5v14",
  close: "M6 6l12 12M18 6 6 18",
  up: "M5 15l7-7 7 7",
  down: "M5 9l7 7 7-7",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15m-9 5v6m4-6v6",
  logout: "M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5",
};

export const $ = (id) => document.getElementById(id);
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "glyph");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}

// Children, including all imported and remote strings, are text nodes or real elements.
export function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter((child) => child != null));
  return node;
}

export function button(label, action, symbol, className = "") {
  const node = el("button", className, symbol && icon(symbol));
  node.type = "button";
  node.onclick = action;
  node.title = label;
  node.setAttribute("aria-label", label);
  if (!className.split(" ").includes("icon")) node.append(label);
  return node;
}

export function link(label, href, symbol) {
  const node = el("a", symbol ? "button" : "", symbol && icon(symbol), label);
  node.href = href;
  node.target = "_blank";
  node.rel = "noopener noreferrer";
  return node;
}

export function note(text) {
  const node = el("p", "note");
  for (const part of text.split(/(https?:\/\/[^\s<>"]+)/gi)) {
    node.append(/^https?:\/\//i.test(part) && URL.canParse(part) ? link(part, part) : part);
  }
  return node;
}

let toastTimer;
export function toast(message) {
  clearTimeout(toastTimer);
  $("toast").textContent = message;
  toastTimer = setTimeout(() => {
    $("toast").textContent = "";
  }, 3500);
}

export async function copyId(id) {
  try {
    await navigator.clipboard.writeText(id);
    toast("Trip-ID kopiert");
  } catch {
    prompt("Trip-ID kopieren:", id);
  }
}
