import { addStyleOnce, asking, element, icon } from "./dom.js";
import { addThemeStyle } from "./theme.js";

// The folder picker of "Move…" in the model browsers: the existing folders (the current one marked), the top folder, and a
// field for a new folder (made by the move, a / for subfolders). Resolves with the folder ("" for the top folder), or null when cancelled.
const STYLE = `
.dfmv-back{z-index:10003}.dfmv{width:min(480px,92vw);display:flex;flex-direction:column}.dfmv .close{flex:none}
.dfmv .list{overflow:auto;min-height:80px;display:flex;flex-direction:column;gap:2px;margin:0 -10px}.dfmv button.item{flex:none;display:flex;align-items:center;gap:8px;background:none;border:0;text-align:left;padding:0 10px}
.dfmv button.item:hover{background:var(--df-card)}.dfmv .item .name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dfmv button.item:disabled{opacity:1;background:var(--df-on)}.dfmv .item:disabled .muted{color:inherit}
.dfmv .new{display:flex;gap:8px;margin-top:16px}.dfmv .new input{flex:1}
`;
const TOP = "Top folder";

export function pickFolder({ title, folders, current = "" }) {
  addThemeStyle();
  addStyleOnce("dfmv-style", STYLE);
  return new Promise((resolve) => {
    const back = element("div", { class: "df-back dfmv-back" });
    const done = (value) => {
      back.remove();
      document.removeEventListener("keydown", onKey, true);
      resolve(value);
    };
    const onKey = (event) => {
      if (asking() || event.key !== "Escape") return;
      event.stopPropagation(); // Only the picker closes, not the browser under it.
      done(null);
    };
    const item = (folder) => { // A row under its parent's, as in the browser's tree.
      const parts = folder.split("/"), here = folder === current;
      const row = element("button", { class: "item" + (here ? " here" : ""), "data-folder": folder, title: here ? "It is already here" : `Move to ${folder || "the top folder"}`,
        style: `padding-left:${parts.length * 14 - 4}px`, onclick: () => done(folder) }, element("span", { class: "name" }, parts.at(-1) || TOP), ...(here ? [element("span", { class: "muted" }, "Now here")] : []));
      row.disabled = here;
      return row;
    };
    const field = element("input", { placeholder: "New folder, for example styles/anime", "aria-label": "New folder", oninput: () => { move.disabled = !typed(); } });
    const typed = () => { // The folder typed, no slashes at its ends, nor doubled; "" where there is nothing to move to.
      const folder = field.value.trim().replace(/\\/g, "/").split("/").filter(Boolean).join("/");
      return folder === current ? "" : folder;
    };
    const go = () => { if (typed()) done(typed()); };
    const move = element("button", { class: "go", onclick: go }, "Move");
    move.disabled = true;
    field.addEventListener("keydown", (event) => { if (event.key === "Enter") go(); });
    back.addEventListener("mousedown", (event) => { if (event.target === back) done(null); });
    document.addEventListener("keydown", onKey, true);
    back.append(element("div", { class: "df-look df-win dfmv", role: "dialog", "aria-label": title },
      element("div", { class: "df-win-head" }, element("h2", {}, title), element("button", { class: "close", title: "Cancel (Esc)", "aria-label": "Cancel", onclick: () => done(null) }, icon("close"))),
      element("div", { class: "list" }, ...["", ...folders.filter(Boolean)].map(item)),
      element("div", { class: "new" }, field, move)));
    document.body.append(back);
    back.querySelector(".here")?.scrollIntoView({ block: "center" });
    field.focus();
  });
}

// Drag and drop between a browser's items and its folder tree: what is dragged (its kind and name), and whether a drop target accepts it.
const DRAG_TYPE = "application/x-modelforge-move";
function dragged(event) {
  try { return JSON.parse(event.dataTransfer.getData(DRAG_TYPE)); } catch { return null; }
}
// Makes target a drop place for items of kind: highlighted while one is over it, onDrop(name) when it is dropped.
export function dropTarget(target, kind, onDrop) {
  const accepts = (event) => event.dataTransfer?.types?.includes(DRAG_TYPE);
  target.addEventListener("dragover", (event) => {
    if (!accepts(event)) return;
    event.preventDefault();
    event.stopPropagation(); // The innermost folder takes it, not the tree around it.
    event.dataTransfer.dropEffect = "move";
    target.classList.add("drop");
  });
  target.addEventListener("dragleave", () => target.classList.remove("drop"));
  target.addEventListener("drop", (event) => {
    target.classList.remove("drop");
    const item = dragged(event);
    if (!item || item.kind !== kind) return;
    event.preventDefault();
    event.stopPropagation();
    onDrop(item.name);
  });
}
// An item dropped on the canvas, or on a node (Nodes 2.0 draws them over it): onDrop({ kind, name }, event). Taken before ComfyUI's own drop, which
// looks for a file.
export function dropOnCanvas(onDrop) {
  const ours = (event) => event.dataTransfer?.types?.includes(DRAG_TYPE) && event.target?.closest?.("#graph-canvas, [data-node-id]");
  window.addEventListener("dragover", (event) => {
    if (!ours(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "move";
  }, true);
  window.addEventListener("drop", (event) => {
    const item = ours(event) && dragged(event);
    if (!item) return;
    event.preventDefault();
    event.stopPropagation();
    onDrop(item, event);
  }, true);
}
// Its pictures and links are not dragged by themselves: ComfyUI takes a picture dropped anywhere on the page as a new Load Image node (or opens the
// workflow in it).
export function dragSource(source, kind, name) {
  source.setAttribute("draggable", "true");
  for (const inner of source.querySelectorAll("img, a")) inner.setAttribute("draggable", "false");
  source.addEventListener("dragstart", (event) => {
    event.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ kind, name }));
    event.dataTransfer.effectAllowed = "move";
  });
}
