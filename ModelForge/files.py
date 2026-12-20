# Folders of the model and wildcard files: the folder a file is in, and the empty folders a delete or a move leaves behind.
import os


# The one of the roots (the ComfyUI folders of a kind, or the wildcards folder) that holds path.
def root_in(roots, path):
    path = os.path.abspath(path)
    return next(root for root in map(os.path.abspath, roots) if path.startswith(root + os.sep))


# Folders left empty by a delete or a move go too, up to (not including) the root. A linked folder stays: on Windows rmdir removes a junction
# whatever the folder it leads to holds (st_reparse_tag: os.path.isjunction needs Python 3.12).
def remove_empty_folders(folder, root):
    while folder != root and folder.startswith(root + os.sep):
        try:
            if os.path.islink(folder) or getattr(os.lstat(folder), "st_reparse_tag", 0):
                return
            os.rmdir(folder)
        except OSError: # Not empty (or not removable): it stays, and so do the folders above it.
            return
        folder = os.path.dirname(folder)


# Whether a file deleted from folder can wait in a trash in place: on the same drive (moving it to another one would copy gigabytes), and writable.
def trash_possible(place, folder):
    try:
        return os.stat(place).st_dev == os.stat(folder).st_dev and os.access(place, os.W_OK)
    except OSError:
        return False
