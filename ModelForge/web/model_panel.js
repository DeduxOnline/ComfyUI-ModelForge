import { app } from "../../scripts/app.js";
import { linked } from "./apply_settings.js";
import { watchDownloads } from "./civitai.js";
import { addStyleOnce, background, element, openLink } from "./dom.js";
import { blurSwitch } from "./media.js";
import { closeMenu, showMenu, withMenu } from "./menu.js";
import { openBrowser } from "./model_browser.js";
import { openStore } from "./model_store.js";
import { BROWSERS, ORDERS, SORTS, basesOf, fetchList, fileActions, foldersOf, inFolder, infoThen, lookUp, matchesSearch, onModelsChanged, pictureOf, setWidget, shortName,
  sizeText, statusLine, targetsOf } from "./model_files.js";
import { dragSource, dropOnCanvas } from "./move_dialog.js";
import { updatesRunning } from "./updates.js";
import { recall, remember, scrollBack } from "./window_memory.js";

// The ModelForge tab of ComfyUI's sidebar: the model files as small cards beside the canvas, one kind at a time. A click puts a model in the selected
// node, a card dropped on the canvas in the node under it or in a new loader. The right-click menu manages the file; what needs room (many files at
// once, comparing, duplicates) is in the model browser, one button away.
const STYLE = `
.dfsb{height:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:6px;padding:8px;font:13px var(--font-inter,Inter,sans-serif);color:var(--fg-color,#fff);--dfsb-muted:var(--descrip-text,#999)}
.dfsb .row{display:flex;gap:5px;align-items:center;flex-wrap:wrap}.dfsb .head b{flex:1;font-size:14px}
.dfsb input:not([type]),.dfsb select{background:var(--comfy-input-bg,#222);color:var(--input-text,#ddd);border:1px solid var(--border-color,#4e4e4e);border-radius:4px;padding:5px 7px;font:inherit;min-width:0;box-sizing:border-box}
.dfsb input:not([type]){width:100%}.dfsb select{flex:1 1 90px}
.dfsb button{background:var(--comfy-input-bg,#222);color:inherit;border:1px solid var(--border-color,#4e4e4e);border-radius:4px;padding:3px 8px;cursor:pointer;font:inherit}
.dfsb button:hover{border-color:var(--fg-color,#fff)}.dfsb button.on{background:color-mix(in srgb,var(--primary-background,#0b8ce9) 35%,var(--comfy-menu-bg,#353535))}
.dfsb .status{color:var(--dfsb-muted);font-size:12px;word-break:break-word}.dfsb .status button{margin-left:6px;padding:0 6px;font-size:12px}.dfsb [hidden]{display:none}
.dfsb .grid{flex:1;min-height:0;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:7px;align-content:start;grid-auto-rows:max-content}
.dfsb .card{background:var(--comfy-input-bg,#222);border:1px solid var(--border-color,#4e4e4e);border-radius:6px;overflow:hidden;cursor:pointer;display:flex;flex-direction:column}
.dfsb .card:hover,.dfsb .card:focus-visible{border-color:var(--primary-background,#0b8ce9);outline:none}
.dfsb .pic{position:relative;aspect-ratio:1;overflow:hidden;display:flex;align-items:center;justify-content:center}.dfsb .pic img,.dfsb .pic video{width:100%;height:100%;object-fit:cover;display:block}
.dfsb .pic .none{font-size:32px;opacity:.4}.dfsb .blur{filter:blur(16px)}
.dfsb .pic .base{position:absolute;left:4px;bottom:4px;max-width:calc(100% - 8px);box-sizing:border-box;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:rgb(0 0 0/.7);color:#fff;border-radius:4px;padding:0 5px;font-size:11px}
.dfsb .pic .fav{position:absolute;right:4px;top:4px;background:rgb(0 0 0/.6);color:#fff;border:none;line-height:1;padding:3px 5px;font-size:14px}.dfsb .pic .fav.on{color:gold}
.dfsb .title{padding:4px 6px 0;font-weight:600;word-break:break-word;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.dfsb .words{padding:3px 6px 5px;display:flex;flex-wrap:wrap;gap:3px}
.dfsb .words span{max-width:100%;box-sizing:border-box;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border:1px solid var(--border-color,#4e4e4e);border-radius:4px;padding:0 4px;font-size:11px;cursor:copy}
.dfsb .count{margin-left:auto;color:var(--dfsb-muted)}.dfsb .grid{scrollbar-width:thin}.dfsb .none-here{grid-column:1/-1;color:var(--dfsb-muted)}
`;
const TAB = "modelforge-models", MEMORY = "panel";
// The loader a model dropped on an empty place gets.
const LOADERS = { loras: "LoraLoader", checkpoints: "CheckpointLoaderSimple", diffusion_models: "UNETLoader", text_encoders: "CLIPLoader", vae: "VAELoader" };

