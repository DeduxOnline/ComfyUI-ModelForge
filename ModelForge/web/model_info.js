import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";
import { addStyleOnce, asking, background, element, icon, openLink, safeURL } from "./dom.js";
import { shouldBlur, videoPreview } from "./media.js";
import { dateText, statsChips, textPart } from "./civitai_meta.js";
import { pollDownloads, startDownload, stopDownload, watchDownloads } from "./civitai.js";
import { applySettings, settingsOf } from "./apply_settings.js";
import { request, toast } from "./comfy.js";

// "Model info" in the node menu, for every node with a model file picked in a list (Load Checkpoint, Load Diffusion Model, Load LoRA, Load VAE,
// Load CLIP and other packs' loaders): what Civitai knows about the file (pictures and how they were made, versions and the update, the
// description, tags), your own notes, and its sha256, in the look of the store (model_store.js).

// Model kind of a widget, by its name, and whether its value looks like a model file.
const KIND_BY_WIDGET = [
  [/ckpt|checkpoint/i, "checkpoints"],
  [/unet|diffusion/i, "diffusion_models"],
  [/lora/i, "loras"],
  [/vae/i, "vae"],
  [/clip|text_encoder/i, "text_encoders"],
];
export const MODEL_FILE = /\.(safetensors|ckpt|pt|pth|bin|gguf|sft)$/i;
function modelWidgets(node) {
  const found = [];
  if (/vision/i.test(node.comfyClass ?? "")) return found; // Load CLIP Vision: its clip_name is in models/clip_vision, which has no Model info.
  for (const widget of node.widgets ?? []) {
    if (typeof widget.value !== "string" || !MODEL_FILE.test(widget.value)) continue;
    const match = KIND_BY_WIDGET.find(([pattern]) => pattern.test(widget.name));
    if (match) found.push({ kind: match[1], file: widget.value });
  }
  return found;
}

const KIND_NAMES = { checkpoints: "Checkpoint", diffusion_models: "Diffusion model", loras: "LoRA", vae: "VAE", text_encoders: "Text encoder" };

