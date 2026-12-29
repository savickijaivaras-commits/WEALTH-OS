import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DeleteButton } from "@/components/forms/delete-button";
import { LiabilityDialog, OtherAssetDialog } from "@/components/forms/entity-dialogs";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/notice";
import { deleteLiability, deleteOtherAsset } from "@/lib/actions/records";
import { trimNumeric } from "@/lib/data/options";
import { listLiabilities, listOtherAssets } from "@/lib/data/queries";
import { formatMoney } from "@/lib/format";
import { LIABILITY_LABELS, OTHER_ASSET_LABELS } from "@/lib/labels";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Auksas-Numizmatika ir skolos" };

function Item({ name, detail, value, children }: { name: string; detail: string; value: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3 border-b py-3 pr-2 pl-5 last:border-0">
      <div className="min-w-0 flex-1">
        <p className="font-medium break-words">{name}</p>
        <p className="text-sm text-muted-foreground">{detail}</p>
      </div>
      <p className="font-medium tabular-nums">{value}</p>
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
      <PageHeader title="Auksas-Numizmatika ir skolos" />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>Auksas-Numizmatika</CardTitle>
            <OtherAssetDialog trigger="Pridėti turtą" variant="outline" currency={currency} />
          </CardHeader>
          {otherAssets.length === 0 ? (
            <Empty title="Įrašų dar nėra">Auksas, sidabras, monetos ar banknotai. Čia galima įrašyti ir kitą turtą.</Empty>
          ) : (
            <ul>
              {otherAssets.map((a) => (
                <Item
                  key={a.id}
                  name={a.name}
                  detail={`${OTHER_ASSET_LABELS[a.category]}, įvertinta ${a.valued_at}`}
                  value={formatMoney(a.value, a.currency)}
                >
                  <OtherAssetDialog
                    trigger={`Redaguoti: ${a.name}`}
                    record={{
                      id: a.id,
                      values: { name: a.name, category: a.category, value: trimNumeric(a.value), currency: a.currency, valuedAt: a.valued_at },
                    }}
                  />
                  <DeleteButton id={a.id} name={a.name} action={deleteOtherAsset} />
                </Item>
              ))}
            </ul>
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
