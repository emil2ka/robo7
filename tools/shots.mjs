// node tools/shots.mjs <папка> <ШxВ> <шаги|chN|all> [секунд]   QUALITY=0..2 PROJECT=1 FREE=1 ROBO_PATH=…
// Кадр каждого шага + лист sheet.jpg. Для шага можно задать моменты: id@0.5+2+6
import {openPage} from './chrome.mjs'
import sharp from 'sharp'
import fs from 'node:fs'
const [dir='.frames/all',size='1600x900',ids='all',seconds='3']=process.argv.slice(2)
const [w,h]=size.split(/[хx×]/).map(Number),first=ids.split(',')[0].split('@')[0]
const p=await openPage(process.env.ROBO_PATH||'dist/index.html',w,h),files=[];let bad=0
try{
 await p.ready();await p.eval(q=>{__app.film();__app.quality(q)},Number(process.env.QUALITY??1))
 if(process.env.PROJECT)await p.eval(()=>__app.key('KeyP'))
 const beats=await p.eval(()=>__app.beats)
 const list=ids==='all'?beats.filter(b=>!b.branch).map(b=>b.id):ids.split(',').flatMap(x=>/^ch\d$/.test(x)?beats.filter(b=>'ch'+b.ch===x&&!b.branch).map(b=>b.id):[x])
 for(const item of list){
  const [id,moments]=item.split('@'),ts=(moments||seconds).split('+').map(Number);let at=0
  await p.eval(id=>__app.jump(id),id)
  if(process.env.FREE)await p.eval(()=>__app.key('KeyG'))
  for(const t of ts){
   const ms=await p.eval(async n=>{const a=performance.now();for(let i=0;i<n;i++){__app.step(1/30);if(i%30===29)await new Promise(r=>setTimeout(r))}return (performance.now()-a)/n},Math.max(1,Math.round((t-at)*30)));at=t
   const f=dir+'/'+id+(ts.length>1?'-'+t:'')+'.png';await p.shot(f);files.push(f)
   const i=await p.eval(()=>({...__app.info,over:[...document.querySelectorAll('#caption,#controls button,#options button,.label,#plot,#stampbox,#nums,#tabs button,#foot button,#top button,#who,#funcs')].filter(e=>e.getClientRects().length).filter(e=>{const r=e.getBoundingClientRect();return r.x<-1||r.y<-1||r.right>innerWidth+1||r.bottom>innerHeight+1}).map(e=>e.id||e.className||e.textContent.slice(0,20))}))
   if(i.over.length)bad++
   console.log(id,'t='+t,'calls',i.draws,'tris',i.triangles,'cpu',ms.toFixed(1)+'мс',i.over.length?'ВЫЛЕЗЛО: '+i.over.join('|'):'')
  }
 }
 const cols=w<h?6:3,W=w<h?260:640,H=Math.round(W*h/w),per=cols*(w<h?2:4)
 for(let k=0;k<files.length;k+=per){const part=files.slice(k,k+per);await sharp({create:{width:W*cols,height:H*Math.ceil(part.length/cols),channels:3,background:'#000'}}).composite(await Promise.all(part.map(async(f,i)=>({input:await sharp(f).resize(W,H).png().toBuffer(),left:i%cols*W,top:Math.floor(i/cols)*H})))).jpeg({quality:88}).toFile(dir+'/sheet'+(k?k/per+1:'')+'.jpg')}
 console.log('лист:',dir+'/sheet.jpg',p.log.slice(0,3));if(p.errors.length)throw Error(p.errors.join('\n'))
}finally{await p.close()}
