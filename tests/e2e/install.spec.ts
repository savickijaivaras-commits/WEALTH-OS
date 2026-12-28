import { expect, test } from "@playwright/test";

test("programą galima įsidiegti: aprašas ir ikonos pasiekiami neprisijungus", async ({ page, request }) => {
  await page.goto("/login");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const response = await request.get(href!, { maxRedirects: 0 });
  expect(response.status()).toBe(200);
  const manifest = await response.json();
  expect(manifest).toMatchObject({ display: "standalone", start_url: "/dashboard" });

  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  for (const src of [apple!, ...manifest.icons.map((icon: { src: string }) => icon.src)]) {
    const icon = await request.get(src, { maxRedirects: 0 });
    expect(icon.status(), src).toBe(200);
    expect(icon.headers()["content-type"], src).toBe("image/png");
  }
});
