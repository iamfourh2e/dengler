import test from "node:test"
import assert from "node:assert/strict"
import {
  extractFacebookPreview,
  extractFirstCommentUrl,
  extractTikTokEmbedUrl,
  extractYouTubeEmbedUrl,
  formatCompactUrlLabel,
  formatFacebookPageLabel,
  isFacebookPageOrProfileUrl,
  isFacebookVideoUrl,
  tokenizeCommentText,
} from "../comment-links.ts"

test("tokenizeCommentText converts embedded TikTok/YouTube/Facebook URLs to compact links", () => {
  const tokens = tokenizeCommentText(
    "Check this out https://www.tiktok.com/@seanyuth_/video/7707916522777316616?is_from_webapp=1&sender_device=pc&web_id=7673343674797295112 nice place!"
  )
  assert.equal(tokens.length, 3)
  assert.equal(tokens[0].type, "text")
  assert.equal(tokens[1].type, "link")
  assert.match(tokens[1].href ?? "", /^https:\/\/www\.tiktok\.com\/@seanyuth_\/video\/7707916522777316616/)
  assert.equal(tokens[1].label, "tiktok.com/@seanyuth_/video/7707916522777...")
  assert.equal(tokens[2].type, "text")
})

test("extractTikTokEmbedUrl extracts video/photo player v1 URL and @creator", () => {
  const res = extractTikTokEmbedUrl(
    "https://www.tiktok.com/@chharin24/video/7714205323745086740?is_from_webapp=1"
  )
  assert.ok(res)
  assert.equal(res.creator, "@chharin24")
  assert.match(res.embedUrl ?? "", /^https:\/\/www\.tiktok\.com\/player\/v1\/7714205323745086740/)

  const shortRes = extractTikTokEmbedUrl("https://vt.tiktok.com/ZSabc123/")
  assert.ok(shortRes)
  assert.equal(shortRes.embedUrl, null)
})

test("extractYouTubeEmbedUrl and extractFacebookPreview handle standard and short URLs", () => {
  assert.equal(
    extractYouTubeEmbedUrl("https://www.youtube.com/shorts/abcDEF12"),
    "https://www.youtube-nocookie.com/embed/abcDEF12"
  )
  const fb = extractFacebookPreview("https://m.facebook.com/reel/9988776655")
  assert.ok(fb)
  assert.match(fb.embedUrl ?? "", /plugins\/video\.php/)
})

test("extractFirstCommentUrl prioritizes linkUrl then falls back to URL inside content", () => {
  assert.equal(
    extractFirstCommentUrl("hello", "www.youtube.com/watch?v=xyz12345"),
    "https://www.youtube.com/watch?v=xyz12345"
  )
  assert.equal(
    extractFirstCommentUrl("see tiktok.com/@seanyuth_/video/7707916522777316616"),
    "https://tiktok.com/@seanyuth_/video/7707916522777316616"
  )
  assert.equal(formatCompactUrlLabel("https://example.com/a"), "example.com/a")
})

test("Facebook Page and Profile URL helpers recognize pages and accounts distinctly from Reels", () => {
  assert.equal(
    isFacebookPageOrProfileUrl("https://www.facebook.com/KaiyoCafe"),
    true
  )
  assert.equal(
    isFacebookPageOrProfileUrl("https://www.facebook.com/profile.php?id=1000123456789"),
    true
  )
  assert.equal(
    isFacebookPageOrProfileUrl("https://web.facebook.com/people/PhumiScope/1000999"),
    true
  )
  assert.equal(isFacebookPageOrProfileUrl("https://fb.com/denglerkh"), true)
  assert.equal(
    isFacebookPageOrProfileUrl("https://www.facebook.com/reel/1234567890"),
    false
  )
  assert.equal(isFacebookPageOrProfileUrl("https://www.facebook.com/login"), false)

  assert.equal(isFacebookVideoUrl("https://www.facebook.com/reel/1234567890"), true)
  assert.equal(
    formatFacebookPageLabel("https://www.facebook.com/KaiyoCafe"),
    "@KaiyoCafe"
  )
  assert.equal(
    formatFacebookPageLabel("https://www.facebook.com/profile.php?id=1000123"),
    "Facebook Profile"
  )
})
