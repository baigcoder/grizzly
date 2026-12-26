// Real touch swipes on hero, chapters, product, can row and mix palette, with frame times.
// node scripts/qa/swipe.mjs <baseUrl> [width] [height]
import { chromium } from 'playwright';
const [,, base, w='390', h='844']=process.argv;
const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const c=await b.newContext({viewport:{width:+w,height:+h},deviceScaleFactor:2,hasTouch:true,isMobile:true}); await c.addInitScript(()=>{localStorage.setItem('grizzly_notice_v1','1')});
const p=await c.newPage(); const cdp=await c.newCDPSession(p); p.on('pageerror',e=>console.log('ERR',e.message));
const swipe=async(x0,y0,x1,y1,ms=180)=>{const n=12; await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:x0,y:y0}]}); for(let i=1;i<=n;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x0+(x1-x0)*i/n,y:y0+(y1-y0)*i/n}]}); await p.waitForTimeout(ms/n);} await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});};
const frames=async(fn,wait)=>{await p.evaluate(()=>{window.__f=[];let l=performance.now();window.__on=true;const t=n=>{__f.push(n-l);l=n;if(__on)requestAnimationFrame(t)};requestAnimationFrame(t)}); await fn(); await p.waitForTimeout(wait); return p.evaluate(()=>{__on=false;const s=[...__f].slice(1).sort((a,b)=>a-b);return `n${s.length} p95 ${s[Math.floor(s.length*.95)].toFixed(0)} max ${s.at(-1).toFixed(0)}`})};
await p.goto(base+'/'); await p.waitForFunction(()=>['complete','none'].includes(document.documentElement.dataset.loader),null,{timeout:45000}); await p.waitForTimeout(2500);
const st=()=>p.evaluate(()=>({f:document.documentElement.dataset.flavor,scene:document.body.dataset.scene,y:Math.round(scrollY),vh:+(scrollY/innerHeight).toFixed(2)}));
const X=+w, H=+h; console.log('start',JSON.stringify(await st()));
for(let i=0;i<2;i++){const f=await frames(()=>swipe(X*.8,H*.4,X*.2,H*.41),1100); console.log('hero left',JSON.stringify(await st()),f);}
{const f=await frames(()=>swipe(X*.2,H*.4,X*.8,H*.41),1100); console.log('hero right',JSON.stringify(await st()),f);}
for(let i=0;i<8;i++){const f=await frames(()=>swipe(X*.5,H*.75,X*.5,H*.3),1300); console.log('up',i,JSON.stringify(await st()),f);}
{const f=await frames(()=>swipe(X*.5,H*.35,X*.5,H*.8),1300); console.log('down',JSON.stringify(await st()),f);}
await p.goto(base+'/products/peach'); await p.waitForTimeout(4500);
{const f=await frames(()=>swipe(X*.8,H*.35,X*.2,H*.35),900); console.log('product turn',JSON.stringify(await st()),f);}
{const f=await frames(()=>swipe(X*.5,H*.35,X*.5,H*.1),900); console.log('product scroll from can',JSON.stringify(await st()),f);}
await p.goto(base+'/cart'); await p.waitForTimeout(1200); await swipe(X*.8,H*.45,X*.2,H*.45); await p.waitForTimeout(700); console.log('row',await p.evaluate(()=>document.querySelector('.can-row').scrollLeft));
await p.goto(base+'/mix'); await p.waitForTimeout(3000); const box=await p.locator('.builder__palette').boundingBox(); await swipe(X*.8,box.y+40,X*.2,box.y+40); await p.waitForTimeout(700); console.log('palette',await p.evaluate(()=>document.querySelector('.builder__palette').scrollLeft));
await b.close();
