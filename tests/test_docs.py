# The README follows the code (the docs agent, .claude/agents/docs.md, keeps it so): every link inside it leads to a heading that exists,
# every file or picture it shows is there, and every picture in docs/images is shown.
import os
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[1]
README = (ROOT / "README.md").read_text(encoding="utf-8").replace("\r\n", "\n")


# A heading's anchor as GitHub makes it: lower case, without punctuation, spaces as hyphens.
def anchor(heading):
    return re.sub(r"[^\w\- ]", "", heading.strip().lower()).replace(" ", "-")


HEADINGS = [(match.start(), len(match.group(1)), anchor(match.group(2))) for match in re.finditer(r"^(#{1,6}) (.+)$", README, re.M)]


def test_links_inside_the_readme_lead_to_headings():
    slugs = {slug for _, _, slug in HEADINGS}
    assert sorted({link for link in re.findall(r"\]\(#([^)]+)\)", README) if link not in slugs}) == []


def test_the_files_and_pictures_it_shows_are_there():
    shown = [match.group(1) or match.group(2) for match in re.finditer(r"\]\((?!https?:|#|mailto:)([^)\s]+)\)|<img src=\"(?!https?:)([^\"]+)\"", README)]
    assert [path for path in shown if not (ROOT / path.split("#")[0]).exists()] == []


def test_every_picture_in_docs_images_is_shown():
    used = set(re.findall(r"docs/images/([\w.-]+)", README))
    assert sorted(set(os.listdir(ROOT / "docs" / "images")) - used) == []
