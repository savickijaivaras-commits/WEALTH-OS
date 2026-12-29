import { expect, test, type Page } from "@playwright/test";
import { ACTIVE_COOKIE, IDLE_MINUTES } from "../../lib/idle-lock";
import { PASSWORD, registerUser } from "./helpers";

const cookie = async (page: Page, name: string) => (await page.context().cookies()).find((c) => c.name === name);
const sessionCookies = async (page: Page) => (await page.context().cookies()).filter((c) => c.name.startsWith("sb-"));

/** Lyg paskutinis veiksmas būtų buvęs seniai: iki užrakinimo lieka `seconds`. */
const expireIn = (page: Page, seconds: number) =>
  page.context().addCookies([
    { name: ACTIVE_COOKIE, value: "1", domain: "localhost", path: "/", expires: Date.now() / 1000 + seconds },
  ]);

async function expectLocked(page: Page, email: string) {
  await expect(page).toHaveURL(/\/login\?locked=1$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Užrakinta" })).toBeVisible();
  await expect(page.getByLabel("El. paštas")).toHaveValue(email);
  expect(await sessionCookies(page)).toEqual([]);
}

test("nieko nedarant programa užsirakina pati, o slaptažodis ją atrakina", async ({ page }) => {
  const email = await registerUser(page);
  await expireIn(page, 3);
  await expectLocked(page, email);

  // Nei adresas, nei grįžimas atgal duomenų nebeparodo.
  await page.goto("/transactions");
  await expect(page).toHaveURL(/\/login/);
  await page.goBack();
  await expect(page).toHaveURL(/\/login/);

  await page.goto("/login?locked=1");
  await page.getByLabel("Slaptažodis").fill("neteisingas");
  await page.getByRole("button", { name: "Atrakinti" }).click();
  await expect(page.getByText("Neteisingas el. paštas arba slaptažodis.")).toBeVisible();
  await page.getByLabel("Slaptažodis").fill(PASSWORD);
  await page.getByRole("button", { name: "Atrakinti" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.reload();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("uždarius programą ir vėliau ją atidarius prašoma slaptažodžio", async ({ page }) => {
  const email = await registerUser(page);
  await page.goto("about:blank");
  await page.context().clearCookies({ name: ACTIVE_COOKIE });
  await page.goto("/investments");
  await expectLocked(page, email);
});

test("veiksmai pratęsia laiką, o foninės užklausos – ne", async ({ page }) => {
  await registerUser(page);
  await page.goto("/transactions");
  await expireIn(page, 30);
  const before = (await cookie(page, ACTIVE_COOKIE))!.expires;
  expect((await page.request.post("/api/prices/refresh")).ok()).toBe(true);
  expect((await cookie(page, ACTIVE_COOKIE))!.expires).toBe(before);

  await expect(async () => {
    await page.keyboard.press("Shift");
    const left = (await cookie(page, ACTIVE_COOKIE))!.expires - Date.now() / 1000;
    expect(left).toBeGreaterThan(IDLE_MINUTES * 60 - 30);
  }).toPass({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/transactions$/);
});

test("atsijungus el. paštas naršyklėje nelieka", async ({ page, isMobile }) => {
  const email = await registerUser(page);
  await page.context().clearCookies({ name: ACTIVE_COOKIE });
  await page.goto("/dashboard");
  await expectLocked(page, email);
  await page.getByLabel("Slaptažodis").fill(PASSWORD);
  await page.getByRole("button", { name: "Atrakinti" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  if (isMobile) await page.getByRole("button", { name: "Daugiau" }).click();
  await page.getByRole("button", { name: "Atsijungti" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel("El. paštas")).toHaveValue("");
});
