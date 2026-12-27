import * as T from 'three'
import './style.css'
import './core/layout.css'
import {practice} from './core/practice.js'
import {CHAPTERS} from './core/facts.js'
import {$,rich,tip,save,act,addStamp,stampHTML,dictHTML,errorsHTML,sourcesHTML,mapHTML,actHTML,sheetHTML,cardsHTML,cheatHTML} from './core/ui.js'
import {openBook,turnBook,bookState,summaryHTML} from './core/book.js'
import {PAGE_OF,pageOf} from './core/pages.js'
import {audio} from './core/audio.js'
import {filmPass} from './core/fx.js'
import {loadPack} from './pack.js'
import {disposeTree} from './core/kit.js'
import {DETAIL} from './machines/kzscout.js'
import {BEATS,WORLDS} from './chapters/index.js'

const body=document.body,canvas=$('#world'),dialog=$('dialog'),params=new URLSearchParams(location.search),manual=params.has('manual')
// Слабые видеокарты (встроенные Intel/Mali/Adreno, телефоны): без MSAA, сразу «Слабое», не больше 30 кадров/с на телефоне
const gpuName=(()=>{try{const g=document.createElement('canvas').getContext('webgl2')||document.createElement('canvas').getContext('webgl');const e=g&&g.getExtension('WEBGL_debug_renderer_info');return String(e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):g?.getParameter(g.RENDERER)||'')}catch{return ''}})()
const phone=/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)||matchMedia('(pointer:coarse)').matches
const weakGPU=phone||/Intel|UHD|HD Graphics|Iris|Mali|Adreno|PowerVR|Apple GPU|SwiftShader|llvmpipe|Microsoft Basic/i.test(gpuName)||(navigator.hardwareConcurrency||8)<=4||(navigator.deviceMemory||8)<=4
const renderer=new T.WebGLRenderer({canvas,antialias:!weakGPU,powerPreference:'high-performance'})
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.info.autoReset=false
const fx=filmPass(renderer),QN=['Слабое','Среднее','Высокое']
const KEYS={KeyK:['Карта','K (Л)'],KeyU:['Учебник','U (Г)'],KeyI:['Техпаспорт','I (Ш)'],KeyG:['Полигон','G (П)'],KeyT:['Заметки','T (Е)'],KeyS:['Звук','S (Ы)'],KeyF:['Весь экран','F (А)']}
const MAIN=BEATS.filter(b=>!b.branch),byId=id=>BEATS.findIndex(b=>b.id===id)
let index=0,time=0,age=0,q=1,scale=1,movie=false,free=false,project=false,trans=null,layer='',lastKey=-1e5,returnTo=null,answered=null,sampled=false,chosen=false
let creditSeen=new Set(),labels=[],logTimer,toastTimer,plotClock=0,spent=false,idle=0
const live={},building={},seen=new Set(),held=new Set(),stick={x:0,y:0},info={fps:0,initial:0,draws:0,triangles:0,dpr:1}
const bare=s=>String(s).replace(/\s*\[(?:уч\.|доп\.)[^\]]*\]/g,'')
const beat=()=>BEATS[index],world=()=>live[beat().world],narrow=()=>innerWidth<innerHeight,chapter=()=>CHAPTERS[beat().ch]

// ---------- миры: в памяти текущий и соседние ----------
const packs={},files=id=>packs[id]??=loadPack(id)
const breathe=()=>new Promise(r=>setTimeout(r))
function ensure(id){
 if(live[id])return Promise.resolve(live[id])
 return building[id]??=(async()=>{
  const m=await WORLDS[id]({renderer,files,breathe,api,quality:()=>q})
  m.quality?.(q);m.camera.aspect=innerWidth/innerHeight;m.camera.updateProjectionMatrix()
  const first=BEATS.find(b=>b.world===id);m.enter(first.id,{instant:true,dir:1});m.update(0,.016,context(first))
  await renderer.compileAsync(m.scene,m.camera).catch(()=>{})
  live[id]=m;delete building[id];return m
 })().catch(e=>{delete building[id];throw e})
}
const order=[...new Set(MAIN.map(b=>b.world))]
const nextWorld=()=>{const i=order.indexOf(beat().world);return i>=0?order[i+1]:null}
function prune(){
 const now=beat().world,i=order.indexOf(now),keep=new Set([now,returnTo&&BEATS[byId(returnTo)]?.world,trans&&BEATS[trans.target].world,order[i+1],...(narrow()?[]:[order[i-1]])])
 for(const id of Object.keys(live))if(!keep.has(id)){live[id].dispose?.();disposeTree(live[id].scene);delete live[id];renderer.renderLists.dispose()}
}

