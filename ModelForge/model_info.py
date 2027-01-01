import hashlib
import json
import logging
import os
import re
import threading
import time
import aiohttp
import folder_paths
from aiohttp import web
from .files import trash_possible
from .html_text import html_text
from .http_read import read_text
from .routes import get_routes, in_thread, json_body
# Model info for the "Model info" dialog of the frontend (web/model_info.js), like rgthree's LoRA info but for every model kind: the file's sha256,
# what Civitai knows about it (looked up by that hash), and the user's own notes. Everything is kept in the ComfyUI user folder, one JSON per file,
# so model folders stay untouched; the hash is only computed again when the file's size or date changes.
KINDS = ("checkpoints", "diffusion_models", "loras", "vae", "text_encoders", "embeddings")
INFO_FOLDER = os.path.join(folder_paths.get_user_directory(), "DiceForge", "model_info")
CIVITAI_BY_HASH = os.environ.get("MODELFORGE_CIVITAI_URL", "https://civitai.com/api/v1/model-versions/by-hash/{}") # Another server for tests (e2e/server.js).
CIVITAI_MODEL = os.environ.get("MODELFORGE_CIVITAI_API", "https://civitai.com/api/v1").rstrip("/") + "/models/{}" # The model page: tags, stats, versions.
USER_FIELDS = ("name", "trigger_words", "settings", "notes")
def info_file(kind, name):
    root = os.path.abspath(os.path.join(INFO_FOLDER, kind))
    path = os.path.abspath(os.path.join(root, name.replace("\\", "/") + ".json"))
    if not path.startswith(root + os.sep):
        raise web.HTTPBadRequest(text="Model info: invalid file name.")
    return path
def load_info(kind, name):
    with open(info_file(kind, name), encoding="utf-8") as file:
        return clean_info(json.load(file))
def read_info(kind, name):
    try:
        with INFO_CHANGES: # Windows can't put a new file in place of one that is being read.
            return load_info(kind, name)
    except (OSError, ValueError):
        return {}
# Model info as the browser and the dialog read it, whatever the file holds (edited by hand, or damaged): user fields are text, Civitai's
# trigger words a list of text and its images a list of objects. Damaged parts are left out; the rest is kept.
def clean_info(info):
    if not isinstance(info, dict):
        return {}
    info = dict(info)
    user = info.get("user")
    info["user"] = {key: str(value) for key, value in user.items() if key in USER_FIELDS and isinstance(value, (str, int, float)) and not isinstance(value, bool)} \
        if isinstance(user, dict) else {}
    civitai = info.pop("civitai", None)
    if isinstance(civitai, dict):
        civitai = dict(civitai)
        words, images = civitai.get("trigger_words"), civitai.get("images")
        civitai["trigger_words"] = [str(word) for word in words if isinstance(word, (str, int, float)) and not isinstance(word, bool)] if isinstance(words, list) else []
        civitai["images"] = [{**image, "meta": image_meta(image.get("meta"))} for image in images if isinstance(image, dict)] if isinstance(images, list) else []
        if "versions" in civitai:
            civitai["versions"] = [version for version in listed(civitai["versions"]) if isinstance(version, dict)]
        for key in ("model_name", "version_name", "type", "base_model", "url", "error", "description", "version_notes"):
            if civitai.get(key) is not None and not isinstance(civitai[key], str):
                civitai[key] = str(civitai[key])
        info["civitai"] = civitai
    return info
def write_info(kind, name, info):
    path = info_file(kind, name)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".part", "w", encoding="utf-8") as file: # Whole before it takes the old one's place: a write cut short loses nothing.
        json.dump(info, file, ensure_ascii=False, indent=1)
    os.replace(path + ".part", path)
