import re
from html.parser import HTMLParser
# What a creator wrote on Civitai (HTML) as plain text: paragraphs, line breaks and list items stay, pictures, links' addresses and everything else go.
PARAGRAPHS = {"p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "blockquote", "pre", "table", "hr"}
LINES = {"br", "div", "tr"}
CELLS = {"td", "th"}
UNSEEN = {"script", "style"} # Their content isn't text of the page.
HTML_CHARACTERS, TEXT_CHARACTERS = 200_000, 20_000 # Read and kept at most.


class TextReader(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts, self.hidden, self.as_written = [], 0, 0 # as_written: inside <pre>, where line breaks count.

    def handle_starttag(self, tag, attrs):
        if tag == "pre":
            self.as_written += 1
        if tag in UNSEEN:
            self.hidden += 1
        elif tag in PARAGRAPHS:
            self.parts.append("\n\n")
        elif tag in LINES:
            self.parts.append("\n")
        elif tag in CELLS:
            self.parts.append(" ")
        elif tag == "li":
            self.parts.append("\n• ")

    def handle_endtag(self, tag):
        if tag == "pre":
            self.as_written = max(0, self.as_written - 1)
        if tag in UNSEEN:
            self.hidden = max(0, self.hidden - 1)
        elif tag in PARAGRAPHS:
            self.parts.append("\n\n")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data if self.as_written else re.sub(r"\s+", " ", data))


def html_text(html):
    if not isinstance(html, str):
        return ""
    reader = TextReader()
    reader.feed(html[:HTML_CHARACTERS])
    reader.close()
    lines = [line.strip() for line in "".join(reader.parts).splitlines()]
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(lines))
    return re.sub(r"•\s+", "• ", text).strip()[:TEXT_CHARACTERS] # A list item's own paragraph stays on its line.
