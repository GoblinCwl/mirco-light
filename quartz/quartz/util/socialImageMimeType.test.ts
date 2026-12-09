import assert from "node:assert/strict"
import test from "node:test"
import { socialImageMimeType } from "./socialImageMimeType"

test("social image MIME follows the URL path, ignoring query and fragment", () => {
  for (const [file, expected] of [
    ["og-image.png", "image/png"], ["cover.JPG?v=1", "image/jpeg"],
    ["logo.svg#mark", "image/svg+xml"], ["photo.webp", "image/webp"],
    ["download?file=cover.png", undefined],
  ] as const) {
    assert.equal(socialImageMimeType("https://example.org/" + file), expected)
  }
})
