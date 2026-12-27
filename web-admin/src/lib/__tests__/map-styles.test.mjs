import assert from "node:assert/strict"
import test from "node:test"
import {
  isDownloadableMapStyle,
  resolveDownloadableStyleId,
} from "../map-styles.ts"

test("raster tile-template styles are downloadable", () => {
  assert.equal(isDownloadableMapStyle("osm"), true)
  assert.equal(isDownloadableMapStyle("google_satellite"), true)
  assert.equal(isDownloadableMapStyle("opentopo"), true)
})

test("vector GL styles are not downloadable", () => {
  assert.equal(isDownloadableMapStyle("bright"), false)
  assert.equal(isDownloadableMapStyle("liberty"), false)
  assert.equal(isDownloadableMapStyle("voyager"), false)
})

test("resolveDownloadableStyleId falls back to osm for vector styles", () => {
  assert.equal(resolveDownloadableStyleId("bright"), "osm")
  assert.equal(resolveDownloadableStyleId("google_hybrid"), "google_hybrid")
  assert.equal(resolveDownloadableStyleId("osm"), "osm")
})
