import { app } from "../../scripts/app.js";
import { addStyleOnce, askConfirm, asking, askText, background, element, openLink } from "./dom.js";
import { sizeSlider } from "./card_size.js";
import { pollDownloads, startDownload, stopDownload, watchDownloads } from "./civitai.js";
import { blurSwitch, civitaiMedia } from "./media.js";
import { closeMenu, menuOpen } from "./menu.js";
import { BROWSERS, basesOf, copyText, fetchList, fileActions, folderOf, foldersOf, followInGraph, hasUpdate, modelsChanged, sizeText, statusLine } from "./model_files.js";
import { UPDATING, ownViews } from "./model_own.js";
import { request } from "./comfy.js";
import { updatesRunning } from "./updates.js";
import { recall, remember } from "./window_memory.js";

// "Find on Civitai", as a store: a front page of shelves (popular, new, styles...), a list for a search or a whole shelf, and a page for each model,
// with Install on all of them. Beside the store, your models and their updates (model_own.js). Civitai's answers and the downloads are the server's (model_manager.py); the downloads go on when the store closes.
// Civitai's own base model names (a name it doesn't know is refused); those of your files are added.
const BASES = ["SD 1.5", "SDXL 1.0", "Pony", "Pony V7", "Illustrious", "NoobAI", "Anima", "MOSS Image", "Flux.1 D", "Flux.1 S", "Flux.1 Krea", "Flux.1 Kontext", "Flux.2 D", "Chroma",
  "HiDream", "Qwen", "SD 3.5", "ZImageTurbo", "Wan Video", "Hunyuan Video"];
const ORDERS = ["Highest Rated", "Most Downloaded", "Newest"];
const PERIODS = [["", "All time"], ["Year", "This year"], ["Month", "This month"], ["Week", "This week"], ["Day", "Today"]];
const SHELVES = [
  { title: "Popular this week", sort: "Most Downloaded", period: "Week" },
  { title: "New", sort: "Newest" },
  { title: "Highest rated this month", sort: "Highest Rated", period: "Month" },
  { title: "Styles", tag: "style", sort: "Highest Rated", only: "loras" },
  { title: "Characters", tag: "character", sort: "Highest Rated", only: "loras" },
  { title: "Concepts", tag: "concept", sort: "Highest Rated", only: "loras" },
  { title: "Most downloaded of all time", sort: "Most Downloaded" },
];
const MEMORY = "store";

