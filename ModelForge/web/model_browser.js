import { app } from "../../scripts/app.js";
import { sizeSlider } from "./card_size.js";
import { watchDownloads } from "./civitai.js";
import { openStore } from "./model_store.js";
import { BROWSERS, ORDERS, SORTS, basesOf, deleteNote, fetchList, fileActions, folderOf, foldersOf, inFolder, infoThen, lookUp, matchesSearch, modelsChanged, onModelsChanged, pathParts,
  pictureOf, setWidget, shortName, sizeText, statusLine, targetOf, targetsOf } from "./model_files.js";
import { request } from "./comfy.js";
import { dragSource, dropTarget, pickFolder } from "./move_dialog.js";
import { addStyleOnce, askConfirm, asking, background, element, openLink } from "./dom.js";
import { blurSwitch } from "./media.js";
import { dateText, statsChips } from "./civitai_meta.js";
import { keepSize, recall, remember, scrollBack } from "./window_memory.js";
import { updatesRunning } from "./updates.js";
import { closeMenu, keysButton, keysOnQuestion, menuAt, menuOpen, slashToSearch, typingIn, withMenu } from "./menu.js";

// Model browsers (node menu): LoRA, Checkpoint, Diffusion Model, Text Encoder and VAE Browser. The model files as cards with a preview, name, base model and trigger words from Civitai
// (looked up by the file's hash, as in Model info), a folder tree, search and filters. What a card's button does depends on the node it was opened
// from: "Use" puts the file in a loader's list. The browsers also manage the files (manage: true): ＋ Find on Civitai downloads new ones (civitai.js),
// ✎ renames one, ⇄ moves one to another folder (or drag its card onto a folder in the tree) and 🗑 deletes one, with its preview and Model info.
// ☆ on a card makes it a favorite (kept in its Model info, so it goes with the file); ★ Favorites in the tree shows only those.
// Several at once: Ctrl+click picks cards (Shift+click a range, or ☐ Select to pick with plain clicks), and the bar above the cards stars, moves
// or deletes all of them; dragging a picked card onto a folder moves every picked one.
const STYLE = `
.dflb-back{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:10000;display:flex;align-items:center;justify-content:center}
.dflb{background:#353535;color:#ddd;border:1px solid #555;border-radius:10px;width:min(1400px,96vw);height:min(900px,92vh);display:flex;flex-direction:column;padding:14px 16px;font:14px system-ui,sans-serif;box-shadow:0 10px 40px #000a;box-sizing:border-box}
.dflb h2{margin:0 0 10px;font-size:20px;color:#fff}.dflb .top{display:flex;gap:8px;margin-bottom:10px;align-items:center;flex-wrap:wrap}
.dflb input,.dflb select{background:#262626;color:#eee;border:1px solid #555;border-radius:4px;padding:6px 8px;font:inherit}.dflb .top input:not([type]){flex:1;min-width:160px}
.dflb button{background:#222;color:#eee;border:1px solid #666;border-radius:6px;padding:5px 12px;cursor:pointer;font:inherit}.dflb button:hover{background:#2c2c2c}
.dflb button:disabled{opacity:.5;cursor:default}.dflb button.go{border-color:#4a7a4a;color:#bfe8bf}
.dflb .main{display:flex;gap:12px;flex:1;min-height:0}.dflb .tree{width:230px;flex:none;overflow:auto;border:1px solid #4a4a4a;border-radius:6px;padding:6px}
.dflb .tree .row{display:flex;align-items:center;gap:6px;padding:3px 6px;border-radius:4px;cursor:pointer}.dflb .tree .row:hover{background:#2c2c2c}
.dflb .tree .row.sel{background:#2f3f55}.dflb .tree .twist{width:14px;flex:none;color:#999;text-align:center}.dflb .tree .twist:hover{color:#fff}
.dflb .tree .tools{display:flex;gap:6px;margin-bottom:6px}.dflb .tree .tools button{flex:1}.dflb .tree .row.drop{background:#35584a;outline:1px dashed #8fd0a8}
.dflb .pic .fav{position:absolute;right:6px;top:6px;background:#000a;border:none;border-radius:5px;color:#ddd;font-size:18px;line-height:1;padding:3px 6px}
.dflb .pic .fav.on{color:#ffd24a}.dflb .dupe{color:#f0c674;font-size:12px}.dflb button.only-dupes.on{border-color:#f0c674;color:#f0c674}
.dfcmp-back{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:10003;display:flex;align-items:center;justify-content:center}
.dfcmp{background:#353535;color:#ddd;border:1px solid #555;border-radius:10px;width:min(1000px,95vw);max-height:90vh;overflow:auto;padding:14px 16px;font:14px system-ui,sans-serif;box-shadow:0 10px 40px #000a;box-sizing:border-box}
.dfcmp h2{margin:0 0 10px;font-size:20px;color:#fff;display:flex;justify-content:space-between}.dfcmp table{width:100%;border-collapse:collapse;table-layout:fixed}
.dfcmp th{width:140px;text-align:left;color:#999;font-weight:500;vertical-align:top;padding:5px 6px}.dfcmp td{vertical-align:top;padding:5px 6px;border-left:1px solid #444;word-break:break-word}
.dfcmp tr{border-top:1px solid #444}.dfcmp tr.diff td{background:#3a3424}.dfcmp .pic{position:relative;height:200px}.dfcmp .pic img,.dfcmp .pic video{max-height:200px;max-width:100%;border-radius:6px}
.dfcmp .same{color:#f0c674;margin-bottom:8px}.dflb .card.picked{border-color:#ffd24a;box-shadow:0 0 0 2px #ffd24a}
.dflb .card.picked .pic::after{content:"✓";position:absolute;left:6px;bottom:6px;background:#ffd24a;color:#222;border-radius:50%;width:22px;height:22px;display:flex;align-items:center;justify-content:center;font-weight:700}
.dflb .batch{display:flex;gap:6px;align-items:center;flex-wrap:wrap;background:#3d3a2a;border:1px solid #6b5e2c;border-radius:6px;padding:5px 8px;margin-bottom:8px}
.dflb .batch[hidden]{display:none}.dflb .batch .count{font-weight:600;color:#ffd24a;margin-right:6px}.dflb .batch button{padding:3px 10px;font-size:13px}
.dflb button.select-mode.on{border-color:#ffd24a;color:#ffd24a}.dflb .cards{flex:1;display:flex;flex-direction:column;min-width:0;min-height:0}.dflb .cards .grid{min-height:0}.dflb .pic .fav:hover{background:#000d}.dflb .tree .row.favs .name{color:#ffd24a}.dflb .tree .row .name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dflb .tree button{padding:0 6px;font-size:12px}
.dflb .grid{flex:1;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(calc(200px*var(--df-cards,1)),100%),1fr));gap:10px;align-content:start;grid-auto-rows:max-content}
.dflb .card{background:#2a2a2a;border:1px solid #474747;border-radius:8px;overflow:hidden;display:flex;flex-direction:column}.dflb .card.sel{border-color:#6a9ad8}
.dflb .pic{aspect-ratio:3/4;background:#1e1e1e;display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative}
.dflb .pic img,.dflb .pic video{width:100%;height:100%;object-fit:cover;display:block}.dflb .pic .none{font-size:40px;opacity:.35}
.dflb .blur{filter:blur(22px);cursor:pointer}.dflb .base{position:absolute;left:6px;top:6px;background:#35584acc;color:#c8f0dc;border-radius:4px;padding:1px 6px;font-size:12px;font-weight:600}
.dflb .body{padding:7px 8px;display:flex;flex-direction:column;gap:5px;flex:1}.dflb .title{font-weight:600;color:#fff;word-break:break-word}
.dflb .muted{color:#999;font-size:12px;word-break:break-all}.dflb .words span{display:inline-block;background:#262626;border:1px solid #555;border-radius:4px;padding:0 5px;margin:0 3px 3px 0;font-size:12px;cursor:copy}
.dflb .byline{color:#999;font-size:12px}.dflb .ctags{display:flex;flex-wrap:wrap;gap:3px}.dflb .ctags span{background:#3a3a3a;color:#ccc;border-radius:4px;padding:0 5px;font-size:11px;text-transform:uppercase;cursor:pointer}
.dflb .ctags span:hover{background:#4a4a4a;color:#fff}.dflb .ctags span.on{background:#2f3f55;color:#cfe2ff}.dflb .stats{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
.dflb .stats .stat{background:#232323;border:1px solid #444;border-radius:4px;padding:0 5px;font-size:12px;font-weight:600;color:#ddd}
.dflb .stats a.newer{background:#2c4a2c;border:1px solid #4a7a4a;color:#bfe8bf;border-radius:4px;padding:0 5px;font-size:12px;text-decoration:none}
.dflb .buttons{display:flex;gap:5px;flex-wrap:wrap;margin-top:auto}.dflb .buttons button{padding:3px 8px;font-size:12px}.dflb .tree .row .size{color:#888;font-size:11px;white-space:nowrap}.dflb .status{color:#9c9;font-size:13px;min-height:18px}.dflb .status button.more-action{margin-left:6px;padding:0 8px;font-size:12px}.dflb button.only-updates.on{border-color:#7fd4ff;color:#7fd4ff}.dflb .status button.undo{margin-left:10px;padding:0 8px;font-size:12px}
`;
const addStyle = () => addStyleOnce("dflb-style", STYLE);
// What a card says of the other versions of its model that are here: that it is an older one, when a newer is, else the newer (or, when its date or
// theirs isn't known, just another).
function versionNote(entry, others) {
  const names = (list) => list.map((other) => other.file).join(", ");
  const dated = entry.published ? others.filter((other) => other.published) : [];
  const newer = dated.filter((other) => other.published > entry.published), older = dated.filter((other) => other.published < entry.published);
  if (newer.length) return `⧉ An older version of ${names(newer)}`;
  return older.length ? `⧉ A newer version of ${names(older)}` : `⧉ Another version of ${names(others)}`;
}

