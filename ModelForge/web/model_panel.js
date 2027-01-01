import { app } from "../../scripts/app.js";
import { linked } from "./apply_settings.js";
import { sizeSlider } from "./card_size.js";
import { watchDownloads } from "./civitai.js";
import { addStyleOnce, background, element, icon } from "./dom.js";
import { blurSwitch } from "./media.js";
import { closeMenu, menuAt, showMenu, withMenu } from "./menu.js";
import { openBrowser } from "./model_browser.js";
import { notesOf, twinsOf } from "./model_notes.js";
import { openStore } from "./model_store.js";
import { BROWSERS, ORDERS, SORTS, basesOf, changing, copyText, fetchList, fileActions, fileItems, followInGraph, foldersOf, inFolder, matchesSearch, onModelsChanged,
  pictureOf, setWidget, shortName, sizeText, statusLine, targetsOf } from "./model_files.js";
import { dragSource, dropOnCanvas } from "./move_dialog.js";
import { addThemeStyle } from "./theme.js";
import { updatesRunning } from "./updates.js";
import { recall, remember, scrollBack } from "./window_memory.js";

// The ModelForge tab of ComfyUI's sidebar: the model files as small cards beside the canvas, one kind at a time. A click puts a model in the selected
// node, a card dropped on the canvas in the node under it or in a new loader. The right-click menu manages the file; what needs room (many files at
// once, the duplicates together) is in the model browser, one button away.
const STYLE = `
.dfsb{height:100%;display:flex;flex-direction:column;gap:8px;padding:10px 12px 0;font-size:13px}
.dfsb .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.dfsb .head h2{flex:1;margin:0;font-size:16px}
.dfsb button{min-height:30px;padding:3px 10px}.dfsb :is(input:not([type]),select){min-height:32px;padding:4px 8px}.dfsb .search{width:100%}.dfsb select{flex:1 1 90px}.dfsb .reload{width:30px;padding:0}
.dfsb .tabs{gap:2px}.dfsb .tabs button{border-color:transparent;background:none;color:var(--df-muted)}.dfsb .tabs button:hover{color:var(--df-fg);background:var(--df-card)}.dfsb .tabs button.on{background:var(--df-on);color:var(--df-fg);font-weight:600}
.dfsb .status{color:var(--df-muted);overflow-wrap:anywhere}.dfsb .status:not(:has(:not(:empty))){display:none}.dfsb .status button{margin-left:8px;padding:0 8px;min-height:24px;color:var(--df-fg)}.dfsb .count{margin-left:auto}
.dfsb .grid{flex:1;min-height:0;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(118px*var(--df-cards),100%),1fr));gap:8px;align-content:start;grid-auto-rows:max-content;padding:2px 2px 12px}.dfsb .none-here{grid-column:1/-1;color:var(--df-muted)}
.dfsb .card{background:var(--df-card);border:1px solid var(--df-line);border-radius:8px;overflow:hidden;cursor:pointer;display:flex;flex-direction:column;min-width:0}.dfsb .card:hover{border-color:var(--df-go)}
.dfsb .pic{position:relative;aspect-ratio:1;background:var(--df-field);overflow:hidden;display:flex;align-items:center;justify-content:center}.dfsb .pic :is(img,video){width:100%;height:100%;object-fit:cover;object-position:50% 20%;display:block}.dfsb .pic .none{font-size:32px;opacity:.35}.dfsb .blur{filter:blur(16px)}
.dfsb .pic .base{position:absolute;left:6px;top:6px;max-width:calc(100% - 44px);box-sizing:border-box;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:color-mix(in srgb,var(--comfy-menu-bg,#353535) 85%,transparent);border-radius:4px;padding:1px 5px;font-size:11px;font-weight:600}
.dfsb .pic .fav{position:absolute;right:6px;top:6px;width:26px;min-height:26px;padding:0;line-height:1;font-size:14px;background:color-mix(in srgb,var(--comfy-menu-bg,#353535) 85%,transparent)}.dfsb .pic .fav.on{color:gold;background:rgb(0 0 0/.7)}
.dfsb .body{display:flex;flex-direction:column;gap:3px;padding:7px 8px 8px;min-width:0}.dfsb .name{display:flex;gap:4px;align-items:flex-start}.dfsb .title{flex:1;min-width:0;font-weight:600;line-height:1.35;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.dfsb .name .more{flex:none;width:22px;min-height:20px;padding:0;line-height:1;background:none;border-color:transparent;color:var(--df-muted)}.dfsb .name .more:hover{color:var(--df-fg);border-color:var(--df-line)}
.dfsb .words{display:flex;flex-wrap:wrap;gap:3px}.dfsb .words span{max-width:100%;box-sizing:border-box;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;background:var(--df-field);color:var(--df-muted);border-radius:4px;padding:1px 6px;font-size:11px;cursor:copy}.dfsb .words span:hover{color:var(--df-fg)}
.dfsb button.note{background:none;border:0;padding:0;min-height:20px;font-size:12px;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--df-muted)}.dfsb button.note.newer{color:var(--df-link)}.dfsb button.note.dupe{color:var(--df-twin)}.dfsb button.note:hover{text-decoration:underline}
`;
const TAB = "modelforge-models", MEMORY = "panel";
// The loader a model dropped on an empty place gets.
const LOADERS = { loras: "LoraLoader", checkpoints: "CheckpointLoaderSimple", diffusion_models: "UNETLoader", text_encoders: "CLIPLoader", vae: "VAELoader" };