const STYLE = `
.dfcv-back{position:fixed;inset:0;background:rgb(0 0 0/.6);z-index:10000;display:flex;align-items:center;justify-content:center}
.dfcv{--dfcv-width:190px;--dfcv-fg:var(--fg-color,#fff);--dfcv-muted:color-mix(in srgb,var(--descrip-text,#999) 80%,var(--dfcv-fg));--dfcv-line:var(--border-color,#4e4e4e);--dfcv-field:var(--comfy-input-bg,#222);--dfcv-go:var(--primary-background,#0b8ce9);
  --dfcv-full:color-mix(in srgb,var(--dfcv-go) 78%,#000);--dfcv-on:color-mix(in srgb,var(--dfcv-go) 35%,var(--dfcv-field));--dfcv-link:color-mix(in srgb,var(--dfcv-go) 55%,var(--dfcv-fg));--dfcv-card:color-mix(in srgb,var(--comfy-menu-bg,#353535) 70%,var(--dfcv-field));
  background:var(--comfy-menu-bg,#353535);color:var(--dfcv-fg);border:1px solid var(--dfcv-line);border-radius:10px;width:min(1300px,95vw);height:min(920px,94vh);display:flex;flex-direction:column;overflow:hidden;
  font:14px/1.4 var(--font-inter,Inter,sans-serif);box-shadow:0 10px 40px rgb(0 0 0/.6);box-sizing:border-box}
.dfcv *{scrollbar-width:thin;scrollbar-color:var(--dfcv-line) transparent}.dfcv :focus-visible{outline:2px solid var(--dfcv-link);outline-offset:1px}
.dfcv h2{margin:0;font-size:18px}.dfcv h3{margin:0;font-size:17px}.dfcv .top{display:flex;gap:8px;padding:10px 24px;align-items:center;flex-wrap:wrap}.dfcv .top.head{gap:0 20px;padding-block:0;border-bottom:1px solid var(--dfcv-line)}.dfcv .top.note{padding-block:0}
.dfcv input:not([type]),.dfcv select{background:var(--dfcv-field);color:var(--input-text,#ddd);border:1px solid var(--dfcv-line);border-radius:6px;padding:6px 10px;min-height:34px;box-sizing:border-box;font:inherit}
.dfcv button{background:var(--dfcv-field);color:inherit;border:1px solid var(--dfcv-line);border-radius:6px;padding:5px 14px;min-height:34px;cursor:pointer;font:inherit}.dfcv button:hover{border-color:var(--dfcv-fg)}
.dfcv button.on{background:var(--dfcv-on);border-color:var(--dfcv-go)}.dfcv button.go{background:var(--dfcv-full);border-color:var(--dfcv-full);color:#fff;font-weight:600}.dfcv button.go:hover{border-color:var(--dfcv-fg)}.dfcv button.use{border-color:var(--dfcv-go)}
.dfcv button:is(.link,.all,.back){background:none;border:0;padding:0;min-height:0;text-align:left}.dfcv button.link:hover{text-decoration:underline}.dfcv button:is(.all,.back,.creator){color:var(--dfcv-link)}.dfcv button:is(.all,.back){min-height:34px}.dfcv button:is(.all,.back):hover{color:var(--dfcv-fg)}
.dfcv .sections{display:flex;gap:20px}.dfcv .sections button{display:flex;align-items:center;gap:7px;height:54px;padding:2px 0 0;background:none;border:0;border-bottom:2px solid transparent;border-radius:0;color:var(--dfcv-muted)}
.dfcv .sections button:hover{color:var(--dfcv-fg)}.dfcv .sections button.on{color:var(--dfcv-fg);border-color:var(--dfcv-go);font-weight:600}.dfcv .count{background:var(--dfcv-on);color:var(--dfcv-fg);border-radius:10px;padding:0 8px;font-size:12px;font-weight:600}
.dfcv .search{flex:1;min-width:150px;display:flex;background:var(--dfcv-field);border:1px solid var(--dfcv-line);border-radius:6px}.dfcv .search:focus-within{border-color:var(--dfcv-link)}.dfcv .search input.query{flex:1;min-width:0;background:none;border:0;outline:none}.dfcv .search button{background:none;border:0;color:var(--dfcv-link)}
.dfcv .tools{display:flex;gap:8px;margin-left:auto}.dfcv .gap{flex:1}
.dfcv label{display:flex;gap:6px;align-items:center}.dfcv .muted{color:var(--dfcv-muted);font-size:13px;overflow-wrap:anywhere}.dfcv .status{font-size:13px;min-height:18px;flex:1}.dfcv .hint{padding:0 24px}.dfcv .hint:empty{display:none}
.dfcv .view{flex:1;overflow:auto;min-height:0;display:flex;flex-direction:column;gap:26px;padding:10px 24px 24px}.dfcv .view .view{padding:0}.dfcv .view>*{flex:none}.dfcv .view[data-own=mine]{gap:14px}
.dfcv .shelf-head{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:8px}.dfcv .shelf-head h3{flex:1}.dfcv .shelf .cards{display:flex;gap:14px;overflow-x:auto;padding-bottom:8px;min-height:120px}.dfcv .shelf .cards>button{align-self:flex-start}
.dfcv .shelf .card{flex:0 0 min(var(--dfcv-width)*var(--df-cards),100%)}.dfcv .shelf.lead .card{flex-basis:min(max(240px,(100% - 42px)/4)*var(--df-cards),100%)}.dfcv .shelf.lead .pic{aspect-ratio:16/10}.dfcv :is(.shelf.lead,[data-own=mine]) .pic img{object-position:50% 20%}.dfcv .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(var(--dfcv-width)*var(--df-cards),100%),1fr));gap:14px;align-content:start}
.dfcv [data-own=mine]{--dfcv-width:210px}.dfcv [data-own=mine] .pic{aspect-ratio:4/3}.dfcv [data-own=mine] .action:last-child button.go{flex:1}
.dfcv .card{background:var(--dfcv-card);border:1px solid var(--dfcv-line);border-radius:10px;overflow:hidden;display:flex;flex-direction:column;min-width:0}
.dfcv .pic{aspect-ratio:1;background:var(--dfcv-field);display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative;cursor:pointer}
.dfcv .pic img,.dfcv .pic video{width:100%;height:100%;object-fit:cover;display:block}.dfcv .pic .none{font-size:40px;opacity:.35}.dfcv .pic .blur{filter:blur(22px)}
.dfcv .base{position:absolute;left:8px;top:8px;background:color-mix(in srgb,var(--comfy-menu-bg,#353535) 85%,transparent);border-radius:4px;padding:1px 6px;font-size:12px;font-weight:600}
.dfcv .body{padding:10px 12px 12px;display:flex;flex-direction:column;gap:4px;flex:1}.dfcv .card .title{font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.dfcv .action{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.dfcv .card .action{margin-top:auto;padding-top:6px}.dfcv .card .action~.action{margin-top:0}.dfcv .action progress{flex:1;min-width:50px;width:90px}.dfcv progress{accent-color:var(--dfcv-go)}
.dfcv .page-head{display:flex;gap:24px;align-items:flex-start;flex-wrap:wrap}.dfcv .page-head .pic{width:168px;border-radius:16px;flex:none}.dfcv .page-head .who{flex:1;min-width:220px;display:flex;flex-direction:column;gap:8px;align-items:flex-start}
.dfcv .page-head h3{font-size:30px;line-height:1.15;letter-spacing:-.01em;overflow-wrap:anywhere}.dfcv .install{display:flex;flex-direction:column;gap:10px;width:310px;box-sizing:border-box;padding:16px;background:var(--dfcv-card);border:1px solid var(--dfcv-line);border-radius:10px}
.dfcv .install .action button:is(.go,.use){flex:1;min-height:42px;font-size:15px}.dfcv .install label{flex-direction:column;align-items:stretch}.dfcv .install select{font-size:14px}.dfcv .install .out{align-self:flex-start;color:var(--dfcv-link);min-height:28px}
.dfcv .chips{display:flex;gap:8px;flex-wrap:wrap}.dfcv .chips button{padding:3px 12px;min-height:30px;font-size:13px;border-radius:16px;overflow-wrap:anywhere}
.dfcv .gallery{display:flex;gap:14px;overflow-x:auto;padding-bottom:8px}.dfcv .gallery .pic{aspect-ratio:auto;height:300px;flex:none;min-width:150px;border-radius:10px}.dfcv .gallery .pic img,.dfcv .gallery .pic video{width:auto;max-width:520px}
.dfcv .about{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr));gap:24px 40px}.dfcv section>h3{margin-bottom:10px}
.dfcv .text{white-space:pre-line;line-height:1.6;overflow-wrap:anywhere;max-width:850px}.dfcv .text.short{display:-webkit-box;-webkit-line-clamp:6;-webkit-box-orient:vertical;overflow:hidden}.dfcv .text~button{margin-top:8px}
.dfcv .pic .fav{position:absolute;right:8px;top:8px;line-height:1;padding:0;width:34px;font-size:16px}.dfcv .pic .fav.on{color:gold;background:rgb(0 0 0/.7)}
.dfcv [data-own=updates] .shelf-head h3{font-size:22px}.dfcv .updates{display:flex;flex-direction:column;gap:24px}.dfcv .updates h3{margin-bottom:4px;font-size:14px;color:var(--dfcv-muted)}.dfcv .update{display:flex;flex-wrap:wrap;gap:12px 18px;align-items:center;padding:16px 0;border-top:1px solid var(--dfcv-line)}
.dfcv .update .pic{width:76px;flex:none;border-radius:12px}.dfcv .update .pic :is(.base,.fav){display:none}.dfcv .update .who{flex:1 1 260px;min-width:0;display:flex;flex-direction:column;gap:3px;align-items:flex-start}.dfcv .update .title{font-weight:600;font-size:16px}
.dfcv .update .news{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.dfcv .update .action{min-width:220px;justify-content:flex-end}
.dfcv:is([data-view=mine],[data-view=updates]) .in-store,.dfcv[data-view=updates] .not-updates,.dfcv:not([data-view=mine]) [data-kind=text_encoders]{display:none}
.dfcv .more{align-self:center}.dfcv .jobs{max-height:140px;overflow:auto;border-top:1px solid var(--dfcv-line);padding:8px 24px;display:flex;flex-direction:column;gap:4px}.dfcv .jobs:empty{display:none}
.dfcv .job{display:flex;gap:8px;align-items:center;font-size:13px}.dfcv .job .name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dfcv .job progress{width:180px}
.dfcv .job.error .state{color:var(--error-text,#ff4444)}.dfcv .job button{padding:1px 10px;min-height:26px;font-size:12px}
`;

