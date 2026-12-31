import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { loadEnvFile } from "node:process";
import { addAccount, addAsset, addTransaction, openTransaction, PASSWORD, plain, registerUser, save } from "./helpers";

try {
  loadEnvFile(".env.local");
} catch {
  // Kintamieji gali būti nustatyti aplinkoje.
}

test("visas kelias: sąskaita, turtas, operacijos, kainos ir apžvalga", async ({ page, browser }) => {
  const email = await registerUser(page);
  await expect(page.getByText("Pradėkite nuo savo duomenų")).toBeVisible();

  await addAccount(page, "Brokeris");
  await addAsset(page, "ETF", "VWCE", "Vanguard FTSE All-World");
  await addAsset(page, "Bitcoin", "BTC", "Bitcoin");
  await addAsset(page, "Pensijų fondai", "PF3", "III pakopos fondas");
  await addAsset(page, "Akcijos", "AAPL", "Apple", "USD");

  await addTransaction(page, "Įmoka", { Data: "2026-01-02", Suma: "10 000" });
  await addTransaction(page, "Pirkimas", { Data: "2026-01-05", Turtas: "VWCE – Vanguard FTSE All-World", Kiekis: "10", "Vieneto kaina": "100", Komisiniai: "2" });
  await addTransaction(page, "Pirkimas", { Data: "2026-01-06", Turtas: "BTC – Bitcoin", Kiekis: "0,05", "Vieneto kaina": "80000" });
  await addTransaction(page, "Pirkimas", { Data: "2026-01-07", Turtas: "PF3 – III pakopos fondas", Kiekis: "1000", "Vieneto kaina": "1,5" });
  await addTransaction(page, "Pardavimas", { Data: "2026-02-01", Turtas: "VWCE – Vanguard FTSE All-World", Kiekis: "5", "Vieneto kaina": "120", Komisiniai: "1" });
  await addTransaction(page, "Dividendai", { Data: "2026-03-01", Turtas: "VWCE – Vanguard FTSE All-World", "Suma prieš mokesčius": "20", "Išskaityti mokesčiai": "3" });

  // Užsienio valiuta be kurso atmetama, su kursu – priimama.
  await openTransaction(page, "Pirkimas", { Data: "2026-03-02", Turtas: "AAPL – Apple", Kiekis: "2", "Vieneto kaina": "200" });
  await page.getByRole("dialog").getByRole("button", { name: "Išsaugoti" }).click();
  await expect(page.getByText("Įveskite USD kursą operacijos dieną")).toBeVisible();
  await page.getByLabel(/^Kursas/).fill("0,9");
  await save(page);

  // Parduoti daugiau nei turima neleidžiama.
  await openTransaction(page, "Pardavimas", { Data: "2026-04-01", Turtas: "BTC – Bitcoin", Kiekis: "1", "Vieneto kaina": "1" });
  await page.getByRole("dialog").getByRole("button", { name: "Išsaugoti" }).click();
  await expect(page.getByText(/BTC: 2026-04-01 parduota/)).toBeVisible();

  await page.goto("/prices");
  await expect(page.getByTestId("market-data-status")).toHaveText(/Automatinis atnaujinimas išjungtas/);
  for (const [asset, price] of [["VWCE – Vanguard FTSE All-World", "130"], ["BTC – Bitcoin", "90000"], ["PF3 – III pakopos fondas", "1,6"]]) {
    await page.getByRole("button", { name: "Kaina", exact: true }).click();
    await page.getByLabel("Turtas").selectOption({ label: asset! });
    await page.getByLabel("Kaina", { exact: true }).fill(price!);
    await save(page);
  }

  // Prie dividendus mokėjusios pozicijos: nerealizuotas 149 + realizuotas 98 + dividendai 17 = 264 nuo 1002.
  await page.goto("/investments");
  await expect(page.getByTestId("position-VWCE")).toBeVisible();
  const position = async (symbol: string) => plain(await page.getByTestId(`position-${symbol}`).innerText());
  expect(await position("VWCE")).toMatch(/\+149,00 € \(\+29,7 %\)\s+Su dividendais ir pardavimais\s+\+264,00 € \(\+26,3 %\)/);
  expect(await position("VWCE")).toMatch(/Gauta dividendų\s+\+17,00 €/);
  expect(await position("BTC")).not.toMatch(/dividend/i);
  // Doleriais pirkta pozicija: savikaina ir kaina abiem valiutomis.
  expect(await position("AAPL")).toMatch(/Vidutinė savikaina\s+200,00 USD\s+180,00 €/);
  expect(await position("AAPL")).toMatch(/200,00 USD\s+180,00 €\s+sandorio kaina/);

  await page.goto("/dashboard");
  const stat = async (label: string) => plain(await page.getByTestId(`stat-${label}`).innerText());
  // Pinigai: 10000 − 1002 − 4000 − 1500 + 599 + 17 = 4114 EUR ir −400 USD × 0,9 = 3754
  await expect.poll(() => stat("Pinigų likučiai")).toContain("3 754,00 €");
  // VWCE 650 + BTC 4500 + PF 1600 + AAPL 360 = 7110
  expect(await stat("Investicijų vertė")).toContain("7 110,00 €");
  // 501 + 4000 + 1500 + 360 = 6361
  // Kol puslapis siunčiamas dalimis, turinys jau yra DOM, bet nematomas, ir innerText neturi eilučių.
  await expect(page.getByTestId("total-return")).toBeVisible();
  const profit = plain(await page.getByTestId("total-return").innerText());
  expect(profit).toMatch(/Investuotas kapitalas\s+6 361,00 €/);
  // Nerealizuotas 749 + realizuotas 98 + dividendai 17 = 864
  expect(profit).toMatch(/Bendras pelnas\s+\+864,00 €/);
  expect(profit).toMatch(/Nerealizuotas pelnas\s+\+749,00 €/);
  expect(profit).toMatch(/Realizuotas pelnas\s+\+98,00 €/);
  expect(plain(await page.getByTestId("net-worth").innerText())).toBe("10 864,00 €");
  expect(await stat("Bitcoin")).toContain("4 500,00 €");
  expect(await stat("Pensijų fondai")).toContain("1 600,00 €");
  const periods = page.getByRole("group", { name: "Laikotarpis", exact: true });
  for (const period of ["1M", "3M", "6M", "1Y", "3Y", "ALL"]) {
    await periods.getByRole("button", { name: period, exact: true }).click();
    await expect(periods.getByRole("button", { name: period, exact: true })).toHaveAttribute("aria-pressed", "true");
  }
  // Kiekviena turima klasė turi savo grafiką: vertė, investuota suma ir skirtumas.
  await expect(page.getByTestId(/^class-/)).toHaveCount(5);
  const classCard = async (key: string) => plain(await page.getByTestId(`class-${key}`).innerText());
  expect(await classCard("BITCOIN")).toMatch(/4 500,00 €[^]*\+500,00 € \(\+12,5 %\)[^]*4 000 €/);
  expect(await classCard("ETF")).toMatch(/650,00 €[^]*\+149,00 €/);
  expect(await classCard("CASH")).toContain("3 754,00 €");
  await expect(page.getByTestId("class-BITCOIN").locator("svg.recharts-surface")).toBeVisible();
  const classPeriods = page.getByRole("group", { name: "Turto klasių laikotarpis" });
  await classPeriods.getByRole("button", { name: "3M" }).click();
  await expect(periods.getByRole("button", { name: "3M" })).toHaveAttribute("aria-pressed", "true");
  await classPeriods.getByRole("button", { name: "ALL" }).click();
  // Paskirstymas nuo 10 864: AAPL 360, BTC 4500, VWCE 650, PF 1600, pinigai 3754.
  await expect(page.getByTestId("allocation-ring").locator("canvas")).toBeVisible();
  await expect(page.getByText("Visas turtas")).toBeVisible();
  const cash = page.getByRole("button", { name: /^Pinigai: / });
  expect(plain(await cash.getAttribute("aria-label"))).toBe("Pinigai: 3 754,00 €, 34,6 %");
  await cash.click();
  await expect(cash).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Visas turtas")).toBeHidden();
  await cash.click();
  await expect(page.getByText("Visas turtas")).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  // Dienos momentinė kopija įrašyta su ta pačia verte.
  const owner = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
  expect((await owner.auth.signInWithPassword({ email, password: PASSWORD })).error).toBeNull();
  await expect
    .poll(async () => (await owner.from("portfolio_snapshots").select("net_worth::text, bitcoin_value::text, pension_value::text")).data)
    .toEqual([{ net_worth: "10864.00000000", bitcoin_value: "4500.00000000", pension_value: "1600.00000000" }]);

  // Kitas vartotojas nieko nemato nei programoje, nei tiesiai per API.
  const context = await browser.newContext();
  const other = await context.newPage();
  const otherEmail = await registerUser(other);
  await expect(other.getByText("Pradėkite nuo savo duomenų")).toBeVisible();
  await other.goto("/accounts");
  await expect(other.getByText("Sąskaitų dar nėra")).toBeVisible();
  const intruder = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
  expect((await intruder.auth.signInWithPassword({ email: otherEmail, password: PASSWORD })).error).toBeNull();
  for (const table of ["transactions", "accounts", "assets", "asset_prices", "dividends", "portfolio_snapshots", "latest_asset_prices"]) {
    const { data, error } = await intruder.from(table).select("*");
    expect(error, table).toBeNull();
    expect(data, table).toEqual([]);
  }
  await context.close();
});

