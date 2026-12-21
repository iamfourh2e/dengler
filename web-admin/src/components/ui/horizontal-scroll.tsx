import * as React from "react"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { t, useLocale } from "@/lib/i18n"

export interface HorizontalScrollHandle {
  /** Re-check scroll state after slot content changes. */
  checkScroll: () => Promise<void>
  scrollLeft: () => void
  scrollRight: () => void
  /** Scroll a child element (or selector) into the visible center. */
  scrollIntoView: (target: HTMLElement | string) => void
}

export interface HorizontalScrollProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Distance in pixels scrolled by the arrow buttons. Defaults to 250. */
  scrollStep?: number
  /** Extra classes applied to the scrollable content track. */
  contentClassName?: string
  /** Accessible label for the left arrow button. */
  scrollLeftLabel?: string
  /** Accessible label for the right arrow button. */
  scrollRightLabel?: string
}

/**
 * Horizontally scrollable row with fade edges and hover arrow buttons,
 * built with shadcn/ui Button + Tailwind tokens.
 */
const HorizontalScroll = React.forwardRef<
  HorizontalScrollHandle,
  HorizontalScrollProps
>(function HorizontalScroll(
  {
    children,
    className,
    contentClassName,
    scrollStep = 250,
    scrollLeftLabel,
    scrollRightLabel,
    ...props
  },
  ref
) {
  const { locale } = useLocale()
  const scrollContainerRef = React.useRef<HTMLDivElement | null>(null)
  const [canScrollLeft, setCanScrollLeft] = React.useState(false)
  const [canScrollRight, setCanScrollRight] = React.useState(false)

  const updateScrollState = React.useCallback(() => {
    const container = scrollContainerRef.current
    if (!container) return
    const { scrollLeft, scrollWidth, clientWidth } = container
    setCanScrollLeft(scrollLeft > 0)
    // Use a 2px threshold to avoid rounding issues.
    setCanScrollRight(Math.ceil(scrollLeft + clientWidth + 2) < scrollWidth)
  }, [])

  const scrollLeft = React.useCallback(() => {
    scrollContainerRef.current?.scrollBy({
      left: -scrollStep,
      behavior: "smooth",
    })
  }, [scrollStep])

  const scrollRight = React.useCallback(() => {
    scrollContainerRef.current?.scrollBy({
      left: scrollStep,
      behavior: "smooth",
    })
  }, [scrollStep])

  const checkScroll = React.useCallback(async () => {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve())
    })
    updateScrollState()
  }, [updateScrollState])

  const scrollIntoView = React.useCallback((target: HTMLElement | string) => {
    const container = scrollContainerRef.current
    if (!container) return
    const el =
      typeof target === "string"
        ? (container.querySelector(target) as HTMLElement | null)
        : target
    if (!el) return

    const offsetLeft = el.offsetLeft
    const elWidth = el.offsetWidth
    const containerWidth = container.clientWidth
    // Center the element inside the container.
    const targetScrollLeft = offsetLeft - containerWidth / 2 + elWidth / 2

    container.scrollTo({
      left: Math.max(0, targetScrollLeft),
      behavior: "smooth",
    })
  }, [])

  React.useImperativeHandle(
    ref,
    () => ({
      checkScroll,
      scrollLeft,
      scrollRight,
      scrollIntoView,
    }),
    [checkScroll, scrollLeft, scrollRight, scrollIntoView]
  )

  React.useEffect(() => {
    const container = scrollContainerRef.current
    if (!container) return

    // Re-check on resize.
    const resizeObserver = new ResizeObserver(() => updateScrollState())
    resizeObserver.observe(container)

    // Re-check on DOM changes inside the container (items added/removed).
    const mutationObserver = new MutationObserver(() => updateScrollState())
    mutationObserver.observe(container, { childList: true, subtree: true })

    const timer = window.setTimeout(updateScrollState, 100)

    return () => {
      window.clearTimeout(timer)
      resizeObserver.unobserve(container)
      resizeObserver.disconnect()
      mutationObserver.disconnect()
    }
  }, [updateScrollState])

  const leftLabel = scrollLeftLabel ?? t(locale, "scrollLeft")
  const rightLabel = scrollRightLabel ?? t(locale, "scrollRight")

  return (
    <div
      className={cn(
        "group relative flex items-center overflow-hidden",
        className
      )}
      {...props}
    >
      {canScrollLeft && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 left-0 z-[5] w-8 rounded-l-xl bg-linear-to-r from-background to-transparent"
        />
      )}

      {canScrollLeft && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={leftLabel}
          onClick={scrollLeft}
          className="absolute left-0 z-10 size-7 rounded-full bg-background/90 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
        >
          <ChevronLeft className="size-4" />
        </Button>
      )}

      <div
        ref={scrollContainerRef}
        onScroll={updateScrollState}
        className={cn(
          "flex w-full min-w-0 flex-1 [scrollbar-width:none] gap-2 overflow-x-auto scroll-smooth px-1 py-1 [&::-webkit-scrollbar]:hidden",
          contentClassName
        )}
      >
        {children}
      </div>

      {canScrollRight && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 bottom-0 z-[5] w-8 rounded-r-xl bg-linear-to-l from-background to-transparent"
        />
      )}

      {canScrollRight && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={rightLabel}
          onClick={scrollRight}
          className="absolute right-0 z-10 size-7 rounded-full bg-background/90 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
        >
          <ChevronRight className="size-4" />
        </Button>
      )}
    </div>
  )
})

export { HorizontalScroll }
