import asyncio
import errno
import hashlib
import json
import logging
import os
import re
import shutil
import time
import uuid
from contextlib import nullcontext
from urllib.parse import urlsplit
import aiohttp
import folder_paths
import psutil
from aiohttp import web
from .files import remove_empty_folders, root_in, trash_possible
from .html_text import html_text
from .http_read import read_text, read_up_to
from .model_info import (INFO_CHANGES, PREVIEW_ENDINGS, WINDOWS_DEVICE, civitai_details, civitai_summary, change_info, image_page, info_file, listed, local_preview, model_path,
                         model_size, newer_version, published, stored_info, thumbnail, update_info)
from .routes import get_routes, in_thread, json_body
# Managing the model files of the LoRA, Checkpoint and Diffusion Model Browsers (web/model_browser.js, web/model_store.js): Create is finding a model on
# Civitai and downloading it (with its Civitai data and a preview, so the browser shows it at once), Read is the browser and Model info, Update is
# renaming or moving a file (its preview and info go with it) and Delete is removing it. MANAGED_KINDS lists the kinds the routes accept.
MANAGED_KINDS = ("loras", "checkpoints", "diffusion_models", "vae", "text_encoders")
# Civitai's model types that load as each kind. Civitai has no type of its own for diffusion models (Flux, Qwen... without their text encoders and
# VAE): they are Checkpoints there, and the browser says to pick a version whose file is the diffusion model alone. Nor has it one for text
# encoders: they are renamed, moved and deleted here, not searched for.
CIVITAI_TYPES = {"loras": ("LORA", "LoCon", "DoRA"), "checkpoints": ("Checkpoint",), "diffusion_models": ("Checkpoint",), "vae": ("VAE",), "text_encoders": ()}
def civitai_types(kind):
    types = CIVITAI_TYPES[managed_kind(kind)]
    if not types:
        raise web.HTTPBadRequest(text=f"Civitai has no model type for {kind}: they can't be searched or downloaded there.")
    return types
CIVITAI_API = os.environ.get("MODELFORGE_CIVITAI_API", "https://civitai.com/api/v1") # Another server for tests (e2e/server.js).
KEY_FILE = os.path.join(folder_paths.get_user_directory(), "DiceForge", "civitai.json")
SORTS = ("Highest Rated", "Most Downloaded", "Newest")
PERIODS = ("Day", "Week", "Month", "Year") # What the likes and downloads of the order are counted over; without one, all time.
COMPANIONS = PREVIEW_ENDINGS + (".civitai.info", ".metadata.json", ".json") # Files next to a model that belong to it (as other managers save them).
FORBIDDEN = re.compile(r'[<>:"|?*\x00-\x1f]') # Not allowed in file names on Windows (and control characters anywhere).
MAX_DOWNLOADS = 3 # Downloads running at the same time.
PREVIEW_BYTES = 20 * 1024 * 1024 # A Civitai preview image at most.
JOBS, TASKS = {}, {} # Downloads of this session by id: what the browser shows, and the task doing it.
SAVING = set() # Downloads whose file is whole and being saved.
ANSWERS = {} # Civitai's lists and pages as the store shows them, by request: (when, answer). Going back, or opening the store again, asks nothing.
ANSWERS_FOR, ANSWERS_KEPT = 300, 60 # Seconds an answer is taken as current, and how many are kept (some 50 KB each).
UPDATES_EVERY = 12 * 3600 # Seconds a model's Civitai page is taken as current: the first start of a day asks again, a restart doesn't.
UPDATES_AT_ONCE = 25 # Model pages in one request: 0.15 MB each or so.
UPDATES = asyncio.Lock() # One check at a time: a second tab then finds every page current.
UNSEEN = {} # The newer versions found that no page has been told of yet, by kind and file: a page reloaded during the check gets them next time.


class DownloadError(Exception):
    pass


def managed_kind(kind):
    if kind not in MANAGED_KINDS:
        raise web.HTTPBadRequest(text=f"Models: {kind!r} can't be managed here (only {', '.join(MANAGED_KINDS)}).")
    return MANAGED_KINDS[MANAGED_KINDS.index(kind)] # The list's own string, not the one sent: paths are made only of known names.
# A relative file or folder name inside a model folder: / for subfolders, no .. and nothing Windows can't name a file.
def checked_relative(name, what="name"):
    name = (name if isinstance(name, str) else "").strip().replace("\\", "/")
    parts = name.split("/")
    if (not name or len(name) > 1000 or FORBIDDEN.search(name)
            or any(part in ("", ".", "..") or part != part.strip() or part.endswith(".") or WINDOWS_DEVICE.fullmatch(part) for part in parts)):
        raise web.HTTPBadRequest(text=f"Models: {name!r} is not a usable {what} (no .., no empty folder names, none of < > : \" | ? *, no con or nul).")
    return name
def extensions():
    return {extension.lower() for extension in folder_paths.supported_pt_extensions}
def drop_list_cache():
    folder_paths.filename_list_cache.clear() # The loaders' lists and the browser see the change at once. Every list: another pack's can hold the same folder, and ComfyUI's check of it fails on a folder that is gone.
def root_of(kind, path):
    return root_in(folder_paths.get_folder_paths(kind), path)
def inside(root, *parts):
    path = os.path.abspath(os.path.join(root, *parts))
    if not path.startswith(root + os.sep):
        raise web.HTTPBadRequest(text="Models: the file would be outside the model folder.")
    return path
def relative_name(root, path):
    return os.path.relpath(path, root).replace(os.sep, "/")
