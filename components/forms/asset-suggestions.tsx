"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { AssetMatch } from "@/lib/market-data/provider";
import type { AssetSearchResult } from "@/types/asset-search";
import type { FormValues, SetValue } from "./record-form";

/** Laukiama, kol baigiama rašyti: nemokamame akcijų tiekėjo plane užklausų nedaug. */
const TYPING_PAUSE = 900;
const SEARCHABLE = ["STOCK", "ETF", "CRYPTO"];
const MAX_SHOWN = 6;

/**
 * Pagal simbolį užpildo pavadinimą, ISIN ir valiutą. Vartotojo įrašyto pavadinimo pats
 * nekeičia, o kai atitikmenų keli, leidžia pasirinkti.
 */
export function AssetSuggestions({ values, set }: { values: FormValues; set: SetValue }) {
  const type = String(values.type);
  const symbol = String(values.symbol).trim().toUpperCase();
  const [result, setResult] = useState<(AssetSearchResult & { key: string }) | null>(null);
  const [filledName, setFilledName] = useState("");
  const key = `${type}|${symbol}`;

  const fill = (match: AssetMatch) => {
    set("name", match.name);
    set("isin", match.isin ?? "");
    if (match.currency) set("currency", match.currency);
    setFilledName(match.name);
  };

  const receive = useEffectEvent((found: AssetSearchResult) => {
    setResult({ ...found, key });
    const untouched = values.name === "" || values.name === filledName;
    if (!untouched) return;
    const fitting = found.matches.filter((m) => m.currency === null || m.currency === values.currency);
    if (fitting.length === 1) {
      fill(fitting[0]!);
    } else if (filledName) {
      // Ankstesnio simbolio duomenys naujam nebetinka.
      set("name", "");
      set("isin", "");
      setFilledName("");
    }
  });

  useEffect(() => {
    if (!symbol || !SEARCHABLE.includes(type)) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/assets/search?${new URLSearchParams({ type, symbol })}`, {
          signal: controller.signal,
        });
        if (!response.ok || response.redirected) throw new Error(`Paieškos klaida ${response.status}`);
        receive(await response.json());
      } catch {
        if (!controller.signal.aborted) receive({ matches: [], message: "Pavadinimo rasti nepavyko. Įveskite patys." });
      }
    }, TYPING_PAUSE);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [type, symbol]);

  if (!result || result.key !== key) return null;
  const { matches, message } = result;
  if (matches.length === 0) {
    return message ? <p role="status" className="col-span-2 -mt-2 text-xs text-muted-foreground">{message}</p> : null;
  }
  const only = matches.length === 1 && matches[0]!.name === values.name;
  if (only) return null;
  return (
    <div role="group" aria-label="Rasti atitikmenys" className="col-span-2 -mt-1 space-y-1.5">
      <p className="text-sm">Pasirinkite, kurį turite:</p>
      {matches.slice(0, MAX_SHOWN).map((m) => (
        <button
          key={`${m.venue}|${m.isin}|${m.currency}|${m.name}`}
          type="button"
          onClick={() => fill(m)}
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border bg-secondary px-3 py-2 text-left text-sm outline-none hover:bg-white/25 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="min-w-0 break-words">{m.name}</span>
          <span className="shrink-0 text-muted-foreground">{[m.venue, m.currency].filter(Boolean).join(", ")}</span>
        </button>
      ))}
    </div>
  );
}