def sha256_of(path):
    digest = hashlib.sha256()
    with open(path, "rb") as file:
        for chunk in iter(lambda: file.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()
# What the dialog shows from Civitai's answer for a model version: names, base model, trigger words, link and example images (with their NSFW level).
def civitai_summary(data):
    model = data.get("model") or {}
    return {
        "found": True,
        "model_id": data.get("modelId"),
        "version_id": data.get("id"),
        "model_name": model.get("name"),
        "version_name": data.get("name"),
        "type": model.get("type"),
        "base_model": data.get("baseModel"),
        "trigger_words": data.get("trainedWords") or [],
        "version_notes": html_text(data.get("description")), # What's new in it, whole.
        "url": f"https://civitai.com/models/{data.get('modelId')}?modelVersionId={data.get('id')}",
        "images": [{**{key: image.get(key) for key in ("type", "width", "height", "nsfwLevel", "hasMeta")}, "url": thumbnail(image.get("url") or ""), "full": image.get("url"),
                    "page": image_page(image.get("url") or ""), "meta": image_meta(image.get("meta"))} for image in (data.get("images") or [])[:12] if isinstance(image, dict)],
    }
# What the model's page on Civitai adds (GET /models/{id}): what its creator wrote about it (HTML from anyone: kept as plain text), its tags, its
# counts (likes, downloads, tips, comments), its creator and its versions, newest first, with when they came out; the versions show whether a newer
# one than yours is out. Bookmarks, generations and the Buzz amount of the page aren't in Civitai's public API.
def number(value):
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else 0
def listed(value):
    return value if isinstance(value, list) else []
def published(version):
    return str(version.get("publishedAt") or version.get("createdAt") or "")[:40]
NOTES_KEPT = 200 # Letters of what is new in a version: the Updates tab shows two lines.
def civitai_details(data):
    if not isinstance(data, dict):
        return {}
    stats = data.get("stats") if isinstance(data.get("stats"), dict) else {}
    creator = data.get("creator") if isinstance(data.get("creator"), dict) else {}
    versions = [version for version in listed(data.get("modelVersions")) if isinstance(version, dict) and isinstance(version.get("id"), int)]
    return {
        "description": html_text(data.get("description")),
        "tags": [str(tag).strip()[:40] for tag in listed(data.get("tags")) if isinstance(tag, (str, int)) and str(tag).strip()][:20],
        "stats": {"likes": number(stats.get("thumbsUpCount")), "downloads": number(stats.get("downloadCount")), "tips": number(stats.get("tippedAmountCount")),
                  "comments": number(stats.get("commentCount"))},
        "creator": str(creator.get("username") or "")[:60],
        "versions": [{"id": version["id"], "name": str(version.get("name") or "")[:60], "base_model": str(version.get("baseModel") or "")[:40],
                      "published": published(version), "downloads": number((version.get("stats") or {}).get("downloadCount") if isinstance(version.get("stats"), dict) else 0),
                      "notes": " ".join(html_text(version.get("description")).split())[:NOTES_KEPT]}
                     for version in versions[:30]],
        "updated": max((published(version) for version in versions), default=""),
    }
async def civitai_model_details(session, model_id):
    if not isinstance(model_id, int) or isinstance(model_id, bool):
        return {}
    try:
        async with session.get(CIVITAI_MODEL.format(model_id)) as response:
            if response.status == 404: # The model's page is gone (deleted, or hidden): nothing to add, and no need to ask again.
                return {"details_checked": time.time()}
            response.raise_for_status()
            return {**civitai_details(json.loads(await read_text(response))), "details_checked": time.time()}
    except Exception as error: # The version is known all the same; the details are asked again on the next lookup.
        logging.warning(f"[ModelForge] Model info: Civitai model details failed: {error}")
        return {}
# How an example image was made, from Civitai's meta of it (the generation data of A1111, Forge, ComfyUI or Civitai's own generator): the prompts and
# the settings the dialog shows over the image, as text and numbers only.
META_KEYS = ("prompt", "negativePrompt", "seed", "steps", "cfgScale", "sampler", "Schedule type", "scheduler", "Model", "Size", "Clip skip", "Denoising strength", "VAE")
def image_meta(meta):
    if not isinstance(meta, dict):
        return {}
    return {key: str(meta[key])[:5000] if isinstance(meta[key], str) else meta[key] for key in META_KEYS
            if isinstance(meta.get(key), (str, int, float)) and not isinstance(meta.get(key), bool) and str(meta[key]).strip()}
# The image's page on Civitai: its id is the file name of its url (.../original=true/64739376.jpeg).
def image_page(url):
    match = re.search(r"/(\d+)\.\w+$", url)
    return f"https://civitai.com/images/{match.group(1)}" if match else None
# Civitai serves resized copies: 450 px wide instead of the original (often 2 MB and more) for the dialog's previews.
def thumbnail(url):
    return url.replace("/original=true/", "/width=450/")
async def civitai_lookup(sha256):
    try:
        timeout = aiohttp.ClientTimeout(total=30)
        async with aiohttp.ClientSession(timeout=timeout, trust_env=True) as session: # trust_env: use the system's proxy settings.
            async with session.get(CIVITAI_BY_HASH.format(sha256)) as response:
                if response.status == 404:
                    return {"found": False, "checked": time.time()}
                response.raise_for_status()
                summary = civitai_summary(json.loads(await read_text(response)))
            return {**summary, **await civitai_model_details(session, summary["model_id"]), "checked": time.time()}
    except Exception as error: # Offline, a timeout, or Civitai answering something else than JSON: logged, and kept as the answer.
        reason = str(error) or type(error).__name__ # A timeout has no text, and an empty error would read as "not on Civitai".
        logging.warning(f"[ModelForge] Model info: Civitai lookup failed: {reason}")
        return {"found": False, "error": reason, "checked": time.time()}
# The model file and what is known about it; a new or changed file starts over (its hash and Civitai data), yours stays.
# A model file by a name from a request. ComfyUI's lookup raises on a name it can't join to a folder (an absolute path on another drive, a UNC
# path, a Windows device name like con): such a name is no model file.
def model_path(kind, name):
    try:
        return folder_paths.get_full_path(kind, name)
    except (ValueError, TypeError):
        return None
# Windows device names (con, nul, com1...), with any extension: a file by that name is the device itself, not a file.
WINDOWS_DEVICE = re.compile(r"(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\..*)?", re.IGNORECASE | re.DOTALL)
# Whether what an info file says is about the file as it is now (looked up since its last change).
def fresh(info, stat):
    return info.get("size") == stat.st_size and info.get("mtime") == stat.st_mtime
def stored_info(kind, name):
    if kind not in KINDS:
        raise web.HTTPBadRequest(text=f"Model info: unknown kind {kind}.")
    path = model_path(kind, name)
    if not path:
        raise web.HTTPNotFound(text=f"Model info: {name} is not in the {kind} folders.")
    stat = os.stat(path)
    info = read_info(kind, name)
    if not fresh(info, stat):
        info = {"user": info.get("user", {}), "favorite": info.get("favorite") is True, "size": stat.st_size, "mtime": stat.st_mtime}
    return path, info
# Civitai asked again: what to keep, and why nothing was updated (or None). Offline, or a file Civitai took down, keeps what was known.
def kept_civitai(old, new):
    if not old.get("found"):
        return new, None
    if not new.get("found"):
        return old, f"Civitai could not be reached: {new['error']}" if new.get("error") else "Civitai no longer lists this file."
    if old.get("model_id") == new.get("model_id") and not new.get("details_checked"): # The model's page failed this time.
        details = {key: old[key] for key in ("description", "tags", "stats", "creator", "versions", "updated", "details_checked") if key in old}
        return {**details, **new}, None
    return new, None
async def model_info(kind, name, refresh=False):
    path, info = await in_thread(stored_info, kind, name)
    if not info.get("sha256"):
        started = time.time()
        info["sha256"] = await in_thread(sha256_of, path) # Big files take a while.
        logging.info(f"[ModelForge] Model info: sha256 of {name} in {time.time() - started:.1f}s")
    civitai = info.get("civitai") or {}
    failed = None
    if refresh or not civitai or civitai.get("error"):
        info["civitai"], failed = kept_civitai(civitai, await civitai_lookup(info["sha256"]))
    elif civitai.get("found") and not civitai.get("details_checked"): # The model's details (tags, stats) failed last time: only those again.
        async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=30), trust_env=True) as session:
            info["civitai"] = {**civitai, **await civitai_model_details(session, civitai.get("model_id"))}
    info = await in_thread(store_lookup, kind, name, info)
    return {"kind": kind, "file": name, **info, "newer": newer_version(info.get("civitai") or {}), **({"not_refreshed": failed} if failed else {})}
