import { addStyleOnce, askConfirm, asking, askText, background, element, openLink } from "./dom.js";
import { pollDownloads, startDownload, stopDownload, watchDownloads } from "./civitai.js";
import { blurSwitch, civitaiMedia } from "./media.js";
import { BROWSERS, basesOf, fetchList, foldersOf, sizeText } from "./model_files.js";
import { request } from "./comfy.js";
import { recall, remember } from "./window_memory.js";

// "Find on Civitai", as a store: a front page of shelves (popular, new, styles...), a list for a search or a whole shelf, and a page for each model,
// with Install on all of them. Civitai's answers and the downloads are the server's (model_manager.py); the downloads go on when the store closes.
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
.dfcv-back{position:fixed;inset:0;background:rgb(0 0 0/.6);z-index:10002;display:flex;align-items:center;justify-content:center}
.dfcv{--dfcv-fg:var(--fg-color,#fff);--dfcv-muted:var(--descrip-text,#999);--dfcv-line:var(--border-color,#4e4e4e);--dfcv-field:var(--comfy-input-bg,#222);--dfcv-go:var(--primary-background,#0b8ce9);
  background:var(--comfy-menu-bg,#353535);color:var(--dfcv-fg);border:1px solid var(--dfcv-line);border-radius:10px;width:min(1300px,95vw);height:min(880px,92vh);display:flex;flex-direction:column;
  padding:14px 16px;font:14px var(--font-inter,Inter,sans-serif);box-shadow:0 10px 40px rgb(0 0 0/.6);box-sizing:border-box}
.dfcv *{scrollbar-width:thin;scrollbar-color:var(--dfcv-line) transparent}
.dfcv h2{margin:0;font-size:20px}.dfcv h3{margin:0;font-size:16px}.dfcv .top{display:flex;gap:8px;margin-bottom:8px;align-items:center;flex-wrap:wrap}
.dfcv input:not([type]),.dfcv select{background:var(--dfcv-field);color:var(--input-text,#ddd);border:1px solid var(--dfcv-line);border-radius:6px;padding:6px 8px;font:inherit}.dfcv input.query{flex:1;min-width:180px}
.dfcv button{background:var(--dfcv-field);color:inherit;border:1px solid var(--dfcv-line);border-radius:6px;padding:5px 12px;cursor:pointer;font:inherit}.dfcv button:hover{border-color:var(--dfcv-fg)}
.dfcv button.on,.dfcv button.go{background:color-mix(in srgb,var(--dfcv-go) 40%,var(--dfcv-field))}.dfcv button.link{background:none;border:0;padding:0;text-align:left;color:inherit}.dfcv button.link:hover{text-decoration:underline}
.dfcv label{display:flex;gap:5px;align-items:center}.dfcv .muted{color:var(--dfcv-muted);font-size:12px;overflow-wrap:anywhere}.dfcv .status{font-size:13px;min-height:18px;flex:1}
.dfcv .view{flex:1;overflow:auto;min-height:0;display:flex;flex-direction:column;gap:14px}.dfcv .view>*{flex:none}
.dfcv .shelf-head{display:flex;gap:10px;align-items:center;margin-bottom:6px}.dfcv .shelf-head h3{flex:1}.dfcv .shelf .cards{display:flex;gap:10px;overflow-x:auto;padding-bottom:6px;min-height:120px}
.dfcv .shelf .card{flex:0 0 170px}.dfcv .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;align-content:start}
.dfcv .card{background:color-mix(in srgb,var(--comfy-menu-bg,#353535) 70%,var(--dfcv-field));border:1px solid var(--dfcv-line);border-radius:10px;overflow:hidden;display:flex;flex-direction:column;min-width:0}
.dfcv .pic{aspect-ratio:1;background:var(--dfcv-field);display:flex;align-items:center;justify-content:center;overflow:hidden;position:relative;cursor:pointer}
.dfcv .pic img,.dfcv .pic video{width:100%;height:100%;object-fit:cover;display:block}.dfcv .pic .none{font-size:40px;opacity:.35}.dfcv .pic .blur{filter:blur(22px)}
.dfcv .base{position:absolute;left:6px;top:6px;background:color-mix(in srgb,var(--comfy-menu-bg,#353535) 85%,transparent);border-radius:4px;padding:1px 6px;font-size:12px;font-weight:600}
.dfcv .body{padding:7px 8px;display:flex;flex-direction:column;gap:4px;flex:1}.dfcv .card .title{font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.dfcv .action{display:flex;gap:6px;align-items:center;flex-wrap:wrap}.dfcv .card .action{margin-top:auto;padding-top:3px;font-size:13px}.dfcv .card .action button{padding:3px 10px}.dfcv .action progress{flex:1;min-width:50px;width:90px}
.dfcv .page-head{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}.dfcv .page-head .pic{width:120px;border-radius:14px;flex:none}.dfcv .page-head .who{flex:1;min-width:220px;display:flex;flex-direction:column;gap:6px;align-items:flex-start}
.dfcv .page-head h3{font-size:22px;overflow-wrap:anywhere}.dfcv .install{display:flex;flex-direction:column;gap:8px;width:270px}.dfcv .install .action button.go{flex:1;padding:9px 12px;font-size:15px}.dfcv .install select{width:100%}
.dfcv .chips{display:flex;gap:5px;flex-wrap:wrap}.dfcv .chips button{padding:2px 9px;font-size:12px;border-radius:12px;overflow-wrap:anywhere}
.dfcv .gallery{display:flex;gap:10px;overflow-x:auto;padding-bottom:6px}.dfcv .gallery .pic{aspect-ratio:auto;height:300px;flex:none;min-width:150px;border-radius:10px}.dfcv .gallery .pic img,.dfcv .gallery .pic video{width:auto;max-width:520px}
.dfcv .text{white-space:pre-line;line-height:1.5;overflow-wrap:anywhere;max-width:850px}.dfcv .text.short{display:-webkit-box;-webkit-line-clamp:6;-webkit-box-orient:vertical;overflow:hidden}
.dfcv .more{align-self:center}.dfcv .jobs{max-height:140px;overflow:auto;border-top:1px solid var(--dfcv-line);margin-top:8px;padding-top:6px;display:flex;flex-direction:column;gap:4px}.dfcv .jobs:empty{display:none}
.dfcv .job{display:flex;gap:8px;align-items:center;font-size:13px}.dfcv .job .name{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.dfcv .job progress{width:180px}
.dfcv .job.error .state{color:var(--error-text,#ff4444)}.dfcv .job button{padding:1px 8px;font-size:12px}
`;

// The version a card stands for: the newest one for the base model asked for (Civitai finds a model by any of its versions, and the newest may be
// for another base model), else the newest that has a file ComfyUI loads.
function pickVersion(versions, base) {
  const usable = versions.filter((version) => version.file);
  return usable.find((version) => version.base_model === base) ?? usable[0] ?? versions[0];
}
// An older version for the same base model that is here (versions are newest first): then the button says Update.
function olderHere(versions, version, installedAs) {
  return versions.slice(versions.indexOf(version) + 1).find((other) => other.base_model === version.base_model && installedAs(other));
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

// spec, files: the kind the store opens with and its files; usesOf(spec): what "Use" does with an installed file, (file, event) => ..., if anything.
export async function openStore(spec, files, usesOf = () => null) {
  addStyleOnce("dfcv-style", STYLE);
  const kept = recall(MEMORY).bases ?? {}; // The base model last chosen, by kind.
  const downloaded = new Map(), starting = new Set(); // Version id -> the file a download made; the versions asked for just now.
  const installedAs = (version) => version?.installed || downloaded.get(version?.id);
  let jobs = [], views = [], base = "", kindTurn = 0;
  const query = element("input", { class: "query" });
  const baseSelect = element("select", { title: "Base model" });
  const nsfw = element("input", { type: "checkbox" });
  const folderList = element("datalist", { id: "dfcv-folders" });
  const folder = element("input", { placeholder: "(top folder)", list: "dfcv-folders" });
  const keyButton = element("button", { title: "Some models can only be downloaded with your Civitai API key (Civitai → Account settings → API keys)" }, "🔑 API key");
  const status = element("div", { class: "status" });
  const hint = element("div", { class: "muted hint" });
  const backButton = element("button", { class: "back", title: "Back (Esc)", onclick: () => goBack() }, "‹ Back");
  const tabs = BROWSERS.filter((item) => item.civitai !== false).map((item) => element("button", { "data-kind": item.kind, onclick: () => background(showKind(item)) },
    item.plural.replace(/^./, (letter) => letter.toUpperCase())));
  const place = element("div", { style: "display:contents" });
  const jobsBox = element("div", { class: "jobs" });
  const back = element("div", { class: "dfcv-back" });
  const say = (text) => { status.textContent = text; };
  const blurToggle = blurSwitch(() => views.forEach((view) => view.draw()));
  const stopWatching = watchDownloads(showJobs);
  const onKey = (event) => {
    if (asking() || event.key !== "Escape") return;
    event.stopPropagation();
    if (views.length > 1) goBack();
    else close();
  };
  function close() {
    stopWatching();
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
    backButton.style.display = views.length > 1 ? "" : "none";
    refresh();
  }
  function open(view) {
    const under = views.at(-1);
    if (under) Object.assign(under, { scroll: under.root.scrollTop, focus: document.activeElement });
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
    while (views.length > 1) views.pop().close?.();
    showTop();
  }
  // Another kind, base model or NSFW choice: from the front page again, and a list on it asks again.
  function restart() {
    const list = views.at(-1)?.filters;
    views.forEach((view) => view.close?.());
    views = [];
    say("");
    open(homeView());
    if (list) open(listView(list));
  }
  const newView = (parts) => ({ root: element("div", { class: "view" }), actions: [], ...parts });
  const refresh = () => views.at(-1)?.actions.forEach((action) => action());

  const find = (filters, cursor = "") => request(`/modelforge/civitai/search?${new URLSearchParams({ kind: spec.kind, base, nsfw: nsfw.checked ? "1" : "0", cursor,
    query: filters.query ?? "", sort: filters.sort ?? "", period: filters.period ?? "", tag: filters.tag ?? "", creator: filters.creator ?? "" })}`);

  // Install, Update, the progress with Stop, or Use: what the version's state asks for. It changes only with that state, so a button isn't replaced
  // under the mouse while a download tells its progress.
  function stateOf(item, version) {
    if (jobs.some((job) => job.status === "downloading" && job.version_id === version?.id)) return "downloading";
    if (starting.has(version?.id)) return "starting";
    if (installedAs(version)) return "installed";
    if (!version?.file) return "none";
    return olderHere(item.versions, version, installedAs) ? "update" : "install";
  }
  function buttonsFor(state, item, version) {
    const use = usesOf(spec), file = installedAs(version);
    const start = (text, title) => [element("button", { class: "go", title, onclick: () => background(install(version)) }, text)];
    const parts = {
      downloading: () => [element("progress", { max: 100 }), element("button", { class: "stop", onclick: () => background(stopDownload(jobOf(version))) }, "Stop")],
      starting: () => [element("span", { class: "muted" }, "Starting…")],
      installed: () => [...(use ? [element("button", { class: "go", title: `Put ${file} in the node`, onclick: (event) => background(useFile(use, file, event)) }, "Use")] : []),
        element("span", { class: "installed muted", title: file }, "✓ Installed")],
      none: () => [element("span", { class: "muted" }, "No file ComfyUI loads")],
      update: () => start("Update", `Download ${version.name}; the version you have (${installedAs(olderHere(item.versions, version, installedAs) ?? {})}) stays`),
      install: () => start("Install", `Download ${version.file.name}`),
    };
    return parts[state]();
  }
  const jobOf = (version) => jobs.find((job) => job.status === "downloading" && job.version_id === version.id);
  function actionOf(view, item, versionOf) {
    const box = element("div", { class: "action" });
    let shown = null;
    const update = () => {
      const version = versionOf(), state = stateOf(item, version), key = `${version?.id} ${state}`;
      if (key !== shown) box.replaceChildren(...buttonsFor(state, item, version));
      shown = key;
      const job = state === "downloading" && jobOf(version);
      if (job) box.querySelector("progress").value = percentOf(job);
    };
    update();
    view.actions.push(update);
    return box;
  }
  async function install(version) {
    starting.add(version.id);
    refresh();
    try {
      const job = await startDownload(spec.kind, version.id, folder.value.trim());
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
  async function useFile(use, file, event) {
    let entry;
    try { entry = (await fetchList(spec.kind)).find((other) => slashes(other.file) === slashes(file)); } catch (error) { return say(error.message); }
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
      element("div", { class: "muted" }, [counts(item), ...(version?.file ? [sizeText(version.file.size)] : [])].join(" · ")),
      actionOf(view, item, () => version)));
  }

  // A shelf asks Civitai once it is scrolled to. without: the model whose page it is on.
  function shelf(view, filters, watch, without = null) {
    const cards = element("div", { class: "cards" }, element("span", { class: "muted" }, "Loading…"));
    const box = element("section", { class: "shelf" }, element("div", { class: "shelf-head" }, element("h3", {}, filters.title),
      element("button", { class: "all", onclick: () => open(listView(filters)) }, "See all →")), cards);
    let items = null;
    const draw = () => {
      if (!items) return;
      cards.replaceChildren(...(items.length ? items.map((item) => card(view, item)) : [element("span", { class: "muted" }, "Nothing here for this base model.")]));
    };
    watch(box, async () => {
      try {
        items = (await find(filters)).items.filter((item) => item.id !== without);
        draw();
      } catch (error) {
        cards.replaceChildren(element("span", { class: "muted" }, error.message));
      }
    });
    return { box, draw };
  }
  // Runs a shelf's step when it comes near the visible part, once.
  function shelfWatcher() {
    const steps = new Map();
    const observer = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        background(steps.get(target)());
      }
    }, { rootMargin: "200px" });
    return { watch: (box, step) => { steps.set(box, step); observer.observe(box); }, stop: () => observer.disconnect() };
  }
  function homeView() {
    const { watch, stop } = shelfWatcher(), view = newView({ close: stop });
    const shelves = SHELVES.filter(({ only }) => !only || only === spec.kind).map((filters) => shelf(view, filters, watch));
    view.root.append(...shelves.map(({ box }) => box));
    view.draw = () => {
      view.actions = [];
      shelves.forEach(({ draw }) => draw());
    };
    return view;
  }

  function listView({ title, ...filters }) {
    const view = newView({ filters: { title, ...filters } });
    const sort = element("select", { title: "Order" }), period = element("select", { title: "Counted over" });
    const grid = element("div", { class: "grid" }), more = element("button", { class: "more", onclick: () => background(load(true)) }, "Load more");
    let items = null, next = null, turn = 0;
    options(sort, ORDERS.map((name) => [name, name]), filters.sort ?? ORDERS[0]);
    options(period, PERIODS, filters.period ?? "");
    view.root.append(element("div", { class: "shelf-head" }, element("h3", {}, title), sort, period), grid, more);
    view.draw = () => {
      view.actions = [];
      more.style.display = next ? "" : "none";
      if (items) grid.replaceChildren(...(items.length ? items.map((item) => card(view, item)) : [element("div", { class: "muted" }, `No ${spec.plural} found: try other words or another base model.`)]));
    };
    async function load(again = false) {
      const run = ++turn;
      say(again ? "Loading more…" : "Searching Civitai…");
      try {
        const result = await find(view.filters, again ? next : "");
        if (run !== turn) return; // Asked again meanwhile.
        items = again ? [...items, ...result.items] : result.items;
        next = result.next;
        view.draw();
        say(`${items.length} ${items.length === 1 ? spec.one : spec.plural}${next ? ", more with Load more" : ""}.`);
      } catch (error) {
        if (run === turn) say(error.message);
      }
    }
    for (const select of [sort, period]) {
      select.addEventListener("change", () => {
        Object.assign(view.filters, { sort: sort.value, period: period.value });
        background(load());
      });
    }
    view.draw();
    background(load());
    return view;
  }

  function pageView(item, versionId) {
    const { watch, stop } = shelfWatcher(), view = newView({ close: stop });
    const others = item.creator && shelf(view, { title: `More by ${item.creator}`, creator: item.creator, sort: "Most Downloaded" }, watch, item.id);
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
    options(versions, page.versions.map((other) => [other.id, [other.name, other.base_model, installedAs(other) && "✓"].filter(Boolean).join(" · ")]), version?.id);
    const facts = [version?.file && sizeText(version.file.size), version?.published.slice(0, 10), version?.early_access && "early access (may need your API key)"].filter(Boolean).join(" · ");
    return element("div", { class: "page-head" }, pictureOf(coverOf(page.versions, version)),
      element("div", { class: "who" }, element("h3", {}, page.name),
        ...(page.creator ? [element("button", { class: "link creator", onclick: () => open(listView({ title: `By ${page.creator}`, creator: page.creator })) }, `by ${page.creator}`)] : []),
        element("div", {}, counts(page)),
        element("div", { class: "chips tags" }, ...page.tags.map((tag) => element("button", { title: `More with the tag ${tag}`, onclick: () => open(listView({ title: `Tag: ${tag}`, tag })) }, tag)))),
      element("div", { class: "install" }, actionOf(view, page, () => version), versions, element("div", { class: "muted" }, facts),
        ...(version?.file ? [element("div", { class: "muted" }, installedAs(version) || version.file.name)] : []),
        element("button", { onclick: () => openLink(page.url + (version ? `?modelVersionId=${version.id}` : "")) }, "Civitai ↗")));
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
    const copy = async (word) => {
      try {
        await navigator.clipboard.writeText(word);
        say(`Copied ${word}`);
      } catch { say("The browser did not allow copying."); }
    };
    return [
      ...(pictures.length ? [element("div", { class: "gallery" }, ...pictures.map((image) => pictureOf(image, () => { if (image.page) openLink(image.page); })))] : []),
      ...(words.length ? [element("section", {}, element("h3", {}, "Trigger words"), element("div", { class: "chips words" },
        ...words.map((word) => element("button", { title: "Copy", onclick: () => background(copy(word)) }, word))))] : []),
      ...textPart(`What's new in ${version?.name}`, version?.notes), ...textPart("About this model", page.description)];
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
  function showJobs(now, finished) {
    jobs = now;
    jobsBox.replaceChildren(...jobs.map((job) => {
      const percent = percentOf(job), of = job.total ? ` of ${sizeText(job.total)}` : "", version = job.version ? ` · ${job.version}` : "";
      const state = { downloading: `${percent}% · ${sizeText(job.done)}${of}`, done: "✓ Done", cancelled: "Stopped", error: job.error }[job.status];
      return element("div", { class: `job ${job.status}` },
        element("span", { class: "name", title: job.file }, `${job.model}${version} → ${job.file}`),
        ...(job.status === "downloading" ? [element("progress", { max: 100, value: percent })] : []),
        element("span", { class: "state" }, state),
        element("button", { onclick: () => background(stopDownload(job)) }, job.status === "downloading" ? "Stop" : "Clear"));
    }));
    for (const job of finished) {
      downloaded.set(job.version_id, job.file);
      say(`Installed ${job.file}: it is in the browser and the loaders' lists.`);
    }
    refresh();
  }

  function setKind(next, its) {
    spec = next;
    const usual = usualBase(its), names = [...new Set([...BASES, ...basesOf(its)])];
    const last = kept[spec.kind];
    base = last === "" || names.includes(last) ? last : usual;
    options(baseSelect, [["", "All base models"], ...names.map((name) => [name, `For ${name}`])], base);
    query.placeholder = `Search ${spec.plural} on Civitai…`;
    folder.title = `The folder (inside models/${spec.kind}) the downloads go to; / for subfolders`;
    folder.value = "";
    folderList.replaceChildren(...foldersOf(its).map((name) => element("option", { value: name })));
    hint.textContent = spec.civitaiHint ?? "";
    tabs.forEach((tab) => tab.classList.toggle("on", tab.dataset.kind === spec.kind));
    restart();
  }
  async function showKind(next) {
    const turn = ++kindTurn;
    if (next.kind === spec.kind) return;
    let its = [];
    try { its = await fetchList(next.kind); } catch (error) { say(error.message); }
    if (turn !== kindTurn || !back.isConnected) return;
    query.value = "";
    toFront(); // A list of the other kind isn't asked again.
    setKind(next, its);
  }
  // The words typed, as a list; none: the front page.
  function search() {
    const words = query.value.trim();
    toFront();
    if (words) open(listView({ title: `Results for “${words}”`, query: words }));
    query.focus();
  }
  query.addEventListener("keydown", (event) => { if (event.key === "Enter") search(); });
  baseSelect.addEventListener("change", () => {
    base = kept[spec.kind] = baseSelect.value;
    remember(MEMORY, { bases: kept });
    restart();
  });
  nsfw.addEventListener("change", restart);
  back.addEventListener("mousedown", (event) => { if (event.target === back) close(); });
  document.addEventListener("keydown", onKey, true);
  back.append(element("div", { class: "dfcv" },
    element("div", { class: "top" }, backButton, element("h2", {}, "Civitai store"), query, element("button", { class: "go", onclick: search }, "Search"), element("button", { class: "close", onclick: close }, "Close")),
    element("div", { class: "top" }, ...tabs, baseSelect, element("label", { title: "Also show models Civitai marks as NSFW" }, nsfw, "NSFW"), blurToggle, keyButton),
    element("div", { class: "top" }, element("span", { class: "muted" }, "Save to folder:"), folder, folderList, status),
    hint, place, jobsBox));
  document.body.append(back);
  setKind(spec, files);
  query.focus();
  await Promise.all([showKey(), pollDownloads()]);
}
