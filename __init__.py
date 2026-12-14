# ComfyUI loads this folder when the whole repository is in custom_nodes (ComfyUI Manager, comfy-cli and the ComfyUI Registry install it so, and so
# does a git clone into custom_nodes): the routes and the frontend are in the ModelForge subfolder.
if __package__: # As a package (ComfyUI); pytest imports this file alone when it collects the tests, and has nothing to load from it.
    from .ModelForge import __version__, comfy_entrypoint # noqa: F401
WEB_DIRECTORY = "./ModelForge/web" # Relative to this folder.
