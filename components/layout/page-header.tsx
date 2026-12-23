import type { ReactNode } from "react";

export const PageHeader = ({ title, children }: { title: string; children?: ReactNode }) => (
  <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
    <h1 className="text-[1.75rem] font-semibold tracking-tight">{title}</h1>
    {children && <div className="flex flex-wrap gap-2">{children}</div>}
  </header>
);
