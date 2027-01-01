# Model info and the model browsers (ModelForge/model_info.py): the info files, Civitai data, card data, local previews and the server routes. Civitai
# is replaced by a stand-in, so the tests never go online.
import hashlib
import json
import os
import pytest
from urllib.parse import quote
from aiohttp import web
from ModelForge import model_info
from ModelForge.model_info import browser_entry, civitai_summary, info_file, local_preview, read_info, sha256_of, thumbnail, write_info

CIVITAI_VERSION = {
    "id": 22, "modelId": 11, "name": "v2", "baseModel": "Illustrious", "trainedWords": ["ink style"],
    "description": "<p>Softer <b>edges</b></p><script>bad()</script>",
    "model": {"name": "Ink", "type": "LORA"},
    "images": [{"url": f"https://image.civitai.com/x/original=true/{index}.jpeg", "type": "image", "nsfwLevel": index, "width": 1, "height": 1} for index in range(15)],
}


@pytest.fixture
def civitai(monkeypatch):
    """Civitai stand-in: answers with CIVITAI_VERSION and counts the lookups."""
    calls = []

    async def lookup(sha256):
        calls.append(sha256)
        return {**civitai_summary(CIVITAI_VERSION), "checked": 1.0}
    monkeypatch.setattr(model_info, "civitai_lookup", lookup)
    return calls


def test_info_files_stay_inside_the_info_folder():
    assert info_file("loras", "style/a.safetensors").endswith(os.path.join("loras", "style", "a.safetensors.json"))
    with pytest.raises(web.HTTPBadRequest):
        info_file("loras", "../../outside")


def test_info_round_trip_and_missing_info():
    write_info("vae", "x.safetensors", {"user": {"notes": "ünïcode"}})
    assert read_info("vae", "x.safetensors") == {"user": {"notes": "ünïcode"}}
    assert read_info("vae", "never.safetensors") == {}


def test_an_info_file_that_cant_be_read_is_not_written_over(api, models):
    models("loras", "cut.safetensors")
    write_info("loras", "cut.safetensors", {"user": {"notes": "mine"}})
    path = info_file("loras", "cut.safetensors")
    with open(path, "r+", encoding="utf-8") as file:
        file.truncate(20) # Cut short by a full disk, or a slip in an editor.
    with open(path, encoding="utf-8") as file:
        damaged = file.read()
    status, answer = api("POST", "/modelforge/model-favorite", {"kind": "loras", "file": "cut.safetensors", "favorite": True})
    assert status == 409 and "cut.safetensors.json" in answer
    status, answer = api("GET", "/modelforge/model-info?kind=loras&file=cut.safetensors") # Model info still opens, and says why nothing is saved.
    assert status == 200 and answer["sha256"] and "cut.safetensors.json" in answer["not_refreshed"]
    with open(path, encoding="utf-8") as file:
        assert file.read() == damaged
    os.remove(path)
    assert api("POST", "/modelforge/model-favorite", {"kind": "loras", "file": "cut.safetensors", "favorite": True})[0] == 200


def test_a_write_cut_short_keeps_the_old_info():
    write_info("vae", "kept.safetensors", {"user": {"notes": "mine"}})
    with pytest.raises(UnicodeEncodeError):
        write_info("vae", "kept.safetensors", {"user": {"notes": "half an emoji: \ud83d"}})
    assert read_info("vae", "kept.safetensors") == {"user": {"notes": "mine"}}


def test_sha256_of_a_file(tmp_path):
    path = tmp_path / "f.bin"
    path.write_bytes(b"abc" * 1000)
    assert sha256_of(str(path)) == hashlib.sha256(b"abc" * 1000).hexdigest()


