// Независимая проверка движения камеры и чёткости кадра.
// node tools/motion-check.mjs [путь к html = dist/index.html] [--phone] [--out .frames/motion-check]
// Всё в ручном времени: __app.film() + __app.step(1/30). Приложение не меняется:
// камера читается через Scene.onBeforeRender / обёртку renderer.render из теста.
import {openPage} from './chrome.mjs'
import sharp from 'sharp'
import fs from 'node:fs/promises'
const args=process.argv.slice(2)
const path=args.find(a=>!a.startsWith('--'))||'dist/index.html'
const opt=n=>{const i=args.indexOf('--'+n);return i<0?null:args[i+1]}
const OUT=opt('out')||'.frames/motion-check',REPORT=opt('report')||'reports/motion-check.json'
const DT=1/30,TICKS=+(opt('ticks')||48),SHOT_EVERY=+(opt('every')||3)
const sizes=[['desk',1366,768]];if(args.includes('--phone'))sizes.push(['phone',390,844])
const presets=[[0,'weak'],[1,'medium']]

const probe=()=>{ // ставится в страницу: перехват камеры + снимок состояния за тик
 if(window.__mc)return
 const mc=window.__mc={cam:null,renderer:null}
 let o=__app.nodes[0];while(o.parent)o=o.parent
 const wrap=r=>{if(mc.renderer)return;mc.renderer=r;const render=r.render.bind(r)
  r.render=(s,c,...a)=>{if(c&&c.isPerspectiveCamera)mc.cam=c;return render(s,c,...a)}}
 o.onBeforeRender=(r,s,c)=>{wrap(r);if(c.isPerspectiveCamera)mc.cam=c}
 mc.sample=()=>{
  const c=mc.cam,V=c&&c.position.constructor,rect=el=>{const r=el.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(Math.round)}
  const proj=p=>{const v=new V(...p).project(c);return [(v.x+1)*innerWidth/2,(1-v.y)*innerHeight/2,v.z]}
  const bolt=__app.nodes.find(n=>/bolt|screw|nut/i.test(n.name))
  const bw=bolt?bolt.getWorldPosition(new V()):null
  const dir=c?c.getWorldDirection(new V()):null
  const ann=[...document.querySelectorAll('#annotations>div')].map(el=>({hidden:el.hidden,point:rect(el.children[1]),label:rect(el.children[2]),fs:parseFloat(getComputedStyle(el.children[2]).fontSize)}))
  return {state:__app.state,world:__app.now,cam:c&&{p:c.position.toArray(),d:dir.toArray(),fov:c.fov,near:c.near,ox:c.view?.offsetX??0,oy:c.view?.offsetY??0},
   center:c&&proj([0,.85,.05]),bolt:c&&bw&&proj(bw.toArray()),ann,
   caption:rect(document.querySelector('#caption')),canvas:[document.querySelector('#world').width,document.querySelector('#world').height]}
 }
}
const tickSample=(p,n=1)=>p.eval(n=>{for(let i=0;i<n;i++)__app.step(1/30);return __mc.sample()},n)
const dist=(a,b)=>a&&b?Math.hypot(a[0]-b[0],a[1]-b[1]):0
const sub=(a,b)=>a.map((x,i)=>x-b[i]),len=a=>Math.hypot(...a)
async function gray(file){const {data,info}=await sharp(file).resize(342,192,{fit:'fill'}).greyscale().raw().toBuffer({resolveWithObject:true});return data}
async function sharpness(file,box){ // дисперсия лапласиана в окне: мера резкости, не визуальная оценка
 const img=sharp(file);const m=await img.metadata()
 const b=box||[Math.round(m.width*.35),Math.round(m.height*.2),Math.round(m.width*.5),Math.round(m.height*.6)]
 const {data,info}=await sharp(file).extract({left:b[0],top:b[1],width:b[2],height:b[3]}).greyscale().raw().toBuffer({resolveWithObject:true})
 let s=0,s2=0,n=0;const w=info.width
 for(let y=1;y<info.height-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x,l=4*data[i]-data[i-1]-data[i+1]-data[i-w]-data[i+w];s+=l;s2+=l*l;n++}
 return +(s2/n-(s/n)**2).toFixed(1)
}
async function sheet(files,out){ // контактный лист для просмотра глазами
 const W=455,H=256,cols=4,rows=Math.ceil(files.length/cols)
 const tiles=await Promise.all(files.map(async(f,i)=>({input:await sharp(f.file).resize(W,H).png().toBuffer(),left:(i%cols)*W,top:Math.floor(i/cols)*(H+18)})))
 const labels=files.map((f,i)=>({input:Buffer.from('<svg width="'+W+'" height="18"><rect width="100%" height="100%" fill="#000"/><text x="4" y="13" fill="#fff" font-size="12" font-family="monospace">'+f.tag+'</text></svg>'),left:(i%cols)*W,top:Math.floor(i/cols)*(H+18)+H}))
 await sharp({create:{width:W*cols,height:rows*(H+18),channels:3,background:'#000'}}).composite([...tiles,...labels]).png().toFile(out)
}
function analyze(samples,mads){
 const cam=samples.map(s=>s.cam).filter(Boolean)
 const pv=[],cv=[],fov=[],off=[],ang=[];let behind=0
 for(let i=1;i<samples.length;i++){
  const a=samples[i-1],b=samples[i]
  const on=c=>c&&c[2]<1&&c[0]>-b.vw&&c[0]<2*b.vw&&c[1]>-b.vh&&c[1]<2*b.vh,ok=on(a.center)&&on(b.center);pv.push(ok?+dist(a.center,b.center).toFixed(2):0);if(!ok)behind++
  if(a.cam&&b.cam){cv.push(+len(sub(b.cam.p,a.cam.p)).toFixed(4));fov.push(+(b.cam.fov-a.cam.fov).toFixed(3))
   off.push(+Math.hypot(b.cam.ox-a.cam.ox,b.cam.oy-a.cam.oy).toFixed(1))
   ang.push(+(Math.acos(Math.min(1,a.cam.d.reduce((s,x,j)=>s+x*b.cam.d[j],0)))*180/Math.PI).toFixed(3))}
 }
 const max=Math.max(...pv,1e-9),first=pv.findIndex(v=>v>.5)
 const settle=(()=>{for(let i=pv.length-1;i>=0;i--)if(pv[i]>.5)return i+1;return 0})()
 const accel=pv.slice(1).map((v,i)=>+(v-pv[i]).toFixed(2))
 // рывок: скачок экранной скорости больше 40 % от пиковой за один тик
 // угловой рывок камеры: скачок угловой скорости больше 40 % от пика за тик
 const amax=Math.max(...ang,1e-9),angJerks=ang.slice(1).map((v,i)=>({tick:i+1,a:+(v-ang[i]).toFixed(2)})).filter(x=>Math.abs(x.a)>.4*amax&&amax>1)
 const jerks=accel.map((a,i)=>({tick:i+1,a})).filter(x=>Math.abs(x.a)>.4*max&&max>3)
 const ann=samples.map(s=>s.ann)
 let toggles=0;for(let i=1;i<ann.length;i++)ann[i].forEach((l,j)=>{if(ann[i-1][j]&&ann[i-1][j].hidden!==l.hidden)toggles++})
 const overlap=(a,b)=>a[0]<b[2]&&b[0]<a[2]&&a[1]<b[3]&&b[1]<a[3]
 const last=samples.at(-1),W=last.vw,H=last.vh
 const visible=last.ann.filter(l=>!l.hidden)
 const issues=[]
 visible.forEach((l,i)=>{if(l.label[0]<0||l.label[1]<0||l.label[2]>W||l.label[3]>H)issues.push('подпись '+(i+1)+' за краем');if(overlap(l.label,last.caption))issues.push('подпись '+(i+1)+' на титре')
  visible.forEach((m,j)=>{if(j>i&&overlap(l.label,m.label))issues.push('подписи '+(i+1)+'/'+(j+1)+' накладываются')});if(l.fs<12)issues.push('шрифт подписи '+l.fs+'px')})
 return {ticks:samples.length-1,centerBehindCameraTicks:behind,maxAngStepDeg:Math.max(0,...ang),screenSpeedPx:pv,firstMoveTick:first,v1_over_vmax:+(pv[first<0?0:first]/max).toFixed(2),peakTick:pv.indexOf(max),peakPx:+max.toFixed(1),
  settleTicks:settle,settleSec:+(settle*DT).toFixed(2),camStep:cv,fovStep:fov,fovMaxJumpPerTick:Math.max(0,...fov.map(Math.abs)),
  viewOffsetMaxJumpPx:Math.max(0,...off),angStepDeg:ang,jerks,angJerks,angV1_over_vmax:+((ang[0]||0)/amax).toFixed(2),obstructedTicks:samples.filter(s=>s.state&&s.state.unobstructed===false).length,
  minCamToCenterM:cam.length?+Math.min(...cam.map(c=>len(sub(c.p,[0,.85,.05])))).toFixed(3):null,labelHiddenToggles:toggles,labelIssues:[...new Set(issues)],
  labelFontPx:[...new Set(last.ann.map(l=>l.fs))],mad:mads,madSpikes:mads.map((v,i)=>({i,v})).filter((x,i,a)=>i>0&&x.v>2.5*Math.max(1,(a[i-1].v+(a[i+1]?.v??a[i-1].v))/2)&&x.v>6)}
}
const report={path,date:new Date().toISOString(),dt:DT,note:'Числа — метрики движения (px экрана, градусы, м). Визуальная оценка — по PNG отдельно.',runs:{}}
await fs.mkdir(OUT,{recursive:true})
for(const [sz,w,h] of sizes)for(const [q,qn] of presets){
 const p=await openPage(path,w,h);const key=sz+'-'+qn,dir=OUT+'/'+key;await fs.mkdir(dir,{recursive:true})
 try{
  await p.ready()
  await p.eval(q=>{__app.quality(q);__app.film();__app.jump('garage')},q)
  await p.eval('('+probe+')()')
  await tickSample(p,40)
  const run=report.runs[key]={canvas:null,seq:{}}
  const record=async(name,act,ticks=TICKS,mouse=null)=>{
   const files=[],samples=[],mads=[];let prev=null
   const push=async(i)=>{const s=await p.eval(()=>__mc.sample());s.vw=w;s.vh=h;samples.push(s)
    if(i%SHOT_EVERY===0||i===ticks){const f=dir+'/'+name+'-'+String(i).padStart(2,'0')+'.png';await p.shot(f);files.push({file:f,tag:key+' '+name+' t'+i+(s.cam?' fov'+s.cam.fov.toFixed(1):'')})
     const g=await gray(f);if(prev){let d=0;for(let k=0;k<g.length;k++)d+=Math.abs(g[k]-prev[k]);mads.push(+(d/g.length).toFixed(2))}else mads.push(0);prev=g}}
   await push(0);await act()
   for(let i=1;i<=ticks;i++){if(mouse)await mouse(i);await p.eval(()=>__app.step(1/30));await push(i)}
   const a=analyze(samples,mads);a.stepIds=[samples[0].state.step,samples.at(-1).state.step];a.worlds=[samples[0].world,samples.at(-1).world]
   a.camStart=samples[0].cam;a.camEnd=samples.at(-1).cam;run.seq[name]=a
   await sheet(files.filter((f,i)=>i<12||i===files.length-1).slice(-12),dir+'/'+name+'-sheet.png')
   console.log(key,name,a.stepIds.join('→'),'пик',a.peakPx+'px@'+a.peakTick,'v1/vmax',a.v1_over_vmax,'успок.',a.settleSec+'с','fovΔ',a.fovMaxJumpPerTick,'offsetΔ',a.viewOffsetMaxJumpPx,'угол/тик',a.maxAngStepDeg+'°','v1/vmax угл',a.angV1_over_vmax,'заслон',a.obstructedTicks,'мерц.',a.labelHiddenToggles,a.labelIssues.join('; '))
   return a
  }
  const sp=()=>p.eval(()=>__app.space()),bk=()=>p.eval(()=>__app.back())
  await record('show-hold',async()=>{},30)          // покой: дрожание / дрейф
  await record('show-parts',sp)
  await record('parts-detail',sp)
  await record('detail-hold',async()=>{},30)
  await record('detail-parts',bk)
  await record('parts-show',bk)
  // вращение мышью: 16 тиков тянем вправо, отпускаем, смотрим отклик и инерцию
  const box={x:w*.6,y:h*.45};let mx=box.x
  await record('show-drag',async()=>{await p.page.mouse.move(mx,box.y);await p.page.mouse.down()},40,async i=>{if(i<=16){mx-=14;await p.page.mouse.move(mx,box.y)}if(i===17)await p.page.mouse.up()})
  // вверх до упора и чуть вниз: есть ли «мёртвая зона» у наклона
  let my=box.y
  await record('show-tilt',async()=>{await p.page.mouse.move(box.x,my);await p.page.mouse.down()},44,async i=>{if(i<=20){my+=20;await p.page.mouse.move(box.x,my)}else if(i<=28){my-=10;await p.page.mouse.move(box.x,my)}if(i===29)await p.page.mouse.up()})
  // повернули на ~180° и жмём пробел: reset() разворачивает камеру обратно — сквозь модель?
  await p.eval(()=>{__app.jump('garage');__app.orbit(Math.PI,0)});await tickSample(p,40)
  await record('turned-parts',sp)
  await p.eval(()=>{__app.orbit(Math.PI*.9,.4)});await tickSample(p,40)
  await record('turned-detail',sp)
  await record('detail-steppe',sp,36)
  run.canvas=(await p.eval(()=>__mc.sample())).canvas
  // резкость крупного плана болта (метрика по пикселям)
  await p.eval(()=>{__app.jump('detail')});await tickSample(p,60)
  const f=dir+'/detail-still.png';await p.shot(f);run.detailSharpness=await sharpness(f)
  await p.eval(()=>{__app.jump('parts')});await tickSample(p,60)
  const g=dir+'/parts-still.png';await p.shot(g);run.partsSharpness=await sharpness(g)
  run.errors=p.errors.slice(0,5)
 }finally{await p.close()}
}
await fs.mkdir(REPORT.slice(0,REPORT.lastIndexOf('/')),{recursive:true})
await fs.writeFile(REPORT,JSON.stringify(report,null,1))
console.log('отчёт',REPORT,'кадры',OUT)
