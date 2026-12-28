/** CoinGecko sąlygos reikalauja nurodyti šaltinį ten, kur rodomi jų duomenys. */
export const CoinGeckoCredit = () => (
  <p className="mt-3 text-[0.8125rem] text-muted-foreground">
    Kriptovaliutų kainos:{" "}
    <a href="https://www.coingecko.com" target="_blank" rel="noreferrer" className="underline underline-offset-4">
      Data provided by CoinGecko
    </a>
  </p>
);
