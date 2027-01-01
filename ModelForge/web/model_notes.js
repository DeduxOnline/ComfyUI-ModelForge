import { addStyleOnce, asking, background, element, icon, openLink } from "./dom.js";
import { dateText } from "./civitai_meta.js";
import { menuAt } from "./menu.js";
import { askCivitai, pictureOf, shortName } from "./model_files.js";
import { addThemeStyle } from "./theme.js";

// What there is to do about a model file, as the cards of the model browsers and the sidebar panel say it: a newer version is out, the same file is
// here twice, another version of it is here, it wasn't looked up yet. And the comparison of two files, which the lines about duplicates open.
const STYLE = `
.dfcmp-back{z-index:10003}.dfcmp{width:min(1000px,95vw);overflow:auto}.dfcmp table{width:100%;border-collapse:collapse;table-layout:fixed}.dfcmp tr{border-top:1px solid var(--df-line)}.dfcmp tr:first-child{border:0}
.dfcmp th{width:130px;text-align:left;color:var(--df-muted);font-weight:500;vertical-align:top;padding:7px 8px 7px 0}.dfcmp td{vertical-align:top;padding:7px 10px;overflow-wrap:anywhere}.dfcmp tr.diff td{background:var(--df-on)}
.dfcmp .pic{position:relative;height:200px}.dfcmp .pic :is(img,video){max-height:200px;max-width:100%;border-radius:6px}.dfcmp .pic .none{font-size:40px;opacity:.35}.dfcmp .blur{filter:blur(22px);cursor:pointer}.dfcmp .fav{display:none}.dfcmp .same{color:var(--df-twin);margin-bottom:10px}
.dfcmp .base{position:absolute;left:8px;top:8px;background:color-mix(in srgb,var(--comfy-menu-bg,#353535) 85%,transparent);border-radius:4px;padding:1px 6px;font-size:12px;font-weight:600}
`;

// Duplicates: the same file (the same sha256, known once looked up) under other names, or other versions of one Civitai model for the same base model.
// Who is whose copy or version, worked out once for a list of files: asked for each card, a scan of every file was N² a draw.
const modelKey = (entry) => `${entry.model_id} ${entry.base_model} ${entry.model_size}`; // A 2.9B version is no newer 2B one.
export function twinsOf(files) {
  const bySha = new Map(), byModel = new Map(), versionIds = new Set(files.map((entry) => entry.version_id));
  const add = (map, key, entry) => map.set(key, [...(map.get(key) ?? []), entry]);
  for (const entry of files) {
    if (entry.sha256) add(bySha, entry.sha256, entry);
    if (entry.model_id) add(byModel, modelKey(entry), entry);
  }
  const copiesOf = (entry) => (entry.sha256 ? (bySha.get(entry.sha256) ?? []).filter((other) => other !== entry) : []);
  const versionsOf = (entry) => (entry.model_id ? (byModel.get(modelKey(entry)) ?? []).filter((other) => other.version_id !== entry.version_id) : []);
  const group = (entry) => (versionsOf(entry).length ? modelKey(entry) : entry.sha256);
  return { copiesOf, versionsOf,
    hasTwin: (entry) => copiesOf(entry).length > 0 || versionsOf(entry).length > 0,
    hasUpdate: (entry) => !!entry.newer && !versionIds.has(entry.newer.id), // A newer version on Civitai that isn't here yet (then it is a duplicate).
    // Copies and versions next to each other, the newest version first.
    byTwins: (order) => (a, b) => group(a).localeCompare(group(b)) || (b.published || "").localeCompare(a.published || "") || order(a, b) };
}
// What a card says of the other versions of its model that are here: that it is older than one, when a newer is, else newer (or, when its date or
// theirs isn't known, just another version), and the one to compare it with.
function versionNote(entry, others) {
  const note = (text, list) => ({ text: `${text} ${list.map((other) => shortName(other.file)).join(", ")}`, other: list[0] });
  const dated = entry.published ? others.filter((other) => other.published) : [];
  const newer = dated.filter((other) => other.published > entry.published), older = dated.filter((other) => other.published < entry.published);
  if (newer.length) return note("Older than", newer);
  return older.length ? note("Newer than", older) : note("Another version of", others);
}
// What there is to do about a file, a line each; a click does it (or asks, where it is a download).
export function notesOf(spec, entry, twins, { say, update, downloadNewer }) {
  const note = (type, text, title, onclick) => element("button", { class: `note ${type}`, title, onclick }, text);
  const notes = [];
  const compare = (other) => compareModels(spec, entry, other);
  if (twins.hasUpdate(entry)) {
    const { name, url } = entry.newer;
    notes.push(note("newer", `${name} is out`, `A newer version is on Civitai: ${name}`, (event) => menuAt(event.currentTarget, [
      ...(spec.civitai === false ? [] : [[`Download ${name} next to it`, () => downloadNewer(entry), "", "download"]]), [`See ${name} on Civitai`, () => openLink(url), "", "out"]])));
  }
  const copies = twins.copiesOf(entry), versions = twins.versionsOf(entry);
  if (copies.length) notes.push(note("dupe", `Same file as ${copies.map((copy) => shortName(copy.file)).join(", ")}`, `The same file (the same hash) as ${copies.map((copy) => copy.file).join(", ")}: one of them can go. Click to compare`, () => compare(copies[0])));
  if (versions.length) {
    const { text, other } = versionNote(entry, versions);
    notes.push(note("dupe", text, `${text}: versions of one model on Civitai. They can be for different uses (another size, a turbo): click to compare them`, () => compare(other)));
  }
  if (!entry.checked) {
    notes.push(note("fresh", "Not looked up yet", "Look it up on Civitai, by its hash", (event) => {
      event.currentTarget.disabled = true; // The answer draws the card again.
      background(askCivitai(spec, entry, { say, update }));
    }));
  }
  return notes;
}

