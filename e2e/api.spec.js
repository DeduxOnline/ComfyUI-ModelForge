// End-to-end on a real ComfyUI with ModelForge loaded: the server routes of Model info and the model browsers. No browser.
const fs = require("fs");
const { test, expect, basePath } = require("./helpers");
const { MODELS, DOWNLOADS } = require("./fixtures");

test.describe("@api routes", () => {
  test("Model info looks the file up on Civitai (the stand-in) and the browser shows it", async ({ request }) => {
    const info = await (await request.get("/modelforge/model-info?kind=loras&file=style/ink.safetensors")).json();
    expect(info.civitai).toMatchObject({ found: true, model_name: "Ink", base_model: "Illustrious", trigger_words: ["ink style", "lineart"] });
    expect(info.sha256).toHaveLength(64);
    const unknown = await (await request.get("/modelforge/model-info?kind=loras&file=detail.safetensors")).json();
    expect(unknown.civitai.found).toBe(false);
    const browser = await (await request.get("/modelforge/model-browser?kind=loras")).json();
    const cards = Object.fromEntries(browser.files.map((entry) => [entry.file.replace(/\\/g, "/"), entry]));
    expect(Object.keys(cards).sort()).toEqual(Object.keys(MODELS).filter((file) => file.startsWith("loras/")).map((file) => file.slice(6)).sort());
    expect(cards["style/ink.safetensors"]).toMatchObject({ checked: true, found: true, name: "Ink - v2", base_model: "Illustrious" });
    expect(cards["detail.safetensors"].preview).toBe(true);
    expect((await request.get("/modelforge/model-preview?kind=loras&file=detail.safetensors")).headers()["content-type"]).toContain("image/png");
    const bases = await (await request.post("/modelforge/model-bases", { data: { items: [{ kind: "loras", file: "style/ink.safetensors" }, { kind: "loras", file: "style/pony_glow.safetensors" }] } })).json();
    expect(bases.bases).toEqual(["Illustrious", null]); // Pony not looked up yet.
  });

  test("LoRA files: found and downloaded from Civitai, renamed, deleted", async ({ request }) => {
    const loras = (...parts) => basePath("models", "loras", ...parts);
    const found = await (await request.get("/modelforge/civitai/search?kind=loras&query=")).json();
    const byName = Object.fromEntries(found.items.map((item) => [item.name, item]));
    expect(byName.Neon.versions.map((version) => [version.name, version.base_model, version.installed])).toEqual([["v2", "Illustrious", null], ["v1", "SDXL 1.0", null]]);
    expect(byName.Ink.versions[0].installed).toBe("style/ink.safetensors"); // Already here: known by its hash.
    const job = await (await request.post("/modelforge/civitai/download", { data: { kind: "loras", version_id: 502, folder: "e2e_civitai" } })).json();
    expect(job).toMatchObject({ status: "downloading", file: "e2e_civitai/neon_glow_v1.safetensors" });
    await expect.poll(async () => (await (await request.get("/modelforge/civitai/downloads")).json()).jobs.find((entry) => entry.id === job.id).status).toBe("done");
    expect(fs.readFileSync(loras("e2e_civitai", "neon_glow_v1.safetensors"), "utf8")).toBe(DOWNLOADS[502]);
    expect(fs.existsSync(loras("e2e_civitai", "neon_glow_v1.preview.png"))).toBe(true);
    const card = (await (await request.get("/modelforge/model-browser?kind=loras")).json()).files.find((entry) => entry.file.replace(/\\/g, "/") === "e2e_civitai/neon_glow_v1.safetensors");
    expect(card).toMatchObject({ found: true, checked: true, preview: true, name: "Neon - v1", base_model: "SDXL 1.0", trigger_words: ["neon glow"] });
    const loraNode = await (await request.get("/object_info/LoraLoader")).json(); // ComfyUI's lists have it, without a restart.
    expect(JSON.stringify(loraNode.LoraLoader.input)).toContain("e2e_civitai");
    expect((await request.post("/modelforge/civitai/download", { data: { version_id: 502, folder: "e2e_civitai" } })).status()).toBe(409);
    const renamed = await (await request.post("/modelforge/models/rename", { data: { kind: "loras", file: "e2e_civitai/neon_glow_v1.safetensors", to: "e2e_civitai_moved/neon" } })).json();
    expect(renamed).toEqual({ renamed: "e2e_civitai/neon_glow_v1.safetensors", to: "e2e_civitai_moved/neon.safetensors", companions: [".preview.png"] });
    expect(fs.existsSync(loras("e2e_civitai"))).toBe(false);
    expect(fs.readdirSync(loras("e2e_civitai_moved")).sort()).toEqual(["neon.preview.png", "neon.safetensors"]);
    const info = await (await request.get("/modelforge/model-info?kind=loras&file=e2e_civitai_moved/neon.safetensors")).json();
    expect(info.civitai).toMatchObject({ found: true, model_name: "Neon" }); // Its info moved with it.
    expect((await request.post("/modelforge/models/rename", { data: { kind: "loras", file: "e2e_civitai_moved/neon.safetensors", to: "style/ink" } })).status()).toBe(409);
    expect((await request.delete("/modelforge/models/file?kind=loras&file=e2e_civitai_moved/neon.safetensors")).ok()).toBe(true);
    expect(fs.existsSync(loras("e2e_civitai_moved"))).toBe(false);
    expect((await request.delete("/modelforge/models/file?kind=loras&file=e2e_civitai_moved/neon.safetensors")).status()).toBe(404);
    expect((await request.get("/modelforge/civitai/key")).ok()).toBe(true);
  });

  test("Checkpoint and diffusion model files: Civitai's Checkpoints, downloaded, renamed, deleted", async ({ request }) => {
    for (const kind of ["checkpoints", "diffusion_models"]) {
      const found = await (await request.get(`/modelforge/civitai/search?kind=${kind}`)).json();
      expect(found.items.map((item) => item.name)).toEqual(["Studio XL"]); // Checkpoint type only, for both.
      const job = await (await request.post("/modelforge/civitai/download", { data: { kind, version_id: 601, folder: "e2e_civitai" } })).json();
      await expect.poll(async () => (await (await request.get("/modelforge/civitai/downloads")).json()).jobs.find((entry) => entry.id === job.id).status).toBe("done");
      expect(fs.readFileSync(basePath("models", kind, "e2e_civitai", "studio_xl.safetensors"), "utf8")).toBe(DOWNLOADS[601]);
      const renamed = await (await request.post("/modelforge/models/rename", { data: { kind, file: "e2e_civitai/studio_xl.safetensors", to: "e2e_studio" } })).json();
      expect(renamed.to).toBe("e2e_studio.safetensors");
      const card = (await (await request.get(`/modelforge/model-browser?kind=${kind}`)).json()).files.find((entry) => entry.file === "e2e_studio.safetensors");
      expect(card).toMatchObject({ found: true, name: "Studio XL - v1", base_model: "SDXL 1.0", preview: true });
      expect((await request.delete(`/modelforge/models/file?kind=${kind}&file=e2e_studio.safetensors`)).ok()).toBe(true);
      expect(fs.existsSync(basePath("models", kind, "e2e_civitai"))).toBe(false);
    }
    expect((await request.post("/modelforge/civitai/download", { data: { kind: "checkpoints", version_id: 501 } })).status()).toBe(400); // A LoRA is no checkpoint.
  });
});
