import { DrawerReact, type DrawerPlacement } from "@/components/ui/drawer-react"
import { ModalReact, type ModalReactProps } from "@/components/ui/modal-react"
import { useIsMobile } from "@/hooks/useIsMobile"

export interface ResponsiveModalProps extends ModalReactProps {
  drawerPlacement?: DrawerPlacement
}

/**
 * Renders `DrawerReact` on mobile (< 768px) and `ModalReact` on web/desktop (>= 768px).
 */
export function ResponsiveModal({
  drawerPlacement = "bottom",
  ...props
}: ResponsiveModalProps) {
  const isMobile = useIsMobile()

  if (isMobile) {
    return <DrawerReact placement={drawerPlacement} {...props} />
  }

  return <ModalReact {...props} />
}
