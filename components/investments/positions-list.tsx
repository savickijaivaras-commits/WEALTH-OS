import { Change } from "@/components/dashboard/change";
import { DeleteButton } from "@/components/forms/delete-button";
import { AssetDialog } from "@/components/forms/entity-dialogs";
import { TransactionDialog, type TransactionOptions } from "@/components/forms/transaction-dialog";
import { deleteAsset } from "@/lib/actions/records";
import type { Asset } from "@/lib/data/queries";
import { calculatePositionReturn, splitCurrencyEffect, type Decimal, type PositionView } from "@/lib/finance";
import { formatMoney, formatPrice, formatQuantity } from "@/lib/format";
import { ASSET_LABELS, PILLAR_LABELS, priceSourceLabel } from "@/lib/labels";
import { cn } from "@/lib/utils";

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm tabular-nums">{children}</dd>
    </div>
  );
}

export function PositionsList({
  assets,
  positions,
  dividends,
  options,
}: {
  assets: readonly Asset[];
  positions: ReadonlyMap<string, PositionView>;
  /** Per visą laiką į rankas gauti dividendai; nemokėjusio turto nėra. */
  dividends: ReadonlyMap<string, Decimal>;
  options: TransactionOptions;
}) {
  const currency = options.baseCurrency;
  return (
    <ul>
      {assets.map((asset) => {
        const p = positions.get(asset.id);
        const isOpen = p?.quantity.gt(0) ?? false;
        const percent = p?.unrealizedPnL && p.costBasis.gt(0) ? p.unrealizedPnL.div(p.costBasis).times(100) : null;
        const received = dividends.get(asset.id);
        const result = p && received ? calculatePositionReturn(p, received) : null;
        const split = p && isOpen ? splitCurrencyEffect(p, currency) : null;
        const pension = asset.pension_positions;
        return (
          <li key={asset.id} className="border-b px-5 py-4 last:border-0" data-testid={`position-${asset.symbol}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">{asset.symbol}</p>
                <p className="text-sm break-words text-muted-foreground">
                  {asset.name}
                  {pension && `, ${PILLAR_LABELS[pension.pillar]}${pension.manager ? `, ${pension.manager}` : ""}`}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-medium tabular-nums">
                  {!p ? "–" : p.marketValue ? formatMoney(p.marketValue.toString(), currency) : "Nėra vertės"}
                </p>
                {isOpen && <Change value={p!.unrealizedPnL} percent={percent} currency={currency} className="text-sm" />}
                {result && (
                  <p className="mt-1 text-sm">
                    <span className="block text-xs text-muted-foreground">
                      {p!.realizedPnL.isZero() ? "Su dividendais" : "Su dividendais ir pardavimais"}
                    </span>
                    <Change value={result.value} percent={result.percent} currency={currency} className="font-medium" />
                  </p>
                )}
              </div>
            </div>
            {split && (
              <dl
                data-testid="currency-split"
                className="mt-2 flex flex-wrap justify-end gap-x-5 gap-y-1 text-sm [&>div]:flex [&>div]:gap-1.5 [&_dt]:text-muted-foreground"
              >
                <div><dt>{result ? "Be dividendų: dėl kainos" : "Dėl kainos"}</dt><dd><Change value={split.price} currency={currency} /></dd></div>
                <div><dt>Dėl {split.currency} kurso</dt><dd><Change value={split.fx} currency={currency} /></dd></div>
                <div><dt>Pelnas {split.currency}</dt><dd><Change value={split.local} percent={split.localPercent} currency={split.currency} /></dd></div>
              </dl>
            )}
            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              {p ? (
                <dl className={cn("grid flex-1 grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4", received && "lg:grid-cols-5")}>
                  <Figure label="Kiekis">{formatQuantity(p.quantity.toString())}</Figure>
                  <Figure label="Vidutinė savikaina">
                    {!isOpen ? "–" : p.averageCostLocal && p.averageCostLocal.currency !== currency ? (
                      <>
                        {formatPrice(p.averageCostLocal.value.toString(), p.averageCostLocal.currency)}
                        <span className="block text-xs text-muted-foreground">{formatPrice(p.averageCost.toString(), currency)}</span>
                      </>
                    ) : (
                      formatPrice(p.averageCost.toString(), currency)
                    )}
                  </Figure>
                  <Figure label={isOpen && p.quote ? `Kaina, ${p.quote.date}` : "Kaina"}>
                    {p.quote ? (
                      <span title={priceSourceLabel(p.quote.source)}>
                        {formatPrice(p.quote.price.toString(), p.quote.currency)}
                        {isOpen && p.marketValue && p.quote.currency !== currency && (
                          <span className="block text-xs text-muted-foreground">
                            {formatPrice(p.marketValue.div(p.quantity).toString(), currency)}
                          </span>
                        )}
                        {p.quote.source === "TRADE" && <span className="block text-xs text-muted-foreground">sandorio kaina</span>}
                      </span>
                    ) : (
                      "Neįvesta"
                    )}
                  </Figure>
                  <Figure label="Realizuotas pelnas"><Change value={p.realizedPnL} currency={currency} /></Figure>
                  {received && <Figure label="Gauta dividendų"><Change value={received} currency={currency} /></Figure>}
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">{ASSET_LABELS[asset.type]}. Operacijų dar nėra.</p>
              )}
              <div className="flex">
                {options.accounts.length > 0 && (
                  <TransactionDialog {...options} assetId={asset.id} trigger="Operacija" variant="outline" />
                )}
                <AssetDialog
                  trigger={`Redaguoti: ${asset.symbol}`}
                  record={{
                    id: asset.id,
                    values: {
                      type: asset.type,
                      symbol: asset.symbol,
                      name: asset.name,
                      currency: asset.currency,
                      isin: asset.isin ?? "",
                      pillar: pension?.pillar ?? "III",
                      manager: pension?.manager ?? "",
                    },
                  }}
                />
                {!p && <DeleteButton id={asset.id} name={asset.symbol} action={deleteAsset} />}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
