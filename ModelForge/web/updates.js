import { app } from "../../scripts/app.js";
import { background } from "./dom.js";
import { request, toast } from "./comfy.js";

// When ComfyUI's page opens: the server asks Civitai again about the models already looked up (model_manager.check_updates; pages asked in the last
// 12 hours are left alone), so a newer version shows when a model browser or Model info is opened, and a message names the models that got a newer version.
const SETTING = "ModelForge.CheckUpdates";
export function updatesText(newer) {
  const named = newer.slice(0, 3).map(({ file, version }) => `${file.split(/[\\/]/).pop().replace(/\.[^.]+$/, "")} (${version})`).join(", ");
  const more = newer.length > 3 ? ` and ${newer.length - 3} more` : "";
  return `${newer.length} of your models ${newer.length === 1 ? "has" : "have"} a newer version on Civitai: ${named}${more}. Updates in the Civitai store and in the model browsers shows them.`;
}
let running = null;
export const updatesRunning = () => running; // The check while it runs (its answer), else null.
async function checkUpdates() {
  try {
    const answer = await request("/modelforge/civitai/updates", { method: "POST", body: "{}", timeoutMs: null }); // ComfyUI gives up on an answer after a minute otherwise.
    if (answer.newer.length) toast("info", "Model updates", updatesText(answer.newer), 15000);
    return answer;
  } finally {
    running = null;
  }
}

app.registerExtension({
  name: "ModelForge.Updates",
  settings: [{
    id: SETTING,
    category: ["ModelForge", "Browsers", "Updates"],
    name: "Ask Civitai for newer versions of your models when ComfyUI opens",
    tooltip: "The models already looked up, at most every 12 hours: their ids go to Civitai. Updates in the model browsers is then current.",
    type: "boolean",
    defaultValue: true,
  }],
  setup() {
    if (app.extensionManager?.setting?.get?.(SETTING) === false) return;
    running = checkUpdates();
    background(running);
  },
});