# The model file of a name from the browser, with the model folder it is in.
def existing(kind, name):
    name = checked_relative(name, "file name") # Before ComfyUI's lookup, which would read "../x" as "x": another file than the one named.
    path = model_path(managed_kind(kind), name)
    if not path or not os.path.isfile(path):
        raise web.HTTPNotFound(text=f"Models: no {kind} file {name!r}.")
    return path, root_of(kind, path)
# The files that go with a model file: its previews and other managers' info files (name.preview.png, name.civitai.info...).
# None when another model has the same name with another extension (x.safetensors and x.gguf): those files are its too, so they stay.
# moved: the endings that went along with a rename, for its undo: those go back, whatever is next to them now.
def companions(path, moved=None):
    base, folder = os.path.splitext(path)[0], os.path.dirname(path)
    present = set(os.listdir(folder))
    own, stem = os.path.basename(path), os.path.basename(base)
    models = extensions() | {".gguf"} # ComfyUI-GGUF's files, also when that pack doesn't add them to ComfyUI's list.
    if moved is None and any(name != own and os.path.splitext(name)[0] == stem and os.path.splitext(name)[1].lower() in models for name in present):
        return []
    return [(ending, base + ending) for ending in COMPANIONS if os.path.basename(base + ending) in present and (moved is None or ending in moved)]
def move(source, destination):
    with INFO_CHANGES if source.endswith(".json") else nullcontext(): # Model info isn't moved while it is read or changed; a model can take minutes.
        try:
            os.replace(source, destination)
        except OSError as error:
            if error.errno != errno.EXDEV: # Only another drive is copied: a file in use would be left in both places.
                raise
            try:
                shutil.move(source, destination)
            except OSError:
                if os.path.isfile(source) and os.path.isfile(destination): # Copied, but the original can't go (in use): the copy goes instead.
                    os.remove(destination)
                raise
# All the files or none: when one can't be moved (open in another program), the ones already moved go back. The model is first and its Model info
# last: change_info writes nothing for a name whose model has gone.
def move_all(moves):
    done = []
    try:
        for source, destination in moves:
            os.makedirs(os.path.dirname(destination), exist_ok=True)
            move(source, destination)
            done.append((source, destination))
    except OSError:
        for source, destination in reversed(done):
            try:
                move(destination, source)
            except OSError as error: # The others still go back.
                logging.warning(f"[ModelForge] Models: {destination} could not be moved back to {source}: {error}")
        raise
# A name as ComfyUI's model lists have it (\ on Windows): a loader set to the other form fails with "Value not in list".
def listed_name(name):
    return name.replace("/", os.sep)
# A name with each folder's letter case as it is on the disk: on Windows "style/ink" goes into an existing Style, which ComfyUI lists as Style\ink.
def on_disk(root, name):
    parts, folder = [], root
    for part in name.split("/"):
        part = next((entry for entry in os.listdir(folder) if os.path.normcase(entry) == os.path.normcase(part)), part)
        parts.append(part)
        folder = os.path.join(folder, part)
    return "/".join(parts)
# Update: a new name (the extension stays; "a/b" moves it to the folder a), in the same model folder. The previews, the other info files and the
# Model info entry (notes, Civitai data, hash) go with it; the answer names the files that did, and an undo sends that back (moved).
def rename_model(kind, name, to, moved=None):
    path, root = existing(kind, name)
    to = checked_relative(to, "new name")
    extension = os.path.splitext(path)[1]
    given = os.path.splitext(to)[1]
    if given.lower() not in extensions():
        to += extension # "style/ink v2" keeps .safetensors; so does a name with dots of its own, like "ink.v2".
    elif given.lower() != extension.lower():
        raise web.HTTPBadRequest(text=f"Models: a {extension} file keeps its extension (not {given}).")
    target = inside(root, *to.split("/"))
    new_name = relative_name(root, target)
    same = os.path.normcase(target) == os.path.normcase(path)
    if same and target == path:
        return {"renamed": name, "to": listed_name(new_name), "companions": []}
    along = companions(path, moved if isinstance(moved, list) else None)
    moves = [(path, target)] + [(companion, os.path.splitext(target)[0] + ending) for ending, companion in along]
    for source, destination in moves:
        if os.path.exists(destination) and os.path.normcase(destination) != os.path.normcase(source):
            raise web.HTTPConflict(text=f"Models: {relative_name(root, destination)} already exists.")
    shadow = folder_paths.get_full_path(kind, new_name)
    if shadow and os.path.normcase(os.path.abspath(shadow)) != os.path.normcase(path): # The same name in another model folder.
        raise web.HTTPConflict(text=f"Models: {new_name} already exists ({shadow}).")
    old_info, new_info = info_file(kind, name), info_file(kind, new_name)
    if os.path.isfile(old_info) and old_info != new_info:
        moves.append((old_info, new_info))
    move_all(moves)
    remove_empty_folders(os.path.dirname(path), root)
    drop_list_cache()
    return {"renamed": name, "to": listed_name(on_disk(root, new_name)), "companions": [ending for ending, _companion in along]}
# Deleted models wait in a trash folder next to their model folder (models/.modelforge_trash for models/loras: on the same drive, so moving a
# model there takes no time and no space), so a delete can be undone. The last TRASH_KEPT deletes are kept (a batch of many models counts as
# one), and none after ComfyUI restarts: a delete frees the space by then. A model whose folder is on another drive than the trash, or whose trash can't be made, is deleted at once, without undo.
TRASH_NAME = ".modelforge_trash"
TRASH_KEPT = 10
KEEP_MARK = "keep" # In a trash folder holding files a failed delete could not put back: it is never emptied.
TRASH_ID = re.compile(r"\d{19}-[0-9a-f]{8}")
OWNER = [os.getpid(), psutil.Process().create_time()] # This ComfyUI, in the meta.json of its deletes.
last_trashed = [0] # Ids in the order of the deletes, also two within a clock tick: the oldest go first.
def trash_folder(root):
    return os.path.join(os.path.dirname(os.path.abspath(root)), TRASH_NAME)