// ---------- API для глав ----------
const api={
 log(text){const el=$('#log');el.innerHTML='<span>'+text+'</span>';el.hidden=false;clearTimeout(logTimer);logTimer=setTimeout(()=>el.hidden=true,2600)},
 toast(text){const el=$('#toast');clearTimeout(toastTimer);el.textContent=text;el.hidden=false;toastTimer=setTimeout(()=>el.hidden=true,2200)},
 sfx:name=>audio.sfx(name),next:()=>advance(1),go:id=>navigate(byId(id)),
 refresh(){if(!world())return;paintControls();paintHint();relabel();paintNums();paintWho();layout()},
 text(html){$('#copy').innerHTML=rich(bare(html));layout()},
 verdict(ok,html){const el=$('#verdict');el.hidden=!html;if(html)el.innerHTML='<strong class="'+(ok?'ok':'bad')+'">'+(ok?'ПРИНЯТО':'НЕ ТАК')+'</strong> '+rich(html);layout();audio.sfx(ok?'ok':'bad')},
 hud(o){$('#tele').innerHTML=Object.entries(o).map(([k,v])=>'<div><small>'+k+'</small>'+v+'</div>').join('');if(o['КУРС']!=null)$('#course i').style.left=((parseFloat(o['КУРС'])%360+360)%360)/3.6+'%'},
 goal(html){$('#goal').innerHTML=rich(html||'')},
 record(key,value,better='min'){const old=save('rec.'+key),win=old==null||(better==='min'?value<old:value>old);if(win)save('rec.'+key,value);return {best:win?value:old,win}},
 stamp(n){[].concat(n).forEach(addStamp);showStamp(n)},
 hintNow:paintHint,open:(type,html)=>popup(type,html),
 get project(){return project},get free(){return free},get narrow(){return narrow()},get quality(){return q}
}

