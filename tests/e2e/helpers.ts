import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";

const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
export const PASSWORD = "Labai-ilgas-slaptazodis-1";
export const newEmail = () => `e2e-${randomUUID()}@example.com`;

/** Naujausio laiško nuoroda iš lokalaus Mailpit – kaip ją atidarytų vartotojas. */
export async function linkFromEmail(address: string, linkPattern: RegExp): Promise<string> {
  let link: string | undefined;
  await expect(async () => {
    const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`);
    const { messages } = (await search.json()) as { messages: { ID: string }[] };
    for (const { ID } of messages) {
      const message = await fetch(`${MAILPIT}/api/v1/message/${ID}`);
      const { HTML } = (await message.json()) as { HTML: string };
      link = [...HTML.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!.replaceAll("&amp;", "&")).find((l) => linkPattern.test(l));
      if (link) return;
    }
    throw new Error("Laiško dar nėra");
  }).toPass({ timeout: 15_000 });
  return link!;
}

export async function registerUser(page: Page): Promise<string> {
  const email = newEmail();
  await page.goto("/register");
  await page.getByLabel("Vardas").fill("Testuotojas");
  await page.getByLabel("El. paštas").fill(email);
  await page.getByLabel("Slaptažodis").fill(PASSWORD);
  await page.getByRole("button", { name: "Sukurti paskyrą" }).click();
  await expect(page.getByText("Išsiuntėme patvirtinimo nuorodą")).toBeVisible();
  await page.goto(await linkFromEmail(email, /type=signup/));
  await expect(page).toHaveURL(/\/dashboard/);
  return email;
}

export async function save(page: Page) {
  await page.getByRole("dialog").getByRole("button", { name: "Išsaugoti" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
}

export async function addAccount(page: Page, name: string) {
  await page.goto("/accounts");
  await page.getByRole("button", { name: "Sąskaita", exact: true }).click();
  await page.getByLabel("Pavadinimas").fill(name);
  await save(page);
  await expect(page.getByText(name, { exact: true })).toBeVisible();
}

export async function addAsset(page: Page, type: string, symbol: string, name: string, currency = "EUR") {
  await page.goto("/investments");
  await page.getByRole("button", { name: "Turtas", exact: true }).click();
  await page.getByLabel("Tipas").selectOption({ label: type });
  await page.getByLabel("Simbolis").fill(symbol);
  await page.getByLabel("Pavadinimas").fill(name);
  await page.getByLabel("Valiuta").selectOption(currency);
  await save(page);
  await expect(page.getByTestId(`position-${symbol}`)).toBeVisible();
}

export async function openTransaction(page: Page, type: string, fields: Record<string, string>) {
  await page.goto("/transactions");
  await page.getByRole("button", { name: "Operacija", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Operacija").selectOption({ label: type });
  for (const [label, value] of Object.entries(fields)) {
    const field = dialog.getByLabel(label);
    if (label === "Turtas") await field.selectOption({ label: value });
    else await field.fill(value);
  }
}

export async function addTransaction(page: Page, type: string, fields: Record<string, string>) {
  await openTransaction(page, type, fields);
  await save(page);
}

/** Intl naudoja nepertraukiamus tarpus; testuose lyginama su paprastais. */
export const plain = (text: string | null) => (text ?? "").replace(/[\u00a0\u202f]/g, " ");
