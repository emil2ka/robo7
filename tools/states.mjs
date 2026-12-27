// node tools/states.mjs <папка> <ШxВ> <шаги|chN|all> — кадр КАЖДОГО состояния по пробелу (ответы, вторые фазы), а не только начала шага.
// QUALITY=0..2 PROJECT=1 WALK=1 ROBO_PATH=… WAIT=секунд сцены перед кадром
import {openPage} from './chrome.mjs'
import sharp from 'sharp'
import fs from 'node:fs'
const [dir='.frames/states',size='1600x900',ids='all']=process.argv.slice(2),[w,h]=size.split(/[хx×]/).map(Number),wait=Number(process.env.WAIT||3.5)
const p=await openPage(process.env.ROBO_PATH||'dist/index.html',w,h),files=[],repeats=[];let prev='',seen=0
const run=s=>p.eval(async n=>{for(let i=0;i<n;i++){__app.step(1/30);if(i%30===29)await new Promise(r=>setTimeout(r))}},Math.round(s*30))
try{
 await p.ready();await p.eval(q=>{__app.film();__app.quality(q)},Number(process.env.QUALITY??1))
 if(process.env.PROJECT)await p.eval(()=>__app.key('KeyP'))
 const beats=(await p.eval(()=>__app.beats)).filter(b=>!b.branch),want=ids==='all'?beats:beats.filter(b=>ids.split(',').some(x=>x===b.id||x==='ch'+b.ch))
 for(const b of want){
  // WALK=1 — приходим на шаг пробелом с предыдущего, как на уроке
  if(!process.env.WALK||await p.eval(()=>__app.state.step)!==b.id)await p.eval(id=>__app.jump(id),b.id)
  for(let k=0;k<14;k++){
   for(let i=0;i<200&&await p.eval(()=>__app.busy);i++)await run(.2)
   if(await p.eval(()=>__app.state.step)!==b.id)break
   await run(wait);await p.page.waitForTimeout(650)
   const f=dir+'/'+b.id+'-'+k+'.png';await p.shot(f);files.push(f)
   const t=await p.eval(()=>({text:document.querySelector('#copy')?.innerText.replace(/\s+/g,' ')||'',next:document.querySelector('#next span').textContent,d:__app.info.draws,t:__app.info.triangles}))
   console.log(b.id+'-'+k,t.d,t.t,'|',t.text.slice(0,400),'→',t.next);if(k&&t.next===prev)repeats.push(b.id+'-'+k+' «'+t.next+'»');prev=t.next;if(p.errors.length>seen){console.log('!!',b.id+'-'+k,p.errors.slice(seen).join(' | ').slice(0,400));seen=p.errors.length}
   await p.eval(()=>__app.space())
   await run(.3)
  }
 }
 const cols=w<h?6:3,W=w<h?260:640,H=Math.round(W*h/w),per=cols*(w<h?2:4)
 for(let k=0;k<files.length;k+=per){const part=files.slice(k,k+per);await sharp({create:{width:W*cols,height:H*Math.ceil(part.length/cols),channels:3,background:'#000'}}).composite(await Promise.all(part.map(async(f,i)=>({input:await sharp(f).resize(W,H).png().toBuffer(),left:i%cols*W,top:Math.floor(i/cols)*H})))).jpeg({quality:88}).toFile(dir+'/sheet'+String(k/per+1).padStart(2,'0')+'.jpg')}
 console.log('кадров',files.length,'повтор кнопки:',repeats);if(p.errors.length)throw Error(p.errors.join('\n'))
}finally{await p.close()}
