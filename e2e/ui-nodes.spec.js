// End-to-end in the browser, in both node designs: KSampler's preset in its right-click menu.
const { test, expect, openComfy, addNodes, connect, widgetValue, setWidget, menuItems, clickMenu } = require("./helpers");
const { lookUp } = require("./ui-shared");

for (const vue of [true, false]) {
  test.describe(vue ? "Nodes 2.0" : "classic nodes", () => {
    test.beforeEach(async ({ page }) => openComfy(page, { vue }));

    test("KSampler's menu sets the preset of the connected checkpoint: Auto, from its base model", async ({ page, request }) => {
      await lookUp(request, "checkpoints", "illustrious_base.safetensors");
      const [checkpoint, sampler] = await addNodes(page, [
        { type: "CheckpointLoaderSimple", widgets: { ckpt_name: "illustrious_base.safetensors" } },
        { type: "KSampler", pos: [460, 200] },
      ]);
      const items = () => menuItems(page, sampler, "ModelForge.SamplerPresets");
      expect(await items()).toEqual(["Sampler preset: Auto"]);
      expect(await menuItems(page, checkpoint, "ModelForge.SamplerPresets")).toEqual([]);
      const values = () => Promise.all(["steps", "cfg", "sampler_name", "scheduler"].map((name) => widgetValue(page, sampler, name)));
      await setWidget(page, sampler, "steps", 7);
      await clickMenu(page, sampler, "ModelForge.SamplerPresets", "Sampler preset");
      await expect(page.getByText(/connected to the model input/).first()).toBeVisible(); // Nothing connected: it says so and changes nothing.
      expect((await values())[0]).toBe(7);
      await connect(page, checkpoint, 0, sampler, 0);
      await expect.poll(items).toEqual(["Sampler preset: Illustrious"]); // What Auto picks, named in the menu.
      await clickMenu(page, sampler, "ModelForge.SamplerPresets", "Sampler preset");
      await expect.poll(values).toEqual([28, 6, "euler_ancestral", "normal"]);
    });
  });
}
