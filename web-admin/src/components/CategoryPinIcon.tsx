import { useId } from "react"
import type { CheckpointCategory } from "@/api/types"
import { getCategoryColor, getCategoryInnerPaths } from "@/lib/category-icons"

export interface CategoryPinIconProps {
  category?: CheckpointCategory | string
  /** Optional explicit fill color override; defaults to category color */
  color?: string
  /** "pin" renders the Apple/Google Maps teardrop pin; "badge" renders a circular POI dot */
  variant?: "pin" | "badge"
  /** Pixel height (pin) or diameter (badge). Defaults to 18 */
  size?: number
  className?: string
}

/**
 * Reusable Apple Maps / Google Maps style POI point SVG component for all UI surfaces
 * (cards, filters, selects, detail sheets, reels, and admin tables).
 */
export function CategoryPinIcon({
  category,
  color,
  variant = "pin",
  size = 18,
  className = "shrink-0",
}: CategoryPinIconProps) {
  const uid = useId().replace(/:/g, "")
  const fill = color ?? getCategoryColor(category)
  const innerPaths = getCategoryInnerPaths(category)

  if (variant === "badge") {
    const sheenId = `badge-sheen-${uid}`
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 32 32"
        className={className}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={sheenId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
            <stop offset="50%" stopColor="#ffffff" stopOpacity="0.02" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0.16" />
          </linearGradient>
        </defs>
        <circle cx="16" cy="16" r="14.5" fill={fill} stroke="#ffffff" strokeWidth="2.2" />
        <circle cx="16" cy="16" r="13.4" fill={`url(#${sheenId})`} />
        <svg
          x="7.5"
          y="7.5"
          width="17"
          height="17"
          viewBox="0 0 24 24"
          dangerouslySetInnerHTML={{ __html: innerPaths }}
        />
      </svg>
    )
  }

  const width = Math.round((size * 44) / 54)
  const sheenId = `ui-pin-sheen-${uid}`
  const shadowId = `ui-pin-shadow-${uid}`

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={size}
      viewBox="0 0 44 54"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={sheenId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="45%" stopColor="#ffffff" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.18" />
        </linearGradient>
        <radialGradient id={shadowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#000000" stopOpacity="0.42" />
          <stop offset="65%" stopColor="#000000" stopOpacity="0.16" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="22" cy="50.4" rx="8.8" ry="3.1" fill={`url(#${shadowId})`} />
      <path
        d="M22 2.5C12.335 2.5 4.5 10.335 4.5 20c0 10.4 11.4 22.8 15.85 27.65a2.25 2.25 0 0 0 3.3 0C28.1 42.8 39.5 30.4 39.5 20 39.5 10.335 31.665 2.5 22 2.5z"
        fill={fill}
        stroke="#ffffff"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M22 3.8C13.05 3.8 5.8 11.05 5.8 20c0 9.8 10.9 21.75 15.25 26.5a1.3 1.3 0 0 0 1.9 0C27.3 41.75 38.2 29.8 38.2 20 38.2 11.05 30.95 3.8 22 3.8z"
        fill={`url(#${sheenId})`}
      />
      <circle cx="22" cy="20" r="14.6" fill="none" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="0.9" />
      <svg
        x="12"
        y="10"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        dangerouslySetInnerHTML={{ __html: innerPaths }}
      />
    </svg>
  )
}
