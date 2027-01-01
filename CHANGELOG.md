# Changelog

All notable changes to DiceForge. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/): a new major version when a workflow made with the last one may stop working, a minor one for new
nodes and features, a patch for fixes. Each version is a [release on GitHub](https://github.com/DeduxOnline/ComfyUI-DiceForge/releases) and on the
[ComfyUI Registry](https://registry.comfy.org).

## [Unreleased]

### Added
- Drawn one-color icons in place of the emoji in the menus, cards and the store: they follow the palette and look the same on every system.
- A **ModelForge** tab in ComfyUI's sidebar: your LoRAs, checkpoints, diffusion models, text encoders and VAEs as small cards beside the canvas, with
  search, filters and favorites. A click puts a model in the selected node; a card dragged onto the canvas goes into the loader under it, or
  into a new one. Its right-click menu (or ⋯) has Model info, the Civitai lookup, rename, move and delete with ↶ Undo; **Browser** opens the whole model browser. A line
  on a card says what there is to do about the file, as in the browsers: a newer version, a duplicate, not looked up.
- A slider for the size of the cards in the sidebar panel, the model browsers and the Civitai store; each keeps its own, and a double-click brings
  the usual size back.
- **＋ Find on Civitai** is now a store: a front page with shelves (popular this week, new, highest rated, styles, characters...) for the base model
  most of your files are for, a page for each model (pictures, versions, what's new, the creator's description, tags, more by the creator), and
  **Install**, **Update** or **Use** on every card. Back returns to where you were; LoRAs, checkpoints, diffusion models and VAEs are one click apart.
- The store's **My models** tab: the files you have, with search, base model, folder, order and favorites, **Use**, and Model info, lookup, rename, move and
  delete (↶ Undo) in the ⋯ menu; a click opens the model's page. Its **Updates (n)** tab lists the models of every kind with a newer version on
  Civitai: **Update** installs it next to the old file, which stays until you delete it there. **↻ Check now** asks Civitai right away. Under each name: what
  is new, in the creator's words.
- The **model browsers** have a new look, that of the store: favorites, folders and, under **Worth a look**, the updates, duplicates and files not looked
  up yet at the left; calmer cards with **Use**, **Info** and **⋯** (also a right-click) for everything else; and a line on a card that says what
  there is to do about it (a newer version, a duplicate, not looked up) and does it on a click. The trigger words, tags, downloads and creator are in
  Model info; the search and the tag filter go by them as before. The folder picker of **Move…** (the folders as a tree), the comparison and the window
  with the keys have the same look, and follow ComfyUI's palette, light ones too.
- Model browsers: two versions of one Civitai model are shown like duplicates, side by side under **Duplicates**, and **Updates** has only the
  models whose newer version you don't have yet.
- Newer versions of your models are looked for when you open ComfyUI (at most every 12 hours): the models already looked up are asked for on Civitai
  again, many in one request, 🆕 is current in the model browsers and Model info, and a message names the models that got one. A setting
  (*ModelForge → Browsers*) turns it off.
- **Model info** has a new look, that of the store: the example pictures at the top with how each was made always beside them, then your notes, and at the
  side your version, the file and the tags. New in it: the creator's description and what is new in your version, and **Update to …**, which
  downloads a newer version next to your file. Models looked up before get their description with **Refresh from Civitai** or the next check for updates.
- Node help: every DiceForge node's page in ComfyUI's node help panel (Node Info), short for the side panel and each node's own: its
  description and picture, what it has besides its inputs (buttons, panels, menu tools, warnings), its inputs with their defaults and
  tooltips (advanced ones apart, with the inputs a resolution or rescale choice adds), its outputs, and a link to its README section.
  Inputs and outputs are lists, which wrap in the narrow panel (a table there was cut off).
- CI: a QA tools workflow, run by hand, for a machine without Node.js: the frontend internals, the pictures and size checks of every
  node in both designs, and the times with a lot of data, on any ComfyUI commit (master by default), kept as the `qa-out` artifact.
- Wildcard Browser: yaml wildcards are edited, no longer read-only. A yaml file is one row of the tree, opened whole in the lines view and
  saved as written (comments too); in the cards view its row shows its cards, which are edited on the card (🖊), renamed, moved, deleted with
  ↶ Undo and added (＋ New card) in their yaml file, keeping its comments and layout. 🔁 Replace changes yaml wildcards too.
- Wildcard Browser: 🂠 Card per line, a yaml card of several lines as a card per line with its own picture, and the A1111 Wildcard Gallery's
  picture places (cards/POSES/sitting.jpeg, POSES/standing/[0].jpeg for a line).
- The windows open where they were closed: Wildcard Browser (search, ★ Favorites, the open file with its unsaved changes, scrolling), Tag Browser
  (search, type, order, scrolling), syntax guide (search), model browsers (search, tag filter, order, scrolling).
- The windows can be resized by their bottom-right corner and keep their size (a double-click on the title: the default size).
- Wildcard Browser: ⇩ Export zip (every wildcard, or ⇩ Export zip in a folder's menu, with a card pack's yaml file); ↶ Undo of the last rename, move or
  delete (deleted files wait in a trash folder, the last 50).
- Wildcard Browser: a right-click menu (or ⋯) on files and folders with every action, so the rows keep only ☆ and + Add; 🎲 Preview picks
  shows what runs would put in for a wildcard or a folder.
- Model browsers: ↶ Undo of a rename, move or delete (deleted models wait in models/.diceforge_trash until ComfyUI restarts, the last 10).
- Tag Browser: a basket of picked tags, put into the prompt (or the negative one) all at once.
- Wildcard Browser: ⚠ on files that use wildcards that don't exist, and ⚠ Broken to show only them; 🔁 Replace in every file, after a preview
  (offered after a rename: the old name in the files that use it); 🧹 remove duplicate and empty lines, 🔤 sort a file's lines.
- Tag Browser: ✓ on tags already in a prompt (not added twice); 🔗 related tags from Danbooru.
- Model browsers: a right-click menu on cards; ⧉ Duplicates (the same file, by its hash); ⇆ Compare two side by side.
- The keyboard in the browsers: / to the search; ↑ ↓ Enter in the Wildcard and Tag Browsers; Delete, F2 and the menu key on files and cards.
- ? (or ⌨) in each window shows its keys.
- Wildcard Browser: ⇦ Prompt as a line adds the node's prompt to the open file as a new line (one more option of the wildcard).
- ✂ Selection → new wildcard… (the prompt node's menu): the selected part of a prompt becomes a wildcard, and __name__ takes its place.
- Model browsers: 🆕 Updates shows the models with a newer version on Civitai, and a card's menu downloads it next to the old one (then offers
  to delete the old one); Largest first in the sort; the tree shows each folder's size.
- Agents for Claude Code (`.claude/agents`), each with its tools in this repository (README → Development → Agents):
  - `tester`: tests DiceForge in a browser like a user, in both node designs, and reports what it finds with pictures and steps
    (`e2e/qa`: setup, the test server, pictures and size checks of every node).
  - `reviewer`: reviews a change before it is pushed (`.github/scripts/review_checks.py`: line endings, routes left out of the robustness
    tests, what Sonar flags, missing tests and docs).
  - `comfy-watcher`: what a newer ComfyUI changes in the parts DiceForge relies on (`e2e/contract.spec.js`, `e2e/qa/internals.js`).
  - `compat`: workflows of earlier versions keep their nodes, values and prompt (`e2e/workflows`, `e2e/qa/compat.js`, `e2e/qa/snapshot.js`).
  - `security`: the routes, files, downloads and shown text, tried on the test server (`.github/scripts/security_scan.py`).
  - `docs`: the README and CHANGELOG follow the code (`tests/test_docs.py`).
  - `perf`: times with thousands of wildcards, LoRAs and tags (`e2e/qa/perf.js`).
- `CLAUDE.md`: the project's rules for Claude Code sessions, so a new one (also on the author's computer) works the same way.
- New checks in CI: every node is checked for empty areas and cut-off content; the ComfyUI internals DiceForge relies on; workflows saved
  with published releases (from the first one on) open with every value; the README names every node, input and output, and its links and pictures work; code that is never
  allowed (HTML built from text, eval, unsafe yaml, a shell, pickle).
### Changed
- Model browsers: a card's Civitai lookup no longer reads the whole list again (Look up all of many models was slow), the duplicates and versions
  are worked out once per redraw, and a Civitai search reads your files while Civitai answers. Code left from the nodes is gone.
- The pack is named **ModelForge** (repository ComfyUI-ModelForge, registry name comfyui-modelforge): its routes are under `/modelforge/`, its
  settings are ModelForge's (Blur NSFW starts on again). Saved Model info and the Civitai key stay where they were, in `ComfyUI/user/DiceForge`.
- Danbooru Tag Enhancer is deprecated for now: the node library and search hide it, and a workflow that has one keeps working.
- Wildcard Note is out of the node library for now (deprecated: the library hides it, and a workflow that has one still runs it).
- Random Int and Random Float are in the utils section of the node library: the random section is gone.
- Nodes keep the height you set: a DiceForge node no longer fits itself to its content, in either design. In the classic canvas a new node can be 8–16 px shorter than its panel's content: drag its corner to give it the room.
- The node menus: CLIP Dual Text Encode's prompt tools in three groups, Write (Syntax guide, Selection → new wildcard…, Prompt styles),
  Browse (Wildcards, Tags, LoRAs, Prompt history) and Set up (Tag lists, which was Tag autocomplete), with short names; Wildcards to
  Text and Wildcard Note have the same groups. Every DiceForge menu entry lost its emoji (Browse checkpoints, Model info, Sampler
  presets…). Prompt styles and Sampler presets name what Auto would pick (*Auto: Illustrious quality*), show your own under *Yours*, and
  delete one of them from one entry instead of a second list.
- What DiceForge shows in nodes (the panels of LoRA Stack, Dice Grid, Random Image, Danbooru Tag Enhancer and XY Plot, the ⋯ menus, the
  autocomplete) takes its colors from ComfyUI's palette and the look of the node design's own widgets, so it fits the light palette
  and your own ones too (it stayed dark there); colored text (errors, the random range, links) stays readable on light and dark.
- LoRA Stack: each row is a switch, the LoRA, its strength (a random one reads *🎲 0.60–1.00*), its group's letter and **⋯**, a menu with
  Model info, trigger words, another LoRA, the group, random strength and Remove (also on a right-click). A group's rows stay together
  (a row put in a group, dragged or added joins the others) under a header with how many of them each run uses and the seed mode; a row
  whose file is missing says so.
- CI: the end-to-end tests start only when every JavaScript file parses, checked in a few seconds before them.
- XY Plot is run with ComfyUI's own Run: `index` counts up after each run (*control after generate*: increment) and goes round past the
  last cell, and **▶ Set Run to N cells, from index 0** in the node's menu sets it and the batch count. The node keeps one row, the plot's
  size and the cell the next run makes (with *Widget control mode* on before, which it can't tell, it says so); **▦ Show the plot plan…** opens the grid of headers in a window.
- Danbooru Tag Enhancer keeps one row about the last run under its inputs (*Last run: 2 posts, +7 tags*), so a run no longer makes the
  node taller. The posts' pictures, the added tags and the search open in a window from that row or the node's menu (🏷 Danbooru posts
  of the last run…), with Copy tags and Keep these posts (fixed), which also puts back the run's site and wildcard seed; 📋 Copy the added tags is in the menu too.
- Every node id starts with DiceForge, so no other node pack can take a DiceForge node's place in a workflow (ComfyUI-RuiquNodes has a
  VAEDecodeSave): `SDXLResolutionListLatent` is now `DiceForgeSDXLResolutionList`, `ResolutionSelectorRandomLatent`
  `DiceForgeResolutionSelector`, `CLIPTextEncodePositiveNegative` `DiceForgeCLIPDualTextEncode`, `LoadVAEDecodeSave`
  `DiceForgeLoadVAEDecodeSave`, `VAEDecodeSave` `DiceForgeVAEDecodeSave` and `LoadDiffusionModelCLIP` `DiceForgeLoadDiffusionModelCLIP`. The
  names in the menus stay the same; workflows saved with the old ids show these nodes as missing.
- Wildcard Browser: the tree takes a third of the window, the editor (or the cards) two thirds.
- Tag Browser: ↗ opens the tag's wiki page instead of its posts: on e621 for the tags of an e621 list, on Danbooru otherwise.
- CI: the end-to-end tests run when a change can affect them (the node pack, the end-to-end tests or the test workflow); a change to the
  docs, the unit tests or the agents runs the unit tests alone. The weekly, manual and release runs always have them.
- CI: the workflows run on Ubuntu 24.04 instead of the newest Ubuntu, so a new runner image doesn't change the tests' system without a
  commit; both workflows use the same versions of the GitHub actions, so Dependabot can update them again.
- CI: the end-to-end tests pass with ComfyUI's frontend 1.55 too: they show a node before looking for its panel, click the canvas away
  from the minimap, and give Dice Grid pure colors (the Nodes 2.0 color picker rounds others).
- CI: the tests run against ComfyUI of 2026-10-23 (`bc5f880`, frontend 1.57) instead of 2026-09-25, and with Playwright 1.64. Chromium
  and the Ubuntu packages it needs are kept between runs, so a slow Ubuntu mirror no longer adds ten minutes to an end-to-end job.
- DiceForge asks for ComfyUI 0.38.0 or newer with its frontend 1.53.6 or newer (the first that pass every test), so ComfyUI Manager and
  the Registry don't offer it to an older ComfyUI, and it has an icon there.
- The Wildcard Browser's code is in modules of its own (the window, its editor, Find and replace), apart from the prompt fields' tools.
- Messages of Prompt styles and Sampler presets stay as long as the others (5 s). The frontend asks the server and shows messages through
  one helper (`comfy.js`), and the server's routes share theirs (`routes.py`).
- CI: a manual run can test a ComfyUI from before 2026-09-21 too (it installs torchaudio for CPU). The frontend's pure functions (the
  prompt highlight, sampler names from a picture, styles, presets for a model, tags, Clean up) have fast unit tests, and four end-to-end
  tests wait for what they check instead of a fixed time.

