export const MAX_UPLOAD_PHOTO_BYTES = 5 * 1024 * 1024

const SUPPORTED_UPLOAD_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
])

const PREFERRED_CLIPBOARD_IMAGE_ORDER = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]

function extensionForImageMime(mime: string): string {
  switch (mime.toLowerCase()) {
    case "image/jpeg":
    case "image/jpg":
      return "jpg"
    case "image/webp":
      return "webp"
    case "image/gif":
      return "gif"
    default:
      return "png"
  }
}

export function normalizeClipboardImageFile(file: File, index = 0): File {
  const mime = (file.type || "image/png").toLowerCase()
  const rawName = (file.name || "").trim()
  const needsName =
    !rawName || /^image\.(png|jpe?g|webp|gif)$/i.test(rawName)
  if (!needsName) return file
  const ext = extensionForImageMime(mime)
  const suffix = index > 0 ? `-${index + 1}` : ""
  return new File([file], `pasted-photo-${Date.now()}${suffix}.${ext}`, {
    type: mime.startsWith("image/") ? mime : "image/png",
    lastModified: file.lastModified || Date.now(),
  })
}

export function dataUrlToImageFile(dataUrl: string, index = 0): File | null {
  const trimmed = dataUrl.trim()
  const match = trimmed.match(
    /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/i
  )
  if (!match) return null
  const mime = match[1].toLowerCase()
  const base64 = match[2]
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  const ext = extensionForImageMime(mime)
  const suffix = index > 0 ? `-${index + 1}` : ""
  return new File([bytes], `pasted-photo-${Date.now()}${suffix}.${ext}`, {
    type: mime,
  })
}

export function extractDataUrlFromClipboardHtmlOrText(raw: string): string | null {
  if (!raw) return null
  const directMatch = raw.match(
    /data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+/i
  )
  return directMatch ? directMatch[0] : null
}

/**
 * Extract image files from a React/DOM ClipboardEvent.clipboardData or DragEvent.dataTransfer.
 * Accepts binary image items/files first, falling back to inline base64 data:image URLs.
 */
export function extractImagesFromClipboardData(
  data: {
    items?: ArrayLike<{ kind?: string; type?: string; getAsFile?: () => File | null }>
    files?: ArrayLike<File>
    getData?: (format: string) => string
  } | null | undefined,
  maxCount = 4
): File[] {
  if (!data || maxCount <= 0) return []
  const collected: File[] = []
  const seen = new Set<string>()

  const pushUnique = (rawFile: File | null | undefined) => {
    if (!rawFile || collected.length >= maxCount) return
    const type = (rawFile.type || "").toLowerCase()
    const looksLikeImageByName = /\.(png|jpe?g|webp|gif|bmp|heic)$/i.test(
      rawFile.name || ""
    )
    if (!type.startsWith("image/") && !looksLikeImageByName) return
    const normalized = normalizeClipboardImageFile(rawFile, collected.length)
    const key = `${normalized.size}:${normalized.type}:${rawFile.name || ""}`
    if (seen.has(key)) return
    seen.add(key)
    collected.push(normalized)
  }

  if (data.items) {
    for (let i = 0; i < data.items.length && collected.length < maxCount; i++) {
      const item = data.items[i]
      if (!item) continue
      const isFile = item.kind === "file" || (!item.kind && (item.type || "").startsWith("image/"))
      if (isFile && typeof item.getAsFile === "function") {
        pushUnique(item.getAsFile())
      }
    }
  }

  if (collected.length === 0 && data.files) {
    for (let i = 0; i < data.files.length && collected.length < maxCount; i++) {
      pushUnique(data.files[i])
    }
  }

  if (collected.length === 0 && typeof data.getData === "function") {
    const htmlDataUrl = extractDataUrlFromClipboardHtmlOrText(
      data.getData("text/html") || ""
    )
    const textDataUrl =
      htmlDataUrl ||
      extractDataUrlFromClipboardHtmlOrText(data.getData("text/plain") || "")
    if (textDataUrl) {
      const f = dataUrlToImageFile(textDataUrl, 0)
      if (f) collected.push(f)
    }
  }

  return collected
}