def new_trash(root, source):
    trash = trash_folder(root)
    if not trash_possible(os.path.dirname(trash), source): # The model's own folder: a linked one can be on another drive than the root.
        return None
    try:
        os.makedirs(trash, exist_ok=True)
        last_trashed[0] = max(time.time_ns(), last_trashed[0] + 1)
        folder = os.path.join(trash, f"{last_trashed[0]:019d}-{uuid.uuid4().hex[:8]}")
        os.makedirs(folder)
        return folder
    except OSError:
        return None
# The deletes kept in this session: id -> what an undo needs (the model's kind, name, folder, files, its folder in the trash). An undo finds it
# here, never by a path made of what it sends; the trash is emptied when ComfyUI starts, so this session's deletes are all there is to undo.
kept_deletes = {}
# Whether a folder in the trash is not to be emptied: marked, or a delete another ComfyUI over the same folders, still running, can undo.
def held(folder):
    if os.path.exists(os.path.join(folder, KEEP_MARK)):
        return True
    try:
        with open(os.path.join(folder, "meta.json"), encoding="utf-8") as file:
            pid, started = json.load(file)["owner"]
        return [pid, started] != OWNER and abs(psutil.Process(pid).create_time() - started) < 2
    except (OSError, ValueError, KeyError, TypeError, psutil.Error): # No owner named, or it no longer runs.
        return False
def empty_trash(trash, kept=0):
    try:
        entries = sorted(name for name in os.listdir(trash) if TRASH_ID.fullmatch(name)
                         and (name in kept_deletes or not held(os.path.join(trash, name)))) # One of this session is never held: no check per delete.
    except OSError:
        return
    def batch_of(name):
        return kept_deletes.get(name, {}).get("batch", name)
    newest = set(list(dict.fromkeys(batch_of(name) for name in reversed(entries)))[:kept])
    for name in [name for name in entries if batch_of(name) not in newest]:
        shutil.rmtree(os.path.join(trash, name), ignore_errors=True)
        kept_deletes.pop(name, None)
# When ComfyUI starts: the deletes of the last session are final.
def empty_all_trash():
    kept_deletes.clear()
    for kind in MANAGED_KINDS:
        try:
            roots = folder_paths.get_folder_paths(kind)
        except Exception: # A kind this ComfyUI doesn't have.
            continue
        for root in roots:
            empty_trash(trash_folder(root))
# The model's files and its Model info entry into a delete's own trash folder, all of them or none.
def into_trash(folder, entry, removed, info, batch):
    files = [os.path.basename(file) for file in removed]
    with open(os.path.join(folder, "meta.json"), "w", encoding="utf-8") as file:
        json.dump({"kind": entry["kind"], "name": entry["name"], "files": files, "info": os.path.isfile(info), "owner": OWNER}, file)
    moves = [(file, os.path.join(folder, os.path.basename(file))) for file in removed] # The same drive: only a new name.
    if os.path.isfile(info):
        moves.append((info, os.path.join(folder, "model_info.json")))
    try:
        move_all(moves)
    except OSError:
        if os.listdir(folder) == ["meta.json"]: # Everything went back.
            shutil.rmtree(folder, ignore_errors=True)
            raise
        with open(os.path.join(folder, KEEP_MARK), "w", encoding="utf-8"):
            pass
        raise OSError(f"some files could not be moved back and are in {folder}: move them back by hand") from None
    kept_deletes[os.path.basename(folder)] = {**entry, "folder": folder, "files": files, "info": os.path.isfile(os.path.join(folder, "model_info.json")),
                                              "batch": str(batch)[:64] or os.path.basename(folder)}
    empty_trash(os.path.dirname(folder), TRASH_KEPT)
# Delete: the model file, its previews and info files, and its Model info entry, into the trash (see above); folders left empty go too.
# permanent: the question said that there is no undo. Without it, a model whose trash can't be made after all stays, and the browser asks again.
def delete_model(kind, name, batch="", permanent=False):
    path, root = existing(kind, name)
    removed = [path] + [companion for _ending, companion in companions(path)]
    info = info_file(kind, name)
    folder = new_trash(root, os.path.dirname(path))
    if folder is None and not permanent:
        raise web.HTTPConflict(text=f"Models: {name} was not deleted: it can't wait in a trash, so ↶ Undo could not bring it back.")
    if folder is None:
        os.remove(path) # The model first: one that is in use stops here, with its files still next to it.
        for file in [*removed[1:], info]:
            try:
                with INFO_CHANGES:
                    os.remove(file)
            except OSError: # No Model info, or a preview open in another program: it stays.
                pass
    else:
        into_trash(folder, {"kind": kind, "name": name, "root": os.path.abspath(root)}, removed, info, batch)
    remove_empty_folders(os.path.dirname(path), root)
    drop_list_cache()
    return {"deleted": name, "files": [os.path.basename(file) for file in removed], **({"undo": os.path.basename(folder)} if folder else {})}
