# ModelForge: tools for model files in ComfyUI. The package has no nodes of its own: its routes and frontend work on ComfyUI's and other packs' nodes.
from typing_extensions import override
from comfy_api.latest import ComfyExtension
from . import model_info # Server routes of the Model info dialog (web/model_info.js).
from . import sampler_presets # The settings KSampler's Auto preset sets (web/sampler_presets.js).
from . import model_manager # Server routes that manage LoRA files: Civitai search and download, rename and delete (web/model_store.js, web/model_browser.js).
__version__ = "1.0.0" # As in pyproject.toml and CHANGELOG.md (tests/test_release.py).
WEB_DIRECTORY = "./web" # Frontend extension: the model browsers, Model info, the sampler preset and the right-click menus.
class ModelForgeExtension(ComfyExtension):
    @override
    async def get_node_list(self):
        return []
async def comfy_entrypoint():
    return ModelForgeExtension()
