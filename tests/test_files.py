# root_in and remove_empty_folders (ModelForge/files.py): the folder a file is in, and the empty folders a delete or a move leaves behind.
import os
import sys

import pytest
from ModelForge.files import remove_empty_folders, root_in, trash_possible


def test_root_in_is_the_root_that_holds_the_path(tmp_path):
    loras, other = str(tmp_path / "loras"), str(tmp_path / "other")
    assert root_in([other, loras], os.path.join(loras, "a", "b.safetensors")) == os.path.abspath(loras)


def test_folders_left_empty_go_up_to_the_root(tmp_path):
    root = str(tmp_path / "loras")
    os.makedirs(os.path.join(root, "a", "b"))
    remove_empty_folders(os.path.join(root, "a", "b"), root)
    assert os.path.isdir(root)
    assert not os.path.exists(os.path.join(root, "a"))


def test_a_folder_with_files_stays(tmp_path):
    root = str(tmp_path / "loras")
    os.makedirs(os.path.join(root, "c", "d"))
    open(os.path.join(root, "c", "keep.txt"), "w").close()
    remove_empty_folders(os.path.join(root, "c", "d"), root)
    assert not os.path.exists(os.path.join(root, "c", "d"))
    assert os.path.isfile(os.path.join(root, "c", "keep.txt"))


@pytest.mark.parametrize("left", [["b.safetensors"], []])
def test_a_linked_folder_stays_with_the_models_in_it(left, tmp_path):
    elsewhere, root = tmp_path / "other drive", str(tmp_path / "loras")
    elsewhere.mkdir()
    os.makedirs(root)
    for name in left:
        (elsewhere / name).touch()
    link = os.path.join(root, "linked")
    if sys.platform == "win32": # A junction, which needs no admin rights; rmdir would remove it whatever it leads to.
        import _winapi
        _winapi.CreateJunction(str(elsewhere), link)
    else:
        os.symlink(elsewhere, link, target_is_directory=True)
    remove_empty_folders(link, root)
    assert os.listdir(link) == left


def test_a_trash_needs_a_place_on_the_same_drive(tmp_path, monkeypatch):
    assert trash_possible(str(tmp_path), str(tmp_path))
    assert not trash_possible(str(tmp_path / "gone"), str(tmp_path))
    monkeypatch.setattr(os, "access", lambda path, mode: False) # Read-only.
    assert not trash_possible(str(tmp_path), str(tmp_path))
