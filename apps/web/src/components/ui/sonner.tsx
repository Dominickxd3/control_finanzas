"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "1rem",
          "--width": "400px",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          // Mas visible: icono grande con el color del resultado y espacio para el detalle
          toast: "cn-toast gap-3! p-4! text-sm! shadow-xl! [&_[data-icon]]:m-0! [&_[data-icon]]:size-10! [&_[data-icon]]:justify-center! [&_[data-icon]]:rounded-full [&_[data-icon]]:bg-muted [&_[data-icon]_svg]:m-0! [&_[data-icon]_svg]:size-5!",
          title: "text-base! leading-snug! font-semibold!",
          description: "text-sm! text-muted-foreground!",
          content: "min-w-0 break-words",
          success: "[&_[data-icon]]:bg-positivo/12 [&_[data-icon]]:text-positivo",
          error: "[&_[data-icon]]:bg-destructive/10 [&_[data-icon]]:text-destructive",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