const STYLE = `
.dfmi-back{position:fixed;inset:0;background:rgb(0 0 0/.6);z-index:10000;display:flex;align-items:center;justify-content:center}
.dfmi{--dfmi-fg:var(--fg-color,#fff);--dfmi-muted:color-mix(in srgb,var(--descrip-text,#999) 80%,var(--dfmi-fg));--dfmi-line:var(--border-color,#4e4e4e);--dfmi-field:var(--comfy-input-bg,#222);--dfmi-go:var(--primary-background,#0b8ce9);
  --dfmi-full:color-mix(in srgb,var(--dfmi-go) 78%,#000);--dfmi-on:color-mix(in srgb,var(--dfmi-go) 35%,var(--dfmi-field));--dfmi-link:color-mix(in srgb,var(--dfmi-go) 55%,var(--dfmi-fg));--dfmi-card:color-mix(in srgb,var(--comfy-menu-bg,#353535) 70%,var(--dfmi-field));
  background:var(--comfy-menu-bg,#353535);color:var(--dfmi-fg);border:1px solid var(--dfmi-line);border-radius:10px;width:min(1180px,95vw);max-height:94vh;display:flex;flex-direction:column;overflow:hidden;
  font:14px/1.45 var(--font-inter,Inter,sans-serif);box-shadow:0 10px 40px rgb(0 0 0/.6);box-sizing:border-box}
.dfmi *{scrollbar-width:thin;scrollbar-color:var(--dfmi-line) transparent}.dfmi :focus-visible{outline:2px solid var(--dfmi-link);outline-offset:1px}
.dfmi h2{margin:0;font-size:30px;line-height:1.15;letter-spacing:-.01em;overflow-wrap:anywhere}.dfmi h3{margin:0;font-size:17px}.dfmi a{color:var(--dfmi-link)}.dfmi a:hover{color:var(--dfmi-fg)}.dfmi .muted{color:var(--dfmi-muted);font-size:13px;overflow-wrap:anywhere}
.dfmi button,.dfmi a.button{background:var(--dfmi-field);color:inherit;border:1px solid var(--dfmi-line);border-radius:6px;padding:5px 14px;min-height:34px;box-sizing:border-box;cursor:pointer;font:inherit;text-decoration:none}.dfmi button:hover,.dfmi a.button:hover{border-color:var(--dfmi-fg)}
.dfmi button.go{background:var(--dfmi-full);border-color:var(--dfmi-full);color:#fff;font-weight:600;min-height:42px}.dfmi button.go:hover{border-color:var(--dfmi-fg)}.dfmi button.use{border-color:var(--dfmi-go);min-height:42px}
.dfmi button:is(.fold,.text~button){background:none;border:0;padding:0;color:var(--dfmi-link);font-size:13px;align-self:flex-start}.dfmi button:is(.fold,.text~button):hover{color:var(--dfmi-fg)}
.dfmi a.button{display:inline-flex;align-items:center}.dfmi .bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 24px;border-bottom:1px solid var(--dfmi-line)}.dfmi .bar .name{flex:1 1 100px;color:var(--dfmi-muted)}
.dfmi .content{overflow:auto;min-height:0;padding:22px 24px 32px;display:flex;flex-direction:column;gap:24px}.dfmi .head{display:flex;flex-direction:column;gap:10px}
.dfmi .facts{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;color:var(--dfmi-muted)}.dfmi .tag{border-radius:16px;padding:3px 12px;font-size:13px;background:var(--dfmi-field);border:1px solid var(--dfmi-line)}.dfmi .tag.type{background:var(--dfmi-on);border-color:transparent;color:var(--dfmi-fg);font-weight:600}
.dfmi .columns{display:flex;flex-wrap:wrap;gap:28px;align-items:flex-start}.dfmi .main{flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:30px}.dfmi .side{flex:1 1 300px;min-width:0;display:flex;flex-direction:column;gap:16px}
.dfmi section{display:flex;flex-direction:column;gap:12px;min-width:0}.dfmi section.card{padding:16px;background:var(--dfmi-card);border:1px solid var(--dfmi-line);border-radius:10px}.dfmi .title{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px}.dfmi .title h3{flex:0 1 auto}
.dfmi .pictures{display:flex;flex-wrap:wrap;gap:20px}.dfmi :is(.stage,.how){height:min(480px,60vh);min-width:0;box-sizing:border-box}
.dfmi .stage{flex:1 1 320px;position:relative;background:var(--dfmi-field);border-radius:10px;overflow:hidden}.dfmi .stage .place{height:100%;display:flex;align-items:center;justify-content:center}
.dfmi .place :is(img,video){max-width:100%;max-height:100%;object-fit:contain;display:block;cursor:zoom-in}.dfmi .blur{filter:blur(28px);cursor:pointer!important}
.dfmi .stage button:is(.prev,.next){position:absolute;top:calc(50% - 22px);width:44px;height:44px;padding:0;border-radius:50%;font-size:24px;line-height:1;background:color-mix(in srgb,var(--comfy-menu-bg,#353535) 82%,transparent)}.dfmi .stage .prev{left:10px}.dfmi .stage .next{right:10px}
.dfmi .count{position:absolute;right:10px;bottom:10px;padding:2px 9px;border-radius:4px;font-size:13px;background:color-mix(in srgb,var(--comfy-menu-bg,#353535) 88%,transparent)}
.dfmi .how{flex:1 1 280px;display:flex;flex-direction:column;gap:12px}.dfmi .made{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:12px}.dfmi .made>*{flex:none}.dfmi .applied{white-space:pre-wrap;max-height:110px;overflow:auto;flex:none}.dfmi .applied:empty{display:none}
.dfmi dl{margin:0}.dfmi dd{margin:0;min-width:0;overflow-wrap:anywhere}.dfmi dt{color:var(--dfmi-muted);font-size:13px}.dfmi .settings{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 16px}.dfmi :is(.settings>div,.prompt){cursor:copy}.dfmi .prompt dd{white-space:pre-wrap}
.dfmi .copied:is(button)::after,.dfmi .copied dd::after{content:" ✓";color:var(--dfmi-link)}
.dfmi .thumbs{display:flex;flex-wrap:wrap;gap:10px}.dfmi .thumbs button{width:72px;height:72px;padding:0;border-width:2px;border-radius:8px;overflow:hidden}.dfmi .thumbs button.on{border-color:var(--dfmi-go)}.dfmi .thumbs :is(img,video){width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}.dfmi .thumbs .blur{filter:blur(10px)}
.dfmi .fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(max(280px,40%),100%),1fr));gap:14px 20px}.dfmi label{display:flex;flex-direction:column;gap:5px;color:var(--dfmi-muted);font-size:13px}
.dfmi :is(input,textarea){width:100%;box-sizing:border-box;background:var(--dfmi-field);color:var(--input-text,#ddd);border:1px solid var(--dfmi-line);border-radius:6px;padding:8px 10px;font:14px/1.45 var(--font-inter,Inter,sans-serif)}.dfmi textarea{min-height:78px;resize:vertical}
.dfmi .about{border-top:1px solid var(--dfmi-line);padding-top:24px;display:flex;flex-direction:column;gap:24px}.dfmi .text{white-space:pre-line;line-height:1.6;overflow-wrap:anywhere;max-width:720px}.dfmi .text.short{display:-webkit-box;-webkit-line-clamp:6;-webkit-box-orient:vertical;overflow:hidden}
.dfmi .file dl{display:flex;flex-direction:column;gap:6px;font-size:13px}.dfmi .file dl>div{display:flex;gap:12px}.dfmi .file dt{flex:0 0 88px}.dfmi .file .path{font-weight:600;overflow-wrap:anywhere}.dfmi code{font-size:12px}
.dfmi .actions{display:flex;flex-wrap:wrap;gap:8px}.dfmi .actions button{flex:1 1 110px}.dfmi .words{display:flex;flex-wrap:wrap;gap:4px}.dfmi .words button{padding:1px 8px;min-height:26px;font-size:13px;cursor:copy}
.dfmi .mine{font-weight:600;overflow-wrap:anywhere}.dfmi .update{display:flex;flex-direction:column;gap:10px}.dfmi .update:empty{display:none}.dfmi .update .row{display:flex;gap:10px;align-items:center;min-height:42px}.dfmi .update progress{flex:1;min-width:50px;accent-color:var(--dfmi-go)}
.dfmi .others{border-top:1px solid var(--dfmi-line);padding-top:10px;display:flex;flex-direction:column;gap:4px}.dfmi .versions{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:13px}.dfmi .tags{display:flex;flex-wrap:wrap;gap:8px}
`;

