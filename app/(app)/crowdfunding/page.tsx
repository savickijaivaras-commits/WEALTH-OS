import { FileUp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Change } from "@/components/dashboard/change";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty } from "@/components/ui/notice";
import { loadPortfolio, toFinanceTransaction } from "@/lib/data/queries";
import { todayIso } from "@/lib/dates";
import { calculateIncomeAndFees, interestByProject, interestByYear, listLoanInterest, loansOn, sum } from "@/lib/finance";
import { formatMoney, formatPercent } from "@/lib/format";
import { isPlatform } from "@/lib/labels";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Sutelktinis financavimas" };

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex justify-between gap-4 border-t py-2.5 text-[0.9375rem]">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="text-right tabular-nums">{children}</dd>
  </div>
);

export default async function CrowdfundingPage() {
  const session = await requireSession();
  const data = await loadPortfolio(session);
  const currency = session.workspace.baseCurrency;
  const money = (value: { toString(): string }) => formatMoney(value.toString(), currency);
  const transactions = data.transactions.map(toFinanceTransaction);
  const rates = new Map(data.rates.map((r) => [r.from_currency, r.rate]));
  const cashBalances = data.cashBalances.map((c) => ({ accountId: c.account_id, currency: c.currency, balance: c.balance, asOf: c.as_of }));
  const today = todayIso();

  const platforms = data.accounts.filter(isPlatform).map((a) => {
    const own = transactions.filter((t) => t.accountId === a.id);
    const interest = listLoanInterest(own, new Set([a.id]));
    const totals = loansOn(
      { baseCurrency: currency, platforms: [{ id: a.id, trackCash: a.track_cash }], transactions: own, cashBalances, rates },
      today,
    );
    const { fees } = calculateIncomeAndFees(own);
    const earned = sum(interest.map((i) => i.amount));
    return { id: a.id, name: a.name, interest, earned, fees, ...totals };
  });

  return (
    <>
      <PageHeader title="Sutelktinis financavimas">
        <Button asChild variant="outline"><Link href="/import"><FileUp aria-hidden />Įkelti palūkanas</Link></Button>
      </PageHeader>
      {platforms.length === 0 ? (
        <Card>
          <Empty title="Platformų dar nėra">
            Skiltyje <Link href="/accounts" className="underline underline-offset-4">Sąskaitos</Link> pridėkite platformą, pvz.,
            Profitus, ir pasirinkite tipą „Sutelktinis financavimas“.
          </Empty>
        </Card>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          {platforms.map((p) => {
            const projects = interestByProject(p.interest);
            return (
              <Card key={p.id} data-testid={`platform-${p.name}`} className="min-w-0">
                <CardHeader className="pb-2"><CardTitle>{p.name}</CardTitle></CardHeader>
                <div className="px-5 pb-2">
                  <p className="mb-3.5 text-2xl font-semibold tracking-tight tabular-nums">{p.value ? money(p.value) : "Nėra kurso"}</p>
                  <dl>
                    <Row label="Investuota">{money(p.invested)}</Row>
                    <Row label="Gauta palūkanų"><Change value={p.earned} currency={currency} /></Row>
                    {interestByYear(p.interest).map((y) => (
                      <div key={y.year} className="flex justify-between gap-4 pb-2 pl-4 text-sm text-muted-foreground">
                        <dt>{y.year} m.</dt>
                        <dd className="tabular-nums">{money(y.amount)}</dd>
                      </div>
                    ))}
                    {!p.fees.isZero() && <Row label="Mokesčiai"><Change value={p.fees.negated()} currency={currency} /></Row>}
                    {p.invested.gt(0) && (
                      <Row label="Grąža nuo investuotos sumos">
                        {formatPercent(p.earned.minus(p.fees).div(p.invested).times(100).toString(), { sign: true })}
                      </Row>
                    )}
                  </dl>
                </div>
                {projects.some((x) => x.name) && (
                  <details open className="border-t px-5 py-3">
                    <summary className="py-1 text-sm font-medium">Palūkanos pagal projektą</summary>
                    <ul>
                      {projects.map((x) => (
                        <li key={x.key} data-testid="loan-project" className="flex items-baseline justify-between gap-4 border-b py-2.5 last:border-0">
                          <div className="min-w-0">
                            <p className="break-words">{x.name || "Projektas nenurodytas"}</p>
                            <p className="text-sm text-muted-foreground">
                              {x.code && `${x.code}, `}išmokų: {x.payments}, paskutinė {x.lastPaid}
                            </p>
                          </div>
                          <p className="whitespace-nowrap tabular-nums">{money(x.amount)}</p>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {p.interest.length > 0 && (
                  <details className="border-t px-5 py-3">
                    <summary className="py-1 text-sm font-medium">Visos išmokos ({p.interest.length})</summary>
                    <ul className="text-sm">
                      {p.interest.map((i) => (
                        <li key={i.id} className="flex items-baseline justify-between gap-4 border-b py-2 last:border-0">
                          <span className="min-w-0"><span className="text-muted-foreground tabular-nums">{i.date}</span> {i.name || i.code}</span>
                          <span className="whitespace-nowrap tabular-nums">{money(i.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </Card>
            );
          })}
          <p className="px-2 text-sm text-muted-foreground xl:col-span-2">
            Vertė = įmokos − išėmimai + palūkanos − mokesčiai. Kitas palūkanas įveskite skiltyje{" "}
            <Link href="/transactions" className="underline underline-offset-4">Operacijos</Link>: „Korekcija“, o pastabą pradėkite žodžiu „Palūkanos“.
          </p>
        </div>
      )}
    </>
  );
}