def test_civitai_summary_and_thumbnails():
    summary = civitai_summary(CIVITAI_VERSION)
    assert summary["model_name"] == "Ink" and summary["version_name"] == "v2" and summary["base_model"] == "Illustrious"
    assert summary["trigger_words"] == ["ink style"] and summary["url"] == "https://civitai.com/models/11?modelVersionId=22"
    assert len(summary["images"]) == 12
    assert summary["images"][0]["url"].endswith("/width=450/0.jpeg") and summary["images"][0]["full"].endswith("/original=true/0.jpeg")
    assert thumbnail("https://a/original=true/b.png") == "https://a/width=450/b.png"


def test_civitai_summary_keeps_how_each_image_was_made():
    meta = {"prompt": "1girl, solo", "negativePrompt": "lowres", "seed": 3032258275, "steps": 30, "cfgScale": 4, "sampler": "Euler a", "Model": "base",
            "hashes": {"model": "x"}, "resources": [{"name": "a"}], "Size": "", "Clip skip": True, "VAE": None}
    version = {**CIVITAI_VERSION, "images": [{"url": "https://image.civitai.com/x/original=true/64739376.jpeg", "type": "image", "hasMeta": True, "meta": meta},
                                             {"url": "https://image.civitai.com/x/original=true/name.jpeg", "hasMeta": False, "meta": None}, "junk"]}
    first, second = civitai_summary(version)["images"]
    assert first["meta"] == {"prompt": "1girl, solo", "negativePrompt": "lowres", "seed": 3032258275, "steps": 30, "cfgScale": 4, "sampler": "Euler a", "Model": "base"}
    assert first["page"] == "https://civitai.com/images/64739376" and first["hasMeta"] is True
    assert second["meta"] == {} and second["page"] is None # No number in the file name: no page link.


def test_damaged_image_meta_in_an_info_file_is_cleaned():
    info = model_info.clean_info({"civitai": {"images": [{"url": "u", "meta": {"seed": [1], "prompt": {"a": 1}, "steps": 20}}, {"url": "v", "meta": "text"}, {"url": "w"}]}})
    assert [image["meta"] for image in info["civitai"]["images"]] == [{"steps": 20}, {}, {}]


def test_local_preview_prefers_name_preview_png(tmp_path):
    model = str(tmp_path / "a.safetensors")
    assert local_preview(model, {"a.png", "a.preview.png"}).endswith("a.preview.png")
    assert local_preview(model, {"a.webp"}).endswith("a.webp")
    assert local_preview(model, {"b.png"}) is None


def test_card_data_uses_only_fresh_info(models):
    path = models("loras", "ink.safetensors")
    stat = os.stat(path)
    write_info("loras", "ink.safetensors", {"size": stat.st_size, "mtime": stat.st_mtime, "civitai": {**civitai_summary(CIVITAI_VERSION), "checked": 1.0},
                                             "user": {"trigger_words": "mine, also mine", "settings": " 30 steps "}})
    entry = browser_entry("loras", "ink.safetensors", path, set())
    assert entry["checked"] and entry["found"] and entry["name"] == "Ink - v2" and entry["base_model"] == "Illustrious"
    assert entry["trigger_words"] == ["mine", "also mine"] and entry["settings"] == "30 steps"
    assert entry["image"]["url"].endswith("0.jpeg") and entry["preview"] is False
    write_info("loras", "ink.safetensors", {**read_info("loras", "ink.safetensors"), "size": stat.st_size + 1}) # The file changed since the lookup.
    stale = browser_entry("loras", "ink.safetensors", path, {"ink.png"})
    assert not stale["checked"] and stale["base_model"] == "" and stale["preview"] is True and stale["trigger_words"] == ["mine", "also mine"]


@pytest.mark.parametrize("name", ["con", "nul.safetensors", "C:\\Windows\\win.ini", "D:/other drive.safetensors", "\\\\server\\share\\x.safetensors"])
def test_names_comfyui_cant_look_up_are_not_found(api, models, name):
    # ComfyUI's lookup raises on these (another drive, a UNC path, a device name): a 404, not a server error.
    for path in ("/modelforge/model-info", "/modelforge/model-preview"):
        assert api("GET", f"{path}?kind=loras&file={quote(name)}")[0] == 404


