import assert from "node:assert/strict"
import test from "node:test"
import {
  extractDataUrlFromClipboardHtmlOrText,
  extractImagesFromClipboardData,
} from "../clipboard-image.ts"

test("extractImagesFromClipboardData extracts image files from clipboard items", () => {
  const pngBlob = new File([new Uint8Array([137, 80, 78, 71])], "image.png", {
    type: "image/png",
  })
  const files = extractImagesFromClipboardData(
    {
      items: [
        {
          kind: "string",
          type: "text/plain",
          getAsFile: () => null,
        },
        {
          kind: "file",
          type: "image/png",
          getAsFile: () => pngBlob,
        },
      ],
    },
    4
  )

  assert.equal(files.length, 1)
  assert.equal(files[0].type, "image/png")
  assert.match(files[0].name, /^pasted-photo-.*\.png$/)
})

test("extractImagesFromClipboardData respects remaining slot limit and ignores non-images", () => {
  const a = new File([new Uint8Array([1, 2])], "a.jpg", { type: "image/jpeg" })
  const b = new File([new Uint8Array([3, 4, 5])], "b.webp", {
    type: "image/webp",
  })
  const txt = new File([new Uint8Array([65])], "note.txt", {
    type: "text/plain",
  })

  const files = extractImagesFromClipboardData(
    {
      files: [txt, a, b],
    },
    1
  )

  assert.equal(files.length, 1)
  assert.equal(files[0].name, "a.jpg")
})

test("extractDataUrlFromClipboardHtmlOrText finds embedded base64 data:image URLs", () => {
  const html =
    '<meta charset="utf-8"><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==" alt="x"/>'
  const found = extractDataUrlFromClipboardHtmlOrText(html)
  assert.equal(found, "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==")

  const dataUrlFile = extractImagesFromClipboardData(
    {
      items: [],
      getData: (fmt) => (fmt === "text/html" ? html : ""),
    },
    4
  )
  assert.equal(dataUrlFile.length, 1)
  assert.equal(dataUrlFile[0].type, "image/png")
})
