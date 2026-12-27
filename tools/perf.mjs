// node tools/perf.mjs — скорость и нагрузка по каждому миру на трёх пресетах, 1920×1080, офлайн-сборка → reports/perf.json
import {openPage} from './chrome.mjs'
import {measure,save} from './probe.mjs'
const p=await openPage('dist-offline/index.html',1920,1080),results=[]
try{
 await p.ready();await p.page.waitForFunction(()=>__app.state.sampled)
 // по одному шагу на мир, самый загруженный из уже снятых
 const heavy=['drive','cover','ch1-ring','ch1-where','ch1-universal','ch2-kz','ch2-range','ch3-dict','ch4-start','ch4-detect','ch5-plan','ch5-crusher','ch6-center','ch7-load','ch8-loc','ch8-fab2','ch9-rescue0','ch9-final']
 const beats=await p.eval(()=>__app.beats),ids=heavy.filter(id=>beats.some(b=>b.id===id))
 for(const w of new Set(beats.map(b=>b.world)))if(!ids.some(id=>beats.find(b=>b.id===id).world===w))ids.push(beats.find(b=>b.world===w).id)
 for(const id of ids)for(const q of [0,1,2]){
  await p.eval(async([id,q])=>{__app.quality(q);await __app.jump(id);__app.play()},[id,q]);await p.page.waitForTimeout(1200)
  const cpu=await p.eval(()=>{const l=[];for(let i=0;i<40;i++){const t=performance.now();__app.step(1/60);l.push(performance.now()-t)}l.sort((a,b)=>a-b);return +l[20].toFixed(2)})
  const m=await measure(p,60);results.push({step:id,cpu_frame_ms:cpu,...m});console.error(id,q,m.fps,m.calls,m.triangles,cpu)
 }
 if(p.errors.length)throw Error(p.errors.join('\n'))
 await save('perf',results)
}finally{await p.close()}
