import { addStyleOnce, background, element, icon } from "./dom.js";
import { addThemeStyle } from "./theme.js";

// The right-click menu of the browsers' rows and cards (and their ⋯ buttons): items are [label, action, title?, icon?] or "-" for a line (icon: a name
// of dom.js; in a menu with some, the items without one keep its place). It closes on a pick, on a click elsewhere, or with Escape (the window's own Escape asks menuOpen() first and calls closeMenu()).
const STYLE = `
.df-menu{position:fixed;z-index:10002;padding:4px;display:flex;flex-direction:column;min-width:210px}
.df-menu button{display:flex;align-items:center;gap:9px;background:none;border:none;color:inherit;text-align:left;padding:5px 10px;border-radius:4px;cursor:pointer;font:inherit;white-space:nowrap}
.df-menu button:hover,.df-menu button:focus{background:var(--df-pop-hover);outline:none}.df-menu hr{border:none;border-top:1px solid var(--border-color,#444);margin:3px 2px}
`;
let menu = null;
export const menuOpen = () => menu !== null;
export function closeMenu() {
  menu?.remove();
  menu = null;
}
// pointerdown too: the canvas cancels mousedown, and a row menu in a node must close on a click on it.
for (const type of ["mousedown", "pointerdown"]) document.addEventListener(type, (event) => { if (menu && !menu.contains(event.target)) closeMenu(); }, true);

// The menu at a point (a mouse event's, or {clientX, clientY}), kept on the screen.
export function showMenu(point, items) {
  addThemeStyle();
  addStyleOnce("df-menu-style", STYLE);
  closeMenu();
  const drawn = items.some((item) => item[3]);
  menu = element("div", { class: "df-menu df-pop", role: "menu" }, ...items.map((item) => (item === "-" ? element("hr") : element("button", { role: "menuitem", title: item[2] ?? "",
    onclick: () => { closeMenu(); background(Promise.resolve().then(item[1])); } }, ...(item[3] ? [icon(item[3])] : drawn ? [element("span", { style: "width:16px" })] : []), item[0]))));
  document.body.append(menu);
  const box = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(4, Math.min(point.clientX, innerWidth - box.width - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(point.clientY, innerHeight - box.height - 4))}px`;
  menu.querySelector("button")?.focus({ preventScroll: true }); // The keyboard (↑ ↓ Enter) works in it at once.
  menu.addEventListener("keydown", (event) => {
    const buttons = [...menu.querySelectorAll("button")], at = buttons.indexOf(document.activeElement);
    if (event.key === "Escape") { // Also where no window asks menuOpen() first (a menu in a node).
      event.stopPropagation();
      closeMenu();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      buttons[(at + (event.key === "ArrowDown" ? 1 : buttons.length - 1)) % buttons.length]?.focus();
    }
  });
}
// Right-click on an element opens its menu; items() gives them at that moment (a star or a folder's state may have changed).
export function withMenu(target, items) {
  target.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    event.stopPropagation();
    showMenu(event, items());
  });
  return target;
}
// The menu of an element opened from the keyboard (the menu key, or Shift+F10), at the element.
export function menuAt(target, items) {
  const box = target.getBoundingClientRect();
  showMenu({ clientX: box.left + 20, clientY: box.bottom }, items);
}

// Keys in the browsers: is the user typing in a field (where keys are text), and / to jump into the search box from anywhere else.
export const typingIn = (event) => !!event.target?.closest?.("input, textarea, select, [contenteditable='true']");
export function slashToSearch(event, search) {
  if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || typingIn(event)) return false;
  event.preventDefault();
  search.focus();
  search.select();
  return true;
}

// ? in a window: its keys, in a small window over it; any key or click closes it (before the window sees the key).
const KEYS_STYLE = `
.df-keys-back{z-index:10004}.df-keys{width:min(460px,92vw);overflow:auto}.df-keys table{width:100%;border-collapse:collapse}.df-keys tr:not(:first-child){border-top:1px solid var(--df-line)}.df-keys td{padding:8px 0;vertical-align:top}.df-keys td:first-child{padding-right:20px;white-space:nowrap;color:var(--df-muted)}
.df-keys kbd{display:inline-block;background:var(--df-field);color:var(--df-fg);border:1px solid var(--df-line);border-radius:5px;padding:0 7px;font:inherit;font-size:13px}.df-keys .hint{margin-top:12px}
`;
export function showKeys(title, keys) {
  addThemeStyle();
  addStyleOnce("df-keys-style", KEYS_STYLE);
  const names = (key) => key.split(" / ").flatMap((name, index) => [...(index ? [" or "] : []), element("kbd", {}, name)]);
  const back = element("div", { class: "df-back df-keys-back" }, element("div", { class: "df-look df-win df-keys", role: "dialog", "aria-label": `Keys of the ${title}` },
    element("div", { class: "df-win-head" }, element("h2", {}, `Keys of the ${title}`)),
    element("table", {}, ...keys.map(([key, what]) => element("tr", {}, element("td", {}, ...names(key)), element("td", {}, what)))),
    element("div", { class: "muted hint" }, "Any key or click closes this.")));
  const shut = (event) => {
    event.preventDefault();
    event.stopPropagation();
    back.remove();
    window.removeEventListener("keydown", shut, true);
  };
  window.addEventListener("keydown", shut, true); // Before the window's own keys: Escape closes only this.
  back.addEventListener("mousedown", shut);
  document.body.append(back);
}
// ? opens the keys (not while typing); the ⌨ button does too.
export function keysOnQuestion(event, title, keys) {
  if (event.key !== "?" || typingIn(event)) return false;
  event.preventDefault();
  showKeys(title, keys);
  return true;
}
export const keysButton = (title, keys) => element("button", { class: "keys", title: "The keyboard (or press ?)", onclick: () => showKeys(title, keys) }, "⌨");
