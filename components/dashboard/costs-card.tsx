import { Card, CardTitle } from "@/components/ui/card";
import { sum, type Decimal, type YearlyCosts } from "@/lib/finance";
import { formatMoney } from "@/lib/format";

const cell = "py-2.5 pl-4 text-right whitespace-nowrap tabular-nums";

export function CostsCard({ years, currency }: { years: readonly YearlyCosts[]; currency: string }) {
  const money = (value: Decimal) => formatMoney(value.toDecimalPlaces(2).toString(), currency);
  const total = {
    year: "Iš viso",
    commissions: sum(years.map((y) => y.commissions)),
    taxes: sum(years.map((y) => y.taxes)),
    other: sum(years.map((y) => y.other)),
  };
  const hasOther = !total.other.isZero();

  return (
    <Card className="min-w-0 p-4 sm:px-5" data-testid="costs">
      <CardTitle>Mokesčiai ir komisiniai</CardTitle>
      {years.length === 0 ? (
        <p className="mt-1 text-sm">Įrašytų mokesčių ir komisinių nėra.</p>
      ) : (
        <>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-[0.9375rem]">
              <thead className="text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2.5 text-left font-normal">Metai</th>
                  <th scope="col" className={`${cell} font-normal`}>Komisiniai</th>
                  <th scope="col" className={`${cell} font-normal`}>Mokesčiai</th>
                  {hasOther && <th scope="col" className={`${cell} font-normal`}>Kiti</th>}
                  <th scope="col" className={`${cell} font-normal`}>Iš viso</th>
                </tr>
              </thead>
              <tbody>
                {[...years, total].map((y) => (
                  <tr key={y.year} className="border-t last:font-semibold">
                    <th scope="row" className="py-2.5 text-left font-[inherit] whitespace-nowrap">{y.year}</th>
                    <td className={cell}>{money(y.commissions)}</td>
                    <td className={cell}>{money(y.taxes)}</td>
                    {hasOther && <td className={cell}>{money(y.other)}</td>}
                    <td className={cell}>{money(sum([y.commissions, y.taxes, y.other]))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Mokesčiai – išskaityti nuo dividendų ir palūkanų, atėmus grąžintus. Pirkimo ir pardavimo komisiniai jau įskaičiuoti į pelną.
          </p>
        </>
      )}
    </Card>
  );
}