### Fixed

- Civitai: a file with the same name as a version on Civitai, but known to be another one, was shown as that version, **✓ Installed**. A newer version
  whose file has the old one's name could not be downloaded next to it ("already there"): now it gets the version's name added.
- Renaming or moving a model left the loaders inside subgraphs with the old name.
- **📋 Copy the file name** and a click on a trigger word said "Copied" also where the browser doesn't allow it.
- The newer version downloaded from a model browser closed meanwhile didn't show in the other windows until they were opened again.
- The **Blur NSFW** checkbox of the model browsers took half a row.
- A 2.9B version and a 2B one of the same Civitai model (Turbo-ANIMA V3 and V4-29B) were taken as an older and a newer version of each other:
  🆕, ⧉ and Model info's versions now go by the model size in the version's name.
- **Use these settings** didn't find samplers and prompts inside subgraphs or behind Reroute nodes, and the **Sampler preset** didn't follow a
  Reroute to the model; the preset also set steps or CFG fed by a link, which a run ignores, and said they were set.
- **Model info** on Load CLIP Vision always opened with an error: it is no longer offered there.
- A lookup on Civitai or a download again removed the NSFW level of a downloaded preview (it showed unblurred), and a model renamed while it was
  being looked up got its result under the old name.
- A lookup that couldn't reach Civitai said nothing, and Look up all said "Done."; now the card and the end of Look up all name them.
- Looking up a big model on a slow disk failed with "Fetch timeout" after a minute.
- On Windows, a model moved into a folder typed in other letter case (style for Style) got a name ComfyUI doesn't list ("Value not in list").
- On a newer ComfyUI frontend the confirm and text dialogs (deleting or renaming a model) opened hidden under the model browser, so
  nothing seemed to happen.
