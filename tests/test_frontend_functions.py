# The frontend's pure functions, which need no page and no ComfyUI: what they give for known inputs, run in Node.js in a moment, where the
# end-to-end tests only reach them through a browser and a server.
import json
import os
import re
import shutil
import subprocess
import pytest
from ModelForge.model_info import model_size

WEB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "ModelForge", "web")


def js_source(file, *names):
    """Module-level definitions of a web/ file, as written and in the order given: a function or a constant, from its first line to the line
    that closes it at the start of a line (or its one line)."""
    with open(os.path.join(WEB, file), encoding="utf-8") as source:
        lines = source.read().replace("\r\n", "\n").split("\n")
    pieces = []
    for name in names:
        start = next(index for index, line in enumerate(lines) if re.match(rf"(?:export )?(?:async )?(?:function|const) {name}\b", line))
        end = start
        if re.search(r"[{\[(]\s*(?://.*)?$", lines[start]):
            end = next(index for index in range(start + 1, len(lines)) if lines[index][:1] in ("}", "]", ")"))
        pieces.append("\n".join(lines[start:end + 1]).removeprefix("export "))
    return "\n".join(pieces)


def run(source, function, cases):
    script = source + f"\nconst cases = {json.dumps(cases)};\nconsole.log(JSON.stringify(cases.map((args) => {function}(...args))));"
    return json.loads(subprocess.run(["node", "-"], input=script, capture_output=True, text=True, check=True, encoding="utf-8").stdout)


needs_node = pytest.mark.skipif(shutil.which("node") is None, reason="node.js is not installed")


@needs_node
def test_a_sampler_name_from_a_picture_becomes_comfyuis():
    cases = {
        ("DPM++ 2M Karras", None): {"sampler_name": "dpmpp_2m", "scheduler": "karras"}, # The schedule in the sampler's name (A1111).
        ("DPM++ 2M SDE Karras", "Exponential"): {"sampler_name": "dpmpp_2m_sde", "scheduler": "exponential"}, # The schedule type wins.
        ("Euler a", "Automatic"): {"sampler_name": "euler_ancestral", "scheduler": None}, # The sampler's own default.
        ("Euler", "Uniform"): {"sampler_name": "euler", "scheduler": "normal"},
        ("dpmpp_2m", "sgm_uniform"): {"sampler_name": "dpmpp_2m", "scheduler": "sgm_uniform"}, # ComfyUI's names pass as they are.
        ("UniPC", "Some New"): {"sampler_name": "uni_pc", "scheduler": "some_new"},
        ("", None): {"sampler_name": None, "scheduler": None},
    }
    source = js_source("apply_settings.js", "SAMPLERS", "SCHEDULERS", "plain", "comfySampler")
    assert run(source, "comfySampler", [list(args) for args in cases]) == list(cases.values())


@needs_node
def test_a_model_gets_the_preset_of_its_family():
    cases = {
        ("anima/anima-preview.safetensors", None): "Anima",
        ("x/Anima_turbo_v1.safetensors", None): "Anima Turbo",
        ("anima_turbo.safetensors", "Anima"): "Anima Turbo", # The base names the family, the file the turbo.
        ("C:\\models\\anima.safetensors", None): "Anima",
        ("noobaiXL_vPred10.safetensors", None): "NoobAI (v-pred)",
        ("NoobAI-XL-eps.safetensors", None): "NoobAI (eps)",
        ("waiIllustriousSDXL_v150.safetensors", None): "Illustrious",
        ("ilxl_mix.safetensors", None): "Illustrious",
        ("model_ilxl.safetensors", None): "Illustrious",
        ("bilxl.safetensors", None): None, # ilxl inside a word is not Illustrious.
        ("sdxl_base.safetensors", None): None,
        ("my_merge.safetensors", "Illustrious"): "Illustrious", # From Civitai's base model.
        ("noob_vpred.safetensors", "SDXL 1.0"): "NoobAI (v-pred)", # A base that names no family: the file's name.
        ("animagineXL40.safetensors", None): None, # Not Anima, though the name starts the same.
        ("animaPencilXL_v500.safetensors", "SDXL 1.0"): None,
        ("my_anima_mix.safetensors", "SDXL 1.0"): None, # Civitai lists it under another base.
        ("fnMixAnimaTurbo_v41.safetensors", None): "Anima Turbo",
        ("animaTensorMix.safetensors", None): "Anima",
        ("anima_mix.safetensors", "Other"): "Anima", # Says nothing about the family.
    }
    source = js_source("sampler_presets.js", "presetNameFor")
    assert run(source, "presetNameFor", [list(args) for args in cases]) == list(cases.values())


