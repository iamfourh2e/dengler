/**
 * Utilities for place search keywords (`Keywords: ...` metadata stored inside notes)
 * and multi-word matching across name, summary, notes, province, and category.
 */

export function parseKeywordList(raw: string | undefined): string[] {
  if (!raw) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of raw.split(/[,،、;\r\n]+/)) {
    const cleaned = part.trim().replace(/^#+/, "").trim()
    if (!cleaned) continue
    const key = cleaned.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(cleaned)
  }
  return out
}

export function formatKeywordsMetadata(raw: string | undefined): string {
  return parseKeywordList(raw).join(", ")
}

export function extractKeywordsFromNotes(notes: string | undefined): {
  keywords: string
  keywordList: string[]
  notesWithoutKeywords: string
} {
  if (!notes) {
    return { keywords: "", keywordList: [], notesWithoutKeywords: "" }
  }
  const collected: string[] = []
  const kept: string[] = []
  for (const line of notes.split(/\r?\n/)) {
    const m = line.trim().match(/^Keywords\s*:\s*(.+)$/i)
    if (m) {
      collected.push(m[1].trim())
    } else {
      kept.push(line)
    }
  }
  const normalized = formatKeywordsMetadata(collected.join(", "))
  return {
    keywords: normalized,
    keywordList: parseKeywordList(normalized),
    notesWithoutKeywords: kept.join("\n").trim(),
  }
}

export function appendKeywordsToNotes(notes: string, keywords: string): string {
  const { notesWithoutKeywords } = extractKeywordsFromNotes(notes)
  const formatted = formatKeywordsMetadata(keywords)
  const lines: string[] = []
  if (notesWithoutKeywords) lines.push(notesWithoutKeywords)
  if (formatted) lines.push(`Keywords: ${formatted}`)
  return lines.join("\n").trim()
}

export function tokenizeSearchQuery(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/[\s,、;]+/)
    .map((t) => t.replace(/^#+/, "").trim())
    .filter(Boolean)
}

export interface PlaceSearchFields {
  nameEn: string
  nameKm?: string
  notesEn?: string
  notesKm?: string
  summaryEn?: string
  summaryKm?: string
  provinceEn?: string
  provinceKm?: string
  categoryEn?: string
  categoryKm?: string
}

/**
 * Multi-word place matcher:
 * - Every token in `query` must appear across name, keywords/notes, summary, province, or category.
 * - Scores direct prefix/substring matches on place names highest, then keywords, then combined metadata.
 */
export function matchPlaceSearch(
  fields: PlaceSearchFields,
  query: string
): { matched: boolean; score: number } {
  const trimmed = query.trim().toLowerCase()
  if (!trimmed) return { matched: true, score: 0 }

  const nameEn = fields.nameEn.toLowerCase()
  const nameKm = (fields.nameKm ?? "").toLowerCase()
  const notesEn = (fields.notesEn ?? "").toLowerCase()
  const notesKm = (fields.notesKm ?? "").toLowerCase()
  const kwRaw = extractKeywordsFromNotes(notesEn).keywords.toLowerCase()
  const kwKmRaw = extractKeywordsFromNotes(notesKm).keywords.toLowerCase()
  const combinedHay = [
    nameEn,
    nameKm,
    notesEn,
    notesKm,
    (fields.summaryEn ?? "").toLowerCase(),
    (fields.summaryKm ?? "").toLowerCase(),
    (fields.provinceEn ?? "").toLowerCase(),
    (fields.provinceKm ?? "").toLowerCase(),
    (fields.categoryEn ?? "").toLowerCase(),
    (fields.categoryKm ?? "").toLowerCase(),
  ].join(" ")

  const tokens = tokenizeSearchQuery(trimmed)
  if (tokens.length === 0) return { matched: true, score: 0 }

  for (const tok of tokens) {
    if (!combinedHay.includes(tok)) {
      return { matched: false, score: 99 }
    }
  }

  if (nameEn.startsWith(trimmed) || nameKm.startsWith(trimmed)) {
    return { matched: true, score: 0 }
  }
  if (nameEn.includes(trimmed) || nameKm.includes(trimmed)) {
    return { matched: true, score: 1 }
  }
  if (tokens.every((tok) => `${nameEn} ${nameKm}`.includes(tok))) {
    return { matched: true, score: 1 }
  }
  if (
    (kwRaw || kwKmRaw) &&
    tokens.every((tok) => `${kwRaw} ${kwKmRaw}`.includes(tok))
  ) {
    return { matched: true, score: 2 }
  }
  return { matched: true, score: 3 }
}