- Deleting more than 10 models at once lost all but the last 10 for good: a batch is now kept as a whole until ComfyUI restarts.
- A delete, rename or move that failed halfway (a preview open in another program) left the model in the trash without ↶ Undo, or half
  renamed. The files now move together or not at all.
- On Windows, renaming or moving a model in a subfolder put a name ComfyUI doesn't list into the loader ("Value not in list").
- **Refresh from Civitai** replaced what was known about a model with "not found" when Civitai couldn't be reached or had taken it down.
- A card's **↻ Civitai** showed the saved data again instead of asking Civitai.
- A version for another base model (a Krea 2 version of your Anima LoRA) counted as an update.
- The sampler preset's Auto took SDXL models such as Animagine or animaPencil for Anima.
- Deleting or renaming a model took the preview and info files that another model of the same name (x.safetensors, x.gguf) also uses.
- **Use these settings** said it had set a prompt, seed or size that comes from a link, which a run ignores.
- Ctrl+A didn't pick the cards in a keyboard layout without Latin letters.
- A download stopped while its file was being saved showed as stopped although the model was there.
- Model info said nothing when your notes couldn't be saved.
- On Windows, deleting, moving or renaming a model in a linked folder (a junction) removed the link, and every other model in it with it.
- Deleting or moving the last model of a subfolder broke the lists of other packs over the same folder (GGUF loaders) until ComfyUI restarted.
- A delete without a trash (a model folder on another drive) that failed because the model was in use still deleted its previews and info files.
- A failed delete or move of a model in a subfolder linked to another drive left a full copy of it behind.
- The question before a delete promised ↶ Undo also where a delete is permanent.
- ↶ Undo disappeared with the next message, within a second while a lookup or a download ran. It stays now, and moving several models has it too.
- ↶ Undo of a move next to another model of the same name left the previews and info files there.
- Enter on **🔑 API key** removed the saved key, and Enter on **✎ Rename…** did nothing: the key press also answered the question it opened. Removing
  the key asks first.