const lists = new Map(); // kind -> its files, once asked for.
const unread = new Set(); // The kinds whose files could not be listed the last time.
const asked = new Map(); // kind -> how often: an answer that comes after a newer one is left out.
let twins = twinsOf([]); // Of the files as last drawn.
let current = BROWSERS[0], ui = null; // ui: the panel's elements, made once; ComfyUI puts them in the sidebar and takes them out.
const filters = { search: "", folder: "", base: "", sort: "name", favorites: false, updates: false };
const visible = () => ui?.root.isConnected === true;
const filesOf = (spec) => lists.get(spec.kind) ?? [];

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
  const first = !lists.has(spec.kind);
  lists.set(spec.kind, files);
  unread.delete(spec.kind);
  if (spec !== current) return;
  draw();
  if (first) scrollBack(ui.grid, ui.scroll); // Only now there is something to scroll.
}
async function show(spec) {
  try { await load(spec); } catch (error) {
    unread.add(spec.kind);
    if (spec === current) draw();
    ui.say(`Could not list the ${spec.plural}: ${error.message}`);
  }
}
function update(spec, entry) {
  if (!entry) return;
  lists.set(spec.kind, filesOf(spec).map((item) => (item.file === entry.file ? entry : item)));
  if (spec === current) draw();
}
const actions = new Map(); // kind -> its fileActions, which stay with their kind when another is shown.
function actionsOf(spec) {
  if (!actions.has(spec.kind)) {
    actions.set(spec.kind, fileActions(spec, { files: () => filesOf(spec), say: ui.say, update: (entry) => update(spec, entry), follow: (from, to) => followInGraph(spec, from, to),
      reload: async () => { await load(spec); background(app.refreshComboInNodes?.()); } }));
  }
  return actions.get(spec.kind);
}
const copy = (text) => copyText(text, ui.say);

