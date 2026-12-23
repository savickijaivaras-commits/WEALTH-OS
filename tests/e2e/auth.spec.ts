import { expect, test } from "@playwright/test";
import { linkFromEmail, PASSWORD, registerUser } from "./helpers";

test("neprisijungęs vartotojas nukreipiamas iš visų apsaugotų puslapių", async ({ page }) => {
  for (const path of ["/", "/dashboard", "/investments", "/transactions", "/accounts", "/wealth", "/prices", "/import", "/settings", "/update-password"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/login$/);
  }
});

test("registracija, atsijungimas, slaptažodžio atkūrimas ir prisijungimas", async ({ page, isMobile }) => {
  const email = await registerUser(page);

  if (isMobile) await page.getByRole("button", { name: "Daugiau" }).click();
  await page.getByRole("button", { name: "Atsijungti" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/forgot-password");
  await page.getByLabel("El. paštas").fill(email);
  await page.getByRole("button", { name: "Siųsti nuorodą" }).click();
  await expect(page.getByText("Jei tokia paskyra yra")).toBeVisible();
  await page.goto(await linkFromEmail(email, /type=recovery/));
  await expect(page).toHaveURL(/\/update-password$/);
  const newPassword = `${PASSWORD}-naujas`;
  await page.getByLabel("Naujas slaptažodis").fill(newPassword);
  await page.getByLabel("Pakartokite slaptažodį").fill(newPassword);
  await page.getByRole("button", { name: "Pakeisti slaptažodį" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("El. paštas").fill(email);
  await page.getByLabel("Slaptažodis").fill(PASSWORD);
  await page.getByRole("button", { name: "Prisijungti" }).click();
  await expect(page.getByText("Neteisingas el. paštas arba slaptažodis.")).toBeVisible();
  await page.getByLabel("Slaptažodis").fill(newPassword);
  await page.getByRole("button", { name: "Prisijungti" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("neteisinga el. laiško nuoroda ir svetimas next adresas nepriimami", async ({ page }) => {
  await page.goto("/auth/callback?code=blogas&next=https://example.com");
  await expect(page).toHaveURL(/localhost:3000\/login\?error=link$/);
  await expect(page.getByText("Nuoroda nebegalioja")).toBeVisible();
});
