// node tools/chapter.mjs <N|all> [ШxВ]  — проход главы пробелом вперёд и назад: ошибки, вылеты за экран, перекрытия, смена кадра
import {openPage} from './chrome.mjs'
import sharp from 'sharp'
const [n='all',size='1600x900']=process.argv.slice(2),[w,h]=size.split('x').map(Number),fails=[]
const p=await openPage(process.env.ROBO_PATH||'dist/index.html',w,h)
const run=n=>p.eval(async n=>{for(let i=0;i<n;i++)__app.step(1/30);await new Promise(r=>setTimeout(r))},n)
const settle=async()=>{for(let i=0;i<400;i++){await run(6);if(!await p.eval(()=>__app.busy))return}fails.push('переход завис')}
const look=async id=>{
 const r=await p.eval(()=>{
  const vis=s=>[...document.querySelectorAll(s)].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'),box=e=>e.getBoundingClientRect(),name=e=>e.id||e.className||e.textContent.slice(0,24)
  const out=vis('#caption,#caption button,.label,#plot,#stampbox,#nums,#tabs button,#foot button,#top button,#who,#funcs,.legend').filter(e=>{const r=box(e);return r.x<-1||r.y<-1||r.right>innerWidth+1||r.bottom>innerHeight+1}).map(name)
  const blocks=vis('#caption,#plot,#stampbox .stamp,#nums>div,#tabs,#foot button,#top,#who,#funcs,#stick').map(e=>[name(e),box(e)]),hits=[]
  for(let i=0;i<blocks.length;i++)for(let j=i+1;j<blocks.length;j++){const [a,A]=blocks[i],[b,B]=blocks[j],x=Math.min(A.right,B.right)-Math.max(A.left,B.left),y=Math.min(A.bottom,B.bottom)-Math.max(A.top,B.top);if(x>4&&y>4)hits.push(a+' × '+b)}
  const cap=document.querySelector('#caption');return {out,hits,scroll:cap.scrollHeight>cap.clientHeight+3,text:document.querySelector('#copy').textContent.length,raw:/\[(уч|доп|\?)|undefined|NaN|\[\[/.test(document.body.innerText)}
 })
 if(r.out.length)fails.push(id+': вылезло '+r.out.join(', '));if(r.hits.length)fails.push(id+': перекрытие '+r.hits.join(', '));if(r.scroll&&w>h)fails.push(id+': титр не помещается');if(r.raw)fails.push(id+': сырая разметка/undefined в тексте');if(r.text>330)fails.push(id+': длинный текст '+r.text)
}
const pix=async()=>sharp(await p.page.screenshot()).resize(96,54,{fit:'fill'}).greyscale().raw().toBuffer()
try{
 await p.ready();await p.eval(()=>{__app.film();__app.quality(1)})
 const beats=(await p.eval(()=>__app.beats)).filter(b=>!b.branch&&(n==='all'||b.ch===+n));let prev,max={d:0,t:0},id=''
 await p.eval(id=>__app.jump(id),beats[0].id);await settle()
 for(let i=0;i<beats.length;i++){
  await run(75);id=await p.eval(()=>__app.state.step);if(id!==beats[i].id){fails.push('ожидался '+beats[i].id+', а на экране '+id);break}
  await look(id);const a=await pix();if(prev){let s=0;for(let k=0;k<a.length;k++)s+=Math.abs(a[k]-prev[k]);if(s<a.length*1.2)fails.push(id+': кадр почти не изменился')}prev=a
  const info=await p.eval(()=>__app.info);max.d=Math.max(max.d,info.draws);max.t=Math.max(max.t,info.triangles)
  if(p.errors.length){fails.push(id+': '+p.errors.splice(0).join(' | ').slice(0,600))}
  if(i===beats.length-1)break
  let guard=0;do{await p.eval(()=>__app.space());await settle();await run(20)}while(await p.eval(()=>__app.state.step)===id&&++guard<40)
  if(guard>=40){fails.push(id+': пробел не ведёт дальше');break}
 }
 for(let i=beats.length-1;i>0&&!fails.some(f=>/ожидался|не ведёт/.test(f));i--){await p.eval(()=>__app.back());await settle();const s=await p.eval(()=>__app.state.step);if(s!==beats[i-1].id){fails.push('назад: ожидался '+beats[i-1].id+', а '+s);break}}
 if(p.errors.length)fails.push(p.errors.join(' | ').slice(0,900))
 const stamps=beats.flatMap(b=>b.stamp||[]);console.log('глава',n,size,'шагов',beats.length,'штампы',stamps.join(' ')||'—','макс. вызовов',max.d,'треугольников',max.t)
}finally{await p.close()}
console.log(fails.length?'ПРОБЛЕМЫ:\n- '+[...new Set(fails)].join('\n- '):'PASS');process.exit(fails.length?1:0)
