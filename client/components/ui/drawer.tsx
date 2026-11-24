"use client"

import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer"

import { cn } from "@/lib/utils"

/** Base UI Drawer as a bottom sheet (D-32), with the iOS-like drawer curve from motion.css. */
const Drawer = DrawerPrimitive.Root
const DrawerTrigger = DrawerPrimitive.Trigger
const DrawerClose = DrawerPrimitive.Close
const DrawerTitle = DrawerPrimitive.Title

function DrawerContent({ className, children, ...props }: DrawerPrimitive.Popup.Props) {
  return (
    <DrawerPrimitive.Portal>
      <DrawerPrimitive.Backdrop className="fixed inset-0 z-40 bg-black/30 transition-opacity duration-[var(--duration-drawer)] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
      {/* Viewport gives the popup Base UI's swipe-to-close and touch scroll locking. */}
      <DrawerPrimitive.Viewport>
      <DrawerPrimitive.Popup
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 max-h-[85svh] overflow-y-auto rounded-t-2xl bg-popover p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-popover-foreground shadow-lg outline-none",
          "transition-transform duration-[var(--duration-drawer)] ease-[var(--ease-drawer)] data-[ending-style]:translate-y-full data-[starting-style]:translate-y-full",
          className
        )}
        {...props}
      >
        <div aria-hidden className="mx-auto mb-3 h-1 w-10 rounded-full bg-foreground/15" />
        {children}
      </DrawerPrimitive.Popup>
      </DrawerPrimitive.Viewport>
    </DrawerPrimitive.Portal>
  )
}

export { Drawer, DrawerClose, DrawerContent, DrawerTitle, DrawerTrigger }
