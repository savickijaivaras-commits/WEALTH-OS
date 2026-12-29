import { LogOut } from "lucide-react";
import { IdleLock } from "@/components/layout/idle-lock";
import { MobileNav, Sidebar } from "@/components/layout/nav";
import { Button } from "@/components/ui/button";
import { logout } from "@/lib/actions/auth";
import { requireSession } from "@/lib/session";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { email, fullName } = await requireSession();
  const footer = (
    <div className="flex items-center justify-between gap-2 pl-3">
      <div className="min-w-0 text-sm">
        {fullName && <p className="truncate font-medium">{fullName}</p>}
        <p className="truncate text-xs text-muted-foreground">{email}</p>
      </div>
      <form action={logout}>
        <Button type="submit" variant="ghost" size="icon" aria-label="Atsijungti">
          <LogOut />
        </Button>
      </form>
    </div>
  );
  return (
    <div className="mx-auto flex w-full max-w-[90rem]">
      <IdleLock />
      <Sidebar footer={footer} />
      <main className="min-w-0 flex-1 px-4 pt-6 pb-28 sm:px-6 lg:px-8 lg:pt-8 lg:pb-12">{children}</main>
      <MobileNav footer={footer} />
    </div>
  );
}
