// First-screen screenshots of every page except home, plus one contact sheet.
// node scripts/qa/pages.mjs <baseUrl> <outPrefix> <d|m> [product,shop,...]
import { chromium } from 'playwright';
import sharp from 'sharp';
const [,, base, out, mode, only] = process.argv;
const m = mode === 'm'; const w = m?390:1440, h = m?844:900;
const all = { product:'/products/blue-raspberry', shop:'/shop', mix:'/mix', limited:'/limited', about:'/about', halal:'/halal-zamzam', stores:'/stores', cart:'/cart', checkout:'/checkout', privacy:'/privacy', nf:'/nope' };
const names = only ? only.split(',') : Object.keys(all);
const b = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--force-high-performance-gpu'] });
const ctx = await b.newContext({ viewport:{width:w,height:h}, deviceScaleFactor:m?2:1, hasTouch:m, isMobile:m });
const p = await ctx.newPage(); const errs=[]; p.on('console', x=>x.type()==='error'&&errs.push(x.text().slice(0,160))); p.on('pageerror', e=>errs.push('PAGEERR '+e.message.slice(0,160)));
const files=[];
for (const n of names) {
  await p.goto(base + all[n], { waitUntil:'load' });
  await p.waitForFunction(() => ['complete','none'].includes(document.documentElement.dataset.loader), null, { timeout: 20000 }).catch(()=>errs.push(n+': loader'));
  await p.waitForTimeout(n==='product'||n==='mix'?2500:1200);
  const f=`${out}-${n}.png`; await p.screenshot({ path:f }); files.push(f);
  const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (o>0) errs.push(`${n}: overflow ${o}px`);
}
await b.close();
const cw=m?390:720, ch=m?844:450, cols=m?6:3; const rows=Math.ceil(files.length/cols);
const comp=await Promise.all(files.map(async(f,i)=>({ input:await sharp(f).resize(cw,ch).toBuffer(), left:(i%cols)*(cw+8), top:Math.floor(i/cols)*(ch+8) })));
await sharp({ create:{ width:cols*(cw+8), height:rows*(ch+8), channels:3, background:'#f0f' } }).composite(comp).jpeg({quality:88}).toFile(out+'-sheet.jpg');
console.log(JSON.stringify(errs));