def test_model_info_route_hashes_once_and_keeps_your_notes(api, models, civitai):
    path = models("checkpoints", "sdxl/base.safetensors", b"weights")
    status, info = api("GET", "/modelforge/model-info?kind=checkpoints&file=sdxl/base.safetensors")
    assert status == 200 and info["sha256"] == hashlib.sha256(b"weights").hexdigest() and info["civitai"]["base_model"] == "Illustrious"
    api("GET", "/modelforge/model-info?kind=checkpoints&file=sdxl/base.safetensors")
    assert len(civitai) == 1 # Cached: asked once.
    api("GET", "/modelforge/model-info?kind=checkpoints&file=sdxl/base.safetensors&refresh=1")
    assert len(civitai) == 2
    status, _ = api("POST", "/modelforge/model-info", {"kind": "checkpoints", "file": "sdxl/base.safetensors", "user": {"notes": "x" * 20000, "evil": "no", "name": "Base"}})
    assert status == 200
    user = read_info("checkpoints", "sdxl/base.safetensors")["user"]
    assert user == {"notes": "x" * 10000, "name": "Base"}
    with open(path, "wb") as file:
        file.write(b"new weights, new size")
    _, info = api("GET", "/modelforge/model-info?kind=checkpoints&file=sdxl/base.safetensors")
    assert info["sha256"] == hashlib.sha256(b"new weights, new size").hexdigest() and info["user"]["name"] == "Base" and len(civitai) == 3


def test_model_info_route_errors(api, models):
    assert api("GET", "/modelforge/model-info?kind=nope&file=x")[0] == 400
    assert api("GET", "/modelforge/model-info?kind=loras&file=missing.safetensors")[0] == 404
    assert api("POST", "/modelforge/model-info", {"kind": "loras", "file": "missing.safetensors", "user": {}})[0] == 404


def test_model_browser_and_preview_routes(api, models):
    path = models("loras", "anime/ink.safetensors")
    with open(os.path.splitext(path)[0] + ".preview.png", "wb") as file:
        file.write(b"\x89PNG fake")
    models("loras", "plain.safetensors")
    status, body = api("GET", "/modelforge/model-browser?kind=loras")
    assert status == 200 and [(entry["file"].replace("\\", "/"), entry["preview"]) for entry in body["files"]] == [("anime/ink.safetensors", True), ("plain.safetensors", False)]
    assert api("GET", "/modelforge/model-preview?kind=loras&file=anime/ink.safetensors") == (200, b"\x89PNG fake")
    assert api("GET", "/modelforge/model-preview?kind=loras&file=plain.safetensors")[0] == 404
    assert api("GET", "/modelforge/model-browser?kind=nope")[0] == 400
    assert [entry["file"] for entry in api("GET", "/modelforge/model-browser?kind=loras&file=plain.safetensors")[1]["files"]] == ["plain.safetensors"] # One card.


INK_PAGE = {
    "id": 11, "name": "Ink", "description": "<h1>Ink</h1><p>Bold lines.</p><script>bad()</script>", "tags": ["anime", "ink", 5, "", None, "x" * 99], "creator": {"username": "inkmaker"},
    "stats": {"downloadCount": 71087, "thumbsUpCount": 2770, "tippedAmountCount": 920, "commentCount": True},
    "modelVersions": [{"id": 23, "name": "v3", "baseModel": "Illustrious", "publishedAt": "2026-05-26T18:39:52.929Z", "stats": {"downloadCount": 52275}},
                      {"id": 22, "name": "v2", "baseModel": "Illustrious", "publishedAt": "2026-04-20T22:36:19.392Z"}, "junk", {"name": "no id"}],
}


