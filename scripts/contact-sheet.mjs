import { chromium } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
const dir = process.argv[2], out = process.argv[3];
const files = readdirSync(dir).filter((f) => f.endsWith('.png') && !f.startsWith('sheet')).sort();
const b = await chromium.launch({ channel: 'msedge' });
const p = await b.newPage({ viewport: { width: 1500, height: 900 } });
await p.setContent(`<body style="margin:0;padding:16px;background:#ccd;display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;font:14px sans-serif">${files.map((f) => `<figure style="margin:0;width:340px"><figcaption>${f}</figcaption><img style="width:340px;display:block" src="data:image/png;base64,${readFileSync(dir + '/' + f).toString('base64')}"></figure>`).join('')}</body>`);
await p.screenshot({ path: out, fullPage: true });
await b.close();
