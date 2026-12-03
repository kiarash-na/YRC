"use client"

import {
  CheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

/**
 * shadcn/ui sonner, adapted: no next-themes (the admin is light-only) and
 * the YRC tokens from globals.css instead of sonner's palette. Success is a
 * white card with the yellow check badge; error is a red-tinted card with
 * dark-red text and an octagon icon, so the two differ in colour, icon and
 * shape. Bottom-right on desktop; on phones sonner spans the bottom edge.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      position="bottom-right"
      richColors
      className="toaster group"
      icons={{
        success: (
          <span className="flex size-4 items-center justify-center rounded-full bg-yrc-accent text-yrc-accent-foreground">
            <CheckIcon className="size-3" strokeWidth={3} />
          </span>
        ),
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          fontFamily: "var(--font-poppins), ui-sans-serif, system-ui, sans-serif",
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
          "--success-bg": "var(--popover)",
          "--success-text": "var(--popover-foreground)",
          "--success-border": "var(--yrc-accent)",
          "--error-bg": "color-mix(in oklch, var(--destructive) 6%, var(--popover))",
          "--error-text": "color-mix(in oklch, var(--destructive), black 18%)",
          "--error-border": "color-mix(in oklch, var(--destructive) 40%, var(--popover))",
          "--warning-bg": "color-mix(in oklch, var(--yrc-accent) 15%, var(--popover))",
          "--warning-text": "var(--popover-foreground)",
          "--warning-border": "var(--yrc-accent)",
          "--info-bg": "var(--popover)",
          "--info-text": "var(--popover-foreground)",
          "--info-border": "var(--border)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          title: "text-body-small",
          description: "text-caption",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
