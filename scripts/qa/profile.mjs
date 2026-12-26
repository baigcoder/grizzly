// Which functions the page spends its loading time in.
// node scripts/qa/profile.mjs <baseUrl> [path]
import { chromium } from 'playwright';
const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist','--force-high-performance-gpu']}); const p=await b.newPage({viewport:{width:1440,height:900}});
const c=await p.context().newCDPSession(p); await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval',{interval:500}); await c.send('Profiler.start');
await p.goto(process.argv[2]+(process.argv[3]||'/')); await p.waitForFunction(()=>['complete','none'].includes(document.documentElement.dataset.loader),null,{timeout:45000});
const {profile}=await c.send('Profiler.stop'); const N=new Map(profile.nodes.map(n=>[n.id,n])); const self={},total={}; const par=new Map(); profile.nodes.forEach(n=>(n.children||[]).forEach(k=>par.set(k,n.id)));
profile.samples.forEach((id,i)=>{const dt=profile.timeDeltas[i]/1000; const nm=n=>n.callFrame.functionName+' '+n.callFrame.url.split('/').pop()+':'+n.callFrame.lineNumber+':'+n.callFrame.columnNumber; self[nm(N.get(id))]=(self[nm(N.get(id))]||0)+dt; const seen=new Set(); for(let q=id;q;q=par.get(q)){const k=nm(N.get(q)); if(!seen.has(k)){seen.add(k); total[k]=(total[k]||0)+dt}}});
const top=(o,n)=>Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,n).map(([k,v])=>v.toFixed(0)+'ms '+k).join('\n'); console.log('SELF\n'+top(self,16)+'\nTOTAL\n'+top(total,34)); await b.close();
