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

   Pakeitus kintamuosius reikia įdiegti iš naujo (Redeploy).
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
lib/market-data       MarketDataProvider sąsaja
supabase/migrations   lentelės, taisyklės, RLS
supabase/setup.sql    visos migracijos viename faile (sugeneruota)
tests/                unit, db, e2e
```

Dizainas „Stiklas“ (tamsus fonas, permatomos kortelės, oranžinis akcentas): spalvos, šriftas, apvalinimai ir stiklo efektas aprašyti `app/globals.css`.

## Skaičiavimo taisyklės

- **Savikaina** – vidutinė svertinė viso portfelio lygiu, su pirkimo komisiniais, operacijos dienos kursu.
- **Realizuotas pelnas** = pardavimo suma − komisiniai − parduotos dalies vidutinė savikaina.
- **Nerealizuotas pelnas** = dabartinė vertė − turimų vienetų savikaina.
- **Bendras pelnas** = nerealizuotas + realizuotas + dividendai po mokesčių − atskiri mokesčiai. Įmokos ir išėmimai čia neįeina.
- **Investuotas kapitalas** – turimų pozicijų savikaina, ne įmokų suma. Grynosios įmokos rodomos atskirai.
- **Grynasis turtas** = investicijos + pinigai + kitas turtas − skolos.
- **ADJUSTMENT** su turtu keičia kiekį, o savikaina lieka (akcijų padalijimas). Nurašius visą kiekį, savikaina tampa nuostoliu. Be turto – koreguoja pinigų likutį.
- **Pinigų likutis** – naujausias rankinis likutis ir vėlesnės operacijos. Sąskaitose, kur skaičiavimas iš operacijų išjungtas, galioja tik rankinis likutis.
- **Kaina** – naujausia iš įvestos ir paskutinio sandorio kainos. Šaltinis ir data visada rodomi. Trūkstama kaina ar kursas nespėjami: suma pažymima kaip nepilna.

Tai apskaitos, o ne mokesčių deklaravimo įrankis: mokesčiams gali galioti kitas savikainos metodas.

## V1 ribos

- Automatinių kainų nėra. Tiekėjas prijungiamas įgyvendinus `MarketDataProvider`, užregistravus jį `lib/market-data/registry.ts` ir pridėjus kainų atnaujinimo veiksmą.
- Augimo grafikas kaupiamas nuo pirmo apsilankymo: kopija įrašoma tą dieną, kai atidaroma apžvalga. Atgaline data įvestos operacijos senų taškų nekeičia.
- Valiutos konvertavimas sąskaitoje įvedamas dviem korekcijomis (minusas viena valiuta, pliusas kita).
- `workspace_members` ir OWNER / EDITOR / VIEWER teisės veikia duomenų bazėje, bet kvietimų ekrano nėra.
