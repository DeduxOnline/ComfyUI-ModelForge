// End-to-end in the browser, the models: Model info, the previews, the LoRA, Checkpoint and Diffusion Model Browsers (Civitai search and
// downloads, moving, favorites, batch actions), in both node designs (Nodes 2.0 and classic), against the real server.
// Each test builds its own graph.
const fs = require("fs");
const { test, expect, basePath, writeFile, openComfy, drawn, addNodes, connect, widgetValue, menuItems, clickMenu, answerQuestions } = require("./helpers");
const { DOWNLOADS, MODELS } = require("./fixtures");
const { lookUp, cardTitles, cardMenu } = require("./ui-shared");

for (const vue of [true, false]) {
  test.describe(vue ? "Nodes 2.0" : "classic nodes", () => {
    test.beforeEach(async ({ page }) => openComfy(page, { vue }));

    test("Model info shows what Civitai knows and keeps your notes", async ({ page, request }) => {
      const [id] = await addNodes(page, [{ type: "LoraLoader", widgets: { lora_name: "style/ink.safetensors" } }]);
      const items = await menuItems(page, id, "ModelForge.ModelInfo");
      expect(items).toEqual(["Model info: ink.safetensors"]);
      await clickMenu(page, id, "ModelForge.ModelInfo", "Model info");
      await expect(page.locator(".dfmi h2")).toHaveText("Ink");
      await expect(page.locator(".dfmi .mine")).toHaveText("✓ v2");
      await expect(page.locator(".dfmi")).toContainText("Illustrious");
      await expect(page.locator(".dfmi .words")).toContainText("ink style");
      // Civitai's images one at a time, with how each was made beside it.
      const stage = page.locator(".dfmi .stage"), how = page.locator(".dfmi .how");
      await expect(page.locator(".dfmi .count")).toHaveText("1 / 2");
      await expect(stage.locator("img")).toHaveCount(1);
      await expect(stage.locator("img")).toHaveJSProperty("naturalWidth", 8);
      await expect(how).toContainText("Seed3032258275");
      await expect(how).toContainText("CFG4");
      await expect(how).toContainText("SamplerEuler a");
      await expect(how.locator(".prompt").first()).toContainText("Ink test prompt, 1girl");
      await expect(how.locator(".title a")).toHaveAttribute("href", /civitai\.com\/images\/70\d/);
      await page.locator(".dfmi button.next").click();
      await expect(page.locator(".dfmi .count")).toHaveText("2 / 2");
      await expect(how).toContainText("Civitai has no generation data for this image.");
      await page.locator('.dfmi textarea[placeholder^="Steps"]').click();
      await page.keyboard.press("ArrowRight"); // In a text field the arrow keys move the cursor, not the images.
      await expect(page.locator(".dfmi .count")).toHaveText("2 / 2");
      await page.locator(".dfmi h2").click();
      await page.keyboard.press("ArrowRight");
      await expect(page.locator(".dfmi .count")).toHaveText("1 / 2"); // Around to the first.
      await page.locator('.dfmi textarea[placeholder^="Steps"]').fill("28 steps, CFG 5");
      await expect.poll(async () => (await (await lookUp(request, "loras", "style/ink.safetensors")).json()).user?.settings).toBe("28 steps, CFG 5");
      await page.keyboard.press("Escape");
      await expect(page.locator(".dfmi")).toHaveCount(0);
    });

    test("Previews: R-rated ones blurred unless Blur NSFW is off (a switch in the browsers), videos wait for ▶", async ({ page }) => {
      const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
      await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
      const toggle = page.locator(".dflb .dfblur-switch input");
      await expect(toggle).toBeChecked(); // On by default.
      const probe = () => page.evaluate(async () => { // The module the page loaded (the same instance, by its URL).
        const url = (await (await fetch("/extensions")).json()).find((name) => name.endsWith("/media.js")); // As ComfyUI loaded it: the same module.
        const { civitaiMedia } = await import(url);
        const picture = civitaiMedia("/nothing.png", { nsfwLevel: 5 });
        const safe = civitaiMedia("/nothing.png", { nsfwLevel: 1 });
        const video = civitaiMedia("/nothing.mp4", { nsfwLevel: 1, type: "video" });
        return { blurred: picture.media.classList.contains("blur"), safe: safe.media.classList.contains("blur"), autoplay: video.media.autoplay,
          paused: video.media.paused, play: !!video.wrapper.querySelector("button.play") };
      });
      expect(await probe()).toEqual({ blurred: true, safe: false, autoplay: false, paused: true, play: true });
      await toggle.uncheck();
      await expect.poll(() => page.evaluate(() => window.app.extensionManager.setting.get("ModelForge.BlurNSFW"))).toBe(false);
      expect((await probe()).blurred).toBe(false); // Off: shown as they are.
      await toggle.check();
      await expect.poll(() => page.evaluate(() => window.app.extensionManager.setting.get("ModelForge.BlurNSFW"))).toBe(true);
    });

    test("Civitai pictures: a click reveals a blurred one; ▶ takes a video's blur off and shows its playing state", async ({ page }) => {
      const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
      await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
      const result = await page.evaluate(async () => { // The module the page loaded (the same instance, by its URL), as in the test above.
        const url = (await (await fetch("/extensions")).json()).find((name) => name.endsWith("/media.js"));
        const { civitaiMedia } = await import(url);
        const holder = document.createElement("div");
        document.body.append(holder);
        const picture = civitaiMedia("/nothing.png", { nsfwLevel: 5 });
        const video = civitaiMedia("/nothing.mp4", { nsfwLevel: 5, type: "video" });
        holder.append(picture.wrapper, video.wrapper);
        const before = picture.media.classList.contains("blur");
        picture.media.click(); // The first click only reveals.
        const revealed = !picture.media.classList.contains("blur");
        const videoBlurred = video.media.classList.contains("blur");
        const play = video.wrapper.querySelector("button.play");
        play.click(); // ▶ plays it, which counts as seen (the play itself fails on the stand-in file, and that is caught).
        const videoRevealed = !video.media.classList.contains("blur");
        video.media.dispatchEvent(new Event("play"));
        const playing = { label: play.textContent, wrapper: video.wrapper.classList.contains("playing") };
        video.media.dispatchEvent(new Event("pause"));
        const paused = { label: play.textContent, wrapper: video.wrapper.classList.contains("playing") };
        holder.remove();
        return { before, revealed, videoBlurred, videoRevealed, playing, paused };
      });
      expect(result).toEqual({ before: true, revealed: true, videoBlurred: true, videoRevealed: true,
        playing: { label: "❚❚", wrapper: true }, paused: { label: "▶", wrapper: false } });
    });

    test("LoRA Browser picks LoRAs and looks them up on Civitai", async ({ page }) => {
      const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
      await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
      await expect(page.locator(".dflb h2")).toHaveText("LoRAs");
      await cardMenu(page, page.locator(".dflb .card", { hasText: "flux_film" }), /Look up on Civitai/);
      await expect(page.locator(".dflb .card", { hasText: "Film - v1" })).toContainText("Flux.1 D");
      await expect(page.locator(".dflb .card", { hasText: "detail" }).locator("button", { hasText: "In use" })).toBeDisabled(); // Load LoRA's first file.
      await expect(page.locator(".dflb .card", { hasText: "detail" }).locator("img")).toHaveJSProperty("naturalWidth", 8); // The preview next to the file.
      await expect(page.locator(".dflb .card", { hasText: "detail" }).locator("img")).toHaveAttribute("draggable", "false"); // The card is dragged, not its picture (a new Load Image node).
      await page.locator(".dflb .card", { hasText: "ink" }).locator("button", { hasText: /^Use$/ }).click();
      await expect.poll(() => widgetValue(page, loader, "lora_name")).toMatch(/style[\\/]ink\.safetensors/);
      await page.keyboard.press("Escape");
    });

    test("A card's Look up on Civitai again asks Civitai again", async ({ page }) => {
      const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
      await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
      const card = page.locator(".dflb .card", { hasText: "flux_film" }), fresh = card.locator(".note.fresh");
      await expect(card).toBeVisible();
      if (await fresh.count()) await fresh.click(); // Not looked up yet on this server.
      await expect(fresh).toHaveCount(0);
      const [request] = await Promise.all([page.waitForRequest((sent) => sent.url().includes("/modelforge/model-info?")), cardMenu(page, card, "Look up on Civitai again")]);
      expect(request.url()).toContain("refresh=1");
      await page.keyboard.press("Escape");
    });

    test("LoRA Browser: Ctrl+A picks every card also in a Russian keyboard layout", async ({ page }) => {
      const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
      await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
      await expect(page.locator(".dflb .card").first()).toBeVisible();
      await page.evaluate(() => {
        document.activeElement?.blur(); // In the search field Ctrl+A is the field's own.
        document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ф", code: "KeyA", ctrlKey: true, bubbles: true }));
      });
      await expect(page.locator(".dflb .card.picked")).toHaveCount(await page.locator(".dflb .card").count());
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
    });

    test("LoRA Browser folders open and close, and stay so", async ({ page }) => {
      const top = `tree_${vue ? "vue" : "classic"}`;
      for (const file of ["a/one", "a/deep/two", "b/three"]) writeFile(`models/loras/${top}/${file}.safetensors`, `${top} ${file}`);
      try {
        await page.evaluate(() => localStorage.removeItem("modelforge.browser.loras.open"));
        const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
        await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
        const row = (path) => page.locator(`.dflb .tree .row[data-path="${path}"]`);
        await expect(row(top)).toBeVisible();
        await expect(row(`${top}/a`)).toHaveCount(0); // Subfolders start closed.
        await row(top).locator(".twist").click();
        await expect(row(`${top}/a`)).toBeVisible();
        await expect(row(`${top}/a/deep`)).toHaveCount(0);
        await expect(page.locator(".dflb .tree .row.sel")).toContainText(`All LoRAs`); // ▸ opens without picking the folder.
        await row(`${top}/a`).locator(".name").click(); // Picking a folder shows its LoRAs (subfolders included).
        await expect(page.locator(".dflb .card")).toHaveCount(2);
        await page.keyboard.press("Escape");
        await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
        await expect(row(`${top}/a`)).toBeVisible(); // Still open when the browser opens again.
        await page.locator(".dflb .tree button.open-all").click();
        await expect(row(`${top}/a/deep`)).toBeVisible();
        await page.locator(".dflb .tree button.close-all").click();
        await expect(row(`${top}/a`)).toHaveCount(0);
        await page.keyboard.press("Escape");
      } finally {
        fs.rmSync(basePath("models", "loras", top), { recursive: true, force: true });
      }
    });

    test("LoRA Browser moves LoRAs: Move picks a folder, a card dropped on a folder moves there", async ({ page }) => {
      const top = `move_${vue ? "vue" : "classic"}`, loras = (...parts) => basePath("models", "loras", ...parts);
      writeFile(`models/loras/${top}/a/one.safetensors`, `${top} one`);
      writeFile(`models/loras/${top}/b/two.safetensors`, `${top} two`);
      try {
        const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
        await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
        await cardMenu(page, page.locator(".dflb .card", { hasText: "one.safetensors" }), "Move…");
        const picker = page.locator(".dfmv");
        await expect(picker.locator(`.item[data-folder="${top}/a"]`)).toHaveClass(/here/); // Where it is now.
        await picker.locator(`.item[data-folder="${top}/b"]`).click();
        await expect(page.locator(".dflb .status")).toContainText(`Moved ${top}/a/one.safetensors to ${top}/b/one.safetensors`);
        expect(fs.existsSync(loras(top, "b", "one.safetensors")) && !fs.existsSync(loras(top, "a"))).toBe(true); // The empty folder went too.
        await cardMenu(page, page.locator(".dflb .card", { hasText: "one.safetensors" }), "Move…");
        await expect(picker.locator("button.go")).toBeDisabled(); // Nowhere to move to yet.
        await picker.locator("input").fill(`${top}/b/`); // Where it is already.
        await expect(picker.locator("button.go")).toBeDisabled();
        await picker.locator("input").fill(`${top}/new place`); // A new folder.
        await expect(picker.locator("button.go")).toBeEnabled();
        await picker.locator("input").press("Enter");
        await expect(page.locator(".dflb .status")).toContainText(`to ${top}/new place/one.safetensors`);
        await page.locator(".dflb .card", { hasText: "two.safetensors" }).dragTo(page.locator(`.dflb .tree .row[data-path="${top}"]`));
        await expect(page.locator(".dflb .status")).toContainText(`Moved ${top}/b/two.safetensors to ${top}/two.safetensors`);
        expect(fs.existsSync(loras(top, "two.safetensors"))).toBe(true);
        await cardMenu(page, page.locator(".dflb .card", { hasText: "two.safetensors" }), "Move…");
        await page.keyboard.press("Escape"); // Cancels the picker only.
        await expect(picker).toHaveCount(0);
        await expect(page.locator(".dflb")).toHaveCount(1);
        await page.keyboard.press("Escape");
      } finally {
        fs.rmSync(loras(top), { recursive: true, force: true });
      }
    });

    test("LoRA Browser favorites: the star marks a LoRA, Favorites shows only them, and they stay", async ({ page }) => {
      const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
      await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
      const ink = page.locator(".dflb .card", { hasText: "ink.safetensors" });
      await expect(page.locator(`.dflb .tree .row.favs`)).toContainText("Favorites0");
      await ink.locator(".fav").click();
      await expect(ink.locator(".fav")).toHaveClass(/\bon\b/);
      await page.locator(".dflb .tree .row.favs").click();
      await expect(page.locator(".dflb .card")).toHaveCount(1);
      await expect(page.locator(".dflb .card")).toContainText("ink.safetensors");
      await page.keyboard.press("Escape");
      await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs"); // Kept on the server.
      await expect(page.locator(".dflb .tree .row.favs")).toContainText("Favorites1");
      await page.locator(".dflb .card", { hasText: "ink.safetensors" }).locator(".fav").click();
      await expect(page.locator(".dflb .tree .row.favs")).toContainText("Favorites0");
      await page.keyboard.press("Escape");
    });

    test("LoRA Browser batch actions: pick cards, then star, move and delete them all", async ({ page }) => {
      const top = `batch_${vue ? "vue" : "classic"}`, loras = (...parts) => basePath("models", "loras", ...parts);
      for (const name of ["batchy_a", "batchy_b", "batchy_c"]) writeFile(`models/loras/${top}/${name}.safetensors`, `${top} ${name}`);
      try {
        const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
        await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
        const card = (name) => page.locator(".dflb .card", { hasText: `${name}.safetensors` });
        const bar = page.locator(".dflb .batch");
        await expect(bar).toBeHidden();
        await card("batchy_a").locator(".title").click({ modifiers: ["ControlOrMeta"] });
        await expect(bar.locator(".count")).toContainText("1 LoRA picked");
        await card("batchy_c").locator(".title").click({ modifiers: ["Shift"] }); // A range: a, b and c.
        await expect(bar.locator(".count")).toContainText("3 LoRAs picked");
        await expect(page.locator(".dflb .card.picked")).toHaveCount(3);
        await card("batchy_b").locator(".title").click(); // A plain click (not in Select mode) picks nothing.
        await expect(bar.locator(".count")).toContainText("3 LoRAs picked");
        await bar.locator(".batch-star").click();
        await expect(page.locator(".dflb .status")).toContainText("Starred 3 LoRAs.");
        await expect(page.locator(".dflb .tree .row.favs")).toContainText("Favorites3");
        await bar.locator(".batch-move").click();
        await page.locator(".dfmv input").fill(`${top}/moved`);
        await page.locator(".dfmv input").press("Enter");
        await expect(page.locator(".dflb .status")).toContainText(`Moved to ${top}/moved: 3 LoRAs.`);
        expect(fs.readdirSync(loras(top, "moved")).sort()).toEqual(["batchy_a.safetensors", "batchy_b.safetensors", "batchy_c.safetensors"]);
        await expect(bar).toBeHidden(); // The moved files are let go.
        await card("batchy_a").locator(".title").click({ modifiers: ["ControlOrMeta"] });
        await card("batchy_b").locator(".title").click({ modifiers: ["ControlOrMeta"] });
        await card("batchy_a").dragTo(page.locator(`.dflb .tree .row[data-path="${top}"]`)); // Dragging a picked card takes the picked ones along.
        await expect(page.locator(".dflb .status")).toContainText(`Moved to ${top}: 2 LoRAs.`);
        expect(fs.readdirSync(loras(top)).sort()).toEqual(["batchy_a.safetensors", "batchy_b.safetensors", "moved"]);
        await page.locator(".dflb .status button.undo").click(); // ↶ Undo takes the whole move back.
        await expect(page.locator(".dflb .status")).toContainText("Moved back 2 LoRAs.");
        expect(fs.readdirSync(loras(top, "moved")).sort()).toEqual(["batchy_a.safetensors", "batchy_b.safetensors", "batchy_c.safetensors"]);
        await page.locator(".dflb button.select-mode").click(); // Select mode: plain clicks pick.
        await card("batchy_a").locator(".title").click();
        await card("batchy_b").locator(".title").click();
        await expect(bar.locator(".count")).toContainText("2 LoRAs picked");
        await page.keyboard.press("Escape"); // The first Escape lets go of the picks, the browser stays.
        await expect(bar).toBeHidden();
        await expect(page.locator(".dflb")).toHaveCount(1);
        await page.locator(".dflb .top input").first().fill("batchy");
        await card("batchy_a").locator(".title").click();
        await bar.locator(".pick-all").click(); // Every card shown by the search.
        await expect(bar.locator(".count")).toContainText("3 LoRAs picked");
        await answerQuestions(page, undefined, 1);
        await bar.locator(".batch-delete").click();
        await expect(page.locator(".dflb .status")).toContainText("Deleted 3 LoRAs.");
        expect(fs.existsSync(loras(top))).toBe(false);
        await page.keyboard.press("Escape");
      } finally {
        fs.rmSync(loras(top), { recursive: true, force: true });
      }
    });

    test("LoRA Browser: a card's right-click menu, duplicates by hash, compare two, the keyboard, a file not looked up yet", async ({ page, request }) => {
      const top = `dup_${vue ? "vue" : "classic"}`, loras = (...parts) => basePath("models", "loras", ...parts);
      for (const [name, text] of [["a", `same ${top}`], ["b", `same ${top}`], ["c", `other ${top}`]]) writeFile(`models/loras/${top}/${name}.safetensors`, text);
      try {
        for (const name of ["a", "b"]) expect((await lookUp(request, "loras", `${top}/${name}.safetensors`)).ok()).toBe(true); // Hashed (not on Civitai).
        const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
        await answerQuestions(page, ({ prompt }) => (prompt ? `${top}/c2` : true));
        await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
        const browser = page.locator(".dflb"), card = (name) => browser.locator(".card").filter({ has: page.locator(".file", { hasText: `${top}/${name}.safetensors` }) }), status = browser.locator(".status");
        await browser.locator(".top input").first().fill(top);
        await expect(card("a").locator(".note.dupe")).toHaveText("Same file as b");
        await browser.locator(".tree .only-dupes").click(); // Duplicates: only the copies.
        await expect(browser.locator(".card")).toHaveCount(2);
        await expect(card("c")).toHaveCount(0);
        await card("a").locator(".note.dupe").click(); // Its line compares the two.
        await expect(page.locator(".dfcmp .same")).toContainText("The same file");
        await page.keyboard.press("Escape");
        await browser.locator('.tree .row[data-path=""]').click();
        await card("a").click({ button: "right" }); // The card's menu: compare with its copy.
        await page.locator(".df-menu button", { hasText: "Compare with its copy" }).click();
        const compared = page.locator(".dfcmp");
        await expect(compared.locator(".same")).toContainText("The same file");
        await expect(compared.locator("tr.diff th")).toHaveText(["File"]);
        await page.keyboard.press("Escape"); // Closes the comparison only.
        await expect(compared).toHaveCount(0);
        await expect(browser).toHaveCount(1);
        await card("a").locator(".title").click({ modifiers: ["ControlOrMeta"] }); // Two picked: Compare in the bar.
        await card("c").locator(".title").click({ modifiers: ["ControlOrMeta"] });
        await browser.locator(".batch button.batch-compare").click();
        await expect(compared.locator("tr.diff th")).toHaveText(["File", "Civitai"]);
        await compared.locator("button.close-compare").click();
        await page.keyboard.press("Escape"); // Lets go of the picks.
        // The keyboard: / to the search, F2 renames the picked card, Delete deletes it (↶ Undo), the menu key opens its menu.
        await browser.locator("h2").click();
        await page.keyboard.press("/");
        await expect(browser.locator(".top input").first()).toBeFocused();
        await card("c").locator(".title").click({ modifiers: ["ControlOrMeta"] });
        await page.keyboard.press("F2");
        await expect(status).toContainText(`to ${top}/c2.safetensors`);
        await card("c2").locator(".title").click({ modifiers: ["ControlOrMeta"] });
        await page.keyboard.press("Shift+F10");
        await expect(page.locator(".df-menu button", { hasText: "Delete" })).toBeVisible();
        await page.keyboard.press("Escape"); // The menu first.
        await expect(page.locator(".df-menu")).toHaveCount(0);
        await page.keyboard.press("Delete");
        await expect(status).toContainText(`Deleted ${top}/c2.safetensors`);
        expect(fs.existsSync(loras(top, "c2.safetensors"))).toBe(false);
        await card("a").locator(".fav").click(); // Another message leaves ↶ Undo there, with what it takes back.
        await expect(status).toContainText("is a favorite.");
        await expect(status.locator("button.undo")).toHaveText(`↶ Undo: Deleted ${top}/c2.safetensors.`);
        fs.writeFileSync(loras(top, "c2.safetensors"), "another"); // Its name is taken: ↶ Undo says so and stays, to be tried again.
        await status.locator("button.undo").click();
        await expect(status).toContainText("Brought back 0 LoRAs. Not done:");
        fs.rmSync(loras(top, "c2.safetensors"));
        await status.locator("button.undo").click();
        await expect(status).toContainText("Brought back 1 LoRA.");
        await expect(status.locator("button.undo")).toHaveCount(0);
        expect(fs.existsSync(loras(top, "c2.safetensors"))).toBe(true);
        await browser.locator(".tree .only-fresh").click(); // Not looked up: its line asks Civitai.
        await expect(browser.locator(".card")).toHaveCount(1);
        await card("c2").locator(".note.fresh").click();
        await expect(status).toContainText("c2: not on Civitai.");
        await browser.locator('.tree .row[data-path=""]').click();
        await expect(card("c2").locator(".facts")).toContainText("Not on Civitai");
        await page.keyboard.press("Escape");
      } finally {
        fs.rmSync(loras(top), { recursive: true, force: true });
      }
    });

    test("LoRA Browser: updates and the new version downloaded next to the old one, largest first and folder sizes, ⌨ the keys", async ({ page, request }) => {
      const top = `big_${vue ? "vue" : "classic"}`, loras = (...parts) => basePath("models", "loras", ...parts);
      writeFile(`models/loras/${top}/large.safetensors`, "x".repeat(3 * 1024 * 1024));
      writeFile(`models/loras/${top}/small.safetensors`, "x");
      expect((await lookUp(request, "loras", "style/ink.safetensors")).ok()).toBe(true); // Its page names a newer version (v3).
      try {
        const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
        await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
        const browser = page.locator(".dflb"), status = browser.locator(".status");
        await expect(browser.locator(".tree .only-updates")).toHaveText("Updates1");
        await browser.locator(".tree .only-updates").click(); // Only the ones with a newer version.
        expect(await cardTitles(page)).toEqual(["Ink - v2 [Illustrious]"]);
        await browser.locator(".card", { hasText: "Ink - v2" }).click({ button: "right" });
        await page.locator(".df-menu button", { hasText: "Download v3 next to it" }).click();
        await expect(status).toContainText("Downloaded style/ink_v3.safetensors next to style/ink.safetensors.");
        await expect(status.locator("button.more-action")).toHaveText("Delete the old ink"); // Offered, not done.
        expect(fs.readFileSync(loras("style", "ink_v3.safetensors"), "utf8")).toBe("ink lora v3");
        // Both versions here: no update any more, they are shown like duplicates, the newer one first.
        await expect(browser.locator(".tree .only-updates")).toHaveCount(0);
        await expect(browser.locator(".card", { hasText: "Ink - v2" }).locator(".note.dupe")).toHaveText("Older than ink_v3");
        await expect(browser.locator(".card", { hasText: "Ink - v2" }).locator(".note.newer")).toHaveCount(0);
        await browser.locator(".tree .only-dupes").click();
        expect(await cardTitles(page)).toEqual(["Ink - v3 [Illustrious]", "Ink - v2 [Illustrious]"]);
        await browser.locator('.tree .row[data-path=""]').click();
        // Largest first, and how much each folder takes.
        await browser.locator(".top input").first().fill(top);
        await browser.locator(".top select").last().selectOption("size");
        await expect(browser.locator(".card .title")).toHaveText(["large", "small"]);
        await browser.locator(`.tree .row[data-path="${top}"]`).click();
        await expect(browser.locator(".total")).toHaveText("2 · 3.0 MB");
        // ⌨: ? (or the button) shows the keys; Escape closes only them.
        await browser.locator("h2").click();
        await page.keyboard.press("?");
        await expect(page.locator(".df-keys h2")).toHaveText("Keys of the LoRA Browser");
        await expect(page.locator(".df-keys")).toContainText("Pick every card shown");
        await page.keyboard.press("Escape");
        await expect(page.locator(".df-keys")).toHaveCount(0);
        await expect(browser).toHaveCount(1);
        await browser.locator("button.keys").click();
        await expect(page.locator(".df-keys")).toHaveCount(1);
        await page.locator(".df-keys-back").click({ position: { x: 5, y: 5 } });
        await expect(page.locator(".df-keys")).toHaveCount(0);
        await page.keyboard.press("Escape");
      } finally {
        await request.delete("/modelforge/models/file?kind=loras&file=style%2Fink_v3.safetensors");
        fs.rmSync(loras(top), { recursive: true, force: true });
      }
    });

    test("Opening ComfyUI asks Civitai for newer versions of known models, says so and shows them", async ({ page, request }) => {
      expect((await lookUp(request, "loras", "style/ink.safetensors")).ok()).toBe(true);
      const file = basePath("user", "DiceForge", "model_info", "loras", "style", "ink.safetensors.json"), saved = fs.readFileSync(file);
      const info = JSON.parse(saved);
      info.civitai.versions = info.civitai.versions.filter((version) => version.name === "v2"); // As looked up before v3 came out.
      info.civitai.details_checked = 1;
      try {
        fs.writeFileSync(file, JSON.stringify(info));
        await page.reload();
        await expect(page.getByText("1 of your models has a newer version on Civitai: ink (v3).").first()).toBeVisible();
        await openComfy(page, { vue });
        const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
        await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
        await expect(page.locator(".dflb .card", { hasText: "Ink - v2" }).locator(".note.newer")).toHaveText("v3 is out");
        await page.keyboard.press("Escape");
      } finally {
        fs.writeFileSync(file, saved);
      }
    });

    test("LoRA Browser keeps its cards full size with many LoRAs", async ({ page }) => {
      const folder = `many_${vue ? "vue" : "classic"}`;
      for (let index = 0; index < 60; index++) writeFile(`models/loras/${folder}/lora_${String(index).padStart(2, "0")}.safetensors`, `${folder} ${index}`);
      try {
        const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
        await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
        await expect(page.locator(".dflb .card")).toHaveCount(64);
        const heights = await page.$$eval(".dflb .card", (cards) => cards.map((card) => card.getBoundingClientRect().height));
        expect(Math.min(...heights)).toBeGreaterThan(250); // Not squeezed into the dialog's height (they were 50 px high).
        await page.keyboard.press("Escape");
      } finally {
        fs.rmSync(basePath("models", "loras", folder), { recursive: true, force: true });
      }
    });

    test("Civitai store: the Search button, the order, base model and NSFW choices search again, the blur switch, the Civitai link and the API key", async ({ page }) => {
      const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
      await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
      await page.locator(".dflb button.find").click();
      const dialog = page.locator(".dfcv");
      const searched = (text) => page.waitForRequest((sent) => sent.url().includes("/modelforge/civitai/search") && sent.url().includes(text));
      await dialog.locator('select[title="Base model"]').selectOption("");
      await dialog.locator("input.query").fill("neon");
      await Promise.all([searched("query=neon"), dialog.locator(".search button", { hasText: "Search" }).click()]);
      await expect(dialog.locator(".grid .card")).toHaveCount(1);
      await Promise.all([searched("sort=Newest"), dialog.locator('select[title="Order"]').selectOption("Newest")]);
      await Promise.all([searched("base=Illustrious"), dialog.locator('select[title="Base model"]').selectOption("Illustrious")]);
      await Promise.all([searched("nsfw=1"), dialog.locator("label", { hasText: /^NSFW$/ }).locator("input").check()]);
      await Promise.all([searched("nsfw=0"), dialog.locator("label", { hasText: /^NSFW$/ }).locator("input").uncheck()]);
      const blur = dialog.locator(".dfblur-switch input");
      await expect(blur).toBeChecked();
      await blur.uncheck(); // Redraws the pictures, and keeps the setting.
      await expect.poll(() => page.evaluate(() => window.app.extensionManager.setting.get("ModelForge.BlurNSFW"))).toBe(false);
      await blur.check();
      await expect.poll(() => page.evaluate(() => window.app.extensionManager.setting.get("ModelForge.BlurNSFW"))).toBe(true);
      await dialog.locator(".grid .card .title", { hasText: "Neon" }).click();
      const opened = page.context().waitForEvent("page");
      await dialog.locator(".install button", { hasText: "Open on Civitai" }).click();
      const civitai = await opened;
      await expect(civitai).toHaveURL(/\/models\/50/); // Neon's page on Civitai (id 50), not the browser.
      await civitai.close();
      const key = dialog.locator("button", { hasText: "API key" });
      try {
        await answerQuestions(page, () => "e2ekey2026", 1);
        await key.press("Enter", { delay: 200 }); // The Enter that asks for the key doesn't answer the question when it is let go.
        await expect(dialog.locator(".status")).toHaveText("API key saved.");
        await expect(key).toHaveText("API key ✓");
      } finally {
        await answerQuestions(page, ({ prompt }) => (prompt ? "" : true), 2); // Empty, and yes: remove it.
        await key.click();
        await expect(dialog.locator(".status")).toHaveText("API key removed.");
        await expect(key).toHaveText("API key");
      }
    });

    test("LoRA Browser finds and downloads LoRAs on Civitai, renames and deletes them", async ({ page }) => {
      const tag = vue ? "vue" : "classic", folder = `civitai_${tag}`, loras = (...parts) => basePath("models", "loras", ...parts);
      const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
      await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
      await page.locator(".dflb button.find").click();
      const dialog = page.locator(".dfcv");
      await dialog.locator('select[title="Base model"]').selectOption("");
      const popular = dialog.locator(".shelf", { hasText: "Popular this week" });
      await expect(popular.locator(".card", { hasText: "Ink" }).locator(".installed")).toHaveAttribute("title", /style[\\/]ink\.safetensors/); // Known by its hash.
      await expect(dialog.locator(".shelf", { hasText: "Styles" }).locator(".card .title")).toHaveText(["Neon"]); // By Civitai's tag.
      await dialog.locator("input.query").fill("neon");
      await dialog.locator("input.query").press("Enter");
      await expect(dialog.locator(".grid .card")).toHaveCount(1);
      const neon = dialog.locator(".grid .card", { hasText: "Neon" });
      await expect(neon).toContainText("by e2e");
      await expect(neon.locator(".base")).toHaveText("Illustrious");
      await dialog.locator('select[title="Base model"]').selectOption("SDXL 1.0"); // Its other version is the one for this base model.
      await expect(neon.locator(".base")).toHaveText("SDXL 1.0");
      await neon.locator(".title").click(); // Its page.
      const install = dialog.locator(".install");
      await expect(dialog.locator(".page-head h3")).toHaveText("Neon");
      await expect(install.locator("select option:checked")).toHaveText("v1 · SDXL 1.0");
      await expect(dialog.locator(".text")).toHaveText("Glowing signs."); // Text only: what a script of the page would do isn't done.
      expect(await page.evaluate(() => window.hacked)).toBeUndefined();
      const others = dialog.locator(".shelf", { hasText: "More by e2e" });
      await others.scrollIntoViewIfNeeded(); // It asks Civitai once it is scrolled to.
      await expect(others.locator(".cards")).toHaveText("Nothing here for this base model."); // Nothing else of theirs for SDXL.
      await dialog.locator("input[list]").fill(folder);
      await install.locator("button", { hasText: "Install" }).click();
      await expect(dialog.locator(".job.done", { hasText: `${folder}/neon_glow_v1.safetensors` })).toContainText("Done"); // Earlier downloads are listed too.
      await expect(install.locator(".installed")).toHaveAttribute("title", `${folder}/neon_glow_v1.safetensors`);
      await expect(install.locator("button", { hasText: "Install" })).toHaveCount(0);
      await expect(install.locator("button.delete")).toBeVisible(); // Once the list of your files has it.
      await page.keyboard.press("Escape"); // Back to the list, where the card knows it too.
      await expect(neon.locator(".installed")).toBeVisible();
      await neon.locator("button", { hasText: /^Use$/ }).click(); // The store closes, and the node has it.
      await expect.poll(() => widgetValue(page, loader, "lora_name")).toMatch(new RegExp(`${folder}[\\\\/]neon_glow_v1\\.safetensors`));
      expect(fs.readFileSync(loras(folder, "neon_glow_v1.safetensors"), "utf8")).toBe(DOWNLOADS[502]);
      await expect(dialog).toHaveCount(0);
      const card = page.locator(".dflb .card", { hasText: "Neon - v1" });
      await expect(card).toContainText("SDXL 1.0");
      await expect(card.locator("img")).toHaveJSProperty("naturalWidth", 8); // Its preview was saved with it.
      await expect.poll(() => page.evaluate((id) => window.app.graph.getNodeById(id).widgets.find((widget) => widget.name === "lora_name").options.values.join("|"), loader))
        .toContain("neon_glow_v1.safetensors"); // Load LoRA's list has it without a restart.
      await answerQuestions(page, ({ prompt }) => (prompt ? `${folder}_moved/neon` : true));
      await cardMenu(page, card, "Rename…");
      await expect(page.locator(".dflb .status")).toContainText(`to ${folder}_moved/neon.safetensors`);
      expect(fs.existsSync(loras(folder))).toBe(false);
      expect(fs.readdirSync(loras(`${folder}_moved`)).sort()).toEqual(["neon.preview.png", "neon.safetensors"]);
      await expect(page.locator(".dflb .card", { hasText: "Neon - v1" })).toContainText(`${folder}_moved/neon.safetensors`); // Its Civitai data moved too.
      await cardMenu(page, page.locator(".dflb .card", { hasText: "Neon - v1" }), "Delete");
      await expect(page.locator(".dflb .status")).toContainText(`Deleted ${folder}_moved/neon.safetensors`);
      await page.locator(".dflb .status button.undo").click(); // ↶ Undo: back, with its preview and Civitai data.
      await expect(page.locator(".dflb .status")).toContainText("Brought back 1 LoRA.");
      expect(fs.readdirSync(loras(`${folder}_moved`)).sort()).toEqual(["neon.preview.png", "neon.safetensors"]);
      await expect(page.locator(".dflb .card", { hasText: "Neon - v1" })).toBeVisible();
      await cardMenu(page, page.locator(".dflb .card", { hasText: "Neon - v1" }), "Delete");
      await expect(page.locator(".dflb .status")).toContainText(`Deleted ${folder}_moved/neon.safetensors`);
      await expect(page.locator(".dflb .card", { hasText: "Neon" })).toHaveCount(0);
      expect(fs.existsSync(loras(`${folder}_moved`))).toBe(false);
      await page.keyboard.press("Escape");
      await expect(page.locator(".dflb")).toHaveCount(0);
    });

    test("Civitai store: Back through the pages, a tag, See all, another kind, and Use from the sidebar panel", async ({ page }) => {
      const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
      await openPanel(page);
      await select(page, [loader]);
      await page.locator('.dfsb [data-kind="loras"]').click();
      await page.locator(".dfsb .find").click();
      const dialog = page.locator(".dfcv"), back = dialog.locator("button.back");
      await dialog.locator('select[title="Base model"]').selectOption("");
      await expect(back).toBeHidden();
      const fresh = dialog.locator(".shelf", { hasText: "Highest rated this month" });
      await fresh.locator("button.all").click();
      await expect(dialog.locator('select[title="Counted over"]')).toHaveValue("Month");
      await expect(dialog.locator(".grid .card")).toHaveCount(2);
      await dialog.locator(".grid .title", { hasText: "Neon" }).click();
      const others = dialog.locator(".shelf", { hasText: "More by e2e" });
      await others.scrollIntoViewIfNeeded(); // It asks Civitai once it is scrolled to.
      await expect(others.locator(".card .title")).toHaveText(["Ink"]); // Not the model itself.
      await dialog.locator(".tags button", { hasText: "neon" }).click();
      await expect(dialog.locator(".view h3")).toHaveText("Tag: neon");
      await expect(dialog.locator(".grid .card")).toHaveCount(1);
      await back.click();
      await expect(dialog.locator(".page-head h3")).toHaveText("Neon");
      await page.keyboard.press("Escape"); // Back as well, while there is something to go back to.
      await expect(dialog.locator(".grid .card")).toHaveCount(2);
      await dialog.locator('[data-kind="checkpoints"]').click(); // Another kind: its front page.
      await expect(dialog.locator(".shelf", { hasText: "Popular this week" }).locator(".card .title")).toHaveText(["Studio XL"]);
      await expect(back).toBeHidden();
      await dialog.locator('[data-kind="loras"]').click();
      await dialog.locator(".shelf", { hasText: "Popular this week" }).locator(".card", { hasText: "Ink" }).locator("button", { hasText: /^Use$/ }).click();
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => widgetValue(page, loader, "lora_name")).toMatch(/style[\\/]ink\.safetensors/);
      await expect(page.locator(".dfsb .status")).toContainText("ink is now in");
    });

    test("Civitai store: My models searches, filters, renames, deletes with Undo and uses your files", async ({ page }) => {
      const top = `own_${vue ? "vue" : "classic"}`, loras = (...parts) => basePath("models", "loras", ...parts);
      for (const name of ["one", "two"]) writeFile(`models/loras/${top}/${name}.safetensors`, "x".repeat(1024 * 1024));
      try {
        const [loader] = await addNodes(page, [{ type: "LoraLoader", widgets: { lora_name: `${top}/one.safetensors` } }]);
        await openPanel(page);
        await select(page, [loader]);
        await page.locator('.dfsb [data-kind="loras"]').click();
        await page.locator(".dfsb .find").click();
        const dialog = page.locator(".dfcv"), cards = dialog.locator(".grid .card"), status = dialog.locator(".status"), mine = dialog.locator('[data-section="mine"]');
        await mine.click();
        await expect(dialog.locator('select[title="Base model"]')).toBeHidden(); // The search on Civitai has its own.
        await dialog.locator("input.query").fill(top);
        await expect(cards).toHaveCount(2);
        await expect(dialog.locator(".view h3")).toContainText(/^2 of \d+ LoRAs · 2\.0 MB$/);
        await dialog.locator('select[title="Folder"]').selectOption("style");
        await expect(cards).toHaveCount(0);
        await dialog.locator('select[title="Folder"]').selectOption(top);
        const card = (name) => dialog.locator(`.grid .card[data-file="${top}/${name}.safetensors"]`);
        const fromMenu = async (name, item) => {
          await card(name).locator("button.menu").click();
          await page.locator(".df-menu button", { hasText: item }).click();
        };
        // Escape closes the menu first, then only Model info, not the store.
        await card("one").locator("button.menu").click();
        await page.keyboard.press("Escape");
        await expect(page.locator(".df-menu")).toHaveCount(0);
        await card("one").locator(".title").click(); // Not looked up yet: Model info.
        await expect(page.locator(".dfmi")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.locator(".dfmi")).toHaveCount(0);
        await expect(cards).toHaveCount(2);
        // Renamed: the node follows, and the sidebar panel has the new name.
        await answerQuestions(page, ({ prompt }) => (prompt ? `${top}/three` : true));
        await fromMenu("one", "Rename…");
        await expect(card("three")).toBeVisible();
        await expect.poll(() => widgetValue(page, loader, "lora_name")).toBe(`${top}/three.safetensors`);
        await expect(page.locator(`.dfsb .card[data-file="${top}/three.safetensors"]`)).toHaveCount(1);
        await fromMenu("two", "Delete");
        await expect(status).toContainText(`Deleted ${top}/two.safetensors.`);
        await expect(cards).toHaveCount(1);
        expect(fs.existsSync(loras(top, "two.safetensors"))).toBe(false);
        await status.locator("button.undo").click();
        await expect(cards).toHaveCount(2);
        expect(fs.existsSync(loras(top, "two.safetensors"))).toBe(true);
        // Your text encoders are here too, though Civitai's search has none; back in the store it is a kind Civitai has.
        await dialog.locator('[data-kind="text_encoders"]').click();
        await expect(dialog.locator(".view h3")).toContainText("text encoder");
        await dialog.locator('[data-section="store"]').click();
        await expect(dialog.locator('[data-kind="text_encoders"]')).toBeHidden();
        await expect(dialog.locator("[data-kind].on")).toHaveText("LoRAs");
        await mine.click();
        await dialog.locator("input.query").fill(`${top} two`);
        await card("two").locator("button", { hasText: /^Use$/ }).click();
        await expect(dialog).toHaveCount(0);
        await expect.poll(() => widgetValue(page, loader, "lora_name")).toBe(`${top}/two.safetensors`);
      } finally {
        fs.rmSync(loras(top), { recursive: true, force: true });
      }
    });

    test("Civitai store: Updates lists newer versions, installs one next to the old file and offers to delete that", async ({ page, request }) => {
      expect((await lookUp(request, "loras", "style/ink.safetensors")).ok()).toBe(true); // Its page names a newer version (v3).
      const ink = (name) => basePath("models", "loras", "style", name);
      try {
        await openPanel(page);
        await page.locator('.dfsb [data-kind="loras"]').click();
        await page.locator(".dfsb .find").click();
        const dialog = page.locator(".dfcv"), tab = dialog.locator('[data-section="updates"]'), status = dialog.locator(".status");
        await dialog.locator("input[list]").fill("elsewhere"); // For installs: an update goes next to its old file all the same.
        await expect(tab.locator(".count")).toHaveText("1");
        await tab.click();
        const row = dialog.locator('.update[data-file="style/ink.safetensors"]');
        await expect(row).toContainText("→ v3");
        await Promise.all([page.waitForRequest((sent) => sent.url().includes("/modelforge/civitai/updates") && sent.postDataJSON().again === true), dialog.locator("button.check").click()]);
        await expect(status).toHaveText(/^Checked \d+ models? on Civitai\.$/);
        await row.locator(".title").click(); // Its page, at the newer version.
        await expect(dialog.locator(".install select option:checked")).toContainText("v3");
        await expect(dialog.locator(".install")).toContainText("Goes next to style/ink.safetensors, which stays.");
        await dialog.locator("button.back").click();
        await row.locator("button", { hasText: /^Update$/ }).click();
        await expect(row.locator("button.delete-old")).toBeVisible(); // Offered, not done.
        expect(fs.readFileSync(ink("ink_v3.safetensors"), "utf8")).toBe("ink lora v3");
        expect(fs.existsSync(ink("ink.safetensors"))).toBe(true);
        await expect(tab).toHaveText("Updates");
        await answerQuestions(page);
        await row.locator("button.delete-old").click();
        await expect(status).toContainText("Deleted style/ink.safetensors.");
        await expect(row).toHaveCount(0);
        await status.locator("button.undo").click();
        await expect(row).toBeVisible();
        expect(fs.existsSync(ink("ink.safetensors"))).toBe(true);
      } finally {
        await request.delete("/modelforge/models/file?kind=loras&file=style%2Fink_v3.safetensors");
        if (!fs.existsSync(ink("ink.safetensors"))) writeFile("models/loras/style/ink.safetensors", MODELS["loras/style/ink.safetensors"].content); // The other tests use it.
      }
    });

    test("Civitai store: a shelf asks again after an error, Back keeps its place, Check now says what it missed", async ({ page }) => {
      const route = (name, answer) => page.route((url) => url.pathname.endsWith(`/modelforge/civitai/${name}`), answer);
      let down = true;
      await route("search", (asked) => (down ? asked.fulfill({ status: 502, body: "Civitai could not be reached: e2e" }) : asked.continue()));
      await route("updates", (asked) => asked.fulfill({ json: { checked: 25, unchecked: 75, newer: [] } }));
      await openPanel(page);
      await page.locator('.dfsb [data-kind="loras"]').click();
      await page.locator(".dfsb .find").click();
      const dialog = page.locator(".dfcv"), popular = dialog.locator(".shelf", { hasText: "Popular this week" }), cards = popular.locator(".cards");
      await dialog.locator('select[title="Base model"]').selectOption("");
      await expect(cards).toContainText("Civitai could not be reached: e2e");
      down = false;
      await popular.locator("button.again").click();
      await expect(popular.locator(".card")).toHaveCount(2);
      // A shelf wider than the window: scrolled sideways, and still so after Back.
      await page.setViewportSize({ width: 560, height: 800 });
      await dialog.locator(".df-size").fill("200");
      await popular.locator(".card .title").last().scrollIntoViewIfNeeded();
      const scrolled = () => cards.evaluate((box) => Math.round(box.scrollLeft));
      await cards.evaluate((box) => { box.scrollLeft = box.scrollWidth; });
      const place = await scrolled();
      expect(place).toBeGreaterThan(0);
      await popular.locator(".card .title").last().click();
      await expect(dialog.locator(".page-head")).toBeVisible();
      await dialog.locator("button.back").click();
      await expect.poll(scrolled).toBe(place);
      await dialog.locator('[data-section="updates"]').click();
      await dialog.locator("button.check").click();
      await expect(dialog.locator(".status")).toContainText("Checked 25 of 100 models: Civitai did not answer for the rest");
    });

    test("Checkpoint Browser puts a checkpoint in Load Checkpoint", async ({ page }) => {
      const [loader] = await addNodes(page, [{ type: "CheckpointLoaderSimple" }]);
      expect(await menuItems(page, loader, "ModelForge.ModelBrowser")).toEqual(["Browse checkpoints"]);
      await clickMenu(page, loader, "ModelForge.ModelBrowser", "checkpoints");
      await expect(page.locator(".dflb .tree")).toContainText("sdxl");
      await page.locator(".dflb .card", { hasText: "other" }).locator("button", { hasText: /^Use$/ }).click();
      await expect.poll(() => widgetValue(page, loader, "ckpt_name")).toMatch(/sdxl[\\/]other\.safetensors/);
      await page.keyboard.press("Escape");
    });

    test("Checkpoint Browser downloads a checkpoint from Civitai, uses and deletes it", async ({ page }) => {
      const folder = `ckpt_${vue ? "vue" : "classic"}`, checkpoints = (...parts) => basePath("models", "checkpoints", ...parts);
      const [loader] = await addNodes(page, [{ type: "CheckpointLoaderSimple" }]);
      await clickMenu(page, loader, "ModelForge.ModelBrowser", "checkpoints");
      await page.locator(".dflb button.find").click();
      const dialog = page.locator(".dfcv");
      await dialog.locator('select[title="Base model"]').selectOption("");
      await expect(dialog.locator("[data-kind].on")).toHaveText("Checkpoints");
      const popular = dialog.locator(".shelf", { hasText: "Popular this week" });
      await expect(popular.locator(".card")).toHaveCount(1); // Civitai's Checkpoints only: no LoRA.
      await dialog.locator("input[list]").fill(folder);
      await popular.locator(".card", { hasText: "Studio XL" }).locator("button", { hasText: "Install" }).click();
      await page.keyboard.press("Escape"); // The download goes on with its window closed, and the browser shows the model when it is done.
      const card = page.locator(".dflb .card", { hasText: "Studio XL - v1" });
      await expect(card).toBeVisible();
      expect(fs.readFileSync(checkpoints(folder, "studio_xl.safetensors"), "utf8")).toBe(DOWNLOADS[601]);
      await card.locator("button", { hasText: /^Use$/ }).click();
      await expect.poll(() => widgetValue(page, loader, "ckpt_name")).toMatch(new RegExp(`${folder}[\\\\/]studio_xl\\.safetensors`));
      await answerQuestions(page);
      await cardMenu(page, card, "Delete");
      await expect(page.locator(".dflb .status")).toContainText(`Deleted ${folder}/studio_xl.safetensors`);
      expect(fs.existsSync(checkpoints(folder))).toBe(false);
      await page.keyboard.press("Escape");
    });

    test("Diffusion Model Browser puts a model in Load Diffusion Model", async ({ page }) => {
      const [loader, both] = await addNodes(page, [{ type: "UNETLoader", widgets: { unet_name: "flux1-dev.safetensors" } }, { type: "DualCLIPLoader", pos: [500, 40] }]);
      expect(await menuItems(page, loader, "ModelForge.ModelBrowser")).toEqual(["Browse diffusion models"]);
      expect(await menuItems(page, both, "ModelForge.ModelBrowser")).toEqual(["Browse text encoders (clip_name1)", "Browse text encoders (clip_name2)"]);
      await clickMenu(page, loader, "ModelForge.ModelBrowser", "diffusion models");
      await expect(page.locator(".dflb h2")).toHaveText("Diffusion models");
      await page.locator(".dflb .card", { hasText: "flux1-schnell" }).locator("button", { hasText: /^Use$/ }).click();
      await expect.poll(() => widgetValue(page, loader, "unet_name")).toMatch(/flux[\\/]flux1-schnell\.safetensors/);
      await page.locator(".dflb button.find").click();
      await expect(page.locator(".dfcv [data-kind].on")).toHaveText("Diffusion models");
      await expect(page.locator(".dfcv .hint")).toContainText("diffusion model alone"); // Civitai has them as Checkpoints.
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
    });

    test("Model browsers find model lists in every form: a function, objects, or no list (Asset API); Text Encoder and VAE Browsers", async ({ page }) => {
      const [checkpoint, diffusion, asset, both, vae] = await addNodes(page, [{ type: "CheckpointLoaderSimple" }, { type: "UNETLoader", pos: [420, 40] },
        { type: "UNETLoader", pos: [820, 40], widgets: { unet_name: "flux1-dev.safetensors" } }, { type: "DualCLIPLoader", pos: [40, 420] }, { type: "VAELoader", pos: [500, 420] }]);
      await page.evaluate(([checkpoint, diffusion, asset]) => {
        const widget = (id, name) => window.app.graph.getNodeById(id).widgets.find((item) => item.name === name);
        const files = widget(checkpoint, "ckpt_name").options.values.slice();
        widget(checkpoint, "ckpt_name").options.values = () => files; // A function, as some extensions set it.
        const models = widget(diffusion, "unet_name").options.values.slice();
        widget(diffusion, "unet_name").options.values = models.map((content) => ({ content })); // Objects.
        widget(asset, "unet_name").options.values = []; // As an Asset API widget: no list to read, only its value (the canvas still needs a list to draw).
      }, [checkpoint, diffusion, asset]);
      expect(await menuItems(page, checkpoint, "ModelForge.ModelBrowser")).toEqual(["Browse checkpoints"]);
      for (const id of [diffusion, asset]) expect(await menuItems(page, id, "ModelForge.ModelBrowser")).toEqual(["Browse diffusion models"]);
      expect(await menuItems(page, vae, "ModelForge.ModelBrowser")).toEqual(["Browse VAEs"]);
      // Text encoders: Use puts one in the widget it was opened for; Civitai has none, so no Find.
      await clickMenu(page, both, "ModelForge.ModelBrowser", "text encoders (clip_name2)");
      await expect(page.locator(".dflb h2")).toHaveText("Text encoders");
      await expect(page.locator(".dflb button.find")).toHaveCount(0);
      await page.locator(".dflb .card", { hasText: "t5xxl_fp16" }).locator("button", { hasText: /^Use$/ }).click();
      await expect.poll(() => widgetValue(page, both, "clip_name2")).toBe("t5xxl_fp16.safetensors");
      expect(await widgetValue(page, both, "clip_name1")).not.toBe("t5xxl_fp16.safetensors");
      await page.keyboard.press("Escape");
    });

    test("LoRA Browser: likes and a newer version on the cards; filter by tag, sort by downloads; versions in Model info", async ({ page, request }) => {
      for (const file of ["style/ink.safetensors", "style/pony_glow.safetensors", "style/flux_film.safetensors"]) await lookUp(request, "loras", file);
      const [loader] = await addNodes(page, [{ type: "LoraLoader" }]);
      await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
      const ink = page.locator(".dflb .card", { hasText: "Ink - v2" });
      await expect(ink.locator(".facts")).toContainText("2.8K likes");
      await expect(ink.locator(".note.newer")).toHaveText("v3 is out");
      await ink.locator(".note.newer").click(); // It asks: the download, or the version's page.
      await expect(page.locator(".df-menu button")).toHaveText(["Download v3 next to it", "See v3 on Civitai"]);
      const opened = page.context().waitForEvent("page");
      await page.locator(".df-menu button", { hasText: "See v3" }).click();
      const civitai = await opened;
      await expect(civitai).toHaveURL(/modelVersionId=199/);
      await civitai.close();
      const glow = page.locator(".dflb .card", { hasText: "Glow - v1" });
      await expect(glow.locator(".facts")).toContainText("40 likes");
      await expect(glow.locator(".note.newer")).toHaveCount(0); // Its only version.
      await expect(page.locator(".dflb .card", { hasText: "Film - v1" }).locator(".facts")).not.toContainText("likes"); // No page on Civitai.
      // A tag, from the list; the search finds tags and creators too.
      await page.locator(".dflb .tag-filter").selectOption("pony");
      expect(await cardTitles(page)).toEqual(["Glow - v1 [Pony]"]);
      await page.locator(".dflb .tag-filter").selectOption("");
      await page.locator(".dflb .top input:not([type])").fill("inkmaker");
      expect(await cardTitles(page)).toEqual(["Ink - v2 [Illustrious]"]);
      await page.locator(".dflb .top input:not([type])").fill("");
      await page.locator(".dflb .top select").last().selectOption("downloads");
      expect((await cardTitles(page)).slice(0, 2)).toEqual(["Ink - v2 [Illustrious]", "Glow - v1 [Pony]"]);
      await page.keyboard.press("Escape");
      await clickMenu(page, loader, "ModelForge.ModelBrowser", "LoRAs");
      await expect(page.locator(".dflb .top select").last()).toHaveValue("downloads"); // Opens where it was closed.
      await page.keyboard.press("Escape");
      // Model info: the tags and counts by the title, the versions (yours marked, the newer one offered).
      await addNodes(page, [{ type: "LoraLoader", pos: [500, 40], widgets: { lora_name: "style/ink.safetensors" } }]);
      const id = await page.evaluate(() => window.app.graph.nodes.at(-1).id);
      await clickMenu(page, id, "ModelForge.ModelInfo", "Model info");
      await expect(page.locator(".dfmi .tags .tag")).toHaveText(["anime", "ink", "lineart"]);
      await expect(page.locator(".dfmi .stat").first()).toHaveText("2.8K");
      await expect(page.locator(".dfmi .mine")).toHaveText("✓ v2");
      await expect(page.locator(".dfmi .version")).toHaveText(["v3"]);
      await expect(page.locator(".dfmi .update button.go")).toHaveText("Update to v3");
      await expect(page.locator(".dfmi")).toContainText("by inkmaker");
      await page.keyboard.press("Escape");
    });

    test("Model info: ‹ › and the small pictures step through the example images, a setting, a prompt or a trigger word copies, the picture opens full size, Refresh asks Civitai again", async ({ page, request }) => {
      await lookUp(request, "loras", "style/ink.safetensors");
      const [lora] = await addNodes(page, [{ type: "LoraLoader", widgets: { lora_name: "style/ink.safetensors" } }]);
      await page.evaluate(() => { // The copies are recorded, not sent to the clipboard (which the browser may refuse).
        window.copied = [];
        navigator.clipboard.writeText = async (text) => { window.copied.push(text); };
      });
      await clickMenu(page, lora, "ModelForge.ModelInfo", "Model info");
      const panel = page.locator(".dfmi");
      await expect(panel.locator(".count")).toHaveText("1 / 2"); // Ink has two example images: the first with how it was made.
      await panel.locator("button.next").click();
      await expect(panel.locator(".count")).toHaveText("2 / 2");
      await expect(panel.locator(".how .muted")).toHaveText("Civitai has no generation data for this image.");
      await panel.locator("button.prev").click();
      await expect(panel.locator(".count")).toHaveText("1 / 2");
      await panel.locator(".thumbs button").nth(1).click();
      await expect(panel.locator(".count")).toHaveText("2 / 2");
      await panel.locator(".thumbs button").nth(0).click();
      await expect(panel.locator(".count")).toHaveText("1 / 2");
      await panel.locator(".chip", { hasText: "Seed" }).click();
      await panel.locator(".prompt").first().click();
      const word = await panel.locator(".words button").first().textContent();
      await panel.locator(".words button").first().click();
      expect(await page.evaluate(() => window.copied)).toEqual(["3032258275", "Ink test prompt, 1girl", word]);
      const opened = page.context().waitForEvent("page");
      await panel.locator(".stage img").click(); // The first click on a picture that is not blurred opens it full size.
      const full = await opened;
      await expect(full).toHaveURL(/\/700\.png/);
      await full.close();
      const refreshed = page.waitForRequest((sent) => sent.url().includes("/modelforge/model-info") && sent.url().includes("refresh=1"));
      await panel.locator("button", { hasText: "Refresh from Civitai" }).click();
      await refreshed;
      await expect(panel.locator(".count")).toHaveText("1 / 2"); // Drawn again from Civitai's answer.
      await page.keyboard.press("Escape");
      await expect(panel).toHaveCount(0);
    });

    test("Model info: the creator's description, and Update puts the newer version next to the file", async ({ page, request }) => {
      const loras = (...parts) => basePath("models", "loras", ...parts);
      expect((await lookUp(request, "loras", "style/ink.safetensors")).ok()).toBe(true);
      try {
        const [lora] = await addNodes(page, [{ type: "LoraLoader", widgets: { lora_name: "style/ink.safetensors" } }]);
        const panel = page.locator(".dfmi"), here = /^v3 is here too: style[\\/]ink_v3\.safetensors$/;
        await clickMenu(page, lora, "ModelForge.ModelInfo", "Model info");
        await expect(panel.locator(".about .text")).toHaveText(["Bold ink lines.", "Softer edges."]); // Text only: what a script of the page would do isn't done.
        await panel.locator("button", { hasText: "Update to v3" }).click();
        await expect(panel.locator(".update")).toHaveText(here);
        expect(fs.readFileSync(loras("style", "ink_v3.safetensors"), "utf8")).toBe("ink lora v3");
        expect(fs.existsSync(loras("style", "ink.safetensors"))).toBe(true); // Yours stays, and the node keeps it.
        expect(await widgetValue(page, lora, "lora_name")).toMatch(/style[\\/]ink\.safetensors/);
        await page.keyboard.press("Escape");
        await clickMenu(page, lora, "ModelForge.ModelInfo", "Model info"); // Opened again: not offered twice.
        await expect(panel.locator(".update")).toHaveText(here);
        await page.keyboard.press("Escape");
      } finally {
        await request.delete("/modelforge/models/file?kind=loras&file=style%2Fink_v3.safetensors");
      }
    });

    test("Model info: Use these settings puts an example image's prompts and settings into the workflow", async ({ page, request }) => {
      await lookUp(request, "loras", "style/ink.safetensors");
      const [lora, encode, negative, sampler, latent] = await addNodes(page, [
        { type: "LoraLoader", widgets: { lora_name: "style/ink.safetensors" } },
        { type: "CLIPTextEncode", pos: [420, 40] },
        { type: "CLIPTextEncode", pos: [420, 260] },
        { type: "KSampler", pos: [840, 40], widgets: { sampler_name: "euler", scheduler: "simple" } },
        { type: "EmptyLatentImage", pos: [420, 480] },
      ]);
      await connect(page, encode, 0, sampler, "positive");
      await connect(page, negative, 0, sampler, "negative");
      await clickMenu(page, lora, "ModelForge.ModelInfo", "Model info");
      const how = page.locator(".dfmi .how");
      await how.locator("button.use").click();
      await expect(how.locator(".applied")).toContainText("positive prompt in");
      expect(await widgetValue(page, encode, "text")).toBe("Ink test prompt, 1girl");
      expect(await widgetValue(page, negative, "text")).toBe("lowres");
      expect(await Promise.all(["seed", "steps", "cfg", "sampler_name", "scheduler"].map((name) => widgetValue(page, sampler, name))))
        .toEqual([3032258275, 30, 4, "euler_ancestral", "simple"]); // Euler a; no schedule given: the scheduler stays.
      await page.keyboard.press("Escape");
      // The name mapping: A1111 names with their schedule, ComfyUI's own names as they are.
      const mapped = await page.evaluate(async () => {
        const { comfySampler, settingsOf } = await import("/extensions/ModelForge/apply_settings.js");
        return [comfySampler("DPM++ 2M Karras"), comfySampler("DPM++ 2M", "Karras"), comfySampler("dpmpp_2m_sde", "exponential"), comfySampler("Euler a", "Automatic"),
          settingsOf({ Size: "832x1216", steps: "28", cfgScale: 5.5, seed: -1 })];
      });
      expect(mapped).toEqual([{ sampler_name: "dpmpp_2m", scheduler: "karras" }, { sampler_name: "dpmpp_2m", scheduler: "karras" },
        { sampler_name: "dpmpp_2m_sde", scheduler: "exponential" }, { sampler_name: "euler_ancestral", scheduler: null }, { width: 832, height: 1216, steps: 28, cfg: 5.5 }]);
      expect(latent).toBeTruthy();
    });

    // The sidebar panel. The graph's nodes are put to the right of it.
    const openPanel = async (page) => {
      await page.getByRole("button", { name: /^ModelForge: your model files/ }).first().click();
      await expect(page.locator(".dfsb .card").first()).toBeVisible();
    };
    const select = (page, ids) => page.evaluate((ids) => window.app.canvas.selectItems(ids.map((id) => window.app.graph.getNodeById(id))), ids);

    test("Sidebar panel: finds a model and puts it in the selected node", async ({ page }) => {
      const [loader, clip] = await addNodes(page, [{ type: "LoraLoader", pos: [650, 120] }, { type: "DualCLIPLoader", pos: [650, 420] }]);
      const before = await widgetValue(page, loader, "lora_name");
      await openPanel(page);
      await page.locator(".dfsb .search").fill("ink");
      const ink = page.locator('.dfsb .card[data-file$="ink.safetensors"]');
      await expect(page.locator(".dfsb .card")).toHaveCount(1);
      await select(page, []);
      await ink.locator(".title").click(); // Nothing selected: nothing changes, and it says why.
      await expect(page.locator(".dfsb .status")).toContainText("Select a node with a list of LoRAs first");
      expect(await widgetValue(page, loader, "lora_name")).toBe(before);
      await select(page, [loader]);
      await ink.locator(".title").click();
      await expect.poll(() => widgetValue(page, loader, "lora_name")).toMatch(/style[\\/]ink\.safetensors/);
      await expect(page.locator(".dfsb .status")).toContainText("ink is now in");
      await page.locator(".dfsb .search").fill("");
      // Another kind; a node with two lists asks which.
      await page.locator('.dfsb .tabs button[data-kind="text_encoders"]').click();
      const t5 = page.locator('.dfsb .card[data-file="t5xxl_fp16.safetensors"]');
      await expect(page.locator(".dfsb .card")).toHaveCount(2);
      await t5.locator(".title").click();
      await expect(page.locator(".dfsb .status")).toContainText("has no list of text encoders");
      await select(page, [clip]);
      await t5.locator(".title").click();
      await page.locator(".df-menu button", { hasText: "clip_name2" }).click();
      await expect.poll(() => widgetValue(page, clip, "clip_name2")).toBe("t5xxl_fp16.safetensors");
      // The whole browser, for the selected node.
      await page.locator(".dfsb .expand").click();
      await expect(page.locator(".dflb h2")).toHaveText("Text encoders");
      await expect(page.locator(".dflb .card button.use")).toHaveCount(2);
      await page.keyboard.press("Escape");
      // Closed and opened again: where it was.
      await page.getByRole("button", { name: /^ModelForge: your model files/ }).first().click();
      await expect(page.locator(".dfsb")).toHaveCount(0);
      await openPanel(page);
      await expect(page.locator('.dfsb .tabs button[data-kind="text_encoders"]')).toHaveClass(/on/);
    });

    test("Sidebar panel: a card's line compares it with its copy or asks Civitai, and ⋯ opens its menu", async ({ page, request }) => {
      const top = `twins_${vue ? "vue" : "classic"}`;
      for (const [name, text] of [["a", `same ${top}`], ["b", `same ${top}`], ["c", `other ${top}`]]) writeFile(`models/loras/${top}/${name}.safetensors`, text);
      try {
        for (const name of ["a", "b"]) expect((await lookUp(request, "loras", `${top}/${name}.safetensors`)).ok()).toBe(true); // Hashed (not on Civitai).
        await openPanel(page);
        await page.locator('.dfsb [data-kind="loras"]').click();
        await page.locator(".dfsb .search").fill(top);
        const card = (name) => page.locator(`.dfsb .card[data-file="${top}/${name}.safetensors"]`);
        await expect(card("a").locator(".note")).toHaveText(["Same file as b"]);
        await card("a").locator(".note.dupe").click();
        await expect(page.locator(".dfcmp .same")).toContainText("The same file");
        await page.keyboard.press("Escape");
        await expect(page.locator(".dfcmp")).toHaveCount(0);
        await card("c").locator(".note.fresh").click();
        await expect(page.locator(".dfsb .status")).toContainText("c: not on Civitai.");
        await expect(card("c").locator(".note")).toHaveCount(0);
        await cardMenu(page, card("c"), "Move…");
        await expect(page.locator(".dfmv .item.here")).toHaveAttribute("data-folder", top);
        await page.locator(".dfmv .close").click();
        await expect(page.locator(".dfmv")).toHaveCount(0);
      } finally {
        fs.rmSync(basePath("models", "loras", top), { recursive: true, force: true });
      }
    });

    test("Sidebar panel: the slider sets the size of the cards, which stays; a double-click brings the usual one back", async ({ page }) => {
      await openPanel(page);
      const slider = page.locator(".dfsb .df-size"), columns = () => page.locator(".dfsb .grid").evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length);
      const usual = await columns();
      await slider.fill("300");
      await expect.poll(columns).toBeLessThan(usual);
      await page.getByRole("button", { name: /^ModelForge: your model files/ }).first().click();
      await expect(page.locator(".dfsb")).toHaveCount(0);
      await openComfy(page, { vue });
      await openPanel(page);
      await expect(slider).toHaveValue("300");
      await expect.poll(columns).toBeLessThan(usual);
      await slider.dblclick();
      await expect(slider).toHaveValue("100");
      await expect.poll(columns).toBe(usual);
    });

    test("Sidebar panel: opens where it was scrolled to also after a reload, says when the files can't be listed, and has its place for itself", async ({ page }) => {
      const top = `scroll_${vue ? "vue" : "classic"}`, grid = page.locator(".dfsb .grid");
      const tab = (name) => page.getByRole("button", { name }).first().click();
      for (let index = 0; index < 16; index++) writeFile(`models/loras/${top}/${index}.safetensors`, `${index}`);
      try {
        await openPanel(page);
        await page.locator('.dfsb [data-kind="loras"]').click();
        await expect(page.locator(`.dfsb .card[data-file^="${top}"]`)).toHaveCount(16);
        await grid.evaluate((box) => { box.scrollTop = 300; });
        await drawn(page);
        await tab(/^ModelForge: your model files/);
        await expect(page.locator(".dfsb")).toHaveCount(0);
        await openComfy(page, { vue });
        let down = true;
        await page.route((url) => url.pathname.endsWith("/modelforge/model-browser"), (asked) => (down ? asked.fulfill({ status: 500, body: "e2e" }) : asked.continue()));
        await tab(/^ModelForge: your model files/);
        await expect(grid).toHaveText("The files could not be listed: the round arrow above tries again.");
        down = false;
        await page.locator(".dfsb .reload").click();
        await expect.poll(() => grid.evaluate((box) => Math.round(box.scrollTop))).toBe(300);
        // Another pack's tab: ComfyUI gives both the same box.
        await page.evaluate(() => window.app.extensionManager.registerSidebarTab({ id: "e2e-other", icon: "pi pi-star", title: "Other", tooltip: "Other e2e tab", type: "custom",
          render: (box) => { const text = document.createElement("div"); text.id = "e2e-other"; box.append(text); } }));
        await tab(/^Other e2e tab/);
        await expect(page.locator("#e2e-other")).toHaveCount(1);
        await tab(/^ModelForge: your model files/);
        await expect(page.locator(".dfsb")).toBeVisible();
        await expect(page.locator("#e2e-other")).toHaveCount(0);
      } finally {
        fs.rmSync(basePath("models", "loras", top), { recursive: true, force: true });
      }
    });

    test("Model browser and Civitai store: the slider sets the size of the cards, each window keeps its own", async ({ page }) => {
      const cardWidth = (selector) => page.locator(selector).first().evaluate((card) => card.offsetWidth);
      await openPanel(page);
      const [panel, browser, store] = [".dfsb", ".dflb", ".dfcv"].map((name) => page.locator(`${name} .df-size`));
      await page.locator(".dfsb .expand").click();
      await expect(page.locator(".dflb .card").first()).toBeVisible();
      const inBrowser = await cardWidth(".dflb .card");
      await browser.fill("200");
      await expect.poll(() => cardWidth(".dflb .card")).toBeGreaterThan(inBrowser * 1.4);
      await page.locator(".dflb button.close").click();
      await page.locator(".dfsb .find").click();
      await expect(store).toHaveValue("100"); // The browser's size isn't the store's.
      await page.locator('.dfcv [data-section="mine"]').click();
      const inStore = await cardWidth(".dfcv .grid .card");
      await store.fill("200");
      await expect.poll(() => cardWidth(".dfcv .grid .card")).toBeGreaterThan(inStore * 1.4);
      await page.locator('.dfcv [data-section="updates"]').click();
      await expect(store).toBeHidden(); // No cards there.
      await page.locator(".dfcv .close").click();
      await expect(panel).toHaveValue("100");
      await page.locator(".dfsb .expand").click();
      await expect(browser).toHaveValue("200");
    });

    test("Sidebar panel: a card dropped on a loader goes into it, on the empty canvas into a new one", async ({ page }) => {
      const [loader] = await addNodes(page, [{ type: "VAELoader", pos: [650, 120] }, { type: "LoraLoader", pos: [650, 420] }]).then((ids) => [ids[1]]);
      await openPanel(page);
      const canvas = page.locator("#graph-canvas"), glow = page.locator('.dfsb .card[data-file$="pony_glow.safetensors"]');
      const settle = () => page.evaluate(() => { window.app.canvas.emitBeforeChange(); window.app.canvas.emitAfterChange(); }); // ComfyUI's Undo knows the graph as it is.
      await settle();
      const before = await widgetValue(page, loader, "lora_name");
      const drop = (x, y) => (vue && y !== 640 ? glow.dragTo(page.locator(`[data-node-id="${loader}"]`)) : glow.dragTo(canvas, { targetPosition: { x, y } }));
      await drop(700, 440);
      await expect.poll(() => widgetValue(page, loader, "lora_name")).toMatch(/pony_glow\.safetensors/);
      await page.evaluate(() => window.app.extensionManager.command.execute("Comfy.Undo"));
      await expect.poll(() => widgetValue(page, loader, "lora_name")).toBe(before);
      await drop(1050, 640);
      const loaders = () => page.evaluate(() => window.app.graph.nodes.filter((node) => node.type === "LoraLoader").map((node) => ({ x: Math.round(node.pos[0]), file: node.widgets[0].value })));
      await expect.poll(async () => (await loaders()).length).toBe(2);
      const made = (await loaders()).at(-1);
      expect(made.file).toMatch(/pony_glow\.safetensors/);
      expect(Math.abs(made.x - 1050)).toBeLessThan(20);
    });

    test("Sidebar panel: the star, rename and delete with ↶ Undo", async ({ page }) => {
      const name = `panel_${vue ? "vue" : "classic"}`, lora = (file) => basePath("models", "loras", `${file}.safetensors`);
      writeFile(`models/loras/${name}.safetensors`, name);
      try {
        const [loader] = await addNodes(page, [{ type: "LoraLoader", pos: [650, 120], widgets: { lora_name: `${name}.safetensors` } }]);
        await openPanel(page);
        await page.locator(".dfsb .search").fill(name);
        const card = (file) => page.locator(`.dfsb .card[data-file="${file}.safetensors"]`), status = page.locator(".dfsb .status");
        await card(name).locator(".fav").click();
        await expect(card(name).locator(".fav")).toHaveClass(/\bon\b/);
        await page.locator(".dfsb button.favorites").click();
        await expect(page.locator(".dfsb .card")).toHaveCount(1);
        await page.locator(".dfsb button.favorites").click();
        await answerQuestions(page, ({ prompt }) => (prompt ? `${name}_new` : true));
        const pick = async (file, item) => {
          await card(file).locator(".title").click({ button: "right" });
          await page.locator(".df-menu button", { hasText: item }).click();
        };
        await pick(name, "Rename");
        await expect(card(`${name}_new`)).toBeVisible();
        await expect.poll(() => widgetValue(page, loader, "lora_name")).toBe(`${name}_new.safetensors`); // The loader follows it.
        await pick(`${name}_new`, "Delete");
        await expect(status).toContainText(`Deleted ${name}_new.safetensors.`);
        expect(fs.existsSync(lora(`${name}_new`))).toBe(false);
        await status.locator("button.undo").click();
        await expect(card(`${name}_new`)).toBeVisible();
        expect(fs.existsSync(lora(`${name}_new`))).toBe(true);
      } finally {
        for (const file of [name, `${name}_new`]) fs.rmSync(lora(file), { force: true });
      }
    });
  });
}
