// Kilobytes downloaded per page, by kind, once each page has gone quiet.
// node scripts/qa/bytes.mjs <baseUrl> <d|m> [/,/shop,...] [1 = also list the files]
import { chromium } from 'playwright';
const [,,base,mode,list='/,/shop,/products/peach,/mix,/about']=process.argv; const m=mode==='m';
const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']}); const top=new Map();
for(const r of list.split(',')){const c=await b.newContext(m?{viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true}:{viewport:{width:1440,height:900}}); const p=await c.newPage(); const s=await c.newCDPSession(p); await s.send('Network.enable'); const u=new Map(),t={}; let n=0;
 s.on('Network.responseReceived',e=>u.set(e.requestId,e.response.url)); s.on('Network.loadingFinished',e=>{const x=u.get(e.requestId)||'';if(!x.startsWith('http'))return;const k=/\.(webp|png|jpe?g|avif|svg)/.test(x)?'image':/ktx2/.test(x)?'label':/\.(js|wasm)/.test(x)?'code':/woff/.test(x)?'font':'other';t[k]=(t[k]||0)+e.encodedDataLength;n++;if(k==='image'||k==='label')top.set(x.replace(base,'').split('?')[0],Math.round(e.encodedDataLength/1024));});
 await p.goto(base+r); const quiet=async()=>{let k=-1,s=0;for(let i=0;i<50&&s<6;i++){await p.waitForTimeout(500);s=n===k?s+1:0;k=n;}};await quiet(); if(r==='/'){for(let i=1;i<=7;i++){await p.evaluate(()=>scrollBy({top:innerHeight*1.2,behavior:'instant'}));await p.waitForTimeout(900);}await quiet();}
 console.log(mode,r.padEnd(18),'req',n,Object.entries(t).map(([k,v])=>k+' '+Math.round(v/1024)).join('  '),' total',Math.round(Object.values(t).reduce((a,x)=>a+x,0)/1024),'KB'); await c.close();}
if(process.argv[5]) console.log([...top].sort((a,b)=>b[1]-a[1]).map(([k,v])=>v+' '+k).join('\n')); await b.close();
