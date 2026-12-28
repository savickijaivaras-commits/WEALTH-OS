import { defineConfig, devices } from "@playwright/test";

/** Reikia veikiančio lokalaus Supabase (`npm run db:start`) ir .env.local su jo raktais. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: "http://localhost:3000",
    locale: "lt-LT",
    trace: "retain-on-failure",
    // Jei Playwright naršyklės įdiegti negalima, nurodykite jau esamą Chromium.
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "npm run build && npm run start",
    url: "http://localhost:3000/login",
    reuseExistingServer: true,
    timeout: 180_000,
    // Testai lygina tikslias sumas, todėl tikros rinkos kainos juose išjungtos.
    env: { MARKET_DATA_PROVIDER: "manual" },
  },
});
