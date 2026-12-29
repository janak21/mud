import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { Slot } from "radix-ui"

// Square-ish soft labels, not pills: a fill, an inset line and ink of one hue, which carries the meaning (the --tag-* tokens
// in globals.css). Class names are written out whole: Tailwind only builds the classes it can read in the source.
const GREEN = "bg-(--tag-green) text-(--tag-green-ink) shadow-[inset_0_0_0_1px_var(--tag-green-line)]", BLUE = "bg-(--tag-blue) text-(--tag-blue-ink) shadow-[inset_0_0_0_1px_var(--tag-blue-line)]";
const RED = "bg-(--tag-red) text-(--tag-red-ink) shadow-[inset_0_0_0_1px_var(--tag-red-line)]", AMBER = "bg-(--tag-amber) text-(--tag-amber-ink) shadow-[inset_0_0_0_1px_var(--tag-amber-line)]";
const GREY = "bg-(--tag-grey) text-(--tag-grey-ink) shadow-[inset_0_0_0_1px_var(--tag-grey-line)]";
const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-md px-1.5 text-xs font-medium whitespace-nowrap [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground",
        green: GREEN, blue: BLUE, red: RED, amber: AMBER, grey: GREY,
        violet: "bg-(--tag-violet) text-(--tag-violet-ink) shadow-[inset_0_0_0_1px_var(--tag-violet-line)]", teal: "bg-(--tag-teal) text-(--tag-teal-ink) shadow-[inset_0_0_0_1px_var(--tag-teal-line)]",
        orange: "bg-(--tag-orange) text-(--tag-orange-ink) shadow-[inset_0_0_0_1px_var(--tag-orange-line)]",
        // the state names, for callers that mean a state rather than a hue
        success: GREEN, info: BLUE, destructive: RED, warning: AMBER, secondary: GREY,
        outline: "text-muted-foreground shadow-[inset_0_0_0_1px_var(--border)]",
        ghost: "text-muted-foreground",
        link: "text-foreground underline-offset-4 hover:underline",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

function Badge({
  className,
  variant = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"span"> &
  VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : "span"

  return (
    <Comp
      data-slot="badge"
      data-variant={variant}
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
