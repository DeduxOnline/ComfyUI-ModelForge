import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import { MODEL_FILE, openModelInfo } from "./model_info.js";
import { allNodes } from "./apply_settings.js";
import { startDownload, watchDownloads } from "./civitai.js";
import { request } from "./comfy.js";
import { pickFolder } from "./move_dialog.js";
import { askConfirm, askText, background, element, icon, openLink } from "./dom.js";
import { civitaiMedia } from "./media.js";

// The model files, for the model browsers (model_browser.js) and the sidebar panel (model_panel.js): the kinds, which list of a node takes a kind,
// what the server knows of the files, and what is done with them (rename, move, delete and their ↶ Undo, the star, the newer version).
export const BROWSERS = [
  { kind: "loras", icon: "layers", title: "LoRA", one: "LoRA", plural: "LoRAs", widget: /lora/i, manage: true },
  { kind: "checkpoints", icon: "package", title: "Checkpoint", one: "checkpoint", plural: "checkpoints", widget: /ckpt|checkpoint/i, manage: true },
  { kind: "diffusion_models", icon: "grid", title: "Diffusion Model", one: "diffusion model", plural: "diffusion models", widget: /unet|diffusion/i, manage: true,
    civitaiHint: "Civitai lists diffusion models as Checkpoints: pick a version whose file is the diffusion model alone (often marked fp8, unet or \"model only\"); a full checkpoint belongs in the Checkpoint Browser." },
  { kind: "text_encoders", icon: "text", title: "Text Encoder", one: "text encoder", plural: "text encoders", widget: /clip|text_encoder/i, skip: /vision/i,
    manage: true, civitai: false },
  { kind: "vae", icon: "picture", title: "VAE", one: "VAE", plural: "VAEs", widget: /vae/i, manage: true },
];

// The choices of a list widget, as names. The frontend keeps them as an array, but also takes a function or an object (its keys), and other
// extensions put objects in the array ({ content }); the Asset API's model widgets have no list at all (null).
function valuesOf(widget) {
  let values = widget.options?.values;
  if (typeof values === "function") {
    try { values = values(widget); } catch { return null; }
  }
  if (values && !Array.isArray(values) && typeof values === "object") values = Object.keys(values);
  if (!Array.isArray(values)) return null;
  return values.map((value) => (typeof value === "string" ? value : value?.content ?? value?.value ?? value?.name)).filter((value) => typeof value === "string");
}
// A model widget of the browser's kind: by its name, with a model file as its value (as Model info finds them) or model files in its list. The
// value alone is enough: the Asset API's widgets have no list, and other extensions keep the list in their own form.
const isModelWidget = (widget, spec) => spec.widget.test(widget.name)
  && ((typeof widget.value === "string" && MODEL_FILE.test(widget.value)) || valuesOf(widget)?.some((value) => MODEL_FILE.test(value)) === true);
// What a browser can do for a node: set a model list widget. One target per model widget (DualCLIPLoader
// has two text encoders); none when the node has nothing for this browser.
export function targetsOf(node, spec) {
  if (!node || spec.skip?.test(node.comfyClass ?? "")) return [];
  return (node.widgets ?? []).filter((widget) => isModelWidget(widget, spec)).map((model) => ({ model }));
}
export const targetOf = (node, spec) => targetsOf(node, spec)[0] ?? null;
export function setWidget(node, widget, value) {
  widget.value = value;
  widget.callback?.(value, app.canvas, node);
  node.setDirtyCanvas?.(true, true);
  app.graph?.setDirtyCanvas?.(true, true);
}

