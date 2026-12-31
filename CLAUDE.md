# ModelForge: rules for Claude Code

ModelForge is a ComfyUI node pack without nodes: tools for model files (model browsers, Civitai downloads, Model info, a KSampler preset).
Python HTTP routes in `ModelForge/`, their frontend in `ModelForge/web/`, unit tests in `tests/`, end-to-end tests in `e2e/` (Playwright, a
real ComfyUI), CI scripts in `.github/scripts/`. The README's Development section describes the tests, the agents and the release.

It was DiceForge (renamed 2026-12-14; tag `Simple` marks the commit with every node, before they moved out). The prompt nodes and tools live in
`ComfyUI-TagForge`, sizes, Random Image and Variation Seed in `ComfyUI-ResolutionForge` (both private). Don't bring them back without being
asked. Kept from the old name: the data folder `ComfyUI/user/DiceForge` (TagForge reads it too) and the SonarQube project key.
The agents in `.claude/agents` were written for the full pack: skip what they say about nodes and wildcards.

## Talking with the author

- Answer in Russian. Code, comments, docs, commit messages and everything in the repository stay in English.
- The author follows the work from the Claude app: say briefly what you are doing during long steps.

## Every change

1. Make the change.
2. Add tests:
   - unit tests in `tests/` for the Python (the fixtures in `tests/conftest.py` keep everything in temporary folders);
   - end-to-end tests for the frontend, in **both node designs**: Nodes 2.0 and classic, the `for (const vue of [true, false])` blocks of
     `e2e/ui-*.spec.js`.
   - A new route goes into `ROUTES` in `tests/test_robustness.py`.
3. Update `README.md` (what users see and do) and `CHANGELOG.md` (under `[Unreleased]`: Added, Changed, Fixed or Removed), in the voice of
   the text around. Screenshots are in `docs/images`.
4. Before committing: `python .github/scripts/review_checks.py origin/main` (line endings, syntax, unsafe code, routes, missing tests or
   docs), or ask the `reviewer` agent. On the author's computer `python` is the
   Microsoft Store stub: `..\..\..\python_embeded\python.exe -X utf8 .github/scripts/review_checks.py origin/main` (without `-X utf8` it
   stops on a cp1251 decode error).
5. Commit to `main` with a message that says what changed for users. Keep the `Co-Authored-By` trailer Claude Code adds. Push to `main`.
   The author allows this without asking each time (2026-11-09), once step 4 passes. Big local test runs and starting ComfyUI still need a yes.
6. Check CI on GitHub (the Tests workflow), and fix it until it is green.
   - **Unit tests and SonarQube Cloud:** a failed Quality Gate fails the run.
   - **Four end-to-end jobs,** left out when a push changes nothing in `ModelForge/`, `e2e/` or `tests.yml` (the `changes` job).
   - The repository is public (since 2026-10-18), so Actions minutes are free; it was private before and ran out of them.
   - The jobs run on `ubuntu-24.04`, not `ubuntu-latest`: a move to a newer Ubuntu is a commit of its own. Keep each action at one version
     in both workflows: Dependabot updates them as one group and fails ("No files changed!") when they differ.
   - The tested ComfyUI is a pinned commit (`COMFYUI_REF` in `tests.yml`, three places). Move it to a master commit the weekly or a manual
     run has passed with.

## Checks

- **End-to-end tests run in parallel** (two workers in CI, each with its own ComfyUI and folder), in any order: a test must not need what
  another test left on its server, and it puts back what it changes (a setting, a file) in a `finally`, since its server keeps it for the
  tests that come after it on the same worker.
- **Let GitHub run the tests.** Locally, only check syntax: `python -m py_compile`, `node --check`, `bash -n`, `review_checks.py`.
- **Looking at the real thing is fine:** ComfyUI in a browser, screenshots, `e2e/qa` tools.
- **Sonar** has failed CI here before. Avoid:
  - building a path from request input (S2083): look the name up among the stored data or the files that exist instead; a regex or
    allowlist check does not satisfy it;
  - `random` outside the seeded places listed in `sonar-project.properties` (S2245): use `secrets`;
  - template literals nested in `${...}` (S4624);
  - functions harder to follow than about 15 (S3776);
  - a blocking `open()` in an `async` route handler (S7493, counted as a bug: it fails the reliability condition). Every route does its
    file work (reading, writing, listing, `wildcard_index`) through `in_thread` (`routes.py`), also when it is a call away, which
    Sonar misses; `tests/test_event_loop.py` fails on a file touched on the event loop. In threads two requests run at once, so a
    read-modify-write of a shared file holds its module's lock (`wildcards_api.one_at_a_time`, `model_info.INFO_CHANGES`, and
    `index_lock` for the wildcard index);
  - regular expressions that can backtrack (S8786).
