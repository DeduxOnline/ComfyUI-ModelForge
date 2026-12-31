// The ComfyUI internals ModelForge's frontend (ModelForge/web) relies on, checked in the ComfyUI these tests run with: the version CI pins, and
// ComfyUI master on the weekly run (.github/workflows/tests.yml). When an update of ComfyUI renames, moves or changes one of them, the test that
// fails names it and the ModelForge files that use it, instead of a feature breaking somewhere else. The comfy-watcher agent
// (.claude/agents/comfy-watcher.md) starts from here.
const { test, expect, openComfy, addNodes } = require("./helpers");

const changed = (what, files) => `ComfyUI changed ${what}: ModelForge uses it in ${files}`;

test.describe("ComfyUI as ModelForge uses it", () => {
  test("app, api and LiteGraph have what ModelForge calls", async ({ page }) => {
    await openComfy(page, { vue: false });
    const missing = await page.evaluate(async () => {
      const { app } = await import("/scripts/app.js");
      const { api } = await import("/scripts/api.js");
      const needed = {
        "app.registerExtension": app.registerExtension, "app.graph.serialize": app.graph?.serialize, "app.loadGraphData": app.loadGraphData,
        "app.queuePrompt": app.queuePrompt, "app.graphToPrompt": app.graphToPrompt, "app.handleFile": app.handleFile,
        "app.refreshComboInNodes": app.refreshComboInNodes, "app.canvas.ds": app.canvas?.ds,
        "app.extensionManager.setting.get": app.extensionManager?.setting?.get, "app.extensionManager.setting.set": app.extensionManager?.setting?.set,
        "app.extensionManager.toast.add": app.extensionManager?.toast?.add,
        "api.fetchApi": api.fetchApi, "api.apiURL": api.apiURL, "api.addEventListener": api.addEventListener,
        "LiteGraph.createNode": window.LiteGraph?.createNode, "app.extensionManager.registerSidebarTab": app.extensionManager?.registerSidebarTab,
        "app.canvas.selectedItems": app.canvas?.selectedItems, "app.canvas.selectItems": app.canvas?.selectItems,
        "app.canvas.convertEventToCanvasOffset": app.canvas?.convertEventToCanvasOffset, "app.canvas.emitBeforeChange": app.canvas?.emitBeforeChange,
        "app.canvas.emitAfterChange": app.canvas?.emitAfterChange, "app.graph.getNodeOnPos": app.graph?.getNodeOnPos,
      };
      return Object.entries(needed).filter(([, value]) => !value).map(([name]) => name);
    });
    expect(missing, changed("these names of scripts/app.js, scripts/api.js and LiteGraph", "most of ModelForge/web")).toEqual([]);
    expect(await page.evaluate(() => [typeof window.LiteGraph.NODE_TITLE_HEIGHT, typeof window.LiteGraph.NODE_WIDGET_HEIGHT]),
      changed("LiteGraph's node sizes", "e2e/qa/lib.js")).toEqual(["number", "number"]);
  });

  test("the settings ModelForge registers are there, with their defaults", async ({ page }) => {
    await openComfy(page, { vue: false });
    expect(await page.evaluate(() => window.app.extensionManager.setting.get("ModelForge.BlurNSFW")),
      changed("the settings of extensions (registerExtension({ settings }))", "media.js")).toBe(true);
    expect(await page.evaluate(() => window.app.extensionManager.setting.get("ModelForge.CheckUpdates")),
      changed("the settings of extensions (registerExtension({ settings }))", "updates.js")).toBe(true);
  });
});

for (const vue of [true, false]) {
  test.describe(vue ? "ComfyUI as ModelForge uses it, Nodes 2.0" : "ComfyUI as ModelForge uses it, classic nodes", () => {
    test.beforeEach(async ({ page }) => openComfy(page, { vue }));

    test("the node menu asks ModelForge for its entries (getNodeMenuItems)", async ({ page }) => {
      const [loader] = await addNodes(page, [{ type: "LoraLoader", pos: [200, 150] }]);
      const point = vue
        ? await page.locator(`[data-node-id="${loader}"] [data-testid^="node-header"]`).boundingBox().then((box) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 }))
        : await page.evaluate((id) => {
          const { app } = window, node = app.graph.getNodeById(id), { scale, offset } = app.canvas.ds, rect = app.canvas.canvas.getBoundingClientRect();
          return { x: rect.left + (node.pos[0] + 40 + offset[0]) * scale, y: rect.top + (node.pos[1] + 60 + offset[1]) * scale };
        }, loader);
      await page.mouse.click(point.x, point.y, { button: "right" });
      await expect(page.getByText("Browse LoRAs").first(), changed("the node's right-click menu (getNodeMenuItems)", "model_browser.js, model_info.js, sampler_presets.js"))
        .toBeVisible();
      await page.keyboard.press("Escape");
    });
  });
}
