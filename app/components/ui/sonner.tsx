"use client"

import { Toaster as Sonner, type ToasterProps } from "sonner"
import { AlertIcon, FailIcon, InfoIcon, LoadingIcon, PassIcon } from "@/components/icons";

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="system"
      className="toaster group"
      icons={{
        success: (
          <PassIcon className="size-4 text-success" />
        ),
        info: (
          <InfoIcon className="size-4 text-info" />
        ),
        warning: (
          <AlertIcon className="size-4 text-warning" />
        ),
        error: (
          <FailIcon className="size-4 text-destructive" />
        ),
        loading: (
          <LoadingIcon className="size-4 animate-spin text-muted-foreground" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "12px",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast !shadow-5 !border-0 !text-sm !font-sans",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
