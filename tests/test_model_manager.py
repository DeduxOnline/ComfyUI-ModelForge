# Managing LoRA files (ModelForge/model_manager.py): Create (Civitai search and download), Update (rename and move) and Delete, through the server
# routes. Civitai is a small stand-in on the local machine that answers like its API, so nothing goes online.
import asyncio
import errno
import hashlib
import json
import os
import shutil
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit
import pytest
from ModelForge import model_info, model_manager
from ModelForge.html_text import html_text
from ModelForge.model_info import info_file, read_info, write_info

NEON = b"neon lora weights"
PNG = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8cfc000000301010018dd8db40000000049454e44ae426082")


def version(number, *, name="v1", model="Neon", kind="LORA", file="neon_style.safetensors", content=NEON, sha=None, base="Illustrious", host=""):
    return {"id": number, "modelId": 30, "name": name, "baseModel": base, "trainedWords": ["neon glow"], "model": {"name": model, "type": kind},
            "availability": "EarlyAccess" if number == 302 else "Public",
            "files": [{"id": number, "name": file, "sizeKB": len(content) / 1024, "primary": True, "type": "Model",
                       "hashes": {"SHA256": (sha or hashlib.sha256(content).hexdigest()).upper()}, "downloadUrl": f"{host}/download/{number}"}],
            "images": [{"url": f"{host}/image/original=true/1.png", "type": "image", "nsfwLevel": 1, "width": 1, "height": 1}]}