def local_preview_of(kind, name):
    path = model_path(kind, name) if kind in KINDS else None
    return path and local_preview(path, set(os.listdir(os.path.dirname(path))))
# The changes to an info file go one at a time (the routes run in threads, two at once can change the same file), and a lookup, which takes
# seconds, keeps what was saved meanwhile: the favorite and your fields as the file has them now.
INFO_CHANGES = threading.Lock()
# Every change of an info file: read, changed and written as one step. A change sets only the fields it owns (a lookup its hash and Civitai data, a
# download's preview its level, you the star and your notes), so none undoes another made meanwhile. A file that is there but can't be read is left
# as it is: writing over it would lose your notes. A model renamed or deleted meanwhile gets nothing written under its old name.
def change_info(kind, name, change):
    with INFO_CHANGES:
        if not model_path(kind, name):
            raise web.HTTPNotFound(text="Model info: unknown model.")
        try:
            info = load_info(kind, name)
        except FileNotFoundError:
            info = {}
        except (OSError, ValueError) as error:
            raise web.HTTPConflict(text=f"Model info: nothing saved, {info_file(kind, name)} can't be read ({error}). Repair or delete it.") from None
        change(info)
        write_info(kind, name, info)
    return info
LOOKUP_FIELDS = ("size", "mtime", "sha256", "civitai")
def store_lookup(kind, name, info):
    try:
        return change_info(kind, name, lambda now: now.update({key: info[key] for key in LOOKUP_FIELDS if key in info}))
    except web.HTTPNotFound: # Renamed or deleted while Civitai was asked: the file under its new name is looked up anew.
        return info
    except web.HTTPConflict as error: # Its info file can't be read, so nothing is saved: shown all the same, with the reason.
        return {**info, "not_refreshed": error.text}
