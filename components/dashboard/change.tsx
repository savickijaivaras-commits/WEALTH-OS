import type { Decimal } from "@/lib/finance";
import { formatMoney, formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Pelnas ar nuostolis: ženklas rašomas visada, spalva tik papildo. */
export function Change({
  value,
  currency,
  percent,
  className,
}: {
  value: Decimal | null;
  currency: string;
  percent?: Decimal | null;
  className?: string;
}) {
  if (!value) return <span className={cn("text-muted-foreground", className)}>–</span>;
  const rounded = value.toDecimalPlaces(2);
  return (
    <span
      className={cn(
        "tabular-nums",
        rounded.gt(0) && "text-positive",
        rounded.lt(0) && "text-destructive",
        className,
      )}
    >
      {formatMoney(rounded.toString(), currency, { sign: true })}
      {percent && ` (${formatPercent(percent.toString(), { sign: true })})`}
    </span>
  );
}