# Undo a delete: the model and its files back where they were, from the trash of one of the kind's model folders.
def restore_model(kind, trash_id):
    kind = managed_kind(kind)
    if not isinstance(trash_id, str) or not TRASH_ID.fullmatch(trash_id):
        raise web.HTTPBadRequest(text="Models: that is not a deleted model's id.")
    kept = next((entry for key, entry in kept_deletes.items() if key == trash_id), None)
    if kept is None or not os.path.isdir(kept["folder"]): # Not deleted in this session, or since dropped from the trash.
        raise web.HTTPNotFound(text="Models: nothing to undo: the deleted model is no longer kept (a restart of ComfyUI empties the trash).")
    if kept["kind"] != kind:
        raise web.HTTPBadRequest(text="Models: that deleted model can't be brought back here.")
    root, folder, name, files = kept["root"], kept["folder"], kept["name"], kept["files"]
    target = inside(root, *name.split("/"))
    moves = [(os.path.join(folder, file), os.path.join(os.path.dirname(target), file)) for file in files
             if os.path.lexists(os.path.join(folder, file))] # One that stayed out after a failed undo is where it belongs. A link is one also when it leads nowhere from here.
    taken = name if folder_paths.get_full_path(kind, name) else next((relative_name(root, file) for _source, file in moves if os.path.lexists(file)), None)
    if taken:
        raise web.HTTPConflict(text=f"Models: there is a {taken} again: rename it to bring the deleted one back.")
    if not moves or os.path.basename(moves[0][0]) != files[0]: # The model is the first of its files.
        raise web.HTTPNotFound(text=f"Models: {name} is no longer in the trash ({folder}).")
    if kept["info"] and os.path.isfile(os.path.join(folder, "model_info.json")):
        moves.append((os.path.join(folder, "model_info.json"), info_file(kind, name)))
    move_all(moves)
    shutil.rmtree(folder, ignore_errors=True)
    kept_deletes.pop(trash_id, None)
    drop_list_cache()
    return {"restored": name}


# The Civitai API key: CIVITAI_API_KEY (or MODELFORGE_CIVITAI_KEY) from the environment, else the one saved from the browser in the ComfyUI user folder.
# It is only ever sent to Civitai (the API's own host), and never back to the browser.
def api_key():
    for variable in ("CIVITAI_API_KEY", "MODELFORGE_CIVITAI_KEY"):
        if os.environ.get(variable, "").strip():
            return os.environ[variable].strip(), "environment"
    try:
        with open(KEY_FILE, encoding="utf-8") as file:
            key = json.load(file).get("api_key")
        return (key, "settings") if isinstance(key, str) and key else ("", None)
    except (OSError, ValueError, AttributeError):
        return "", None
def save_key(key):
    if key:
        os.makedirs(os.path.dirname(KEY_FILE), exist_ok=True)
        with open(KEY_FILE, "w", encoding="utf-8") as file:
            json.dump({"api_key": key}, file)
    elif os.path.exists(KEY_FILE):
        os.remove(KEY_FILE)
def auth_headers(url):
    key, _source = api_key()
    same_host = urlsplit(url)[:2] == urlsplit(CIVITAI_API)[:2]
    return {"Authorization": f"Bearer {key}"} if key and same_host else {}
def session(**timeouts):
    return aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(**(timeouts or {"total": 30})), trust_env=True) # trust_env: the system's proxy settings.
async def civitai_json(path, params=()):
    url = CIVITAI_API.rstrip("/") + path
    headers = await in_thread(auth_headers, url) # The key is read from its file.
    try:
        async with session() as client, client.get(url, params=list(params), headers=headers) as response:
            if response.status == 404:
                raise web.HTTPNotFound(text="Civitai: not found.")
            if response.status in (401, 403):
                raise web.HTTPForbidden(text="Civitai refused the request: check the API key (in the Civitai store).")
            if response.status == 400: # A filter Civitai doesn't know (a base model name...): its message says which.
                raise web.HTTPBadRequest(text=f"Civitai refused the search: {(await read_text(response, 3000, cut=True))[:300]}")
            response.raise_for_status()
            data = json.loads(await read_text(response))
    except web.HTTPException:
        raise
    except Exception as error: # Offline, a timeout, Civitai down or answering something else than JSON.
        raise web.HTTPBadGateway(text=f"Civitai could not be reached: {error}") from None
    if not isinstance(data, dict):
        raise web.HTTPBadGateway(text="Civitai answered something unexpected.")
    return data


# Create, part 1: search. What the cards need from Civitai's model list, and which versions are already here: by their sha256, or by the
# file name for a file whose sha256 isn't known. A known one says itself what it is: another version, or another model, can have the same file name.
def known_sha256(kind, name):
    sha256 = stored_info(kind, name)[1].get("sha256") # None for a file changed since its lookup.
    return sha256.lower() if isinstance(sha256, str) else ""
def local_index(kind):
    names, hashes = {}, {}
    for name in folder_paths.get_filename_list(kind):
        try:
            sha256 = known_sha256(kind, name)
        except (OSError, web.HTTPException): # Gone since it was listed.
            continue
        if sha256:
            hashes.setdefault(sha256, name)
        else:
            names.setdefault(os.path.basename(name.replace("\\", "/")).lower(), name)
    return names, hashes
def model_file(version):
    files = [file for file in version.get("files") or [] if isinstance(file, dict) and os.path.splitext(str(file.get("name") or ""))[1].lower() in extensions()]
    return next((file for file in files if file.get("primary")), files[0] if files else None)
def images_of(version, count):
    return [{"url": thumbnail(str(image.get("url") or "")), "type": image.get("type"), "nsfwLevel": image.get("nsfwLevel"), "page": image_page(str(image.get("url") or ""))}
            for image in (version.get("images") or []) if isinstance(image, dict) and image.get("url")][:count]
def text_list(value):
    return [str(item) for item in value if isinstance(item, (str, int, float))] if isinstance(value, list) else []