# A model's own fields saved into its info file (the favorite flag, your notes): its name checked against the model folders first.
def update_info(kind, name, change):
    if kind not in KINDS or not isinstance(name, str) or not name or not model_path(kind, name):
        raise web.HTTPNotFound(text="Model info: unknown model.")
    change_info(kind, name, change)
# Model browser (web/model_browser.js): every file of a model kind with what is already known about it, without hashing anything; the dialog looks
# files up one by one with /modelforge/model-info. A local preview next to the file (name.preview.png, name.png... as Civitai Helper and LoRA Manager
# save them) is shown first, else the first Civitai image.
PREVIEW_ENDINGS = (".preview.png", ".preview.jpg", ".preview.jpeg", ".preview.webp", ".png", ".jpg", ".jpeg", ".webp")
def local_preview(path, folder_files):
    base = os.path.splitext(path)[0]
    return next((base + ending for ending in PREVIEW_ENDINGS if os.path.basename(base + ending) in folder_files), None)
# The NSFW level of a preview a download saved (model_manager.keep_preview), which is blurred like Civitai's; None for one of yours, also when it
# took the place of the saved one.
def preview_level(info, preview):
    saved = info.get("preview")
    if not preview or not isinstance(saved, dict) or os.path.getsize(preview) != saved.get("size"):
        return None
    return saved.get("nsfwLevel")
