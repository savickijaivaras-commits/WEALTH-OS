# Wealth OS

Asmeninio turto ir investicijų apskaita: akcijos, ETF, Bitcoin, kitos kriptovaliutos, pensijų fondai, pinigai, kitas turtas ir skolos.

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, shadcn/ui principu sukurti komponentai, Supabase (PostgreSQL, Auth, SSR), Recharts, Zod, React Hook Form, decimal.js, Vitest, Playwright.

## Paleidimas internete (Supabase ir Vercel)

1. Sukurkite projektą [supabase.com](https://supabase.com).
2. Supabase → SQL Editor → New query: įklijuokite visą `supabase/setup.sql` ir spauskite Run. Rezultate turi būti „WEALTH OS duomenų bazė paruošta“. Failas skirtas tik naujam projektui; paleistas antrą kartą nieko nekeičia.
3. [Vercel](https://vercel.com) importuokite GitHub repozitoriją ir prieš diegdami nurodykite aplinkos kintamuosius:
   - `NEXT_PUBLIC_SUPABASE_URL` – projekto URL
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` – **publishable** raktas (Project Settings → API Keys). Secret / service_role rakto programai nereikia.
   - `NEXT_PUBLIC_SITE_URL` – programos adresas, jei naudojate savo domeną. Kitu atveju imamas Vercel projekto adresas.

   Pakeitus kintamuosius reikia įdiegti iš naujo: spauskite Redeploy arba įkelkite naują pakeitimą į `main`.
4. Supabase → Authentication → URL Configuration:
   - Site URL: programos adresas
   - Redirect URLs: `<adresas>/auth/callback` ir `<adresas>/auth/callback?next=/update-password`
5. Supabase → Authentication → Email: nustatykite bent 10 simbolių slaptažodį ir palikite įjungtą el. pašto patvirtinimą. Numatytasis Supabase paštas siunčia tik projekto komandos nariams ir labai ribotai, todėl kitiems vartotojams prijunkite savo SMTP.

### Vėlesni duomenų bazės pakeitimai

`setup.sql` įrašo migracijas į Supabase istoriją, todėl naujas galima taikyti per CLI, senos nekartojamos:

```bash
npx supabase login
npx supabase link --project-ref <projekto-id>
npm run db:push
```

Pridėję migraciją paleiskite `npm run db:setup-file`, kad `setup.sql` liktų sinchroniškas.

## Paleidimas kompiuteryje

Reikia Node.js 22.12 ar naujesnės versijos: `npm install`, `cp .env.example .env.local`, įrašykite raktus, `npm run dev`. Prie Redirect URLs pridėkite tuos pačius adresus su `http://localhost:3000`.

## Paleidimas be debesies

Su įdiegtu Docker: `npm run db:start`. Komanda paleidžia tikrą Supabase, pritaiko migracijas ir parodo raktus. Laiškai matomi http://127.0.0.1:54324.

## Testai

| Komanda | Kas tikrinama |
|---|---|
| `npm test` | Finansiniai skaičiavimai, CSV, validacija ir RLS izoliacija. Migracijos vykdomos PGlite duomenų bazėje, Docker nereikia |
| `npm run test:e2e` | Visa programa naršyklėje, kompiuterio ir telefono dydžiu. Reikia `npm run db:start`, `.env.local` su lokaliais raktais ir `npx playwright install chromium` |
| `npm run typecheck`, `npm run lint` | Tipai ir kodo taisyklės |

## Struktūra

```
app/(auth)            prisijungimas, registracija, slaptažodžio atkūrimas
app/(app)             apsaugoti puslapiai
components/           ui, forms, dashboard, investments, layout
lib/finance           gryni skaičiavimai be duomenų bazės ir React
lib/actions           serverio veiksmai (visi rašymai)
lib/data              duomenų skaitymas
lib/validations       Zod schemos, bendros formai ir serveriui
lib/csv               CSV nagrinėjimas
lib/market-data       MarketDataProvider sąsaja ir tiekėjai: CoinGecko, EODHD, ECB kursai
supabase/migrations   lentelės, taisyklės, RLS
supabase/setup.sql    visos migracijos viename faile (sugeneruota)
tests/                unit, db, e2e
```

Dizainas „Stiklas“ (tamsus fonas, permatomos kortelės, oranžinis akcentas): spalvos, šriftas, apvalinimai ir stiklo efektas aprašyti `app/globals.css`.

## Automatinės kainos

| Kas | Šaltinis | Raktas | Kaip dažnai |
|---|---|---|---|
| Bitcoin, kitos kriptovaliutos | CoinGecko | nebūtinas (`COINGECKO_API_KEY`) | kas 5 min. |
| Valiutų kursai | Europos Centrinis Bankas | nereikia | darbo dienomis |
| Akcijos, ETF | EODHD, uždarymo kaina | `EODHD_API_KEY` | kartą per dieną |
| Pensijų fondai | ranka | | |

Kainos atnaujinamos atidarius apžvalgą ar kainų puslapį, vėliau kas 5 minutes, kol jis matomas, ir mygtuku „Atnaujinti kainas“. Prie kainos rodomas šaltinis, tiksliai rastas instrumentas ir data. Tos pačios dienos rankinis įrašas neperrašomas, nerasta kaina nespėjama.

Augimo grafikui iš CoinGecko įrašomos ir kriptovaliutų mėnesių pabaigos kainos nuo pirmo pirkimo, bet ne senesnės nei metų: tiek leidžia nemokamas planas. Ankstesni mėnesiai įvertinami pagal pirkimų kainas.

Kriptovaliuta randama pagal simbolį; jei jį turi kelios monetos, imama didžiausia. Akcija ar ETF randama pagal ISIN ir valiutą, be ISIN – tik jei simbolis vienareikšmis. EODHD nemokamas planas leidžia 20 užklausų per dieną, viena jų skiriama vienam turtui. `MARKET_DATA_PROVIDER=manual` automatinį atnaujinimą išjungia.

Pridedant turtą, iš tų pačių šaltinių pagal simbolį užpildomas pavadinimas, ISIN ir valiuta. Akcijoms ir ETF tam reikia EODHD rakto, o viena paieška taip pat sunaudoja vieną dienos užklausą.

Naujas tiekėjas prijungiamas įgyvendinus `MarketDataProvider` ir įrašius jį į `lib/market-data/registry.ts`.

## IBKR ataskaitos importas

„CSV importas“ priima originalią Interactive Brokers „Activity Statement“ CSV ataskaitą (anglų kalba). Ataskaitos keliamos nuo seniausios.

- Prieš įrašant tikrinama, ar operacijos paaiškina ataskaitos pinigų ir akcijų kiekių pokytį. Jei ne, neįrašoma nieko.
- Jei programoje trūksta ankstesnio laikotarpio, importas sustabdomas ir nurodoma, kurios ataskaitos reikia.
- To paties laikotarpio operacijas galima pakeisti naujos ataskaitos duomenimis, todėl laikotarpiai gali persidengti.
- Valiutos keitimas, gautos palūkanos ir grąžinti mokesčiai įrašomi kaip pinigų korekcijos: jie keičia likutį, bet ne įmokas ir ne pelną.
- Iš kitos sąskaitos perkeltos akcijos įrašomos kaip kiekio korekcija su savikaina.
- Kursai imami iš ECB pagal operacijos dieną, laikotarpio pabaigos kainos – iš ataskaitos.
- Palaikomos akcijos ir ETF. Opcionai, ateities sandoriai ir obligacijos – ne.

## Sutelktinis financavimas

Platforma (Profitus, Indemo) vedama kaip sąskaita, kurios tipas „Sutelktinis financavimas“ (duomenų bazėje `OTHER`): įmokos − išėmimai + palūkanos − mokesčiai = platformos vertė. Ji rodoma kaip atskira turto klasė, o ne kaip pinigai.

- Palūkanos – operacija „Korekcija“, kurios pastaba prasideda žodžiu „Palūkanos“. Jos įeina į bendrą pelną.
- „CSV importas“ priima Profitus gautų palūkanų failą. „Metinė grąža“ yra visa išmoka: „Padidintos palūkanos“ į ją jau įskaičiuotos.
- Vėluojančių ar nurašytų paskolų programa nežino: nuostolį reikia įvesti patiems.

## Skaičiavimo taisyklės

- **Savikaina** – vidutinė svertinė viso portfelio lygiu, su pirkimo komisiniais, operacijos dienos kursu. Šalia rodoma ir savikaina pirkimo valiuta, kad būtų galima palyginti su brokeriu.
- **Realizuotas pelnas** = pardavimo suma − komisiniai − parduotos dalies vidutinė savikaina.
- **Nerealizuotas pelnas** = dabartinė vertė − turimų vienetų savikaina.
- **Kainos ir valiutos dalys** (prie užsienio valiuta pirktos pozicijos): dėl kainos = pelnas pirkimo valiuta × dabartinis kursas, dėl kurso = likusi nerealizuoto pelno dalis.
- **Bendras pelnas** = nerealizuotas + realizuotas + dividendai po mokesčių + palūkanos ir premijos (atpažįstamos iš IBKR ataskaitos arba pastabos „Palūkanos“) − atskiri mokesčiai. Įmokos ir išėmimai čia neįeina.
- **Investuotas kapitalas** – turimų pozicijų savikaina, ne įmokų suma. Grynosios įmokos rodomos atskirai.
- **Mokesčiai ir komisiniai** – apžvalgoje pagal metus, operacijos dienos kursu. Išskaityti mokesčiai rodomi atėmus grąžintus.
- **Dividendai** – yield on cost = 12 mėn. prognozė prieš mokesčius ÷ savikaina. Prognozė = naujausia išmoka už akciją (svyruojančiai – 12 mėn. vidurkis) × išmokų skaičius per metus × turimas kiekis.
- **Rezultatas su dividendais** (prie pozicijos) = nerealizuotas + realizuotas + per visą laiką į rankas gauti dividendai. Procentai – nuo visų tos pozicijos pirkimų sumos.
- **Grynasis turtas** = investicijos + pinigai + sutelktinis financavimas + kitas turtas − skolos.
- **ADJUSTMENT** su turtu keičia kiekį, o savikaina lieka (akcijų padalijimas). Nurašius visą kiekį, savikaina tampa nuostoliu. Be turto – koreguoja pinigų likutį.
- **Pinigų likutis** – naujausias rankinis likutis ir vėlesnės operacijos. Sąskaitose, kur skaičiavimas iš operacijų išjungtas, galioja tik rankinis likutis.
- **Kaina** – naujausia iš įvestos ir paskutinio sandorio kainos. Šaltinis ir data visada rodomi. Trūkstama kaina ar kursas nespėjami: suma pažymima kaip nepilna.

Tai apskaitos, o ne mokesčių deklaravimo įrankis: mokesčiams gali galioti kitas savikainos metodas.

## V1 ribos

- Kainos atnaujinamos, kai programa atidaryta, o ne fone: Vercel suplanuota užduotis neturi vartotojo sesijos, todėl jai reikėtų slapto Supabase rakto.
- Pensijų fondų vertės įvedamos ranka: patikimo bendro viešo šaltinio nėra.
- Programa užsirakina po 15 min. be vartotojo veiksmų (`lib/idle-lock.ts`): sesija užbaigiama, atrakinama paskyros slaptažodžiu. Foninis kainų atnaujinimas veiksmu nelaikomas. Užrakinus neišsaugota forma prarandama.
- Kaina saugoma 8 ženklų po kablelio tikslumu, todėl itin pigių kriptovaliutų vertė šiek tiek suapvalinama.
- Augimo grafikas kaupiamas nuo pirmo apsilankymo: kopija įrašoma tą dieną, kai atidaroma apžvalga. Ankstesnės mėnesių pabaigos atkuriamos iš operacijų, o kainos tarp ataskaitų ir sandorių dienų įvertinamos.
- „Auksas-Numizmatika“ (kito turto) pelnas (vertė − pirkimo suma) į bendrą investicijų pelną neįskaičiuojamas. Vertės įvedamos ranka; kiekviena nauja įvertinimo data palieka tašką istorijoje (`other_asset_values`), o iki pirmo įvertinimo laikoma pirkimo suma.
- Turto klasių grafikai rodo vertę ir investuotą sumą (turimų vienetų savikainą). Įrašytų dienų klasės suskaičiuojamos iš operacijų ir paskutinės iki tos dienos žinomos kainos.
- Ranka valiutos konvertavimas sąskaitoje įvedamas dviem korekcijomis (minusas viena valiuta, pliusas kita).
- `workspace_members` ir OWNER / EDITOR / VIEWER teisės veikia duomenų bazėje, bet kvietimų ekrano nėra.
