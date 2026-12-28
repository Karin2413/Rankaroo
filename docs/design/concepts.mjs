// Draws the three background concepts behind the unchanged preview screens.
// Usage: node docs/design/concepts.mjs
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const source = readFileSync('docs/design/preview.html', 'utf8');
const backgrounds = String.raw`
const NAMES=['home','lobby','question','waiting','results','final'];let shot=0;
const sil=(s,x,y,z,a,f,h=0)=>'<g transform="translate('+x+' '+y+') rotate('+a+') scale('+z/64+') translate(-32 -32)" fill="'+f+'">'+SH[s]+(h===1?'<path d="M32-9 43 13H21Z"/><circle cx="32" cy="-9" r="4"/>':h===2?'<path d="M19 13 17-3l9 7 6-10 6 10 9-7-2 16Z"/>':'')+'</g>';
const BG={
 // 1. Spotlight: flat navy and one hard-edged beam that lands on whatever matters on that screen
 1:n=>{const [x0,x,y,w]={home:[330,195,592,172],lobby:[60,195,640,178],question:[390,195,0,0],waiting:[330,195,632,176],results:[195,195,392,176],final:[60,195,300,150]}[n];
  const floor=n==='question'?748:Math.min(y-14,600);
  return '<rect width="390" height="800" fill="#001F5F"/><ellipse cx="195" cy="'+(floor+430)+'" rx="640" ry="430" fill="#0B2C7A"/>'
  +(w?'<path fill="#1B47A8" d="M'+(x0-16)+' -20H'+(x0+16)+'L'+(x+w)+' '+y+'A'+w+' 26 0 0 1 '+(x-w)+' '+y+'Z"/>':'');},
 // 2. Big friends: the avatars' own silhouettes, enormous and tone on tone
 2:n=>{const L='#2449AC',D='#16327F',C='#F05050';const m={
  home:[[4,330,90,330,12,L],[1,20,470,260,-14,D],[0,350,770,330,0,C]],
  lobby:[[0,50,60,300,0,L],[5,370,430,330,10,D],[2,40,790,300,8,L]],
  question:[[3,350,120,320,14,L],[4,10,740,300,0,D]],
  waiting:[[5,300,150,420,-8,L],[3,20,740,320,10,D]],
  results:[[2,195,200,470,0,L],[1,370,780,300,16,D]],
  final:[[4,195,170,440,0,L],[0,20,780,300,0,D],[1,380,740,230,18,C]]}[n];
  return '<rect width="390" height="800" fill="#1C3D97"/>'+m.map(a=>sil(...a)).join('');},
 // 3. The crowd: the slides' gradient, rebuilt as three flat rows of friends
 3:n=>{const top={home:590,lobby:650,question:745,waiting:668,results:684,final:630}[n];
  const step=Math.max(46,(800-top)/2.7);const cols=['#14378A','#6B4A86','#F05050'];
  const k=NAMES.indexOf(n);let o='<rect width="390" height="800" fill="#001F5F"/>';
  cols.forEach((c,i)=>{const y=top+i*step;for(let j=0;j<5;j++){const m=(j*5+i*2+k)%6;o+=sil([0,1,4,3,5,0][m],[-6,-52,14][i]+j*104,y+[0,7,3][(j+i)%3],100,0,c,j===(i*2+k)%5?1:0)}
   o+='<rect y="'+(y+6)+'" width="390" height="900" fill="'+c+'"/>'});return o;}};
const conf=()=>{const n=NAMES[shot++];return '<svg class="c" viewBox="0 0 390 800" aria-hidden="true">'+BG[window.C](n)+'</svg>'};`;

const page = (c, extra = '') => source
  .replace(/const conf=.*\n/, () => `window.C=${c};${backgrounds}\n`)
  .replace(/background:linear-gradient\(var\(--navy\) 0 14%[^;]*;/, '')
  .replace('</script>', () => `${extra}</script>`);

const b = await chromium.launch({ channel: 'msedge' });
const files = [];
async function shoot(html, out, width) {
  const f = `docs/design/.tmp-${out}.html`; files.push(f);
  writeFileSync(f, html);
  const p = await b.newPage({ viewport: { width, height: 900 } });
  p.on('pageerror', (e) => console.error(out, e.message));
  await p.goto(pathToFileURL(f).href);
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
  await p.screenshot({ path: `docs/design/${out}.png`, fullPage: true });
  await p.close();
}
const pick = `[...document.querySelectorAll('figure')].forEach((f,i)=>[0,2,5].includes(i)||f.remove());document.body.style.padding='24px 36px';document.querySelectorAll('figcaption').forEach((f,i)=>f.textContent=['Spotlight','Big friends','The crowd'][window.C-1]+['',': question',': final'][i]);`;
await Promise.all([1, 2, 3].map((c) => shoot(page(c), `concept-${c}`, 1322)));
await Promise.all([1, 2, 3].map((c) => shoot(page(c, pick), `row-${c}`, 1322)));
const uri = (f) => 'data:image/png;base64,' + readFileSync(`docs/design/${f}.png`).toString('base64');
await shoot(`<body style="margin:0;display:grid">${[1, 2, 3].map((c) => `<img src="${uri('row-' + c)}">`).join('')}`, 'concepts-overview', 1322);
[1, 2, 3].forEach((c) => rmSync(`docs/design/row-${c}.png`));
await b.close();
files.forEach((f) => rmSync(f));
