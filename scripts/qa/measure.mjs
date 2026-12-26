// Load time, longest freeze and frame rate of every home section, in a fresh browser.
// node scripts/qa/measure.mjs <baseUrl> <outPrefix> [width] [height] [dpr]
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const [,, base, out, w='1440', h='900', dpr='1'] = process.argv;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--force-high-performance-gpu'] });
const mobile = +w < 768;
const ctx = await b.newContext({ viewport: { width:+w, height:+h }, deviceScaleFactor:+dpr, hasTouch: mobile, isMobile: mobile });
await ctx.addInitScript(() => {
  window.__long = [];
  new PerformanceObserver(l => l.getEntries().forEach(e => window.__long.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type:'longtask', buffered:true });
  window.__fps = () => new Promise(r => {}); 
});
const p = await ctx.newPage();
const errs = []; p.on('console', m => m.type()==='error' && errs.push(m.text().slice(0,200))); p.on('pageerror', e => errs.push('PAGEERR '+e.message.slice(0,200)));
const t0 = Date.now();
await p.goto(base + '/', { waitUntil: 'load' });
await p.waitForFunction(() => window.__GRIZZLY_SCENE__ && ['complete','none'].includes(document.documentElement.dataset.loader), null, { timeout: 45000 }).catch(() => errs.push('loader never left'));
const ready = Date.now() - t0;
const gpu = await p.evaluate(() => { const g = window.__GRIZZLY_SCENE__?.renderer.getContext(); const e = g?.getExtension('WEBGL_debug_renderer_info'); return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'n/a'; });
await p.waitForTimeout(3500);
const load = await p.evaluate(() => window.__long);
await p.screenshot({ path: out + '-00-hero.png' });
const seg = async (fn, ms) => { const rec = p.evaluate(ms => new Promise(r => { const d=[]; let l=performance.now(); const s=l; const f=n=>{ d.push(n-l); l=n; n-s<ms?requestAnimationFrame(f):r(d); }; requestAnimationFrame(f); }), ms); await fn(); const d=(await rec).slice(1).sort((a,b)=>a-b); return { fps:+(1000*d.length/d.reduce((a,b)=>a+b,0)).toFixed(1), p95:Math.round(d[Math.floor(d.length*.95)]), max:Math.round(d.at(-1)) }; };
const res = { gpu, ready, longest: Math.max(0,...load.map(x=>x[1])), longTotal: load.reduce((a,x)=>a+x[1],0), segs: {} };
await p.mouse.move(+w/2, +h/2);
for (let i=1;i<=9;i++) {
  res.segs[i] = await seg(async () => { if (mobile) await p.evaluate(i => { const ids=['gamme','profile','benefits-1','benefits-2','benefits-3','benefits-4','argument','full-gamme','FAQ','newsletter']; const y=document.getElementById(ids[i])?.getBoundingClientRect().top + scrollY; window.scrollTo({top:y,behavior:'smooth'}); }, i); else await p.mouse.wheel(0, i>7 ? 1100 : 120); }, 2000);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${out}-0${i}.png` });
}
res.info = await p.evaluate(() => { const s=window.__GRIZZLY_SCENE__; return { ratio:s.renderer.getPixelRatio(), quality:s.quality, programs:s.renderer.info.programs?.length, tex:s.renderer.info.memory.textures }; });
res.errs = errs;
writeFileSync(out + '.json', JSON.stringify(res, null, 1)); console.log(JSON.stringify(res));
await b.close();