// ⇆ Compare: two side by side, what differs marked (Ctrl+click two cards, then Compare; a duplicate's line; or a card's menu with one other picked).
export function compareModels(spec, a, b) {
  addThemeStyle();
  addStyleOnce("dfcmp-style", STYLE);
  const picture = (entry) => pictureOf(spec, entry, () => {}); // Without the star: it isn't shown here.
  const facts = [["File", (entry) => entry.file], ["Name", (entry) => entry.name || "—"], ["Size", (entry) => `${(entry.size / 1024 ** 2).toFixed(1)} MB`],
    ["Base model", (entry) => entry.base_model || "—"], ["Trigger words", (entry) => entry.trigger_words.join(", ") || "—"], ["Your settings", (entry) => entry.settings || "—"],
    ["Tags", (entry) => (entry.tags ?? []).join(", ") || "—"], ["Downloads", (entry) => entry.stats?.downloads?.toLocaleString() ?? "—"],
    ["Likes", (entry) => entry.stats?.likes?.toLocaleString() ?? "—"], ["Creator", (entry) => entry.creator || "—"], ["Updated", (entry) => (entry.updated ? dateText(entry.updated) : "—")],
    ["Newer version", (entry) => entry.newer?.name ?? "—"], ["Civitai", (entry) => (entry.checked ? (entry.found ? "found" : "not on Civitai") : "not looked up")]];
  const backdrop = element("div", { class: "df-back dfcmp-back" });
  const shut = () => { backdrop.remove(); document.removeEventListener("keydown", onCompareKey, true); };
  const onCompareKey = (event) => { if (asking()) return; if (event.key === "Escape") { event.stopPropagation(); shut(); } };
  backdrop.addEventListener("mousedown", (event) => { if (event.target === backdrop) shut(); });
  document.addEventListener("keydown", onCompareKey, true);
  backdrop.append(element("div", { class: "df-look df-win dfcmp" },
    element("div", { class: "df-win-head" }, element("h2", {}, `Compare ${spec.plural}`), element("button", { class: "close-compare", title: "Close (Esc)", "aria-label": "Close", onclick: shut }, icon("close"))),
    ...(a.sha256 && a.sha256 === b.sha256 ? [element("div", { class: "same" }, "The same file (the same hash) under two names: one of them can go.")] : []),
    element("table", {}, element("tr", {}, element("th"), element("td", {}, picture(a)), element("td", {}, picture(b))),
      ...facts.map(([label, value]) => element("tr", { class: value(a) === value(b) ? "" : "diff" }, element("th", {}, label), element("td", {}, value(a)), element("td", {}, value(b)))))));
  document.body.append(backdrop);
}
