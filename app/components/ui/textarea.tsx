import * as React from "react"
import { cn } from "cn"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex field-sizing-content min-h-16 px-3 py-2 leading-[1.375rem] w-full min-w-0 rounded-lg bg-surface-3 text-sm shadow-[inset_0_0_0_1px_var(--input)] transition-[box-shadow] duration-(--fast) ease-spring outline-none placeholder:text-faint hover:shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_22%,transparent)] focus-visible:shadow-[inset_0_0_0_1px_var(--ring),0_0_0_3px_color-mix(in_oklab,var(--ring)_22%,transparent)] disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:shadow-[inset_0_0_0_1px_var(--destructive)] max-md:text-base",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
