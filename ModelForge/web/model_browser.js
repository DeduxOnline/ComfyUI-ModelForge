import { app } from "../../scripts/app.js";
import { sizeSlider } from "./card_size.js";
import { watchDownloads } from "./civitai.js";
import { openStore } from "./model_store.js";
import { BROWSERS, ORDERS, SORTS, askCivitai, basesOf, deleteNote, fetchList, fileActions, fileItems, folderOf, foldersOf, inFolder, infoThen, lookUp, matchesSearch, modelsChanged, onModelsChanged,
  pathParts, pictureOf, setWidget, shortName, sizeText, statusLine, targetOf, targetsOf } from "./model_files.js";
import { request } from "./comfy.js";
import { dragSource, dropTarget, pickFolder } from "./move_dialog.js";
import { addStyleOnce, askConfirm, asking, background, element, openLink } from "./dom.js";
import { blurSwitch } from "./media.js";
import { compact, dateText } from "./civitai_meta.js";
import { keepSize, recall, remember, scrollBack } from "./window_memory.js";
import { updatesRunning } from "./updates.js";
import { closeMenu, keysButton, keysOnQuestion, menuAt, menuOpen, slashToSearch, typingIn, withMenu } from "./menu.js";

// Model browsers (node menu): LoRA, Checkpoint, Diffusion Model, Text Encoder and VAE Browser. The model files as cards in the look of the store
// (model_store.js): a preview, the name, base model and likes from Civitai (looked up by the file's hash, as in Model info), and a line when there is
// something to do about the file (a newer version, a duplicate, not looked up). At the left the favorites, the folders and the files worth a look.
// A card has Use (puts the file in the list of the node the browser was opened from), Info, and ⋯ (or a right-click) for the rest: the Civitai
// lookup, rename, move, delete... Trigger words, tags, counts and the creator are in Model info; the search finds them here too.
// Several at once: Ctrl+click picks cards (Shift+click a range, or Select to pick with plain clicks), and the bar above the cards stars, moves
// or deletes all of them; a card dragged onto a folder moves there, a picked one with every picked one.
const STYLE = `
.dflb-back,.dfcmp-back{position:fixed;inset:0;background:rgb(0 0 0/.6);z-index:10000;display:flex;align-items:center;justify-content:center}.dfcmp-back{z-index:10003}
.dflb,.dfcmp{--dflb-fg:var(--fg-color,#fff);--dflb-muted:color-mix(in srgb,var(--descrip-text,#999) 80%,var(--dflb-fg));--dflb-line:var(--border-color,#4e4e4e);--dflb-field:var(--comfy-input-bg,#222);--dflb-go:var(--primary-background,#0b8ce9);
  --dflb-full:color-mix(in srgb,var(--dflb-go) 78%,#000);--dflb-on:color-mix(in srgb,var(--dflb-go) 35%,var(--dflb-field));--dflb-link:color-mix(in srgb,var(--dflb-go) 55%,var(--dflb-fg));--dflb-card:color-mix(in srgb,var(--comfy-menu-bg,#353535) 70%,var(--dflb-field));--dflb-twin:color-mix(in srgb,#e0a020 65%,var(--dflb-fg));
  background:var(--comfy-menu-bg,#353535);color:var(--dflb-fg);border:1px solid var(--dflb-line);border-radius:10px;font:14px/1.45 var(--font-inter,Inter,sans-serif);box-shadow:0 10px 40px rgb(0 0 0/.6);box-sizing:border-box}
.dflb{width:min(1400px,96vw);height:min(920px,94vh);display:flex;flex-direction:column;overflow:hidden;container-type:inline-size}
.dflb *{scrollbar-width:thin;scrollbar-color:var(--dflb-line) transparent}.dflb :focus-visible{outline:2px solid var(--dflb-link);outline-offset:1px}.dflb [hidden]{display:none!important}
.dflb h2{margin:0 10px 0 0;font-size:18px}.dflb h3{margin:0;font-size:17px;overflow-wrap:anywhere}.dflb .top{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.dflb .top.head{padding:10px 24px;border-bottom:1px solid var(--dflb-line)}
.dflb :is(input:not([type]),select){background:var(--dflb-field);color:var(--input-text,#ddd);border:1px solid var(--dflb-line);border-radius:6px;padding:6px 10px;min-height:34px;box-sizing:border-box;font:inherit}.dflb .head input:not([type]){flex:1;min-width:160px}.dflb .top select{max-width:150px}
.dflb button{background:var(--dflb-field);color:inherit;border:1px solid var(--dflb-line);border-radius:6px;padding:5px 14px;min-height:34px;cursor:pointer;font:inherit}.dflb button:hover{border-color:var(--dflb-fg)}
.dflb button.go{background:var(--dflb-full);border-color:var(--dflb-full);color:#fff;font-weight:600}.dflb button.go:hover{border-color:var(--dflb-fg)}.dflb button.on{background:var(--dflb-on);border-color:var(--dflb-go)}.dflb button:disabled{opacity:.6;cursor:default;border-color:var(--dflb-line)}
.dflb button.use{border-color:var(--dflb-go);font-weight:600}.dflb button.use:disabled{opacity:1;background:var(--dflb-on);border-color:transparent}
.dflb .main{display:flex;gap:24px;flex:1;min-height:0;padding:14px 24px 0}.dflb .side{width:230px;flex:none;display:flex;flex-direction:column;gap:12px;padding-bottom:16px;min-height:0;box-sizing:border-box}
.dflb .tree{flex:0 1 auto;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:2px}.dflb .tree>*{flex:none}.dflb .tree .part{display:flex;align-items:center;gap:8px;min-height:26px;padding:0 10px;color:var(--dflb-muted);font-size:13px;font-weight:600}.dflb .tree .part:not(:first-child){margin-top:14px}.dflb .tree .part span{flex:1}
.dflb .tree .part button{background:none;border:0;padding:0;min-height:26px;font-size:12px;color:var(--dflb-link)}.dflb .tree .part button:hover{color:var(--dflb-fg)}
.dflb .tree .row{display:flex;align-items:center;gap:6px;min-height:34px;padding-right:10px;border-radius:6px;cursor:pointer}.dflb .tree .row:hover{background:var(--dflb-card)}.dflb .tree .row.sel{background:var(--dflb-on)}.dflb .tree .row.drop{background:var(--dflb-on);outline:1px dashed var(--dflb-link);outline-offset:-1px}
.dflb .tree .name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dflb .tree .twist{width:14px;flex:none;color:var(--dflb-muted);text-align:center}.dflb .tree .twist:hover{color:var(--dflb-fg)}.dflb .tree .row.sel .muted{color:inherit}.dflb .side .look-all{align-self:flex-start;margin-left:10px;flex:none}
.dflb .cards{flex:1;display:flex;flex-direction:column;gap:8px;min-width:0;min-height:0}.dflb .filters h3{flex:0 1 auto}.dflb .filters .total{flex:1;white-space:nowrap}.dflb .muted{color:var(--dflb-muted);font-size:13px}
.dflb .status{color:var(--dflb-muted);font-size:13px;min-height:20px;overflow-wrap:anywhere}.dflb .status button{margin-left:10px;padding:0 10px;min-height:26px;font-size:13px;color:var(--dflb-fg)}
.dflb .batch{display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:var(--dflb-on);border-radius:8px;padding:8px 10px 8px 16px}.dflb .batch .count{flex:1 1 120px;font-weight:600}
.dflb .grid{flex:1;min-height:0;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(200px*var(--df-cards),100%),1fr));gap:14px;align-content:start;grid-auto-rows:max-content;padding:2px 4px 20px 2px}
.dflb .card{background:var(--dflb-card);border:1px solid var(--dflb-line);border-radius:10px;overflow:hidden;display:flex;flex-direction:column;min-width:0}.dflb .card.sel{border-color:var(--dflb-go)}.dflb .card.picked{border-color:var(--dflb-go);box-shadow:0 0 0 1px var(--dflb-go)}
.dflb .pic{aspect-ratio:1/1.12;background:var(--dflb-field);display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative}.dflb .pic :is(img,video){width:100%;height:100%;object-fit:cover;object-position:50% 20%;display:block}.dflb .pic .none{font-size:40px;opacity:.35}.dflb .blur{filter:blur(22px);cursor:pointer}
:is(.dflb,.dfcmp) .base{position:absolute;left:8px;top:8px;background:color-mix(in srgb,var(--comfy-menu-bg,#353535) 85%,transparent);border-radius:4px;padding:1px 6px;font-size:12px;font-weight:600}
.dflb .pic .fav{position:absolute;right:8px;top:8px;line-height:1;padding:0;width:34px;font-size:16px;background:color-mix(in srgb,var(--comfy-menu-bg,#353535) 85%,transparent)}.dflb .pic .fav.on{color:gold;background:rgb(0 0 0/.7)}
.dflb.selecting .card{cursor:pointer}.dflb.selecting .pic::after,.dflb .card.picked .pic::after{content:"";position:absolute;left:10px;bottom:10px;width:24px;height:24px;border:2px solid #fff;border-radius:6px;background:rgb(0 0 0/.55);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700}
.dflb .card.picked .pic::after{content:"✓";background:var(--dflb-full)}
.dflb .body{padding:10px 12px 12px;display:flex;flex-direction:column;gap:4px;flex:1;min-width:0}.dflb .title{font-weight:600;line-height:1.35;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.dflb .body :is(.file,.own,button.note){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dflb button.note{background:none;border:0;padding:0;min-height:24px;font-size:13px;text-align:left;color:var(--dflb-muted)}.dflb button.note.newer{color:var(--dflb-link)}.dflb button.note.dupe{color:var(--dflb-twin)}.dflb button.note:hover{text-decoration:underline}
.dflb .buttons{display:flex;gap:8px;margin-top:auto;padding-top:6px}.dflb .buttons button{flex:1;min-width:0;padding:5px 6px}.dflb .buttons button.more{flex:0 0 36px;padding:0}
@container (max-width:680px){.dflb .main{flex-direction:column;gap:12px}.dflb .side{width:auto;max-height:32%}}
.dfcmp{width:min(1000px,95vw);max-height:90vh;overflow:auto;padding:16px 24px 24px}.dfcmp h2{margin:0 0 12px;font-size:18px;display:flex;justify-content:space-between;align-items:center}.dfcmp table{width:100%;border-collapse:collapse;table-layout:fixed}
.dfcmp button{background:var(--dflb-field);color:inherit;border:1px solid var(--dflb-line);border-radius:6px;padding:5px 14px;min-height:34px;cursor:pointer;font:inherit}.dfcmp button:hover{border-color:var(--dflb-fg)}.dfcmp .fav{display:none}
.dfcmp th{width:130px;text-align:left;color:var(--dflb-muted);font-weight:500;vertical-align:top;padding:7px 8px 7px 0}.dfcmp td{vertical-align:top;padding:7px 10px;overflow-wrap:anywhere}.dfcmp tr{border-top:1px solid var(--dflb-line)}.dfcmp tr:first-child{border:0}.dfcmp tr.diff td{background:var(--dflb-on)}
.dfcmp .pic{position:relative;height:200px}.dfcmp .pic :is(img,video){max-height:200px;max-width:100%;border-radius:6px}.dfcmp .blur{filter:blur(22px);cursor:pointer}.dfcmp .same{color:var(--dflb-twin);margin-bottom:10px}
`;
const addStyle = () => addStyleOnce("dflb-style", STYLE);
// What a card says of the other versions of its model that are here: that it is older than one, when a newer is, else newer (or, when its date or
// theirs isn't known, just another version), and the one to compare it with.
function versionNote(entry, others) {
  const note = (text, list) => ({ text: `${text} ${list.map((other) => shortName(other.file)).join(", ")}`, other: list[0] });
  const dated = entry.published ? others.filter((other) => other.published) : [];
  const newer = dated.filter((other) => other.published > entry.published), older = dated.filter((other) => other.published < entry.published);
  if (newer.length) return note("Older than", newer);
  return older.length ? note("Newer than", older) : note("Another version of", others);
}

