import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

export const Warning = ({ children }: { children: ReactNode }) => (
  <div role="status" className="flex gap-3 rounded-lg border border-primary/60 bg-primary/15 p-4 text-sm">
    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-active" aria-hidden />
    <div className="space-y-1">{children}</div>
  </div>
);

export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="px-5 py-10 text-center">
    <p className="font-medium">{title}</p>
    {children && <div className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{children}</div>}
  </div>
);