- A card dragged by its picture and dropped outside a folder added a Load Image node to the workflow, or opened the workflow in the picture.
- A model was marked *Not on Civitai* for good when Civitai took more than 30 seconds to answer.
- Blur NSFW didn't blur the picture a download saves as the model's preview (models downloaded from now on).
- Downloading a model again removed your notes and star of it.
- A download that finished with **Find on Civitai** closed didn't show in the browser or in the nodes' lists.
- 🆕 missed a newer version when the model's page doesn't list its versions by date.
- A Model info file that couldn't be read (damaged, or held by another program) was saved over with nothing in it: your notes, the star and the
  Civitai data were lost. It is now left as it is, with a message, and a write cut short no longer damages one.
- ↶ Undo that failed couldn't be tried again, and a deleted model was then lost at the next start. It stays until it has worked.
- ↶ Undo of a delete replaced a preview another model had got meanwhile, and said the model was back when it no longer was in the trash.
- On Windows, a delete could promise ↶ Undo and then be permanent (a model folder whose parent folder can't be written to): it asks again first.
- A second ComfyUI started over the same model folders emptied the trash of the first one.
- A version whose date isn't known was called the older one, also when it is the newer.
- A download got the name, trigger words, notes and star of another model that had the same file name before.
- The check for newer versions stopped at a Model info file it couldn't write, and its message was lost when the page was reloaded meanwhile.
- 🆕 missed a newer version that doesn't name the model size yours names, and took a beta (2.0b) for a size and 14B for 1.4B. ⧉ goes by the base
  model the page gives now, not the one at the lookup.
- Moving a model into a folder linked to another drive, or taking that back, seemed to fail after a minute though it went on.
- Renaming, moving or deleting a model while its Model info was being saved could fail, or leave the info under the old name.
- A stopped or failed download whose partial file was in use couldn't be cleared from the list.
- On a Mac, **✎ Rename…** and **🔑 API key** did nothing after a run queued with ⌘ Enter.

### Removed
- DiceForge has no nodes any more. CLIP Dual Text Encode is gone. Wildcards to Text with the Wildcard Browser, autocomplete, highlighting,
  Tag Browser and Syntax guide, and Danbooru Tag Enhancer, moved to ComfyUI-TagForge; SDXL Resolution List, Resolution Selector, Random Image
  and Variation Seed to ComfyUI-ResolutionForge. Node ids are kept there. The model browsers' *+ Triggers* went with CLIP Dual Text Encode.
- Prompt styles and Prompt history. KSampler's presets are one menu entry, **Sampler preset**, that sets the connected model's
  settings: no list to choose from and no presets of your own.
- The seed modes outside the prompts: SDXL Resolution List's and Resolution Selector's `randomizer_mode` and Random Image's `seed_mode`.
  They pick at random from the seed, as their `random` mode did (the same seed gives the same size or image). A workflow saved with Random
  Image before this has its values shifted: set its `path` empty again.
- This version keeps the prompt tools, the two resolution nodes, Random Image and Variation Seed. Removed: Random Int, Random Float,
  Random Sampler, Random LoRA, Random Checkpoint, Random Diffusion Model, Random VAE, LoRA Stack and its presets, HiresFix (Load VAE),
  XY Plot, Dice Grid, Wildcard Note, Load Diffusion Model + CLIP, Load VAE + Decode + Save and VAE Decode + Save, with the model browsers'
  *Use folder*, *+ Add* and *Fits the model*, which only these nodes used. A workflow with one of them shows it as missing.
- XY Plot's ▶ Queue button and the headers on the node: Run with the batch count does it (above), the headers are in the plot plan.
- CLIP Dual Text Encode: the preview of the last run's prompts under the inputs. The prompts as encoded are in 🕘 Prompt history, whose
  entries now also show what the run noted next to the seed (combination N of M, the LoRAs of `<lora:...>` tags).
- Each node module's own ComfyUI entry point: ComfyUI only loads the package's, and a test checks that it lists every node.
- The repairs of workflows and files of earlier versions, while DiceForge has no users but its author: SDXL Resolution List's old scale
  number and resolution list, Resolution Selector without rescale, unknown seed modes and the old vae_alignment input on loading; CLIP Dual
  Text Encode's links of workflows saved when model was its last output; Danbooru Tag Enhancer's results saved before several posts; Model
  info's lookup again of data saved before the images' generation data; the seed memory's move from ResolutionForge (and the README's
  section on updating from it).