def search_version(version, images):
    file = model_file(version)
    return {"id": version.get("id"), "name": str(version.get("name") or ""), "base_model": str(version.get("baseModel") or ""),
            "trigger_words": text_list(version.get("trainedWords")), "early_access": version.get("availability") == "EarlyAccess",
            "published": published(version), "model_size": model_size(version.get("name")), "file": file and {"name": str(file.get("name")), "size": round(float(file.get("sizeKB") or 0) * 1024)},
            "sha256": str(((file or {}).get("hashes") or {}).get("SHA256") or "").lower(), "images": images_of(version, images)}
VERSIONS, PICTURED = 40, 12 # Versions of a model the store knows; the ones a card has pictures of.
def search_item(item, images=4, pictured=PICTURED):
    details = civitai_details({**item, "modelVersions": [], "description": None}) # Without the texts, which a card doesn't have.
    return {"id": item.get("id"), "name": str(item.get("name") or ""), "type": str(item.get("type") or ""), "creator": details["creator"], "tags": details["tags"],
            "nsfw": bool(item.get("nsfw")), "downloads": details["stats"]["downloads"], "likes": details["stats"]["likes"], "url": f"https://civitai.com/models/{item.get('id')}",
            "versions": [search_version(version, images if index < pictured else 0) for index, version in enumerate(listed(item.get("modelVersions"))[:VERSIONS])
                         if isinstance(version, dict)]}
# The item with the file each version is here as, or None: looked up for every answer, as files come and go while Civitai's part is kept.
def with_installed(item, index):
    names, hashes = index
    def installed(version):
        return hashes.get(version["sha256"]) or (names.get(version["file"]["name"].lower()) if version["file"] else None)
    return {**item, "versions": [{**{key: value for key, value in version.items() if key != "sha256"}, "installed": installed(version)} for version in item["versions"]]}
# An answer of Civitai in the form shape(data) gives it, kept for a few minutes. Only that form is kept: Civitai's own is many times bigger.
async def kept_answer(path, params, shape):
    key, now = (path, *params), time.monotonic()
    if key in ANSWERS and now - ANSWERS[key][0] < ANSWERS_FOR:
        return ANSWERS[key][1]
    answer = await in_thread(shape, await civitai_json(path, params))
    ANSWERS.pop(key, None)
    ANSWERS[key] = (now, answer)
    while len(ANSWERS) > ANSWERS_KEPT:
        ANSWERS.pop(next(iter(ANSWERS))) # The oldest.
    return answer
def search_answer(data):
    metadata = data.get("metadata") if isinstance(data.get("metadata"), dict) else {}
    return {"items": [search_item(item) for item in listed(data.get("items")) if isinstance(item, dict)], "next": metadata.get("nextCursor")}
async def search(kind, filters):
    sort, period = filters.get("sort"), filters.get("period")
    params = [("limit", "24"), ("sort", sort if sort in SORTS else SORTS[0]), ("nsfw", "true" if query_flag(filters, "nsfw") else "false")]
    params += [("types", civitai_type) for civitai_type in civitai_types(kind)]
    params += [("period", period)] if period in PERIODS else []
    params += [(name, filters[key].strip()[:200]) for key, name in (("query", "query"), ("base", "baseModels"), ("tag", "tag"), ("creator", "username"), ("cursor", "cursor"))
               if filters.get(key, "").strip()]
    answer, index = await asyncio.gather(kept_answer("/models", params, search_answer), in_thread(local_index, kind)) # The files are read while Civitai answers.
    return {**answer, "items": [with_installed(item, index) for item in answer["items"]]}
# A model's page in the store: what its card has, with every version, more pictures, and what its creator wrote about the model and each version.
# That is HTML from anyone on Civitai: it goes to the browser as plain text.
def page_answer(data):
    item = search_item(data, images=20, pictured=VERSIONS)
    notes = {version.get("id"): html_text(version.get("description")) for version in listed(data.get("modelVersions"))[:VERSIONS] if isinstance(version, dict)}
    return {**item, "description": html_text(data.get("description")), "versions": [{**version, "notes": notes.get(version["id"], "")} for version in item["versions"]]}
async def store_page(kind, model_id):
    civitai_types(kind)
    if not re.fullmatch(r"[0-9]{1,12}", model_id):
        raise web.HTTPBadRequest(text="Civitai: id must be a model number.")
    answer, index = await asyncio.gather(kept_answer(f"/models/{int(model_id)}", (), page_answer), in_thread(local_index, kind))
    return with_installed(answer, index)


# The Civitai pages of the models already looked up, asked again when ComfyUI's page opens (web/updates.js), so a newer version shows before
# anyone asks for it. Many pages in one request, and nothing is hashed: a file never looked up is left out.
def pages_to_ask(again=False): # again: also the ones asked in the last hours.
    pages, here = {}, set() # Model id -> the files of that model; the versions that are here.
    for kind in MANAGED_KINDS:
        for name in folder_paths.get_filename_list(kind):
            try:
                civitai = stored_info(kind, name)[1].get("civitai") or {} # Nothing for a file changed since its lookup.
            except (OSError, web.HTTPException): # Gone since it was listed.
                continue
            model_id, checked = civitai.get("model_id"), civitai.get("details_checked")
            if civitai.get("found"):
                here.add(civitai.get("version_id"))
            current = not again and isinstance(checked, (int, float)) and time.time() - checked < UPDATES_EVERY
            if civitai.get("found") and isinstance(model_id, int) and not current:
                pages.setdefault(model_id, []).append((kind, name))
    return pages, here