class CivitaiStandIn(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def answer(self, status, body, content_type="application/json"):
        data = json.dumps(body).encode() if content_type == "application/json" else body
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        host = f"http://127.0.0.1:{self.server.server_port}"
        url = urlsplit(self.path)
        self.server.requests.append((url.path, parse_qs(url.query), self.headers.get("Authorization")))
        versions = {301: version(301, host=host), 302: version(302, model="Locked", file="locked.safetensors", content=b"locked", host=host),
                    303: version(303, model="Base model", kind="Checkpoint", host=host), 304: version(304, file="bad.safetensors", sha="0" * 64, host=host),
                    305: version(305, file="archive.zip", host=host), 306: version(306, file="slow.safetensors", content=b"s" * 4096, host=host)}
        if url.path == "/api/v1/models" and parse_qs(url.query).get("baseModels") == ["Nope"]:
            return self.answer(400, {"error": "Invalid enum value for baseModels: Nope"})
        if url.path == "/api/v1/models" and "ids" in parse_qs(url.query): # Several model pages at once; Civitai has only Neon's.
            page = {"id": 30, "name": "Neon", "tags": ["neon"], "modelVersions": [{"id": 301, "name": "v1", "baseModel": "Illustrious", "publishedAt": "2026-02-01T00:00:00Z"},
                                                                                  {"id": 311, "name": "v2", "baseModel": "Illustrious", "publishedAt": "2026-03-01T00:00:00Z"}]}
            return self.answer(200, {"items": [page] if "30" in parse_qs(url.query)["ids"][0].split(",") else [], "metadata": {}})
        if url.path == "/api/v1/models":
            item = {"id": 30, "name": "Neon", "type": "LORA", "nsfw": False, "creator": {"username": "maker"}, "stats": {"downloadCount": 5, "thumbsUpCount": 2},
                    "modelVersions": [versions[301], version(310, name="v0", file="neon_old.safetensors", content=b"old", host=host), "junk"]}
            return self.answer(200, {"items": [item, 5, None], "metadata": {"nextCursor": "page2"}})
        if url.path == "/api/v1/models/30": # Neon's page: tags, counts, versions.
            return self.answer(200, {"id": 30, "name": "Neon", "tags": ["neon", "style"], "creator": {"username": "maker"},
                                     "stats": {"downloadCount": 5, "thumbsUpCount": 2, "tippedAmountCount": 1},
                                     "description": "<h1>Neon</h1><p>Use &lt;0.8&gt;<br>or less</p><script>alert(1)</script>",
                                     "modelVersions": [{"id": 301, "name": "v1", "baseModel": "Illustrious", "publishedAt": "2026-02-01T00:00:00Z",
                                                        "description": "<ul><li><p>brighter</p></li></ul>", "files": versions[301]["files"], "images": versions[301]["images"]}]})
        if url.path.startswith("/api/v1/model-versions/"):
            number = int(url.path.rsplit("/", 1)[1])
            return self.answer(200, versions[number]) if number in versions else self.answer(404, {"error": "not found"})
        if url.path.startswith("/download/"):
            number = int(url.path.rsplit("/", 1)[1])
            if number == 302 and self.headers.get("Authorization") != "Bearer goodkey123":
                return self.answer(401, {"error": "login required"})
            if number == 306: # Slow: long enough to be stopped.
                self.send_response(200)
                self.send_header("Content-Length", "4096")
                self.end_headers()
                for _ in range(32):
                    time.sleep(0.05)
                    try:
                        self.wfile.write(b"s" * 128)
                        self.wfile.flush()
                    except OSError:
                        return
                return
            content = {301: NEON, 302: b"locked", 303: NEON, 304: b"not what Civitai says"}[number]
            return self.answer(200, content, "application/octet-stream")
        if url.path.startswith("/image/"):
            return self.answer(200, PNG, "image/png")
        return self.answer(404, {"error": "nope"})


@pytest.fixture
def civitai(monkeypatch):
    """The Civitai stand-in, running; returns the server (server.requests: path, query and Authorization of each request)."""
    server = ThreadingHTTPServer(("127.0.0.1", 0), CivitaiStandIn)
    server.requests = []
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setattr(model_manager, "CIVITAI_API", f"http://127.0.0.1:{server.server_port}/api/v1")
    yield server
    server.shutdown()
    server.server_close()


def download(api, version_id, folder=""):
    status, job = api("POST", "/modelforge/civitai/download", {"kind": "loras", "version_id": version_id, "folder": folder})
    assert status == 200, job
    return model_manager.JOBS[job["id"]]


def test_search_shapes_civitai_answer_and_marks_what_is_here(api, models, civitai):
    models("loras", "mine/neon_style.safetensors", b"another copy, other bytes") # The same file name.
    old = models("loras", "renamed_old.safetensors", b"old") # Civitai's file under another name: known by its hash.
    stat = os.stat(old)
    write_info("loras", "renamed_old.safetensors", {"size": stat.st_size, "mtime": stat.st_mtime, "sha256": hashlib.sha256(b"old").hexdigest()})
    status, body = api("GET", "/modelforge/civitai/search?kind=loras&query=neon&base=Illustrious&sort=Newest&nsfw=1")
    assert status == 200 and body["next"] == "page2" and len(body["items"]) == 1
    item = body["items"][0]
    assert item["name"] == "Neon" and item["creator"] == "maker" and item["downloads"] == 5 and item["url"] == "https://civitai.com/models/30"
    assert [entry["installed"] for entry in item["versions"]] == ["mine/neon_style.safetensors", "renamed_old.safetensors"]
    first = item["versions"][0]
    assert first["base_model"] == "Illustrious" and first["trigger_words"] == ["neon glow"] and first["file"] == {"name": "neon_style.safetensors", "size": len(NEON)}
    assert first["images"][0]["url"].endswith("/image/width=450/1.png")
    path, query, _auth = civitai.requests[-1]
    assert path == "/api/v1/models" and query["types"] == ["LORA", "LoCon", "DoRA"] and query["query"] == ["neon"]
    assert query["baseModels"] == ["Illustrious"] and query["sort"] == ["Newest"] and query["nsfw"] == ["true"]
    api("GET", "/modelforge/civitai/search?sort=Best&cursor=page2")
    assert civitai.requests[-1][1]["sort"] == ["Highest Rated"] and civitai.requests[-1][1]["nsfw"] == ["false"] and civitai.requests[-1][1]["cursor"] == ["page2"]


def known_as(name, content, **civitai):
    """The info of a model file as after its lookup: its sha256, and what Civitai said."""
    stat = os.stat(model_info.model_path("loras", name))
    write_info("loras", name, {"size": stat.st_size, "mtime": stat.st_mtime, "sha256": hashlib.sha256(content).hexdigest(), "civitai": {"found": True, **civitai}})


def test_a_file_known_to_be_another_one_is_not_this_version_by_its_name(api, models, civitai):
    installed = lambda: api("GET", "/modelforge/civitai/search?kind=loras&query=neon")[1]["items"][0]["versions"][0]["installed"]
    models("loras", "neon_style.safetensors", b"the version before")
    assert installed() == "neon_style.safetensors" # Nothing known of it: taken for it by the name.
    known_as("neon_style.safetensors", b"the version before")
    assert installed() is None
    path = models("loras", "neon_style.safetensors", b"put in its place since")
    os.utime(path, (1, 1))
    assert installed() == "neon_style.safetensors" # What was known is of the file before.


def test_a_version_with_the_file_name_of_another_one_is_saved_beside_it(api, models, civitai):
    models("loras", "style/neon_style.safetensors", b"the version before")
    assert api("POST", "/modelforge/civitai/download", {"kind": "loras", "version_id": 301, "folder": "style"})[0] == 409 # It may be the same file.
    known_as("style/neon_style.safetensors", b"the version before")
    job = download(api, 301, "style")
    assert job["status"] == "done" and job["file"] == "style/neon_style_v1.safetensors"
    assert (models.root / "loras" / "style" / "neon_style.safetensors").read_bytes() == b"the version before"
    assert (models.root / "loras" / "style" / "neon_style_v1.safetensors").read_bytes() == NEON
    status, text = api("POST", "/modelforge/civitai/download", {"kind": "loras", "version_id": 301, "folder": "style"})
    assert status == 409 and "neon_style_v1.safetensors is already there" in text


def test_a_card_knows_many_versions_and_has_pictures_of_the_first_ones():
    versions = [{**version(number), "name": f"V{number} 2.9B", "publishedAt": f"2026-01-{number:02d}"} for number in range(1, 31)]
    item = model_manager.search_item({"id": 30, "name": "Neon", "modelVersions": versions})
    assert len(item["versions"]) == 30 and [bool(entry["images"]) for entry in item["versions"]] == [True] * 12 + [False] * 18
    assert item["versions"][0]["model_size"] == "2.9" and item["versions"][29]["published"] == "2026-01-30"


def test_a_shelf_of_the_store_asks_for_its_period_tag_and_creator(api, models, civitai):
    api("GET", "/modelforge/civitai/search?kind=loras&sort=Most%20Downloaded&period=Week&tag=style&creator=maker")
    query = civitai.requests[-1][1]
    assert query["sort"] == ["Most Downloaded"] and query["period"] == ["Week"] and query["tag"] == ["style"] and query["username"] == ["maker"]
    api("GET", "/modelforge/civitai/search?period=Century&tag=%20")
    assert "period" not in civitai.requests[-1][1] and "tag" not in civitai.requests[-1][1]


def test_an_answer_of_civitai_is_kept_a_while_but_not_which_files_are_here(api, models, civitai, monkeypatch):
    url = "/modelforge/civitai/search?kind=loras&query=neon"
    installed = lambda: api("GET", url)[1]["items"][0]["versions"][0]["installed"]
    assert installed() is None
    models("loras", "neon_style.safetensors", NEON)
    assert installed() == "neon_style.safetensors" and len(civitai.requests) == 1 # Asked once; the new file is seen.
    api("POST", "/modelforge/civitai/key", {"key": "goodkey123"}) # Another account: asked again.
    api("GET", url)
    assert len(civitai.requests) == 2
    monkeypatch.setattr(model_manager, "ANSWERS_FOR", 0)
    api("GET", url)
    assert len(civitai.requests) == 3
    monkeypatch.setattr(model_manager, "ANSWERS_KEPT", 2)
    for word in "abc":
        api("GET", f"/modelforge/civitai/search?query={word}")
    assert len(model_manager.ANSWERS) == 2


def test_a_model_page_of_the_store_has_its_texts_as_plain_text(api, models, civitai):
    models("loras", "neon_style.safetensors", NEON)
    status, page = api("GET", "/modelforge/civitai/model?kind=loras&id=30")
    assert status == 200 and page["name"] == "Neon" and page["creator"] == "maker" and page["tags"] == ["neon", "style"] and page["likes"] == 2
    assert page["description"] == "Neon\n\nUse <0.8>\nor less"
    version, = page["versions"]
    assert version["notes"] == "• brighter" and version["published"].startswith("2026-02-01") and version["installed"] == "neon_style.safetensors"
    assert version["images"][0]["page"] == "https://civitai.com/images/1" and "sha256" not in version
    assert api("GET", "/modelforge/civitai/model?kind=loras&id=31")[0] == 404
    for query in ("kind=loras", "kind=loras&id=../30", "kind=loras&id=-1", "kind=text_encoders&id=30", "kind=nope&id=30"):
        assert api("GET", f"/modelforge/civitai/model?{query}")[0] == 400


def test_html_becomes_text():
    assert html_text("<p>a</p><p></p><p></p><div>b   c</div><ul><li>d</li><li><p>e</p></li></ul>") == "a\n\nb c\n\n• d\n• e"
    assert html_text("<style>p{}</style>x &amp; y<img src=x onerror=alert(1)>") == "x & y"
    assert html_text("<pre>steps: 20\n  cfg: 4</pre><table><tr><th>Steps</th><td>20</td></tr></table>") == "steps: 20\ncfg: 4\n\nSteps 20"
    assert html_text(None) == html_text(5) == html_text("") == ""
    assert len(html_text("word " * 100_000)) == 20_000


def test_search_without_civitai_is_a_clear_error(api, models):
    status, text = api("GET", "/modelforge/civitai/search?query=x")
    assert status == 502 and "Civitai could not be reached" in text
    assert api("GET", "/modelforge/civitai/search?kind=embeddings")[0] == 400 # Model kinds only (not embeddings).


def test_download_saves_the_file_its_civitai_data_and_a_preview(api, models, civitai):
    job = download(api, 301, "styles/neon")
    assert job["status"] == "done" and job["file"] == "styles/neon/neon_style.safetensors" and job["done"] == len(NEON)
    folder = models.root / "loras" / "styles" / "neon"
    assert sorted(os.listdir(folder)) == ["neon_style.preview.png", "neon_style.safetensors"] # No .part left.
    assert (folder / "neon_style.safetensors").read_bytes() == NEON and (folder / "neon_style.preview.png").read_bytes() == PNG
    info = read_info("loras", "styles/neon/neon_style.safetensors")
    assert info["sha256"] == hashlib.sha256(NEON).hexdigest() and info["civitai"]["model_name"] == "Neon" and info["civitai"]["base_model"] == "Illustrious"
    status, listing = api("GET", "/modelforge/model-browser?kind=loras") # The browser shows it at once, looked up, with its preview.
    entry = next(entry for entry in listing["files"] if entry["file"] == "styles/neon/neon_style.safetensors")
    assert entry["found"] and entry["checked"] and entry["preview"] and entry["name"] == "Neon - v1" and entry["trigger_words"] == ["neon glow"]
    assert entry["tags"] == ["neon", "style"] and entry["stats"] == {"likes": 2, "downloads": 5, "tips": 1, "comments": 0} and entry["creator"] == "maker"
    assert entry["updated"] == "2026-02-01T00:00:00Z" and entry["newer"] is None # Its page, asked once with the download.
    assert entry["preview_level"] == 1 and entry["undoable"] is True # Civitai's rating of the preview it saved, for Blur NSFW.
    (folder / "neon_style.preview.png").write_bytes(b"my own picture")
    entry = next(entry for entry in api("GET", "/modelforge/model-browser?kind=loras")[1]["files"] if entry["file"] == "styles/neon/neon_style.safetensors")
    assert entry["preview"] and entry["preview_level"] is None # Yours now: never blurred.
    status, body = api("GET", "/modelforge/civitai/downloads")
    assert status == 200 and body["jobs"][0]["status"] == "done" and "path" not in body["jobs"][0]
    assert api("POST", "/modelforge/civitai/download", {"version_id": 301, "folder": "styles/neon"})[0] == 409 # Already there.


def test_downloading_a_model_again_keeps_your_notes_and_star(api, models, civitai):
    write_info("loras", "neon_style.safetensors", {"user": {"notes": "mine"}, "favorite": True, "size": 1, "civitai": {"model_id": 30}}) # Its file was removed outside ModelForge.
    assert download(api, 301)["status"] == "done"
    info = read_info("loras", "neon_style.safetensors")
    assert info["user"] == {"notes": "mine"} and info["favorite"] is True and info["civitai"]["model_name"] == "Neon"


def test_a_download_takes_no_notes_of_another_model_of_the_name(api, models, civitai):
    write_info("loras", "neon_style.safetensors", {"user": {"name": "Other", "trigger_words": "other"}, "favorite": True, "sha256": "abc", "civitai": {"model_id": 5}})
    assert download(api, 301)["status"] == "done"
    info = read_info("loras", "neon_style.safetensors")
    assert not info["user"] and "favorite" not in info and info["civitai"]["model_name"] == "Neon"


def test_a_partial_file_that_cant_go_leaves_a_job_that_can_be_cleared(api, models, civitai, monkeypatch):
    real = os.remove

    def remove(path):
        if str(path).endswith(".part"):
            raise PermissionError(13, "in use")
        real(path)

    monkeypatch.setattr(os, "remove", remove)
    job = download(api, 304)
    assert job["status"] == "error" and job["id"] not in model_manager.TASKS
    assert api("DELETE", f"/modelforge/civitai/downloads?id={job['id']}")[0] == 200 and not model_manager.JOBS


@pytest.mark.parametrize("body, status", [
    ({"version_id": "301"}, 400), ({"version_id": True}, 400), ({"version_id": -1}, 400), ({"version_id": None}, 400),
    ({"version_id": 301, "folder": "../out"}, 400), ({"version_id": 301, "folder": "a//b"}, 400), ({"version_id": 301, "folder": 'a"b'}, 400),
    ({"version_id": 301, "kind": "checkpoints"}, 400), ({"version_id": 303, "kind": "vae"}, 400), ({"version_id": 303}, 400), ({"version_id": 305}, 400), ({"version_id": 999}, 404)])
def test_download_refusals(body, status, api, models, civitai):
    answer = api("POST", "/modelforge/civitai/download", body)
    assert answer[0] == status and answer[1]
    assert not model_manager.JOBS and os.listdir(models.root / "loras") == []


def test_a_download_that_needs_a_key_and_the_key(api, models, civitai):
    job = download(api, 302)
    assert job["status"] == "error" and "API key" in job["error"]
    assert os.listdir(models.root / "loras") == [] # Nothing half-written.
    assert api("POST", "/modelforge/civitai/key", {"key": "not a key!"})[0] == 400
    status, body = api("POST", "/modelforge/civitai/key", {"key": "goodkey123"})
    assert status == 200 and body == {"set": True, "source": "settings"}
    assert api("GET", "/modelforge/civitai/key")[1] == {"set": True, "source": "settings"} # The key itself never goes back to the browser.
    assert download(api, 302)["status"] == "done"
    assert os.path.isfile(models.root / "loras" / "locked.safetensors")
    assert ("/download/302", {}, "Bearer goodkey123") in civitai.requests
    assert all(auth is None for path, _query, auth in civitai.requests if path.startswith("/image/")) # Images need no key: none is sent.
    assert api("POST", "/modelforge/civitai/key", {"key": ""})[1] == {"set": False, "source": None}
    assert not os.path.exists(model_manager.KEY_FILE)


def test_the_key_goes_only_to_civitai(monkeypatch):
    monkeypatch.setenv("CIVITAI_API_KEY", "envkey1234")
    monkeypatch.setattr(model_manager, "CIVITAI_API", "https://civitai.com/api/v1")
    assert model_manager.api_key() == ("envkey1234", "environment")
    assert model_manager.auth_headers("https://civitai.com/api/download/models/1") == {"Authorization": "Bearer envkey1234"}
    for url in ("https://example.com/file", "http://civitai.com/api", "https://civitai.com.evil.net/x", "https://image.civitai.com/x.png"):
        assert model_manager.auth_headers(url) == {}


def test_a_damaged_download_is_not_kept(api, models, civitai):
    job = download(api, 304)
    assert job["status"] == "error" and "damaged" in job["error"]
    assert os.listdir(models.root / "loras") == []
    assert not os.path.exists(info_file("loras", "bad.safetensors"))


def test_a_download_can_be_stopped(models, civitai):
    async def run():
        job = model_manager.JOBS[(await model_manager.start_download("loras", 306))["id"]] # The live job (the answer is a copy).
        for _ in range(500):
            if job["done"] or job["status"] != "downloading":
                break
            await asyncio.sleep(0.01)
        assert job["status"] == "downloading" and 0 < job["done"] < 4096
        model_manager.cancel_download(job["id"])
        await asyncio.gather(*model_manager.TASKS.values(), return_exceptions=True)
        return job
    job = asyncio.run(run())
    assert job["status"] == "cancelled" and os.listdir(models.root / "loras") == []
    model_manager.cancel_download(job["id"]) # A finished one is cleared from the list.
    assert job["id"] not in model_manager.JOBS


def test_downloads_list_and_clear(api, models, civitai):
    assert api("GET", "/modelforge/civitai/downloads")[1] == {"jobs": []}
    job = download(api, 301)
    assert api("DELETE", f"/modelforge/civitai/downloads?id={job['id']}")[0] == 200
    assert api("GET", "/modelforge/civitai/downloads")[1] == {"jobs": []}
    assert api("DELETE", "/modelforge/civitai/downloads?id=nope")[0] == 404


def test_rename_moves_the_file_with_its_preview_and_info(api, models):
    path = models("loras", "style/ink.safetensors", b"ink")
    for ending in (".preview.png", ".civitai.info"):
        with open(path[:-len(".safetensors")] + ending, "wb") as file:
            file.write(b"x")
    models("loras", "style/keep.safetensors")
    stat = os.stat(path)
    write_info("loras", "style/ink.safetensors", {"user": {"notes": "mine"}, "size": stat.st_size, "mtime": stat.st_mtime, "sha256": "abc"})
    status, body = api("POST", "/modelforge/models/rename", {"kind": "loras", "file": "style/ink.safetensors", "to": "ink/ink v2"})
    assert status == 200 and body == {"renamed": "style/ink.safetensors", "to": os.path.normpath("ink/ink v2.safetensors"), "companions": [".preview.png", ".civitai.info"]}
    loras = models.root / "loras"
    assert sorted(os.listdir(loras / "ink")) == ["ink v2.civitai.info", "ink v2.preview.png", "ink v2.safetensors"]
    assert os.listdir(loras / "style") == ["keep.safetensors"]
    assert read_info("loras", "ink/ink v2.safetensors")["user"] == {"notes": "mine"} and read_info("loras", "style/ink.safetensors") == {}
    listing = {entry["file"]: entry for entry in api("GET", "/modelforge/model-browser?kind=loras")[1]["files"]}
    assert listing["ink/ink v2.safetensors"]["preview"] and "style/ink.safetensors" not in listing
    assert api("POST", "/modelforge/models/rename", {"kind": "loras", "file": "ink/ink v2.safetensors", "to": "ink v3.safetensors"})[0] == 200
    assert not os.path.exists(loras / "ink") # The folder left empty went too.


@pytest.mark.parametrize("body, status", [
    ({"file": "a.safetensors", "to": "b"}, 409), ({"file": "a.safetensors", "to": "b.ckpt"}, 400), ({"file": "a.safetensors", "to": "../b"}, 400),
    ({"file": "a.safetensors", "to": ""}, 400), ({"file": "a.safetensors", "to": None}, 400), ({"file": "a.safetensors", "to": "c:d"}, 400),
    ({"file": "nope.safetensors", "to": "c"}, 404), ({"file": "../a.safetensors", "to": "c"}, 400), ({"file": 5, "to": "c"}, 400),
    ({"file": "a.safetensors", "to": "c", "kind": "embeddings"}, 400), ({"file": "a.safetensors", "to": "con"}, 400),
    ({"file": "con", "to": "c"}, 400), ({"file": "C:/Windows/win.ini", "to": "c"}, 400)])
def test_rename_refusals(body, status, api, models):
    models("loras", "a.safetensors", b"a")
    models("loras", "b.safetensors", b"b")
    answer = api("POST", "/modelforge/models/rename", {"kind": "loras", **body})
    assert answer[0] == status and answer[1]
    assert sorted(os.listdir(models.root / "loras")) == ["a.safetensors", "b.safetensors"]


def test_rename_to_its_own_name_changes_nothing(api, models):
    models("loras", "a.safetensors", b"a")
    assert api("POST", "/modelforge/models/rename", {"kind": "loras", "file": "a.safetensors", "to": "a"})[1] == {"renamed": "a.safetensors", "to": "a.safetensors", "companions": []}
    assert os.listdir(models.root / "loras") == ["a.safetensors"]


def test_a_preview_in_the_way_stops_the_rename(api, models):
    models("loras", "a.safetensors", b"a")
    models("loras", "a.preview.png", b"p")
    models("loras", "b.preview.png", b"someone else's")
    assert api("POST", "/modelforge/models/rename", {"kind": "loras", "file": "a.safetensors", "to": "b"})[0] == 409
    assert sorted(os.listdir(models.root / "loras")) == ["a.preview.png", "a.safetensors", "b.preview.png"]


def test_delete_removes_the_file_its_companions_and_info(api, models):
    path = models("loras", "old/x.safetensors", b"x")
    models("loras", "old/x.preview.jpg", b"p")
    models("loras", "old/x.metadata.json", b"{}")
    models("loras", "keep.safetensors", b"k")
    write_info("loras", "old/x.safetensors", {"user": {"notes": "n"}})
    status, body = api("DELETE", "/modelforge/models/file?kind=loras&file=old/x.safetensors")
    assert status == 200 and body["deleted"] == "old/x.safetensors" and body["files"] == ["x.safetensors", "x.preview.jpg", "x.metadata.json"]
    assert os.listdir(models.root / "loras") == ["keep.safetensors"] and not os.path.exists(path)
    assert not os.path.exists(info_file("loras", "old/x.safetensors"))
    assert api("DELETE", "/modelforge/models/file?kind=loras&file=old/x.safetensors")[0] == 404
    for query in ("kind=loras&file=../keep.safetensors", "kind=loras", "kind=vae&file=keep.safetensors", "file=keep.safetensors"):
        assert api("DELETE", f"/modelforge/models/file?{query}")[0] in (400, 404)
    assert os.listdir(models.root / "loras") == ["keep.safetensors"]


@pytest.mark.parametrize("kind", ["checkpoints", "diffusion_models"])
def test_checkpoints_and_diffusion_models_too(kind, api, models, civitai):
    status, body = api("GET", f"/modelforge/civitai/search?kind={kind}&query=x")
    assert status == 200 and civitai.requests[-1][1]["types"] == ["Checkpoint"] # Civitai has diffusion models as Checkpoints.
    job = download_kind(api, kind, 303)
    assert job["status"] == "done" and job["file"] == "base/neon_style.safetensors"
    assert read_info(kind, "base/neon_style.safetensors")["civitai"]["model_name"] == "Base model"
    assert api("POST", "/modelforge/models/rename", {"kind": kind, "file": "base/neon_style.safetensors", "to": "studio"})[1]["to"] == "studio.safetensors"
    assert sorted(os.listdir(models.root / kind)) == ["studio.preview.png", "studio.safetensors"]
    assert api("DELETE", f"/modelforge/models/file?kind={kind}&file=studio.safetensors")[0] == 200
    assert os.listdir(models.root / kind) == []


def download_kind(api, kind, version_id):
    status, job = api("POST", "/modelforge/civitai/download", {"kind": kind, "version_id": version_id, "folder": "base"})
    assert status == 200, job
    return model_manager.JOBS[job["id"]]


def test_civitai_refusing_a_filter_is_a_400(api, models, civitai):
    status, text = api("GET", "/modelforge/civitai/search?base=Nope")
    assert status == 400 and text.startswith("Civitai refused the search:") and "baseModels" in text


def test_downloads_go_to_the_folder_named_like_the_kind(models, tmp_path, monkeypatch):
    unet = tmp_path / "unet"
    unet.mkdir()
    monkeypatch.setitem(model_manager.folder_paths.folder_names_and_paths, "diffusion_models",
                        ([str(unet), str(models.root / "diffusion_models")], model_manager.folder_paths.supported_pt_extensions))
    assert model_manager.download_root("diffusion_models") == str(models.root / "diffusion_models") # Not the older models/unet listed first.
    assert model_manager.download_root("loras") == str(models.root / "loras")


def test_model_favorites_go_with_the_file(api, models):
    models("loras", "style/ink.safetensors", b"ink")
    favorite = lambda: {entry["file"] for entry in api("GET", "/modelforge/model-browser?kind=loras")[1]["files"] if entry["favorite"]}
    assert favorite() == set()
    assert api("POST", "/modelforge/model-favorite", {"kind": "loras", "file": "style/ink.safetensors", "favorite": True})[1] == {"file": "style/ink.safetensors", "favorite": True}
    assert favorite() == {"style/ink.safetensors"}
    api("GET", "/modelforge/model-info?kind=loras&file=style/ink.safetensors") # Hashed and looked up (offline): the star stays.
    assert favorite() == {"style/ink.safetensors"}
    assert api("POST", "/modelforge/models/rename", {"kind": "loras", "file": "style/ink.safetensors", "to": "ink"})[0] == 200
    assert favorite() == {"ink.safetensors"} # Moved with its info.
    with open(models.root / "loras" / "ink.safetensors", "ab") as file:
        file.write(b" changed") # A changed file starts its Civitai data over, not your star.
    api("GET", "/modelforge/model-info?kind=loras&file=ink.safetensors")
    assert favorite() == {"ink.safetensors"}
    assert api("POST", "/modelforge/model-favorite", {"kind": "loras", "file": "ink.safetensors", "favorite": False})[0] == 200
    assert favorite() == set()
    for body, status in (({"kind": "loras", "file": "nope.safetensors", "favorite": True}, 404), ({"kind": "loras", "file": "ink.safetensors", "favorite": 1}, 400),
                         ({"kind": "nope", "file": "ink.safetensors", "favorite": True}, 404), ({"kind": "loras", "file": 5, "favorite": True}, 404)):
        assert api("POST", "/modelforge/model-favorite", body)[0] == status


@pytest.mark.parametrize("kind", ["vae", "text_encoders"])
def test_vae_and_text_encoders_are_renamed_moved_and_deleted(api, models, kind):
    models(kind, "t5xxl.safetensors", b"encoder")
    assert api("POST", "/modelforge/models/rename", {"kind": kind, "file": "t5xxl.safetensors", "to": "flux/t5xxl"})[1]["to"] == os.path.normpath("flux/t5xxl.safetensors")
    assert os.path.isfile(models.root / kind / "flux" / "t5xxl.safetensors")
    assert api("DELETE", f"/modelforge/models/file?kind={kind}&file=flux/t5xxl.safetensors")[0] == 200
    assert not os.path.exists(models.root / kind / "flux" / "t5xxl.safetensors")


def test_text_encoders_are_not_searched_or_downloaded_on_civitai(api, models, civitai):
    status, text = api("GET", "/modelforge/civitai/search?kind=text_encoders&query=t5")
    assert status == 400 and "no model type" in text
    assert api("POST", "/modelforge/civitai/download", {"kind": "text_encoders", "version_id": 301})[0] == 400
    assert not [path for path, _query, _auth in civitai.requests if path.startswith("/api/")] # Refused before asking Civitai.
    status, body = api("GET", "/modelforge/civitai/search?kind=vae&query=neon") # VAEs are: Civitai's VAE type.
    assert status == 200 and civitai.requests[-1][1]["types"] == ["VAE"]


def test_a_delete_is_undone_with_the_files_and_the_info(api, models):
    models("loras", "old/x.safetensors", b"x")
    models("loras", "old/x.preview.jpg", b"p")
    write_info("loras", "old/x.safetensors", {"user": {"notes": "mine"}})
    undo = api("DELETE", "/modelforge/models/file?kind=loras&file=old/x.safetensors")[1]["undo"]
    assert os.listdir(models.root / "loras") == [] and os.path.isdir(models.root / ".modelforge_trash" / undo) # Next to the model folder.
    status, body = api("POST", "/modelforge/models/restore", {"kind": "loras", "id": undo})
    assert status == 200 and body == {"restored": "old/x.safetensors"}
    assert sorted(os.listdir(models.root / "loras" / "old")) == ["x.preview.jpg", "x.safetensors"]
    assert read_info("loras", "old/x.safetensors")["user"]["notes"] == "mine"
    assert api("POST", "/modelforge/models/restore", {"kind": "loras", "id": undo})[0] == 404 # Once.
    undo = api("DELETE", "/modelforge/models/file?kind=loras&file=old/x.safetensors")[1]["undo"]
    assert api("POST", "/modelforge/models/restore", {"kind": "vae", "id": undo})[0] == 400 # Another kind's model.
    models("loras", "old/x.safetensors", b"new")
    assert api("POST", "/modelforge/models/restore", {"kind": "loras", "id": undo})[0] == 409 # Taken again: not overwritten.
    for body in ({"kind": "loras", "id": "../x"}, {"kind": "loras", "id": 5}, {"kind": "loras"}, {"kind": "nope", "id": undo}):
        assert api("POST", "/modelforge/models/restore", body)[0] == 400


def test_an_undo_overwrites_no_preview_and_misses_no_model(api, models):
    models("loras", "x.safetensors", b"x")
    models("loras", "x.png", b"old")
    undo = api("DELETE", "/modelforge/models/file?kind=loras&file=x.safetensors")[1]["undo"]
    preview = models("loras", "x.png", b"new") # Of an x.gguf that came meanwhile.
    status, answer = api("POST", "/modelforge/models/restore", {"kind": "loras", "id": undo})
    assert status == 409 and "x.png" in answer and os.listdir(models.root / "loras") == ["x.png"]
    os.remove(preview)
    os.remove(models.root / ".modelforge_trash" / undo / "x.safetensors")
    assert api("POST", "/modelforge/models/restore", {"kind": "loras", "id": undo})[0] == 404
    assert os.path.isfile(models.root / ".modelforge_trash" / undo / "x.png") # What is left stays there.


def test_the_deletes_of_another_running_comfyui_stay(api, models, monkeypatch):
    models("loras", "x.safetensors", b"x")
    parent = model_manager.psutil.Process(os.getppid()) # Stands for the other ComfyUI: a process that runs.
    monkeypatch.setattr(model_manager, "OWNER", [parent.pid, parent.create_time()])
    undo = api("DELETE", "/modelforge/models/file?kind=loras&file=x.safetensors")[1]["undo"]
    monkeypatch.undo()
    trash = models.root / ".modelforge_trash"
    model_manager.kept_deletes.clear()
    model_manager.empty_trash(str(trash))
    assert os.listdir(trash) == [undo]
    meta = json.loads((trash / undo / "meta.json").read_text(encoding="utf-8"))
    (trash / undo / "meta.json").write_text(json.dumps({**meta, "owner": [parent.pid, 1.0]}), encoding="utf-8") # It ended: another process has its number.
    model_manager.empty_trash(str(trash))
    assert os.listdir(trash) == []


def test_the_model_trash_keeps_the_last_deletes_and_empties_at_start(api, models, monkeypatch):
    monkeypatch.setattr(model_manager, "TRASH_KEPT", 2)
    undo = []
    for name in ("a", "b", "c"):
        models("loras", f"{name}.safetensors", b"x")
        undo.append(api("DELETE", f"/modelforge/models/file?kind=loras&file={name}.safetensors")[1]["undo"])
    assert sorted(os.listdir(models.root / ".modelforge_trash")) == sorted(undo[1:]) # The oldest is gone for good.
    model_manager.empty_all_trash()
    assert os.listdir(models.root / ".modelforge_trash") == []
    assert api("POST", "/modelforge/models/restore", {"kind": "loras", "id": undo[2]})[0] == 404


def test_a_batch_of_deletes_is_kept_together(api, models, monkeypatch):
    monkeypatch.setattr(model_manager, "TRASH_KEPT", 2)
    undo = []
    for name in ("a", "b", "c", "d"):
        models("loras", f"{name}.safetensors", b"x")
        undo.append(api("DELETE", f"/modelforge/models/file?kind=loras&file={name}.safetensors&batch=one")[1]["undo"])
    assert sorted(os.listdir(models.root / ".modelforge_trash")) == sorted(undo) # More than TRASH_KEPT, all still there.
    assert all(api("POST", "/modelforge/models/restore", {"kind": "loras", "id": trash_id})[0] == 200 for trash_id in undo)


@pytest.mark.parametrize("change", ["delete", "rename"])
def test_a_file_that_cant_be_moved_leaves_the_model_as_it_was(change, api, models, monkeypatch):
    models("loras", "x.safetensors", b"x")
    models("loras", "x.preview.png", b"p")
    real = os.replace

    def replace(source, destination):
        if str(source).endswith(".preview.png"):
            raise PermissionError(13, "in use")
        real(source, destination)

    monkeypatch.setattr(os, "replace", replace)
    if change == "delete":
        status, _ = api("DELETE", "/modelforge/models/file?kind=loras&file=x.safetensors")
    else:
        status, _ = api("POST", "/modelforge/models/rename", {"kind": "loras", "file": "x.safetensors", "to": "y"})
    assert status == 400 and sorted(os.listdir(models.root / "loras")) == ["x.preview.png", "x.safetensors"]


def test_a_move_back_that_fails_keeps_the_file_in_the_trash(api, models, monkeypatch):
    models("loras", "x.safetensors", b"x")
    models("loras", "x.preview.png", b"p")
    real = os.replace

    def replace(source, destination):
        if str(source).endswith(".preview.png") or ".modelforge_trash" in str(source):
            raise PermissionError(13, "in use")
        real(source, destination)

    monkeypatch.setattr(os, "replace", replace)
    status, _ = api("DELETE", "/modelforge/models/file?kind=loras&file=x.safetensors")
    model_manager.empty_all_trash()
    kept = [name for _root, _folders, files in os.walk(models.root / ".modelforge_trash") for name in files]
    assert status == 400 and "x.safetensors" in kept


def test_files_another_model_of_the_name_uses_stay(api, models):
    models("loras", "x.safetensors", b"x")
    models("loras", "x.gguf", b"g")
    models("loras", "x.preview.png", b"p")
    assert api("DELETE", "/modelforge/models/file?kind=loras&file=x.safetensors")[0] == 200
    assert sorted(os.listdir(models.root / "loras")) == ["x.gguf", "x.preview.png"]


def looked_up(models, name, model_id, checked, version_id=301):
    stat = os.stat(models("loras", name))
    civitai = {"found": True, "model_id": model_id, "version_id": version_id, "model_name": "Neon", "details_checked": checked,
               "versions": [{"id": 301, "name": "v1", "base_model": "Illustrious", "published": "2026-02-01T00:00:00Z"}]}
    write_info("loras", name, {"user": {"notes": "mine"}, "size": stat.st_size, "mtime": stat.st_mtime, "civitai": civitai})


def test_the_start_asks_civitai_for_newer_versions_of_known_models(api, models, civitai):
    looked_up(models, "a.safetensors", 30, 1)
    looked_up(models, "copy.safetensors", 30, 1)
    looked_up(models, "gone.safetensors", 31, 1) # Its page is no longer on Civitai.
    looked_up(models, "today.safetensors", 32, time.time()) # Asked today.
    models("loras", "never.safetensors") # Not looked up: not hashed here.
    status, answer = api("POST", "/modelforge/civitai/updates", {})
    assert status == 200 and answer["checked"] == 2
    assert answer["newer"] == [{"kind": "loras", "file": name, "version": "v2"} for name in ("a.safetensors", "copy.safetensors")]
    path, query, _auth = civitai.requests[0]
    assert len(civitai.requests) == 1 and path == "/api/v1/models" and query["ids"] == ["30,31"] and query["nsfw"] == ["true"]
    entries = {entry["file"]: entry for entry in api("GET", "/modelforge/model-browser?kind=loras")[1]["files"]}
    assert entries["a.safetensors"]["newer"]["name"] == "v2" and entries["gone.safetensors"]["newer"] is None and entries["gone.safetensors"]["found"]
    assert read_info("loras", "a.safetensors")["user"] == {"notes": "mine"} and read_info("loras", "never.safetensors") == {}
    assert api("POST", "/modelforge/civitai/updates", {})[1] == {"checked": 0, "newer": []} and len(civitai.requests) == 1 # A restart asks nothing.


def test_check_now_asks_about_every_known_model_and_says_when_it_cant(api, models, civitai, monkeypatch):
    looked_up(models, "today.safetensors", 30, time.time()) # Asked today: the start leaves it alone.
    assert api("POST", "/modelforge/civitai/updates", {})[1] == {"checked": 0, "newer": []}
    news = [{"kind": "loras", "file": "today.safetensors", "version": "v2"}]
    assert api("POST", "/modelforge/civitai/updates", {"again": True})[1] == {"checked": 1, "newer": news}

    async def unreachable(*_args, **_kwargs):
        raise model_manager.web.HTTPBadGateway(text="no network")

    monkeypatch.setattr(model_manager, "civitai_json", unreachable)
    status, text = api("POST", "/modelforge/civitai/updates", {"again": True})
    assert status == 502 and "could not be reached" in str(text)


def test_check_now_says_how_many_models_civitai_did_not_answer_for(api, models, civitai, monkeypatch):
    for number, name in enumerate("abcd"):
        looked_up(models, f"{name}.safetensors", 30 + number, 1)
    monkeypatch.setattr(model_manager, "UPDATES_AT_ONCE", 1)
    real, calls = model_manager.civitai_json, []

    async def first_only(*args):
        calls.append(args)
        if len(calls) > 1:
            raise model_manager.web.HTTPBadGateway(text="no network")
        return await real(*args)

    monkeypatch.setattr(model_manager, "civitai_json", first_only)
    status, answer = api("POST", "/modelforge/civitai/updates", {"again": True})
    assert status == 200 and answer["checked"] == 1 and answer["unchecked"] == 3 and len(calls) == 3 # The fourth wasn't asked for any more.


def test_news_no_page_got_is_told_to_the_next_one(api, models, civitai):
    looked_up(models, "a.safetensors", 30, 1)
    news = [{"kind": "loras", "file": "a.safetensors", "version": "v2"}]
    assert asyncio.run(model_manager.check_updates()) == {"checked": 1, "newer": news} # As for a page reloaded meanwhile: nobody got it.
    assert api("POST", "/modelforge/civitai/updates", {})[1] == {"checked": 0, "newer": news}
    assert api("POST", "/modelforge/civitai/updates", {})[1] == {"checked": 0, "newer": []} # Once.


def test_an_info_file_that_cant_be_written_doesnt_stop_the_check(api, models, civitai, monkeypatch):
    looked_up(models, "a.safetensors", 30, 1)
    looked_up(models, "b.safetensors", 30, 1)
    real = model_info.write_info

    def write(kind, name, info):
        if name == "a.safetensors":
            raise PermissionError(13, "read-only")
        real(kind, name, info)

    monkeypatch.setattr(model_info, "write_info", write)
    status, answer = api("POST", "/modelforge/civitai/updates", {})
    assert status == 200 and [item["file"] for item in answer["newer"]] == ["b.safetensors"]


def test_a_newer_version_that_is_here_is_no_news(api, models, civitai):
    looked_up(models, "a.safetensors", 30, 1)
    looked_up(models, "a v2.safetensors", 30, time.time(), version_id=311)
    assert api("POST", "/modelforge/civitai/updates", {})[1] == {"checked": 1, "newer": []}
    entry = next(entry for entry in api("GET", "/modelforge/model-browser?kind=loras")[1]["files"] if entry["file"] == "a.safetensors")
    assert entry["newer"]["id"] == 311 # The browser shows the two as versions of one model.


def test_a_start_without_civitai_keeps_what_was_known(api, models):
    looked_up(models, "a.safetensors", 30, 1)
    assert api("POST", "/modelforge/civitai/updates", {}) == (200, {"checked": 0, "newer": []})
    assert read_info("loras", "a.safetensors")["civitai"]["details_checked"] == 1 # Asked again at the next start.


def test_a_folder_typed_in_other_letter_case_gives_the_name_comfyui_lists(api, models):
    models("loras", "Style/old.safetensors")
    models("loras", "ink.safetensors")
    moved = api("POST", "/modelforge/models/rename", {"kind": "loras", "file": "ink.safetensors", "to": "style/ink"})[1]
    assert moved["to"] in model_manager.folder_paths.get_filename_list("loras") # On Windows Style\ink.safetensors, not style\ink.


def test_a_lookup_keeps_what_was_saved_meanwhile_and_skips_a_renamed_file(models):
    path = models("loras", "x.safetensors")
    stat = os.stat(path)
    write_info("loras", "x.safetensors", {"size": stat.st_size, "mtime": stat.st_mtime, "preview": {"nsfwLevel": 16, "size": 3}, "favorite": True})
    lookup = {"size": stat.st_size, "mtime": stat.st_mtime, "sha256": "abc", "civitai": {"found": False, "checked": 1}, "favorite": False, "user": {}}
    saved = model_info.store_lookup("loras", "x.safetensors", lookup)
    assert saved["preview"]["nsfwLevel"] == 16 and saved["favorite"] is True and saved["sha256"] == "abc" # The lookup's own fields only.
    os.rename(path, path.replace("x.", "y."))
    model_manager.folder_paths.filename_list_cache.clear()
    model_info.store_lookup("loras", "x.safetensors", {**lookup, "sha256": "new"})
    assert read_info("loras", "x.safetensors")["sha256"] == "abc" # Gone meanwhile: nothing written under the old name.


def test_downloading_a_model_again_keeps_the_level_of_its_preview(api, models, civitai):
    write_info("loras", "neon_style.safetensors", {"preview": {"nsfwLevel": 16, "size": 3}})
    models("loras", "neon_style.preview.png", b"own")
    assert download(api, 301)["status"] == "done"
    assert read_info("loras", "neon_style.safetensors")["preview"] == {"nsfwLevel": 16, "size": 3}


def test_undoing_a_move_next_to_another_model_of_the_name_takes_the_files_back(api, models):
    models("loras", "a/x.safetensors", b"x")
    models("loras", "a/x.preview.png", b"p")
    models("loras", "b/x.gguf", b"g")
    rename = lambda **body: api("POST", "/modelforge/models/rename", {"kind": "loras", **body})[1]
    moved = rename(file="a/x.safetensors", to="b/x.safetensors")
    assert moved["companions"] == [".preview.png"]
    rename(file=moved["to"], to="a/x.safetensors", companions=moved["companions"])
    assert sorted(os.listdir(models.root / "loras" / "a")) == ["x.preview.png", "x.safetensors"] and os.listdir(models.root / "loras" / "b") == ["x.gguf"]


def test_lists_of_other_packs_over_the_same_folder_still_work_after_a_delete(api, models, monkeypatch):
    models("diffusion_models", "flux/last.safetensors")
    models("diffusion_models", "x.gguf")
    folders = model_manager.folder_paths
    monkeypatch.setitem(folders.folder_names_and_paths, "unet_gguf", ([str(models.root / "diffusion_models")], {".gguf"})) # As ComfyUI-GGUF does.
    assert folders.get_filename_list("unet_gguf") == ["x.gguf"]
    assert api("DELETE", "/modelforge/models/file?kind=diffusion_models&file=flux/last.safetensors")[0] == 200
    assert folders.get_filename_list("unet_gguf") == ["x.gguf"] # Its list remembered the folder flux, which went.


def test_without_a_trash_a_model_in_use_keeps_its_files(api, models, monkeypatch):
    models("loras", "x.safetensors", b"x")
    models("loras", "x.preview.png", b"p")
    monkeypatch.setattr(model_manager, "new_trash", lambda root, source: None)
    real, used = os.remove, {"x.safetensors"}

    def remove(path):
        if os.path.basename(path) in used:
            raise PermissionError(13, "in use")
        real(path)

    monkeypatch.setattr(os, "remove", remove)
    assert api("DELETE", "/modelforge/models/file?kind=loras&file=x.safetensors&permanent=1")[0] == 400
    assert sorted(os.listdir(models.root / "loras")) == ["x.preview.png", "x.safetensors"]
    used.clear()
    assert api("DELETE", "/modelforge/models/file?kind=loras&file=x.safetensors")[0] == 409 # The question promised ↶ Undo: asked again first.
    assert sorted(os.listdir(models.root / "loras")) == ["x.preview.png", "x.safetensors"]
    status, body = api("DELETE", "/modelforge/models/file?kind=loras&file=x.safetensors&permanent=1")
    assert status == 200 and "undo" not in body and os.listdir(models.root / "loras") == []


def test_a_copy_to_another_drive_goes_when_the_original_cant(models, tmp_path, monkeypatch):
    source, target = models("loras", "x.safetensors", b"x"), str(tmp_path / "target.safetensors")

    def replace(_source, _destination):
        raise OSError(errno.EXDEV, "another drive")

    def copy_only(source, destination):
        shutil.copyfile(source, destination)
        raise PermissionError(13, "in use")

    monkeypatch.setattr(os, "replace", replace)
    monkeypatch.setattr(shutil, "move", copy_only)
    with pytest.raises(PermissionError):
        model_manager.move(source, target)
    assert os.path.isfile(source) and not os.path.exists(target)


def test_a_download_being_saved_is_not_stopped(monkeypatch):
    monkeypatch.setitem(model_manager.JOBS, "j", {"id": "j", "status": "downloading", "path": "x"})
    monkeypatch.setattr(model_manager, "SAVING", {"j"})
    assert model_manager.cancel_download("j")["status"] == "downloading" and "j" in model_manager.JOBS