def test_civitai_details_keep_tags_counts_creator_and_versions():
    details = model_info.civitai_details(INK_PAGE)
    assert details["tags"] == ["anime", "ink", "5", "x" * 40]
    assert details["stats"] == {"likes": 2770, "downloads": 71087, "tips": 920, "comments": 0} # Not a number: 0.
    assert details["creator"] == "inkmaker" and details["updated"] == "2026-05-26T18:39:52.929Z"
    assert [(version["id"], version["name"], version["downloads"]) for version in details["versions"]] == [(23, "v3", 52275), (22, "v2", 0)]
    for junk in (None, "x", [], {"stats": 5, "creator": "x", "modelVersions": 7, "tags": "abc"}):
        assert model_info.civitai_details(junk) in ({}, {"description": "", "tags": [], "stats": {"likes": 0, "downloads": 0, "tips": 0, "comments": 0}, "creator": "",
                                                          "versions": [], "updated": ""})


def test_a_version_for_another_base_model_is_not_an_update():
    civitai = {**civitai_summary(CIVITAI_VERSION), **model_info.civitai_details(INK_PAGE)}
    civitai["versions"] = [{**civitai["versions"][0], "base_model": "Krea 2"}, *civitai["versions"][1:]]
    assert model_info.newer_version(civitai) is None


@pytest.mark.parametrize("answer, why", [({"found": False, "error": "offline"}, "could not be reached"), ({"found": False}, "no longer lists")])
def test_a_refresh_that_fails_keeps_what_was_known(answer, why):
    old = {"found": True, "model_id": 1, "model_name": "Ink", "description": "Bold lines.", "tags": ["ink"], "details_checked": 1}
    kept, note = model_info.kept_civitai(old, answer)
    assert kept == old and why in note
    kept, note = model_info.kept_civitai(old, {"found": True, "model_id": 1, "model_name": "Ink 2"}) # The model's page failed.
    assert note is None and kept["model_name"] == "Ink 2" and kept["tags"] == ["ink"] and kept["description"] == "Bold lines."


def test_a_version_for_another_model_size_is_no_update():
    assert [model_info.model_size(name) for name in ("V4-29B", "Anima2.9B v2", "2.9B v1 Release", "v1.0 A2.9B", "v3.8b", "turbo-v1.2b", "Anima-2.9B v6.9B", "v2.9", "V3", None, "Wan 14B", "Wan 1_3B", "2.0b")] == \
        ["2.9", "2.9", "2.9", "2.9", "", "", "2.9", "", "", "", "14", "1.3", ""]
    versions = [{"id": 4, "name": "V4-29B", "base_model": "Anima", "published": "2026-03"}, {"id": 3, "name": "V3", "base_model": "Anima", "published": "2026-02"}]
    assert model_info.newer_version({"version_id": 3, "versions": versions}) is None # The 2.9B one is no newer V3.
    assert model_info.newer_version({"version_id": 3, "versions": [*versions, {"id": 5, "name": "V5", "base_model": "Anima", "published": "2026-04"}]})["id"] == 5
    assert model_info.newer_version({"version_id": 4, "versions": [*versions, {"id": 5, "name": "V5", "base_model": "Anima", "published": "2026-04"}]})["id"] == 5 # Names no size.
    assert model_info.newer_version({"version_id": 1, "versions": [{"id": 2, "name": "2.1b", "published": "2026-02"}, {"id": 1, "name": "2.0b", "published": "2026-01"}]})["id"] == 2


def test_a_newer_version_than_yours_is_named():
    civitai = {**civitai_summary(CIVITAI_VERSION), **model_info.civitai_details(INK_PAGE)}
    assert model_info.newer_version(civitai) == {"id": 23, "name": "v3", "notes": "", "url": "https://civitai.com/models/11?modelVersionId=23"}
    assert model_info.newer_version({**civitai, "version_id": 23}) is None # Yours is the newest.
    assert model_info.newer_version({**civitai, "version_id": 999}) is None # Yours isn't listed (removed): nothing to compare.
    assert model_info.newer_version({**civitai, "versions": []}) is None
    assert model_info.newer_version({**civitai, "versions": civitai["versions"][::-1]})["name"] == "v3" # The newest by date, however the page lists them.