def browser_entry(kind, name, path, folder_files):
    stat = os.stat(path)
    info = read_info(kind, name)
    current = fresh(info, stat)
    civitai = (info.get("civitai") or {}) if current else {}
    user = info.get("user") or {}
    preview = local_preview(path, folder_files)
    return {
        "file": name,
        "sha256": (info.get("sha256") or "") if current else "", # Known once looked up: the browsers find duplicates by it.
        "favorite": info.get("favorite") is True, # The star in the browsers: kept whatever the file's state, like your notes.
        "size": stat.st_size,
        "mtime": stat.st_mtime,
        "preview": preview is not None,
        "preview_level": preview_level(info, preview),
        "checked": bool(civitai.get("checked")) and not civitai.get("error"),
        "base_model": (own_version(civitai) or {}).get("base_model") or civitai.get("base_model") or "", # The page's is the current one.
        "trigger_words": [word.strip() for word in (user.get("trigger_words") or "").split(",") if word.strip()] or civitai.get("trigger_words") or [],
        "settings": (user.get("settings") or "").strip(),
        "image": preview_image(civitai),
        **civitai_found(civitai, user),
    }
# The picture the browser shows for a file: the first one that is not a video (or the first of all).
def preview_image(civitai):
    images = civitai.get("images") or []
    image = next((image for image in images if image.get("type") != "video"), images[0] if images else None)
    return image and {"url": image.get("url"), "type": image.get("type"), "nsfwLevel": image.get("nsfwLevel")}
# What the browser shows from Civitai when the file was found there: its name, page, tags, stats and whether an update is out.
def civitai_found(civitai, user):
    found = bool(civitai.get("found"))
    return {
        "found": found,
        "model_id": civitai.get("model_id") if found else None, # With these the browser knows the versions of one model next to each other.
        "version_id": civitai.get("version_id") if found else None,
        "published": (own_version(civitai) or {}).get("published") or "" if found else "",
        "model_size": model_size(civitai.get("version_name")) if found else "", # Not "size": that is the file's, in bytes.
        "name": user.get("name") or (" - ".join(part for part in (civitai.get("model_name"), civitai.get("version_name")) if part) if found else ""),
        "url": civitai.get("url") if found else None,
        "tags": civitai.get("tags") or [] if found else [],
        "stats": civitai.get("stats") if found and civitai.get("stats") else None,
        "creator": civitai.get("creator") or "" if found else "",
        "updated": civitai.get("updated") or "" if found else "",
        "newer": newer_version(civitai) if found else None,
    }
# Your file's version among the versions of its model's page, or None.
def own_version(civitai):
    return next((version for version in civitai.get("versions") or [] if version.get("id") == civitai.get("version_id")), None)
# The newest version on Civitai for your version's base model and size when it isn't yours (and came out after yours): "an update is out". A model page often
# has versions for other base models too (an SDXL LoRA's page gets an Anima one), which are not updates of your file.
# The model size a version is for, from its name: Civitai lists Anima 2B and 2.9B under one base model ("V4-29B", "Anima2.9B v2" give "2.9"; "" when
# none is named). A number right after v or another digit is the version's own ("v1.2b", "v6.9B"), and a small b is a beta ("2.0b").
SIZE = re.compile(r"(?<![vV\d.])(\d[._]?\d)\s*B(?![A-Za-z])")
UNDOTTED = {"29": "2.9", "38": "3.8"} # Anima's sizes, also written without the dot; 14B is 14B.
def model_size(name):
    match = SIZE.search(str(name or ""))
    return UNDOTTED.get(match.group(1), match.group(1).replace("_", ".")) if match else ""
def newer_version(civitai):
    versions, mine = civitai.get("versions") or [], own_version(civitai)
    if not mine:
        return None
    sizes = ("", model_size(mine.get("name"))) # A version that names no size can be for yours.
    alike = lambda version: version.get("base_model") == mine.get("base_model") and model_size(version.get("name")) in sizes
    newest = max((version for version in versions if alike(version)), key=lambda version: version.get("published", "")) # By date: a page can list them in another order.
    if newest is mine or newest.get("published", "") <= mine.get("published", ""):
        return None
    return {"id": newest["id"], "name": newest.get("name", ""), "notes": newest.get("notes", ""), "url": f"https://civitai.com/models/{civitai.get('model_id')}?modelVersionId={newest['id']}"}