@needs_node
def test_the_message_about_newer_versions_names_the_first_ones():
    news = [{"file": f"style\\{name}.safetensors", "version": f"v{index}"} for index, name in enumerate("abcde")]
    texts = run(js_source("updates.js", "updatesText"), "updatesText", [[news[:1]], [news]])
    assert texts[0].startswith("1 of your models has a newer version on Civitai: a (v0).")
    assert texts[1].startswith("5 of your models have a newer version on Civitai: a (v0), b (v1), c (v2) and 2 more.")


@needs_node
def test_settings_from_a_picture_reach_samplers_in_subgraphs_and_through_reroutes():
    source = js_source("apply_settings.js", "widgetOf", "linked", "setWidget", "isSampler", "inputNode", "allNodes", "notSet", "applySettings")
    script = source + """
const app = {};
const widgets = (values) => Object.entries(values).map(([name, value]) => ({ name, value }));
const text = { comfyClass: "CLIPTextEncode", widgets: widgets({ text: "old" }), inputs: [] };
const reroute = { type: "Reroute", getInputNode: () => text };
const sampler = { comfyClass: "KSampler", widgets: widgets({ seed: 1, steps: 2, cfg: 3, sampler_name: "a", scheduler: "b" }), inputs: [{ name: "positive", link: 1 }], getInputNode: () => reroute };
const inner = { nodes: [sampler, reroute, text] };
const result = applySettings({ positive: "new", steps: 30 }, { nodes: [{ subgraph: inner }, { subgraph: inner }] });
console.log(JSON.stringify([result.done, text.widgets[0].value, sampler.widgets[1].value]));
"""
    done, prompt, steps = json.loads(subprocess.run(["node", "-"], input=script, capture_output=True, text=True, check=True, encoding="utf-8").stdout)
    assert (prompt, steps) == ("new", 30) and done == ["positive prompt in CLIPTextEncode", "steps in KSampler"] # Once, though the subgraph is used twice.


@needs_node
def test_a_card_says_which_version_of_its_model_it_is():
    version = lambda name, published="": {"file": f"{name}.safetensors", "published": published}
    v1, v2, v3 = version("v1", "2026-01-01"), version("v2", "2026-02-01"), version("v3", "2026-03-01")
    cases = [[v1, [v2, v3]], [v2, [v1, v3]], [v3, [v1, v2]], [version("x"), [version("y")]], [version("x"), [v1]], [v1, [version("x")]]]
    assert run(js_source("model_browser.js", "versionNote"), "versionNote", cases) == [
        "⧉ An older version of v2.safetensors, v3.safetensors", "⧉ An older version of v3.safetensors",
        "⧉ A newer version of v1.safetensors, v2.safetensors", "⧉ Another version of y.safetensors",
        "⧉ Another version of v1.safetensors", "⧉ Another version of x.safetensors"] # One without a date is neither older nor newer.


@needs_node
def test_a_model_size_is_read_as_the_server_does():
    names = ["V4-29B", "Anima2.9B v2", "v3.8b", "turbo-v1.2b", "Anima-2.9B v6.9B", "V3", None, "Wan 14B", "Wan 1_3B", "2.0b"]
    assert run(js_source("model_info.js", "UNDOTTED", "modelSize"), "modelSize", [[name] for name in names]) == [model_size(name) for name in names]


@needs_node
def test_the_question_before_a_delete_promises_undo_only_where_there_is_one():
    kept, lost = {"undoable": True}, {"undoable": False}
    notes = run(js_source("model_files.js", "deleteNote"), "deleteNote", [[[kept]], [[kept, kept]], [[lost]], [[kept, lost]]])
    assert "Undo brings it back" in notes[0] and "Undo brings them back" in notes[1]
    assert notes[2].startswith("This is permanent, without ↶ Undo:") and notes[3].startswith("This is permanent, without ↶ Undo for 1 of them:")


