"""Check metadata as served to a client that does not execute JavaScript."""
import json
import os
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from urllib.request import urlopen
from xml.etree import ElementTree

origin = os.getenv("BASE_URL", "https://goblincwl.site").rstrip("/")


class Head(HTMLParser):
    def __init__(self):
        super().__init__()
        self.active = ""
        self.title = ""
        self.meta = {}
        self.schemas = []

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        self.active = tag if tag == "title" or fields.get("type") == "application/ld+json" else ""
        if tag == "meta":
            self.meta[fields.get("property") or fields.get("name")] = fields.get("content")

    def handle_data(self, data):
        if self.active == "title":
            self.title += data
        elif self.active == "script":
            self.schemas.append(json.loads(data))

    def handle_endtag(self, tag):
        self.active = ""


def read(url):
    head = Head()
    with urlopen(url, timeout=15) as response:
        head.feed(response.read().decode().partition("</head>")[0])
    return head


def check_work(url):
    section = url[len(origin):].split("/")[1]
    head = read(url)
    assert head.title == head.meta["og:title"] == head.meta["twitter:title"], url
    assert head.title != f"星域: {section} · 微光集", url
    assert head.meta.get("description") == head.meta.get("og:description") == head.meta.get("twitter:description"), url
    schema, = head.schemas
    assert schema["@type"] in {"Repo": ["SoftwareSourceCode"], "Video": ["VideoObject"],
                               "Share": ["CollectionPage", "WebPage"]}[section], url
    assert schema["name"] + " · 微光集" == head.title and schema["url"] == url, url


with urlopen(origin + "/sitemap-works.xml", timeout=15) as response:
    works = [loc.text for loc in ElementTree.parse(response).findall(".//{*}loc")]
with ThreadPoolExecutor(4) as pool:
    list(pool.map(check_work, works))
for path in ("/archives/", "/reading/", "/tags/", "/friends/"):
    assert read(origin + path).meta.get("description") not in (None, "", "无描述"), path
print(f"Verified server-rendered metadata for {len(works)} works and 4 portals")
