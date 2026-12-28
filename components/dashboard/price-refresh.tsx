"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PriceRefreshResult } from "@/types/price-refresh";

const INTERVAL = 5 * 60_000;
/** Bendra visiems puslapiams, kad pereinant tarp jų kainos nebūtų prašomos iš naujo. */
let lastRun = 0;

async function requestRefresh(): Promise<PriceRefreshResult> {
  lastRun = Date.now();
  const response = await fetch("/api/prices/refresh", { method: "POST" });
  // Pasibaigus sesijai užklausa nukreipiama į prisijungimą.
  if (!response.ok || response.redirected) throw new Error("Nepavyko atnaujinti kainų. Bandykite dar kartą.");
  return response.json();
}

/** Atnaujina kainas atidarius puslapį, kas 5 minutes, kol jis matomas, ir paspaudus mygtuką. */
export function PriceRefresh({ showProblems = false }: { showProblems?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);

  const run = useCallback(
    async (manual: boolean) => {
      setPending(true);
      try {
        const result = await requestRefresh();
        setProblems(result.problems);
        if (result.updated > 0) router.refresh();
        if (manual) {
          if (result.problems.length > 0) toast.warning(result.problems.join(" "));
          else toast.success(result.updated > 0 ? "Kainos atnaujintos" : "Kainos jau naujausios");
        }
      } catch (error) {
        if (manual) toast.error(error instanceof Error ? error.message : "Nepavyko atnaujinti kainų.");
      } finally {
        setPending(false);
      }
    },
    [router],
  );

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible" && Date.now() - lastRun >= INTERVAL) void run(false);
    };
    // Atidėta, kad React kūrimo režimo dvigubas paleidimas neišsiųstų dviejų užklausų.
    const start = setTimeout(tick, 0);
    const timer = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [run]);

  return (
    <>
      <Button type="button" variant="outline" disabled={pending} onClick={() => void run(true)}>
        <RefreshCw className={cn(pending && "animate-spin")} aria-hidden />
        {pending ? "Atnaujinama" : "Atnaujinti kainas"}
      </Button>
      {showProblems && problems.length > 0 && (
        <ul role="status" className="basis-full space-y-1 text-sm" data-testid="price-problems">
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
    </>
  );
}