test("palūkanos ir IBKR premija įskaičiuojamos į bendrą pelną", async ({ page }) => {
  await registerUser(page);
  await addAccount(page, "Brokeris");
  await addTransaction(page, "Įmoka", { Data: "2026-05-01", Suma: "1000" });
  await addTransaction(page, "Korekcija", { Data: "2026-05-18", "Likučio pokytis": "200", Pastaba: "REFERRER CREDIT" });
  await addTransaction(page, "Korekcija", { Data: "2026-05-19", "Likučio pokytis": "50", Pastaba: "Likučio pataisymas" });
  await page.goto("/dashboard");
  await expect(page.getByTestId("total-return")).toBeVisible();
  const profit = plain(await page.getByTestId("total-return").innerText());
  expect(profit).toMatch(/Bendras pelnas\s+\+200,00 €/);
  expect(profit).toMatch(/Palūkanos ir premijos\s+\+200,00 €/);
  expect(plain(await page.getByTestId("net-worth").innerText())).toBe("1 250,00 €");
});

test("CSV importas: klaidos, sėkmė ir dublikatų praleidimas", async ({ page }) => {
  await registerUser(page);
  await addAccount(page, "Brokeris");
  const upload = async (text: string) => {
    // Failas, pasirinktas prieš React paleidimą, formos nepasiekia.
    await page.goto("/import", { waitUntil: "networkidle" });
    await page.getByLabel("CSV failas").setInputFiles({ name: "operacijos.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
  };
  const head = "date,type,account,symbol,asset_type,asset_name,quantity,price,amount,currency,fee,tax,fx_rate,note\n";

  await upload(`${head}2026-01-01,BUY,Brokeris,ETH,,,1,2000,,EUR,,,,\n`);
  await expect(page.getByText(/2 eilutė.*ETH/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Importuoti operacijas" })).toBeHidden();

  const file =
    `${head}2026-01-03,SELL,Brokeris,ETH,,,1,2500,,EUR,1,,,\n` +
    "2026-01-01,DEPOSIT,Brokeris,,,,,,5000,EUR,,,,Pradžia\n" +
    "2026-01-02,BUY,Brokeris,ETH,CRYPTO,Ethereum,2,2000,,EUR,,,,\n" +
    "2026-01-02,FEE,Brokeris,,,,,,1.5,EUR,,,,\n" +
    "2026-01-02,FEE,Brokeris,,,,,,1.5,EUR,,,,\n";
  await upload(file.replace("2026-01-03,SELL,Brokeris,ETH,,,", "2026-01-03,SELL,Brokeris,ETH,CRYPTO,Ethereum,"));
  await page.getByRole("button", { name: "Importuoti operacijas" }).click();
  await expect(page.getByText("Importuota operacijų: 5")).toBeVisible();

  await upload(file);
  await page.getByRole("button", { name: "Importuoti operacijas" }).click();
  await expect(page.getByText("Importuota operacijų: 0. Praleista dublikatų: 5")).toBeVisible();
  await page.goto("/transactions");
  await expect(page.getByTestId("transaction")).toHaveCount(5);
  await page.goto("/accounts");
  // 5000 − 4000 + 2499 − 3
  expect(plain(await page.getByTestId("cash-Brokeris").innerText())).toBe("3 496,00 €");

  // Supabase vienu atsakymu grąžina iki 1000 eilučių; likutis turi įskaityti visas.
  await upload(head + "2026-02-01,DEPOSIT,Brokeris,,,,,,1,EUR,,,,\n".repeat(1200));
  await page.getByRole("button", { name: "Importuoti operacijas" }).click();
  await expect(page.getByText("Importuota operacijų: 1200")).toBeVisible();
  await page.goto("/accounts");
  await expect(page.getByTestId("cash-Brokeris")).toHaveText(/4.696,00/);
});

test("įrašų redagavimas ir trynimas, kitas turtas ir skolos", async ({ page }) => {
  await registerUser(page);
  await addAccount(page, "Bankas");
  await addTransaction(page, "Įmoka", { Data: "2026-01-02", Suma: "1000" });
  await page.getByRole("button", { name: /Redaguoti: Įmoka/ }).click();
  await expect(page.getByLabel("Suma", { exact: true })).toHaveValue("1000");
  await page.getByLabel("Suma", { exact: true }).fill("1500,50");
  await save(page);
  await expect(page.getByTestId("transaction")).toContainText(/1.500,50/);

  await page.goto("/accounts");
  await page.getByRole("button", { name: "Ištrinti: Bankas" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Ištrinti" }).click();
  await expect(page.getByText("Įrašas susietas su operacijomis")).toBeVisible();

  await page.goto("/wealth");
  await page.getByRole("button", { name: "Pridėti turtą" }).click();
  await page.getByLabel("Pavadinimas").fill("Butas");
  await page.getByLabel("Dabartinė vertė").fill("100000");
  await page.getByLabel("Įvertinimo data").fill("2026-02-22");
  await page.getByLabel("Pirkimo suma").fill("80000");
  await page.getByLabel("Pirkimo data").fill("2020-05-11");
  await save(page);
  await expect(page.getByTestId("other-total-EUR")).toContainText(/\+20.000,00.€ \(\+25,0 %\)/);
  await expect(page.getByText(/^Pirkta 2020-05-11 už 80.000,00.€$/)).toBeVisible();
  await page.getByRole("button", { name: "Redaguoti: Butas" }).click();
  await expect(page.getByLabel("Pirkimo suma")).toHaveValue("80000");
  await expect(page.getByLabel("Pirkimo data")).toHaveValue("2020-05-11");
  // Nauja vertė pati gauna šios dienos datą, o senoji lieka istorijoje.
  await page.getByLabel("Dabartinė vertė").fill("90000");
  await expect(page.getByLabel("Įvertinimo data")).not.toHaveValue("2026-02-22");
  await save(page);
  await expect(page.getByText(/nuo 2026-02-22: −10.000,00.€/)).toBeVisible();
  await page.getByRole("button", { name: "Redaguoti: Butas" }).click();
  await page.getByLabel("Dabartinė vertė").fill("100000");
  await save(page);
  await page.getByRole("button", { name: "Pridėti skolą" }).click();
  await page.getByLabel("Pavadinimas").fill("Būsto paskola");
  await page.getByLabel("Likusi skola").fill("60000");
  await save(page);
  await page.goto("/dashboard");
  await expect.poll(async () => plain(await page.getByTestId("net-worth").innerText())).toBe("41 500,50 €");
  await expect(page.getByTestId("class-OTHER")).toContainText(/\+20.000,00.€/);

  await page.goto("/transactions");
  await page.getByRole("button", { name: /Ištrinti: Įmoka/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Ištrinti" }).click();
  await expect(page.getByText("Operacijų dar nėra")).toBeVisible();
});

test("turto pavadinimas užpildomas pagal simbolį", async ({ page }) => {
  await registerUser(page);
  const spyl = { name: "SPDR S&P 500 UCITS ETF", isin: "IE000XZSV718" };
  const replies: Record<string, object> = {
    SPYL: { matches: [{ ...spyl, currency: "EUR", venue: "XETRA" }, { ...spyl, currency: "USD", venue: "LSE" }] },
    XXXX: { matches: [], message: "Pagal šį simbolį nieko nerasta. Įveskite patys." },
  };
  await page.route("**/api/assets/search?*", (route) =>
    route.fulfill({ json: replies[new URL(route.request().url()).searchParams.get("symbol")!] }),
  );
  await page.goto("/investments");
  await page.getByRole("button", { name: "Turtas", exact: true }).click();
  const name = page.getByLabel("Pavadinimas");

  await page.getByLabel("Simbolis").fill("spyl");
  await expect(name).toHaveValue(spyl.name);
  await expect(page.getByLabel(/^ISIN/)).toHaveValue(spyl.isin);
  await page.getByRole("button", { name: /LSE, USD/ }).click();
  await expect(page.getByLabel("Valiuta")).toHaveValue("USD");

  // Pakeitus simbolį ankstesni duomenys išvalomi, o vartotojo įrašytas pavadinimas lieka.
  await page.getByLabel("Simbolis").fill("xxxx");
  await expect(page.getByText("Pagal šį simbolį nieko nerasta")).toBeVisible();
  await expect(name).toHaveValue("");
  await name.fill("Mano fondas");
  await page.getByLabel("Simbolis").fill("spyl");
  await expect(page.getByRole("button", { name: /XETRA, EUR/ })).toBeVisible();
  await expect(name).toHaveValue("Mano fondas");
  await save(page);
  await expect(page.getByTestId("position-SPYL")).toContainText("Mano fondas");
});

test("grynieji ir brokerio pinigai apžvalgoje rodomi atskirai pagal vietą", async ({ page }) => {
  await registerUser(page);
  await addAccount(page, "Brokeris");
  await addTransaction(page, "Įmoka", { Data: "2026-01-02", Suma: "500" });

  await page.goto("/accounts");
  await page.getByRole("button", { name: "Sąskaita", exact: true }).click();
  await page.getByLabel("Pavadinimas").fill("Grynieji");
  await page.getByLabel("Tipas").selectOption({ label: "Grynieji" });
  await page.getByLabel("Pinigų likutį skaičiuoti iš operacijų").uncheck();
  await save(page);
  await page.getByRole("button", { name: "Likutis", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Sąskaita").selectOption({ label: "Grynieji" });
  await page.getByRole("dialog").getByLabel("Likutis").fill("2 000");
  await save(page);
  await expect.poll(async () => plain(await page.getByTestId("cash-Grynieji").innerText())).toBe("2 000,00 €");

  await page.goto("/dashboard");
  await expect(page.getByTestId("cash-place")).toHaveCount(2);
  // Kol puslapis siunčiamas dalimis, nematomo turinio innerText neturi eilučių.
  await expect(page.getByTestId("cash-place").first()).toBeVisible();
  const places = (await page.getByTestId("cash-place").allInnerTexts()).map((t) => plain(t).replace(/\s+/g, " "));
  expect(places).toEqual(["Grynieji 2 000,00 €", "Brokeris 500,00 €"]);
  expect(plain(await page.getByTestId("net-worth").innerText())).toBe("2 500,00 €");
  await page.getByTestId("cash-place").first().locator("xpath=../..").screenshot({ path: test.info().outputPath("pinigai.png") });
});

test("grafikuose pažymėti pirkimai, pardavimai ir dividendai", async ({ page, isMobile }) => {
  await registerUser(page);
  await addAccount(page, "Brokeris");
  await addAsset(page, "ETF", "VWCE", "Vanguard FTSE All-World");
  const asset = { Turtas: "VWCE – Vanguard FTSE All-World" };
  await addTransaction(page, "Įmoka", { Data: "2026-01-02", Suma: "9000" });
  await addTransaction(page, "Pirkimas", { ...asset, Data: "2026-01-05", Kiekis: "10", "Vieneto kaina": "100", Komisiniai: "2" });
  await addTransaction(page, "Pirkimas", { ...asset, Data: "2026-05-11", Kiekis: "10", "Vieneto kaina": "110" });
  await addTransaction(page, "Dividendai", { ...asset, Data: "2026-06-22", "Suma prieš mokesčius": "20", "Išskaityti mokesčiai": "3" });
  await addTransaction(page, "Pardavimas", { ...asset, Data: "2026-08-17", Kiekis: "5", "Vieneto kaina": "130" });
  await addTransaction(page, "Pirkimas", { ...asset, Data: "2026-10-05", Kiekis: "3", "Vieneto kaina": "125" });
  await addTransaction(page, "Pirkimas", { ...asset, Data: "2026-10-06", Kiekis: "2", "Vieneto kaina": "126" });

  await page.goto("/dashboard");
  const card = page.getByTestId("class-ETF");
  await expect(card.getByTestId("marker-BUY")).toHaveCount(3);
  await expect(card.getByTestId("marker-SELL")).toHaveCount(1);
  await expect(card.getByTestId("marker-DIVIDEND")).toHaveCount(1);
  await expect(page.getByTestId("class-CASH").getByTestId("marker-DEPOSIT")).toHaveCount(1);

  // Palietus žymą rodoma tiksli diena ir suma, o ne artimiausio mėnesio vertė.
  const show = async (kind: string, index: number) => {
    const marker = card.getByTestId(`marker-${kind}`).nth(index).locator("circle").last();
    await marker.scrollIntoViewIfNeeded();
    if (isMobile) await marker.tap();
    else await marker.hover();
    return plain(await page.getByTestId("marker-details").innerText());
  };
  expect(await show("SELL", 0)).toMatch(/2026-08-17 VWCE\s+650,00 €/);
  await card.screenshot({ path: test.info().outputPath("klase.png") });
  expect(await show("BUY", 2)).toMatch(/Pirkimai\s+627,00 €\s+2026-10-05 VWCE\s+375,00 €\s+2026-10-06 VWCE\s+252,00 €/);

  // Palietus grafiką kitur vėl rodoma tos dienos vertė.
  const plot = card.locator("svg.recharts-surface");
  const position = { x: 60, y: 120 };
  if (isMobile) await plot.tap({ position });
  else await plot.click({ position });
  await expect(page.getByTestId("marker-details")).toHaveCount(0);

  // Bendrame grafike dividendai įjungiami mygtuku.
  const legend = page.getByRole("group", { name: "Operacijos grafike" }).first();
  const dividends = legend.getByRole("button", { name: "Dividendai" });
  await expect(dividends).toHaveAttribute("aria-pressed", "false");
  const before = await page.getByTestId("marker-DIVIDEND").count();
  await dividends.click();
  await expect(page.getByTestId("marker-DIVIDEND")).toHaveCount(before + 1);
  await page.screenshot({ path: test.info().outputPath("apzvalga.png"), fullPage: true });
});

test("užvedus pelę kiekviena grafiko žyma parodo savo operacijas", async ({ page, isMobile }) => {
  test.skip(isMobile, "Telefone pelės nėra");
  const email = await registerUser(page);
  await addAccount(page, "Brokeris");
  await addAsset(page, "ETF", "VWCE", "Vanguard FTSE All-World");
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
  expect((await db.auth.signInWithPassword({ email, password: PASSWORD })).error).toBeNull();
  const account = (await db.from("accounts").select("id, workspace_id").single()).data!;
  const asset = (await db.from("assets").select("id").single()).data!;
  const months = ["01", "02", "03", "04", "05", "06", "07", "08"];
  const { error } = await db.from("transactions").insert(months.map((month, i) => ({
    workspace_id: account.workspace_id, account_id: account.id, asset_id: asset.id, currency: "EUR", fee: "0", tax: "0", fx_rate: "1",
    type: "BUY", trade_date: `2026-${month}-06`, quantity: "10", price: String(100 + i * 5),
  })));
  expect(error).toBeNull();

  await page.goto("/dashboard");
  // Pirmas – bendras grafikas: jame žymos arčiausiai mėnesių pabaigos taškų, kuriuos Recharts paryškina po pele.
  const markers = page.getByTestId("marker-BUY");
  await expect(markers.first()).toBeVisible();
  const count = await markers.count();
  const seen = new Set<string>();
  let previous = "";
  for (let i = 0; i < count; i++) {
    const target = markers.nth(i).locator("circle").last();
    await target.scrollIntoViewIfNeeded();
    const box = (await target.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    // Pelė privažiuoja pamažu, kaip tikra ranka.
    await page.mouse.move(x - 30, y + 40);
    await page.mouse.move(x, y, { steps: 8 });
    const details = page.getByTestId("marker-details");
    await expect(details).toBeVisible();
    // Gretimos operacijos gali būti sujungtos į vieną žymą, todėl tikrinamas pasikeitęs tekstas, o ne konkreti data.
    await expect(details).not.toHaveText(previous || "-");
    previous = (await details.textContent())!;
    for (const [date] of previous.matchAll(/2026-\d\d-06/g)) seen.add(date);
  }
  expect([...seen].sort()).toEqual(months.map((month) => `2026-${month}-06`));
});

test("sutelktinis financavimas: Profitus failas, vertė ir pelnas", async ({ page }) => {
  await registerUser(page);
  await page.goto("/accounts");
  await page.getByRole("button", { name: "Sąskaita", exact: true }).click();
  await page.getByLabel("Pavadinimas").fill("Profitus");
  await page.getByLabel("Tipas").selectOption({ label: "Sutelktinis financavimas" });
  await save(page);
  await addTransaction(page, "Įmoka", { Data: "2026-01-07", Suma: "1000" });

  const file =
    '\ufeff"Eil. nr.","Projekto nr.","Projekto pav.","Paskolos gavėjo pavadinimas",Data,"Metinė grąža","Padidintos palūkanos"\n' +
    '1,P00000001-2,"Namas, Vilnius II","UAB X","2026-06-02 09:00:00",50.5,2.5\n' +
    '2,P00000009,Kiemas,"UAB Y","2026-04-01 09:00:00",20,0\n';
  for (const message of ["Importuota operacijų: 2", "Importuota operacijų: 0. Praleista dublikatų: 2"]) {
    await page.goto("/import", { waitUntil: "networkidle" });
    await page.getByLabel("CSV failas").setInputFiles({ name: "interest.csv", mimeType: "text/csv", buffer: Buffer.from(file) });
    await page.getByRole("button", { name: "Importuoti operacijas" }).click();
    await expect(page.getByText(message)).toBeVisible();
  }
  await addTransaction(page, "Mokestis", { Data: "2026-06-03", Suma: "0,50" });

  await page.goto("/crowdfunding");
  const card = page.getByTestId("platform-Profitus");
  await expect(card).toBeVisible();
  const text = plain(await card.innerText());
  expect(text).toContain("1 070,00 €");
  expect(text).toMatch(/Gauta palūkanų\s+\+70,50 €/);
  expect(text).toMatch(/Mokesčiai\s+−0,50 €/);
  expect(text).toMatch(/\+7,0 %/);
  await expect(card.getByTestId("loan-project")).toHaveCount(2);
  await page.screenshot({ path: test.info().outputPath("sutelktinis.png"), fullPage: true });

  await page.goto("/dashboard");
  await expect(page.getByTestId("total-return")).toBeVisible();
  expect(plain(await page.getByTestId("total-return").innerText())).toMatch(/Bendras pelnas\s+\+70,00 €/);
  expect(plain(await page.getByTestId("net-worth").innerText())).toBe("1 070,00 €");
  expect(plain(await page.getByTestId("stat-Pinigų likučiai").innerText())).toContain("0,00 €");
  const chart = page.getByTestId("class-LOAN");
  expect(plain(await chart.innerText())).toMatch(/1 070,00 €\s+\+70,00 € \(\+7,0 %\) palūkanos po mokesčių/);
  await expect(chart.getByTestId("marker-INTEREST").first()).toBeVisible();
  await expect(page.getByTestId("class-CASH")).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("apzvalga.png"), fullPage: true });
});

test("doleriais pirktos pozicijos pelnas padalijamas į kainos ir valiutos dalis", async ({ page }) => {
  await registerUser(page);
  await addAccount(page, "Brokeris");
  await addAsset(page, "ETF", "JEPQ", "JPM NQ EQ PREM ACT UCITS ETF", "USD");
  await addAsset(page, "ETF", "SPYL", "SPDR S&P 500 UCITS ETF");
  await addTransaction(page, "Pirkimas", { Data: "2026-01-05", Turtas: "JEPQ – JPM NQ EQ PREM ACT UCITS ETF", Kiekis: "10", "Vieneto kaina": "100", Kursas: "0,8" });
  await addTransaction(page, "Dividendai", { Data: "2026-03-05", Turtas: "JEPQ – JPM NQ EQ PREM ACT UCITS ETF", "Suma prieš mokesčius": "20", Kursas: "0,8" });
  await addTransaction(page, "Pirkimas", { Data: "2026-01-05", Turtas: "SPYL – SPDR S&P 500 UCITS ETF", Kiekis: "10", "Vieneto kaina": "15" });
  await page.goto("/prices");
  await page.getByRole("button", { name: "Kaina", exact: true }).click();
  await page.getByLabel("Turtas").selectOption({ label: "JEPQ – JPM NQ EQ PREM ACT UCITS ETF" });
  await page.getByLabel("Kaina", { exact: true }).fill("95");
  await save(page);
  await page.getByRole("button", { name: "Valiutos kursas" }).click();
  await page.getByLabel(/^1 USD/).fill("0,9");
  await save(page);

  await page.goto("/investments");
  const position = page.getByTestId("position-JEPQ");
  await expect(position).toBeVisible();
  const text = plain(await position.innerText()).replace(/\s+/g, " ");
  expect(text).toContain("+55,00 € (+6,9 %)");
  expect(text).toContain("Be dividendų: dėl kainos −45,00 € Dėl USD kurso +100,00 € Pelnas USD −50,00 USD (−5,0 %)");
  await expect(page.getByTestId("position-SPYL").getByTestId("currency-split")).toHaveCount(0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: test.info().outputPath("pozicija.png"), fullPage: true });
});