const below = (box) => { const { left, bottom } = box.getBoundingClientRect(); return { clientX: left + 20, clientY: bottom }; };
function cardItems(spec, entry, box) {
  const newer = spec.civitai !== false && twins.hasUpdate(entry);
  return [
    ["Use in the selected node", () => useInSelected(spec, entry, below(box)), "", "use"],
    ...fileItems(spec, entry, { actions: actionsOf(spec), say: ui.say, update: (changed) => update(spec, changed), newer }),
  ];
}
function card(spec, entry) {
  const name = entry.name || shortName(entry.file), { downloadNewer, setFavorite } = actionsOf(spec);
  const words = entry.trigger_words.slice(0, 3).map((word) => element("span", { title: `${word}\nClick to copy`, onclick: () => copy(word) }, word));
  const more = element("button", { class: "more", title: "More (or right-click the card)", "aria-label": `More for ${name}`, onclick: () => menuAt(more, cardItems(spec, entry, box)) }, "⋯");
  const box = element("div", { class: "card", tabindex: "0", role: "button", "data-file": entry.file,
    title: `${entry.file} · ${sizeText(entry.size)}\nClick: into the selected node. Drag: onto the canvas. Right-click: more.` },
  pictureOf(spec, entry, setFavorite), element("div", { class: "body" }, element("div", { class: "name" }, element("div", { class: "title" }, name), more),
    ...(words.length ? [element("div", { class: "words" }, ...words)] : []), ...notesOf(spec, entry, twins, { say: ui.say, update: (changed) => update(spec, changed), downloadNewer })));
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
  twins = twinsOf(files);
  const updates = files.filter((entry) => twins.hasUpdate(entry));
  if (!updates.length) filters.updates = false;
  ui.updates.hidden = !updates.length;
  ui.updates.textContent = `Updates ${updates.length}`;
  ui.updates.classList.toggle("on", filters.updates);
  ui.favorites.classList.toggle("on", filters.favorites);
  ui.find.hidden = spec.civitai === false;
  const shown = files.filter((entry) => inFolder(entry, filters.folder) && (!filters.base || entry.base_model === filters.base) && (!filters.favorites || entry.favorite)
    && (!filters.updates || updates.includes(entry)) && matchesSearch(entry, filters.search)).sort(ORDERS[filters.sort]);
  ui.count.textContent = `${shown.length} of ${files.length}`;
  const nothing = files.length ? `No ${spec.one} matches.` : `No ${spec.one} files: put them in ComfyUI/models/${spec.kind}.`;
  const waiting = unread.has(spec.kind) ? "The files could not be listed: the round arrow above tries again." : "Loading…";
  const empty = lists.has(spec.kind) ? nothing : waiting;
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
const findModels = () => background(openStore(current, lists.get(current.kind) ?? null, (spec) => (file, event) => useInSelected(spec, { file }, event)));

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
  ui = { say, scroll: last.scroll ?? 0, folder: select("folder"), base: select("base"), favorites: toggle("favorites", "Show only your favorites", "Favorites"),
    updates: toggle("updates", "Show only the models with a newer version on Civitai (known once looked up)", "Updates"), count: element("span", { class: "muted count" }),
    find: element("button", { class: "go find", title: "Find on Civitai and download", onclick: findModels }, icon("plus"), " Find"),
    tabs: element("div", { class: "row tabs" }, ...BROWSERS.map((spec) => element("button", { "data-kind": spec.kind, onclick: () => showKind(spec) }, spec.plural.replace(/^./, (letter) => letter.toUpperCase())))),
    grid: element("div", { class: "grid", onscroll: () => { if (visible()) ui.scroll = ui.grid.scrollTop; } }) };
  // The whole browser, for the selected node when it has a list of the kind.
  const expand = () => {
    const node = selectedNodes().find((item) => targetsOf(item, current).length);
    background(openBrowser(node, current));
  };
  ui.root = element("div", { class: "dfsb df-look" },
    element("div", { class: "row head" }, element("h2", {}, "ModelForge"), element("button", { class: "reload", title: "Read the folders again", "aria-label": "Read the folders again", onclick: () => background(show(current)) }, icon("refresh")),
      element("button", { class: "expand", title: "Open the model browser: many files at once, compare, duplicates, look up all", onclick: expand }, "Browser"), ui.find),
    ui.tabs, search, element("div", { class: "row" }, ui.folder, ui.base), element("div", { class: "row" }, sort, ui.favorites, ui.updates),
    element("div", { class: "row" }, blurSwitch(() => draw()), sizeSlider(ui.grid, "panel"), ui.count), status, ui.grid);
  const again = (kind) => { if (visible() && kind === current.kind) background(show(current)); }; // Not shown: read again when it is.
  onModelsChanged(again);
  window.addEventListener("pagehide", keep); // Reloaded with the panel open: it isn't taken out first.
  watchDownloads((_jobs, finished) => { for (const { id, kind } of finished) if (!actions.get(kind)?.ownDownloads.has(id)) again(kind); });
  background(updatesRunning()?.then((answer) => { if (answer?.checked) again(current.kind); }));
}
// ComfyUI calls it when the tab opens, and again when it redraws the sidebar.
function render(container) {
  addThemeStyle();
  addStyleOnce("dfsb-style", STYLE);
  if (!ui) build();
  if (ui.root.parentElement === container && container.childNodes.length === 1) return;
  container.style.height = "100%";
  container.replaceChildren(ui.root); // ComfyUI gives every pack's tab the same box, with what the last one left in it.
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
