import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

// text-base mobiliajame: mažesnis šriftas verčia iOS priartinti puslapį.
const control =
  "h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-60 aria-invalid:border-destructive md:h-10 md:text-sm";

export const Input = ({ className, ...props }: ComponentProps<"input">) => (
  <input className={cn(control, className)} {...props} />
);

export const NativeSelect = ({ className, ...props }: ComponentProps<"select">) => (
  <select className={cn(control, "pr-8", className)} {...props} />
);