// The one that came out last: a page can list its versions in another order. Without dates, the first one.
const newest = (versions) => versions.reduce((best, version) => ((version.published ?? "") > (best.published ?? "") ? version : best), versions[0]);
// The version a card stands for: the newest one for the base model asked for (Civitai finds a model by any of its versions, and the newest may be
// for another base model), else the newest that has a file ComfyUI loads.
function pickVersion(versions, base) {
  const usable = versions.filter((version) => version.file);
  return newest(usable.filter((version) => version.base_model === base)) ?? newest(usable) ?? versions[0];
}
// An older version that is here, for the same base model and model size: then the button says Update. The same rule as the server's for 🆕
// (model_info.newer_version): a version that names no size can be for yours.
function olderHere(versions, version, installedAs) {
  return newest(versions.filter((other) => other.base_model === version.base_model && ["", other.model_size ?? ""].includes(version.model_size ?? "")
    && (other.published ?? "") < (version.published ?? "") && installedAs(other)));
}
// The base model most of your files are for: the store opens with it.
function usualBase(files) {
  const counts = new Map();
  for (const { base_model: base } of files) if (base) counts.set(base, (counts.get(base) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}
// A version without pictures Civitai shows (none, or only NSFW ones) has another version's.
const coverOf = (versions, version) => version?.images[0] ?? versions.find((other) => other.images.length)?.images[0];
const withoutNSFW = (page) => ({ ...page, versions: page.versions.map((version) => ({ ...version, images: version.images.filter((image) => (image.nsfwLevel ?? 1) < 4) })) });
const slashes = (file) => file.replaceAll("\\", "/");
const short = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const counts = (item) => `👍 ${short.format(item.likes)} · ⬇ ${short.format(item.downloads)}`;
const options = (select, entries, value) => {
  select.replaceChildren(...entries.map(([key, label]) => element("option", { value: key }, label)));
  select.value = value;
};

// spec, files: the kind the store opens with and its files (null: not read yet); usesOf(spec): what "Use" does with an installed file, (file, event) => ..., if anything.
export async function openStore(spec, files, usesOf = () => null) {
  addStyleOnce("dfcv-style", STYLE);
  const kept = recall(MEMORY).bases ?? {}; // The base model last chosen, by kind.
  const own = new Map(), asked = new Map(), unread = new Map(); // kind -> your files, once read; how often they were asked for; why they couldn't be read.
  const here = new Map(), gone = new Set(); // "kind version" -> its file; "kind file" of the ones deleted or renamed since the store opened.
  const fresh = new Set(), starting = new Set(); // "kind version" of the downloads that finished here; the versions asked for just now.
  const filesOf = (which) => own.get(which.kind) ?? [];
  const entryOf = (which, file) => filesOf(which).find((entry) => slashes(entry.file) === slashes(file));
  const mark = (which, what) => `${which.kind} ${what}`;
  function installedAs(version, which = spec) {
    const known = here.get(mark(which, version?.id));
    if (known || !version?.installed) return known;
    return gone.has(mark(which, slashes(version.installed))) ? undefined : version.installed;
  }
  let jobs = [], views = [], base = "", kindTurn = 0, section = "store", order = {}; // order: the one last chosen for a search.
  const query = element("input", { class: "query" });
  const baseSelect = element("select", { title: "Base model" });
  const nsfw = element("input", { type: "checkbox" });
  const folderList = element("datalist", { id: "dfcv-folders" });
  const folder = element("input", { placeholder: "(top folder)", list: "dfcv-folders" });
  const keyButton = element("button", { title: "Some models can only be downloaded with your Civitai API key (Civitai → Account settings → API keys)" }, "🔑 API key");
  const { status, say } = statusLine();
  const hint = element("div", { class: "muted hint in-store" });
  const dialog = element("div", { class: "dfcv" });
  const backButton = element("button", { class: "back", title: "Back (Esc)", onclick: () => goBack() }, "‹ Back");
  const sections = [["store", "Store"], ["mine", "My models"], ["updates", "Updates"]].map(([name, title]) => element("button", { "data-section": name, onclick: () => showSection(name) }, title));
  const tabs = BROWSERS.map((item) => element("button", { "data-kind": item.kind, onclick: () => background(showKind(item)) },
    item.plural.replace(/^./, (letter) => letter.toUpperCase())));
  const place = element("div", { style: "display:contents" });
  const jobsBox = element("div", { class: "jobs" });
  const back = element("div", { class: "dfcv-back" });
  const blurToggle = blurSwitch(() => views.forEach((view) => view.draw()));
  const stopWatching = watchDownloads(showJobs);
  const onKey = (event) => {
    if (asking() || event.key !== "Escape" || document.querySelector(".dfmi-back, .dfmv-back")) return; // A window over the store has the keys.
    event.stopPropagation();
    if (menuOpen()) closeMenu();
    else if (views.length > 1) goBack();
    else close();
  };
  function close() {
    stopWatching();
    closeMenu();
    blurToggle.dispose();
    views.forEach((view) => view.close?.());
    views = [];
    back.remove();
    document.removeEventListener("keydown", onKey, true);
  }

  // The views (front page, list, model page) lie on each other: Back shows the one under, as it was left.
  function showTop() {
    const view = views.at(-1);
    place.replaceChildren(view.root);
    view.root.scrollTop = view.scroll ?? 0;
    for (const [box, left] of view.sideways ?? []) box.scrollLeft = left; // What leaves the page forgets where it was scrolled to.
    backButton.style.display = views.length > 1 ? "" : "none";
    dialog.dataset.view = view.own ?? "store"; // Which of the controls at the top it uses.
    query.placeholder = view.own ? `Search your ${spec.plural} by file, name, trigger word, tag or creator…` : `Search ${spec.plural} on Civitai…`;
    sections.forEach((button) => button.classList.toggle("on", button.dataset.section === section));
    refresh();
  }
  function open(view) {
    const under = views.at(-1);
    if (under) {
      Object.assign(under, { scroll: under.root.scrollTop, focus: document.activeElement,
        sideways: [...under.root.querySelectorAll(".shelf .cards, .gallery")].map((box) => [box, box.scrollLeft]) });
    }
    views.push(view);
    showTop();
    if (views.length > 1) backButton.focus({ preventScroll: true }); // What had the focus is gone with its view.
  }
  function goBack() {
    if (views.length < 2) return;
    views.pop().close?.();
    showTop();
    say("");
    views.at(-1).focus?.focus?.({ preventScroll: true });
  }
  function toFront() {
    if (views.length < 2) return;
    while (views.length > 1) views.pop().close?.();
    showTop();
  }
  // Another base model or NSFW choice: from the front page again, and a list or a model's page on it asks again.
  function restart() {
    const again = views.at(-1)?.again;
    fromStart();
    if (again) open(again());
  }
  function fromStart() {
    views.forEach((view) => view.close?.());
    views = [];
    say("");
    open({ store: homeView, mine: ownSide.mineView, updates: ownSide.updatesView }[section]());
  }
  function showSection(name) {
    kindTurn++; // A kind still being read doesn't come up here.
    section = name;
    query.value = "";
    if (name !== "mine" && spec.civitai === false) useKind(BROWSERS[0]);
    fromStart();
  }

  // Your files of a kind, read again: what the buttons, "My models" and "Updates" go by.
  async function load(which) {
    const turn = (asked.get(which.kind) ?? 0) + 1;
    asked.set(which.kind, turn);
    let files;
    try {
      files = await fetchList(which.kind);
    } catch (error) {
      unread.set(which.kind, error.message);
      if (views[0]?.own) views[0].draw();
      throw error;
    }
    if (asked.get(which.kind) === turn) keepFiles(which, files);
  }
  // What stands in place of files that aren't there to show yet; "" once every kind asked about is read.
  function unreadText(kinds) {
    const missing = kinds.filter(({ kind }) => !own.has(kind));
    if (!missing.length) return "";
    const why = missing.map(({ kind }) => unread.get(kind)).find(Boolean);
    return why ? `Your files could not be listed: ${why}` : "Reading your files…";
  }
  function keepFiles(which, files) {
    const first = !own.has(which.kind);
    for (const entry of filesOf(which)) {
      here.delete(mark(which, entry.version_id));
      gone.add(mark(which, slashes(entry.file)));
    }
    for (const entry of files) {
      if (entry.version_id) here.set(mark(which, entry.version_id), entry.file);
      gone.delete(mark(which, slashes(entry.file)));
    }
    own.set(which.kind, files);
    const count = updateCount();
    sections[2].replaceChildren("Updates", ...(count ? [element("span", { class: "count" }, `${count}`)] : []));
    if (views[0]?.own) views[0].draw();
    refresh();
    if (which.kind !== spec.kind) return;
    suggestFolders();
    if (first && views.length === 1) { // Opened before they were read: now the base model most of them are for is known.
      const before = base;
      chooseBase();
      if (base !== before && !views[0].own) fromStart();
    }
  }
  const updateCount = () => UPDATING.reduce((sum, which) => sum + filesOf(which).filter((entry) => hasUpdate(entry, filesOf(which))).length, 0);
  const loadAll = () => Promise.all(UPDATING.map(load));
  const update = (which, entry) => { if (entry) keepFiles(which, filesOf(which).map((other) => (other.file === entry.file ? entry : other))); };
  const change = (which, entry) => { update(which, entry); modelsChanged(which.kind); }; // The browser under the store and the sidebar panel show it too.
  const actions = new Map(); // kind -> its fileActions.
  function actionsOf(which) {
    if (!actions.has(which.kind)) {
      actions.set(which.kind, fileActions(which, { files: () => filesOf(which), say, update: (entry) => change(which, entry),
        follow: (from, to) => followInGraph(which, from, to), reload: async () => {
          await load(which);
          modelsChanged(which.kind);
          background(app.refreshComboInNodes?.());
        } }));
    }
    return actions.get(which.kind);
  }
  const newView = (parts = {}) => ({ root: element("div", { class: "view", "data-own": parts.own ?? "" }), actions: [], ...parts });
  const refresh = () => views.at(-1)?.actions.forEach((action) => action());

  const find = (filters, cursor = "") => request(`/modelforge/civitai/search?${new URLSearchParams({ kind: spec.kind, base, nsfw: nsfw.checked ? "1" : "0", cursor,
    query: filters.query ?? "", sort: filters.sort ?? "", period: filters.period ?? "", tag: filters.tag ?? "", creator: filters.creator ?? "" })}`);

  // Install, Update, the progress with Stop, or Use: what the version's state asks for. It changes only with that state, so a button isn't replaced
  // under the mouse while a download tells its progress.
  const specOf = (item) => item.spec ?? spec; // An update in the list can be of another kind than the store shows.
  // The file a version is an update of: named with the update, or an older version that is here.
  function oldOf(item, version) {
    const which = specOf(item), named = item.old ?? version.old;
    if (named && entryOf(which, named)) return named;
    return installedAs(olderHere(item.versions, version, (other) => installedAs(other, which)), which);
  }
  function stateOf(item, version) {
    if (!version) return "loading";
    if (jobs.some((job) => job.status === "downloading" && job.version_id === version.id)) return "downloading";
    if (starting.has(version.id)) return "starting";
    if (installedAs(version, specOf(item))) return "installed";
    if (!version.file) return "none";
    return oldOf(item, version) ? "update" : "install";
  }
  function buttonsFor(state, item, version, extra) {
    const which = specOf(item), use = usesOf(which), file = installedAs(version, which);
    const start = (text, title, to) => [element("button", { class: "go", title, onclick: () => background(install(which, version, to)) }, text)];
    const parts = {
      loading: () => [],
      downloading: () => [element("progress", { max: 100 }), element("button", { class: "stop", onclick: () => background(stopDownload(jobOf(version))) }, "Stop")],
      starting: () => [element("span", { class: "muted" }, "Starting…")],
      installed: () => [...(use ? [element("button", { class: "use", title: `Put ${file} in the node`, onclick: (event) => background(useFile(which, use, file, event)) }, "Use")] : []),
        element("span", { class: "installed muted", title: file }, "✓ Installed"), ...extra(file)],
      none: () => [element("span", { class: "muted" }, "No file ComfyUI loads")],
      update: () => start("Update", `Download ${version.name} next to the version you have (${oldOf(item, version)}), which stays`, folderOf(oldOf(item, version))),
      install: () => start("Install", `Download ${version.name} (${version.file.name})`),
    };
    return parts[state]();
  }
  const jobOf = (version) => jobs.find((job) => job.status === "downloading" && job.version_id === version.id);
  // extra(file): more buttons once it is installed.
  function actionOf(view, item, versionOf, extra = () => []) {
    const box = element("div", { class: "action" });
    let shown = null;
    const update = () => {
      const version = versionOf(), which = specOf(item), state = stateOf(item, version), file = installedAs(version, which);
      const key = [version?.id, state, file, Boolean(file && entryOf(which, file))].join(" "); // In the list, it can be deleted too.
      if (key !== shown) box.replaceChildren(...buttonsFor(state, item, version, extra));
      shown = key;
      const job = state === "downloading" && jobOf(version);
      if (job) box.querySelector("progress").value = percentOf(job);
    };
    update();
    view.actions.push(update);
    return box;
  }
  // to: the old version's folder ("" is the top one) for an update, else the folder typed at the top.
  async function install(which, version, to = folder.value.trim()) {
    starting.add(version.id);
    refresh();
    try {
      const job = await startDownload(which.kind, version.id, to);
      jobs = [job, ...jobs.filter((other) => other.id !== job.id)];
      say(`Downloading ${job.file}…`);
    } catch (error) {
      say(error.message);
    } finally {
      starting.delete(version.id);
      refresh();
    }
  }
  // The store closes, so the node and the message about it are seen. The file by its name in ComfyUI's list (\\ on Windows).
  async function useFile(which, use, file, event) {
    let entry;
    try { entry = (await fetchList(which.kind)).find((other) => slashes(other.file) === slashes(file)); } catch (error) { return say(error.message); }
    if (!entry) return say(`${file} is no longer there.`);
    close();
    use(entry.file, event);
  }

  function pictureOf(image, onClick) {
    const box = element("div", { class: "pic", onclick: onClick });
    const nothing = () => element("span", { class: "none" }, spec.icon);
    if (!image) box.append(nothing());
    else {
      const { wrapper, media } = civitaiMedia(image.url, image); // R and up blurred (Blur NSFW), a video waits for ▶.
      media.addEventListener("error", () => wrapper.replaceWith(nothing()));
      box.append(wrapper);
    }
    return box;
  }
  function card(view, item) {
    const version = pickVersion(item.versions, base), openPage = () => open(pageView(item, version?.id));
    const pic = pictureOf(coverOf(item.versions, version), openPage);
    if (version?.base_model) pic.append(element("span", { class: "base" }, version.base_model));
    return element("div", { class: "card" }, pic, element("div", { class: "body" },
      element("button", { class: "link title", title: item.name, onclick: openPage }, item.name),
      element("div", { class: "muted" }, item.creator ? `by ${item.creator}` : ""),
      element("div", { class: "muted" }, [counts(item), version?.file && sizeText(version.file.size), version?.early_access && "early access"].filter(Boolean).join(" · ")),
      ...(spec.civitaiHint && version?.file ? [element("div", { class: "muted file" }, version.file.name)] : []), // The hint says to go by it.
      actionOf(view, item, () => version)));
  }

  // A shelf asks Civitai once it is scrolled to. without: the model whose page it is on.
  function shelf(view, filters, watch, { without = null, look = "" } = {}) {
    const cards = element("div", { class: "cards" });
    const box = element("section", { class: `shelf ${look}` }, element("div", { class: "shelf-head" }, element("h3", {}, filters.title),
      element("button", { class: "all", onclick: () => open(listView(filters)) }, "See all")), cards);
    let items = null;
    const draw = () => {
      if (!items) return;
      cards.replaceChildren(...(items.length ? items.map((item) => card(view, item)) : [element("span", { class: "muted" }, "Nothing here for this base model.")]));
    };
    const loading = () => cards.replaceChildren(element("span", { class: "muted" }, "Loading…"));
    const ask = async () => {
      loading();
      try {
        items = (await find(filters)).items.filter((item) => item.id !== without);
        draw();
      } catch (error) {
        cards.replaceChildren(element("span", { class: "muted" }, error.message), element("button", { class: "again", onclick: () => background(ask()) }, "Try again"));
      }
    };
    loading();
    watch(box, ask);
    return { box, draw };
  }
  // Runs a shelf's step when it comes near the visible part of its view, once.
  function shelfWatcher(view) {
    const steps = new Map();
    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        background(steps.get(target)());
      }
    }, { root: view.root, rootMargin: "200px" }); // Without the root, the margin does nothing inside a scrolled box.
    view.close = () => observer.disconnect();
    return (box, step) => { steps.set(box, step); observer.observe(box); };
  }
  function homeView() {
    const view = newView(), watch = shelfWatcher(view);
    const shelves = SHELVES.filter(({ only }) => !only || only === spec.kind).map((filters, index) => shelf(view, filters, watch, { look: index ? "" : "lead" })); // The first one is bigger.
    view.root.append(...shelves.map(({ box }) => box));
    view.draw = () => {
      view.actions = [];
      shelves.forEach(({ draw }) => draw());
    };
    return view;
  }

  function listView({ title, ...filters }) {
    const view = newView({ filters: { title, ...filters }, again: () => listView(view.filters) });
    const tell = (text) => { if (!views.includes(view) || views.at(-1) === view) say(text); }; // Not over a page opened from it meanwhile.
    const sort = element("select", { title: "Order" }), period = element("select", { title: "Counted over" });
    const grid = element("div", { class: "grid" }), more = element("button", { class: "more", onclick: () => background(load(true)) }, "Load more");
    let items = null, next = null, turn = 0;
    options(sort, ORDERS.map((name) => [name, name]), filters.sort ?? ORDERS[0]);
    options(period, PERIODS, filters.period ?? "");
    view.close = () => { turn++; }; // An answer that comes after that says nothing.
    view.root.append(element("div", { class: "shelf-head" }, element("h3", {}, title), sort, period), grid, more);
    view.draw = () => {
      view.actions = [];
      more.style.display = next ? "" : "none";
      if (items) grid.replaceChildren(...(items.length ? items.map((item) => card(view, item)) : [element("div", { class: "muted" }, `No ${spec.plural} found: try other words or another base model.`)]));
    };
    async function load(again = false) {
      const run = ++turn;
      tell(again ? "Loading more…" : "Searching Civitai…");
      try {
        const result = await find(view.filters, again ? next : "");
        if (run !== turn) return; // Asked again meanwhile.
        items = again ? [...items, ...result.items] : result.items;
        next = result.next;
        view.draw();
        tell(`${items.length} ${items.length === 1 ? spec.one : spec.plural}${next ? ", more with Load more" : ""}.`);
      } catch (error) {
        if (run === turn) tell(error.message);
      }
    }
    for (const select of [sort, period]) {
      select.addEventListener("change", () => {
        Object.assign(view.filters, { sort: sort.value, period: period.value });
        if (filters.query) order = { sort: sort.value, period: period.value }; // The next search has it too.
        background(load());
      });
    }
    view.draw();
    background(load());
    return view;
  }

  function pageView(item, versionId) {
    const view = newView({ again: () => pageView(item, versionId) }), watch = shelfWatcher(view);
    const wanted = item.versions.find((version) => version.id === versionId && version.old); // Opened from Updates: the update of that file.
    const others = item.creator && shelf(view, { title: `More by ${item.creator}`, creator: item.creator, sort: "Most Downloaded" }, watch, { without: item.id });
    const content = element("div", { class: "view", style: "overflow:visible" });
    let page = item, whole = false, problem = ""; // The card's data first, the whole page once it is here.
    view.root.append(content, ...(others ? [others.box] : []));
    const draw = () => {
      const version = page.versions.find((other) => other.id === versionId) ?? page.versions[0];
      content.replaceChildren(pageHead(view, page, version, (id) => { versionId = id; view.draw(); }), ...pageParts(page, version),
        ...(whole ? [] : [element("div", { class: "muted" }, problem || "Loading the model's page…")]));
    };
    view.draw = () => {
      view.actions = [];
      draw();
      if (others) others.draw();
    };
    draw();
    background((async () => {
      try {
        const answer = await request(`/modelforge/civitai/model?${new URLSearchParams({ kind: spec.kind, id: item.id })}`);
        page = nsfw.checked ? answer : withoutNSFW(answer); // A search leaves those pictures out itself, a page has them all.
        if (wanted) page = { ...page, versions: page.versions.map((version) => (version.id === wanted.id ? { ...version, old: wanted.old } : version)) };
        whole = true;
      } catch (error) {
        problem = error.message;
      }
      view.draw();
    })());
    return view;
  }
  function pageHead(view, page, version, pick) {
    const versions = element("select", { title: "Version", onchange: () => pick(Number(versions.value)) });
    const label = (other) => [other.name, other.base_model, installedAs(other) && "✓"].filter(Boolean).join(" · ");
    options(versions, page.versions.map((other) => [other.id, label(other)]), version?.id);
    const fileName = element("div", { class: "muted" });
    const showFiles = () => {
      page.versions.forEach((other, index) => { versions.options[index].textContent = label(other); });
      const file = installedAs(version), old = !file && version && oldOf(page, version);
      fileName.textContent = old ? `Goes next to ${old}, which stays.` : file || version?.file?.name || "";
    };
    showFiles();
    view.actions.push(showFiles);
    const deleting = (file) => {
      const entry = entryOf(spec, file);
      return entry ? [element("button", { class: "delete", title: `Delete ${file}`, onclick: () => background(actionsOf(spec).deleteFile(entry)) }, "🗑 Delete")] : [];
    };
    const facts = [version?.file?.size && sizeText(version.file.size), version?.published.slice(0, 10), version?.early_access && "early access (may need your API key)"].filter(Boolean).join(" · ");
    return element("div", { class: "page-head" }, pictureOf(coverOf(page.versions, version)),
      element("div", { class: "who" }, element("h3", {}, page.name),
        ...(page.creator ? [element("button", { class: "link creator", onclick: () => open(listView({ title: `By ${page.creator}`, creator: page.creator })) }, `by ${page.creator}`)] : []),
        element("div", {}, counts(page)),
        element("div", { class: "chips tags" }, ...page.tags.map((tag) => element("button", { title: `More with the tag ${tag}`, onclick: () => open(listView({ title: `Tag: ${tag}`, tag })) }, tag)))),
      element("div", { class: "install" }, element("label", { class: "muted" }, "Version", versions), actionOf(view, page, () => version, deleting), element("div", { class: "muted" }, facts), fileName,
        element("button", { class: "link out", onclick: () => openLink(page.url + (version ? `?modelVersionId=${version.id}` : "")) }, "Open on Civitai ↗")));
  }
  function textPart(title, text) {
    if (!text) return [];
    const box = element("div", { class: "text" }, text), long = text.length > 600 || text.split("\n").length > 6;
    const toggle = element("button", { onclick: () => { toggle.textContent = box.classList.toggle("short") ? "Show more" : "Show less"; } }, "Show more");
    if (long) box.classList.add("short");
    return [element("section", {}, element("h3", {}, title), box, ...(long ? [toggle] : []))];
  }
  function pageParts(page, version) {
    const words = version?.trigger_words ?? [], pictures = version?.images ?? [];
    return [
      ...(pictures.length ? [element("div", { class: "gallery" }, ...pictures.map((image) => pictureOf(image, () => { if (image.page) openLink(image.page); })))] : []),
      element("div", { class: "about" }, ...textPart(`What's new in ${version?.name}`, version?.notes), ...(words.length ? [element("section", {}, element("h3", {}, "Trigger words"), element("div", { class: "chips words" },
        ...words.map((word) => element("button", { title: "Copy", onclick: () => background(copyText(word, say)) }, word))))] : [])), ...textPart("About this model", page.description)];
  }

  async function showKey() {
    try {
      const key = await request("/modelforge/civitai/key");
      keyButton.textContent = key.set ? "🔑 API key ✓" : "🔑 API key";
      keyButton.dataset.source = key.source ?? "";
    } catch { /* The search still works without it. */ }
  }
  keyButton.addEventListener("click", async () => {
    if (keyButton.dataset.source === "environment") return say("The API key comes from CIVITAI_API_KEY in ComfyUI's environment: change it there.");
    const key = (await askText("Your Civitai API key (Civitai → Account settings → API keys). It is kept in the ComfyUI user folder and only sent to Civitai. Empty removes it:", ""));
    if (key === null) return;
    if (!key.trim() && !(keyButton.dataset.source && await askConfirm("Remove the saved Civitai API key?"))) return;
    try {
      const result = await request("/modelforge/civitai/key", { method: "POST", body: JSON.stringify({ key: key.trim() }) });
      say(result.set ? "API key saved." : "API key removed.");
    } catch (error) { say(error.message); }
    await showKey();
  });

  // The downloads: progress, Stop, and Clear for finished ones. One that finishes marks its model everywhere in the store.
  const percentOf = (job) => (job.total ? Math.min(100, Math.round((job.done / job.total) * 100)) : 0);
  function jobRow(job) {
    const version = job.version ? ` · ${job.version}` : "";
    return element("div", { class: `job ${job.status}` },
      element("span", { class: "name", title: job.file }, `${job.model}${version} → ${job.file}`),
      ...(job.status === "downloading" ? [element("progress", { max: 100 })] : []),
      element("span", { class: "state" }),
      element("button", { onclick: () => background(stopDownload(job)) }, job.status === "downloading" ? "Stop" : "Clear"));
  }
  let rowsShown = "";
  function showJobs(now, finished) {
    jobs = now;
    const rows = jobs.map((job) => `${job.id} ${job.status}`).join("|");
    if (rows !== rowsShown) jobsBox.replaceChildren(...jobs.map(jobRow)); // Else only the progress moves: a button isn't replaced under the mouse.
    rowsShown = rows;
    jobs.forEach((job, index) => {
      const row = jobsBox.children[index], bar = row.querySelector("progress"), percent = percentOf(job), of = job.total ? ` of ${sizeText(job.total)}` : "";
      if (bar) bar.value = percent;
      row.querySelector(".state").textContent = { downloading: `${percent}% · ${sizeText(job.done)}${of}`, done: "✓ Done", cancelled: "Stopped", error: job.error }[job.status];
    });
    for (const job of finished) {
      const which = BROWSERS.find((item) => item.kind === job.kind);
      here.set(mark(which, job.version_id), job.file);
      fresh.add(mark(which, job.version_id));
      background(load(which));
      say(`Installed ${job.file}: it is in the browser and the loaders' lists.`);
    }
    refresh();
  }

  function chooseBase() {
    const its = filesOf(spec), names = [...new Set([...BASES, ...basesOf(its)])], last = kept[spec.kind];
    base = last === "" || names.includes(last) ? last : usualBase(its);
    options(baseSelect, [["", "All base models"], ...names.map((name) => [name, `For ${name}`])], base);
  }
  function suggestFolders() {
    folderList.replaceChildren(...foldersOf(filesOf(spec)).map((name) => element("option", { value: name })));
  }
  function useKind(next) {
    spec = next;
    chooseBase();
    suggestFolders();
    folder.title = `The folder (inside models/${spec.kind}) the downloads go to; / for subfolders`;
    folder.value = "";
    hint.textContent = spec.civitaiHint ?? "";
    tabs.forEach((tab) => tab.classList.toggle("on", tab.dataset.kind === spec.kind));
  }
  async function showKind(next) {
    const turn = ++kindTurn;
    if (next.kind === spec.kind) return;
    let problem = "";
    try { if (!own.has(next.kind)) await load(next); } catch (error) { problem = error.message; }
    if (turn !== kindTurn || !back.isConnected) return;
    query.value = "";
    if (section === "updates") section = "store"; // From a page opened there: the updates are of every kind.
    useKind(next);
    fromStart();
    if (problem) say(problem);
  }
  // The words typed, as a list; none: the front page, asked again.
  function search() {
    const words = query.value.trim();
    if (views.at(-1).own) return; // Your models are searched as you type.
    if (section === "store" && words) toFront();
    else {
      section = "store";
      fromStart();
    }
    if (words) open(listView({ title: `Results for “${words}”`, query: words, ...order }));
    query.focus();
  }
  // What "My models" and "Updates" use of the store.
  const ownSide = ownViews({ newView, options, say, filesOf, loadAll, update: change, unreadText, updateCount, usesOf, useFile, actionOf, actionsOf, spec: () => spec, words: () => query.value,
    justInstalled: (which, id) => fresh.has(mark(which, id)), openPage: (which, item, versionId) => {
      if (which !== spec) useKind(which);
      open(pageView(item, versionId));
    } });
  query.addEventListener("input", () => { if (views.at(-1).own === "mine") views.at(-1).draw(); });
  query.addEventListener("keydown", (event) => { if (event.key === "Enter") search(); });
  baseSelect.addEventListener("change", () => {
    base = kept[spec.kind] = baseSelect.value;
    remember(MEMORY, { bases: kept });
    restart();
  });
  nsfw.addEventListener("change", restart);
  back.addEventListener("mousedown", (event) => { if (event.target === back) close(); });
  document.addEventListener("keydown", onKey, true);
  for (const control of tabs) control.classList.add("not-updates");
  baseSelect.classList.add("in-store");
  const cardSize = sizeSlider(dialog, "store", () => views.at(-1).root);
  cardSize.classList.add("not-updates");
  dialog.append(
    element("div", { class: "top head" }, element("h2", {}, "Civitai store"), element("div", { class: "sections" }, ...sections),
      element("div", { class: "search not-updates" }, query, element("button", { class: "in-store", onclick: search }, "Search")), element("div", { class: "tools" }, keyButton, element("button", { class: "close", title: "Close (Esc)", "aria-label": "Close", onclick: close }, "✕"))),
    element("div", { class: "top" }, ...tabs, element("span", { class: "gap" }), baseSelect, element("label", { class: "in-store", title: "Also show models Civitai marks as NSFW" }, nsfw, "NSFW"), blurToggle, cardSize),
    element("div", { class: "top note" }, backButton, status, element("label", { class: "muted in-store" }, "Save to folder:", folder), folderList),
    hint, place, jobsBox);
  back.append(dialog);
  document.body.append(back);
  if (files) keepFiles(spec, files);
  useKind(spec);
  fromStart();
  query.focus();
  background(updatesRunning()?.then((answer) => { if (answer?.checked) return loadAll(); }));
  await Promise.all([showKey(), pollDownloads(), loadAll().catch((error) => say(error.message))]);
}
