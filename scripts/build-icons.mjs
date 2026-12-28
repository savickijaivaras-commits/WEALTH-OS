// Sugeneruoja programos ikonas (naršyklei, Windows, Android, iPhone) iš vieno piešinio.
// Paleidimas: PLAYWRIGHT_CHROMIUM_PATH=<nebūtina> node scripts/build-icons.mjs
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

/** radius = 0, kai kampus apkerpa pati operacinė sistema (iPhone, Android). */
const svg = (radius) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs>
<radialGradient id="g" cx=".82" cy=".95" r=".85"><stop offset="0" stop-color="#a8330f"/><stop offset=".45" stop-color="#4a1a0b"/><stop offset="1" stop-color="#0b0b0d" stop-opacity="0"/></radialGradient>
<radialGradient id="n" cx=".12" cy=".05" r=".7"><stop offset="0" stop-color="#4a4a52"/><stop offset="1" stop-color="#0b0b0d" stop-opacity="0"/></radialGradient>
<linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8a5c"/><stop offset="1" stop-color="#ff4a17"/></linearGradient>
</defs>
<rect width="512" height="512" rx="${radius}" fill="#0b0b0d"/>
<rect width="512" height="512" rx="${radius}" fill="url(#n)"/>
<rect width="512" height="512" rx="${radius}" fill="url(#g)"/>
<path d="M124 172l66 176 66-138 66 138 66-176" fill="none" stroke="url(#w)" stroke-width="50" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`;

writeFileSync("app/icon.svg", svg(112));
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
for (const [file, size, radius] of [
  ["app/apple-icon.png", 180, 0],
  ["public/icons/icon-192.png", 192, 112],
  ["public/icons/icon-512.png", 512, 112],
  ["public/icons/maskable-512.png", 512, 0],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg(radius)}`);
  await page.screenshot({ path: file, omitBackground: true });
  await page.close();
}
await browser.close();
