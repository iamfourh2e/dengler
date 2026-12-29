import test from "node:test"
import assert from "node:assert/strict"
import {
  encodeSongWithTitle,
  extractSongTitle,
  formatUploadedAudioLabel,
  mergeUploadedAudioTracks,
  stripSongTitleFragment,
} from "../uploaded-audio.ts"

test("mergeUploadedAudioTracks deduplicates by base URL and prefers latest non-empty title", () => {
  const merged = mergeUploadedAudioTracks(
    [
      {
        url: "/media/sub-111.mp3",
        title: "",
        source_name: "Kirirom",
        created_at: "2026-12-07T08:00:00Z",
      },
      {
        url: "https://cdn.example.com/song.mp3#name=Old%20Mix",
        title: "Old Mix",
        created_at: "2026-12-06T08:00:00Z",
      },
    ],
    [
      {
        url: "/media/sub-111.mp3",
        title: "បទខ្មែរថ្មី",
        created_at: "2026-12-08T09:00:00Z",
      },
      {
        url: "/media/sub-222.mp3",
        title: "Sunset Tro",
        created_at: "2026-12-09T10:00:00Z",
      },
    ]
  )

  assert.equal(merged.length, 3)
  assert.equal(merged[0].url, "/media/sub-222.mp3")
  assert.equal(merged[1].url, "/media/sub-111.mp3")
  assert.equal(merged[1].title, "បទខ្មែរថ្មី")
  assert.equal(merged[1].source_name, "Kirirom")
  assert.equal(merged[2].url, "https://cdn.example.com/song.mp3")
  assert.equal(merged[2].title, "Old Mix")
})

test("formatUploadedAudioLabel formats named, derived, source-tagged, and untitled tracks", () => {
  assert.equal(
    formatUploadedAudioLabel(
      { url: "/media/sub-1.mp3", title: "Angkor Beat" },
      "Uploaded MP3",
      0
    ),
    "Angkor Beat"
  )
  assert.equal(
    formatUploadedAudioLabel(
      { url: "https://example.com/audio/kantrum.mp3", title: "" },
      "Uploaded MP3",
      0
    ),
    "kantrum.mp3"
  )
  assert.equal(
    formatUploadedAudioLabel(
      { url: "/media/sub-1.mp3", title: "", source_name: "Kep" },
      "Uploaded MP3",
      0
    ),
    "Uploaded MP3 (Kep)"
  )
  assert.equal(
    formatUploadedAudioLabel(
      { url: "/media/sub-1.mp3", title: "" },
      "Uploaded MP3",
      2
    ),
    "Uploaded MP3 #3"
  )
})

test("encodeSongWithTitle and extractSongTitle round-trip cleanly", () => {
  const encoded = encodeSongWithTitle("/media/sub-abc.mp3", "រាំវង់ ២០២៦")
  assert.equal(stripSongTitleFragment(encoded), "/media/sub-abc.mp3")
  assert.equal(extractSongTitle(encoded), "រាំវង់ ២០២៦")
})
