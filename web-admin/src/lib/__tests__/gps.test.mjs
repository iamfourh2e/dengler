import assert from "node:assert/strict"
import test from "node:test"
import {
  extractCompassHeading,
  getCurrentGpsPosition,
  getGpsErrorKey,
  GpsError,
  watchGpsPosition,
} from "../gps.ts"

function makePosition(lat, lng, overrides = {}) {
  return {
    coords: {
      latitude: lat,
      longitude: lng,
      accuracy: 12,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      ...overrides,
    },
    timestamp: 1700000000000,
  }
}

test("getCurrentGpsPosition resolves high-accuracy fix directly", async () => {
  const calls = []
  const geo = {
    getCurrentPosition(ok, _err, opts) {
      calls.push(opts)
      ok(makePosition(11.5564, 104.9282, { heading: 90, speed: 3.5 }))
    },
    watchPosition() {
      return 1
    },
    clearWatch() {},
  }

  const fix = await getCurrentGpsPosition({
    geolocation: geo,
    isSecureContext: true,
  })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].enableHighAccuracy, true)
  assert.equal(fix.lat, 11.5564)
  assert.equal(fix.lng, 104.9282)
  assert.equal(fix.heading, 90)
  assert.equal(fix.speed, 3.5)
})

test("getCurrentGpsPosition falls back to standard accuracy on POSITION_UNAVAILABLE", async () => {
  const calls = []
  const geo = {
    getCurrentPosition(ok, err, opts) {
      calls.push(opts)
      if (opts.enableHighAccuracy) {
        err({ code: 2, message: "kCLErrorLocationUnknown" })
      } else {
        ok(makePosition(13.3633, 103.8564))
      }
    },
    watchPosition() {
      return 1
    },
    clearWatch() {},
  }

  const fix = await getCurrentGpsPosition({
    geolocation: geo,
    isSecureContext: true,
  })
  assert.equal(calls.length, 2)
  assert.equal(calls[0].enableHighAccuracy, true)
  assert.equal(calls[1].enableHighAccuracy, false)
  assert.equal(fix.lat, 13.3633)
  assert.equal(fix.lng, 103.8564)
})

test("getCurrentGpsPosition does not retry on PERMISSION_DENIED", async () => {
  let count = 0
  const geo = {
    getCurrentPosition(_ok, err) {
      count++
      err({ code: 1, message: "User denied Geolocation" })
    },
    watchPosition() {
      return 1
    },
    clearWatch() {},
  }

  await assert.rejects(
    () => getCurrentGpsPosition({ geolocation: geo, isSecureContext: true }),
    (err) => err instanceof GpsError && err.code === "PERMISSION_DENIED"
  )
  assert.equal(count, 1)
})

test("getCurrentGpsPosition rejects with INSECURE_CONTEXT when not secure", async () => {
  await assert.rejects(
    () => getCurrentGpsPosition({ isSecureContext: false }),
    (err) => err instanceof GpsError && err.code === "INSECURE_CONTEXT"
  )
})

test("watchGpsPosition downgrades to standard accuracy on POSITION_UNAVAILABLE and cleans up", () => {
  const watchOpts = []
  const cleared = []
  let nextId = 10
  const fixes = []

  const geo = {
    getCurrentPosition() {},
    watchPosition(ok, err, opts) {
      const id = ++nextId
      watchOpts.push(opts)
      if (opts.enableHighAccuracy) {
        err({ code: 2, message: "unavailable" })
      } else {
        ok(makePosition(10.6104, 104.1814))
      }
      return id
    },
    clearWatch(id) {
      cleared.push(id)
    },
  }

  const stop = watchGpsPosition(
    (fix) => fixes.push(fix),
    undefined,
    { geolocation: geo, isSecureContext: true }
  )

  assert.equal(watchOpts.length, 2)
  assert.equal(watchOpts[0].enableHighAccuracy, true)
  assert.equal(watchOpts[1].enableHighAccuracy, false)
  assert.equal(fixes.length, 1)
  assert.equal(fixes[0].lat, 10.6104)

  stop()
  assert.deepEqual(cleared, [11, 12])
})

test("getGpsErrorKey maps every GpsErrorCode to a valid translation key", () => {
  assert.equal(getGpsErrorKey("PERMISSION_DENIED"), "gpsPermissionDenied")
  assert.equal(getGpsErrorKey("INSECURE_CONTEXT"), "gpsInsecureContext")
  assert.equal(getGpsErrorKey("UNSUPPORTED"), "gpsUnsupported")
  assert.equal(getGpsErrorKey("POSITION_UNAVAILABLE"), "gpsError")
  assert.equal(getGpsErrorKey("TIMEOUT"), "gpsError")
})

test("extractCompassHeading supports iOS webkitCompassHeading and Android absolute alpha", () => {
  assert.equal(
    extractCompassHeading({ alpha: null, webkitCompassHeading: 125.5 }),
    125.5
  )
  assert.equal(
    extractCompassHeading({ alpha: null, webkitCompassHeading: -30 }),
    330
  )
  assert.equal(extractCompassHeading({ alpha: 90, absolute: true }), 270)
  assert.equal(extractCompassHeading({ alpha: 90, absolute: false }), null)
  assert.equal(extractCompassHeading(null), null)
})