### Fixed
- LoRA Stack: the mouse wheel changes a strength you have clicked into, also in Nodes 2.0, where a wheel over the field zoomed the canvas. The field keeps its focus while you wheel.
- LoRA Stack: a strength changed with the mouse wheel is no longer put back to its old value by a panel redraw that was still waiting for the LoRA list.
- LoRA Stack: a LoRA file added while ComfyUI runs is no longer marked as missing until the page is reloaded.
- The prompt highlighting takes the field's new colors after a switch of the color palette, instead of keeping the old palette's.
- CLIP Dual Text Encode's prompt history, Danbooru Tag Enhancer's last prompt and post, and Random Image's picked file no longer go into
  the workflow saved in the images a run makes, which handed earlier prompts and file names to whoever got a picture; the workflow itself
  keeps them. A run opened again from the queue or from its picture has none of them. Images saved before still have them in their metadata.
- HiresFix (Load VAE): the tooltip of its `vae` output says what it is for (the VAE Decode after the second KSampler).
- Wildcard Note: its badge and the node library name DiceForge as its source instead of frontend_only, and it has a description.
- Wildcard Browser: + New file named like an existing one in other upper and lower case (`Color` next to `color.txt`) no longer writes
  over its lines on Windows and macOS: it is refused as taken.
- Wildcard Browser: ⇪ Import zip leaves out a damaged file of the zip (and one whose folder name ends in a space or dot) instead of
  stopping half-way with part of the zip unpacked.
