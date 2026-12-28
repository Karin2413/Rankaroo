import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
const b = await chromium.launch({ channel: 'msedge' });
const p = await b.newPage({ viewport: { width: 1322, height: 900 } });
await p.goto(pathToFileURL('docs/design/preview.html').href);
await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400);
await p.screenshot({ path: 'docs/design/preview.png', fullPage: true });
await b.close();