@needs_node
def test_settings_from_a_picture_leave_linked_widgets_alone():
    source = js_source("apply_settings.js", "widgetOf", "linked", "setWidget", "isSampler", "inputNode", "allNodes", "notSet", "applySettings")
    script = source + """
const app = {};
const widgets = (values) => Object.entries(values).map(([name, value]) => ({ name, value }));
const text = { comfyClass: "CLIPTextEncode", widgets: widgets({ text: "old" }), inputs: [{ name: "text", link: 7 }] };
const sampler = { comfyClass: "KSampler", widgets: widgets({ seed: 1, steps: 2, cfg: 3, sampler_name: "a", scheduler: "b" }),
  inputs: [{ name: "positive", link: 1 }, { name: "seed", link: 2 }], getInputNode: () => text };
const result = applySettings({ positive: "new", seed: 5, steps: 30 }, { nodes: [sampler, text] });
console.log(JSON.stringify([result, text.widgets[0].value, sampler.widgets[0].value, sampler.widgets[1].value]));
"""
    result, prompt, seed, steps = json.loads(subprocess.run(["node", "-"], input=script, capture_output=True, text=True, check=True, encoding="utf-8").stdout)
    assert (prompt, seed, steps) == ("old", 1, 30) and result["done"] == ["steps in KSampler"]
    assert result["skipped"] == ["positive prompt (the text of CLIPTextEncode comes from a link)", "seed 5 (comes from a link in KSampler)"]


@needs_node
def test_a_search_finds_every_word_somewhere_in_a_model():
    ink = {"file": "style/ink.safetensors", "name": "Ink - v2", "base_model": "Illustrious", "creator": "inkmaker", "trigger_words": ["ink style"], "tags": ["Lineart"]}
    bare = {"file": "x.safetensors", "trigger_words": []} # Nothing known of it yet.
    cases = [[ink, ""], [ink, "  "], [ink, "LINEART illus"], [ink, "ink missing"], [ink, "inkmaker style/"], [bare, "x"], [bare, "ink"]]
    assert run(js_source("model_files.js", "matchesSearch"), "matchesSearch", cases) == [True, True, True, False, True, True, False]


@needs_node
def test_folders_of_a_list_and_what_is_in_them():
    entry = lambda file: {"file": file}
    source = js_source("model_files.js", "pathParts", "folderOf", "inFolder")
    cases = [[entry("a/b/x.pt"), ""], [entry("a/b/x.pt"), "a"], [entry("a\\b\\x.pt"), "a/b"], [entry("ab/x.pt"), "a"], [entry("x.pt"), "a"]]
    assert run(source, "inFolder", cases) == [True, True, True, False, False]


@needs_node
def test_the_store_offers_the_version_for_the_base_model_asked_for():
    file = {"name": "x.safetensors"}
    moss, anima, old, none = ({"id": 1, "base_model": "MOSS Image", "file": file}, {"id": 2, "base_model": "Anima", "file": file},
                              {"id": 3, "base_model": "Anima", "file": file}, {"id": 4, "base_model": "Anima", "file": None})
    cases = [[[moss, anima, old], "Anima"], [[moss, anima], ""], [[moss], "Anima"], [[none, moss], "Anima"], [[none], "Anima"], [[], "Anima"]]
    first, last = {"id": 5, "base_model": "Anima", "file": file, "published": "2026-01-01"}, {"id": 6, "base_model": "Anima", "file": file, "published": "2026-02-01"}
    cases += [[[first, last], "Anima"], [[last, first], ""]] # By date: a page can list them in another order.
    answers = run(js_source("model_store.js", "newest", "pickVersion"), "((...args) => pickVersion(...args)?.id ?? null)", cases)
    assert answers == [2, 1, 1, 1, 4, None, 6, 6]


@needs_node
def test_the_store_says_update_by_the_servers_rule_for_a_newer_version():
    def version(number, published, base="Anima", name="", here=False):
        return {"id": number, "base_model": base, "published": published, "name": name, "model_size": model_size(name), "here": here}
    new, other, old = version(1, "2026-03"), version(2, "2026-02", base="Pony", here=True), version(3, "2026-01", here=True)
    big, small = version(4, "2026-03", name="V4-29B"), version(5, "2026-01", name="V3", here=True)
    older, sized = version(6, "2026-02", here=True), version(7, "2026-01", name="V2 2.9B", here=True)
    cases = {3: [new, other, old], None: [new, other], 6: [new, old, older], 7: [big, small, sized]}
    function = "((list) => olderHere(list, list[0], (version) => version.here)?.id ?? null)"
    source = js_source("model_store.js", "newest", "olderHere")
    assert run(source, function, [[versions] for versions in cases.values()]) == list(cases)
    assert run(source, function, [[[big, small]], [[old, {**new, "here": True}]], [[version(8, ""), version(9, "", here=True)]]]) == [None, None, None]