const part = (title, ...content) => element("section", {}, element("h3", {}, title), ...content);
const note = (text) => element("div", { class: "muted" }, text);
const link = (text, href, attributes = {}) => element("a", { href, target: "_blank", rel: "noopener", ...attributes }, text);
const sizeOf = (bytes) => (bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(2)} GB` : `${(bytes / 1024 ** 2).toFixed(1)} MB`);
const barOf = (close, ...actions) => element("div", { class: "bar" }, element("span", { class: "name" }, "Model info"), ...actions,
  element("button", { class: "close", title: "Close (Esc)", "aria-label": "Close", onclick: close }, icon("close")));

async function openModelInfo(kind, file) {
  addStyleOnce("dfmi-style", STYLE);
  const panel = element("div", { class: "dfmi" });
  const back = element("div", { class: "dfmi-back", onclick: (event) => event.target === back && close() }, panel);
  const onKey = (event) => !asking() && event.key === "Escape" && close();
  function close() {
    back.remove();
    document.removeEventListener("keydown", onKey);
  }
  const tell = (text) => panel.replaceChildren(barOf(close), element("div", { class: "content" }, element("h2", {}, file), note(text)));
  tell("Computing the sha256 and asking Civitai… a large model takes a few seconds the first time.");
  document.addEventListener("keydown", onKey);
  document.body.append(back);
  // No time limit: hashing a big file on a slow disk takes minutes, and ComfyUI gives up on an answer after one otherwise.
  const load = (refresh) => request(`/modelforge/model-info?kind=${encodeURIComponent(kind)}&file=${encodeURIComponent(file)}${refresh ? "&refresh=1" : ""}`, { timeoutMs: null });
  try {
    render(panel, await load(false), close, load);
  } catch (error) {
    tell(`Could not read the model info: ${error.message}`);
  }
}

// Copies a text; what was clicked gets a ✓ for a moment.
async function copy(node, text) {
  try {
    await navigator.clipboard.writeText(String(text)); // No clipboard at all on a page that isn't https or this computer's.
  } catch {
    return toast("warn", "Model info", "The browser did not allow copying.");
  }
  node.classList.add("copied");
  setTimeout(() => node.classList.remove("copied"), 1200);
}
const copyOnClick = (text) => ({ title: "Click to copy", onclick: (event) => background(copy(event.currentTarget, text)) });
// The first ones of a long list; a button shows the rest.
function few(count, className, nodes) {
  const box = element("div", { class: className }, ...nodes), rest = nodes.slice(count);
  if (!rest.length) return [box];
  let hidden = false;
  const toggle = element("button", { class: "fold", onclick: () => fold() });
  const fold = () => {
    hidden = !hidden;
    for (const node of rest) node.style.display = hidden ? "none" : "";
    toggle.textContent = hidden ? `${rest.length} more` : "Show fewer";
  };
  fold();
  return [box, toggle];
}

// Civitai's example images one at a time: ‹ › (or the arrow keys, or the small pictures), and beside it how it was made (the prompts and settings
// from Civitai; click one to copy it). R-rated and up start blurred: the first click reveals, the next opens the full size.
const SETTINGS = [["sampler", "Sampler"], ["Schedule type", "Schedule"], ["scheduler", "Scheduler"], ["steps", "Steps"], ["cfgScale", "CFG"], ["seed", "Seed"], ["Size", "Size"],
  ["Clip skip", "Clip skip"], ["Denoising strength", "Denoise"], ["Model", "Model"], ["VAE", "VAE"]];
function howMade(image) {
  const meta = image.meta ?? {};
  const rows = SETTINGS.filter(([key]) => meta[key] != null).map(([key, label]) =>
    element("div", { class: "chip", ...copyOnClick(meta[key]) }, element("dt", {}, label), element("dd", {}, String(meta[key]))));
  const prompts = [["prompt", "Prompt"], ["negativePrompt", "Negative"]].filter(([key]) => meta[key]).map(([key, label]) =>
    element("dl", { class: "prompt", ...copyOnClick(meta[key]) }, element("dt", {}, label), element("dd", {}, meta[key])));
  const nothing = image.hasMeta !== false ? "Refresh from Civitai to see how this image was made." : "Civitai has no generation data for this image.";
  const result = element("div", { class: "applied muted", role: "status" });
  const settings = settingsOf(meta);
  const use = element("button", { class: "use", title: "Put this image's prompts, seed, steps, CFG, sampler, scheduler and size into the workflow", onclick: () => {
    const { done, skipped } = applySettings(settings);
    result.textContent = [done.length ? `Set: ${done.join("; ")}.` : "Nothing in the workflow to put them in.", skipped.length ? `Not set: ${skipped.join("; ")}.` : ""].filter(Boolean).join("\n");
  } }, "Use these settings");
  return [element("div", { class: "title" }, element("h3", {}, "How this picture was made"), ...(image.page ? [link("Its page ↗", image.page)] : [])),
    element("div", { class: "made" }, ...(rows.length ? [element("dl", { class: "settings" }, ...rows)] : []), ...prompts, ...(rows.length || prompts.length ? [] : [note(nothing)])),
    ...(Object.keys(settings).length ? [use, result] : [])];
}
function pictures(images) {
  if (!images.length) return [];
  let index = 0;
  const revealed = new Set(), several = images.length > 1;
  const blurred = (at) => shouldBlur(images[at]) && !revealed.has(at); // Civitai's R and up: blurred until clicked (Blur NSFW).
  const place = element("div", { class: "place" }), count = element("span", { class: "count" }), how = element("div", { class: "how" });
  const thumbs = several ? images.map((image, at) => element("button", { title: `Picture ${at + 1}`, onclick: () => show(at) },
    image.type === "video" ? element("video", { src: image.url, preload: "metadata", tabindex: "-1" }) : element("img", { src: image.url, alt: "", loading: "lazy" }))) : [];
  const markThumbs = () => thumbs.forEach((thumb, at) => {
    thumb.classList.toggle("on", at === index);
    thumb.firstChild.classList.toggle("blur", blurred(at));
  });
  function show(next) {
    index = (next + images.length) % images.length;
    const at = index, image = images[at];
    const large = image.full ? image.full.replace("/original=true/", "/width=1200/") : image.url; // Big enough for the window, smaller than the original.
    const video = image.type === "video" ? videoPreview(large) : null; // A video waits for ▶.
    const media = video ? video.video : element("img", { src: large });
    media.title = "Click to open the full size";
    media.classList.toggle("blur", blurred(at));
    media.addEventListener("click", () => {
      if (!media.classList.contains("blur")) return openLink(image.full || image.url);
      media.classList.remove("blur");
      revealed.add(at);
      markThumbs();
    });
    media.addEventListener("error", () => { if (media.src !== image.url) media.src = safeURL(image.url); }, { once: true }); // The small copy instead.
    place.replaceChildren(video ? video.wrapper : media);
    how.replaceChildren(...howMade(image));
    count.textContent = `${at + 1} / ${images.length}`;
    markThumbs();
  }
  const onKey = (event) => {
    if (!place.isConnected) return document.removeEventListener("keydown", onKey, true); // Closed, or drawn again (Refresh).
    if (asking() || event.key !== "ArrowLeft" && event.key !== "ArrowRight" || event.target.closest?.("input, textarea")) return;
    event.preventDefault();
    show(index + (event.key === "ArrowRight" ? 1 : -1));
  };
  document.addEventListener("keydown", onKey, true);
  show(0);
  const arrows = several ? [element("button", { class: "prev", title: "Previous picture (←)", onclick: () => show(index - 1) }, "‹"),
    element("button", { class: "next", title: "Next picture (→)", onclick: () => show(index + 1) }, "›")] : [];
  return [element("section", { "aria-label": "Example pictures" }, element("div", { class: "pictures" }, element("div", { class: "stage" }, place, ...arrows, count), how),
    ...(several ? [element("div", { class: "thumbs" }, ...thumbs)] : []))];
}

// The newer version (model_info.newer_version) and its download next to your file, as the store's Update. One that is here already is only named,
// and a download that runs already (from the store, a browser) is shown.
function updateOf({ kind, file, newer }) {
  const box = element("div", { class: "update" });
  if (!newer) return box;
  if (kind === "text_encoders") { // Civitai has no type for them, so they aren't downloaded here.
    box.append(link(`${newer.name} is out ↗`, newer.url));
    return box;
  }
  let running = null;
  const progress = element("progress", { max: 100, "aria-label": `Download of ${newer.name}` }), percent = element("span");
  const row = element("div", { class: "row" }, progress, percent, element("button", { onclick: () => running && background(stopDownload(running)) }, "Stop"));
  const offer = (text = "Goes next to your file, which stays.") => box.replaceChildren(element("button", { class: "go", onclick: () => background(start()) }, `Update to ${newer.name}`), note(text));
  const isHere = (name) => box.replaceChildren(note(`${newer.name} is here too: ${name}`));
  function showProgress(job) {
    if (!row.isConnected) box.replaceChildren(row);
    const done = job?.total ? Math.min(100, Math.floor((100 * job.done) / job.total)) : null;
    if (done === null) progress.removeAttribute("value");
    else progress.value = done;
    percent.textContent = done === null ? "" : `${done}%`;
  }
  async function start() {
    showProgress();
    try {
      running = await startDownload(kind, newer.id, file.split(/[\\/]/).slice(0, -1).join("/"));
    } catch (error) {
      offer(error.message);
    }
  }
  const stopWatching = watchDownloads((jobs) => {
    if (!box.isConnected) return stopWatching(); // Closed, or drawn again (Refresh).
    const job = jobs.find((item) => (running ? item.id === running.id : item.status === "downloading" && item.kind === kind && item.version_id === newer.id));
    if (!job && !running) return;
    running = job?.status === "downloading" ? job : null;
    if (running) showProgress(job);
    else if (job?.status === "done") isHere(job.file);
    else offer(job?.error || undefined); // Failed, or stopped.
  });
  async function look() {
    let other = null;
    try {
      other = (await request(`/modelforge/model-browser?kind=${kind}`)).files.find((entry) => entry.version_id === newer.id);
    } catch { /* Offered all the same: the server refuses what can't be. */ }
    if (other) return isHere(other.file);
    offer();
    await pollDownloads();
  }
  background(look());
  return box;
}
// Your version, its update, and the model's other versions on Civitai, newest first; each opens its page.
function versionPart(info) {
  const { civitai } = info;
  const others = (civitai.versions ?? []).filter((version) => version.id !== civitai.version_id).map((version) =>
    link(version.name, `https://civitai.com/models/${civitai.model_id}?modelVersionId=${version.id}`, { class: "version", title: [version.base_model, dateText(version.published)].filter(Boolean).join(" · ") }));
  const box = part("Version", element("div", {}, element("div", { class: "mine" }, `✓ ${civitai.version_name}`), note("The one you have")), updateOf(info),
    ...(others.length ? [element("div", { class: "others" }, note("Also on Civitai"), ...few(6, "versions", others))] : []));
  box.classList.add("card");
  return box;
}
function filePart({ file, size, sha256, civitai = {} }) {
  const words = civitai.trigger_words ?? [], hash = String(sha256 ?? "");
  const triggers = words.length ? element("div", { class: "words" }, ...words.map((word) => element("button", copyOnClick(word), word))) : "none on Civitai";
  const rows = [["Size", sizeOf(size)], ...(civitai.found ? [["Base model", civitai.base_model || "—"], ["Triggers", triggers]] : []),
    ["sha256", element("code", { title: hash }, `${hash.slice(0, 12)}…${hash.slice(-8)}`)]];
  const box = part("File", element("div", { class: "path" }, file), element("dl", {}, ...rows.map(([label, value]) => element("div", {}, element("dt", {}, label), element("dd", {}, value)))),
    element("div", { class: "actions" }, element("button", { ...copyOnClick(file), title: "Copy the file name" }, "Copy name"), element("button", { ...copyOnClick(hash), title: "Copy the sha256" }, "Copy hash")));
  box.classList.add("card", "file");
  return box;
}
// What the creator wrote: about the model, and what's new in your version. Info saved before the description was kept has none yet.
function aboutParts(civitai) {
  const mine = civitai.versions?.find((version) => version.id === civitai.version_id);
  const about = civitai.versions && civitai.description === undefined ? [part("About this model", note("Refresh from Civitai to read the description."))] : textPart("About this model", civitai.description);
  const parts = [...about, ...textPart(`New in ${civitai.version_name}`, civitai.version_notes || mine?.notes)];
  return parts.length ? [element("div", { class: "about" }, ...parts)] : [];
}
// Your own fields, saved as you type.
function notesPart(info, name) {
  let saveTimer = null;
  const fields = {};
  const save = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const values = Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, input.value]));
      const failed = (why) => toast("error", "Model info", `Your notes on ${info.file} were not saved: ${why}`); // Also seen with the dialog closed.
      try {
        const response = await api.fetchApi("/modelforge/model-info", { method: "POST", body: JSON.stringify({ kind: info.kind, file: info.file, user: values }) });
        if (!response.ok) failed(await response.text());
      } catch (error) {
        failed(error.message);
      }
    }, 400);
  };
  const edit = (key, label, placeholder, tag = "input") => {
    fields[key] = element(tag, { placeholder, oninput: save });
    fields[key].value = info.user?.[key] ?? "";
    return element("label", {}, label, fields[key]);
  };
  return element("section", {}, element("div", { class: "title" }, element("h3", {}, "Your notes"), element("span", { class: "muted" }, "Saved as you type")), element("div", { class: "fields" },
    edit("name", "Name", name || "Your name for this model"), edit("trigger_words", "Trigger words", "Words to put in the prompt"),
    edit("settings", "Recommended settings", "Steps, CFG, sampler, scheduler, resolution…", "textarea"), edit("notes", "Notes", "Anything to remember about this model", "textarea")));
}
function headOf(info, name) {
  const { civitai = {}, user = {} } = info;
  const type = (civitai.found && civitai.type) || KIND_NAMES[info.kind];
  const unknown = civitai.error ? `Civitai could not be reached: ${civitai.error}` : "Not on Civitai: a private, merged or edited file. Your notes are kept with it all the same.";
  const facts = civitai.found ? [user.name && name, civitai.creator && `by ${civitai.creator}`, civitai.updated && `updated ${dateText(civitai.updated)}`].filter(Boolean) : [unknown];
  return element("div", { class: "head" }, element("h2", {}, user.name || (civitai.found && civitai.model_name) || info.file.split(/[\\/]/).pop().replace(/\.[^.]+$/, "")),
    element("div", { class: "facts" }, element("span", { class: "tag type" }, civitai.found && civitai.base_model ? `${type} for ${civitai.base_model}` : type),
      ...facts.map((fact) => element("span", {}, fact)), ...(civitai.found ? statsChips(civitai.stats) : [])),
    ...(info.not_refreshed ? [note(`Not updated: ${info.not_refreshed} What was known is kept.`)] : []));
}
function render(panel, info, close, load) {
  const civitai = info.civitai ?? {}, tags = (civitai.found && civitai.tags) || [];
  const name = civitai.found ? `${civitai.model_name} - ${civitai.version_name}` : "";
  const refresh = element("button", { onclick: async () => {
    refresh.textContent = "Asking Civitai…";
    try { render(panel, await load(true), close, load); } catch (error) { refresh.textContent = `Failed: ${error.message}`; }
  } }, civitai.found ? "Refresh from Civitai" : "Ask Civitai again");
  panel.replaceChildren(
    barOf(close, refresh, ...(civitai.found ? [link("Open on Civitai ↗", civitai.url, { class: "button" })] : [])),
    element("div", { class: "content" }, headOf(info, name), element("div", { class: "columns" },
      element("div", { class: "main" }, ...pictures(civitai.images ?? []), notesPart(info, name), ...(civitai.found ? aboutParts(civitai) : [])),
      element("div", { class: "side" }, ...(civitai.found ? [versionPart(info)] : []), filePart(info),
        ...(tags.length ? [part("Tags", ...few(6, "tags", tags.map((tag) => element("span", { class: "tag" }, tag))))] : [])))),
  );
}

app.registerExtension({
  name: "ModelForge.ModelInfo",
  getNodeMenuItems(node) {
    return modelWidgets(node).map(({ kind, file }) => ({ content: `Model info: ${file.split(/[\\/]/).pop()}`, callback: () => openModelInfo(kind, file) }));
  },
});

export { openModelInfo, modelWidgets };
