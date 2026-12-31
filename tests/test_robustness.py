# Robustness: what the routes do with damaged files and junk requests. A damaged model info file is ignored where it is wrong; junk requests
# are 4xx answers, never server errors, and whatever a Civitai page holds gives clean details.
import json
import os
import re
import pytest
from hypothesis import given, settings, strategies as st
from ModelForge import model_info
scaled = lambda count: max(1, count * settings.default.max_examples // 200) # Explicit budgets follow the profile (thorough: 15 times).


# Model info files written by hand or damaged: the browser and its trigger words keep working.
JUNK_INFO = [[], "x", 5, {"user": "x", "civitai": [1]}, {"user": {"trigger_words": ["a"]}, "civitai": {"trigger_words": "abc", "images": [None, 5, "x"]}},
             {"civitai": {"found": True, "images": "x", "model_name": 5}}, {"size": "big", "mtime": None, "user": None, "civitai": None}]


@pytest.mark.parametrize("info", JUNK_INFO)
def test_damaged_model_info_is_ignored_where_it_is_wrong(info, models):
    path = models("loras", "x.safetensors")
    stat = os.stat(path)
    if isinstance(info, dict) and "size" not in info:
        info = {**info, "size": stat.st_size, "mtime": stat.st_mtime} # Fresh, so the damaged parts are read.
    target = model_info.info_file("loras", "x.safetensors")
    os.makedirs(os.path.dirname(target), exist_ok=True)
    with open(target, "w", encoding="utf-8") as file:
        json.dump(info, file)
    entry = model_info.model_list("loras")["files"][0]
    assert entry["file"] == "x.safetensors" and all(isinstance(word, str) for word in entry["trigger_words"])
    json.dumps(entry)


# Junk requests: every route answers 4xx (with a message) or 2xx, never a server error.
ROUTES = [("POST", "/modelforge/model-bases"), ("POST", "/modelforge/model-info"), ("GET", "/modelforge/model-info?kind=loras&file=nope"),
          ("GET", "/modelforge/model-info?kind=x&file=y"), ("GET", "/modelforge/model-browser?kind=nope"), ("GET", "/modelforge/model-preview?kind=loras&file=../../x"),
          ("POST", "/modelforge/models/rename"), ("DELETE", "/modelforge/models/file?kind=loras&file=../x"), ("DELETE", "/modelforge/models/file"),
          ("POST", "/modelforge/civitai/download"), ("POST", "/modelforge/civitai/key"), ("GET", "/modelforge/civitai/key"), ("GET", "/modelforge/civitai/downloads"),
          ("DELETE", "/modelforge/civitai/downloads?id=x"), ("POST", "/modelforge/model-favorite"), ("GET", "/modelforge/sampler-presets"),
          ("GET", "/modelforge/civitai/search?kind=embeddings&query=%00&sort=Nope"), ("POST", "/modelforge/models/restore"),
          ("POST", "/modelforge/civitai/updates"), ("GET", "/modelforge/civitai/model?kind=loras&id=%00")]


JUNK_BODIES = ["not json", "", "[]", "5", "null", '"text"', '{"loras": 5}', '{"loras": [1, null, {"a": 1}, "x.safetensors"]}', '{"items": 5}',
               '{"items": [1, null, "x", {"kind": 5, "file": []}, {"kind": "loras", "file": "../../x"}]}', '{"kind": "loras", "file": "x", "user": [1]}',
               '{"kind": "loras", "file": "x", "user": {"name": {"a": 1}}}', '{"name": 5}', '{"name": "ok", "stack": 5}', '{"name": "ok", "stack": {"rows": "x"}}',
               '{"name": "../../evil", "text": "x"}', '{"name": "ok", "text": 5}', '{"name": ["a"]}', '{"name": "ok", "to": 5}',
               '{"name": "ok", "to": "../../evil"}', '{"name": "ok", "text": "x", "create": "yes"}', '{"kind": "loras", "file": "x.safetensors", "to": 5}',
               '{"kind": "loras", "file": "x.safetensors", "to": "../../evil"}', '{"kind": "loras", "file": "../x.safetensors", "to": "y"}', '{"key": 5}',
               '{"key": "x\\u0000y"}', '{"version_id": "1"}', '{"version_id": 1.5}', '{"version_id": -3}', '{"version_id": 1, "folder": "../../x"}',
               '{"name": "x", "steps": "5", "cfg": 5, "sampler_name": "euler", "scheduler": "normal"}', '{"name": "x", "steps": 5, "cfg": 1e308}']


def test_every_route_of_the_sources_is_tried():
    """A new route goes into ROUTES: every route the ModelForge sources register is tried with junk (the e2e robustness test reads them itself)."""
    folder = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "ModelForge")
    found = {(method.upper(), path) for name in os.listdir(folder) if name.endswith(".py")
             for method, path in re.findall(r'@routes\.(get|post|delete)\("([^"]+)"\)', open(os.path.join(folder, name), encoding="utf-8").read())}
    assert len(found) > 10
    assert found - {(method, path.split("?")[0]) for method, path in ROUTES} == set()


