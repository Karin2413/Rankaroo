// Renders every avatar to one sheet, at the sizes the game uses, on the stage and on a slab.
// Usage: node scripts/avatar-sheet.mjs docs/avatars/sheet.png
import { chromium } from '@playwright/test';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const out = process.argv[2] ?? 'docs/avatars/sheet.png';
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
const { Avatar } = await vite.ssrLoadModule('/src/Avatar.tsx');
const { CHARACTERS } = await vite.ssrLoadModule('/../shared/avatars.ts');
await vite.close();

const classics = ['0-0-0-0', '1-1-1-1', '2-2-2-2', '3-3-3-0', '4-4-4-1', '5-5-5-2'];
const cell = (avatar, name) =>
  `<figure><div class="big">${renderToStaticMarkup(h(Avatar, { avatar, size: 96 }))}</div>` +
  `<div class="row">${[48, 32, 24].map((s) => renderToStaticMarkup(h(Avatar, { avatar, size: s }))).join('')}</div>` +
  `<figcaption>${name}</figcaption></figure>`;
const html = `<!doctype html><style>
  body{margin:0;padding:20px;background:#001f5f;color:#fff;font:600 14px system-ui;display:grid;grid-template-columns:repeat(10,1fr);gap:14px}
  figure{margin:0;background:#4472c4;padding:10px 6px 8px;display:grid;justify-items:center;gap:6px}
  .big{background:#001f5f;padding:6px 10px 2px} .row{display:flex;gap:8px;align-items:end} svg{display:block;overflow:visible}
  h2{grid-column:1/-1;margin:8px 0 0;font-size:18px}
</style><h2>Build your own (unchanged)</h2>${classics.map((a) => cell(a, a)).join('')}
${['animals', 'characters', 'fantasy', 'party'].map((cat) => `<h2>${cat}</h2>` + CHARACTERS.filter((c) => c[2] === cat).map((c) => cell('c-' + c[0], c[1])).join('')).join('')}`;

const b = await chromium.launch({ channel: 'msedge' });
const p = await b.newPage({ viewport: { width: 1500, height: 900 }, deviceScaleFactor: 1 });
await p.setContent(html);
await p.screenshot({ path: out, fullPage: true });
await b.close();
console.log('wrote', out);
