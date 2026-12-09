"""Verify JSON-LD in a completed Quartz release."""
import json
from html.parser import HTMLParser
from pathlib import Path
import xml.etree.ElementTree as ET
from urllib.parse import urlsplit


class Head(HTMLParser):
    def __init__(self):
        super().__init__()
        self.blocks = []
        self.active = False
        self.canonical = None
        self.excluded = False

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        self.active = tag == "script" and fields.get("type") == "application/ld+json"
        if tag == "link" and fields.get("rel") == "canonical":
            self.canonical = fields.get("href")
        if fields.get("name") == "robots":
            self.excluded = "noindex" in fields.get("content", "")

    def handle_endtag(self, tag):
        if tag == "script":
            self.active = False

    def handle_data(self, data):
        if self.active:
            self.blocks.append(json.loads(data))


root = Path("public/current")
articles = {
    e.text for e in ET.parse(root / "sitemap-pages.xml").findall(".//{*}loc")
    if not urlsplit(e.text).path.endswith("/")
}
found = set()
for page in root.rglob("*.html"):
    head = Head()
    head.feed(page.read_text().partition("</head>")[0])
    if page == root / "index.html":
        website, = head.blocks
        assert website["@type"] == "WebSite" and website["name"] == "微光集"
        assert website["url"] == head.canonical
    elif head.canonical in articles and not head.excluded:
        article, = head.blocks
        assert article["@type"] == "BlogPosting" and article["url"] == head.canonical
        assert article["headline"] and article["dateModified"] and article["datePublished"]
        assert article["author"] == {"@type": "Person", "name": "GoblinCwl",
                                     "url": urlsplit(head.canonical)._replace(path="/about").geturl()}
        found.add(head.canonical)
    else:
        assert not head.blocks, page
assert found == articles
print(f"Verified homepage, {len(found)} canonical articles, aliases and excluded pages")
