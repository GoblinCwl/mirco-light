"""Check initial HTML through the public gateway, including the current Share entries."""
import json
from html.parser import HTMLParser
from urllib.parse import quote
from urllib.request import urlopen
from os import environ

origin = environ.get("BASE_URL", "https://goblincwl.site").rstrip("/")


class Head(HTMLParser):
    noindex = False

    def handle_starttag(self, name, attrs):
        attrs = dict(attrs)
        if name == "meta" and attrs.get("name") == "robots":
            self.noindex |= "noindex" in attrs.get("content", "").lower()


def check(path, excluded):
    head = Head()
    with urlopen(origin + path, timeout=15) as response:
        head.feed(response.read().decode().partition("</head>")[0])
    assert head.noindex == excluded, path
    print("OK", path)


check("/Repo/", False)
check("/Repo/?language=Python", True)
check("/Repo/CloudArc/?utm_source=test", False)
for query in ("path=README.md", "ref=master", "tab=commits", "page=2", "commit=example"):
    check("/Repo/CloudArc/?" + query, True)
check("/Share/", False)
check("/Share/" + quote("空间/"), True)
with urlopen(origin + "/api/public/quartz/entries", timeout=15) as response:
    entries = json.load(response)["entries"]
for entry in entries:
    if entry["kind"] == "share":
        check("/Share/" + quote("分享/" + entry["id"] + "/"), entry["protected"])

check("/Share/" + quote("分享/文章附件/QuickAdd x OpenCode/"), True)
check("/Share/" + quote("分享/文章附件/QuickAdd x OpenCode/生成 Tags/generate-tags.js"), True)
