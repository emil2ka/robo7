import assert from 'node:assert/strict'
import {openPage,tick} from './chrome.mjs'
import fs from 'node:fs/promises'
import sharp from 'sharp'
export async function glyphs(p){
 const sample='Әскери робот · Ғарыш · Қозғалыс · Ұшқышсыз · Үңгір · Һ · І'
 const fonts=['Tektur Variable','Golos Text Variable','IBM Plex Mono']
 await p.eval(async({fonts,sample})=>{
   const d=document.createElement('div')
   d.id='testletters'
   d.style.cssText='position:fixed;inset:0;z-index:999;padding:1em;background:#121417;color:white;font-size:clamp(18px,2.7vw,34px)'
   for(const [i,name] of fonts.entries()){
    await document.fonts.load('28px "'+name+'"',sample)
    const row=document.createElement('p');row.id='font'+i;row.style.fontFamily='"'+name+'"';row.textContent=sample;d.append(row)
   }
   document.body.append(d)
 },{fonts,sample})
 const cdp=await p.page.context().newCDPSession(p.page)
 await cdp.send('DOM.enable');await cdp.send('CSS.enable')
 const {root}=await cdp.send('DOM.getDocument')
 for(let i=0;i<3;i++){
  const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#font'+i})
  const {fonts:used}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId})
  assert(used.length&&used.every(x=>x.isCustomFont),JSON.stringify(used))
 }
 await p.shot('.frames/kazakh.png');await p.eval(()=>document.querySelector('#testletters').remove())
}
export async function measure(p,n=100){
 return p.eval(async n=>{
  const times=[]
  let last
  for(let i=0;i<n+12;i++){
   const t=await new Promise(requestAnimationFrame)
   if(i>=12)times.push(t-last)
   last=t
  }
  const avg=times.reduce((a,b)=>a+b)/times.length, gl=document.querySelector('canvas').getContext('webgl2')
  const debug=gl.getExtension('WEBGL_debug_renderer_info')
  return {world:__app.now,quality:__app.state.quality,renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):'masked',
   startup_ms:Math.round(__app.warm),frames:n,fps:+(1000/avg).toFixed(1),avg_ms:+avg.toFixed(2),
   p95_ms:+times.sort((a,b)=>a-b)[Math.floor(n*.95)].toFixed(2),calls:__app.info.draws,triangles:__app.info.triangles,
   dpr:__app.info.dpr,webglTextures:__app.info.textures}
 },n).then(async r=>{
  const c=await p.page.context().newCDPSession(p.page)
  const heap=await c.send('Runtime.getHeapUsage')
  await c.detach()
  return {...r,js_heap_MiB:+(heap.usedSize/1048576).toFixed(1),buffers_MiB:+(heap.backingStorageSize/1048576).toFixed(1)}
 })
}
// Follow the lesson using the very same advance/back commands as the clicker.
// The clock advances in short steps so workers and async world loading can run.
export async function walk(path,w=1600,h=900,perf=false){
 const p=await openPage(path,w,h)
 try{
  await p.ready()
  let metrics
  if(perf) metrics=await measure(p,72)
  const result=await p.eval(async()=>{
   const a=window.__app,main=a.beats.filter(b=>!b.branch),problems=[]
   a.film();a.quality(innerWidth<600?0:1)
   const flush=async(n=1)=>{
    for(let j=0;j<n;j++)a.step(.073)
    await new Promise(r=>setTimeout(r,1))
   }
   const settle=async()=>{
    for(let i=0;i<400;i++){
     await flush(4)
     if(!a.busy)return
    }
    throw Error('Завис переход из '+a.state.step)
   }
   const controls=()=>{
    const vis=s=>[...document.querySelectorAll(s)].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden')
    const rect=el=>el.getBoundingClientRect(),name=e=>e.id||e.className||e.textContent.slice(0,16)
    const error=s=>problems.push(a.state.step+' '+s)
    for(const el of vis('#top button,#caption,#options button,#controls button,#stampbox .stamp,#plot,#funcs,#who,#foot button,.label,#tabs button,#nums>div')){
     const r=rect(el)
     if(r.x<-1||r.y<-1||r.right>innerWidth+1||r.bottom>innerHeight+1)error('за краем '+name(el))
    }
    const blocks=vis('#caption,#plot,#stampbox .stamp,#nums>div,#tabs,#foot button,#top,#who,#funcs,#stick,.label')
    for(let i=0;i<blocks.length;i++)for(const b of blocks.slice(i+1)){
     const x=rect(blocks[i]),y=rect(b)
     if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>4&&Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>4)error(name(blocks[i])+' × '+name(b))
    }
    if(/undefined|NaN|\[\[|\[уч\./.test(document.body.innerText))error('сырая разметка')
   }
   const stamps=new Set(),worlds=new Set(),reached=[]
   await a.jump('title')
   for(const b of main){
    if(a.state.step!==b.id)throw Error('После '+reached.at(-1)+' ждали '+b.id+' получили '+a.state.step)
    if(/stub/.test(b.id))problems.push('Заглушка '+b.id)
    await flush(17);controls()
    reached.push(b.id);worlds.add(a.now)
    for(const key of [].concat(b.stamp||[]))stamps.add(key)
    if(b===main.at(-1))break
    let was=document.querySelector('#next span').textContent
    for(let i=0;i<45&&a.state.step===b.id;i++){
     a.space();await settle();await flush(5)
     if(a.state.step!==b.id)break
     await flush(32);controls()
     const now=document.querySelector('#next span').textContent
     if(now===was&&!document.querySelector('dialog').open)problems.push(b.id+' кнопка повторилась: '+now)
     was=now
    }
   }
   const act=a.state.act
   for(let i=main.length-2;i>=0;i--){
    a.back();await settle()
    if(a.state.step!==main[i].id)throw Error('Назад '+a.state.step+' вместо '+main[i].id)
   }
   await a.jump('cover')
   for(const b of a.beats.filter(b=>b.branch)){
    await a.jump(b.id);await flush(16);controls()
   }
   a.key('KeyK');if(!document.querySelector('.pin.now'))throw Error('Карта')
   a.key('Escape');a.key('Home');await settle()
   a.key('KeyP');if(!a.state.project)throw Error('Проектор')
   a.key('KeyG');if(!a.state.free)throw Error('Полигон')
   a.key('Escape')
   return {steps:main.length,worlds:[...worlds],chapters:[...new Set(main.map(b=>b.ch))],stamps:[...stamps],act,problems:[...new Set(problems)]}
  })
  await glyphs(p)
  console.log(path,w,h,result)
  assert.deepEqual(p.errors,[])
  assert.deepEqual(result.problems,[])
  assert.equal(result.stamps.length,12);assert.equal(result.act.length,12)
  assert.equal(result.chapters.length,10)
  console.log('PASS',path,w,h)
  return {...metrics,...result}
 }finally{await p.close()}
}
export async function normalStart(path){
 const p=await openPage(path,1280,720,false)
 try{
  await p.ready()
  assert(await p.eval(()=>!('__app' in window)&&document.querySelector('dialog').open))
  await p.page.getByText('Обычный экран').click()
  await p.page.keyboard.press('Space')
  await p.page.waitForSelector('body[data-stage=road] #caption')
  assert.deepEqual(p.errors,[])
 }finally{await p.close()}
}
export async function save(name,result){
 await fs.mkdir('reports',{recursive:true});await fs.writeFile('reports/'+name+'.json',JSON.stringify(result,null,2))
 console.log(result)
}