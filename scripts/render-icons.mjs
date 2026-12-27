// Dibuja los PNG de la app instalable a partir de client/public/icon.svg con el Chromium de
// Playwright. Se corre a mano cuando cambia el dibujo y los PNG se commitean.
// Uso: node scripts/render-icons.mjs
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const publicDir = fileURLToPath(new URL('../client/public', import.meta.url));
const rounded = readFileSync(`${publicDir}/icon.svg`, 'utf8');
// Android (maskable) y el iPhone recortan ellos las esquinas: necesitan el fondo completo.
const square = rounded.replace(' rx="112"', '');

mkdirSync(`${publicDir}/icons`, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, svg] of [
  ['icon-192', 192, rounded],
  ['icon-512', 512, rounded],
  ['maskable-512', 512, square],
  ['apple-touch-icon', 180, square],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`,
  );
  await page.screenshot({ path: `${publicDir}/icons/${name}.png`, omitBackground: true });
  console.log(`icons/${name}.png`);
}
await browser.close();