- **The end-to-end tests answer ModelForge's questions with `answerQuestions`** (`e2e/helpers.js`): call it before the question is asked.
  It watches the page in the background (one watcher per page; a later call gives it new answers), because a Playwright locator handler
  only runs before a locator action, and a question from a node menu followed by `expect.poll` was never answered. An answer that fails
  fails the test at its end.
- **Wait for a state, never read it once:** `locator.textContent()` returns what is there now (an empty label while a window still loads);
  canvas has to draw, `drawn(page)` (`e2e/helpers.js`). A fixed `waitForTimeout` only where nothing can be waited for: a check that
  nothing happens (a value kept, no file written), a loop that polls, a picture settling before a screenshot.
- **A pure frontend function gets a unit test** in `tests/test_frontend_functions.py`: `js_source` takes its definition (and the
  constants it uses) from `web/` and runs it in Node.js, which CI has. Locally the test is skipped without Node.js.


## Frontend

- **Stay inside ComfyUI's design:** extra tools go in the node's right-click menu (`getNodeMenuItems`) or a window it opens, after the core
  items; short names, no emoji. The one exception is the ModelForge tab of the sidebar (`model_panel.js`), which the author asked for.
- **What is done with a model file** (rename, move, delete, ↶ Undo, the star, the newer version) is in `model_files.js`, for the browsers and the
  sidebar panel: change it there, not in one of them. The Civitai store is `model_store.js` (its *My models* and *Updates* are
  `model_own.js`), the downloads it starts are watched in `civitai.js`.
- **Reuse the helpers:** `dom.js` (`element`, `addStyleOnce`, `background`, `askConfirm`, `askText`, `asking()`), `comfy.js` (`request`,
  `toast`), `menu.js`, `theme.js` (ComfyUI's palette variables, never fixed colors), `window_memory.js`, `move_dialog.js`, `media.js`,
  `card_size.js` (the card size slider).
  In Python: `http_read.py`, `files.py`, `routes.py` (`json_body` for every POST body, `in_thread` for a route's file work).
- **Text is shown as text** (`element()`), never as HTML. Links to new tabs open with `noopener`.
- **Line endings:** several files are CRLF. Keep each file's own.

## Agents

`.claude/agents`:
- **`tester`:** uses ModelForge in a browser in both designs and reports what is broken or looks wrong.
- **`reviewer`:** reviews a change before the push.
- **`comfy-watcher`:** what a newer ComfyUI breaks.
- **`compat`:** old workflows; adds a release's workflow to the corpus.
- **`security`:** routes, files, downloads, shown text.
- **`docs`:** README and CHANGELOG against the code.
- **`perf`:** speed with a lot of data.

They report and don't change the code, except `docs`, which edits the docs when asked to. Their tools work without them too (README →
Development → Agents). The author's computer has no Node.js: run `e2e/qa` there through the *QA tools* workflow (`qa.yml`,
`gh workflow run qa.yml -f comfyui_ref=master`) and read its `qa-out` artifact (`gh run download <id>`).

## Secrets

- **Never ask for tokens or keys, and never use or keep one pasted in a conversation.** That includes `SONAR_TOKEN` and the Registry key.
- **The author adds secrets to GitHub themselves:** `SONAR_TOKEN`, and `REGISTRY_ACCESS_TOKEN` for publishing to the ComfyUI Registry.

## Running ComfyUI locally

- **This repository is meant to be cloned into `ComfyUI/custom_nodes`.** The unit tests find ComfyUI there, two folders up, or through
  `COMFYUI_PATH`. Only one copy of ModelForge may be in `custom_nodes`: two would load the nodes twice.
- **The end-to-end tests** find ComfyUI next to the repository or through `COMFYUI_PATH`, and its Python in a venv or the Windows portable
  build's `python_embeded`. They start their own ComfyUI in a temporary folder, so the author's ComfyUI and files are never touched.
- **The author's ComfyUI is the Windows portable build**, with this repository in `ComfyUI_windows_portable\ComfyUI\custom_nodes\ComfyUI-ModelForge`:
  - its Python is `..\..\..\python_embeded\python.exe` from the repository (`-m pip install pytest hypothesis` once, then `-m pytest tests`);
  - the end-to-end tests: in `e2e`, `npm ci`, `npx playwright install chromium`, then `$env:COMFYUI_PATH="..\..\.."; npx playwright test`.
- **Git keeps each file's line endings as they are** in this repository (`git config core.autocrlf false`): Git for Windows would otherwise
  convert them and show files as changed. In Git Bash, `sed -i` turns a CRLF file into LF: edit with a Python script that reads and
  writes with `newline=""`.
- **CI from here:** `gh` may not be on the PATH: `"C:\Program Files\GitHub CLI\gh.exe" run list`,
  `run view <id> --log-failed`, `run view --job <id> --log`.