/**
 * Reads image files directly via async navigator.clipboard.read() (used by Paste button).
 * Throws Error("CLIPBOARD_UNSUPPORTED") if the browser blocks or lacks Clipboard.read().
 */
export async function readImagesFromNavigatorClipboard(
  maxCount = 4
): Promise<File[]> {
  if (
    typeof navigator === "undefined" ||
    !navigator.clipboard ||
    typeof navigator.clipboard.read !== "function"
  ) {
    throw new Error("CLIPBOARD_UNSUPPORTED")
  }

  let items: ClipboardItems
  try {
    items = await navigator.clipboard.read()
  } catch {
    throw new Error("CLIPBOARD_UNSUPPORTED")
  }

  const files: File[] = []
  for (const item of items) {
    if (files.length >= maxCount) break
    const types = Array.from(item.types ?? [])
    const preferred =
      PREFERRED_CLIPBOARD_IMAGE_ORDER.find((t) => types.includes(t)) ??
      types.find((t) => t.startsWith("image/"))

    if (preferred) {
      try {
        const blob = await item.getType(preferred)
        const ext = extensionForImageMime(preferred)
        const suffix = files.length > 0 ? `-${files.length + 1}` : ""
        files.push(
          new File([blob], `pasted-photo-${Date.now()}${suffix}.${ext}`, {
            type: preferred,
          })
        )
        continue
      } catch {
        // try next item
      }
    }

    if (types.includes("text/html") || types.includes("text/plain")) {
      for (const fmt of ["text/html", "text/plain"]) {
        if (!types.includes(fmt)) continue
        try {
          const textBlob = await item.getType(fmt)
          const rawText = await textBlob.text()
          const dataUrl = extractDataUrlFromClipboardHtmlOrText(rawText)
          if (dataUrl) {
            const converted = dataUrlToImageFile(dataUrl, files.length)
            if (converted) {
              files.push(converted)
              break
            }
          }
        } catch {
          // ignore unreadable text flavor
        }
      }
    }
  }

  return files.slice(0, maxCount)
}

/**
 * Ensures pasted/dropped images match backend JPEG/PNG/WebP rules and fit within 5 MB
 * (e.g., shrinks large Retina PNG screenshots cleanly via Canvas when needed).
 */
export async function prepareImageFileForUpload(
  file: File,
  maxBytes = MAX_UPLOAD_PHOTO_BYTES
): Promise<File> {
  const mime = (file.type || "").toLowerCase()
  const needsConvert = !SUPPORTED_UPLOAD_IMAGE_MIME.has(mime)
  const needsShrink = file.size > Math.floor(maxBytes * 0.92)
  if (!needsConvert && !needsShrink) {
    return file
  }
  if (typeof document === "undefined" || typeof URL === "undefined") {
    return file
  }

  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error("Image decode failed"))
      el.src = objectUrl
    })

    const maxDim = 2200
    const scale = Math.min(
      1,
      maxDim / Math.max(1, img.naturalWidth || img.width),
      maxDim / Math.max(1, img.naturalHeight || img.height)
    )
    const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale))
    const height = Math.max(
      1,
      Math.round((img.naturalHeight || img.height) * scale)
    )

    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d")
    if (!ctx) return file
    ctx.drawImage(img, 0, 0, width, height)

    for (const quality of [0.88, 0.76, 0.62]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", quality)
      )
      if (!blob) continue
      if (blob.size <= maxBytes || quality === 0.62) {
        const stem = (file.name || "pasted-photo").replace(/\.[^.]+$/, "")
        return new File([blob], `${stem}.jpg`, { type: "image/jpeg" })
      }
    }
    return file
  } catch {
    return file
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
