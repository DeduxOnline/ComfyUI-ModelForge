// End-to-end test server: a real ComfyUI with ModelForge, in a temporary base directory (--base-directory) filled with the test files, so your own
// ComfyUI folders are never touched: custom_nodes/ModelForge links to this repository's ModelForge folder, and the models and
// user settings are made here. A small stand-in for Civitai answers the Model info lookups. Playwright starts this before the tests and stops it
// after them (playwright.config.js); it can also be started by hand: node server.js.
const fs = require("fs");
const http = require("http");
const path = require("path");
const { spawn } = require("child_process");
const { REPO, PORT, CIVITAI_PORT, BASE, comfyuiPath, comfyuiPython } = require("./settings");
const { MODELS, CIVITAI, CIVITAI_MODELS, CIVITAI_VERSIONS, CIVITAI_PAGES, DOWNLOADS, png } = require("./fixtures");

function prepare() {
  fs.rmSync(BASE, { recursive: true, force: true });
  for (const folder of ["custom_nodes", "output", "user/default"]) fs.mkdirSync(path.join(BASE, folder), { recursive: true });
  fs.symlinkSync(path.join(REPO, "ModelForge"), path.join(BASE, "custom_nodes", "ModelForge"), "junction"); // junction: no admin rights needed on Windows.
  for (const [file, { content }] of Object.entries(MODELS)) {
    fs.mkdirSync(path.dirname(path.join(BASE, "models", file)), { recursive: true });
    fs.writeFileSync(path.join(BASE, "models", file), content);
  }
  fs.writeFileSync(path.join(BASE, "models", "loras", "detail.preview.png"), png(8, 8, [0, 200, 0]));
  fs.writeFileSync(path.join(BASE, "user", "default", "comfy.settings.json"), JSON.stringify({ "Comfy.TutorialCompleted": true }));
}

// Civitai stand-in: /by-hash/<sha256> answers like Civitai's model-versions/by-hash for the test models, /api/v1/models (search: the query filters
// by name; ids: several model pages), /api/v1/models/<id> (a model's page) and /api/v1/model-versions/<id> like its API, /download/<id> serves a
// version's file, /image/... a picture.
// by name), /tags/danbooru.csv (a tag list), /danbooru/posts/random.json (a Danbooru post of the search), /danbooru/posts/<id>.json and /danbooru/related_tag.json, /e621/posts.json (e621's search) and /e621/posts/<id>.json, /safebooru/index.php (Safebooru's API) and its thumbnails, /api/v1/models/<id> (a model's page) and /api/v1/model-versions/<id> like its API, /download/<id> serves a version's file and /image/... a small image.
function startCivitai() {
  const json = (response, status, body) => { response.writeHead(status, { "Content-Type": "application/json" }); response.end(JSON.stringify(body)); };
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/api/v1/models" && url.searchParams.get("ids")) { // Several model pages at once; the ones that don't exist are left out.
      return json(response, 200, { items: url.searchParams.get("ids").split(",").map((id) => CIVITAI_PAGES[id]).filter(Boolean), metadata: {} });
    }
    if (url.pathname === "/api/v1/models") {
      const query = (url.searchParams.get("query") || "").toLowerCase();
      const types = url.searchParams.getAll("types"); // LORA, LoCon, DoRA for LoRAs; Checkpoint for checkpoints and diffusion models.
      const tag = url.searchParams.get("tag"), creator = url.searchParams.get("username"), base = url.searchParams.get("baseModels");
      return json(response, 200, { items: CIVITAI_MODELS.filter((model) => model.name.toLowerCase().includes(query) && types.includes(model.type)
        && (!tag || model.tags?.includes(tag)) && (!creator || model.creator.username === creator)
        && (!base || model.modelVersions.some((version) => version.baseModel === base))), metadata: {} });
    }
    const page = /^\/api\/v1\/models\/(\d+)$/.exec(url.pathname);
    if (page) return CIVITAI_PAGES[page[1]] ? json(response, 200, CIVITAI_PAGES[page[1]]) : json(response, 404, { error: "Model not found" });
    const version = /^\/api\/v1\/model-versions\/(\d+)$/.exec(url.pathname);
    if (version) return CIVITAI_VERSIONS[version[1]] ? json(response, 200, CIVITAI_VERSIONS[version[1]]) : json(response, 404, { error: "Model version not found" });
    const download = /^\/download\/(\d+)$/.exec(url.pathname);
    if (download && DOWNLOADS[download[1]]) {
      response.writeHead(200, { "Content-Type": "application/octet-stream" });
      return response.end(DOWNLOADS[download[1]]);
    }
    const byHash = /^\/by-hash\/([0-9a-f]{64})$/.exec(request.url);
    if (byHash && CIVITAI[byHash[1]]) {
      response.writeHead(200, { "Content-Type": "application/json" });
      return response.end(JSON.stringify(CIVITAI[byHash[1]]));
    }
    if (request.url.startsWith("/image/")) {
      response.writeHead(200, { "Content-Type": "image/png" });
      return response.end(png(8, 8, [200, 100, 0]));
    }
    response.writeHead(404, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: "Model not found" }));
  });
  server.listen(CIVITAI_PORT, "127.0.0.1");
  return server;
}

const comfyui = comfyuiPath();
if (!comfyui) {
  console.error("ModelForge e2e: set COMFYUI_PATH to your ComfyUI folder (the one with main.py).");
  process.exit(1);
}
prepare();
const civitai = startCivitai();
const python = comfyuiPython(comfyui);
console.log(`ModelForge e2e: ${python} ${path.join(comfyui, "main.py")} --base-directory ${BASE} --port ${PORT}`);
const child = spawn(python, ["main.py", "--cpu", "--listen", "127.0.0.1", "--port", String(PORT), "--base-directory", BASE, "--disable-auto-launch"], {
  cwd: comfyui,
  stdio: "inherit",
  env: {
    ...process.env,
    MODELFORGE_CIVITAI_URL: `http://127.0.0.1:${CIVITAI_PORT}/by-hash/{}`,
    MODELFORGE_CIVITAI_API: `http://127.0.0.1:${CIVITAI_PORT}/api/v1`,
    CIVITAI_API_KEY: "", MODELFORGE_CIVITAI_KEY: "", // Your own key never reaches the tests.
    NO_PROXY: ["127.0.0.1", "localhost", process.env.NO_PROXY].filter(Boolean).join(","),
    no_proxy: ["127.0.0.1", "localhost", process.env.no_proxy].filter(Boolean).join(","),
  },
});
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  civitai.close();
  child.kill();
  setTimeout(() => {
    fs.rmSync(BASE, { recursive: true, force: true });
    process.exit(code);
  }, 1500);
}
child.on("exit", (code) => { if (!stopping) { console.error(`ModelForge e2e: ComfyUI exited (${code}).`); stop(1); } });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(0));