// target: what the buttons do (targetOf for a node's menu).
export async function openBrowser(node, spec, target = targetOf(node, spec)) {
  addStyle();
  const { kind } = spec;
  const what = spec.one;
  let files = [], read = false, folder = "", selectedFile = target?.model?.value, stopLookUp = null;
  const search = element("input", { placeholder: "Search by file, name, trigger word, tag or creator…", "aria-label": "Search" });
  const base = element("select", { title: "Base model" }, element("option", { value: "" }, "All base models"));
  const sort = element("select", { title: "Order" }, ...SORTS.map(([value, label]) => element("option", { value }, label)));
  const tagFilter = element("select", { class: "tag-filter", title: "Civitai's tags of the models looked up" }, element("option", { value: "" }, "All tags"));
  const { status, say } = statusLine();
  const update = (entry) => {
    if (!back.isConnected) return; // Closed meanwhile.
    replaceEntry(entry);
    draw();
  };
  const actions = fileActions(spec, { files: () => files, reload, follow, say, update });
  const { renameFile, moveFile, deleteFile, removeFile, restore, setFavorite, downloadNewer, ownDownloads } = actions;
  const picture = (entry) => pictureOf(spec, entry, setFavorite);
  const tree = element("div", { class: "tree" });
  const grid = element("div", { class: "grid" });
  const lookAll = element("button", { class: "look-all", title: `Compute the hash of every ${what} not looked up yet and ask Civitai about it, one by one` }, "Look up all");
  const back = element("div", { class: "dflb-back" });
  const onKey = (event) => {
    if (asking() || document.querySelector(".dfmi-back, .dfcv-back, .dfmv-back, .dfcmp-back")) return; // A window over the browser has the keys.
    if (event.key === "Escape") {
      event.stopPropagation();
      if (menuOpen()) closeMenu();
      else if (picked.size) clearPicked(); // The first Escape lets go of the picked cards, the next closes the browser.
      else close();
    } else if (!menuOpen() && !keysOnQuestion(event, `${spec.title} Browser`, KEYS) && !slashToSearch(event, search)) cardKeys(event);
  };
  const KEYS = [["/", "Jump to the search"], ["Ctrl+click / Shift+click", "Pick cards (Shift: every card between)"], ["Ctrl+A", "Pick every card shown"],
    ...(spec.manage ? [["Delete", "Delete the picked cards (↶ Undo brings them back)"], ["F2", "Rename the picked card"]] : []),
    ["Shift+F10 / Menu", "The picked card's menu (or right-click a card)"], ["Esc", "Let go of the picked cards, then close"], ["?", "These keys"]];
  // The keyboard (not while typing): Ctrl+A picks every card shown, Delete deletes the picked ones (↶ Undo brings them back), F2 renames the one
  // picked, the menu key (or Shift+F10) opens its menu.
  function cardKeys(event) {
    if (typingIn(event)) return;
    const one = picked.size === 1 ? files.find((entry) => entry.file === [...picked][0]) : null;
    // Ctrl+A by the key itself in a layout without Latin letters (Russian gives "ф"), and with Caps Lock.
    const selectAll = event.key.toLowerCase() === "a" || (event.code === "KeyA" && !/^[a-z]$/i.test(event.key));
    let key = event.key === "F10" && event.shiftKey ? "ContextMenu" : event.key;
    if (selectAll) key = "a";
    const action = {
      a: (event.ctrlKey || event.metaKey) && (() => { cardsByFile.forEach((_, file) => picked.add(file)); showPicked(); }),
      Delete: spec.manage && picked.size && (() => background(one ? deleteFile(one) : batchDelete())),
      F2: spec.manage && one && (() => background(renameFile(one))),
      ContextMenu: one && cardsByFile.get(one.file) && (() => menuAt(cardsByFile.get(one.file), cardItems(one))),
    }[key];
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    action();
  }
  const blurToggle = blurSwitch(() => draw());
  const stopWatching = watchDownloads((_jobs, finished) => {
    if (finished.some((job) => job.kind === kind && !ownDownloads.has(job.id))) background(reload().then(() => say("The download is done: it is in the list.")));
  });
  const stopListening = onModelsChanged((changed) => { if (changed === kind) background(reload()); }); // The store over it changed a file.
  function close() {
    stopWatching();
    stopListening();
    remember(`browser.${kind}`, { search: search.value, sort: sort.value, tag: tagFilter.value, scroll: grid.scrollTop }); // Opens where it was closed.
    stopSize();
    closeMenu();
    stopLookUp?.();
    blurToggle.dispose();
    back.remove();
    document.removeEventListener("keydown", onKey, true);
    modelsChanged(kind);
  }
  back.addEventListener("mousedown", (event) => { if (event.target === back) close(); });
  document.addEventListener("keydown", onKey, true);
  // Picked cards, for the batch bar: picked files, the last one clicked (for Shift ranges), the cards drawn (file -> element) in their order.
  const picked = new Set();
  let lastPicked = null, cardsByFile = new Map(), selecting = false;
  const batch = element("div", { class: "batch", hidden: "" });
  const selectMode = element("button", { class: "select-mode", title: "Pick cards with plain clicks (Ctrl+click and Shift+click work always)", onclick: () => {
    selecting = !selecting;
    dialog.classList.toggle("selecting", selecting);
    selectMode.classList.toggle("on", selecting);
    selectMode.textContent = selecting ? "Done" : "Select";
    if (!selecting) clearPicked();
  } }, "Select");
  function showPicked() {
    for (const [file, box] of cardsByFile) box.classList.toggle("picked", picked.has(file));
    drawBatch();
  }
  function clearPicked() {
    picked.clear();
    lastPicked = null;
    showPicked();
  }
  function togglePick(file, range) {
    const order = [...cardsByFile.keys()];
    if (range && lastPicked && order.includes(lastPicked)) { // Shift: everything between the last pick and this card.
      const [from, to] = [order.indexOf(lastPicked), order.indexOf(file)].sort((a, b) => a - b);
      order.slice(from, to + 1).forEach((item) => picked.add(item));
    } else if (picked.has(file)) picked.delete(file);
    else picked.add(file);
    lastPicked = file;
    showPicked();
  }
  function drawBatch() {
    for (const file of [...picked]) if (!files.some((entry) => entry.file === file)) picked.delete(file); // Moved or deleted meanwhile.
    batch.hidden = !picked.size;
    if (!picked.size) return batch.replaceChildren();
    const list = files.filter((entry) => picked.has(entry.file)), plural = list.length === 1 ? what : spec.plural;
    batch.replaceChildren(element("span", { class: "count" }, `${list.length} ${plural} picked · ${sizeText(sizeOf(list))}`),
      ...(list.length === 2 ? [element("button", { class: "batch-compare", title: "The two side by side: what differs is marked", onclick: () => compare(...list) }, "Compare")] : []),
      element("button", { class: "batch-star", onclick: () => background(batchFavorite(true)) }, "Star"),
      element("button", { class: "batch-unstar", onclick: () => background(batchFavorite(false)) }, "Unstar"),
      ...(spec.manage ? [element("button", { class: "batch-move", onclick: () => background(batchMove()) }, "Move…"),
        element("button", { class: "batch-delete", onclick: () => background(batchDelete()) }, "Delete")] : []),
      element("button", { class: "pick-all", title: "Pick every card shown (the search and filters apply)", onclick: () => { cardsByFile.forEach((_, file) => picked.add(file)); showPicked(); } }, "Pick all shown"),
      element("button", { class: "pick-none", title: "Let go of the picked cards (Escape)", "aria-label": "Let go of the picked cards", onclick: clearPicked }, "✕"));
  }
  // The batch actions, one file after the other; what failed is named at the end, the rest is done.
  async function eachPicked(verb, step) {
    const list = [...picked], failed = [];
    for (const [index, file] of list.entries()) {
      say(`${verb} ${index + 1} of ${list.length}: ${shortName(file)}…`);
      try { await step(file); } catch (error) { failed.push(`${shortName(file)}: ${error.message}`); }
    }
    return { done: list.length - failed.length, failed };
  }
  const report = (verb, { done, failed }, undo) => {
    const missed = failed.length ? ` Not done: ${failed.join("; ")}` : "";
    say(`${verb} ${done} ${done === 1 ? what : spec.plural}.${missed}`, undo);
  };
  async function batchFavorite(favorite) {
    const result = await eachPicked(favorite ? "Starring" : "Unstarring", async (file) => {
      await request("/modelforge/model-favorite", { method: "POST", body: JSON.stringify({ kind, file, favorite }) });
      files = files.map((item) => (item.file === file ? { ...item, favorite } : item));
    });
    draw();
    report(favorite ? "Starred" : "Unstarred", result);
  }
  async function batchMove(destination) {
    const from = new Set([...picked].map(folderOf));
    destination ??= await pickFolder({ title: `Move ${picked.size} ${picked.size === 1 ? what : spec.plural} to…`, folders: foldersOf(files), current: from.size === 1 ? [...from][0] : null });
    if (destination == null) return;
    const moves = [];
    const result = await eachPicked("Moving", async (file) => {
      if (folderOf(file) === destination) return;
      const to = [destination, pathParts(file).pop()].filter(Boolean).join("/");
      const moved = await request("/modelforge/models/rename", { method: "POST", body: JSON.stringify({ kind, file, to }), timeoutMs: null }); // A folder linked to another drive: gigabytes are copied.
      moves.push({ from: file, to: moved.to, companions: moved.companions });
      follow(file, moved.to);
    });
    picked.clear();
    await reload();
    report(`Moved to ${destination || "the top folder"}:`, result, moves.length ? () => moveBack(moves) : undefined);
  }
  // Undo a batch move: each file back to the folder it came from, with the files that went along.
  async function moveBack(moves) {
    const failed = [], left = [];
    for (const { from, to, companions } of moves) {
      try {
        const moved = await request("/modelforge/models/rename", { method: "POST", body: JSON.stringify({ kind, file: to, to: from, companions }), timeoutMs: null });
        follow(to, moved.to);
      } catch (error) {
        failed.push(`${shortName(to)}: ${error.message}`);
        left.push({ from, to, companions });
      }
    }
    await reload();
    report("Moved back", { done: moves.length - failed.length, failed }, left.length ? () => moveBack(left) : undefined);
  }
  async function batchDelete() {
    const entries = files.filter((entry) => picked.has(entry.file));
    if (!(await askConfirm(`Delete ${picked.size} ${picked.size === 1 ? what : spec.plural}, with their previews and info? ${deleteNote(entries)}`))) return;
    const undo = [], group = `${Date.now()}-${picked.size}`; // The trash keeps the whole batch together, however big.
    let forGood; // Asked once for all of them.
    const result = await eachPicked("Deleting", async (file) => {
      const entry = entries.find((item) => item.file === file);
      let deleted = await removeFile(entry, group);
      if (!deleted) {
        forGood ??= await askConfirm(`Some of the picked ${spec.plural} can't wait in the trash. Delete them all the same? ${deleteNote([{ undoable: false }])}`);
        deleted = forGood && await removeFile({ ...entry, undoable: false }, group);
      }
      if (!deleted) throw new Error("kept, as ↶ Undo could not bring it back");
      if (deleted.undo) undo.push(deleted.undo);
    });
    picked.clear();
    await reload();
    report("Deleted", result, undo.length ? () => restore(undo) : null); // null: nothing of this batch can be undone, nor an earlier change.
  }
  // The node's list and the marked card follow a file to its new name.
  function follow(from, to) {
    if (target?.model?.value === from) setWidget(node, target.model, to);
    if (selectedFile === from) selectedFile = to;
  }
  function replaceEntry(entry) {
    if (!entry) return;
    files = files.map((file) => (file.file === entry.file ? entry : file));
  }
  function useFile(file) {
    setWidget(node, target.model, file);
    selectedFile = file;
    say(`${shortName(file)} is now in ${target.model.name}.`);
    draw();
  }
  const storeUse = (shown) => (target?.model && shown.kind === kind ? useFile : null); // Use in the store: for this node's list.
  // Duplicates: the same file (the same sha256, known once looked up) under other names, or other versions of one Civitai model for the same base model.
  // Who is whose copy or version, worked out once per draw (draw() calls indexFiles first): asked for each card, a scan of every file was N² a draw.
  let bySha = new Map(), byModel = new Map(), versionIds = new Set();
  const modelKey = (entry) => `${entry.model_id} ${entry.base_model} ${entry.model_size}`; // A 2.9B version is no newer 2B one.
  function indexFiles() {
    const add = (map, key, entry) => map.set(key, [...(map.get(key) ?? []), entry]);
    bySha = new Map();
    byModel = new Map();
    versionIds = new Set(files.map((entry) => entry.version_id));
    for (const entry of files) {
      if (entry.sha256) add(bySha, entry.sha256, entry);
      if (entry.model_id) add(byModel, modelKey(entry), entry);
    }
  }
  const versionsOf = (entry) => (entry.model_id ? (byModel.get(modelKey(entry)) ?? []).filter((other) => other.version_id !== entry.version_id) : []);
  const hasTwin = (entry) => copiesOf(entry).length > 0 || versionsOf(entry).length > 0;
  const twinGroup = (entry) => (versionsOf(entry).length ? modelKey(entry) : entry.sha256);
  // Copies and versions next to each other, the newest version first.
  const byTwins = (order) => (a, b) => twinGroup(a).localeCompare(twinGroup(b)) || (b.published || "").localeCompare(a.published || "") || order(a, b);
  const copiesOf = (entry) => (entry.sha256 ? (bySha.get(entry.sha256) ?? []).filter((other) => other !== entry) : []);
  const hasUpdate = (entry) => !!entry.newer && !versionIds.has(entry.newer.id); // A newer version on Civitai that isn't here yet (then it is a duplicate).
  const sizeOf = (list) => list.reduce((sum, entry) => sum + entry.size, 0);
  // The rows of the tree that aren't folders, picked as one: what they show. The ones worth a look are only there when they have files.
  const FAVORITES = "\u0002favorites", DUPES = "\u0002dupes";
  const VIEWS = new Map([
    [FAVORITES, { name: "Favorites", class: "favs", title: "Your favorites (☆ on a card)", test: (entry) => entry.favorite }],
    ["\u0002updates", { name: "Updates", class: "only-updates", title: `The ${spec.plural} with a newer version on Civitai (known once looked up)`, test: hasUpdate, look: true }],
    [DUPES, { name: "Duplicates", class: "only-dupes", title: `The ${spec.plural} that are the same file as another, or an older or newer version of one (known once looked up)`, test: hasTwin, look: true }],
    ["\u0002fresh", { name: "Not looked up", class: "only-fresh", title: `The ${spec.plural} Civitai wasn't asked about yet: their name, base model, updates and duplicates aren't known`, test: (entry) => !entry.checked, look: true }],
  ]);
  // ⇆ Compare: two side by side, what differs marked (Ctrl+click two cards, then Compare; a duplicate's line; or a card's menu with one other picked).
  function compare(a, b) {
    if (!a || !b) return;
    const facts = [["File", (entry) => entry.file], ["Name", (entry) => entry.name || "—"], ["Size", (entry) => `${(entry.size / 1024 ** 2).toFixed(1)} MB`],
      ["Base model", (entry) => entry.base_model || "—"], ["Trigger words", (entry) => entry.trigger_words.join(", ") || "—"], ["Your settings", (entry) => entry.settings || "—"],
      ["Tags", (entry) => (entry.tags ?? []).join(", ") || "—"], ["Downloads", (entry) => entry.stats?.downloads?.toLocaleString() ?? "—"],
      ["Likes", (entry) => entry.stats?.likes?.toLocaleString() ?? "—"], ["Creator", (entry) => entry.creator || "—"], ["Updated", (entry) => (entry.updated ? dateText(entry.updated) : "—")],
      ["Newer version", (entry) => entry.newer?.name ?? "—"], ["Civitai", (entry) => (entry.checked ? (entry.found ? "found" : "not on Civitai") : "not looked up")]];
    const backdrop = element("div", { class: "dfcmp-back" });
    const shut = () => { backdrop.remove(); document.removeEventListener("keydown", onCompareKey, true); };
    const onCompareKey = (event) => { if (asking()) return; if (event.key === "Escape") { event.stopPropagation(); shut(); } };
    backdrop.addEventListener("mousedown", (event) => { if (event.target === backdrop) shut(); });
    document.addEventListener("keydown", onCompareKey, true);
    backdrop.append(element("div", { class: "dfcmp" },
      element("h2", {}, `Compare ${spec.plural}`, element("button", { class: "close-compare", title: "Close (Esc)", "aria-label": "Close", onclick: shut }, "✕")),
      ...(a.sha256 && a.sha256 === b.sha256 ? [element("div", { class: "same" }, "The same file (the same hash) under two names: one of them can go.")] : []),
      element("table", {}, element("tr", {}, element("th"), element("td", {}, picture(a)), element("td", {}, picture(b))),
        ...facts.map(([label, value]) => element("tr", { class: value(a) === value(b) ? "" : "diff" }, element("th", {}, label), element("td", {}, value(a)), element("td", {}, value(b)))))));
    document.body.append(backdrop);
  }
  // The card's menu: ⋯, a right-click or the menu key.
  function cardItems(entry) {
    const other = picked.size === 1 && !picked.has(entry.file) ? files.find((item) => item.file === [...picked][0]) : null;
    const extra = [
      [picked.has(entry.file) ? "☑ Let go of it" : "☐ Pick it", () => togglePick(entry.file)],
      ...(other ? [[`⇆ Compare with ${shortName(other.file)}`, () => compare(other, entry)]] : []),
      ...copiesOf(entry).map((copy) => [`⧉ Compare with its copy ${shortName(copy.file)}`, () => compare(entry, copy)]),
      ...versionsOf(entry).map((version) => [`⧉ Compare with the version ${shortName(version.file)}`, () => compare(entry, version)]),
    ];
    return fileItems(spec, entry, { actions, say, update, newer: hasUpdate(entry) && spec.civitai !== false, extra });
  }
  // What there is to do about a file, a line each; a click does it (or asks, where it is a download).
  function notesOf(entry) {
    const note = (type, text, title, onclick) => element("button", { class: `note ${type}`, title, onclick }, text);
    const notes = [];
    if (hasUpdate(entry)) {
      const { name, url } = entry.newer;
      notes.push(note("newer", `${name} is out`, `A newer version is on Civitai: ${name}`, (event) => menuAt(event.currentTarget, [
        ...(spec.civitai === false ? [] : [[`⬇ Download ${name} next to it`, () => downloadNewer(entry)]]), [`See ${name} on Civitai ↗`, () => openLink(url)]])));
    }
    const copies = copiesOf(entry), versions = versionsOf(entry);
    if (copies.length) notes.push(note("dupe", `Same file as ${copies.map((copy) => shortName(copy.file)).join(", ")}`, `The same file (the same hash) as ${copies.map((copy) => copy.file).join(", ")}: one of them can go. Click to compare`, () => compare(entry, copies[0])));
    if (versions.length) {
      const { text, other } = versionNote(entry, versions);
      notes.push(note("dupe", text, `${text}: versions of one model on Civitai. They can be for different uses (another size, a turbo): click to compare them`, () => compare(entry, other)));
    }
    if (!entry.checked) {
      notes.push(note("fresh", "Not looked up yet", "Look it up on Civitai, by its hash", (event) => {
        event.currentTarget.disabled = true; // The answer draws the card again.
        background(askCivitai(spec, entry, { say, update }));
      }));
    }
    return notes;
  }
  function card(entry) {
    const used = entry.file === target?.model?.value, name = entry.name || shortName(entry.file);
    const facts = [sizeText(entry.size), ...(entry.stats ? [`${compact(entry.stats.likes ?? 0)} likes`] : []), ...(entry.checked && !entry.found ? ["Not on Civitai"] : [])];
    const use = element("button", { class: "use", onclick: () => useFile(entry.file) }, used ? "In use" : "Use");
    use.disabled = used;
    const info = element("button", { class: "info", onclick: () => infoThen(kind, entry.file, async () => update((await fetchList(kind, entry.file))[0])) }, "Info");
    const more = element("button", { class: "more", title: "More (or right-click the card)", "aria-label": `More for ${name}`, onclick: () => menuAt(more, cardItems(entry)) }, "⋯");
    const box = element("div", { class: "card" + (entry.file === selectedFile ? " sel" : "") },
      picture(entry),
      element("div", { class: "body" },
        element("div", { class: "title", title: name }, name),
        element("div", { class: "muted file", title: entry.file }, entry.file),
        element("div", { class: "muted facts" }, facts.join(" · ")),
        ...(entry.settings ? [element("div", { class: "muted own", title: `Your recommended settings, from Model info: ${entry.settings}` }, `⚙ ${entry.settings}`)] : []),
        ...notesOf(entry),
        element("div", { class: "buttons" }, ...(target?.model ? [use] : []), info, more)));
    if (spec.manage) dragSource(box, kind, entry.file);
    withMenu(box, () => cardItems(entry));
    box.classList.toggle("picked", picked.has(entry.file));
    box.addEventListener("click", (event) => { // Picking: Ctrl (⌘) or Shift, or any click in Select mode; not on the card's buttons.
      if (event.target.closest("button, .blur") || !(selecting || event.ctrlKey || event.metaKey || event.shiftKey)) return;
      event.preventDefault();
      togglePick(entry.file, event.shiftKey);
    });
    cardsByFile.set(entry.file, box);
    return box;
  }
  // Update and Delete: the server moves or removes the file with its companions; the loader lists are refreshed, and a loader of this browser that
  // used the file follows it to its new name.
  async function reload() {
    files = await fetchList(kind);
    read = true;
    draw();
    background(app.refreshComboInNodes?.());
  }
  function matches(entry) {
    const view = VIEWS.get(folder);
    const placeOk = view ? view.test(entry) : inFolder(entry, folder);
    const baseOk = !base.value || (entry.base_model === base.value);
    const tagOk = !tagFilter.value || (entry.tags ?? []).includes(tagFilter.value);
    return placeOk && baseOk && tagOk && matchesSearch(entry, search.value);
  }
  // Folders open in the tree, kept per kind between openings (and reloads) in this browser. Subfolders start closed; ▸ opens one, and the folder
  // picked in the tree is opened to.
  const openKey = `modelforge.browser.${kind}.open`;
  const opened = (() => { try { return new Set(JSON.parse(localStorage.getItem(openKey)) || []); } catch { return new Set(); } })();
  const keepOpened = () => { try { localStorage.setItem(openKey, JSON.stringify([...opened])); } catch { /* No storage: open only for this visit. */ } };
  const openTo = (path) => {
    const parts = path ? path.split("/") : [];
    parts.slice(0, -1).forEach((_, index) => opened.add(parts.slice(0, index + 1).join("/")));
  };
  // A row of the tree; path: a folder or one of VIEWS.
  const treeRow = (path, name, count, { title, depth = 0, before = [], type = "" }) => element("div", { class: `row ${type}${path === folder ? " sel" : ""}`, "data-path": path,
    style: `padding-left:${10 + depth * 12}px`, title, onclick: () => { folder = path; draw(); } }, ...before, element("span", { class: "name" }, name), element("span", { class: "muted" }, count));
  const viewRow = ([path, view]) => treeRow(path, view.name, files.filter((entry) => view.test(entry)).length, { title: view.title, type: view.class });
  const treePart = (title, ...tools) => element("div", { class: "part" }, element("span", {}, title), ...tools);
  function drawTree() {
    const counts = new Map([["", files.length]]);
    const sizes = new Map([["", sizeOf(files)]]); // The space each folder takes.
    for (const entry of files) {
      const parts = pathParts(entry.file).slice(0, -1);
      parts.forEach((_, index) => { const path = parts.slice(0, index + 1).join("/"); counts.set(path, (counts.get(path) ?? 0) + 1); sizes.set(path, (sizes.get(path) ?? 0) + entry.size); });
    }
    const folders = [...counts.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b));
    const parents = new Set(folders.map((path) => path.split("/").slice(0, -1).join("/")).filter(Boolean));
    openTo(folder);
    const shown = folders.filter((path) => { // Every folder above it open.
      const parts = path.split("/");
      return parts.slice(0, -1).every((_, index) => opened.has(parts.slice(0, index + 1).join("/")));
    });
    const toggle = (path) => { if (opened.has(path)) opened.delete(path); else opened.add(path); keepOpened(); drawTree(); };
    const tools = parents.size ? [
      element("button", { class: "open-all", title: "Open every folder", onclick: () => { parents.forEach((path) => opened.add(path)); keepOpened(); drawTree(); } }, "Expand all"),
      element("button", { class: "close-all", title: "Close every folder", onclick: () => { opened.clear(); keepOpened(); drawTree(); } }, "Collapse all")] : [];
    const twistOf = (path) => (parents.has(path)
      ? element("span", { class: "twist", title: opened.has(path) ? "Close the folder" : "Open the folder", onclick: (event) => { event.stopPropagation(); toggle(path); } }, opened.has(path) ? "▾" : "▸")
      : element("span", { class: "twist" }));
    const folderRow = (path) => {
      const count = counts.get(path), held = `${count} ${count === 1 ? what : spec.plural}, ${sizeText(sizes.get(path))} on the disk.`;
      const row = treeRow(path, path ? path.split("/").pop() : `All ${spec.plural}`, count, { title: spec.manage ? `${held} Drop a card here to move it to ${path || "the top folder"}` : held,
        depth: path ? path.split("/").length - 1 : 0, before: path && parents.size ? [twistOf(path)] : [] });
      if (spec.manage) { // A card dropped on a folder moves there; on "All", to the top folder.
        dropTarget(row, kind, (file) => {
          if (picked.has(file) && picked.size > 1) return background(batchMove(path)); // A picked card takes the other picked ones along.
          const entry = files.find((item) => item.file === file);
          if (entry) background(moveFile(entry, path));
        });
      }
      return row;
    };
    const worth = [...VIEWS].filter(([, view]) => view.look && files.some((entry) => view.test(entry)));
    tree.replaceChildren(treePart("Library"), folderRow(""), viewRow([FAVORITES, VIEWS.get(FAVORITES)]),
      ...(shown.length ? [treePart("Folders", ...tools), ...shown.map(folderRow)] : []),
      ...(worth.length ? [treePart("Worth a look"), ...worth.map(viewRow)] : []));
  }
  function draw() {
    indexFiles();
    const view = VIEWS.get(folder);
    if (view?.look && !files.some((entry) => view.test(entry))) folder = ""; // Nothing left there: its row goes.
    const bases = basesOf(files);
    const chosen = base.value;
    base.replaceChildren(element("option", { value: "" }, "All base models"),
      ...bases.map((name) => element("option", { value: name }, name)));
    base.value = bases.includes(chosen) ? chosen : "";
    const tagCounts = new Map();
    for (const tag of files.flatMap((entry) => entry.tags ?? [])) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    const chosenTag = tagFilter.value;
    tagFilter.replaceChildren(element("option", { value: "" }, "All tags"), ...[...tagCounts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag, count]) => element("option", { value: tag }, `${tag} (${count})`)));
    tagFilter.value = tagCounts.has(chosenTag) ? chosenTag : "";
    tagFilter.hidden = !tagCounts.size; // Nothing looked up yet: no tags to pick.
    const shown = files.filter(matches).sort(folder === DUPES ? byTwins(ORDERS[sort.value]) : ORDERS[sort.value]);
    place.textContent = VIEWS.get(folder)?.name ?? (folder || `All ${spec.plural}`);
    total.textContent = shown.length ? `${shown.length} · ${sizeText(sizeOf(shown))}` : "";
    cardsByFile = new Map();
    grid.replaceChildren(...(shown.length ? shown.map(card) : [element("div", { class: "muted" }, files.length ? `No ${what} matches.` : `No ${what} files: put them in ComfyUI/models/${kind}.`)]));
    const missing = files.filter((entry) => !entry.checked).length;
    lookAll.textContent = missing ? `Look up all (${missing})` : "All looked up";
    lookAll.disabled = !missing && !stopLookUp;
    drawTree();
    drawBatch();
  }
  lookAll.addEventListener("click", async () => {
    if (stopLookUp) return stopLookUp();
    let stopped = false;
    stopLookUp = () => { stopped = true; };
    lookAll.textContent = "Stop";
    const queue = files.filter((entry) => !entry.checked).map((entry) => entry.file), failed = [];
    for (const [index, file] of queue.entries()) {
      if (stopped) break;
      say(`Looking up ${index + 1} of ${queue.length}: ${shortName(file)} (hashing a large file takes a few seconds)…`);
      try {
        const { entry, problem } = await lookUp(kind, file);
        replaceEntry(entry);
        if (problem) failed.push(`${shortName(file)}: ${problem}`);
      } catch (error) { failed.push(`${shortName(file)}: ${error.message}`); }
      if (back.isConnected) draw(), (lookAll.textContent = "Stop");
    }
    stopLookUp = null;
    if (back.isConnected) {
      const notDone = failed.length ? ` ${failed.length} not looked up: ${failed.slice(0, 3).join(" ")}${failed.length > 3 ? " …" : ""}` : "";
      say(`${stopped ? "Stopped." : "Done."}${notDone}`);
      draw();
    }
  });
  for (const input of [search, base, tagFilter, sort]) input.addEventListener(input === search ? "input" : "change", draw);
  const hint = target?.model ? `Use puts a ${what} in ${target.model.name}.` : "";
  const heading = element("h2", {}, spec.plural[0].toUpperCase() + spec.plural.slice(1)), dialog = element("div", { class: "dflb" });
  const place = element("h3"), total = element("span", { class: "muted total" });
  const stopSize = keepSize(dialog, `browser.${kind}`, heading);
  back.append(dialog);
  dialog.append(
    element("div", { class: "top head" }, heading, search, blurToggle, keysButton(`${spec.title} Browser`, KEYS),
      ...(spec.manage && spec.civitai !== false ? [element("button", { class: "go find", title: `Search Civitai and download ${spec.plural} into models/${kind}`, onclick: () => background(openStore(spec, read ? files : null, storeUse)) }, "＋ Find on Civitai")] : []),
      element("button", { class: "close", title: "Close (Esc)", "aria-label": "Close", onclick: close }, "✕")),
    element("div", { class: "main" }, element("div", { class: "side" }, tree, lookAll),
      element("div", { class: "cards" }, element("div", { class: "top filters" }, place, total, base, tagFilter, sort, sizeSlider(grid, "browser"), selectMode), batch, status, grid)));
  const last = recall(`browser.${kind}`);
  search.value = typeof last.search === "string" ? last.search : "";
  if ([...sort.options].some((option) => option.value === last.sort)) sort.value = last.sort;
  document.body.append(back);
  say("Loading…");
  try {
    files = await fetchList(kind);
    read = true;
    say(hint);
  } catch (error) {
    say(`Could not list the ${spec.plural}: ${error.message}`);
  }
  draw();
  if (typeof last.tag === "string" && last.tag) { // The tags are known once the list is drawn.
    tagFilter.value = last.tag;
    if (tagFilter.value) draw();
  }
  background(updatesRunning()?.then((answer) => { if (answer?.checked && back.isConnected) return reload(); })); // Opened before the check at the start is done.
  search.focus();
  search.setSelectionRange(search.value.length, search.value.length);
  const selectedCard = grid.querySelector(".card.sel");
  if (selectedCard) selectedCard.scrollIntoView({ block: "center" }); // The node's model, else where the browser was.
  else scrollBack(grid, last.scroll);
}

app.registerExtension({
  name: "ModelForge.ModelBrowser",
  getNodeMenuItems(node) {
    return BROWSERS.flatMap((spec) => {
      const targets = targetsOf(node, spec);
      return targets.map((target) => ({ content: "Browse " + spec.plural + (targets.length > 1 ? " (" + target.model.name + ")" : ""),
        callback: () => openBrowser(node, spec, target) }));
    });
  },
});

