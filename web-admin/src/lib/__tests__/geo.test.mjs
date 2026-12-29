import assert from "node:assert/strict"
import test from "node:test"
import {
  inferCategoryFromPlaceText,
  parseGoogleMapsDetails,
  parseLocationInput,
} from "../location-input.ts"

test("parseLocationInput parses direct lat, lng coordinates", () => {
  const pt = parseLocationInput("11.528559982190956, 104.81327229474547")
  assert.deepEqual(pt, {
    lat: 11.528559982190956,
    lng: 104.81327229474547,
  })
})

test("parseLocationInput parses Google Maps !3d!4d pin URL", () => {
  const pt = parseLocationInput(
    "https://www.google.com/maps/place/Test/@11.5000,104.8000,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d11.52856!4d104.81327"
  )
  assert.deepEqual(pt, { lat: 11.52856, lng: 104.81327 })
})

test("parseLocationInput parses Google Maps /maps/search/lat,+lng URL", () => {
  const pt = parseLocationInput(
    "https://www.google.com/maps/search/11.528582,+104.813318?entry=tts"
  )
  assert.deepEqual(pt, { lat: 11.528582, lng: 104.813318 })
})

test("parseLocationInput parses Google Maps ?q=lat,lng URL", () => {
  const pt = parseLocationInput("https://maps.google.com/?q=11.52856,104.81327")
  assert.deepEqual(pt, { lat: 11.52856, lng: 104.81327 })
})

test("parseLocationInput returns null for short share links and invalid coords", () => {
  assert.equal(parseLocationInput("https://maps.app.goo.gl/hhrh5WBP49hWpAHq5"), null)
  assert.equal(parseLocationInput("95.123, 104.813"), null)
  assert.equal(parseLocationInput("0, 0"), null)
  assert.equal(parseLocationInput(""), null)
})

test("parseGoogleMapsDetails extracts pin, bilingual names, and category", () => {
  const details = parseGoogleMapsDetails(
    "https://www.google.com/maps/place/Kaiyo+Cafe+%26+Eatery+%7C+%E1%9E%81%E1%9F%83%E1%9E%99%E1%9F%89%E1%9E%BC/@13.1100202,103.1744572,3790m/data=!3m1!1e3!4m6!3m5!1s0x3105354fc490082b:0xdc4fff94ca3aa04d!8m2!3d13.1115625!4d103.1656875!16s%2Fg%2F11xvlxh74h?entry=ttu"
  )
  assert.deepEqual(details.point, { lat: 13.1115625, lng: 103.1656875 })
  assert.equal(details.nameEn, "Kaiyo Cafe & Eatery")
  assert.equal(details.nameKm, "ខៃយ៉ូ")
  assert.equal(details.inferredCategory, "CHECKPOINT_CATEGORY_FOOD_CAFE")
  assert.equal(
    inferCategoryFromPlaceText("★★★★★ · ហាង​កាហ្វេ"),
    "CHECKPOINT_CATEGORY_FOOD_CAFE"
  )
})