def test_a_newer_version_says_in_a_few_words_what_is_new():
    page = {"modelVersions": [{"id": 1, "name": "v1", "publishedAt": "2026-01-01"},
                              {"id": 2, "name": "v2", "publishedAt": "2026-02-01", "description": "<p>Cleaner <b>lines</b>.</p><ul><li>Empty skies</li></ul><script>bad()</script>" + "<p>more</p>" * 200}]}
    notes = model_info.newer_version({**model_info.civitai_details(page), "version_id": 1})["notes"]
    assert notes.startswith("Cleaner lines. • Empty skies more more") and "bad" not in notes and len(notes) == model_info.NOTES_KEPT


def test_model_info_has_the_creators_texts_and_the_newer_version(api, models, civitai, monkeypatch):
    async def details(session, model_id):
        return {**model_info.civitai_details(INK_PAGE), "details_checked": 1.0}
    monkeypatch.setattr(model_info, "civitai_model_details", details)
    models("loras", "ink.safetensors", b"ink")
    first = api("GET", "/modelforge/model-info?kind=loras&file=ink.safetensors")[1] # The version only: whether a newer one is out isn't known.
    assert first["civitai"]["version_notes"] == "Softer edges" and "description" not in first["civitai"] and first["newer"] is None
    info = api("GET", "/modelforge/model-info?kind=loras&file=ink.safetensors")[1]
    assert info["civitai"]["description"] == "Ink\n\nBold lines." # Text only.
    assert (info["newer"]["id"], info["newer"]["name"]) == (23, "v3")
    saved = read_info("loras", "ink.safetensors")
    assert saved["civitai"]["description"] == info["civitai"]["description"] and "newer" not in saved # Worked out for each answer: which one it is changes.


@pytest.mark.parametrize("versions", ["junk", 5, ["junk", None], {"id": 1}])
def test_damaged_versions_and_texts_do_no_harm(api, models, versions):
    path = models("loras", "hurt.safetensors", b"hurt")
    stat = os.stat(path)
    write_info("loras", "hurt.safetensors", {"size": stat.st_size, "mtime": stat.st_mtime, "sha256": "abc",
                                             "civitai": {"found": True, "checked": 1, "details_checked": 1, "version_id": 1, "versions": versions, "description": 5, "version_notes": ["x"]}})
    status, info = api("GET", "/modelforge/model-info?kind=loras&file=hurt.safetensors")
    assert status == 200 and info["newer"] is None and info["civitai"]["versions"] == [] and info["civitai"]["description"] == "5"


def test_browser_cards_carry_the_civitai_page(api, models, civitai, monkeypatch):
    async def details(session, model_id):
        return {**model_info.civitai_details(INK_PAGE), "details_checked": 1.0}
    monkeypatch.setattr(model_info, "civitai_model_details", details)
    models("loras", "ink.safetensors", b"ink")
    api("GET", "/modelforge/model-info?kind=loras&file=ink.safetensors") # The lookup (faked by civitai: the version only)...
    api("GET", "/modelforge/model-info?kind=loras&file=ink.safetensors") # ...then the page, which it lacks.
    entry = next(item for item in api("GET", "/modelforge/model-browser?kind=loras")[1]["files"] if item["file"] == "ink.safetensors")
    assert entry["tags"][:2] == ["anime", "ink"] and entry["stats"]["likes"] == 2770 and entry["creator"] == "inkmaker"
    assert entry["newer"]["name"] == "v3"
    assert (entry["model_id"], entry["version_id"], entry["published"]) == (11, 22, "2026-04-20T22:36:19.392Z") # What shows two versions side by side.
    info = read_info("loras", "ink.safetensors")
    write_info("loras", "ink.safetensors", {**info, "civitai": {**info["civitai"], "base_model": "Its old name"}})
    listed = api("GET", "/modelforge/model-browser?kind=loras&file=ink.safetensors")[1]["files"][0]
    assert listed["base_model"] == entry["base_model"] != "Its old name" # As the page has it now, which newer_version goes by too.
    assert entry["size"] == 3 and entry["model_size"] == "" # The file's bytes, and the model size of its version.
    assert entry["sha256"] == hashlib.sha256(b"ink").hexdigest() # Looked up: the browsers find duplicates by it.
    models("loras", "copy of ink.safetensors", b"ink")
    copy = next(item for item in api("GET", "/modelforge/model-browser?kind=loras")[1]["files"] if item["file"] == "copy of ink.safetensors")
    assert copy["sha256"] == "" # Not looked up yet.


