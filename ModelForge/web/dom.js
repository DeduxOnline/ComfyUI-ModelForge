// Shared helpers of the ModelForge frontend extensions: building elements, adding a stylesheet once, and starting async steps in the background.
export function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, key === "href" || key === "src" ? safeURL(value) : value);
  }
  for (const child of children) node.append(child instanceof Node ? child : document.createTextNode(String(child ?? "")));
  return node;
}
// The drawings of the windows and menus, by name: 24 × 24 lines in the text's own color, so they fit any palette. favorite: the star, filled.
const ICONS = {
  close: "M6 6l12 12M18 6L6 18", plus: "M12 5v14M5 12h14", star: "M12 3l2.8 5.9 6.2.8-4.6 4.4 1.2 6.3-5.6-3.1-5.6 3.1 1.2-6.3L3 9.7l6.2-.8z",
  info: "M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM12 11v5.5M12 7.5v.1", search: "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20", refresh: "M20 5v5h-5M19.5 10A8 8 0 1 0 20 14",
  out: "M10 5H5v14h14v-5M14 4h6v6M20 4l-9 9", copy: "M9 9h11v11H9zM5 15H4V4h11v1", download: "M12 4v11M7 10.5l5 5 5-5M5 20h14", rename: "M4 20l1-4.5L16.5 4 20 7.5 8.5 19zM14 6.5l3.5 3.5",
  move: "M3 6h6l2 2.5h10V19H3zM8.5 13.7h6.5M12.5 11l2.7 2.7-2.7 2.7", trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5", use: "M4 12h12M11 7l5 5-5 5M20 5v14",
  box: "M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z", picked: "M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8 12.5l3 3 5.5-6.5", compare: "M4 5h6v14H4zM14 5h6v14h-6z",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4a2 2 0 0 0 0-4zM9 15a2 2 0 1 0 0 4a2 2 0 0 0 0-4z", key: "M8 11a4 4 0 1 0 0 8a4 4 0 0 0 0-8zM11 12l8-8M16 7l3 3",
  like: "M7 11v9H4v-9zM7 11l4-7c1.7 0 2.5 1.2 2.2 2.8L12.6 10H19a1.5 1.5 0 0 1 1.5 1.8l-1.3 6.8a1.8 1.8 0 0 1-1.8 1.4H7", tip: "M13 3L5 14h6l-1 7 8-11h-6z", comment: "M4 5h16v11H11l-4 4v-4H4z",
  layers: "M12 3l9 5-9 5-9-5zM3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5", package: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9", grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  text: "M5 7V4h14v3M12 4v16M9 20h6", picture: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 8.5v.1",
};
export function icon(name, size = 16) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const look = { viewBox: "0 0 24 24", width: size, height: size, fill: name === "favorite" ? "currentColor" : "none", stroke: "currentColor", "stroke-width": size > 30 ? 1.5 : 2, "stroke-linecap": "round", "stroke-linejoin": "round",
    "aria-hidden": "true", "data-icon": name, style: "flex:none;vertical-align:-0.2em" };
  for (const [key, value] of Object.entries(look)) svg.setAttribute(key, value);
  path.setAttribute("d", ICONS[name === "favorite" ? "star" : name]);
  svg.append(path);
  return svg;
}
// Links and pictures from outside data (Civitai's and Danbooru's answers, the previews a workflow carries in its node properties) are web
// addresses or this server's own: any other scheme (javascript:, data:, file:) becomes empty, so a link from a shared workflow can't run a script.
export function safeURL(url) {
  const text = String(url ?? "");
  try {
    return ["http:", "https:", "blob:"].includes(new URL(text, location.href).protocol) ? text : "";
  } catch {
    return "";
  }
}
// Opens a link from outside data in a new tab (only a web address, see safeURL).
export function openLink(url) {
  const safe = safeURL(url);
  if (safe) window.open(safe, "_blank", "noopener");
}
// A stylesheet added to the page once, by its id.
export function addStyleOnce(id, css) {
  if (document.getElementById(id)) return;
  const style = document.createElement("style");
  style.id = id;
  style.textContent = css;
  document.head.append(style);
}
// Runs an async step without awaiting it; a failure (the server not answering...) is logged instead of being an unhandled rejection. Returns nothing.
export const background = (step) => { Promise.resolve(step).catch((error) => console.error("[ModelForge]", error)); };
// Questions in ComfyUI's own dialogs: the browser's confirm() and prompt() don't show everywhere (ComfyUI Desktop has no prompt(), and some
// embedded browsers answer them at once, unseen); they stay the fallback on a ComfyUI without its dialogs. The dialog is raised over the ModelForge
// windows (z-index 10000), and while it is open they leave the keys to it (asking()): Escape closes it, not the window under it.
let questions = 0;
export const asking = () => questions > 0;
const DIALOGS = '[role="dialog"], [role="alertdialog"]';
function raiseNewDialog(before) {
  let frames = 0;
  const look = () => {
    const dialog = [...document.querySelectorAll(DIALOGS)].find((node) => !before.has(node));
    if (!dialog) {
      if (++frames < 120) requestAnimationFrame(look); // Shown a frame or a few after it is asked for.
      return;
    }
    dialog.style.setProperty("z-index", "10002", "important");
    const overlay = dialog.previousElementSibling;
    if (overlay && !overlay.matches(DIALOGS) && getComputedStyle(overlay).position === "fixed") overlay.style.setProperty("z-index", "10001", "important");
    // Newer frontends put the dialog and its overlay in a layer of their own with its own z-index, which holds both under ours: raise it too. It goes
    // with the dialog, so nothing has to be put back.
    for (let layer = dialog.parentElement; layer && layer !== document.body; layer = layer.parentElement) {
      if (getComputedStyle(layer).zIndex !== "auto") layer.style.setProperty("z-index", "10002", "important");
    }
  };
  requestAnimationFrame(look);
}
async function ask(kind, options, fallback) {
  const dialogs = window.app?.extensionManager?.dialog;
  if (typeof dialogs?.[kind] !== "function") return fallback();
  const before = new Set(document.querySelectorAll(DIALOGS));
  questions++;
  try {
    const answer = dialogs[kind](options);
    raiseNewDialog(before);
    return await answer;
  } finally {
    questions--;
  }
}
// true when confirmed (type "delete" makes its button a delete button).
export async function askConfirm(message, type = "default") {
  return (await ask("confirm", { title: "ModelForge", message, type }, () => window.confirm(message))) === true;
}
// ComfyUI's text question is confirmed when Enter is let go, so the Enter that asked it (on a button, in a menu) would answer it at once, unseen:
// it is asked once that Enter is up (or the window left, where its release isn't seen). Not an Enter with ⌘ (it queues): macOS never tells its release.
let enterUp = Promise.resolve(), letGo = () => {};
window.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.repeat && !event.metaKey) enterUp = new Promise((resolve) => { letGo = resolve; });
}, true);
window.addEventListener("keyup", (event) => { if (event.key === "Enter") letGo(); }, true);
window.addEventListener("blur", () => letGo());
// The text typed, or null when cancelled.
export async function askText(message, defaultValue = "") {
  await enterUp;
  const answer = await ask("prompt", { title: "ModelForge", message, defaultValue }, () => window.prompt(message, defaultValue));
  return typeof answer === "string" ? answer : null;
}