const lists = new Map(); // kind -> its files, once asked for.
const asked = new Map(); // kind -> how often: an answer that comes after a newer one is left out.
let current = BROWSERS[0], ui = null; // ui: the panel's elements, made once; ComfyUI puts them in the sidebar and takes them out.
const filters = { search: "", folder: "", base: "", sort: "name", favorites: false, updates: false };
const visible = () => ui?.root.isConnected === true;
const filesOf = (spec) => lists.get(spec.kind) ?? [];

// One step for ComfyUI's Undo (Ctrl+Z): it looks at the graph after a click on the canvas, which a click in the sidebar or a drop is not.
function changing(step) {
  app.canvas.emitBeforeChange?.();
  try { step(); } finally { app.canvas.emitAfterChange?.(); }
}
// The lists of a node that take a model of the kind; not one that gets its value from a link.
const freeLists = (node, spec) => targetsOf(node, spec).filter(({ model }) => !linked(node, model.name)).map(({ model }) => ({ node, widget: model }));
const nodeName = (node) => node.title || node.type;
const selectedNodes = () => [...(app.canvas.selectedItems ?? [])].filter((item) => item.widgets);

function put({ node, widget }, entry) {
  changing(() => setWidget(node, widget, entry.file));
  ui.say(`${shortName(entry.file)} is now in ${nodeName(node)} (${widget.name}).`);
}
// Into the one list there is, else into the one picked in a menu at the point (two text encoders, several nodes selected).
function putInto(places, entry, point) {
  if (places.length === 1) return put(places[0], entry);
  showMenu(point, places.map((place) => [`${nodeName(place.node)}: ${place.widget.name}`, () => put(place, entry)]));
}
function useInSelected(spec, entry, point) {
  const nodes = selectedNodes(), places = nodes.flatMap((node) => freeLists(node, spec));
  if (places.length) return putInto(places, entry, point);
  ui.say(nodes.length ? `The selected node has no list of ${spec.plural}. Select one that has, or drag the card onto the canvas.`
    : `Select a node with a list of ${spec.plural} first, or drag the card onto the canvas.`);
}
// A card dropped on the canvas: into the node under it, or a new loader there.
function dropped({ kind, name }, event) {
  const spec = BROWSERS.find((item) => item.kind === kind), entry = filesOf(spec).find((item) => item.file === name), graph = app.canvas.graph;
  if (!entry || !graph || app.canvas.selectOnly) return;
  const [x, y] = app.canvas.convertEventToCanvasOffset(event), node = graph.getNodeOnPos(x, y);
  if (node) {
    const places = freeLists(node, spec);
    return places.length ? putInto(places, entry, event) : ui.say(`${nodeName(node)} has no list of ${spec.plural}: nothing changed.`);
  }
  changing(() => {
    const loader = window.LiteGraph.createNode(LOADERS[kind]);
    loader.pos = [x, y + window.LiteGraph.NODE_TITLE_HEIGHT];
    graph.add(loader);
    const [place] = freeLists(loader, spec);
    if (place) setWidget(loader, place.widget, entry.file);
    app.canvas.selectItems?.([loader]); // The next click on a card changes this one.
    ui.say(`${nodeName(loader)} added with ${shortName(entry.file)}.`);
  });
}

async function load(spec) {
  const turn = (asked.get(spec.kind) ?? 0) + 1;
  asked.set(spec.kind, turn);
  const files = await fetchList(spec.kind);
  if (asked.get(spec.kind) !== turn) return;
  lists.set(spec.kind, files);
  if (spec === current) draw();
}
async function show(spec) {
  try { await load(spec); } catch (error) { ui.say(`Could not list the ${spec.plural}: ${error.message}`); }
}
function update(spec, entry) {
  if (!entry) return;
  lists.set(spec.kind, filesOf(spec).map((item) => (item.file === entry.file ? entry : item)));
  if (spec === current) draw();
}
// The nodes of the open graph that use a renamed file follow it to its new name.
function follow(spec, from, to) {
  const places = (app.canvas.graph?.nodes ?? []).flatMap((node) => targetsOf(node, spec).map(({ model }) => ({ node, model }))).filter(({ model }) => model.value === from);
  if (places.length) changing(() => places.forEach(({ node, model }) => setWidget(node, model, to)));
}
const actions = new Map(); // kind -> its fileActions, which stay with their kind when another is shown.
function actionsOf(spec) {
  if (!actions.has(spec.kind)) {
    actions.set(spec.kind, fileActions(spec, { files: () => filesOf(spec), say: ui.say, update: (entry) => update(spec, entry), follow: (from, to) => follow(spec, from, to),
      reload: async () => { await load(spec); background(app.refreshComboInNodes?.()); } }));
  }
  return actions.get(spec.kind);
}
async function askCivitai(spec, entry) {
  ui.say(`Looking up ${shortName(entry.file)} (hashing a large file takes a few seconds)…`);
  try {
    const { entry: found, problem } = await lookUp(spec.kind, entry.file, entry.checked);
    update(spec, found);
    const known = found?.found ? "found on Civitai." : "not on Civitai.";
    ui.say(`${shortName(entry.file)}: ${problem ?? known}`);
  } catch (error) {
    ui.say(`${shortName(entry.file)}: ${error.message}`);
  }
}
function copy(text) {
  background(navigator.clipboard?.writeText(text));
  ui.say(`Copied ${text}.`);
}