# What a page says now into the info of its file. Returns the newer version it names, or None when there is none, or it was known before or is here.
def keep_page(kind, name, model_id, details, here):
    news = []
    def change(info):
        civitai = info.get("civitai") or {}
        if civitai.get("model_id") != model_id: # Looked up meanwhile, as another model.
            return
        info["civitai"] = {**civitai, **details}
        before, now = newer_version(civitai), newer_version(info["civitai"])
        if now and now["id"] != (before or {}).get("id") and now["id"] not in here:
            news.append({"kind": kind, "file": name, "version": now["name"]})
    try:
        update_info(kind, name, change)
    except web.HTTPNotFound: # Renamed or deleted meanwhile.
        return None
    except (OSError, web.HTTPConflict) as error: # Its info can't be read or written: the others go on.
        logging.warning(f"[ModelForge] Model info of {name} not updated: {getattr(error, 'text', None) or error}")
        return None
    return news[0] if news else None
def keep_pages(asked, items, here):
    answers = {item["id"]: civitai_details(item) for item in listed(items) if isinstance(item, dict) and isinstance(item.get("id"), int)}
    checked = time.time() # Also for a page that is gone: what was known of it stays.
    found = [keep_page(kind, name, model_id, {**answers.get(model_id, {}), "details_checked": checked}, here)
             for model_id, files in asked.items() for kind, name in files]
    return [item for item in found if item]
async def check_updates(again=False):
    async with UPDATES:
        pages, here = await in_thread(pages_to_ask, again)
        ids, checked, failed = list(pages), 0, 0
        for start in range(0, len(ids), UPDATES_AT_ONCE):
            asked = {model_id: pages[model_id] for model_id in ids[start:start + UPDATES_AT_ONCE]}
            try: # nsfw: without it Civitai leaves out the models it rates so.
                data = await civitai_json("/models", [("ids", ",".join(map(str, asked))), ("limit", "100"), ("nsfw", "true")])
            except web.HTTPException as error:
                logging.warning(f"[ModelForge] Civitai: newer versions not checked: {error.text}")
                failed += 1
                if failed > 1: # Offline, or Civitai is down: the next start asks.
                    break
                continue
            UNSEEN.update({(item["kind"], item["file"]): item for item in await in_thread(keep_pages, asked, data.get("items"), here)})
            checked += len(asked)
        if again and failed and not checked: # You asked for it: told, not only logged.
            raise web.HTTPBadGateway(text="Civitai could not be reached: try again later.")
        unchecked = {"unchecked": len(ids) - checked} if again and failed else {} # Told too: the rest isn't "up to date".
        return {"checked": checked, "newer": list(UNSEEN.values()), **unchecked}


# Create, part 2: download a version into a model folder. The file is written as name.part and checked against Civitai's sha256 before it gets its
# name, so a stopped or damaged download never shows up as a model. Its Civitai data and hash are saved for Model info, and the first image as preview.
def public(job):
    return {key: value for key, value in job.items() if key != "path"}
def safe_file_name(name):
    return FORBIDDEN.sub("_", os.path.basename(str(name).replace("\\", "/"))).strip().strip(".").strip() or "model.safetensors"
# Where downloads go: the model folder named like the kind (models/diffusion_models, not the older models/unet ComfyUI lists first), else the first.
def download_root(kind):
    roots = [os.path.abspath(root) for root in folder_paths.get_folder_paths(kind)]
    return next((root for root in roots if os.path.basename(root) == kind), roots[0])
def open_for_writing(path):
    return open(path, "wb") # noqa: SIM115  (closed by run_download, which writes it chunk by chunk)
# A downloaded preview, with its NSFW level and size in the model's info: the browser blurs it as it does Civitai's, until you put your own there.
def keep_preview(job, path, data, level):
    with open(path, "wb") as out:
        out.write(data)
    update_info(job["kind"], job["file"], lambda info: info.update(preview={"nsfwLevel": level, "size": len(data)}))
# The model and the file of a Civitai version that a download takes, with the address to download it from. A version whose model is of
# another kind, or that has no file ComfyUI loads, is a clear error.
def version_file(kind, version):
    model = version.get("model") if isinstance(version.get("model"), dict) else {}
    if model.get("type") and model["type"] not in CIVITAI_TYPES[kind]:
        raise web.HTTPBadRequest(text=f"Civitai: {model.get('name')} is a {model['type']}, not one of {', '.join(CIVITAI_TYPES[kind])}.")
    file = model_file(version)
    url = file and (file.get("downloadUrl") or version.get("downloadUrl"))
    if not file or not isinstance(url, str) or urlsplit(url).scheme not in ("http", "https"):
        raise web.HTTPBadRequest(text="Civitai: this version has no file in a format ComfyUI loads.")
    return model, file, url
# Where a download goes: the kind's folder, then the folder asked for, with the file's name made safe. Returns the path and the name the
# browser shows. A file ComfyUI doesn't load, or one already there, is a clear error. Creators give a new version the old one's file name too: next to
# a file known to be another one, it gets the version's name added.
def is_another_file(kind, name, file):
    expected = str((file.get("hashes") or {}).get("SHA256") or "").lower()
    try:
        known = known_sha256(kind, name)
    except (OSError, web.HTTPException):
        return False
    return bool(expected and known) and known != expected
def download_target(kind, folder, file, version=""):
    root, file_name = download_root(kind), safe_file_name(file["name"])
    parts = folder.split("/") if folder else []
    path = inside(root, *parts, file_name)
    name = relative_name(root, path)
    if is_another_file(kind, name, file):
        stem, extension = os.path.splitext(file_name)
        label = version[:60].replace("/", "-").replace("\\", "-")
        path = inside(root, *parts, safe_file_name(f"{stem}_{label}{extension}"))
        name = relative_name(root, path)
    if os.path.splitext(path)[1].lower() not in extensions():
        raise web.HTTPBadRequest(text=f"Civitai: {name} is not a model file ComfyUI loads.")
    if os.path.exists(path) or folder_paths.get_full_path(kind, name):
        raise web.HTTPConflict(text=f"Civitai: {name} is already there.")
    return path, name


