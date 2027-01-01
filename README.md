# ModelForge

[![Tests](https://github.com/DeduxOnline/ComfyUI-ModelForge/actions/workflows/tests.yml/badge.svg)](https://github.com/DeduxOnline/ComfyUI-ModelForge/actions/workflows/tests.yml)
[![Quality gate](https://sonarcloud.io/api/project_badges/measure?project=DeduxOnline_ComfyUI-DiceForge&token=5ba0aa0425a57e69209e90956cf4d0d507626169&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=DeduxOnline_ComfyUI-DiceForge)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=DeduxOnline_ComfyUI-DiceForge&token=5ba0aa0425a57e69209e90956cf4d0d507626169&metric=coverage)](https://sonarcloud.io/summary/new_code?id=DeduxOnline_ComfyUI-DiceForge)
[![Bugs](https://sonarcloud.io/api/project_badges/measure?project=DeduxOnline_ComfyUI-DiceForge&token=5ba0aa0425a57e69209e90956cf4d0d507626169&metric=bugs)](https://sonarcloud.io/summary/new_code?id=DeduxOnline_ComfyUI-DiceForge)
[![Vulnerabilities](https://sonarcloud.io/api/project_badges/measure?project=DeduxOnline_ComfyUI-DiceForge&token=5ba0aa0425a57e69209e90956cf4d0d507626169&metric=vulnerabilities)](https://sonarcloud.io/summary/new_code?id=DeduxOnline_ComfyUI-DiceForge)
[![Duplicated lines](https://sonarcloud.io/api/project_badges/measure?project=DeduxOnline_ComfyUI-DiceForge&token=5ba0aa0425a57e69209e90956cf4d0d507626169&metric=duplicated_lines_density)](https://sonarcloud.io/summary/new_code?id=DeduxOnline_ComfyUI-DiceForge)

**Tools for model files in ComfyUI.** ModelForge has no nodes of its own: it adds tools to ComfyUI's right-click menus, for ComfyUI's nodes and other packs', and a tab to its sidebar. [Model browsers](#model-browsers) with Civitai previews and downloads, a [sidebar panel](#sidebar-panel) with your models beside the canvas, [Model info](#model-info) and a [KSampler preset](#ksampler-preset).

Its nodes moved to their own packs: the prompt nodes and tools to [TagForge](https://github.com/DeduxOnline/ComfyUI-TagForge), image sizes, Random Image and Variation Seed to [ResolutionForge](https://github.com/DeduxOnline/ComfyUI-ResolutionForge).

## Contents

- [Installation](#installation)
- [KSampler preset](#ksampler-preset) · [Model info](#model-info) · [Model browsers](#model-browsers) · [Sidebar panel](#sidebar-panel)
- [Development](#development) ([tests](#tests), [releasing](#releasing))

## Installation

**ComfyUI Manager:** open *Manager → Custom Nodes Manager*, search for **ModelForge**, click *Install* and restart ComfyUI.

**comfy-cli:**

```sh
comfy node install comfyui-modelforge
```

**git:** clone the repository into `custom_nodes` and restart ComfyUI:

```sh
cd ComfyUI/custom_nodes
git clone https://github.com/DeduxOnline/ComfyUI-ModelForge.git
```

The routes and the frontend are in the `ModelForge` subfolder; the repository's own `__init__.py` loads them, so the whole repository goes into `custom_nodes`. Only one copy may be in `custom_nodes`: two would register the same routes twice. Your Model info and Civitai key are in `ComfyUI/user/DiceForge`, so they stay.

Every version is listed in [CHANGELOG.md](CHANGELOG.md) and released on [GitHub](https://github.com/DeduxOnline/ComfyUI-ModelForge/releases) and the [ComfyUI Registry](https://registry.comfy.org); ComfyUI Manager shows when an update is out.

**Requirements:** ComfyUI 0.38.0 or newer, with its frontend 1.53.6 or newer. ComfyUI Manager and the Registry don't offer ModelForge to an older ComfyUI.

### KSampler preset

Right-click **KSampler**, **KSampler (Advanced)** or any other node with `steps`, `cfg`, `sampler_name` and `scheduler`, and choose **Sampler preset**. It sets those four widgets at once to the settings recommended for the model connected to the sampler's `model` input; the seed, denoise and the rest stay as they are. A message says what was set.

| Model | Steps | CFG | Sampler | Scheduler | For |
|---|---|---|---|---|---|
| **Anima** | 30 | 4.5 | er_sde | simple | Anima base and aesthetic: 30-50 steps, CFG 4-6. `euler_ancestral` gives softer images. |
| **Anima Turbo** | 10 | 1 | euler | simple | The distilled Anima: CFG 1, 8-12 steps. |
| **Illustrious** | 28 | 6 | euler_ancestral | normal | Illustrious XL and its merges: 20-30 steps, CFG 5-7. |
| **NoobAI (eps)** | 28 | 5 | euler_ancestral | normal | NoobAI-XL epsilon versions. |
| **NoobAI (v-pred)** | 30 | 4.5 | euler | normal | NoobAI-XL v-prediction: Euler only (other samplers and Karras don't work well with it). A checkpoint not marked as v-pred needs **ModelSamplingDiscrete** (`v_prediction`) in front of KSampler. |

- The menu names what it would set (*Sampler preset: Illustrious*). It follows the connection back through LoRA loaders and other nodes in between to Load Checkpoint or Load Diffusion Model. It uses the model's Civitai base model from [Model info](#model-info), and falls back to the file name: *anima*, *turbo*, *noob*, *vpred* / *v-pred*, *illustrious*, *ilxl*. For any other model it says that it doesn't know one, and changes nothing.
- A sampler or scheduler that your ComfyUI doesn't have is left unchanged, and the message names it.

### Model info

<img src="docs/images/model_info.png" width="960" alt="The Model info window for a checkpoint: an example picture with how it was made, the versions with Update, and the file">

Right-click a node with a model file picked in a list (**Load Checkpoint**, **Load Diffusion Model**, **Load LoRA**, **Load VAE**, **Load CLIP**, and custom nodes with such lists) and choose **Model info**. A dialog like rgthree's LoRA info opens, for every model kind:

- Civitai's **example images**, one at a time: **‹ ›**, the arrow keys or the small pictures below go through them. Beside each is **how it was made**: sampler, schedule, steps, CFG, seed, size, model, and the prompts. Click one to copy it; **Its page ↗** opens the image on Civitai. **Use these settings** puts the image's prompts into the CLIP Text Encode nodes on KSampler's `positive` and `negative`, its seed (with *control after generate* set to *fixed*), steps, CFG, sampler and scheduler into the samplers, and its size into Empty Latent Image, and says what it set and what it couldn't. A1111 and Forge names are translated (`DPM++ 2M Karras` → `dpmpp_2m` + `karras`, `Euler a` → `euler_ancestral`). Images Civitai rates R or higher are blurred until clicked (unless **Blur NSFW** is off); the next click opens the full size. A video waits for **▶**. An image without generation data says so;
- **Your notes**: your own name, trigger words, recommended settings and notes, saved as you type;
- **About this model**, the creator's description as plain text, and what is **new** in your version. A model looked up before ModelForge kept descriptions gets its own with **Refresh from Civitai**, or with the next check for newer versions;
- **Version**: the one you have, and the model's other versions, each a link to its page. When a newer one for the same base model is out, **Update to …** downloads it into the same folder, with its progress and **Stop**; your file stays, and the node keeps it. One you already have is only named. Text encoders can't be downloaded from Civitai here, so a newer one is a link;
- **File**: its name, size, base model, Civitai's trigger words (click one to copy it) and **sha256**;
- at the top the type and base model, the **creator**, when the newest version came out and the counts (👍 likes, ⬇ downloads, ⚡ tips, 💬 comments), and the **tags** at the side. Civitai's public API has no bookmark or generation counts, and gives the number of tips rather than the Buzz they add up to, so those numbers on the website are not shown. When the model's page couldn't be read last time, it is asked for again the next time Model info opens.

The first time, the hash is computed from the whole file, which takes a few seconds for a large checkpoint; it is kept and only computed again when the file changes. **Refresh from Civitai** asks Civitai again; when it can't be reached, or no longer lists the file, what was known is kept. Everything is stored in `ComfyUI/user/DiceForge/model_info`, one JSON file per model, so the model folders stay untouched. A merged or private model that isn't on Civitai still gets its hash and your notes.

### Model browsers

Right-click a node with a model list and the menu offers the browser for its kind: **Browse LoRAs** (the LoRA Browser), **Browse checkpoints**, **Browse diffusion models**, **Browse text encoders** and **Browse VAEs**. They all work the same way: cards with previews and the Civitai data of [Model info](#model-info), a folder tree, search, filters, favorites and batch actions, and they [manage the files](#managing-model-files-find-on-civitai-rename-delete): find and download on Civitai, move, rename, delete. The LoRA Browser is described in full; the others list what differs.

#### LoRA Browser

<img src="docs/images/lora_browser.png" width="1229" alt="The LoRA Browser: favorites, folders and the files worth a look at the left, the LoRAs as cards">

Right-click **Load LoRA** (or another node with a LoRA list) and choose **Browse LoRAs**. It shows your LoRAs as cards, with the same Civitai data as [Model info](#model-info). On a card:

- a **preview**: an image saved next to the LoRA (`name.preview.png`, `name.png`, `.jpg`, `.webp`, as Civitai Helper and LoRA Manager save them) or else the first Civitai image (blurred if Civitai rates it R or higher, until clicked, also when a download saved it as the preview; the **Blur NSFW** switch at the top, also in ComfyUI's settings under *ModelForge → Browsers*, turns the blur off everywhere). A video doesn't play by itself: **▶** plays it;
- the **name** (yours from Model info, or the Civitai model and version), the file, its size, the **base model**, its likes on Civitai and your recommended settings (⚙, from Model info). The trigger words, tags, other counts and the creator are in **Info**; the search and the tag filter go by them too;
- a line when there is something to do, which a click does: **v3 is out** (a newer version than yours on Civitai, for the same base model, and model size when its name gives one: download it, or see its page), **Same file as …** and **Older than …** (compare the two), **Not looked up yet** (ask Civitai);
- **Use**, **Info** and **⋯** (or a right-click on the card) for the rest: look up on Civitai, its page there, ★, copy the file name, the newer version's download, pick, compare, rename, move, delete.

At the left are all LoRAs, the favorites, the folders, and under **Worth a look** the updates, duplicates and files not looked up yet, each only when there are any. What else it does:

- **batch actions**: Ctrl+click (⌘ on a Mac) picks cards, Shift+click picks every card between the last picked one and this one, and **Select** lets plain clicks pick (**Done** ends it). The bar above the cards says how much space the picked ones take, and works on all of them: **Star**, **Unstar**, **Move…**, **Delete** (one confirmation), **Pick all shown** (the search and filters apply), **✕** (or Escape) to let go of them. Dragging a picked card onto a folder moves every picked one. **↶ Undo** after a rename, move or delete takes it back, also a move of many, and stays next to later messages until it has worked or another change takes its place: deleted models wait in a `.modelforge_trash` folder next to the model folder (`models/.modelforge_trash`, the last 10 deletes, a batch counting as one; emptied when ComfyUI starts, so the space comes back; a model whose folder is on another drive than the trash, a linked subfolder too, or whose trash can't be made, is deleted at once, without undo, and the question before it says so; when that only shows at the delete, you are asked again). Each file is done in turn; any that fail are named at the end, the others are done. Previews and info files that another model of the same name uses stay with it;
- **Duplicates**: the same file under other names, found by its hash (known once looked up; **Look up all** hashes every file). The card says which file it is the same as; **Duplicates** at the left shows only the copies, side by side. Two versions of one Civitai model for the same base model (and the same model size in their names) are shown the same way: the older one's card says which newer file is here. Compare them before you delete one: a page can have versions for different uses (another model size, a turbo) under one base model.
- **Compare**: two picked cards (or a card and its copy, from its line or its menu) side by side, with what differs marked: name, size, base model, trigger words, your settings, tags, counts, creator.
- **Updates** at the left shows only the models with a newer version on Civitai (known once looked up) that you don't have yet. **⬇ Download vX next to it**, in such a card's menu, downloads it into the same folder; then the message offers to delete the old one (↶ Undo). The first time you open ComfyUI in a day, ModelForge asks Civitai again about the models already looked up (their ids, many in one request; nothing is hashed), so the updates are current, and a message names the models that got a newer version. *Ask Civitai for newer versions of your models when ComfyUI opens* in ComfyUI's settings, under *ModelForge → Browsers*, turns this off.
- **Largest first** in the sort; the heading says how much space the cards shown take (pick a folder for its size, or point at it).
- **The keyboard**: **/** jumps to the search, **Ctrl+A** picks every card shown, **Delete** deletes the picked ones (↶ Undo), **F2** renames the one picked, the menu key or **Shift+F10** opens its menu.
- **☆ favorites**: the star on a card's picture makes it a favorite (★), and **Favorites** under *All LoRAs* shows only them. The star is kept in the model's Model info on the server, so it is there in every browser and goes with the file when it is renamed, moved or deleted. Every model browser has favorites;
- a **slider** for the size of the cards (a double-click on it brings the usual size back); the browser remembers it;
- a **folder tree** with the number of LoRAs in each folder (subfolders start closed: **▸** opens one, a click on the name shows that folder's LoRAs; **Expand all** / **Collapse all**; the browser remembers which folders are open), a **search** box (file, name, trigger words, tags or creator), a **base model** filter (SDXL, Pony, Illustrious…), a **tag** filter (the tags of the LoRAs looked up, with how many have each) and sorting by name, newest file, base model, most downloaded, most liked or most recently updated on Civitai.

What a card's button does depends on where the browser was opened:

| Opened from | Button | What it does |
|---|---|---|
| Load LoRA and other LoRA loaders | **Use** | Puts the LoRA in the node's LoRA list. The current one is marked *In use*. |

The browser only shows what is already known, so it opens at once even with hundreds of LoRAs. **Not looked up yet** on a card (or its menu) computes that file's hash and asks Civitai; **Look up all** does it for every LoRA not looked up yet, one by one (click again to stop). **Info** opens the Model info dialog, where you can add your own name, trigger words and settings; the card shows the name and the settings when the dialog closes.

#### Managing model files: find on Civitai, rename, delete

The LoRA, [Checkpoint](#checkpoint-browser) and [Diffusion Model](#diffusion-model-browser) Browsers also manage the files themselves:

- **＋ Find on Civitai** opens the **Civitai store**, for LoRAs (also LoCon and DoRA), Checkpoints, diffusion models and VAEs, with the tabs *Store*, *My models* and *Updates*:
  - the **front page** has shelves: popular this week, new, highest rated this month, and for LoRAs styles, characters and concepts; **See all** opens a shelf as a list, with its order (*Highest Rated*, *Most Downloaded*, *Newest*) and the time it is counted over;
  - it opens **for the base model** most of your files are for (or the one you chose last), and each card offers that model's newest version for it; the search, NSFW (off by default), **Blur NSFW** and a slider for the size of the cards are at the top;
  - a click on a card opens the **model's page**: its pictures (a click opens one on Civitai), every version, the size and date, the trigger words (a click copies one), what's new in the version, what the creator wrote (as plain text), its tags, and more by the same creator. **‹ Back** or Esc goes back to where you were;
  - the button says **Install**, **Update** when you have an older version for the same base model and model size (it stays: delete it when your workflows no longer use it), the progress with **Stop**, or **✓ Installed** for a file you have, by its sha256 (by its name when it was never looked up). **Use** then puts it in the node the browser was opened from, or from the [sidebar panel](#sidebar-panel) in the selected one.
  - **My models** shows the files you have, of every kind (text encoders too): search, base model, folder, order and **★** favorites, how many there are and how much space they take. **Use** puts one in the node, **⋯** (or a right-click) has Model info, the Civitai lookup, rename, move and delete with ↶ Undo, and a click opens the model's page (Model info for a file that isn't on Civitai or wasn't looked up). The nodes of the open workflow that use a renamed file follow it, those inside subgraphs too;
  - **Updates (n)** lists the models of every kind with a newer version on Civitai that you don't have, with the first words of what is new (known since the last check). **Update** downloads it into the old file's folder, whatever *Save to folder* says (with the version's name added when both files have the same name); the old file stays, with **🗑 Delete the old one** beside it. **↻ Check now** asks Civitai right away about every model already looked up. A file never looked up isn't known here: **Look up all** in the model browser does that.
- **Install** saves the version's file in `models/loras` (`models/checkpoints`, `models/diffusion_models`), or in the folder typed in *Save to folder* (`styles/neon`; it is made if needed). The download is written as `name.part` and checked against Civitai's sha256 before it gets its name, so a stopped or damaged download never shows up as a LoRA. It also saves the Civitai data (so Model info and the card know it at once, no hashing) and the first image as `name.preview.png`. The progress is shown at the bottom, with **Stop**; up to 3 downloads run at a time (a fourth is refused: start it again when one is done), and they go on when the store is closed. The LoRA lists of the nodes get the new file without a restart.
- **🔑 API key**: some LoRAs (early access, or ones that need a login) download only with your Civitai API key (Civitai → Account settings → API keys). It is saved in `ComfyUI/user/DiceForge/civitai.json`, or set `CIVITAI_API_KEY` in ComfyUI's environment instead. It is only sent to civitai.com, never to the images' servers, and never shown again in the browser.
- **⇄ Move…** in a card's menu moves the file to another folder: pick one of the folders (or the top folder), or type a new one (made by the move). Dragging a card onto a folder in the tree does the same (onto *All …* for the top folder). Its preview, info files and Model info go with it, as with a rename.
- **✎ Rename…** renames or moves the LoRA (`styles/ink v2` moves it to `styles`; the extension stays). Its preview, other info files next to it (`.civitai.info`, `.metadata.json`) and its Model info (notes, Civitai data, hash) go with it. A name that is taken is refused. A Load LoRA node the browser was opened from follows the file to its new name; other workflows that use the old name need the new one.
- **🗑 Delete** deletes the LoRA, with its preview, info files and Model info, after a confirmation. Folders left empty go too.

#### Checkpoint Browser

The same browser for checkpoints: right-click **Load Checkpoint** (or another node with a checkpoint list) and choose **Browse checkpoints**. Cards, previews, folder tree, search, base model filter, sorting and Civitai lookups work as in the [LoRA Browser](#lora-browser).

| Opened from | Button | What it does |
|---|---|---|
| Load Checkpoint and other checkpoint loaders | **Use** | Puts the checkpoint in the node's list. The current one is marked *In use*. |

**＋ Find on Civitai**, rename, move and delete work as in the LoRA Browser ([Managing model files](#managing-model-files-find-on-civitai-rename-delete)): the search shows Civitai's Checkpoints.

Your **recommended settings** from Model info (steps, CFG, sampler…) are shown on the card (⚙), so you can see how to use a checkpoint while picking it; LoRA cards show them too. A checkpoint is several GB, so its first Civitai lookup takes longer (the hash is read from the whole file); the browser stays usable while **Look up all** runs, and closing it stops the lookups (the ones already done are kept).

#### Diffusion Model Browser

The same browser for diffusion models (`models/diffusion_models`, and the older `models/unet`): Flux, Qwen, Wan and other models that come without their text encoders and VAE. Right-click **Load Diffusion Model** (or another node with a diffusion model list) and choose **Browse diffusion models**.

| Opened from | Button | What it does |
|---|---|---|
| Load Diffusion Model and other diffusion model loaders | **Use** | Puts the model in the node's `unet_name` list. The current one is marked *In use*. |

Cards, previews, folder tree, search, filters, Civitai lookups, **＋ Find on Civitai**, rename, move and delete work as in the other browsers. Civitai has no model type of its own for diffusion models: they are *Checkpoints* there, so the search shows Checkpoints. Pick a version whose file is the diffusion model alone (often marked fp8, unet or "model only"); a full checkpoint (with its text encoder and VAE) belongs in the Checkpoint Browser. Downloads go to `models/diffusion_models`, even where ComfyUI also has the older `models/unet`.

#### Text Encoder Browser and VAE Browser

The same browser for the files of `models/text_encoders` and `models/vae`. Right-click **Load CLIP** or **DualCLIPLoader** (one entry per text encoder list) and choose **Browse text encoders**, or **Load VAE** for **Browse VAEs**. **Use** puts the file in the list the browser was opened for. Cards, folders, search, favorites, Model info, rename, move and delete work as in the other browsers. **＋ Find on Civitai** is in the VAE Browser only: Civitai has no model type for text encoders.

The browsers are offered for every node whose list holds model files, whatever the node pack. They also work when another extension keeps the list in its own form, or when ComfyUI's experimental Asset API replaces the list: then the current file is enough, as for Model info.

### Sidebar panel

The **ModelForge** tab in ComfyUI's sidebar shows your models beside the canvas, without a node to start from: LoRAs, checkpoints, diffusion models, text encoders or VAEs, as small cards with a picture, the name, the base model and the first trigger words (a click on one copies it). A line on a card says what there is to do about the file, as in the [model browsers](#model-browsers), and does it on a click: **v3 is out**, **Same file as …**, **Older than …**, **Not looked up yet**.

- **Click a card** to put the model in the selected node. A node with several lists of the kind (DualCLIPLoader), or several selected nodes, ask which one. With no such node selected nothing changes, and the panel says so.
- **Drag a card onto the canvas**: on a loader, the model goes into it; on an empty place, a new loader with the model is added there (Load LoRA, Load Checkpoint, Load Diffusion Model, Load CLIP or Load VAE). ComfyUI's Undo (Ctrl+Z) takes either back.
- **Search** (file, name, trigger words, tags or creator), a folder and a base model filter, sorting, **Favorites**, and **Updates** for the models with a newer version on Civitai.
- **⋯** on a card (or a right-click) for Model info, a Civitai lookup, the star, the file name, the newer version's download, **✎ Rename**, **⇄ Move** and **🗑 Delete**, with the same **↶ Undo** as in the [model browsers](#managing-model-files-find-on-civitai-rename-delete). Loaders in the open workflow (inside subgraphs too) that use a renamed or moved model follow it to its new name.
- **＋ Find** opens the [Civitai store](#managing-model-files-find-on-civitai-rename-delete), to find and install models, **↻** reads the folders again, and **Browser** opens the whole [model browser](#model-browsers), for many files at once, comparing, duplicates and **Look up all**.
- **The slider** above the cards makes them larger or smaller; a double-click on it brings the usual size back.

The panel opens with the kind, search, order, card size and place you left it at.

## Development

### Tests

Two test suites, next to `ModelForge` (not copied into ComfyUI). Both need a ComfyUI checkout with its Python packages installed, and never touch your own ComfyUI folders.

#### Unit tests

The `tests` folder has unit tests for every server route: Model info, the model browsers and model files (Civitai search and downloads, rename, move, delete), the KSampler preset and the release script.

`test_robustness.py` damages a model info file and sends junk requests to every route (always a 4xx answer, never a server error).

Some test files check the project itself: `test_event_loop.py` (no route touches a file on the event loop), `test_frontend_functions.py` (the frontend's pure functions, in Node.js), `test_frontend_syntax.py` (every JavaScript file parses), `test_http_read.py`, `test_docs.py` (every link and picture of this README works), `test_security_scan.py` and `test_review_checks.py`.

They run inside a real ComfyUI checkout, on the CPU, with [pytest](https://pytest.org) and Hypothesis:

```sh
cd ComfyUI-ModelForge
pip install pytest hypothesis   # in ComfyUI's Python environment
COMFYUI_PATH=/path/to/ComfyUI python -m pytest tests
```

`HYPOTHESIS_PROFILE` picks how hard the property tests search: `default` (up to a few hundred inputs per rule, fewer for the slow ones, different ones each run; the whole suite takes about a minute), `ci` (the same inputs every run, as GitHub Actions uses, so a red run is a real bug and not bad luck) or `thorough` (15 times as many, for a long hunt). A failing rule prints the smallest input that breaks it.

Without `COMFYUI_PATH`, the tests look for `ComfyUI` next to this repository. They never touch your ComfyUI: seed memory, model info, presets and saved images go to a temporary folder that is deleted afterwards, the model and wildcard files they need are made in temporary folders, the core model loaders and LoRA patching are replaced by stand-ins (no real model is loaded), and Civitai, the tag lists and Danbooru are never contacted. The checks against the frontend (the preview's rounding, the autocomplete's letters) run when [Node.js](https://nodejs.org) is installed and are skipped otherwise.

#### End-to-end tests

The `e2e` folder has end-to-end tests with [Playwright](https://playwright.dev): they start a real ComfyUI with ModelForge and drive it like a user would.

- **Routes** (`api.spec.js`, no browser): the server routes of Model info and the model browsers on a real ComfyUI.
- **Robustness on the real server** (`robustness.spec.js`, no browser): junk requests to every route and names that try to reach outside the model folders.
- **Browser** (`ui-models.spec.js`, `ui-nodes.spec.js`, in both node designs): Model info and **Use these settings**, every model browser, and the KSampler preset.
- **ComfyUI as ModelForge uses it** (`contract.spec.js`, in both designs): the ComfyUI internals the frontend relies on, each test naming one and the files that use it: the margin and sizing of DOM widgets in the classic canvas, the rows and body of a node in Nodes 2.0, the extension hooks (node menus, loading a workflow), the run events, the call that queues a run (`api.queuePrompt`), the settings. On the weekly run against ComfyUI master, a failure here says what an update changed.

```sh
cd ComfyUI-ModelForge/e2e
npm install
npx playwright install chromium
COMFYUI_PATH=/path/to/ComfyUI npm test          # PowerShell: $env:COMFYUI_PATH="C:\ComfyUI"; npm test
```

`e2e/server.js` makes a temporary ComfyUI base folder (`--base-directory`, in the system temp folder, deleted afterwards) with a link to this repository's `ModelForge` folder and small test files (stand-in model files, wildcards, images), starts a small stand-in for Civitai, the tag lists, Danbooru and e621 on the local machine (the tests never go online; ModelForge reads their addresses from `MODELFORGE_CIVITAI_URL`, `MODELFORGE_CIVITAI_API`, `MODELFORGE_TAGS_URL`, `MODELFORGE_DANBOORU_URL` and `MODELFORGE_E621_URL`), and runs ComfyUI on the CPU at port 8199, one per worker: `MODELFORGE_E2E_WORKERS` sets how many run side by side (1 by default; CI runs 2), and worker *n* uses the port 8199 + 2n and a folder of its own under the temp folder (`MODELFORGE_E2E_BASE` picks another). `COMFYUI_PYTHON` picks the Python that runs ComfyUI (by default its `venv`/`.venv`, the portable build's `python_embeded`, or `python` from the PATH), `MODELFORGE_E2E_PORT` another first port (the Civitai stand-in uses the next one). `npm run test:api` runs only the tests without a browser; `npx playwright test ui-prompts.spec.js` runs one file. A run takes about 6 minutes; after a failure, `npx playwright show-report report` shows screenshots and traces.

#### Agents

The automated tests check what they were written for. For the rest, `.claude/agents` has agents for [Claude Code](https://claude.com/claude-code), each with its own tools in this repository. They report what they find (with pictures, numbers, the file and line, and a fix); only the docs agent edits, and only the docs, when asked to. In Claude Code: "use the tester agent to check the Wildcard Browser", "run the reviewer before I push", "ask the compat agent about the last release".

`CLAUDE.md` holds the project's rules for every Claude Code session in this folder (how a change is made, tested, documented and pushed), so a new session works the same way.

| Agent | What it does | When | Its tools |
|---|---|---|---|
| `reviewer` | Reviews a change before it is pushed: what would make CI red, bugs, both designs, Sonar's rules, tests and docs that should come with it. | Before every push. | `.github/scripts/review_checks.py` |
| `comfy-watcher` | Compares the tested ComfyUI with a newer one: what changed in the parts ModelForge relies on, and what breaks. | A new ComfyUI or frontend release; a red weekly run against master. | `e2e/contract.spec.js`, `e2e/qa/internals.js`, `COMFYUI_REF=… e2e/qa/setup.sh` |
| `security` | Goes through the routes, file handling, downloads and the text the frontend shows, and tries the attacks on the local test server. | After changes to routes, files or downloads; before a release. | `.github/scripts/security_scan.py --inventory` |
| `docs` | Checks that the README and CHANGELOG say what the code does; fixes them and makes the screenshots again when asked. | After features; before a release. | `tests/test_docs.py`, `e2e/screenshots.spec.js` |

The tools work without the agents too:

```sh
e2e/qa/setup.sh                      # once per machine: ComfyUI at the tested version next to this repository, its packages, the e2e packages, Chromium
e2e/qa/serve.sh start                # the e2e server in the background (e2e/qa/serve.sh stop to stop it)
node e2e/qa/internals.js             # where the ComfyUI internals ModelForge relies on are in its frontend build
python .github/scripts/review_checks.py origin/main   # the checks of what is not pushed yet
python .github/scripts/security_scan.py --inventory   # never-allowed code, and every route, file change and request
```


#### On GitHub

GitHub Actions (`.github/workflows/tests.yml`) checks the workflow files with [actionlint](https://github.com/rhysd/actionlint) and runs both suites on every push to `main` and every pull request (the end-to-end tests in four jobs at once, two workers each, every worker with its own ComfyUI: API and the sampler preset, models, robustness, the ComfyUI contract), on Linux and the CPU, with the ComfyUI version the tests were written with (pinned in the workflow). A push or pull request that changes nothing in `ModelForge`, `e2e` or the workflow itself (only the docs or the unit tests, say) runs the unit tests alone. A weekly run tests against ComfyUI's latest `master`, to see early when a ComfyUI update breaks something, and *Run workflow* on the Actions page can test any ComfyUI commit, branch or tag. When end-to-end tests fail, the run keeps the Playwright report (screenshots and traces) as a `playwright-report-<job>` artifact.


Dependabot (`.github/dependabot.yml`) opens a weekly pull request when a GitHub Action of the workflows or an end-to-end test tool has a new version; the tests run on it like on any pull request.

#### Code analysis (SonarQube Cloud)

The unit tests also measure which lines of `ModelForge` they run (pytest-cov, `coverage.xml`), and GitHub Actions sends the code and that coverage to [SonarQube Cloud](https://sonarcloud.io) (settings in `sonar-project.properties`), which reports bugs, vulnerabilities, duplications and coverage for every push and pull request. To set it up in a fork: import the repository in your SonarQube Cloud organization, turn off *Automatic Analysis* (Administration → Analysis Method), put your organization and project key in `sonar-project.properties`, and add a token from My Account → Security as the `SONAR_TOKEN` secret of the GitHub repository. Without the secret the scan step is skipped. After the scan, `.github/scripts/sonar_summary.py` puts the Quality Gate, the measures, every open issue and every security hotspot on the run's summary page on GitHub (and in its log), so they can be read without opening SonarQube Cloud; a failed Quality Gate fails the unit tests job (results that can't be read don't). Locally: `COMFYUI_PATH=/path/to/ComfyUI python -m pytest tests --cov=ModelForge --cov-report=term`.

### Releasing

1. Under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md), list what changed; then rename it to `## [x.y.z] - date` (with a new empty `[Unreleased]` above it) and set the same version in `pyproject.toml` and `ModelForge/__init__.py` (`tests/test_release.py` checks they agree).
2. Commit, push, and when the tests are green, tag it: `git tag vx.y.z && git push origin vx.y.z`.
3. The *Release* workflow runs the tests again, makes the GitHub release with that version's changelog section as its notes, and publishes the pack to the ComfyUI Registry.

Publishing to the Registry needs, once: a publisher on [registry.comfy.org](https://registry.comfy.org) with the `PublisherId` of `pyproject.toml` (`deduxonline`), an API key of that publisher, and that key as the repository secret `REGISTRY_ACCESS_TOKEN` (GitHub → Settings → Secrets and variables → Actions). Without the secret, the release is still made on GitHub and the workflow warns that the Registry step was skipped.