def model_list(kind, only=""): # only: that file's entry alone (a card after its lookup), without reading every info file.
    if kind not in KINDS:
        raise web.HTTPBadRequest(text=f"Model browser: unknown kind {kind}.")
    entries, listings, undoable = [], {}, {}
    roots = [os.path.abspath(root) for root in folder_paths.get_folder_paths(kind)]
    for name in folder_paths.get_filename_list(kind):
        if only and name != only:
            continue
        path = folder_paths.get_full_path(kind, name) # A file, or None.
        if not path:
            continue
        folder = os.path.dirname(path)
        if folder not in listings: # One directory listing per folder instead of a check per preview name.
            listings[folder] = set(os.listdir(folder))
            root = next((root for root in roots if os.path.abspath(path).startswith(root + os.sep)), None)
            undoable[folder] = root is not None and trash_possible(os.path.dirname(root), folder) # What the question before a delete promises.
        entries.append({**browser_entry(kind, name, path, listings[folder]), "undoable": undoable[folder]})
    return {"kind": kind, "files": entries}
# The base model for KSampler's Auto preset: what Model info already knows about each file (nothing is hashed or asked here).
def cached_base(kind, name):
    try:
        return (stored_info(kind, name)[1].get("civitai") or {}).get("base_model") # Nothing for a file changed since its lookup.
    except web.HTTPException: # Not a model file.
        return None
def register_routes():
    routes = get_routes()
    if routes is None: # Loaded outside the ComfyUI server (tests): no routes.
        return
    @routes.get("/modelforge/model-info")
    async def get_model_info(request):
        query = request.rel_url.query
        return web.json_response(await model_info(query.get("kind", ""), query.get("file", ""), query.get("refresh") == "1"))
    @routes.get("/modelforge/model-browser")
    async def get_model_list(request):
        kind = request.rel_url.query.get("kind", "")
        return web.json_response(await in_thread(model_list, kind, request.rel_url.query.get("file", "")))
    @routes.get("/modelforge/model-preview")
    async def get_model_preview(request):
        query = request.rel_url.query
        preview = await in_thread(local_preview_of, query.get("kind", ""), query.get("file", ""))
        if not preview:
            raise web.HTTPNotFound(text="Model browser: no local preview.")
        return web.FileResponse(preview, headers={"Cache-Control": "max-age=300"})
    # Favorites of the model browsers: a flag in the model's info file, so it moves and goes with the file (rename, move, delete).
    @routes.post("/modelforge/model-favorite")
    async def save_model_favorite(request):
        body = await json_body(request)
        kind, name, favorite = body.get("kind", ""), body.get("file", ""), body.get("favorite")
        if not isinstance(favorite, bool):
            raise web.HTTPBadRequest(text="Model info: favorite must be true or false.")
        await in_thread(update_info, kind, name, lambda info: info.update(favorite=favorite))
        return web.json_response({"file": name, "favorite": favorite})
    @routes.post("/modelforge/model-info")
    async def save_model_info(request):
        body = await json_body(request)
        kind, name, user = body.get("kind", ""), body.get("file", ""), body.get("user") or {}
        if not isinstance(user, dict):
            raise web.HTTPBadRequest(text="Model info: user must be an object of fields.")
        fields = {key: str(value)[:10000] for key, value in user.items() if key in USER_FIELDS}
        await in_thread(update_info, kind, name, lambda info: info.update(user=fields))
        return web.json_response({"saved": True})
    @routes.post("/modelforge/model-bases")
    async def model_bases(request):
        items = (await json_body(request)).get("items")
        items = items[:500] if isinstance(items, list) else []
        found = await in_thread(lambda: [cached_base(item.get("kind"), item.get("file"))
                                          if isinstance(item, dict) and isinstance(item.get("file"), str) else None for item in items])
        return web.json_response({"bases": found})
register_routes()