async def start_download(kind, version_id, folder=""):
    civitai_types(kind) # A kind Civitai has, before anything is asked.
    if isinstance(version_id, bool) or not isinstance(version_id, int) or version_id <= 0:
        raise web.HTTPBadRequest(text="Civitai: version_id must be a model version number.")
    folder = checked_relative(folder, "folder") if isinstance(folder, str) and folder.strip() else ""
    if sum(job["status"] == "downloading" for job in JOBS.values()) >= MAX_DOWNLOADS:
        raise web.HTTPTooManyRequests(text=f"Civitai: {MAX_DOWNLOADS} downloads are running; start this one when one is done.")
    version = await civitai_json(f"/model-versions/{version_id}")
    model, file, url = version_file(kind, version)
    path, name = await in_thread(download_target, kind, folder, file, str(version.get("name") or version_id))
    if any(job["path"] == path and job["status"] == "downloading" for job in JOBS.values()): # No await from here until it is in JOBS.
        raise web.HTTPConflict(text=f"Civitai: {name} is already downloading.")
    job = {"id": uuid.uuid4().hex[:12], "kind": kind, "version_id": version_id, "model": str(model.get("name") or ""), "version": str(version.get("name") or ""),
           "file": name, "path": path, "total": round(float(file.get("sizeKB") or 0) * 1024), "done": 0, "status": "downloading", "error": None,
           "started": time.time()}
    JOBS[job["id"]] = job
    TASKS[job["id"]] = asyncio.create_task(run_download(job, version, file, url))
    return public(job)
def remove_part(part):
    try:
        os.remove(part)
    except FileNotFoundError: # Failed before anything was written.
        pass
    except OSError as error:
        logging.warning(f"[ModelForge] Civitai: {part} could not be removed: {error}")
async def run_download(job, version, file, url):
    path, part = job["path"], job["path"] + ".part"
    try:
        await in_thread(lambda: os.makedirs(os.path.dirname(path), exist_ok=True))
        digest = hashlib.sha256()
        headers = await in_thread(auth_headers, url)
        async with session(total=None, sock_connect=30, sock_read=120) as client, client.get(url, headers=headers) as response:
            if response.status in (401, 403):
                raise DownloadError("Civitai wants an API key for this download: add yours with API key in the store (Civitai → Account settings → API keys).")
            response.raise_for_status()
            if response.content_type.startswith("text/html"):
                raise DownloadError("Civitai answered with a web page instead of the file: the download may need an API key or early access.")
            job["total"] = response.content_length or job["total"]
            out = await in_thread(open_for_writing, part) # Opened, written and closed off the event loop: a slow disk doesn't stall ComfyUI.
            try:
                async for chunk in response.content.iter_any(): # As it arrives, so the progress moves on a slow line too.
                    await in_thread(out.write, chunk)
                    digest.update(chunk)
                    job["done"] += len(chunk)
            finally:
                await in_thread(out.close)
        sha256 = digest.hexdigest()
        expected = str((file.get("hashes") or {}).get("SHA256") or "").lower()
        if expected and expected != sha256:
            raise DownloadError("The download is damaged (its sha256 is not Civitai's): try again.")
        SAVING.add(job["id"])
        details = await model_details(version.get("modelId"))
        stat = await in_thread(keep_download, job, part, sha256, {**civitai_summary(version), **details, "checked": time.time()})
        await save_preview(job, version)
        drop_list_cache()
        job.update(status="done", done=stat.st_size, total=stat.st_size)
    except asyncio.CancelledError:
        job["status"] = "cancelled"
        raise # Stopped: the cleanup below runs, and the task ends as cancelled.
    except Exception as error: # Any failure is kept on the job for the browser to show; the partial file is removed below.
        logging.warning(f"[ModelForge] Civitai download of {job['file']} failed: {error}")
        job.update(status="error", error=str(error) if isinstance(error, DownloadError) else f"Download failed: {error}")
    finally:
        TASKS.pop(job["id"], None) # First: whatever becomes of the partial file, the job can be cleared.
        SAVING.discard(job["id"])
        if job["status"] != "done":
            await in_thread(remove_part, part)
# A whole, checked download gets its name, and its Civitai data and hash for Model info. What you wrote there about an earlier file of the name (your
# notes and star) stays when it was the same file or the same model on Civitai, not when it was another model. Returns the file's stat.
def keep_download(job, part, sha256, civitai):
    if os.path.exists(job["path"]):
        raise DownloadError(f"{job['file']} appeared meanwhile: the download was not saved over it.")
    os.replace(part, job["path"])
    stat = os.stat(job["path"])
    def change(info):
        model_id = (info.get("civitai") or {}).get("model_id")
        if info.get("sha256") != sha256 and (model_id is None or model_id != civitai.get("model_id")):
            info.pop("user", None)
            info.pop("favorite", None)
        info.update(size=stat.st_size, mtime=stat.st_mtime, sha256=sha256, civitai=civitai)
    try:
        change_info(job["kind"], job["file"], change)
    except (OSError, web.HTTPException) as error: # The model is there all the same; Look up asks for its data again.
        logging.warning(f"[ModelForge] Model info of {job['file']} not saved: {getattr(error, 'text', None) or error}")
    return stat