def test_a_lookup_that_times_out_is_asked_again(api, models, monkeypatch):
    class Stalled:
        def __init__(self, **_options):
            pass

        async def __aenter__(self):
            raise TimeoutError # As aiohttp's total timeout: without a text.

        async def __aexit__(self, *_error):
            return False
    monkeypatch.setattr(model_info.aiohttp, "ClientSession", Stalled)
    models("loras", "slow.safetensors")
    info = api("GET", "/modelforge/model-info?kind=loras&file=slow.safetensors")[1]
    assert info["civitai"]["found"] is False and info["civitai"]["error"] == "TimeoutError"
    entry = api("GET", "/modelforge/model-browser?kind=loras")[1]["files"][0]
    assert entry["checked"] is False # Not "Not on Civitai": Look up all asks again.


def test_info_without_its_model_details_gets_only_those(api, models, civitai, monkeypatch):
    asked = []

    async def details(session, model_id):
        asked.append(model_id)
        return {"tags": ["anime"], "details_checked": 1.0}
    monkeypatch.setattr(model_info, "civitai_model_details", details)
    path = models("loras", "old.safetensors", b"weights")
    stat = os.stat(path)
    old = {**civitai_summary(CIVITAI_VERSION), "checked": 1.0} # The version is known, its model details are not (they failed).
    write_info("loras", "old.safetensors", {"size": stat.st_size, "mtime": stat.st_mtime, "sha256": "abc", "civitai": old})
    info = api("GET", "/modelforge/model-info?kind=loras&file=old.safetensors")[1]
    assert civitai == [] and asked == [11] and info["civitai"]["tags"] == ["anime"] and info["civitai"]["model_name"] == "Ink"
    api("GET", "/modelforge/model-info?kind=loras&file=old.safetensors")
    assert asked == [11] # Once.


def test_civitai_lookup_adds_the_page_and_survives_its_failure(monkeypatch):
    import asyncio
    import threading
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            pages = {"/by-hash/a": (200, CIVITAI_VERSION), "/by-hash/b": (200, {**CIVITAI_VERSION, "modelId": 12}), "/by-hash/c": (200, {**CIVITAI_VERSION, "modelId": 13}),
                     "/models/11": (200, INK_PAGE), "/models/12": (500, {"error": "down"}), "/models/13": (404, {"error": "gone"})}
            status, body = pages.get(self.path, (404, {"error": "nope"}))
            data = json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        host = f"http://127.0.0.1:{server.server_port}"
        monkeypatch.setattr(model_info, "CIVITAI_BY_HASH", host + "/by-hash/{}")
        monkeypatch.setattr(model_info, "CIVITAI_MODEL", host + "/models/{}")
        found = asyncio.run(model_info.civitai_lookup("a"))
        assert found["found"] and found["tags"] == ["anime", "ink", "5", "x" * 40] and found["details_checked"] and found["versions"][0]["name"] == "v3"
        failed = asyncio.run(model_info.civitai_lookup("b")) # The page failed: the version is kept, the page asked again next time.
        assert failed["found"] and failed["model_name"] == "Ink" and "tags" not in failed and "details_checked" not in failed
        gone = asyncio.run(model_info.civitai_lookup("c")) # No page (404): nothing to add, not asked again.
        assert gone["found"] and "tags" not in gone and gone["details_checked"]
        assert asyncio.run(model_info.civitai_lookup("zzz")) == {"found": False, "checked": pytest.approx(gone["checked"], abs=60)}
    finally:
        server.shutdown()
