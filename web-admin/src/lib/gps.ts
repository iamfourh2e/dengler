import type { GeoPoint } from "@/api/types"

export type GpsErrorCode =
  | "UNSUPPORTED"
  | "INSECURE_CONTEXT"
  | "PERMISSION_DENIED"
  | "POSITION_UNAVAILABLE"
  | "TIMEOUT"

export interface GpsFix extends GeoPoint {
  accuracy: number | null
  heading: number | null
  speed: number | null
  timestamp: number
}

export class GpsError extends Error {
  code: GpsErrorCode

  constructor(code: GpsErrorCode, message?: string) {
    super(message ?? code)
    this.name = "GpsError"
    this.code = code
  }
}

export interface GpsPositionOptions {
  highAccuracyTimeoutMs?: number
  fallbackTimeoutMs?: number
  maximumAgeMs?: number
  fallbackMaximumAgeMs?: number
  geolocation?: Geolocation
  isSecureContext?: boolean
}

export interface GpsWatchOptions {
  highAccuracyTimeoutMs?: number
  fallbackTimeoutMs?: number
  highAccuracyMaxAgeMs?: number
  fallbackMaxAgeMs?: number
  geolocation?: Geolocation
  isSecureContext?: boolean
}

function toGpsFix(pos: GeolocationPosition): GpsFix {
  const { latitude, longitude, accuracy, heading, speed } = pos.coords
  return {
    lat: Number(latitude.toFixed(6)),
    lng: Number(longitude.toFixed(6)),
    accuracy: Number.isFinite(accuracy) ? accuracy : null,
    heading:
      typeof heading === "number" && Number.isFinite(heading) ? heading : null,
    speed: typeof speed === "number" && Number.isFinite(speed) ? speed : null,
    timestamp: pos.timestamp || Date.now(),
  }
}

export function mapGeolocationErrorCode(
  err: Pick<GeolocationPositionError, "code"> | number | null | undefined
): GpsErrorCode {
  const code = typeof err === "number" ? err : err?.code
  switch (code) {
    case 1:
      return "PERMISSION_DENIED"
    case 3:
      return "TIMEOUT"
    case 2:
    default:
      return "POSITION_UNAVAILABLE"
  }
}

function checkAvailability(
  geoOverride?: Geolocation,
  secureOverride?: boolean
): Geolocation {
  const isSecure =
    secureOverride ??
    (typeof window !== "undefined" ? window.isSecureContext : true)
  if (!isSecure) {
    throw new GpsError(
      "INSECURE_CONTEXT",
      "Geolocation requires HTTPS or localhost"
    )
  }
  const geo =
    geoOverride ??
    (typeof navigator !== "undefined" ? navigator.geolocation : undefined)
  if (!geo) {
    throw new GpsError(
      "UNSUPPORTED",
      "Geolocation is not supported by this browser"
    )
  }
  return geo
}

/**
 * Acquires a single GPS fix across all mobile and desktop browsers.
 * Tries high-accuracy GNSS first and automatically falls back to standard
 * Wi-Fi/network accuracy when `POSITION_UNAVAILABLE` or `TIMEOUT` occurs
 * (e.g. indoors or macOS CoreLocation `kCLErrorLocationUnknown`).
 */
export function getCurrentGpsPosition(
  options: GpsPositionOptions = {}
): Promise<GpsFix> {
  let geo: Geolocation
  try {
    geo = checkAvailability(options.geolocation, options.isSecureContext)
  } catch (err) {
    return Promise.reject(err)
  }

  const highTimeout = options.highAccuracyTimeoutMs ?? 6000
  const fallbackTimeout = options.fallbackTimeoutMs ?? 8000
  const maxAge = options.maximumAgeMs ?? 60_000
  const fallbackMaxAge = options.fallbackMaximumAgeMs ?? 300_000

  return new Promise<GpsFix>((resolve, reject) => {
    geo.getCurrentPosition(
      (pos) => resolve(toGpsFix(pos)),
      (err) => {
        const code = mapGeolocationErrorCode(err)
        if (code === "PERMISSION_DENIED") {
          reject(new GpsError("PERMISSION_DENIED", err.message))
          return
        }
        geo.getCurrentPosition(
          (pos) => resolve(toGpsFix(pos)),
          (fallbackErr) => {
            const fallbackCode = mapGeolocationErrorCode(fallbackErr)
            reject(new GpsError(fallbackCode, fallbackErr.message))
          },
          {
            enableHighAccuracy: false,
            timeout: fallbackTimeout,
            maximumAge: fallbackMaxAge,
          }
        )
      },
      {
        enableHighAccuracy: true,
        timeout: highTimeout,
        maximumAge: maxAge,
      }
    )
  })
}