// ---------- отрисовка интерфейса ----------
const kbd=k=>'<kbd>'+k+'</kbd>'
$('#nav').innerHTML=Object.entries(KEYS).map(([k,[n,l]])=>'<button data-key="'+k+'"><span>'+n+'</span>'+kbd(l)+'</button>').join('')
function paintHint(){
 const b=beat(),h=world()?.hint?.(b.id)||(b.quiz&&answered!==b.quiz.right?'Показать ответ':b.hint||'Дальше'),el=$('#next span')
 if(el.textContent!==h)el.textContent=h
}
const fmt=(c,v)=>(+v).toFixed(c.digits??((c.step||1)<.1?2:(c.step||1)<1?1:0)).replace('.',',')+(c.unit?' '+c.unit:'')
function paintControls(){
 const b=beat(),list=(free?world().freeControls?.(b.id):world().controls?.(b.id)||b.controls)||[]
 $('#controls').innerHTML=list.map(c=>c.type==='range'?'<label class="range"><span>'+c.label+' <output>'+fmt(c,c.value)+'</output></span><input type="range" data-control="'+c.id+'" min="'+c.min+'" max="'+c.max+'" step="'+(c.step||1)+'" value="'+c.value+'"></label>'
  :c.type==='choice'?'<div class="seg" role="group" aria-label="'+(c.label||'')+'">'+(c.label?'<small>'+c.label+'</small>':'')+c.options.map(o=>'<button data-control="'+c.id+'" data-value="'+o.v+'" class="'+(String(o.v)===String(c.value)?'active':'')+'">'+o.label+'</button>').join('')+'</div>'
  :'<button data-control="'+c.id+'"'+(c.type==='toggle'?' data-value="'+(c.value?'':'1')+'"':'')+(c.disabled?' disabled':'')+' class="'+(c.kind||'')+(c.value?' active':'')+'">'+c.label+'</button>').join('')
 $('#controls')._list=list;layout()
}
function paintNums(){const b=beat(),n=world()?.nums?.(b.id)||b.nums||[];$('#nums').innerHTML=free?'':n.map(x=>'<div><b>'+x.v+'</b><i>'+(x.u||'')+'</i> '+rich(x.src||'')+'<small>'+(x.l||'')+'</small></div>').join('')}
const WHO={human:'ЧЕЛОВЕК',robot:'МАШИНА',none:'НИКТО',both:'ЧЕЛОВЕК + МАШИНА'}
function paintWho(){
 const b=beat(),w=world()?.who?.(b.id)??b.who,f=world()?.funcs?.(b.id)??b.funcs
 $('#who').hidden=!w;if(w)$('#who').innerHTML='Кто управляет <b class="'+w+'">'+WHO[w]+'</b>'
 $('#funcs').hidden=!f||free
 if(f)$('#funcs').innerHTML=['Движение','Навигация','Поиск','Распознавание','Огонь'].map((n,i)=>'<span class="'+({h:'human',r:'robot',b:'both'}[f[i]]||'none')+'">'+n+'</span>').join('')
}
function paintTabs(){
 const b=beat(),list=[];for(const x of BEATS)if(x.ch===b.ch&&(x.branch||'')===(b.branch||'')&&x.tab&&!list.some(y=>y.tab===x.tab))list.push(x)
 let cur='';for(const x of BEATS){if(x.ch===b.ch&&(x.branch||'')===(b.branch||'')&&x.tab)cur=x.tab;if(x===b)break}
 $('#tabs').hidden=list.length<2||free;$('#tabs').innerHTML=list.map(x=>'<button data-id="'+x.id+'" class="'+(x.tab===cur?'active':'')+'">'+x.tab+'</button>').join('')
}
function showStamp(n){$('#stampbox').innerHTML=[].concat(n).map(k=>stampHTML(k)).join('');audio.sfx('stamp')}
function paint(){
 const b=beat(),c=chapter();body.dataset.stage=b.id;body.dataset.world=b.world;body.dataset.plot=b.plot||'';body.classList.toggle('wide',!!b.wide)
 seen.add(b.ch);answered=null
 const row=BEATS.filter(x=>x.ch===b.ch&&(x.branch||'')===(b.branch||'')),pg=PAGE_OF[b.id]
 $('#location').innerHTML='КАМ '+(b.ch+1)+' <span>'+c.place+'</span><i> / '+(free?'Полигон':'шаг '+(row.indexOf(b)+1)+' из '+row.length)+'</i>'
 $('#eyebrow').innerHTML='<span>'+(b.tag||(b.ch?'Глава '+b.ch+' · '+c.title:'Раздел 7 · НВТП · 10 класс'))+'</span>'+(pg?'<button class="page" data-book="'+pg.n+'" aria-label="Разбор: страница '+pg.label+'">§ '+pageOf(pg.n).par+' · стр. '+pg.label+'</button>':'')
 $('h1').innerHTML=b.title;$('#copy').innerHTML=rich(bare(b.text||''));$('#verdict').hidden=true
 $('#options').innerHTML=b.quiz?b.quiz.options.map((o,i)=>'<button data-option="'+i+'">'+kbd('ABCD'[i]+' '+(i+1))+'<span>'+o+'</span></button>').join('')
  :b.links?b.links.map(l=>'<button'+(l.id?' data-id="'+l.id+'"':'')+(l.key?' data-key="'+l.key+'"':'')+(l.open?' data-open="'+l.open+'"':'')+(l.book?' data-book="'+l.book+'"':'')+'><span>'+l.label+'</span></button>').join(''):''
 $('#credit').hidden=!b.credit||free||creditSeen.has(b.world);if(b.credit)creditSeen.add(b.world)
 $('.legend').innerHTML=b.cover?'<i></i> Ты — оператор <i></i> Робот — машина':'<i></i> ты <i></i> робот'
 $('#stampbox').innerHTML=''
 if(b.seal&&!free){$('#stampbox').innerHTML='<div class="stamp seal"><header><span>Вывод раздела</span></header><h3>'+b.seal.title+'</h3><ul>'+b.seal.list.map(x=>'<li>'+x+'</li>').join('')+'</ul><p>'+rich(b.seal.note)+'</p><strong>Принято</strong></div>';audio.sfx('stamp')}
 if(b.stamp&&!free){[].concat(b.stamp).forEach(addStamp);showStamp(b.stamp)}
 if(b.log&&!trans)api.log(b.log)
 const plot=b.plot&&(!free||world()?.freePlot)
 $('#plot').hidden=!plot;$('#plot').className='frame '+(b.plot||'');$('#plot header').hidden=!b.plotTitle
 if(b.plotTitle){$('#plot b').textContent=b.plotTitle;$('#plot span').textContent=b.plotNote||''}
 $('#stick').hidden=!(free||b.stick);$('#hud').hidden=!free
 audio.mood(b.sound||'wind');paintTabs();paintWho();paintControls();paintNums();paintHint();relabel()
}
// Титр не должен наезжать на соседей: меряем его и отдаём размеры выноскам
let capRect={top:0,right:0,left:0},plotRect=null,fixed=[],logRect=null
const boxOf=el=>{const r=el.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}}
// Сообщение робота встаёт под вкладки. На телефоне уступает место схеме и штампу
function placeLog(){
 const el=$('#log');logRect=null;if(el.hidden)return
 const port=narrow(),tabs=$('#tabs').getBoundingClientRect(),panel=parseFloat(getComputedStyle(body).getPropertyValue('--panel-start'))||0,h=el.offsetHeight
 let top=port?panel:Math.max(innerHeight*.155,tabs.height?tabs.bottom+8:0),show=true
 if(port&&!trans)for(const o of [$('#plot'),$('#stampbox')]){const r=o.getBoundingClientRect();if(!o.hidden&&r.height>9&&r.top<top+h+6)top=Math.max(top,r.bottom+8)}
 if(port&&!trans&&top+h>capRect.top-8)show=false
 el.style.top=Math.round(top)+'px';el.style.visibility=show?'':'hidden';if(show)logRect=boxOf(el)
}
function layout(){
 const r=$('#caption').getBoundingClientRect();if(r.width)capRect=r
 body.style.setProperty('--cap',Math.round(innerHeight-capRect.top)+'px')
 const top=Math.ceil(Math.max($('#status').getBoundingClientRect().bottom,$('#tabs').getBoundingClientRect().bottom,$('#location').getBoundingClientRect().bottom))+6
 body.style.setProperty('--status-end',top+'px')
 body.style.setProperty('--panel-start',top+$('#funcs').offsetHeight+6+'px')
 const p=$('#plot');plotRect=p.hidden?null:p.getBoundingClientRect()
 fixed=[$('#who'),$('#funcs')].filter(e=>!e.hidden&&e.offsetWidth).map(boxOf);placeLog()
}
// ---------- выноски ----------
function relabel(){
 labels=[];$('#annotations').replaceChildren()
 const m=world();if(!m||free&&!m.freeLabels)return
 ;(m.labels?.(beat().id)||[]).slice(0,narrow()?3:5).forEach((l,i)=>{
  const el=document.createElement('div');el.className=l.c||'';el.innerHTML='<svg><path/></svg><div class="point">'+(l.n??i+1)+'</div><div class="label">'+l.title+(l.text?'<small>'+l.text+'</small>':'')+'</div>'
  $('#annotations').append(el);labels.push({...l,el,side:0,y:0})
 })
}
const v3=new T.Vector3()
function projectLabels(){
 if(!labels.length)return
 const w=innerWidth,h=innerHeight,cam=world().camera,port=narrow(),shown=[],edge=plotRect&&!port&&plotRect.left>w*.4?plotRect.left-10:w-14,floorY=port?Math.min(h*.5,capRect.top-12):h*.8
 for(const l of labels){
  if(typeof l.pos==='function')v3.copy(l.pos());else if(l.pos?.isVector3)v3.copy(l.pos);else if(Array.isArray(l.pos))v3.fromArray(l.pos)
  else if(l.node){l.node.updateWorldMatrix(true,false);v3.fromArray(l.offset||[0,0,0]).applyMatrix4(l.node.matrixWorld)}
  v3.project(cam);l.x=(v3.x+1)*w*.5;l.py=(1-v3.y)*h*.5
  const inCap=l.x<capRect.right+6&&l.py>capRect.top-6
  l.el.hidden=v3.z>1||l.x<10||l.x>edge||l.py<h*.1||l.py>h*.9||(port?l.py>capRect.top-8||plotRect&&l.x>plotRect.left&&l.x<plotRect.right&&l.py>plotRect.top&&l.py<plotRect.bottom:inCap)
  if(!l.el.hidden)shown.push(l)
 }
 if(!shown.length)return
 if(shown.some(l=>!l.side)){
  const s=[...shown].sort((a,b)=>a.x-b.x),half=Math.ceil(s.length/2);s.forEach((l,i)=>l.side=i<half&&s.length>1?-1:1)
  if(s.length===1)s[0].side=s[0].prefer||(s[0].x>w*.55?-1:1)
 }
 const placed=logRect?[...fixed,logRect]:[...fixed]
 for(const s of [-1,1]){
  const col=shown.filter(l=>l.side===s).sort((a,b)=>a.py-b.py);if(!col.length)continue
  const top=h*(port?.15:.17),lim=s<0&&!port?Math.min(floorY,capRect.top-14):floorY
  let y=top
  for(const l of col){l.lh=l.el.children[2].offsetHeight;l.ty=Math.max(y,Math.min(l.py-l.lh*.5-(port?40:h*.05),lim-l.lh));y=l.ty+l.lh+8}
  const over=y-8-lim;if(over>0)for(const l of col)l.ty=Math.max(top*.9,l.ty-over)
  const xmin=Math.min(...col.map(l=>l.x)),xmax=Math.max(...col.map(l=>l.x)),gap=port?16:w*.055;let end=-1e3
  for(const l of col){
   const [svg,point,label]=l.el.children,lw=label.offsetWidth
   let X=s<0?Math.max(12,Math.min(xmin-gap-lw,edge-lw)):Math.min(edge-lw,Math.max(xmax+gap,12))
   // Телефон: выноска уступает место схеме. Везде: левый и правый столбцы не накладываются
   if(port&&plotRect&&l.ty<plotRect.bottom+6&&l.ty+l.lh>plotRect.top-6&&X+lw>plotRect.left-6){if(plotRect.left-lw-8>=8)X=plotRect.left-lw-8;else l.ty=plotRect.bottom+8}
   for(let n=0;n<2;n++)for(const r of placed)if(X<r.x+r.w+6&&X+lw>r.x-6&&l.ty<r.y+r.h+6&&l.ty+l.lh>r.y-6)l.ty=r.y+r.h+8
   placed.push({x:X,y:l.ty,w:lw,h:l.lh})
   let Y=l.y&&Math.abs(l.ty-l.y)<h*.05?l.y+(l.ty-l.y)*.2:l.ty
   if(port&&plotRect&&X+lw>plotRect.left-4&&X<plotRect.right+4&&Y<plotRect.bottom+4&&Y+l.lh>plotRect.top-4)Y=l.ty
   // Пока подписи плавно разъезжаются, нижняя не заходит на верхнюю
   if(Y<end+4)Y=end+4
   end=Y+l.lh;l.y=Y;point.style.left=l.x+'px';point.style.top=l.py+'px';label.style.left=X+'px';label.style.top=Y+'px'
   const tx=s<0?X+lw:X,ty=Y+l.lh/2,ex=tx-s*Math.min(18,Math.abs(tx-l.x)*.5);svg.firstChild.setAttribute('d','M'+l.x+' '+l.py+'L'+ex+' '+ty+'L'+tx+' '+ty)
  }
 }
}
// ---------- шаги ----------
function resetStick(){held.clear();stick.x=stick.y=0;$('#stick').removeAttribute('style')}
function set(i,instant=false,dir=1){
 index=i;age=0;idle=0;spent=false;resetStick();$('#log').hidden=true
 world().enter(beat().id,{instant,dir});paint();if(instant)frame(0)
 prune()
}
function navigate(target,dir=1){
 if(trans||target<0||target===index)return
 const a=beat(),b=BEATS[target]
 if(b.branch&&!a.branch)returnTo=a.id
 audio.sfx('tap');$('#tip').hidden=true
 if(a.world===b.world&&!b.cut){set(target,dir<0,dir);return}
 trans={target,dir,age:0,phase:0,wait:0,kind:b.trans||'channel',from:a.ch+1,to:b.ch+1}
 ensure(b.world).catch(fail);audio.sfx('radio')
}
function neighbour(d){
 const b=beat(),list=b.branch?BEATS.filter(x=>x.branch===b.branch):MAIN,i=list.indexOf(b)+d
 if(b.branch&&(i<0||i>=list.length))return byId(returnTo||'cover')
 return BEATS.indexOf(list[Math.max(0,Math.min(list.length-1,i))])
}
function answer(i,automatic=false){
 const b=beat();if(!b.quiz||answered===b.quiz.right)return
 const ok=i===b.quiz.right;answered=i
 document.querySelectorAll('[data-option]').forEach((el,j)=>{if(j===i)el.classList.add(ok?'right':'wrong')})
 api.verdict(ok,ok?b.quiz.why:(b.quiz.wrong?.[i]||'Подумай ещё. '+(b.quiz.clue||'')))
 world().answer?.(b.id,i,ok,automatic);paintHint()
}
function advance(d){
 if(free||trans)return
 const b=beat()
 if(d>0){
  if(b.quiz&&answered!==b.quiz.right){answer(b.quiz.right,true);return}
  if(world().space?.(b.id)){audio.sfx('tap');api.refresh();return}
 }
 navigate(neighbour(d),d)
}
async function jump(id){
 const i=BEATS.findIndex(b=>b.id===id||b.world===id||'ch'+b.ch===id&&!b.branch);if(i<0)throw Error('Нет шага '+id)
 if(dialog.open)dialog.close();trans=null;if(free)toggleFree(false)
 if(BEATS[i].branch&&!beat().branch)returnTo=beat().id
 await ensure(BEATS[i].world);set(i,true)
}
function toggleFree(on){
 if(on&&!world().free?.(beat().id)){api.toast('На этом экране управление уже в кадре');return}
 free=on;body.classList.toggle('free',on);resetStick();$('#tele').innerHTML='';api.goal(on?world().goalText?.(beat().id)||'':'')
 world().setFree?.(on,beat().id);if(!on)world().enter(beat().id,{instant:true,dir:1});paint()
}
// ---------- кадр ----------
function input(){
 const k=(...c)=>+c.some(x=>held.has(x)),c=T.MathUtils.clamp
 return {x:c(k('KeyD','ArrowRight')-k('KeyA','ArrowLeft')+stick.x,-1,1),y:c(k('KeyW','ArrowUp')-k('KeyS','ArrowDown')-stick.y,-1,1),fire:k('Space'),up:k('KeyR'),down:k('KeyC')}
}
function context(b=beat()){return {id:b.id,age,q,free,project,narrow:narrow(),input:free||b.stick?input():{x:0,y:0,fire:0,up:0,down:0}}}
function frame(dt){
 time+=dt;age+=dt;let amount=0,kind='channel'
 if(trans){
  const t=trans,D=.42,el=$('#log');t.age+=dt;kind=t.kind
  if(t.phase===0){
   amount=Math.min(1,t.age/D);t.wait+=t.age>D?dt:0
   if(t.age>=D&&live[BEATS[t.target].world]){t.phase=1;t.age=0;amount=1;set(t.target,true,t.dir)}
  }else{amount=1-t.age/D;if(t.age>=D)trans=null}
  if(trans){clearTimeout(logTimer);el.hidden=false;el.innerHTML='<span>'+(t.wait>.4?'ЗАГРУЗКА ТЕЛЕМЕТРИИ':t.from===t.to?'СМЕНА КАДРА':'КАМ '+t.from+' → КАМ '+t.to)+'</span>'}
  else{el.hidden=true;if(beat().log)api.log(beat().log)}
 }
 const m=world(),b=beat()
 m.update(time,dt,context(b))
 fx.render(m,{time,bright:project,amount:Math.max(0,amount),kind,skip:b.plot==='full'&&!free})
 if(b.plot&&!$('#plot').hidden&&(!dt||(plotClock+=dt)>=1/40)){plotClock=0;drawPlot(m,b)}
 if(!$('#log').hidden||logRect)placeLog()
 projectLabels()
 const {calls,triangles}=renderer.info.render;Object.assign(info,{draws:calls,triangles,textures:renderer.info.memory.textures,geometries:renderer.info.memory.geometries})
 if(!movie&&!trans){idle+=dt;if(idle>2.2&&!spent){spent=true;const n=nextWorld();if(n&&!live[n]&&b!==MAIN.find(x=>x.world===b.world))ensure(n).catch(()=>{})}}
}
const palette=()=>project?{bg:'#f2f3f0',fg:'#15171a',dim:'#5b646c',line:'#15171a40',a:'#d65a00',b:'#0c8f7c',ok:'#1f8a3b',bad:'#c62020',warn:'#8a6a00',wall:'#9ba3a8',k:1.5}:{bg:'#121417',fg:'#e9ecef',dim:'#9aa3ad',line:'#e6eaee30',a:'#ff7a1a',b:'#3ee6c8',ok:'#7bd88f',bad:'#ff4d4d',warn:'#e6c14a',wall:'#59636b',k:1}
function drawPlot(m,b){
 const cv=$('#plot canvas'),w0=cv.clientWidth,h0=cv.clientHeight,d=Math.min(devicePixelRatio,q?1.5:1),w=Math.round(w0*d),h=Math.round(h0*d)
 if(!w||!h)return
 if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
 const g=cv.getContext('2d');g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w0,h0);g.globalAlpha=1;g.setLineDash([]);g.textAlign='left';g.textBaseline='alphabetic';g.font='12px "IBM Plex Mono",monospace';g.lineCap=g.lineJoin='round'
 m.plot?.(g,w0,h0,b.id,time,palette())
}
function resize(){
 const w=innerWidth,h=innerHeight,dpr=Math.min([weakGPU?1:1.25,1.6,2][q],devicePixelRatio,Math.sqrt([weakGPU?8e5:1.2e6,2.1e6,3.6e6][q]/w/h))*scale
 info.dpr=dpr;renderer.setSize(Math.floor(w*dpr),Math.floor(h*dpr),false)
 for(const m of Object.values(live)){m.camera.aspect=w/h;m.camera.updateProjectionMatrix()}
 layout();labels.forEach(l=>{l.side=0;l.y=0})
}
function quality(n,store=false){
 q=T.MathUtils.clamp(+n||0,0,2);scale=1;DETAIL.value=q?1:.6;for(const m of Object.values(live))m.quality?.(q);resize()
 $('#quality').innerHTML='<span>'+QN[q]+'</span> '+kbd('Q (Й)');$('#quality').setAttribute('aria-label','Качество · '+QN[q])
 if(store){chosen=true;save('quality',q)}
}
// ---------- слои ----------
function popup(type,extra){
 if(dialog.open){dialog.close();if(layer===type)return}
 layer=type;const b=beat(),c=chapter();dialog.className='frame '+({KeyI:'side',KeyT:'side',KeyK:'wide',act:'wide',sheet:'wide paper',cards:'wide paper',cheat:'wide paper',summary:'wide paper',book:'wide pages'}[type]||'')
 const notes=()=>'<h2>Заметки учителя</h2><p class="step">'+b.title.replace(/<[^>]+>/g,' ')+'</p>'+(b.say?'<h3>Что сказать</h3><p>'+rich(b.say)+'</p>':'')+(b.ask?'<h3>Вопрос классу</h3><p>'+rich(b.ask)+'</p><details><summary>Ответ</summary><p>'+rich(b.answer||'')+'</p></details>':'')+(b.extra?'<h3>Дополнительно</h3><p>'+rich(b.extra)+'</p>':'')+(b.err?'<h3>Ошибка учебника</h3><p>'+rich(b.err)+'</p>':'')+'<details><summary>Все поправки к учебнику</summary>'+errorsHTML()+'</details>'
 const pass=()=>'<h2>Техпаспорт</h2>'+rich(world().passport?.(b.id)||b.passport||BEATS.find(x=>x.ch===b.ch&&(x.branch||'')===(b.branch||'')&&x.passport)?.passport||'')+(world().passportControls?'<div id="extra"></div>':'')+'<h3>Словарь</h3>'+dictHTML(c.par)+'<details><summary>Поправки к учебнику</summary>'+errorsHTML()+'</details><details><summary>Источники и лицензии</summary>'+sourcesHTML()+'<pre id="license"></pre></details>'
 const html={book:()=>'',summary:summaryHTML,practice:()=>'',corrections:()=>'<h2>Десять поправок</h2>'+errorsHTML(),KeyK:()=>mapHTML(b.ch,seen),KeyI:pass,KeyT:notes,act:actHTML,sheet:sheetHTML,cards:cardsHTML,cheat:cheatHTML,dict:()=>'<h2>Словарь</h2>'+dictHTML(),sources:()=>'<h2>Источники</h2>'+sourcesHTML()+'<pre id="license"></pre>',
  project:()=>'<h2>Показ на проекторе?</h2><p>Светлее, крупнее, толще линии. Переключить можно в любой момент.</p><button data-key="KeyP">Да '+kbd('P (З)')+'</button><button data-key="Escape">Обычный экран</button>',html:()=>rich(extra)}[type]
 $('article').innerHTML=html();if(type==='practice')practice($('article'));if(type==='book')openBook($('article'),extra);const l=$('#license');if(l)l.textContent=$('#notices')?.textContent||''
 if(type==='KeyI')world().passportControls?.($('#extra'))
 dialog.showModal();dialog.scrollTop=0
 if(type==='KeyK')$('.pin.now')?.focus()
}
function print(kind){body.dataset.print=kind;addEventListener('afterprint',()=>delete body.dataset.print,{once:true});window.print()}
function action(k){
 $('#tip').hidden=true
 if(body.classList.contains('black')){body.classList.remove('black');return}
 if(k==='Escape'){if(dialog.open)dialog.close();else if(free)toggleFree(false);return}
 if(dialog.open&&layer==='KeyK'&&k.startsWith('Arrow')){const p=[...document.querySelectorAll('.pin')],i=p.indexOf(document.activeElement);p[(i+(k==='ArrowRight'||k==='ArrowDown'?1:-1)+p.length)%p.length].focus();return}
 if(dialog.open&&layer==='book'){
  const el=document.activeElement,d=['Space','PageDown','ArrowRight'].includes(k)?1:['ArrowLeft','PageUp','Backspace'].includes(k)?-1:k==='Enter'&&(!el||el.id==='close'||!dialog.contains(el)||el===dialog)?1:0
  if(d){if(!turnBook($('article'),d))dialog.close();return}
 }
 if(dialog.open&&['Enter','Space'].includes(k)){const el=document.activeElement;if(layer==='project')dialog.close();else if(el&&dialog.contains(el))el.click();return}
 if(k==='Period'||k==='KeyB'){if(dialog.open)dialog.close();body.classList.add('black');return}
 if(['Tab','KeyK','KeyI','KeyT'].includes(k)){popup(k==='Tab'?'KeyK':k);return}
 if(k==='KeyU'){popup('book',PAGE_OF[beat().id]?.n||'p'+chapter().par);return}
 if(k==='KeyP'){if(dialog.open)dialog.close();project=!project;body.classList.toggle('project',project);resize();return}
 if(dialog.open)return
 const drive=free||beat().stick
 if(drive&&['KeyW','KeyA','KeyS','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(k)||free&&['Space','KeyR','KeyC'].includes(k)){world().press?.(k,beat().id);return}
 if(/^(Digit|Numpad)[1-4]$/.test(k)){const i=+k.at(-1)-1;if(beat().quiz){if(i<beat().quiz.options.length)answer(i)}else world().digit?.(i,beat().id);return}
 if(k==='KeyQ'){quality((q+1)%3,true);return}
 if(k==='KeyS'){const on=audio.toggle();$('[data-key=KeyS]').classList.toggle('active',on);api.toast(on?'Звук включён':'Звук выключен');return}
 if(k==='KeyF'){(document.fullscreenElement?document.exitFullscreen():body.requestFullscreen()).catch(()=>api.toast('Полный экран недоступен'));return}
 if(k==='KeyG'){toggleFree(!free);return}
 if(k==='Home'){if(free)toggleFree(false);navigate(byId('cover'));return}
 if(free)return
 const d=['Space','Enter','PageDown','ArrowRight'].includes(k)?1:['ArrowLeft','PageUp','Backspace'].includes(k)?-1:0
 if(d&&performance.now()-lastKey>320){lastKey=performance.now();advance(d)}
}
function bind(){
 addEventListener('resize',resize)
 addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey)return
  if(e.target.matches?.('input,select')&&!['Escape','PageDown','PageUp'].includes(e.code))return
  e.preventDefault();held.add(e.code);if(!e.repeat)action(e.code)
 })
 addEventListener('keyup',e=>held.delete(e.code));addEventListener('blur',()=>held.clear())
 const control=(el,v)=>world().control?.(el.dataset.control,v,beat().id)
 body.addEventListener('click',e=>{
  const el=e.target.closest('button');if(!el){if(!e.target.closest('#tip'))$('#tip').hidden=true;return}
  const d=el.dataset
  if(d.term||d.src){tip(el);return}
  $('#tip').hidden=true
  if(d.control){audio.sfx('relay');control(el,d.value??true)}
  else if(d.option!==undefined)answer(+d.option)
  else if(d.book){if(dialog.open&&layer==='book')openBook($('article'),d.book);else popup('book',d.book)}
  else if(d.step){if(!turnBook($('article'),1))dialog.close()}
  else if(d.print)print(d.print)
  else if(d.open)popup(d.open)
  else if(d.key){el.blur();action(d.key)}
  else if(d.chapter!==undefined){const i=+d.chapter===0?byId('title'):BEATS.findIndex(b=>b.ch===+d.chapter&&!b.branch);dialog.close();if(free)toggleFree(false);navigate(i)}
  else if(d.id){if(dialog.open)dialog.close();if(free)toggleFree(false);navigate(byId(d.id))}
  else{const k={prev:'ArrowLeft',next:'Space',quality:'KeyQ',close:'Escape',exit:'Escape'}[el.id];if(k){el.blur();lastKey=-1e5;action(k)}}
 })
 body.addEventListener('pointerover',e=>{const el=e.target.closest?.('.term,.ref');if(el&&e.pointerType==='mouse')tip(el)})
 body.addEventListener('pointerout',e=>{if(e.pointerType==='mouse'&&e.target.closest?.('.term,.ref'))$('#tip').hidden=true})
 $('#controls').addEventListener('input',e=>{const el=e.target,c=$('#controls')._list.find(x=>x.id===el.dataset.control);if(!c)return;el.previousElementSibling.querySelector('output').textContent=fmt(c,el.value);control(el,+el.value)})
 let start=null,moved=0;const ray=new T.Raycaster(),pt=new T.Vector2()
 const aim=e=>{ray.setFromCamera(pt.set(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2),world().camera);return ray}
 canvas.onpointerdown=e=>{start=e;moved=0;canvas.setPointerCapture(e.pointerId);world().drag?.('start',aim(e),beat().id)}
 canvas.onpointermove=e=>{
  if(!start)return
  const dx=e.clientX-start.clientX,dy=e.clientY-start.clientY;moved+=Math.abs(dx)+Math.abs(dy);start=e
  if(world().drag?.('move',aim(e),beat().id))return
  world().orbit?.(-dx*.006,dy*.004)
 }
 canvas.onpointerup=e=>{if(!start)return;world().drag?.('end',aim(e),beat().id);if(moved<7)world().hit?.(aim(e),beat().id);start=null}
 canvas.onpointercancel=()=>start=null
 canvas.addEventListener('wheel',e=>world().zoom?.(Math.exp(e.deltaY*.001)),{passive:true})
 // Рисование на 2D-холсте: координаты 0..1
 const cv=$('#plot canvas');let draw=false
 const at=(e,kind)=>{const r=cv.getBoundingClientRect();world().plotPointer?.(kind,(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height,beat().id)}
 cv.onpointerdown=e=>{draw=true;cv.setPointerCapture(e.pointerId);at(e,'down')};cv.onpointermove=e=>{if(draw)at(e,'move')};cv.onpointerup=e=>{if(draw)at(e,'up');draw=false}
 const pad=$('#stick')
 pad.onpointerdown=e=>{pad.setPointerCapture(e.pointerId);pad.onpointermove(e)}
 pad.onpointermove=e=>{if(!pad.hasPointerCapture(e.pointerId))return
  const r=pad.getBoundingClientRect(),n=r.width/2,k=n*.73;stick.x=T.MathUtils.clamp((e.clientX-r.left-n)/k,-1,1);stick.y=T.MathUtils.clamp((e.clientY-r.top-n)/k,-1,1)
  pad.style.setProperty('--x',stick.x*k+'px');pad.style.setProperty('--y',stick.y*k+'px')}
 pad.onlostpointercapture=()=>{stick.x=stick.y=0;pad.removeAttribute('style')}
}
let count=0,elapsed=0,prev=0
function loop(t){
 requestAnimationFrame(loop)
 if(phone&&!movie&&t-prev<31){return}
 const pause=dialog.open&&layer!=='project'||body.classList.contains('black')
 if(!movie&&!document.hidden&&!pause){
  const delta=(t-prev)/1000;frame(Math.min(.05,delta))
  if(prev&&delta<1&&!trans){
   count++;elapsed+=delta
   if(count>=60){
    info.fps=count/elapsed
    if(!sampled){info.initial=info.fps;sampled=true;if(!chosen&&!manual&&info.fps<(phone?24:34)&&q)quality(0)}
    else if(!manual){
     if(info.fps<(phone?22:28)&&scale<=.81&&q&&!chosen)quality(q-1)
     const next=T.MathUtils.clamp(scale+(info.fps<(phone?22:30)?-.1:info.fps<(phone?26:40)?-.05:info.fps>(phone?29:52)?.05:0),.6,1);if(scale!==next){scale=next;resize()}
    }
    count=elapsed=0
   }
  }
 }
 prev=t
}
function fail(e){console.error(e);trans=null;$('#loading').hidden=false;$('#loading span').textContent='Ошибка запуска · '+e.message}
async function boot(){
 const update=p=>{$('#loading span').textContent='ЗАПУСК СИСТЕМ… '+p+' %';$('progress').value=p}
 const t0=performance.now();update(12);await breathe()
 const mem=save('quality');chosen=mem!=null;q=chosen?+mem:narrow()||weakGPU?0:1
 index=Math.max(0,byId(manual&&params.get('at')||'title'))
 update(34);await Promise.all(['600 40px "Tektur Variable"','500 40px "Golos Text Variable"','400 20px "IBM Plex Mono"','600 20px "IBM Plex Mono"'].map(f=>document.fonts.load(f,'Абв Ққ 0')));await ensure(beat().world);update(88);await document.fonts.ready
 quality(q);set(index,true);bind();update(100);$('#loading').hidden=true
 const warm=performance.now()
 if(manual)window.__app={beats:BEATS.map(b=>({id:b.id,ch:b.ch,world:b.world,branch:b.branch||'',quiz:!!b.quiz,stamp:b.stamp||null})),order,get now(){return beat().world},jump,go:jump,ensure,space:()=>advance(1),back:()=>advance(-1),key:action,
  get state(){return {index,step:beat().id,ch:beat().ch,transition:!!trans,quality:q,free,sampled,project,age,act:Object.keys(act),hasFree:!!world().free?.(beat().id)}},get busy(){return !!trans||Object.keys(building).length>0},
  info,warm,built:Math.round(warm-t0),film(){movie=true;time=0},play(){movie=false},step(dt){frame(dt)},get sound(){return audio.on},quality,orbit(x,y){world().orbit?.(x,y)},get book(){return dialog.open&&layer==='book'?bookState():null},get live(){return Object.keys(live)},get world(){return world()}}
 else popup('project')
 requestAnimationFrame(loop)
}
boot().catch(fail)