export const pathParts = (file) => file.split(/[\\/]/);
export const folderOf = (file) => pathParts(file).slice(0, -1).join("/");
export const shortName = (file) => pathParts(file).pop().replace(/\.[^.]+$/, "");
export const sizeText = (bytes) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.max(0.1, bytes / 1024 ** 2).toFixed(1)} MB`);
// What the question before a delete says of ↶ Undo: a model whose folder can't keep a trash (model_info.model_list) has none.
export function deleteNote(entries) {
  const lost = entries.filter((entry) => !entry.undoable).length;
  if (!lost) return `(↶ Undo brings ${entries.length === 1 ? "it" : "them"} back until ComfyUI restarts.)`;
  const which = lost < entries.length ? ` for ${lost} of them` : "";
  return `This is permanent, without ↶ Undo${which}: the model folder is on another drive or read-only.`;
}

// The cards' data of a kind; file: of that file only.
export async function fetchList(kind, file = "") {
  const only = file ? `&file=${encodeURIComponent(file)}` : "";
  return (await request(`/modelforge/model-browser?kind=${kind}${only}`)).files;
}
// Hash + Civitai lookup of one file (the Model info route), then its card data again. refresh: ask Civitai again about a file it already answered
// for. problem: why nothing was learned (Civitai not reached, or nothing new), else null. No time limit: hashing a big file on a slow disk takes
// minutes, and ComfyUI gives up on an answer after one otherwise.
export async function lookUp(kind, file, refresh = false) {
  const { not_refreshed: kept, civitai } = await request(`/modelforge/model-info?kind=${kind}&file=${encodeURIComponent(file)}${refresh ? "&refresh=1" : ""}`, { timeoutMs: null });
  const unreached = civitai?.error ? `Civitai could not be reached: ${civitai.error}.` : null;
  return { entry: (await fetchList(kind, file))[0], problem: kept ? `${kept} What was known is kept.` : unreached };
}

// Search, folders and orders of a list. Every word has to be somewhere in what is known of the model.
export function matchesSearch(entry, query) {
  const text = [entry.file, entry.name, entry.base_model, entry.creator, ...entry.trigger_words, ...(entry.tags ?? [])].join(" ").toLowerCase();
  return query.trim().toLowerCase().split(/\s+/).every((word) => text.includes(word));
}
export const inFolder = (entry, folder) => !folder || folderOf(entry.file) === folder || folderOf(entry.file).startsWith(folder + "/");
const byName = (a, b) => (a.name || shortName(a.file)).localeCompare(b.name || shortName(b.file));
export const ORDERS = {
  name: byName,
  downloads: (a, b) => (b.stats?.downloads ?? -1) - (a.stats?.downloads ?? -1) || byName(a, b),
  likes: (a, b) => (b.stats?.likes ?? -1) - (a.stats?.likes ?? -1) || byName(a, b),
  updated: (a, b) => (b.updated || "").localeCompare(a.updated || "") || byName(a, b),
  size: (a, b) => b.size - a.size || byName(a, b),
  new: (a, b) => b.mtime - a.mtime,
  base: (a, b) => (a.base_model || "~").localeCompare(b.base_model || "~") || shortName(a.file).localeCompare(shortName(b.file)),
};
export const SORTS = [["name", "Name"], ["new", "Newest first"], ["base", "Base model"], ["downloads", "Most downloaded"], ["likes", "Most liked"],
  ["updated", "Updated on Civitai"], ["size", "Largest first"]];
// The base models of a list, SD 1.5 before SDXL 1.0, Flux.1 D before Flux.1 S.
export const basesOf = (files) => [...new Set(files.map((entry) => entry.base_model).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
// Every folder of a list, the ones above them too.
export const foldersOf = (files) => [...new Set(files.flatMap((item) => { const parts = pathParts(item.file).slice(0, -1); return parts.map((_, index) => parts.slice(0, index + 1).join("/")); }))]
  .sort((a, b) => a.localeCompare(b));

// Told when a model browser closes or the store changes a file, with the kind: the other windows and the sidebar panel then show it too.
const listeners = new Set();
export const onModelsChanged = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
export const modelsChanged = (kind) => { for (const listener of listeners) listener(kind); };

// The Model info dialog of a file; after() once it is closed, to show what it looked up or what you typed there.
export function infoThen(kind, file, after) {
  background(openModelInfo(kind, file));
  const watch = setInterval(() => {
    if (document.querySelector(".dfmi-back")) return;
    clearInterval(watch);
    background(after());
  }, 300);
}

// One step for ComfyUI's Undo (Ctrl+Z): it looks at the graph after a click on the canvas, which a click elsewhere or a drop is not.
export function changing(step) {
  app.canvas.emitBeforeChange?.();
  try { step(); } finally { app.canvas.emitAfterChange?.(); }
}
// The nodes of the open workflow that use a renamed file follow it to its new name, those inside subgraphs too, whichever graph is on the screen.
export function followInGraph(spec, from, to) {
  const places = allNodes(app.graph).flatMap((node) => targetsOf(node, spec).map(({ model }) => ({ node, model }))).filter(({ model }) => model.value === from);
  if (places.length) changing(() => places.forEach(({ node, model }) => setWidget(node, model, to)));
}
// A newer version is on Civitai, and it isn't here yet.
export const hasUpdate = (entry, files) => !!entry.newer && !files.some((other) => other.version_id === entry.newer.id);
export async function copyText(text, say) {
  try {
    await navigator.clipboard.writeText(text); // No clipboard at all on a page that isn't https or this computer's.
    say(`Copied ${text}.`);
  } catch { say("The browser did not allow copying."); }
}
export async function askCivitai(spec, entry, { say, update }) {
  say(`Looking up ${shortName(entry.file)} (hashing a large file takes a few seconds)…`);
  try {
    const { entry: found, problem } = await lookUp(spec.kind, entry.file, entry.checked);
    update(found);
    const known = found?.found ? "found on Civitai." : "not on Civitai.";
    say(`${shortName(entry.file)}: ${problem ?? known}`);
  } catch (error) {
    say(`${shortName(entry.file)}: ${error.message}`);
  }
}
// The menu of a file, for the model browsers, the sidebar panel and the store. actions: the kind's fileActions; newer: offer the newer version's
// download too; extra: a window's own items.
export function fileItems(spec, entry, { actions, say, update, newer = false, extra = [] }) {
  const { renameFile, moveFile, deleteFile, setFavorite, downloadNewer } = actions;
  return [
    ["Info", () => infoThen(spec.kind, entry.file, async () => update((await fetchList(spec.kind, entry.file))[0])), "", "info"],
    [entry.checked ? "Look up on Civitai again" : "Look up on Civitai", () => askCivitai(spec, entry, { say, update }), "", entry.checked ? "refresh" : "search"],
    ...(entry.url ? [["Open on Civitai", () => openLink(entry.url), "", "out"]] : []),
    [entry.favorite ? "Remove from favorites" : "Add to favorites", () => setFavorite(entry, !entry.favorite), "", entry.favorite ? "favorite" : "star"],
    ["Copy the file name", () => copyText(entry.file, say), "", "copy"],
    ...(newer ? [[`Download ${entry.newer.name} next to it`, () => downloadNewer(entry), "The newer version from Civitai, into the same folder; then the old one can go", "download"]] : []),
    ...extra, "-", ["Rename…", () => renameFile(entry), "", "rename"], ["Move…", () => moveFile(entry), "", "move"], ["Delete", () => deleteFile(entry), "", "trash"],
  ];
}

// A card's picture, with its base model and the star.
export function pictureOf(spec, entry, setFavorite) {
  const { kind } = spec;
  const box = element("div", { class: "pic" });
  const url = entry.preview ? api.apiURL(`/modelforge/model-preview?kind=${kind}&file=${encodeURIComponent(entry.file)}&t=${entry.mtime}`) : entry.image?.url;
  if (!url) box.append(element("span", { class: "none" }, icon(spec.icon, 40)));
  else {
    // Civitai's pictures, also the one a download saved as the preview: R and up blurred (Blur NSFW), a video waits for ▶. A preview of yours never is.
    const { wrapper, media } = civitaiMedia(url, entry.preview ? { nsfwLevel: entry.preview_level } : entry.image, { video: !entry.preview && entry.image?.type === "video" });
    media.addEventListener("error", () => wrapper.replaceWith(element("span", { class: "none", title: "The preview could not be loaded" }, icon(spec.icon, 40))));
    box.append(wrapper);
  }
  if (entry.base_model) {
    box.append(element("span", { class: "base" }, entry.base_model));
  }
  box.append(element("button", { class: "fav" + (entry.favorite ? " on" : ""), "aria-label": "Favorite", "aria-pressed": String(!!entry.favorite), title: entry.favorite ? "A favorite: click to remove the star" : "Add to favorites",
    onclick: (event) => { event.stopPropagation(); background(setFavorite(entry, !entry.favorite)); } }, icon(entry.favorite ? "favorite" : "star")));
  return box;
}

// A message; after a rename, a move or a delete, with ↶ Undo. It stays next to the messages that follow (a lookup or a download running in the
// background), then naming what it takes back, until it has worked or another one takes its place (undo null: the last change can't be undone).
export function statusLine() {
  const message = element("span"), undoSlot = element("span");
  async function takeBack(button, undo) {
    button.disabled = true; // Once at a time.
    try {
      if ((await undo()) !== false && button.isConnected) undoSlot.replaceChildren();
    } finally {
      button.disabled = false; // It failed: it can be tried again.
    }
  }
  const say = (text, undo, more) => {
    message.replaceChildren(text, ...(more ? [element("button", { class: "more-action", onclick: () => background(Promise.resolve().then(more[1])) }, more[0])] : []));
    const last = undoSlot.firstChild;
    if (undo) undoSlot.replaceChildren(element("button", { class: "undo", title: `Undo: ${text}`, onclick: (event) => background(takeBack(event.currentTarget, undo)) }, "↶ Undo"));
    else if (undo === null) undoSlot.replaceChildren();
    else if (last) last.textContent = `↶ ${last.title}`;
  };
  return { status: element("div", { class: "status" }, message, undoSlot), say };
}

// What is done with a file of a kind. view: files() is the list shown, reload() asks for it again and shows it, update(entry) shows one changed
// entry, follow(from, to) lets what uses a renamed file follow it, say() is its status line's (statusLine).
export function fileActions(spec, { files, reload, update, follow, say }) {
  const { kind, one: what } = spec;
  const ownDownloads = new Set(); // The downloads of downloadNewer, which tells about them itself.
  // false: not done, so an ↶ Undo that called it stays.
  async function renameTo(file, to, moved, companions) {
    let result;
    try {
      result = await request("/modelforge/models/rename", { method: "POST", body: JSON.stringify({ kind, file, to, companions }), timeoutMs: null });
    } catch (error) {
      say(error.message);
      return false;
    }
    if (result.to === file) return;
    follow(file, result.to);
    await reload();
    say(`${moved ? "Moved" : "Renamed"} ${file} to ${result.to}. Workflows that use the old name need the new one.`, () => renameTo(result.to, file, moved, result.companions)); // With the files that went along, also from next to another model of the name.
  }
  async function renameFile(entry) {
    const to = (await askText(`New name for ${entry.file} (the extension stays; folders with /):`, entry.file.replace(/\.[^./\\]+$/, "")))?.trim();
    if (to) await renameTo(entry.file, to, false);
  }
  // Move: the same file name in another folder ("" for the top folder), picked in the folder picker or by dropping the card on the tree.
  async function moveFile(entry, to) {
    const from = folderOf(entry.file);
    const destination = to ?? await pickFolder({ title: `Move ${pathParts(entry.file).pop()} to…`, folders: foldersOf(files()), current: from });
    if (destination == null || destination === from) return;
    await renameTo(entry.file, [destination, pathParts(entry.file).pop()].filter(Boolean).join("/"), true);
  }
  async function deleteFile(entry) {
    if (!(await askConfirm(`Delete ${entry.file}, its preview and its info? ${deleteNote([entry])}`))) return;
    let deleted;
    try {
      deleted = await removeFile(entry);
    } catch (error) {
      return say(error.message);
    }
    if (!deleted) return entry.undoable ? deleteFile({ ...entry, undoable: false }) : undefined;
    await reload();
    say(`Deleted ${entry.file}.`, deleted.undo ? () => restore([deleted.undo]) : null);
  }
  async function setFavorite(entry, favorite) {
    const response = await api.fetchApi("/modelforge/model-favorite", { method: "POST", body: JSON.stringify({ kind, file: entry.file, favorite }) });
    if (!response.ok) return say(await response.text());
    say(favorite ? `${shortName(entry.file)} is a favorite.` : `${shortName(entry.file)} is no longer a favorite.`);
    update({ ...(files().find((item) => item.file === entry.file) ?? entry), favorite });
  }
  // One file deleted: the server's answer, or null when it kept the model because it can't wait in the trash though the question promised ↶ Undo
  // (the list can't always tell beforehand): asked again, as permanent.
  async function removeFile(entry, group = "") {
    const query = `kind=${kind}&file=${encodeURIComponent(entry.file)}&batch=${group}${entry.undoable ? "" : "&permanent=1"}`;
    const response = await api.fetchApi(`/modelforge/models/file?${query}`, { method: "DELETE" });
    if (response.status === 409) return null;
    if (!response.ok) throw new Error(await response.text());
    return response.json();
  }
  // Undo deletes: the models come back where they were, with their previews and info (from the trash next to the model folder).
  async function restore(ids) {
    const failed = [], left = [];
    for (const id of ids) {
      try { await request("/modelforge/models/restore", { method: "POST", body: JSON.stringify({ kind, id }) }); } catch (error) {
        failed.push(error.message);
        left.push(id);
      }
    }
    await reload();
    const back = ids.length - failed.length;
    const missed = failed.length ? ` Not done: ${failed.join("; ")}` : "";
    say(`Brought back ${back} ${back === 1 ? what : spec.plural}.${missed}`, left.length ? () => restore(left) : undefined); // Those can be tried again.
  }
  // The newer version, downloaded into the same folder next to the old one; then the old one can go (into the trash: ↶ Undo). The other windows and
  // the sidebar panel hear of it as of every download (civitai.js), also when this one is closed meanwhile.
  async function downloadNewer(entry) {
    let job;
    try {
      job = await startDownload(kind, entry.newer.id, folderOf(entry.file));
    } catch (error) {
      return say(error.message);
    }
    ownDownloads.add(job.id);
    job = await new Promise((resolve) => {
      const stopWatching = watchDownloads((jobs) => {
        const now = jobs.find((item) => item.id === job.id) ?? { ...job, status: "failed", error: "the download is gone" };
        if (now.status !== "downloading") {
          stopWatching();
          return resolve(now);
        }
        const progress = now.total ? `: ${Math.floor((100 * now.done) / now.total)}%` : "…";
        say(`Downloading ${entry.newer.name} of ${entry.name || shortName(entry.file)}${progress}`);
      });
    });
    if (job.status !== "done") return say(`${entry.newer.name}: ${job.error || job.status}.`);
    await reload();
    say(`Downloaded ${job.file} next to ${entry.file}.`, undefined, [`Delete the old ${shortName(entry.file)}`, () => deleteFile(entry)]);
  }
  return { renameFile, moveFile, deleteFile, removeFile, restore, setFavorite, downloadNewer, ownDownloads };
}
