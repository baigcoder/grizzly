// Overlapping text, sideways overflow and tap targets under 44 px, on 11 pages at one width.
// node scripts/qa/audit.mjs <baseUrl> <width> <height>
import { chromium } from 'playwright';
const [,, base, w, h]=process.argv;
const b=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-angle=d3d11','--ignore-gpu-blocklist']});
const c=await b.newContext({viewport:{width:+w,height:+h},hasTouch:+w<1000,isMobile:+w<1000}); await c.addInitScript(()=>{localStorage.setItem('grizzly_notice_v1','1');if(!localStorage.grizzly_cart_v2)localStorage.setItem('grizzly_cart_v2',JSON.stringify([{productSlug:'strawberry-kiwi',packOptionId:'pack-12',quantity:2}]))});
const p=await c.newPage();
for(const r of ['/shop','/products/strawberry-kiwi','/mix','/limited','/halal-zamzam','/about','/stores','/privacy','/cart','/checkout','/nope']){
 await p.goto(base+r); await p.waitForTimeout(r.includes('prod')||r==='/mix'?2500:900);
 const res=await p.evaluate(()=>{const out=[]; const vis=e=>{for(let x=e;x;x=x.parentElement){const s=getComputedStyle(x);if(s.visibility==='hidden'||s.display==='none'||+s.opacity<.05)return false;} return true;};
  const sideways=e=>{for(let x=e.parentElement;x&&x!==document.body;x=x.parentElement){const s=getComputedStyle(x);if(/auto|scroll/.test(s.overflowX))return true;}return false;};
  const fixed=e=>{for(let x=e;x;x=x.parentElement)if(/fixed|sticky/.test(getComputedStyle(x).position))return true;return false;};
  if(document.documentElement.scrollWidth>innerWidth) out.push('OVERFLOW '+(document.documentElement.scrollWidth-innerWidth));
  const texts=[]; const tw=document.createTreeWalker(document.getElementById('main'),4); while(tw.nextNode()){const n=tw.currentNode;if(!n.textContent.trim())continue;const e=n.parentElement;if(e.closest('.sr-only,[aria-hidden=true],option')||!vis(e)||fixed(e))continue;const g=document.createRange();g.selectNodeContents(n);const q=g.getBoundingClientRect();if(q.width<2)continue;texts.push({e,t:n.textContent.trim().slice(0,28),l:q.left,r:q.right,T:q.top+q.height*.18,B:q.bottom-q.height*.18});}
  for(const t of texts) if((t.r>innerWidth+1||t.l<-1)&&!sideways(t.e)) out.push('OFF '+t.t);
  for(let i=0;i<texts.length;i++)for(let j=i+1;j<texts.length;j++){const a=texts[i],d=texts[j];if(a.e===d.e||a.e.contains(d.e)||d.e.contains(a.e))continue;if(Math.min(a.r,d.r)-Math.max(a.l,d.l)>2&&Math.min(a.B,d.B)-Math.max(a.T,d.T)>2)out.push(`OVERLAP "${a.t}" × "${d.t}"`);}
  document.querySelectorAll('a,button,select,input:not([type=radio])').forEach(e=>{if(!vis(e)||e.closest('p,li p,[aria-hidden=true],.skip-link'))return;const q=e.getBoundingClientRect();if(q.width&&(q.height<43.5||q.width<43.5)&&!e.classList.contains('skip-link'))out.push(`SMALL ${e.className||e.tagName} ${Math.round(q.width)}x${Math.round(q.height)} ${e.textContent.trim().slice(0,18)}`)});
  return [...new Set(out)].slice(0,14);});
 if(res.length) console.log(w,r,'\n  '+res.join('\n  '));}
await b.close(); console.log(w,'done');