# The tags, stats and versions of the downloaded model's page (Model info asks again later when this fails).
async def model_details(model_id):
    if not isinstance(model_id, int) or isinstance(model_id, bool):
        return {}
    try:
        return {**civitai_details(await civitai_json(f"/models/{model_id}")), "details_checked": time.time()}
    except web.HTTPException as error:
        logging.warning(f"[ModelForge] Civitai: no model details for {model_id}: {error.text}")
        return {}
# The first image of the version (not a video), resized by Civitai, as name.preview.<png|jpg|webp> when the model has no preview yet.
async def save_preview(job, version):
    path = job["path"]
    image = next((image for image in images_of(version, 12) if image["type"] != "video"), None)
    if not image or await in_thread(lambda: local_preview(path, set(os.listdir(os.path.dirname(path))))):
        return
    try:
        async with session() as client, client.get(image["url"]) as response:
            response.raise_for_status()
            extension = {"image/png": ".png", "image/webp": ".webp"}.get(response.content_type, ".jpg")
            data = await read_up_to(response, PREVIEW_BYTES)
        if len(data) > PREVIEW_BYTES:
            raise ValueError(f"the image is over {PREVIEW_BYTES // (1024 * 1024)} MB")
        await in_thread(keep_preview, job, os.path.splitext(path)[0] + ".preview" + extension, data, image["nsfwLevel"])
    except Exception as error: # The model is there; only its preview is missing (the browser shows Civitai's image instead).
        logging.warning(f"[ModelForge] Civitai preview of {os.path.basename(path)} not saved: {error}")
def cancel_download(job_id):
    job = JOBS.get(job_id)
    if job is None:
        raise web.HTTPNotFound(text="Civitai: no such download.")
    task = TASKS.get(job_id)
    if job_id in SAVING: # Cancelling now would call a saved model "Stopped".
        return public(job)
    if task:
        if job["status"] == "downloading": # Once: a second stop would cut short the closing of the file.
            task.cancel()
        job["status"] = "cancelled"
    else:
        JOBS.pop(job_id) # A finished one: cleared from the list.
    return public(job)


def query_flag(query, key):
    return query.get(key, "").lower() in ("1", "true", "yes")
def register_routes():
    routes = get_routes()
    if routes is None: # Loaded outside the ComfyUI server (tests): no routes.
        return
    @routes.get("/modelforge/civitai/search")
    async def civitai_search(request):
        query = request.rel_url.query
        return web.json_response(await search(query.get("kind", "loras"), query))
    @routes.get("/modelforge/civitai/model")
    async def civitai_model(request):
        query = request.rel_url.query
        return web.json_response(await store_page(query.get("kind", "loras"), query.get("id", "")))
    @routes.post("/modelforge/civitai/updates")
    async def civitai_updates(request):
        answer = await check_updates((await json_body(request)).get("again") is True)
        if request.transport is not None and not request.transport.is_closing(): # The page that asked is still there: it is told now.
            UNSEEN.clear()
        return web.json_response(answer)
    @routes.post("/modelforge/civitai/download")
    async def civitai_download(request):
        body = await json_body(request)
        return web.json_response(await start_download(body.get("kind", "loras"), body.get("version_id"), body.get("folder", "")))
    @routes.get("/modelforge/civitai/downloads")
    async def civitai_downloads(request):
        return web.json_response({"jobs": [public(job) for job in sorted(JOBS.values(), key=lambda job: -job["started"])]})
    @routes.delete("/modelforge/civitai/downloads")
    async def civitai_cancel(request):
        return web.json_response(cancel_download(request.rel_url.query.get("id", "")))
    @routes.get("/modelforge/civitai/key")
    async def civitai_key(request):
        _key, source = await in_thread(api_key)
        return web.json_response({"set": source is not None, "source": source})
    @routes.post("/modelforge/civitai/key")
    async def civitai_save_key(request):
        key = (await json_body(request)).get("key", "")
        if not isinstance(key, str) or (key.strip() and not re.fullmatch(r"[\w-]{8,200}", key.strip())):
            raise web.HTTPBadRequest(text="Civitai: that is not an API key (letters and digits, from Civitai → Account settings → API keys).")
        try:
            await in_thread(save_key, key.strip())
            ANSWERS.clear() # Another account may see other models.
        except OSError as error:
            raise web.HTTPBadRequest(text=f"Civitai: the key could not be saved: {error.strerror or error}.") from None
        _key, source = await in_thread(api_key)
        return web.json_response({"set": source is not None, "source": source})
    @routes.post("/modelforge/models/rename")
    async def models_rename(request):
        body = await json_body(request)
        try:
            return web.json_response(await in_thread(rename_model, body.get("kind", ""), body.get("file"), body.get("to"), body.get("companions")))
        except OSError as error:
            raise web.HTTPBadRequest(text=f"Models: can't rename: {error.strerror or error}.") from None
    @routes.delete("/modelforge/models/file")
    async def models_delete(request):
        query = request.rel_url.query
        try:
            return web.json_response(await in_thread(delete_model, query.get("kind", ""), query.get("file"), query.get("batch", ""), query_flag(query, "permanent")))
        except OSError as error:
            raise web.HTTPBadRequest(text=f"Models: can't delete: {error.strerror or error}.") from None
    @routes.post("/modelforge/models/restore")
    async def models_restore(request):
        body = await json_body(request)
        try:
            return web.json_response(await in_thread(restore_model, body.get("kind", ""), body.get("id")))
        except OSError as error:
            raise web.HTTPBadRequest(text=f"Models: can't bring the model back: {error.strerror or error}.") from None
register_routes()
empty_all_trash()
