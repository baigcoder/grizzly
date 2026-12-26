// node scripts/qa/nav.mjs <width> <height> [url]: slow frames while opening each page (phone sizes run with a 3x slower processor)
import { chromium } from 'playwright';
const [,,w='1440',h='900',base='http://localhost:4173']=process.argv; const phone=+w<700;
const b=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']});
const c=await b.newContext({viewport:{width:+w,height:+h},deviceScaleFactor:phone?2:1,hasTouch:phone,isMobile:phone}); await c.addInitScript(()=>localStorage.setItem('grizzly_notice_v1','1'));
const p=await c.newPage(); p.on('pageerror',e=>console.log('ERR',e.message)); const d=await c.newCDPSession(p); if(phone) await d.send('Emulation.setCPUThrottlingRate',{rate:3});
await p.goto(base+'/'); await p.waitForTimeout(7000);
await p.evaluate(()=>{window.__f=[];window.__lt=[];new PerformanceObserver(l=>l.getEntries().forEach(e=>__lt.push([e.startTime,e.duration]))).observe({entryTypes:['longtask']});let l=performance.now();const t=n=>{__f.push([n,n-l]);l=n;requestAnimationFrame(t)};requestAnimationFrame(t)});
const go=async(name,fn)=>{const t0=await p.evaluate(()=>performance.now()); await fn(); await p.waitForTimeout(1900); console.log(name.padEnd(18),await p.evaluate(t=>{const f=__f.filter(x=>x[0]>t+5).map(x=>x[1]).sort((a,b)=>a-b);const L=__lt.filter(x=>x[0]>t).map(x=>Math.round(x[1]));return `worst ${f.slice(-3).reverse().map(x=>Math.round(x)).join('/')}ms  slow(>34ms) ${f.filter(x=>x>34).length}/${f.length}  longtasks ${L.join(',')}`},t0));};
const menu=async n=>{await p.locator('.menu-toggle').click();await p.waitForTimeout(500);await p.locator('#site-menu a',{hasText:n}).first().click()};
await go('menu>Range',()=>menu('Range')); await go('card>product',()=>p.locator('.shop-can__link').nth(1).click()); await go('flavor swap',()=>p.locator('main a[href$="/products/watermelon"]').first().click());
await go('menu>Home',()=>menu('Home')); await go('menu>Mix',()=>menu('Mix')); await go('menu>Limited',()=>menu('Limited')); await go('menu>Halal',()=>menu('Halal')); await go('menu>About',()=>menu('About')); await go('back',()=>p.goBack()); await go('menu>Range again',()=>menu('Range'));
await b.close();
