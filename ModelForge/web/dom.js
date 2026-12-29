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