@needs_node
def test_a_page_without_nsfw_leaves_those_pictures_out_and_a_version_without_any_has_anothers():
    picture = lambda url, level=None: {"url": url, "nsfwLevel": level}
    page = {"name": "x", "versions": [{"images": [picture("a", 4), picture("b", 2), picture("c")]}, {"images": [picture("d", 32)]}]}
    assert run(js_source("model_store.js", "withoutNSFW"), "withoutNSFW", [[page]]) == [{"name": "x", "versions": [{"images": [picture("b", 2), picture("c")]}, {"images": []}]}]
    bare, full, none = {"images": []}, {"images": [picture("a"), picture("b")]}, None
    cases = [[[bare, full], bare], [[bare, full], full], [[bare], bare], [[], none]]
    assert run(js_source("model_store.js", "coverOf"), "((...args) => coverOf(...args)?.url ?? null)", cases) == ["a", "a", None, None]


@needs_node
def test_base_models_of_a_list_are_in_order_and_each_once():
    files = [{"base_model": base} for base in ("SDXL 1.0", "Flux.1 S", "", "SD 1.5", "Flux.1 D", "SDXL 1.0", None)]
    assert run(js_source("model_files.js", "basesOf"), "basesOf", [[files]]) == [["Flux.1 D", "Flux.1 S", "SD 1.5", "SDXL 1.0"]]


@needs_node
def test_check_now_says_which_models_civitai_did_not_answer_for():
    texts = run(js_source("model_own.js", "checkedText"), "checkedText", [[1], [25, 0], [25, 75]])
    assert texts == ["Checked 1 model on Civitai.", "Checked 25 models on Civitai.", "Checked 25 of 100 models: Civitai did not answer for the rest, try again later."]


@needs_node
def test_nodes_follow_a_renamed_file_also_inside_subgraphs():
    source = js_source("apply_settings.js", "allNodes") + "\n" + js_source("model_files.js", "followInGraph")
    script = """
const loader = (value) => ({ widget: { value } });
const inner = loader("old.safetensors"), outer = loader("old.safetensors"), other = loader("other.safetensors");
const app = { graph: { nodes: [outer, other, { subgraph: { nodes: [inner] } }] }, canvas: { graph: { nodes: [inner] } } };
const targetsOf = (node) => (node.widget ? [{ model: node.widget }] : []), changing = (step) => step();
const setWidget = (_node, widget, value) => { widget.value = value; };
""" + source + """
followInGraph({}, "old.safetensors", "new.safetensors");
console.log(JSON.stringify([outer, inner, other].map((node) => node.widget.value)));
"""
    answer = subprocess.run(["node", "-"], input=script, capture_output=True, text=True, check=True, encoding="utf-8").stdout
    assert json.loads(answer) == ["new.safetensors", "new.safetensors", "other.safetensors"]


@needs_node
def test_a_download_the_server_forgot_still_goes_from_the_list():
    script = """
let polls = 0;
const request = async () => { throw new Error("Civitai: no such download."); }, pollDownloads = async () => { polls++; };
""" + js_source("civitai.js", "stopDownload") + """
stopDownload({ id: "x" }).catch((error) => console.log(JSON.stringify([polls, error.message])));
"""
    answer = subprocess.run(["node", "-"], input=script, capture_output=True, text=True, check=True, encoding="utf-8").stdout
    assert json.loads(answer) == [1, "Civitai: no such download."]


@needs_node
def test_my_models_says_how_many_are_shown_and_their_size():
    source = js_source("model_files.js", "sizeText") + "\n" + js_source("model_own.js", "totalText")
    spec, big, small = {"one": "LoRA", "plural": "LoRAs"}, {"size": 3 * 1024 ** 2}, {"size": 1024 ** 2}
    cases = [[spec, [big, small], [big, small]], [spec, [small], [big, small]], [spec, [big], [big]], [spec, [], []]]
    assert run(source, "totalText", cases) == ["2 LoRAs · 4.0 MB", "1 of 2 LoRAs · 1.0 MB", "1 LoRA · 3.0 MB", "0 LoRAs"]


@needs_node
def test_an_update_is_a_newer_version_that_is_not_here_yet():
    old, new = {"version_id": 1, "newer": {"id": 2}}, {"version_id": 2, "newer": None}
    assert run(js_source("model_files.js", "hasUpdate"), "hasUpdate", [[old, [old]], [old, [old, new]], [new, [old, new]]]) == [True, False, False]


@needs_node
def test_the_store_opens_with_the_base_model_most_files_are_for():
    files = [{"base_model": base} for base in ("Pony", "Anima", "", "Anima", None)]
    assert run(js_source("model_store.js", "usualBase"), "usualBase", [[files], [[]]]) == ["Anima", ""]