// target: what the buttons do (targetOf for a node's menu).
export async function openBrowser(node, spec, target = targetOf(node, spec)) {
  addStyle();
  const { kind } = spec;
  const what = spec.one;
  let files = [], folder = "", selectedFile = target?.model?.value, stopLookUp = null;
  const search = element("input", { placeholder: "Search by file, name, trigger word, tag or creator…" });
  const base = element("select", {}, element("option", { value: "" }, "All base models"));
  const FAVORITES = "\u0002favorites"; // The ★ Favorites row of the tree, as the picked "folder".
  const sort = element("select", {}, ...SORTS.map(([value, label]) => element("option", { value }, label)));
  const tagFilter = element("select", { class: "tag-filter", title: "Civitai's tags of the models looked up" }, element("option", { value: "" }, "All tags"));
  const { status, say } = statusLine();
  const { renameFile, moveFile, deleteFile, removeFile, restore, setFavorite, downloadNewer, ownDownloads } = fileActions(spec, { files: () => files, reload, follow, say,
    update: (entry) => { replaceEntry(entry); draw(); } });
  const picture = (entry) => pictureOf(spec, entry, setFavorite);
  const tree = element("div", { class: "tree" });
  const grid = element("div", { class: "grid" });
  const lookAll = element("button", { title: `Compute the hash of every ${what} not looked up yet and ask Civitai about it, one by one` }, "Look up all on Civitai");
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
    selectMode.classList.toggle("on", selecting);
    selectMode.textContent = selecting ? "☑ Selecting" : "☐ Select";
  } }, "☐ Select");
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
    const plural = picked.size === 1 ? what : spec.plural;
    batch.replaceChildren(element("span", { class: "count" }, `${picked.size} ${plural} picked`),
      ...(picked.size === 2 ? [element("button", { class: "batch-compare", title: "The two side by side: what differs is marked", onclick: () => compare(...[...picked].map((file) => files.find((entry) => entry.file === file))) }, "⇆ Compare")] : []),
      element("button", { class: "batch-star", onclick: () => background(batchFavorite(true)) }, "★ Star"),
      element("button", { class: "batch-unstar", onclick: () => background(batchFavorite(false)) }, "☆ Unstar"),
      ...(spec.manage ? [element("button", { class: "batch-move", onclick: () => background(batchMove()) }, "⇄ Move…"),
        element("button", { class: "batch-delete", onclick: () => background(batchDelete()) }, "🗑 Delete")] : []),
      element("span", { style: "flex:1" }),
      element("button", { class: "pick-all", title: "Pick every card shown (the search and filters apply)", onclick: () => { cardsByFile.forEach((_, file) => picked.add(file)); showPicked(); } }, "Pick all shown"),
      element("button", { class: "pick-none", title: "Let go of the picked cards (Escape)", onclick: clearPicked }, "✕ Clear"));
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
  function action(entry) {
    if (target?.model) {
      const use = element("button", { class: "go", onclick: () => useFile(entry.file) }, entry.file === target.model.value ? "In use" : "Use");
      use.disabled = entry.file === target.model.value;
      return [use];
    }
    return [];
  }
  // From the model's Civitai page: its counts, a newer version than yours, who made it and when it was updated, its tags (a click filters by one).
  function civitaiFacts(entry) {
    const facts = [];
    const newer = hasUpdate(entry) ? [element("a", { class: "newer", href: entry.newer.url, target: "_blank", rel: "noopener", title: `A newer version is on Civitai: ${entry.newer.name}` },
      `🆕 ${entry.newer.name}`)] : [];
    if (entry.stats || newer.length) facts.push(element("div", { class: "stats" }, ...statsChips(entry.stats), ...newer));
    const byline = [entry.creator && `by ${entry.creator}`, entry.updated && `updated ${dateText(entry.updated)}`].filter(Boolean).join(" · ");
    if (byline) facts.push(element("div", { class: "byline" }, byline));
    if (entry.tags?.length) {
      facts.push(element("div", { class: "ctags" }, ...entry.tags.slice(0, 6).map((tag) => element("span", { class: tag === tagFilter.value ? "on" : "",
        title: tag === tagFilter.value ? "Showing this tag: click for all tags" : `Show only the ${what} files tagged ${tag}`,
        onclick: () => { tagFilter.value = tag === tagFilter.value ? "" : tag; draw(); } }, tag)),
      ...(entry.tags.length > 6 ? [element("span", { title: entry.tags.slice(6).join(", ") }, `+${entry.tags.length - 6}`)] : [])));
    }
    return facts;
  }
  // ⧉ Duplicates: the same file (the same sha256, known once looked up) under other names, or other versions of one Civitai model for the same base
  // model; the toolbar button shows only them, side by side.
  let onlyDupes = false;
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
  const dupesButton = element("button", { class: "only-dupes", title: `Show only the ${spec.plural} that are the same file as another, or an older or newer version of one (known once looked up: Look up all)`, onclick: () => {
    onlyDupes = !onlyDupes;
    draw();
    if (onlyDupes) {
      const unknown = files.filter((entry) => !entry.sha256).length, rest = unknown ? ` ${unknown} not looked up yet: Look up all hashes them.` : "";
      say(`${files.filter(hasTwin).length} ${spec.plural} are the same file as another, or another version of one.${rest}`);
    }
  } }, "⧉ Duplicates");
  // 🆕 Updates: only the ones with a newer version on Civitai (known once looked up) that isn't here yet (then it is ⧉); ⬇ in a card's menu downloads
  // it next to the old one.
  let onlyUpdates = false;
  const hasUpdate = (entry) => !!entry.newer && !versionIds.has(entry.newer.id);
  const updatesButton = element("button", { class: "only-updates", title: `Show only the ${spec.plural} with a newer version on Civitai (known once looked up)`, onclick: () => {
    onlyUpdates = !onlyUpdates;
    draw();
  } }, "🆕 Updates");
  // ⇆ Compare: two side by side, what differs marked (Ctrl+click two cards, then ⇆ Compare; or a card's menu with one other picked).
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
      element("h2", {}, `⇆ Compare ${spec.plural}`, element("button", { class: "close-compare", onclick: shut }, "✕")),
      ...(a.sha256 && a.sha256 === b.sha256 ? [element("div", { class: "same" }, "⧉ The same file (the same hash) under two names: one of them can go.")] : []),
      element("table", {}, element("tr", {}, element("th"), element("td", {}, picture(a)), element("td", {}, picture(b))),
        ...facts.map(([label, value]) => element("tr", { class: value(a) === value(b) ? "" : "diff" }, element("th", {}, label), element("td", {}, value(a)), element("td", {}, value(b)))))));
    document.body.append(backdrop);
  }
  // The card's right-click menu (and the menu key): everything its buttons do, and more.
  function cardItems(entry) {
    const box = cardsByFile.get(entry.file), button = (selector) => box?.querySelector(selector);
    const other = picked.size === 1 && !picked.has(entry.file) ? files.find((item) => item.file === [...picked][0]) : null;
    return [
      ...action(entry).map((go) => [go.textContent, () => go.click()]),
      ["🛈 Info", () => button(".buttons .info")?.click()],
      [entry.checked ? "↻ Look up on Civitai again" : "🔍 Look up on Civitai", () => button(".buttons .look-up")?.click()],
      ...(entry.url ? [["Civitai ↗", () => openLink(entry.url)]] : []),
      [entry.favorite ? "☆ Remove the star" : "★ Add to favorites", () => setFavorite(entry, !entry.favorite)],
      ["📋 Copy the file name", () => { background(navigator.clipboard?.writeText(entry.file)); say(`Copied ${entry.file}.`); }],
      [picked.has(entry.file) ? "☑ Let go of it" : "☐ Pick it", () => togglePick(entry.file)],
      ...(other ? [[`⇆ Compare with ${shortName(other.file)}`, () => compare(other, entry)]] : []),
      ...(hasUpdate(entry) && spec.manage && spec.civitai !== false ? [[`⬇ Download ${entry.newer.name} next to it`, () => downloadNewer(entry), "The newer version from Civitai, into the same folder; then the old one can go"]] : []),
      ...(copiesOf(entry).length ? [[`⧉ Compare with its copy ${shortName(copiesOf(entry)[0].file)}`, () => compare(entry, copiesOf(entry)[0])]] : []),
      ...versionsOf(entry).map((other) => [`⧉ Compare with the version ${shortName(other.file)}`, () => compare(entry, other)]),
      ...(spec.manage ? ["-", ["✎ Rename…", () => renameFile(entry)], ["⇄ Move…", () => moveFile(entry)], ["🗑 Delete", () => deleteFile(entry)]] : []),
    ];
  }
  function card(entry) {
    const words = element("div", { class: "words" }, ...entry.trigger_words.slice(0, 8).map((word) =>
      element("span", { title: "Click to copy", onclick: () => { background(navigator.clipboard?.writeText(word)); say(`Copied "${word}".`); } }, word)));
    const lookUpButton = element("button", { class: "look-up", onclick: async () => {
      lookUpButton.disabled = true;
      lookUpButton.textContent = "Looking up…";
      try {
        const { entry: found, problem } = await lookUp(kind, entry.file, entry.checked);
        replaceEntry(found);
        draw();
        if (problem) say(`${shortName(entry.file)}: ${problem}`);
      } catch (error) {
        say(`${shortName(entry.file)}: ${error.message}`);
        lookUpButton.textContent = "Look up failed";
        lookUpButton.disabled = false; // Can be tried again.
      }
    } }, entry.checked ? "↻ Civitai" : "🔍 Civitai");
    const info = element("button", { class: "info", onclick: () => infoThen(kind, entry.file, async () => {
      if (!back.isConnected) return;
      replaceEntry((await fetchList(kind, entry.file))[0]);
      draw();
    }) }, "🛈 Info");
    const link = entry.url ? [element("button", { onclick: () => openLink(entry.url) }, "Civitai ↗")] : [];
    const manage = spec.manage ? [
      element("button", { class: "rename", title: `Rename this ${what} (with its preview and info); a / puts it in a folder`, onclick: () => background(renameFile(entry)) }, "✎"),
      element("button", { class: "move", title: `Move this ${what} to another folder (or drag the card onto a folder in the tree)`, onclick: () => background(moveFile(entry)) }, "⇄"),
      element("button", { class: "delete", title: `Delete this ${what} file, its preview and info`, onclick: () => background(deleteFile(entry)) }, "🗑")] : [];
    const note = !entry.checked ? "Not looked up yet" : entry.found ? "" : "Not on Civitai";
    const box = element("div", { class: "card" + (entry.file === selectedFile ? " sel" : "") },
      picture(entry),
      element("div", { class: "body" },
        element("div", { class: "title" }, entry.name || shortName(entry.file)),
        element("div", { class: "muted" }, entry.file, ` · ${(entry.size / 1024 ** 2).toFixed(0)} MB`, note ? ` · ${note}` : ""),
        ...(copiesOf(entry).length ? [element("div", { class: "dupe", title: "The same file (the same hash): one of them can go" }, `⧉ The same file as ${copiesOf(entry).map((other) => other.file).join(", ")}`)] : []),
        ...(versionsOf(entry).length ? [element("div", { class: "dupe", title: "Versions of one model on Civitai. They can be for different uses (another size, a turbo): compare them before one goes" }, versionNote(entry, versionsOf(entry)))] : []),
        ...civitaiFacts(entry),
        words,
        ...(entry.settings ? [element("div", { class: "muted", title: "Your recommended settings, from Model info" }, `⚙ ${entry.settings}`)] : []),
        element("div", { class: "buttons" }, ...action(entry), info, lookUpButton, ...link, ...manage)));
    if (spec.manage) dragSource(box, kind, entry.file);
    withMenu(box, () => cardItems(entry));
    box.classList.toggle("picked", picked.has(entry.file));
    box.addEventListener("click", (event) => { // Picking: Ctrl (⌘) or Shift, or any click in ☐ Select mode; not on the card's buttons and links.
      if (event.target.closest("button, a, .words span, .ctags span, .blur") || !(selecting || event.ctrlKey || event.metaKey || event.shiftKey)) return;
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
    draw();
    background(app.refreshComboInNodes?.());
  }
  function matches(entry) {
    const folderOk = folder === FAVORITES ? entry.favorite : inFolder(entry, folder);
    const baseOk = !base.value || (entry.base_model === base.value);
    const tagOk = !tagFilter.value || (entry.tags ?? []).includes(tagFilter.value);
    const dupeOk = !onlyDupes || hasTwin(entry);
    const updateOk = !onlyUpdates || hasUpdate(entry);
    return folderOk && baseOk && tagOk && dupeOk && updateOk && matchesSearch(entry, search.value);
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
  function drawTree() {
    const counts = new Map([["", files.length]]);
    const sizes = new Map([["", files.reduce((sum, entry) => sum + entry.size, 0)]]); // The space each folder takes.
    for (const entry of files) {
      const parts = pathParts(entry.file).slice(0, -1);
      parts.forEach((_, index) => { const path = parts.slice(0, index + 1).join("/"); counts.set(path, (counts.get(path) ?? 0) + 1); sizes.set(path, (sizes.get(path) ?? 0) + entry.size); });
    }
    const folders = [...counts.keys()].sort((a, b) => a.localeCompare(b));
    const parents = new Set(folders.map((path) => path.split("/").slice(0, -1).join("/")).filter(Boolean));
    openTo(folder);
    const shown = folders.filter((path) => { // Every folder above it open.
      const parts = path.split("/");
      return parts.slice(0, -1).every((_, index) => opened.has(parts.slice(0, index + 1).join("/")));
    });
    const toggle = (path) => { if (opened.has(path)) opened.delete(path); else opened.add(path); keepOpened(); drawTree(); };
    const tools = parents.size ? [element("div", { class: "tools" },
      element("button", { class: "open-all", title: "Open every folder", onclick: () => { parents.forEach((path) => opened.add(path)); keepOpened(); drawTree(); } }, "Expand all"),
      element("button", { class: "close-all", title: "Close every folder", onclick: () => { opened.clear(); keepOpened(); drawTree(); } }, "Collapse all"))] : [];
    const favorites = files.filter((entry) => entry.favorite).length;
    const favoritesRow = element("div", { class: "row favs" + (folder === FAVORITES ? " sel" : ""), "data-path": FAVORITES, style: "padding-left:6px",
      title: "Your favorites (☆ on a card)", onclick: () => { folder = FAVORITES; draw(); } },
      element("span", { class: "name" }, "★ Favorites"), element("span", { class: "muted" }, favorites));
    tree.replaceChildren(...tools, ...shown.flatMap((path) => (path === "" ? [path, FAVORITES] : [path])).map((path) => path === FAVORITES ? favoritesRow : (() => {
      const depth = path ? path.split("/").length : 0;
      const twist = parents.has(path)
        ? element("span", { class: "twist", title: opened.has(path) ? "Close the folder" : "Open the folder", onclick: (event) => { event.stopPropagation(); toggle(path); } }, opened.has(path) ? "▾" : "▸")
        : element("span", { class: "twist" });
      const row = element("div", { class: "row" + (path === folder ? " sel" : ""), "data-path": path, style: `padding-left:${6 + depth * 12}px`, onclick: () => { folder = path; draw(); } },
        ...(path ? [twist] : []), element("span", { class: "name" }, path ? `📁 ${path.split("/").pop()}` : `All ${spec.plural}`), element("span", { class: "muted", title: `${counts.get(path)} ${counts.get(path) === 1 ? what : spec.plural}, ${sizeText(sizes.get(path))} on the disk` }, counts.get(path)),
        element("span", { class: "size" }, sizeText(sizes.get(path))));
      if (spec.manage) { // A card dropped on a folder moves there; on "All", to the top folder.
        dropTarget(row, kind, (file) => {
          if (picked.has(file) && picked.size > 1) return background(batchMove(path)); // A picked card takes the other picked ones along.
          const entry = files.find((item) => item.file === file);
          if (entry) background(moveFile(entry, path));
        });
        row.title = `Drop a card here to move it to ${path || "the top folder"}`;
      }
      return row;
    })()));
  }
  function draw() {
    indexFiles();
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
    const dupes = files.filter(hasTwin).length;
    dupesButton.textContent = dupes ? `⧉ Duplicates (${dupes})` : "⧉ Duplicates";
    dupesButton.classList.toggle("on", onlyDupes);
    const updateCount = files.filter(hasUpdate).length;
    if (!updateCount) onlyUpdates = false;
    updatesButton.hidden = !updateCount;
    updatesButton.textContent = `🆕 Updates (${updateCount})`;
    updatesButton.classList.toggle("on", onlyUpdates);
    const shown = files.filter(matches).sort(onlyDupes ? byTwins(ORDERS[sort.value]) : ORDERS[sort.value]);
    cardsByFile = new Map();
    grid.replaceChildren(...(shown.length ? shown.map(card) : [element("div", { class: "muted" }, files.length ? `No ${what} matches.` : `No ${what} files: put them in ComfyUI/models/${kind}.`)]));
    const missing = files.filter((entry) => !entry.checked).length;
    lookAll.textContent = missing ? `Look up all on Civitai (${missing})` : "All looked up";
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
  const heading = element("h2", {}, `${spec.title} Browser`), dialog = element("div", { class: "dflb" });
  const stopSize = keepSize(dialog, `browser.${kind}`, heading);
  back.append(dialog);
  dialog.append(
    heading,
    element("div", { class: "top" }, search, base, tagFilter, sort, dupesButton, updatesButton, selectMode, lookAll, blurToggle, sizeSlider(grid, "browser", () => grid),
      ...(spec.manage && spec.civitai !== false ? [element("button", { class: "go find", title: `Search Civitai and download ${spec.plural} into models/${kind}`, onclick: () => background(openStore(spec, files, storeUse)) }, "＋ Find on Civitai")] : []),
      keysButton(`${spec.title} Browser`, KEYS), element("button", { onclick: close }, "Close")),
    element("div", { class: "top" }, element("span", { class: "muted" }, hint), status),
    element("div", { class: "main" }, tree, element("div", { class: "cards" }, batch, grid)));
  const last = recall(`browser.${kind}`);
  search.value = typeof last.search === "string" ? last.search : "";
  if ([...sort.options].some((option) => option.value === last.sort)) sort.value = last.sort;
  document.body.append(back);
  say("Loading…");
  try {
    files = await fetchList(kind);
    say("");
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