@pytest.mark.parametrize("method, path", ROUTES)
def test_junk_requests_never_cause_a_server_error(method, path, api, models):
    models("loras", "x.safetensors")
    for body in JUNK_BODIES:
        status, answer = api(method, path, data=body.encode())
        assert status < 500, (method, path, body, status, answer)
        if status >= 400:
            assert answer, (method, path, body) # A message saying what's wrong.


KEYS = ["name", "stack", "rows", "text", "loras", "items", "kind", "file", "user", "overwrite", "lora", "groups", "to", "create", "favorite", "steps", "cfg", "sampler_name", "scheduler", "x_type", "x_values", "y_type", "y_values", "prompt", "negative_prompt", "list", "node", "file", "files", "kept", "tag"]


def json_children(children):
    return st.one_of(st.lists(children, max_size=4), st.dictionaries(st.sampled_from(KEYS), children, max_size=4))


json_values = st.recursive(st.one_of(st.none(), st.booleans(), st.integers(), st.floats(allow_nan=False, allow_infinity=False), st.text(max_size=10)),
                           json_children, max_leaves=10)


@settings(max_examples=scaled(40))
@given(body=json_values, route=st.sampled_from([route for route in ROUTES if route[0] == "POST"]))
def test_generated_json_bodies_never_cause_a_server_error(body, route, api, models):
    models("loras", "x.safetensors")
    status, answer = api(route[0], route[1], data=json.dumps(body).encode())
    assert status < 500, (route, body, status, answer)


PAGE_KEYS = ["tags", "stats", "creator", "modelVersions", "id", "name", "publishedAt", "downloadCount", "thumbsUpCount", "username", "baseModel"]


civitai_pages = st.recursive(st.one_of(st.none(), st.booleans(), st.integers(), st.text(max_size=8)),
                             lambda children: st.one_of(st.lists(children, max_size=4), st.dictionaries(st.sampled_from(PAGE_KEYS), children, max_size=5)), max_leaves=14)


@settings(max_examples=scaled(200))
@given(page=civitai_pages, version_id=st.one_of(st.none(), st.integers()))
def test_any_civitai_page_gives_clean_details(page, version_id):
    """Whatever Civitai's model page holds, the details are plain: tags as short strings, counts as numbers >= 0, versions with an id, and the newer
    version check never fails."""
    details = model_info.civitai_details(page)
    json.dumps(details)
    if details:
        assert all(isinstance(tag, str) and 0 < len(tag) <= 40 for tag in details["tags"])
        assert all(isinstance(count, int) and count >= 0 for count in details["stats"].values())
        assert all(isinstance(version["id"], int) for version in details["versions"])
        model_info.newer_version({**details, "version_id": version_id, "model_id": 1})