- Model info, the model browsers' previews and LoRA Stack's base model check answer "not found" for a name ComfyUI can't look up (a path
  on another drive, a network path, `con`), instead of a server error; LoRA Stack presets and model renames refuse Windows device names
  (`con`, `nul`, `com1`), which wrote to the device instead of a file.
- XY Plot: a number too big for a float (`1e999`) or a range too long to count says so, instead of a server error.
- Danbooru Tag Enhancer and the Civitai lookups read at most 16 MB of a site's answer.
- Links and pictures from outside data (Civitai's and Danbooru's answers, the Danbooru posts a shared workflow carries) open only web
  addresses: a `javascript:` link in a workflow from someone else could run a script in ComfyUI's page when clicked.
- Wildcards: a yaml file nested very deep no longer breaks every wildcard (the Wildcard Browser, the autocomplete and every run with a
  wildcard failed): it is skipped with a warning, like an invalid one. Yaml aliases (`*name`) are not read, since a few hundred bytes of
  them stand for millions of wildcards; a file with them is skipped too.
- Wildcards and variables that use another one twice, nested deep, stop with an error after 100,000 fill-ins or a million characters,
  instead of a run that never ends; each variable is filled in once.
- XY Plot: every cell of a plot gets the same seed. The frontend gave the node's `seed` a *control after generate* (randomize), which
  changed it after each cell; it has none now.
