// Screenshots of home sections: 0 hero, 1 flavor, 2-5 benefits (5 Zamzam), 6 tagline, 7 line-up, 8 FAQ, 9 newsletter.
// node scripts/qa/look.mjs <baseUrl> <outPrefix> "0,5,7" [width height dpr flavor-slug]
import { chromium } from 'playwright';
const [,,base,out,wps='0,1,2,7',w='1440',h='900',d='1',flavor='']=process.argv; const mobile=+w<768;
const b = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--force-high-performance-gpu'] });
const p = await (await b.newContext({viewport:{width:+w,height:+h},deviceScaleFactor:+d,hasTouch:mobile,isMobile:mobile})).newPage();
p.on('console',m=>m.type()==='error'&&console.log('ERR',m.text().slice(0,300))); p.on('pageerror',e=>console.log('PAGEERR',e.message));
await p.addInitScript(()=>{localStorage.setItem('grizzly_notice_v1','1');});
await p.goto(base+'/'+(flavor?'#flavor='+flavor:''),{waitUntil:'load'}); await p.waitForFunction(()=>['complete','none'].includes(document.documentElement.dataset.loader),null,{timeout:45000}); await p.waitForTimeout(2600);
const ids=['gamme','profile','benefits-1','benefits-2','benefits-3','benefits-4','argument','full-gamme','FAQ','newsletter'];
for(const i of wps.split(',')){ await p.evaluate(id=>{const e=document.getElementById(id); window.scrollTo({top:e.getBoundingClientRect().top+scrollY,behavior:'instant'});},ids[i]); await p.waitForTimeout(i==='0'?200:1500); await p.screenshot({path:`${out}-${i}.png`}); }
await b.close();
