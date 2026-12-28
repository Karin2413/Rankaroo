// Renders the PNG app icons from icon.svg. Usage: node scripts/icons.mjs
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const svg = readFileSync('client/public/icon.svg', 'utf8');
const browser = await chromium.launch({ channel: 'msedge' });
for (const size of [180, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`);
  await page.screenshot({ path: `client/public/icon-${size}.png` });
  await page.close();
}
await browser.close();
