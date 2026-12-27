// node tools/book.mjs [html] [папка кадров] — слой «Учебник»: 20 страниц и планы параграфов на трёх экранах, пробел до конца, переход в 3D
import {openPage} from './chrome.mjs'
import fs from 'node:fs/promises'
const [html='dist/index.html',dir='']=process.argv.slice(2),bad=[],wait=p=>p.page.waitForTimeout(260)
if(dir)await fs.mkdir(dir,{recursive:true})
for(const [w,h,project] of [[1600,900,0],[1280,720,0],[1280,720,1],[390,844,0],[390,844,1]]){
 const p=await openPage(html,w,h),tag=w+(project?'p':'')
 try{
  await p.ready();await p.eval(()=>{__app.film();__app.quality(0)});if(project)await p.eval(()=>__app.key('KeyP'))
  await p.eval(()=>__app.jump('ch1-start'))
  // метка страницы на шаге открывает нужный разбор
  await p.page.locator('#eyebrow .page').click();if((await p.eval(()=>__app.book))?.key!==122)bad.push(tag+' метка не открыла стр. 122')
  await p.eval(()=>document.querySelector('#close').click());await p.eval(()=>__app.key('KeyU'))
  const keys=await p.eval(()=>[...document.querySelectorAll('.rail [data-book]')].map(b=>b.dataset.book));if(keys.length!==26)bad.push(tag+' разделов '+keys.length)
  await p.eval(()=>document.querySelector('.rail [data-book=p1]').click())
  let presses=0
  for(const k of keys){
   if(String((await p.eval(()=>__app.book))?.key)!==k){bad.push(tag+' ждали '+k+', открыто '+(await p.eval(()=>__app.book))?.key);break}
   const issue=async when=>{const r=await p.eval(()=>{const d=document.querySelector('dialog'),out=[];if(d.scrollWidth>d.clientWidth+1)out.push('вылезает вбок на '+(d.scrollWidth-d.clientWidth));if(/undefined|NaN|\[\[|\[уч\.|\[доп|\*/.test(d.innerText))out.push('сырая разметка');
     for(const el of d.querySelectorAll('.pic text')){const r=el.getBoundingClientRect(),b=el.ownerSVGElement.getBoundingClientRect();if(r.left<b.left-1||r.right>b.right+1||r.bottom>b.bottom+1)out.push('подпись за краем «'+el.textContent+'»');if(r.height<10.5)out.push('мелкая подпись «'+el.textContent+'» '+r.height.toFixed(1))}
     const g=d.querySelector('.go').getBoundingClientRect();if(g.bottom>innerHeight+1||g.right>innerWidth+1)out.push('кнопка «дальше» за краем')
     return out});for(const x of r)bad.push(tag+' '+k+' '+when+': '+x)}
   await issue('начало')
   if(dir&&!['p2','p3','s2','s3'].includes(k)){await wait(p);await p.shot(dir+'/'+tag+'-'+k+'.png')}
   const n=await p.eval(()=>document.querySelectorAll('.steps li').length)
   for(let i=0;i<n;i++){await p.page.keyboard.press('Space');presses++
    const s=await p.eval(()=>{const e=document.querySelector('.steps .now'),r=e?.getBoundingClientRect();return {step:__app.book?.step,ok:!!r&&r.top>=0&&r.bottom<=innerHeight}});if(s.step!==i+1||!s.ok)bad.push(tag+' '+k+' шаг '+(i+1)+' не виден '+JSON.stringify(s))}
   await issue('конец');if(dir&&['123','129','133','138'].includes(k)){await wait(p);await p.shot(dir+'/'+tag+'-'+k+'-end.png')}
   await p.page.keyboard.press('Space');presses++
   if(+k){const open=await p.eval(k=>__app.book?.key==k&&!!document.querySelector('.probe[open]'),k);if(!open)bad.push(tag+' '+k+' ответ не открылся');else{await issue('ответ');await p.page.keyboard.press('Space');presses++}}
  }
  if(await p.eval(()=>document.querySelector('dialog').open))bad.push(tag+' после последней страницы слой не закрылся')
  await p.eval(()=>__app.key('KeyU'));await p.page.keyboard.press('ArrowLeft');if((await p.eval(()=>__app.book))?.key!==121)bad.push(tag+' стрелка назад')
  await p.eval(()=>__app.key('Escape'))
  if(w===1280&&!project)for(const k of keys.filter(k=>+k)){ // «Показать в 3D»
   await p.eval(()=>__app.key('KeyU'));await p.eval(k=>document.querySelector('.rail [data-book="'+k+'"]').click(),k);const id=await p.eval(()=>document.querySelector('.show3d').dataset.id)
   await p.page.locator('.show3d').click();for(let i=0;i<300&&await p.eval(()=>__app.busy);i++){await p.eval(()=>__app.step(.05));await p.page.waitForTimeout(5)}
   const at=await p.eval(()=>({s:__app.state.step,o:document.querySelector('dialog').open}));if(at.s!==id||at.o)bad.push('стр. '+k+' → ждали '+id+', открылось '+at.s)}
  if(p.errors.length)bad.push(tag+' '+p.errors.join(' | ').slice(0,300));console.log(tag,'разделов',keys.length,'нажатий',presses)
 }finally{await p.close()}
}
for(const x of bad)console.log(' -',x);if(bad.length)process.exitCode=1;else console.log('PASS book',html)