/**
 * Watches continuous GPS updates with automatic downgrade from high-accuracy
 * to standard-accuracy if the device reports `POSITION_UNAVAILABLE` or `TIMEOUT`.
 * Returns a cleanup function that stops watching.
 */
export function watchGpsPosition(
  onFix: (fix: GpsFix) => void,
  onError?: (err: GpsError) => void,
  options: GpsWatchOptions = {}
): () => void {
  let geo: Geolocation
  try {
    geo = checkAvailability(options.geolocation, options.isSecureContext)
  } catch (err) {
    onError?.(
      err instanceof GpsError ? err : new GpsError("UNSUPPORTED", String(err))
    )
    return () => {}
  }

  let watchId: number | null = null
  let stopped = false
  let downgraded = false

  const start = (highAccuracy: boolean) => {
    if (stopped) return
    if (watchId !== null) {
      geo.clearWatch(watchId)
      watchId = null
    }
    const id = geo.watchPosition(
      (pos) => onFix(toGpsFix(pos)),
      (err) => {
        const code = mapGeolocationErrorCode(err)
        if (highAccuracy && !downgraded && code !== "PERMISSION_DENIED") {
          downgraded = true
          start(false)
          return
        }
        onError?.(new GpsError(code, err.message))
      },
      highAccuracy
        ? {
            enableHighAccuracy: true,
            maximumAge: options.highAccuracyMaxAgeMs ?? 2000,
            timeout: options.highAccuracyTimeoutMs ?? 10_000,
          }
        : {
            enableHighAccuracy: false,
            maximumAge: options.fallbackMaxAgeMs ?? 10_000,
            timeout: options.fallbackTimeoutMs ?? 15_000,
          }
    )
    if (stopped || (highAccuracy && downgraded)) {
      geo.clearWatch(id)
      return
    }
    watchId = id
  }

  start(true)

  return () => {
    stopped = true
    if (watchId !== null) {
      geo.clearWatch(watchId)
      watchId = null
    }
  }
}

export type GpsTranslationKey =
  "gpsPermissionDenied" | "gpsInsecureContext" | "gpsUnsupported" | "gpsError"

export function getGpsErrorKey(code: GpsErrorCode): GpsTranslationKey {
  switch (code) {
    case "PERMISSION_DENIED":
      return "gpsPermissionDenied"
    case "INSECURE_CONTEXT":
      return "gpsInsecureContext"
    case "UNSUPPORTED":
      return "gpsUnsupported"
    case "POSITION_UNAVAILABLE":
    case "TIMEOUT":
    default:
      return "gpsError"
  }
}

export interface CompassOrientationEventLike {
  alpha: number | null
  absolute?: boolean
  webkitCompassHeading?: number
}

/**
 * Extracts a normalized [0, 360) compass heading in degrees from a
 * `DeviceOrientationEvent` across iOS (`webkitCompassHeading`) and
 * Android/standard browsers (`absolute` + `alpha`).
 */
export function extractCompassHeading(
  ev: CompassOrientationEventLike | null | undefined
): number | null {
  if (!ev) return null
  if (
    typeof ev.webkitCompassHeading === "number" &&
    Number.isFinite(ev.webkitCompassHeading)
  ) {
    return ((ev.webkitCompassHeading % 360) + 360) % 360
  }
  if (
    ev.absolute &&
    typeof ev.alpha === "number" &&
    Number.isFinite(ev.alpha)
  ) {
    return (((360 - ev.alpha) % 360) + 360) % 360
  }
  return null
}

/**
 * Requests iOS 13+ `DeviceOrientationEvent` permission if required.
 * Must be called from a user gesture on iOS Safari; resolves `true` on
 * platforms where explicit permission is not required.
 */
export async function requestCompassPermission(): Promise<boolean> {
  if (typeof window === "undefined") return false
  const ctor = window.DeviceOrientationEvent as
    | (typeof DeviceOrientationEvent & {
        requestPermission?: () => Promise<"granted" | "denied">
      })
    | undefined
  if (!ctor || typeof ctor.requestPermission !== "function") {
    return true
  }
  try {
    const res = await ctor.requestPermission()
    return res === "granted"
  } catch {
    return false
  }
}

/**
 * Subscribes to device compass heading updates across iOS and Android browsers.
 * Returns a cleanup function that removes the listener.
 */
export function watchDeviceCompass(
  onHeading: (headingDeg: number) => void
): () => void {
  if (typeof window === "undefined") return () => {}
  const eventName =
    "ondeviceorientationabsolute" in window
      ? "deviceorientationabsolute"
      : "deviceorientation"
  const handler = (ev: Event) => {
    const heading = extractCompassHeading(
      ev as unknown as CompassOrientationEventLike
    )
    if (heading !== null) {
      onHeading(heading)
    }
  }
  window.addEventListener(eventName, handler, true)
  return () => window.removeEventListener(eventName, handler, true)
}
