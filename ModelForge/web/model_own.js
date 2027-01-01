import { background, element, icon } from "./dom.js";
import { showMenu, withMenu } from "./menu.js";
import { request } from "./comfy.js";
import { BROWSERS, ORDERS, SORTS, basesOf, fileItems, foldersOf, hasUpdate, inFolder, infoThen, fetchList, matchesSearch, modelsChanged, pictureOf, shortName, sizeText } from "./model_files.js";

// The store's own side (model_store.js): "My models", the files of a kind as cards with Use, Update and a menu, and "Updates", the models of every
// kind with a newer version on Civitai.
export const UPDATING = BROWSERS.filter((spec) => spec.civitai !== false); // The kinds Civitai has.

// What "Check now" did. unchecked: how many models Civitai didn't answer for, if any.
export function checkedText(checked, unchecked) {
  if (unchecked) return `Checked ${checked} of ${checked + unchecked} models: Civitai did not answer for the rest, try again later.`;
  return `Checked ${checked} ${checked === 1 ? "model" : "models"} on Civitai.`;
}
// How many models and how much they take: "186 LoRAs · 41.2 GB".
export function totalText(spec, shown, all) {
  const size = shown.length ? ` · ${sizeText(shown.reduce((sum, entry) => sum + entry.size, 0))}` : "";
  const count = shown.length === all.length ? all.length : `${shown.length} of ${all.length}`;
  return `${count} ${all.length === 1 ? spec.one : spec.plural}${size}`;
}
// What the store shows of a file's model until its page on Civitai is here. version: the one to show first; old: the file it is an update of.
const itemOf = (entry, version) => ({ id: entry.model_id, name: entry.name || shortName(entry.file), creator: entry.creator, tags: entry.tags, likes: entry.stats?.likes ?? 0,
  downloads: entry.stats?.downloads ?? 0, url: `https://civitai.com/models/${entry.model_id}`,
  versions: [{ base_model: entry.base_model, trigger_words: entry.trigger_words, images: entry.image ? [entry.image] : [], published: "", file: null, installed: null, ...version }] });
const ownVersion = (entry) => ({ id: entry.version_id, name: "", installed: entry.file });
const newerVersion = (entry) => ({ id: entry.newer.id, name: entry.newer.name, file: { name: entry.newer.name }, old: entry.file });

