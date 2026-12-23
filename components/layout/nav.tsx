"use client";

import {
  ArrowLeftRight,
  ChartNoAxesCombined,
  FileUp,
  House,
  Landmark,
  LayoutDashboard,
  Menu,
  Settings,
  Tags,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const LINKS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/dashboard", label: "Apžvalga", icon: LayoutDashboard },
  { href: "/investments", label: "Investicijos", icon: ChartNoAxesCombined },
  { href: "/transactions", label: "Operacijos", icon: ArrowLeftRight },
  { href: "/accounts", label: "Sąskaitos", icon: Landmark },
  { href: "/wealth", label: "Kitas turtas ir skolos", icon: House },
  { href: "/prices", label: "Kainos", icon: Tags },
  { href: "/import", label: "CSV importas", icon: FileUp },
  { href: "/settings", label: "Nustatymai", icon: Settings },
];
const PRIMARY = LINKS.slice(0, 4);
const SECONDARY = LINKS.slice(4);

const focus = "outline-none focus-visible:ring-2 focus-visible:ring-ring";

function SideLinks({ links, onNavigate }: { links: typeof LINKS; onNavigate?: () => void }) {
  const pathname = usePathname();
  return links.map(({ href, label, icon: Icon }) => (
    <Link
      key={href}
      href={href}
      onClick={onNavigate}
      aria-current={pathname === href ? "page" : undefined}
      className={cn(
        "flex min-h-11 items-center gap-3 rounded-md px-3 text-sm lg:min-h-10",
        focus,
        pathname === href ? "bg-accent font-medium" : "text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      <Icon className="size-4 shrink-0" aria-hidden />
      {label}
    </Link>
  ));
}

export function Sidebar({ footer }: { footer: ReactNode }) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r px-3 py-6 lg:flex">
      <p className="px-3 text-lg font-semibold tracking-tight">Wealth OS</p>
      <nav aria-label="Pagrindinis meniu" className="mt-8 flex-1 space-y-1">
        <SideLinks links={LINKS} />
      </nav>
      {footer}
    </aside>
  );
}

export function MobileNav({ footer }: { footer: ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const item = cn("flex h-16 flex-col items-center justify-center gap-1 text-[0.6875rem]", focus);
  return (
    <nav
      aria-label="Pagrindinis meniu"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-card pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {PRIMARY.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? "page" : undefined}
          className={cn(item, pathname === href ? "font-medium text-primary" : "text-muted-foreground")}
        >
          <Icon className="size-5" aria-hidden />
          {label}
        </Link>
      ))}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger
          className={cn(item, SECONDARY.some((l) => l.href === pathname) ? "font-medium text-primary" : "text-muted-foreground")}
        >
          <Menu className="size-5" aria-hidden />
          Daugiau
        </DialogTrigger>
        <DialogContent title="Meniu">
          <div className="space-y-1">
            <SideLinks links={SECONDARY} onNavigate={() => setOpen(false)} />
          </div>
          <div className="mt-4 border-t pt-4">{footer}</div>
        </DialogContent>
      </Dialog>
    </nav>
  );
}
