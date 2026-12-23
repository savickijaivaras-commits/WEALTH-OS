"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div className="py-20 text-center">
      <h1 className="text-xl font-semibold">Nepavyko įkelti duomenų</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Jūsų įrašai nepakeisti.{error.digest && ` Klaidos kodas: ${error.digest}`}
      </p>
      <Button className="mt-5" onClick={reset}>Bandyti dar kartą</Button>
    </div>
  );
}