const hasUpdate = (entry, files) => !!entry.newer && !files.some((other) => other.version_id === entry.newer.id);
const below = (box) => { const { left, bottom } = box.getBoundingClientRect(); return { clientX: left + 20, clientY: bottom }; };
function cardItems(spec, entry, box) {
  const { renameFile, moveFile, deleteFile, setFavorite, downloadNewer } = actionsOf(spec);
  const newer = spec.civitai !== false && hasUpdate(entry, filesOf(spec));
  return [
    ["Use in the selected node", () => useInSelected(spec, entry, below(box))],
    ["🛈 Info", () => infoThen(spec.kind, entry.file, async () => update(spec, (await fetchList(spec.kind, entry.file))[0]))],
    [entry.checked ? "↻ Look up on Civitai again" : "🔍 Look up on Civitai", () => askCivitai(spec, entry)],
    ...(entry.url ? [["Civitai ↗", () => openLink(entry.url)]] : []),
    [entry.favorite ? "☆ Remove the star" : "★ Add to favorites", () => setFavorite(entry, !entry.favorite)],
    ["📋 Copy the file name", () => copy(entry.file)],
    ...(newer ? [[`⬇ Download ${entry.newer.name} next to it`, () => downloadNewer(entry), "The newer version from Civitai, into the same folder; then the old one can go"]] : []),
    "-", ["✎ Rename…", () => renameFile(entry)], ["⇄ Move…", () => moveFile(entry)], ["🗑 Delete", () => deleteFile(entry)],
  ];
}
function card(spec, entry) {
  const words = entry.trigger_words.slice(0, 3).map((word) => element("span", { title: `${word}\nClick to copy`, onclick: () => copy(word) }, word));
  const box = element("div", { class: "card", tabindex: "0", role: "button", "data-file": entry.file,
    title: `${entry.file} · ${sizeText(entry.size)}\nClick: into the selected node. Drag: onto the canvas. Right-click: more.` },
  pictureOf(spec, entry, actionsOf(spec).setFavorite), element("div", { class: "title" }, entry.name || shortName(entry.file)), element("div", { class: "words" }, ...words));
  box.addEventListener("click", (event) => {
    if (!event.target.closest("button, .words span")) useInSelected(spec, entry, event);
  });
  box.addEventListener("keydown", (event) => {
    if (event.target !== box || (event.key !== "Enter" && event.key !== " ") || event.ctrlKey || event.metaKey) return; // Ctrl+Enter queues.
    event.preventDefault();
    useInSelected(spec, entry, below(box));
  });
  withMenu(box, () => cardItems(spec, entry, box));
  dragSource(box, spec.kind, entry.file);
  return box;
}

// A filter's choices, keeping the one made while it is still there.
function choices(select, first, values, chosen) {
  select.replaceChildren(element("option", { value: "" }, first), ...values.map((value) => element("option", { value }, value)));
  select.value = values.includes(chosen) ? chosen : "";
  return select.value;
}
function draw() {
  const spec = current, files = filesOf(spec);
  for (const tab of ui.tabs.children) tab.classList.toggle("on", tab.dataset.kind === spec.kind);
  filters.folder = choices(ui.folder, "All folders", foldersOf(files), filters.folder);
  filters.base = choices(ui.base, "All base models", basesOf(files), filters.base);
  const updates = files.filter((entry) => hasUpdate(entry, files));
  if (!updates.length) filters.updates = false;
  ui.updates.hidden = !updates.length;
  ui.updates.textContent = `🆕 ${updates.length}`;
  ui.updates.classList.toggle("on", filters.updates);
  ui.favorites.classList.toggle("on", filters.favorites);
  ui.find.hidden = spec.civitai === false;
  const shown = files.filter((entry) => inFolder(entry, filters.folder) && (!filters.base || entry.base_model === filters.base) && (!filters.favorites || entry.favorite)
    && (!filters.updates || updates.includes(entry)) && matchesSearch(entry, filters.search)).sort(ORDERS[filters.sort]);
  ui.count.textContent = `${shown.length} of ${files.length}`;
  const nothing = files.length ? `No ${spec.one} matches.` : `No ${spec.one} files: put them in ComfyUI/models/${spec.kind}.`;
  const empty = lists.has(spec.kind) ? nothing : "Loading…";
  ui.grid.replaceChildren(...(shown.length ? shown.map((entry) => card(spec, entry)) : [element("div", { class: "none-here" }, empty)]));
}
function changeFilter(change) {
  Object.assign(filters, change);
  keep();
  draw();
}
const keep = () => remember(MEMORY, { kind: current.kind, search: filters.search, sort: filters.sort, scroll: ui.scroll });
function showKind(spec) {
  if (spec === current) return;
  current = spec;
  Object.assign(filters, { folder: "", base: "", updates: false }); // These are of the other kind's files.
  ui.scroll = 0;
  keep();
  draw();
  ui.grid.scrollTop = 0;
  background(show(spec));
}

