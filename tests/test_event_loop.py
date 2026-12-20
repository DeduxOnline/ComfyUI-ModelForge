# The routes leave their work with files to a thread (routes.in_thread): a file opened, a folder listed or walked on the event loop holds
# up every other request of ComfyUI and the progress of a run meanwhile. Sonar (S7493) only sees an open() written in the handler itself, so
# this test calls every ModelForge route, with real files where it needs them, and records each file of the test's folders opened, listed or
# walked on the loop's own thread. In threads, two requests can change the same file at once: the changes that read, change and write a
# shared file go one at a time, and keep each other's changes.
import asyncio
import builtins
import os
import tempfile
import pytest
from ModelForge import model_info
from test_robustness import ROUTES

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


@pytest.fixture
def on_the_loop(monkeypatch):
    found, root = [], os.path.realpath(tempfile.gettempdir())

    def watched(name, real):
        def call(path=".", *args, **kwargs):
            try:
                asyncio.get_running_loop()
            except RuntimeError: # A thread without a loop: where file work belongs.
                return real(path, *args, **kwargs)
            if isinstance(path, (str, bytes, os.PathLike)) and os.path.realpath(os.fsdecode(path)).startswith(root):
                found.append(f"{name}({os.fsdecode(path)})")
            return real(path, *args, **kwargs)
        return call
    monkeypatch.setattr(builtins, "open", watched("open", builtins.open))
    monkeypatch.setattr(os, "listdir", watched("listdir", os.listdir))
    monkeypatch.setattr(os, "scandir", watched("scandir", os.scandir)) # os.walk too.
    return found


def test_no_route_works_with_files_on_the_event_loop(api, models, on_the_loop):
    models("loras", "style/ink.safetensors")
    models("loras", "style/old.safetensors")
    ink = "kind=loras&file=style/ink.safetensors"
    done = []

    def call(method, path, body=None, data=None):
        status, answer = api(method, path, body, data) if data is not None else api(method, path, body)
        assert status < 400, (method, path, status, answer) # The route did its work, not refused it before any file.
        done.append(path)
        return answer
    # Models: Model info, the browsers, files, the Civitai key.
    call("GET", "/modelforge/model-browser?kind=loras")
    call("GET", f"/modelforge/model-info?{ink}")
    call("POST", "/modelforge/model-favorite", {"kind": "loras", "file": "style/ink.safetensors", "favorite": True})
    call("POST", "/modelforge/model-info", {"kind": "loras", "file": "style/ink.safetensors", "user": {"notes": "x"}})
    call("POST", "/modelforge/model-bases", {"items": [{"kind": "loras", "file": "style/ink.safetensors"}]})
    call("POST", "/modelforge/models/rename", {"kind": "loras", "file": "style/old.safetensors", "to": "style/older"})
    undo = call("DELETE", "/modelforge/models/file?kind=loras&file=style/older.safetensors")["undo"]
    call("POST", "/modelforge/models/restore", {"kind": "loras", "id": undo})
    call("POST", "/modelforge/civitai/updates", {})
    call("POST", "/modelforge/civitai/key", {"key": ""})
    call("GET", "/modelforge/civitai/key")
    for method, path in ROUTES: # And every route with nothing in it.
        api(method, path, {})
    assert on_the_loop == []


def test_a_lookup_keeps_the_star_and_notes_saved_while_it_ran(api, models, monkeypatch):
    models("loras", "ink.safetensors")

    async def lookup(sha256): # Civitai answers while the user stars the model and writes a note.
        await asyncio.get_running_loop().run_in_executor(None, model_info.update_info, "loras", "ink.safetensors",
                                                         lambda info: info.update(favorite=True, user={"notes": "mine"}))
        return {"found": False, "checked": 1.0}
    monkeypatch.setattr(model_info, "civitai_lookup", lookup)
    status, body = api("GET", "/modelforge/model-info?kind=loras&file=ink.safetensors")
    assert status == 200 and body["favorite"] is True and body["user"] == {"notes": "mine"}
    saved = model_info.read_info("loras", "ink.safetensors")
    assert saved["favorite"] is True and saved["user"] == {"notes": "mine"} and saved["sha256"] == body["sha256"]
