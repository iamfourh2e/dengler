import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

const __dirname = dirname(fileURLToPath(import.meta.url))
const en = JSON.parse(
  readFileSync(resolve(__dirname, "../../locales/en.json"), "utf8")
)
const km = JSON.parse(
  readFileSync(resolve(__dirname, "../../locales/km.json"), "utf8")
)

function extractPlaceholders(str) {
  return [...str.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()
}

test("en.json and km.json have identical keys", () => {
  const enKeys = Object.keys(en).sort()
  const kmKeys = Object.keys(km).sort()

  const missingInKm = enKeys.filter((k) => !(k in km))
  const missingInEn = kmKeys.filter((k) => !(k in en))

  assert.deepEqual(missingInKm, [], `Keys missing in km.json: ${missingInKm.join(", ")}`)
  assert.deepEqual(missingInEn, [], `Keys missing in en.json: ${missingInEn.join(", ")}`)
})

test("all i18n values are non-empty strings", () => {
  for (const [k, v] of Object.entries(en)) {
    assert.equal(typeof v, "string", `en.${k} must be a string`)
    assert.ok(v.trim().length > 0, `en.${k} must not be empty`)
  }
  for (const [k, v] of Object.entries(km)) {
    assert.equal(typeof v, "string", `km.${k} must be a string`)
    assert.ok(v.trim().length > 0, `km.${k} must not be empty`)
  }
})

test("i18n interpolation placeholders match between en.json and km.json", () => {
  for (const key of Object.keys(en)) {
    const enVars = extractPlaceholders(en[key])
    const kmVars = extractPlaceholders(km[key])
    assert.deepEqual(
      kmVars,
      enVars,
      `Placeholder mismatch for "${key}": en=[${enVars.join(",")}] km=[${kmVars.join(",")}]`
    )
  }
})