// The store; Use there puts the installed model in the selected node.
const findModels = () => background(openStore(current, filesOf(current), (spec) => (file, event) => useInSelected(spec, { file }, event)));

function build() {
  const last = recall(MEMORY);
  current = BROWSERS.find((spec) => spec.kind === last.kind) ?? BROWSERS[0];
  if (typeof last.search === "string") filters.search = last.search;
  if (Object.hasOwn(ORDERS, last.sort ?? "")) filters.sort = last.sort;
  const { status, say } = statusLine();
  const select = (name) => element("select", { class: name, onchange: (event) => changeFilter({ [name]: event.target.value }) });
  const toggle = (name, title, text) => element("button", { class: name, title, onclick: () => changeFilter({ [name]: !filters[name] }) }, text);
  const search = element("input", { class: "search", placeholder: "Search by file, name, trigger word, tag or creator…", oninput: () => changeFilter({ search: search.value }) });
  search.value = filters.search;
  const sort = select("sort");
  sort.append(...SORTS.map(([value, label]) => element("option", { value }, label)));
  sort.value = filters.sort;
  ui = { say, scroll: last.scroll ?? 0, folder: select("folder"), base: select("base"), favorites: toggle("favorites", "Show only your favorites", "★"),
    updates: toggle("updates", "Show only the models with a newer version on Civitai (known once looked up)", "🆕"), count: element("span", { class: "count" }),
    find: element("button", { class: "find", title: "Find on Civitai and download", onclick: findModels }, "＋"),
    tabs: element("div", { class: "row tabs" }, ...BROWSERS.map((spec) => element("button", { "data-kind": spec.kind, onclick: () => showKind(spec) }, spec.plural.replace(/^./, (letter) => letter.toUpperCase())))),
    grid: element("div", { class: "grid", onscroll: () => { if (visible()) ui.scroll = ui.grid.scrollTop; } }) };
  // The whole browser, for the selected node when it has a list of the kind.
  const expand = () => {
    const node = selectedNodes().find((item) => targetsOf(item, current).length);
    background(openBrowser(node, current));
  };
  ui.root = element("div", { class: "dfsb" },
    element("div", { class: "row head" }, element("b", {}, "ModelForge"), ui.find, element("button", { class: "reload", title: "Read the folders again", onclick: () => background(show(current)) }, "↻"),
      element("button", { class: "expand", title: "Open the model browser: many files at once, compare, duplicates, look up all", onclick: expand }, "⤢")),
    ui.tabs, search, element("div", { class: "row" }, ui.folder, ui.base), element("div", { class: "row" }, sort, ui.favorites, ui.updates),
    element("div", { class: "row" }, blurSwitch(() => draw()), ui.count), status, ui.grid);
  const again = (kind) => { if (visible() && kind === current.kind) background(show(current)); }; // Not shown: read again when it is.
  onModelsChanged(again);
  watchDownloads((_jobs, finished) => { for (const { id, kind } of finished) if (!actions.get(kind)?.ownDownloads.has(id)) again(kind); });
  background(updatesRunning()?.then((answer) => { if (answer?.checked) again(current.kind); }));
}
// ComfyUI calls it when the tab opens, and again when it redraws the sidebar.
function render(container) {
  addStyleOnce("dfsb-style", STYLE);
  if (!ui) build();
  if (ui.root.parentElement === container) return;
  container.style.height = "100%";
  container.append(ui.root);
  draw();
  scrollBack(ui.grid, ui.scroll);
  background(show(current));
}

app.registerExtension({
  name: "ModelForge.ModelPanel",
  setup() {
    app.extensionManager.registerSidebarTab({ id: TAB, icon: "pi pi-box", title: "ModelForge", tooltip: "ModelForge: your model files", type: "custom", render,
      destroy: () => { closeMenu(); keep(); } });
    dropOnCanvas(dropped);
  },
});