// store: what the store lends (see openStore).
export function ownViews(store) {
  const filters = { kind: "", base: "", folder: "", sort: "name", favorites: false };
  const openEntry = (spec, entry, version) => {
    if (entry.model_id && spec.civitai !== false) return store.openPage(spec, itemOf(entry, version), version.id);
    infoThen(spec.kind, entry.file, async () => store.update(spec, (await fetchList(spec.kind, entry.file))[0])); // Not on Civitai, or not looked up yet.
  };
  const filePicture = (spec, entry, onClick) => {
    const box = pictureOf(spec, entry, store.actionsOf(spec).setFavorite);
    box.addEventListener("click", onClick);
    return box;
  };
  const updateOf = (view, spec, entry, extra) => {
    const version = newerVersion(entry);
    return store.actionOf(view, { spec, old: entry.file, versions: [version] }, () => version, extra);
  };

  function card(view, spec, entry) {
    const use = store.usesOf(spec), openIt = () => openEntry(spec, entry, ownVersion(entry));
    const items = () => fileItems(spec, entry, { actions: store.actionsOf(spec), say: store.say, update: (changed) => store.update(spec, changed) });
    const more = element("button", { class: "menu", title: "Info, look up, rename, move, delete", onclick: () => {
      const { left, bottom } = more.getBoundingClientRect();
      showMenu({ clientX: left, clientY: bottom }, items());
    } }, "⋯");
    const facts = [entry.creator && `by ${entry.creator}`, sizeText(entry.size)].filter(Boolean).join(" · ");
    return withMenu(element("div", { class: "card", "data-file": entry.file }, filePicture(spec, entry, openIt), element("div", { class: "body" },
      element("button", { class: "link title", title: entry.file, onclick: openIt }, entry.name || shortName(entry.file)),
      ...(entry.name ? [element("div", { class: "muted" }, entry.file.replace(/\.[^./\\]+$/, ""))] : []), element("div", { class: "muted" }, facts),
      ...(spec.civitai !== false && hasUpdate(entry, store.filesOf(spec)) ? [updateOf(view, spec, entry)] : []),
      element("div", { class: "action" }, ...(use ? [element("button", { class: "go", title: `Put ${entry.file} in the node`, onclick: (event) => background(store.useFile(spec, use, entry.file, event)) }, "Use")] : []), more))), items);
  }

  function mineView() {
    const view = store.newView({ own: "mine" }), spec = store.spec();
    if (filters.kind !== spec.kind) Object.assign(filters, { kind: spec.kind, base: "", folder: "" }); // These are of the other kind's files.
    const change = (name, value) => { filters[name] = value; view.draw(); };
    const select = (name, title) => element("select", { title, onchange: (event) => change(name, event.target.value) });
    const base = select("base", "Base model of my models"), folder = select("folder", "Folder"), sort = select("sort", "Order of my models");
    const favorites = element("button", { title: "Show only your favorites", "aria-label": "Favorites", onclick: () => change("favorites", !filters.favorites) }, icon("favorite"));
    const total = element("h3", {}), grid = element("div", { class: "grid" });
    store.options(sort, SORTS, filters.sort);
    const choices = (box, first, values, name) => {
      if (!values.includes(filters[name])) filters[name] = "";
      store.options(box, [["", first], ...values.map((value) => [value, value])], filters[name]);
    };
    view.root.append(element("div", { class: "shelf-head" }, total, base, folder, sort, favorites), grid);
    view.draw = () => {
      view.actions = [];
      const files = store.filesOf(spec);
      choices(base, "All base models", basesOf(files), "base");
      choices(folder, "All folders", foldersOf(files), "folder");
      favorites.classList.toggle("on", filters.favorites);
      const shown = files.filter((entry) => inFolder(entry, filters.folder) && (!filters.base || entry.base_model === filters.base) && (!filters.favorites || entry.favorite)
        && matchesSearch(entry, store.words())).sort(ORDERS[filters.sort]);
      total.textContent = totalText(spec, shown, files);
      const none = spec.civitai === false ? `No ${spec.one} files: put them in ComfyUI/models/${spec.kind}.` : `No ${spec.one} files yet: the store has some.`;
      const nothing = files.length ? `No ${spec.one} matches.` : store.unreadText([spec]) || none;
      grid.replaceChildren(...(shown.length ? shown.map((entry) => card(view, spec, entry)) : [element("div", { class: "muted" }, nothing)]));
    };
    view.draw();
    return view;
  }

  // A model stays in the list after its update, with the old file's Delete, until the store closes or that file is gone.
  const listed = (spec) => store.filesOf(spec).filter((entry) => hasUpdate(entry, store.filesOf(spec)) || (entry.newer && store.justInstalled(spec, entry.newer.id)));
  function updateRow(view, spec, entry) {
    const openIt = () => openEntry(spec, entry, newerVersion(entry));
    const old = () => [element("button", { class: "delete-old", title: `Delete ${entry.file}`, onclick: () => background(store.actionsOf(spec).deleteFile(entry)) }, icon("trash"), " Delete the old one")];
    return element("div", { class: "update", "data-file": entry.file }, filePicture(spec, entry, openIt), element("div", { class: "who" },
      element("button", { class: "link title", title: "What's new", onclick: openIt }, entry.name || shortName(entry.file)),
      element("div", { class: "news", title: entry.newer.notes }, "→ ", element("strong", {}, entry.newer.name), entry.newer.notes ? ` · ${entry.newer.notes}` : ""), element("div", { class: "muted" }, `${entry.file} · ${sizeText(entry.size)}`)), updateOf(view, spec, entry, old));
  }
  function updatesView() {
    const view = store.newView({ own: "updates" });
    const rows = element("div", { class: "updates" }), title = element("h3", {}), note = element("div", { class: "muted" });
    const check = element("button", { class: "check", title: "Ask Civitai about every model already looked up", onclick: () => background(ask()) }, icon("refresh"), " Check now");
    async function ask() {
      check.disabled = true;
      store.say("Asking Civitai about your models…");
      try {
        const { checked, unchecked } = await request("/modelforge/civitai/updates", { method: "POST", body: JSON.stringify({ again: true }), timeoutMs: null });
        await store.loadAll();
        UPDATING.forEach((spec) => modelsChanged(spec.kind));
        store.say(checkedText(checked, unchecked));
      } catch (error) {
        store.say(error.message);
      } finally {
        check.disabled = false;
      }
    }
    const promise = element("div", { class: "muted" }, "An update goes next to the old file, which stays until you delete it.");
    view.root.append(element("div", {}, element("div", { class: "shelf-head" }, title, check), promise), rows, note);
    view.draw = () => {
      view.actions = [];
      const kinds = UPDATING.map((spec) => [spec, listed(spec)]).filter(([, entries]) => entries.length);
      const count = store.updateCount(), unknown = UPDATING.flatMap((spec) => store.filesOf(spec)).filter((entry) => !entry.checked).length;
      title.textContent = count ? `${count} ${count === 1 ? "update" : "updates"}` : store.unreadText(UPDATING) || "Everything known is up to date";
      rows.replaceChildren(...kinds.map(([spec, entries]) => element("section", {}, element("h3", {}, spec.plural.replace(/^./, (letter) => letter.toUpperCase())),
        ...entries.sort(ORDERS.updated).map((entry) => updateRow(view, spec, entry)))));
      note.textContent = unknown ? `${unknown} of your files were never looked up on Civitai, so their updates aren't known: Look up all in the model browser does that.` : "";
    };
    view.draw();
    return view;
  }
  return { mineView, updatesView };
}
