// node tools/weak.mjs [html] [метка] — слабый режим: 1366×768, пресет 0, процессор замедлен в 4 раза. Живой показ пробелом → reports/weak-<метка>.json
// Видеокарта при этом остаётся своя, поэтому это оценка нагрузки на процессор, а не замер школьного ноутбука.
import {openPage} from './chrome.mjs'
import fs from 'node:fs/promises'
const [html='dist-offline/index.html',tag='after']=process.argv.slice(2),t0=performance.now(),p=await openPage(html,1366,768)
const cdp=await p.page.context().newCDPSession(p.page),pct=(l,q)=>+[...l].sort((a,b)=>a-b)[Math.min(l.length-1,Math.floor(l.length*q))].toFixed(1)
const record=ms=>p.eval(ms=>new Promise(done=>{const l=[];let last=0,start=0,d=0,t=0;const f=n=>{start||=n;if(last)l.push(n-last);last=n;d=Math.max(d,__app.info.draws);t=Math.max(t,__app.info.triangles);n-start<ms?requestAnimationFrame(f):done({l,d,t})};requestAnimationFrame(f)}),ms)
const sum=l=>({frames:l.length,fps:+(1000*l.length/l.reduce((a,b)=>a+b,0)).toFixed(1),p50_ms:pct(l,.5),p95_ms:pct(l,.95),worst_ms:pct(l,1),over_50ms:l.filter(x=>x>50).length})
try{
 await p.ready();await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
 await p.page.reload({waitUntil:'domcontentloaded'});const t1=performance.now();await p.ready(120000);const start=Math.round(performance.now()-t1)
 await p.eval(()=>__app.quality(0))
 const beats=(await p.eval(()=>__app.beats)).filter(b=>!b.branch),worlds=[...new Set(beats.map(b=>b.world))],rows=[]
 for(const w of worlds){
  const list=beats.filter(b=>b.world===w),id=list[Math.min(1,list.length-1)].id,t=performance.now()
  await p.eval(id=>__app.jump(id),id);const load=Math.round(performance.now()-t)
  await p.eval(()=>__app.play());await record(700)
  const show=await record(2500);await p.eval(()=>__app.space());const change=await record(2000)
  rows.push({world:w,step:id,open_ms:load,draws:Math.max(show.d,change.d),triangles:Math.max(show.t,change.t),show:sum(show.l),press:sum(change.l)});console.error(w,id,load+'мс',JSON.stringify(rows.at(-1).show),rows.at(-1).press.worst_ms)
 }
 const heap=await cdp.send('Runtime.getHeapUsage'),gpu=await p.eval(()=>{const g=document.querySelector('canvas').getContext('webgl2'),e=g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'masked'})
 if(p.errors.length)throw Error(p.errors.join('\n').slice(0,2000))
 const out={html,bytes:(await fs.stat(html)).size,viewport:'1366x768',preset:0,cpu_slowdown:4,gpu,start_ms:start,js_heap_MiB:+(heap.usedSize/1048576).toFixed(1),buffers_MiB:+(heap.backingStorageSize/1048576).toFixed(1),worlds:rows}
 await fs.mkdir('reports',{recursive:true});await fs.writeFile('reports/weak-'+tag+'.json',JSON.stringify(out,null,1));console.log(JSON.stringify({...out,worlds:rows.length}))
}finally{await p.close()}
