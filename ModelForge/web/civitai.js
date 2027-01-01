import { app } from "../../scripts/app.js";
import { background } from "./dom.js";
import { request } from "./comfy.js";

// The downloads from Civitai (model_manager.py does them: checked against Civitai's sha256, saved with the Civitai data and a preview).
// The server's downloads go on with the store closed, so they are watched here and not in its window: while one runs the server is asked every
// 700 ms, and one that finishes is told to the watchers (the store, the open model browser, the sidebar panel) and put in the nodes' lists.
const watchers = new Set(); // watcher(jobs, finished)
let running = new Set(), polls = 0, timer = null; // running: the ids of the downloads seen running.
export function watchDownloads(watcher) {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
}
export async function pollDownloads() {
  const poll = ++polls;
  clearTimeout(timer);
  let jobs = null;
  try { jobs = (await request("/modelforge/civitai/downloads")).jobs; } catch { /* Asked again below. */ }
  if (poll !== polls) return; // Asked again meanwhile: that answer is newer.
  if (jobs) {
    const finished = jobs.filter((job) => job.status === "done" && running.has(job.id));
    running = new Set(jobs.filter((job) => job.status === "downloading").map((job) => job.id));
    for (const watcher of watchers) watcher(jobs, finished);
    if (finished.length) background(app.refreshComboInNodes?.()); // The lists of the loader nodes get the new file.
  }
  if (running.size) timer = setTimeout(() => background(pollDownloads()), 700);
}
// Starts one; the watchers hear of it and of its end.
export async function startDownload(kind, version, folder) {
  const job = await request("/modelforge/civitai/download", { method: "POST", body: JSON.stringify({ kind, version_id: version, folder }) });
  running.add(job.id); // Told as finished also when it is done before the first answer.
  background(pollDownloads());
  return job;
}
// Stops a running one, or takes a finished one off the list.
export async function stopDownload(job) {
  try {
    await request(`/modelforge/civitai/downloads?id=${job.id}`, { method: "DELETE" });
  } finally {
    await pollDownloads(); // Also when the server no longer knows it (ComfyUI restarted): then it goes from the list.
  }
}
