// Sugeneruoja programos ikonas (naršyklei, Windows, Android, iPhone) iš vieno piešinio.
// Paleidimas: PLAYWRIGHT_CHROMIUM_PATH=<nebūtina> node scripts/build-icons.mjs
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

/** Penkios biržos kainos žvakės, sustojančios į W raidę: [kūno viršus, apačia, dagčio viršus, apačia]. */
const candles = [
  [148, 268, 118, 298],
  [246, 362, 220, 390],
  [196, 292, 166, 320],
  [246, 362, 220, 390],
  [106, 268, 76, 298],
];
const candle = ([top, bottom, wickTop, wickBottom], i) => {
  const x = 98 + i * 67;
  const last = i === candles.length - 1;
  return `<rect x="${x + 20}" y="${wickTop}" width="8" height="${wickBottom - wickTop}" rx="4" fill="${last ? "#ff8a5c" : "#8d8d98"}"/>
<rect x="${x}" y="${top}" width="48" height="${bottom - top}" rx="5" fill="url(#${last ? "o" : "m"})"/>
<rect x="${x + 1}" y="${top + 1}" width="46" height="${bottom - top - 2}" rx="4" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="2"/>`;
};

/** radius = 0, kai kampus apkerpa pati operacinė sistema; scale sumažina ženklą, kad tilptų į Android apskritimą. */
const svg = (radius, scale = 1) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs>
<radialGradient id="n" cx=".5" cy="-.1" r=".95"><stop offset="0" stop-color="#34343a"/><stop offset=".6" stop-color="#141417"/><stop offset="1" stop-color="#0b0b0d"/></radialGradient>
<radialGradient id="g" cx=".9" cy="1.05" r=".75"><stop offset="0" stop-color="#ff4a17" stop-opacity=".34"/><stop offset="1" stop-color="#ff4a17" stop-opacity="0"/></radialGradient>
<linearGradient id="o" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff7a48"/><stop offset="1" stop-color="#f03a08"/></linearGradient>
<linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7f7fa"/><stop offset=".65" stop-color="#b9b9c3"/><stop offset="1" stop-color="#7b7b86"/></linearGradient>
<filter id="s" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#000" flood-opacity=".55"/></filter>
</defs>
<rect width="512" height="512" rx="${radius}" fill="url(#n)"/>
<rect width="512" height="512" rx="${radius}" fill="url(#g)"/>
<g transform="translate(256 256) scale(${scale}) translate(-256 -242)" filter="url(#s)">
${candles.map(candle).join("\n")}
</g>
</svg>
`;

writeFileSync("app/icon.svg", svg(112));
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
for (const [file, size, radius, scale] of [
  ["app/apple-icon.png", 180, 0],
  ["public/icons/candles-icon-192.png", 192, 112],
  ["public/icons/candles-icon-512.png", 512, 112],
  ["public/icons/candles-maskable-512.png", 512, 0, 0.88],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg(radius, scale)}`);
  await page.screenshot({ path: file, omitBackground: true });
  await page.close();
}
await browser.close();