- README: what Load Diffusion Model + CLIP has under its advanced inputs, how many downloads run at once, which test files there are, and
  sentences about repairs of earlier versions that are gone.
- ComfyUI keeps answering while DiceForge's windows read and write files: the Wildcard Browser (its list, files, yaml files, pictures,
  renames, deletes), Model info, the model browsers' previews and favorites, LoRA Stack presets, Dice Grid's cells, XY Plot's preview of a
  LoRA axis and the Civitai key do their file work beside the server instead of in it, so a big wildcard collection no longer holds up other
  requests and the progress of a run.
- Wildcard Browser: stars clicked on several files in a row are all kept, and changes to the wildcard files made at the same moment no
  longer undo each other.
- Model info: a star or notes saved while the model is being looked up on Civitai are kept when the lookup finishes.
- LoRA Stack: a preset file that can't be read says why, instead of saying there is no such preset.
- The questions of DiceForge's windows (a name, a confirmation) are ComfyUI's own dialogs instead of the browser's: they work in ComfyUI
  Desktop (which has no prompt()) and in browsers that don't show the browser's own, where → yaml, delete, rename and new file did nothing.
- Wildcard Browser: opening another file asks before the open file's unsaved changes are dropped.
- README: the inputs and outputs it didn't name yet (Wildcards to Text's `seed`, XY Plot's axes, Variation Seed's `variation_seed`, Danbooru
  Tag Enhancer's `include_general` and `position`, the utility nodes' inputs and outputs).
- Previews, Dice Grid's cells and LoRA Stack's list are as tall as what they show, in both designs: no more empty area under them in a
  taller node (the text fields take the extra height), and they no longer keep a height they were once given (the classic canvas grew
  them with the node, then never gave it back); a new node is no longer made taller by a preview measured before it had its width.

## [1.0.0] - 2026-10-03

The first release on the ComfyUI Registry: install DiceForge from ComfyUI Manager, or with `comfy node install comfyui-diceforge`.

