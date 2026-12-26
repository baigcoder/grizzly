// What the graphics process was busy with during scroll hitches.
// node scripts/qa/trace.mjs <baseUrl> [path] [wheelSteps]   (OUT=file.json keeps the trace)
import { chromium } from 'playwright';
import fs from 'node:fs';
const base=process.argv[2], path=process.argv[3]||'/', steps=+(process.argv[4]||4);
const b = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--force-high-performance-gpu'] });
const p = await (await b.newContext({viewport:{width:1440,height:900}})).newPage();
await p.goto(base+path,{waitUntil:'load'}); await p.waitForFunction(()=>['complete','none'].includes(document.documentElement.dataset.loader),null,{timeout:45000}); await p.waitForTimeout(2000); await p.mouse.move(720,450);
await p.evaluate(()=>{const s=window.__GRIZZLY_SCENE__;window.__f=[];let l=performance.now();let P=s.renderer.info.programs.length,T=s.renderer.info.memory.textures;const f=n=>{const P2=s.renderer.info.programs.length,T2=s.renderer.info.memory.textures; if(n-l>40||P2!==P||T2!==T) window.__f.push([Math.round(n-l),+s.sectionPosition.toFixed(2),'P'+P2,'T'+T2,'r'+s.renderer.getPixelRatio().toFixed(2)]);P=P2;T=T2; l=n; requestAnimationFrame(f)};requestAnimationFrame(f);
 const gl=s.renderer.getContext(); window.__gl=[]; for(const k of ['texImage2D','compressedTexImage2D','texSubImage2D','compressedTexSubImage2D','linkProgram','texStorage2D','generateMipmap','renderbufferStorageMultisample']){const o=gl[k].bind(gl); gl[k]=(...a)=>{window.__gl.push(k+'@'+s.sectionPosition.toFixed(2)); return o(...a);};}});
await b.startTracing(p,{categories:['gpu','gpu.angle','disabled-by-default-gpu.service','toplevel','viz','cc','blink.user_timing','disabled-by-default-gpu.dawn','skia','skia.shaders']});
for(let i=0;i<steps;i++){ await p.mouse.wheel(0,120); await p.waitForTimeout(1900); }
const buf=await b.stopTracing(); fs.writeFileSync(process.env.OUT||'trace.json',buf);
console.log(JSON.stringify(await p.evaluate(()=>window.__f))); const g=await p.evaluate(()=>window.__gl); const c={}; g.forEach(x=>c[x]=(c[x]||0)+1); console.log(JSON.stringify(c)); await b.close();
const ev=JSON.parse(buf).traceEvents.filter(e=>e.ph==='X'&&e.dur>15000).sort((a,b)=>b.dur-a.dur);
const seen={}; ev.forEach(e=>{const k=e.name+' ['+e.cat+'] '+JSON.stringify(e.args||{}).slice(0,130); (seen[k]??=[]).push(Math.round(e.dur/1000));}); Object.entries(seen).slice(0,28).forEach(([k,v])=>console.log(v.slice(0,8).join(','),k));
