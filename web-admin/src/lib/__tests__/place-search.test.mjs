import assert from "node:assert/strict"
import test from "node:test"
import {
  appendKeywordsToNotes,
  extractKeywordsFromNotes,
  matchPlaceSearch,
  parseKeywordList,
  tokenizeSearchQuery,
} from "../place-search.ts"

test("parseKeywordList splits bilingual keywords cleanly and deduplicates", () => {
  assert.deepEqual(
    parseKeywordList(" #archery , bow, បាញ់ធ្នូ, archery , កីឡា "),
    ["archery", "bow", "បាញ់ធ្នូ", "កីឡា"]
  )
})

test("appendKeywordsToNotes and extractKeywordsFromNotes round-trip cleanly", () => {
  const withKw = appendKeywordsToNotes(
    "Open daily 8am-6pm\nFacebook: https://facebook.com/reel/123",
    "archery, bow, បាញ់ធ្នូ"
  )
  assert.match(withKw, /^Keywords: archery, bow, បាញ់ធ្នូ$/m)

  const extracted = extractKeywordsFromNotes(withKw)
  assert.equal(extracted.keywords, "archery, bow, បាញ់ធ្នូ")
  assert.deepEqual(extracted.keywordList, ["archery", "bow", "បាញ់ធ្នូ"])
  assert.equal(
    extracted.notesWithoutKeywords,
    "Open daily 8am-6pm\nFacebook: https://facebook.com/reel/123"
  )
})

test("matchPlaceSearch matches multi-word queries across name, keywords, summary, and province", () => {
  const sample = {
    nameEn: "Archery field",
    nameKm: "កន្លែងបាញ់ព្រួញ",
    notesEn: "Equipment included\nKeywords: bow, arrow, បាញ់ធ្នូ",
    summaryEn: "Safe outdoor range for beginners",
    provinceEn: "Siem Reap",
    provinceKm: "សៀមរាប",
    categoryEn: "Attraction",
    categoryKm: "តំបន់ទេសចរណ៍",
  }

  assert.deepEqual(matchPlaceSearch(sample, "archery"), { matched: true, score: 0 })
  assert.deepEqual(matchPlaceSearch(sample, "បាញ់ធ្នូ"), { matched: true, score: 2 })
  assert.deepEqual(matchPlaceSearch(sample, "bow siem reap"), { matched: true, score: 3 })
  assert.deepEqual(matchPlaceSearch(sample, "beginners សៀមរាប"), {
    matched: true,
    score: 3,
  })
  assert.equal(matchPlaceSearch(sample, "waterfall").matched, false)
  assert.deepEqual(tokenizeSearchQuery(" #bow, សៀមរាប "), ["bow", "សៀមរាប"])
})
