// End-to-end on a real ComfyUI: junk requests to every ModelForge route, names that try to reach outside the model folders, damaged model info.
const fs = require("fs");
const path = require("path");
const { test, expect, runPrompt, basePath, baseDir, writeFile } = require("./helpers");
const { REPO } = require("./settings");

const MODELFORGE = (...parts) => basePath("user", "DiceForge", ...parts);
// The server still runs prompts normally (after an error or a damaged file).
async function stillWorks(request) {
  const result = await runPrompt(request, { 1: { class_type: "EmptyImage", inputs: { width: 32, height: 32, batch_size: 1, color: 0 } },
    2: { class_type: "PreviewImage", inputs: { images: ["1", 0] } } });
  expect(result.status).toBe("success");
}

// Every ModelForge route, read from the Python sources, so a new route is tested without being listed here: [method, path].
const ROUTES = fs.readdirSync(path.join(REPO, "ModelForge")).filter((file) => file.endsWith(".py")).flatMap((file) =>
  [...fs.readFileSync(path.join(REPO, "ModelForge", file), "utf8").matchAll(/@routes\.(get|post|delete)\("([^"]+)"\)/g)].map((match) => [match[1].toUpperCase(), match[2]]));
// Query strings for GET and DELETE: none, empty and junk names, path escapes, bad kinds and numbers.
const JUNK_QUERIES = ["", "?name=", "?name=%00x", "?name=..%2F..%2Fx", "?kind=x&file=y", "?kind=loras&file=..%2Fx", "?kind=loras&file=nope.safetensors",
  "?node=x&file=..%2Fx", "?q=%00&limit=x&offset=-5", "?id=nope", "?query=x&sort=Nope&cursor=%00"];
const remove = (...files) => { for (const file of files) fs.rmSync(file, { recursive: true, force: true }); };

test.describe("@api robustness on the real server", () => {
  test("junk requests to every ModelForge route are answered with 4xx, never a server error", async ({ request }) => {
    const bodies = ["not json", "", "[]", "5", "null", '"text"', '{"loras": 5}', '{"loras": [1, null, {"a": 1}]}', '{"items": [1, null, {"kind": 5, "file": []}]}',
      '{"kind": "loras", "file": "x", "user": [1]}', '{"name": 5}', '{"name": "ok", "stack": 5}', '{"name": "ok", "stack": {"rows": "x"}}', '{"name": ["a"]}',
      '{"name": "' + "x".repeat(5000) + '", "text": "y"}', '{"name": "' + "x".repeat(5000) + '", "stack": {"rows": []}}', "{".repeat(10000)];
    expect(ROUTES.length, "routes found in the sources").toBeGreaterThan(10);
    for (const [method, route] of ROUTES) {
      const tries = method === "POST" ? bodies.map((body) => [route, body]) : JUNK_QUERIES.map((query) => [route + query, null]);
      for (const [url, body] of tries) {
        const response = method === "POST" ? await request.post(url, { data: body, headers: { "Content-Type": "application/json" } })
          : await request.fetch(url, { method });
        const what = `${method} ${url} ${(body ?? "").slice(0, 40)}`;
        expect(response.status(), what).toBeLessThan(500);
        if (response.status() >= 400) expect((await response.text()).length, `${what}: a message`).toBeGreaterThan(0);
      }
    }
    await stillWorks(request);
  });

  test("no request reaches a file outside ModelForge's folders", async ({ request }) => {
    const outside = path.join(path.dirname(baseDir()), "modelforge-e2e-secret.json");
    fs.writeFileSync(outside, JSON.stringify({ stack: { rows: [{ lora: "secret" }] }, secret: true }));
    const escapes = ["../../modelforge-e2e-secret", "..%2F..%2Fmodelforge-e2e-secret", "../../../modelforge-e2e-secret", "/etc/passwd", "a/../../../x", "..\\..\\x", "C:\\Windows\\win",
      `${path.dirname(baseDir())}/modelforge-e2e-secret`];
    try {
      for (const name of escapes) {
        const encoded = encodeURIComponent(name);
        for (const response of [
          await request.get(`/modelforge/model-preview?kind=loras&file=${encoded}`),
          await request.get(`/modelforge/model-info?kind=loras&file=${encoded}`),
        ]) {
          expect(response.status(), name).toBeGreaterThanOrEqual(400);
          expect(await response.text(), name).not.toContain("secret\": true");
        }
        for (const response of [
          await request.post("/modelforge/model-info", { data: { kind: "loras", file: name, user: { notes: "escaped" } } }),
          await request.delete(`/modelforge/models/file?kind=loras&file=${encoded}`),
          await request.post("/modelforge/models/rename", { data: { kind: "loras", file: name, to: "escaped" } }),
        ]) expect(response.status(), name).toBeGreaterThanOrEqual(400);
        // A new name or a download folder: refused, or (a name like "..%2Fx" is a real file name) a file inside models/loras, put back afterwards.
        const loras = basePath("models", "loras"), isInside = (file) => path.resolve(loras, file).startsWith(loras + path.sep);
        writeFile("models/loras/e2e_escape.safetensors", "x");
        const renamed = await request.post("/modelforge/models/rename", { data: { kind: "loras", file: "e2e_escape.safetensors", to: name } });
        if (renamed.ok()) {
          const { to } = await renamed.json();
          expect(isInside(to), `${name} -> ${to}`).toBe(true);
          expect((await request.delete(`/modelforge/models/file?kind=loras&file=${encodeURIComponent(to)}`)).ok()).toBe(true);
        } else {
          expect(renamed.status(), name).toBeGreaterThanOrEqual(400);
          expect((await request.delete("/modelforge/models/file?kind=loras&file=e2e_escape.safetensors")).ok()).toBe(true);
        }
        const download = await request.post("/modelforge/civitai/download", { data: { kind: "loras", version_id: 501, folder: name } });
        if (download.ok()) {
          const job = await download.json();
          expect(isInside(job.file), `${name} -> ${job.file}`).toBe(true);
          await expect.poll(async () => (await (await request.get("/modelforge/civitai/downloads")).json()).jobs.find((entry) => entry.id === job.id).status).toBe("done");
          expect((await request.delete(`/modelforge/models/file?kind=loras&file=${encodeURIComponent(job.file)}`)).ok()).toBe(true);
        } else expect(download.status(), name).toBeGreaterThanOrEqual(400);
      }
      expect(fs.readdirSync(basePath("models", "loras")).sort()).toEqual(["detail.preview.png", "detail.safetensors", "style"]); // All put back.
      expect(JSON.parse(fs.readFileSync(outside, "utf8")).secret).toBe(true); // Not overwritten or deleted.
      const strays = fs.readdirSync(path.dirname(baseDir())).filter((name) => /escaped|^x\.(txt|json)$/.test(name));
      expect(strays).toEqual([]);
    } finally {
      remove(outside);
    }
  });

  test("damaged model info files don't break the browsers", async ({ request }) => {
    const info = MODELFORGE("model_info", "loras", "detail.safetensors.json");
    fs.mkdirSync(path.dirname(info), { recursive: true });
    const saved = fs.existsSync(info) ? fs.readFileSync(info) : null;
    try {
      for (const damage of ["{oops", "[]", '"text"', JSON.stringify({ user: "x", civitai: [1] }), JSON.stringify({ user: { trigger_words: ["a"] }, civitai: { trigger_words: "abc", images: [null, 5] } })]) {
        fs.writeFileSync(info, damage);
        const browser = await request.get("/modelforge/model-browser?kind=loras");
        expect(browser.status(), damage).toBe(200);
        expect((await browser.json()).files.map((file) => file.file)).toContain("detail.safetensors");
        expect((await request.post("/modelforge/model-bases", { data: { items: [{ kind: "loras", file: "detail.safetensors" }] } })).status()).toBe(200);
        expect((await request.get("/modelforge/model-info?kind=loras&file=detail.safetensors")).status(), damage).toBe(200); // Looked up again...
        if (damage === "{oops") expect(fs.readFileSync(info, "utf8")).toBe(damage); // ...and one that can't be read is left for you to repair.
      }
    } finally {
      if (saved) fs.writeFileSync(info, saved);
    }
  });
});