### Nodes
- **SDXL Resolution List** and **Resolution Selector (Random)**: SDXL sizes and aspect ratios, fixed or random (listed groups and
  Random Chaos), with rescale modes (by percentage, to width/height, to the longest side) and live previews.
- **Wildcards to Text**: one prompt with the same syntax and seed modes, filled in, out as text.
- **CLIP Dual Text Encode (Wildcards, LoRA)**: positive and negative prompts in one node, with `{a|b}` choices, weights, counts and locks, `__wildcards__` (text and
  YAML files), `${variables}`, comments, `<lora:name:weight>` tags, and the seed modes; also a text-only prompt builder for other encoders.
- **Random Int**, **Random Float**, **Random Sampler**: numbers and sampler/scheduler pairs by the seed modes.
- **Random LoRA**, **Random Checkpoint**, **Random Diffusion Model**, **Random VAE**, **Random Image**: files of a folder picked by the seed modes.
- **LoRA Stack**: several LoRAs in one node with random strengths, groups that take turns, trigger words and base model checks; presets.
- **Dice Grid**: the images of a series in a labeled grid (XY grids too), saved when finished; star the best cells and keep them at full size with
  their workflow.
- **XY Plot**: an X/Y comparison of seed, steps, CFG, sampler, scheduler, LoRA, LoRA strength, denoise or variation seed/strength, every cell
  made by one Run.
- **HiresFix (Load VAE)**: as Easy-Use's HiresFix with the VAE from a list: upscale model, rescale, preview or save, encode.
- **Danbooru Tag Enhancer**: adds the tags of random Danbooru, e621 or Safebooru posts (a source list) that have the prompt's tags, new ones on every run (random) or the same
  ones again (fixed, from post_ids), with the posts' pictures on the node; any rating or mix of ratings (general to explicit); several posts at once, wildcards in the tags, switches for
  appearance, clothes, background and people-count tags (1girl, 2boys, solo…), `*` patterns in exclude (`*censor*`), and an optional prompt
  input (quality tags) that goes first without being searched.
- **Variation Seed**: variations of a picture, as A1111's variation seed, for every model with the plain KSampler.
- **Load VAE + Decode + Save**, **VAE Decode + Save** (with Easy-Use's image_output choice and a vae output), **Load Diffusion Model + CLIP**.

### Seed modes
- `random`, `deck`, `shuffle`, `balanced`, `sequential`, `combinations` and `mutate`; every mode gives the same result for the same seed, so a
  picture can be made again from its seed.

### Prompts
- Wildcard Browser (create, edit with line numbers and syntax highlighting, rename, move, delete, favorites, folders), and a cards view with
  pictures for yaml card packs (🖼 adds a card's example picture), txt ⇄ yaml conversion of a file or folder with the same names, the autocomplete in its editor too, + on a line to put it in the prompt, search by lines, zip import of card packs, and `__` autocomplete; `<lora:` autocomplete.
- Danbooru / e621 tag autocomplete and Tag Browser, with downloadable tag lists.
- Prompt styles (A1111's `styles.csv`) with built-in quality styles for Illustrious, NoobAI and Anima.
- Syntax highlighting, a preview of the prompts as encoded, a prompt history window with each run's images, and a syntax guide.

### Models
- LoRA, Checkpoint, Diffusion Model, Text Encoder and VAE Browsers: cards with Civitai previews, tags, counts and newer versions; folders,
  search, filters, favorites, batch actions; find and download on Civitai (Anima among the base models), rename, move, delete; a Blur NSFW
  switch, and videos that play with ▶.
- Model info: what Civitai knows about a file (by its hash), example images with how they were made and **Use these settings**, your own notes.
- KSampler presets for Anima, Illustrious and NoobAI (eps and v-pred), with Auto by the connected model, and your own.

[Unreleased]: https://github.com/DeduxOnline/ComfyUI-DiceForge/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/DeduxOnline/ComfyUI-DiceForge/releases/tag/v1.0.0
