import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Change } from "@/components/dashboard/change";
import { DeleteButton } from "@/components/forms/delete-button";
import { LiabilityDialog, OtherAssetDialog } from "@/components/forms/entity-dialogs";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/notice";
import { deleteLiability, deleteOtherAsset } from "@/lib/actions/records";
import { trimNumeric } from "@/lib/data/options";
import { listLiabilities, listOtherAssets } from "@/lib/data/queries";
import { otherAssetProfit, otherAssetTotals } from "@/lib/finance/other-assets";
import { formatMoney } from "@/lib/format";
import { LIABILITY_LABELS, OTHER_ASSET_LABELS } from "@/lib/labels";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Kitas turtas ir skolos" };

interface ItemProps {
  name: string;
  detail: string;
  /** Antra eilutė, pvz., pirkimo duomenys. */
  extra?: string;
  value: string;
  profit?: ReactNode;
  children: ReactNode;
}

function Item({ name, detail, extra, value, profit, children }: ItemProps) {
  return (
    <li className="flex items-center gap-3 border-b py-3 pr-2 pl-5 last:border-0">
      <div className="min-w-0 flex-1">
        <p className="font-medium break-words">{name}</p>
        <p className="text-sm text-muted-foreground">{detail}</p>
        {extra && <p className="text-sm break-words text-muted-foreground">{extra}</p>}
      </div>
      <div className="text-right">
        <p className="font-medium tabular-nums">{value}</p>
        {profit && <p className="text-sm">{profit}</p>}
      </div>
      <div className="flex flex-col sm:flex-row">{children}</div>
    </li>
  );
}

export default async function WealthPage() {
  const session = await requireSession();
  const [otherAssets, liabilities] = await Promise.all([listOtherAssets(session), listLiabilities(session)]);
  const currency = session.workspace.baseCurrency;

  return (
    <>
      <PageHeader title="Kitas turtas ir skolos" />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Kitas turtas</CardTitle>
            <OtherAssetDialog trigger="Pridėti turtą" variant="outline" currency={currency} />
          </CardHeader>
          {otherAssets.length === 0 ? (
            <Empty title="Kito turto nėra">Nekilnojamasis turtas, automobilis, auksas ar suteikta paskola.</Empty>
          ) : (
            <>
              <ul>
                {otherAssets.map((a) => {
                  const result = otherAssetProfit(a);
                  const bought = [
                    (a.purchased_at || a.purchase_cost !== null) && "Pirkta",
                    a.purchased_at,
                    a.purchase_cost !== null && `už ${formatMoney(a.purchase_cost, a.currency)}`,
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <Item
                      key={a.id}
                      name={a.name}
                      detail={`${OTHER_ASSET_LABELS[a.category]}, įvertinta ${a.valued_at}`}
                      extra={[bought, a.note].filter(Boolean).join(". ")}
                      value={formatMoney(a.value, a.currency)}
                      profit={result && <Change value={result.profit} percent={result.percent} currency={a.currency} />}
                    >
                      <OtherAssetDialog
                        trigger={`Redaguoti: ${a.name}`}
                        record={{
                          id: a.id,
                          values: {
                            name: a.name,
                            category: a.category,
                            value: trimNumeric(a.value),
                            currency: a.currency,
                            valuedAt: a.valued_at,
                            purchaseCost: trimNumeric(a.purchase_cost),
                            purchasedAt: a.purchased_at ?? "",
                            note: a.note ?? "",
                          },
                        }}
                      />
                      <DeleteButton id={a.id} name={a.name} action={deleteOtherAsset} />
                    </Item>
                  );
                })}
              </ul>
              {otherAssetTotals(otherAssets).map((t) => (
                <dl
                  key={t.currency}
                  data-testid={`other-total-${t.currency}`}
                  className="grid grid-cols-[1fr_auto] gap-y-1 border-t px-5 py-4 text-sm"
                >
                  <dt className="font-medium">Iš viso</dt>
                  <dd className="text-right font-medium tabular-nums">{formatMoney(t.value.toString(), t.currency)}</dd>
                  {t.withoutCost < otherAssets.filter((a) => a.currency === t.currency).length && (
                    <>
                      <dt className="text-muted-foreground">Pirkta už</dt>
                      <dd className="text-right tabular-nums">{formatMoney(t.cost.toString(), t.currency)}</dd>
                      <dt className="text-muted-foreground">
                        Pelnas{t.withoutCost > 0 && " (tik turto, kurio pirkimo suma įvesta)"}
                      </dt>
                      <dd className="text-right">
                        <Change value={t.profit} percent={t.percent} currency={t.currency} />
                      </dd>
                    </>
                  )}
                </dl>
              ))}
            </>
          )}
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Įsipareigojimai</CardTitle>
            <LiabilityDialog trigger="Pridėti skolą" variant="outline" currency={currency} />
          </CardHeader>
          {liabilities.length === 0 ? (
            <Empty title="Įsipareigojimų nėra">Būsto ar kita paskola, kredito kortelės likutis.</Empty>
          ) : (
            <ul>
              {liabilities.map((l) => (
                <Item
                  key={l.id}
                  name={l.name}
                  detail={`${LIABILITY_LABELS[l.category]}${l.interest_rate ? `, ${trimNumeric(l.interest_rate).replace(".", ",")} %` : ""}, ${l.as_of}`}
                  value={formatMoney(l.balance, l.currency)}
                >
                  <LiabilityDialog
                    trigger={`Redaguoti: ${l.name}`}
                    record={{
                      id: l.id,
                      values: {
                        name: l.name,
                        category: l.category,
                        balance: trimNumeric(l.balance),
                        currency: l.currency,
                        interestRate: trimNumeric(l.interest_rate),
                        asOf: l.as_of,
                      },
                    }}
                  />
                  <DeleteButton id={l.id} name={l.name} action={deleteLiability} />
                </Item>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
