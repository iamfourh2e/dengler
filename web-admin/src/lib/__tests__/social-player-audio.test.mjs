import test from "node:test"
import assert from "node:assert/strict"
import {
  buildFacebookVideoEmbedUrl,
  buildTikTokEmbedUrl,
  buildYouTubeEmbedUrl,
  sendYouTubeListeningHandshake,
  syncFacebookPlayerAudio,
  syncTikTokIframeAudio,
  syncYouTubeIframeAudio,
} from "../social-player-audio.ts"

test("embed URL builders include audio control parameters", () => {
  const ytMuted = buildYouTubeEmbedUrl(
    "dQw4w9WgXcQ",
    true,
    "http://localhost:5173"
  )
  assert.match(ytMuted, /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/)
  assert.match(ytMuted, /enablejsapi=1/)
  assert.match(ytMuted, /mute=1/)
  assert.match(ytMuted, /origin=http%3A%2F%2Flocalhost%3A5173/)

  const ttUnmuted = buildTikTokEmbedUrl("7400000000000000000", false)
  assert.match(ttUnmuted, /tiktok\.com\/player\/v1\/7400000000000000000/)
  assert.match(ttUnmuted, /mute=0/)

  const fbUnmuted = buildFacebookVideoEmbedUrl(
    "https://www.facebook.com/reel/123456",
    false
  )
  assert.match(fbUnmuted, /facebook\.com\/plugins\/video\.php/)
  assert.match(fbUnmuted, /mute=0/)
})

test("syncYouTubeIframeAudio sends mute and unMute+volume+play commands", () => {
  const sent = []
  const fakeIframe = {
    contentWindow: {
      postMessage(data, origin) {
        sent.push({ data, origin })
      },
    },
  }

  syncYouTubeIframeAudio(fakeIframe, false)
  assert.equal(sent.length, 3)
  assert.deepEqual(JSON.parse(sent[0].data), {
    event: "command",
    func: "unMute",
    args: [],
  })
  assert.deepEqual(JSON.parse(sent[1].data), {
    event: "command",
    func: "setVolume",
    args: [100],
  })
  assert.deepEqual(JSON.parse(sent[2].data), {
    event: "command",
    func: "playVideo",
    args: [],
  })

  sent.length = 0
  syncYouTubeIframeAudio(fakeIframe, true)
  assert.equal(sent.length, 1)
  assert.deepEqual(JSON.parse(sent[0].data), {
    event: "command",
    func: "mute",
    args: [],
  })
})

test("syncTikTokIframeAudio sends x-tiktok-player mute and unMute commands", () => {
  const sent = []
  const fakeIframe = {
    contentWindow: {
      postMessage(data) {
        sent.push(data)
      },
    },
  }

  syncTikTokIframeAudio(fakeIframe, false)
  assert.equal(sent.length, 3)
  assert.deepEqual(sent[0], { type: "unMute", "x-tiktok-player": true })
  assert.deepEqual(sent[1], {
    type: "changeVolume",
    value: 100,
    "x-tiktok-player": true,
  })
  assert.deepEqual(sent[2], { type: "play", "x-tiktok-player": true })

  sent.length = 0
  syncTikTokIframeAudio(fakeIframe, true)
  assert.deepEqual(sent, [{ type: "mute", "x-tiktok-player": true }])
})

test("syncFacebookPlayerAudio invokes mute, unmute, setVolume, and play", () => {
  const calls = []
  const fakePlayer = {
    play: () => calls.push("play"),
    pause: () => calls.push("pause"),
    mute: () => calls.push("mute"),
    unmute: () => calls.push("unmute"),
    setVolume: (v) => calls.push(`vol:${v}`),
  }

  syncFacebookPlayerAudio(fakePlayer, false)
  assert.deepEqual(calls, ["unmute", "vol:1", "play"])

  calls.length = 0
  syncFacebookPlayerAudio(fakePlayer, true)
  assert.deepEqual(calls, ["mute"])
})

test("sendYouTubeListeningHandshake posts listening event", () => {
  const sent = []
  const fakeIframe = {
    contentWindow: {
      postMessage(data) {
        sent.push(JSON.parse(data))
      },
    },
  }
  sendYouTubeListeningHandshake(fakeIframe, "fb-reel-1")
  assert.deepEqual(sent, [{ event: "listening", id: "fb-reel-1" }])
})
