// node tools/clicks.mjs [html] [ШxВ] — настоящие нажатия мышью: меню, все кнопки и ползунки каждого шага, ответы, значки источников, вкладки, карта
import {openPage} from './chrome.mjs'
const [html='dist/index.html',size='1366x768']=process.argv.slice(2),[w,h]=size.split('x').map(Number),p=await openPage(html,w,h),bad=[]
let clicks=0,seen=0
const run=(n=8)=>p.eval(async n=>{for(let i=0;i<n;i++){__app.step(1/20);if(i%8===7)await new Promise(r=>setTimeout(r))}},n)
const settle=async()=>{for(let i=0;i<200&&await p.eval(()=>__app.busy);i++)await run(4);await run(4)}
const where=()=>p.eval(()=>__app.state.step)
async function hit(loc,what){
 try{await loc.click({timeout:2500});clicks++}catch(e){bad.push(await where()+' не нажимается: '+what+' · '+String(e.message).split('\n').find(l=>/intercept|visible|stable|outside/.test(l))?.trim().slice(0,160))}
 await run(3);if(p.errors.length>seen){bad.push(await where()+' ошибка после «'+what+'»: '+p.errors[seen].slice(0,200));seen=p.errors.length}
}
const esc=()=>p.eval(()=>{document.querySelector('dialog').open&&document.querySelector('dialog').close();document.querySelector('#tip').hidden=true})
try{
 await p.ready();await p.eval(()=>{__app.film();__app.quality(0)})
 const beats=await p.eval(()=>__app.beats)
 await p.eval(()=>__app.jump('ch1-start'));await settle()
 for(const key of ['KeyK','KeyU','KeyI','KeyT']){
  if(!await p.page.locator('#top [data-key='+key+']').first().isVisible()){console.log('на этом размере скрыта кнопка',key);continue}
  await hit(p.page.locator('#top [data-key='+key+']').first(),'меню '+key)
  if(!await p.eval(()=>document.querySelector('dialog').open))bad.push('окно не открылось '+key)
  await hit(p.page.locator('#close').first(),'закрыть '+key)
  if(await p.eval(()=>document.querySelector('dialog').open)){bad.push('окно не закрылось '+key);await esc()}
 }
 for(const open of ['cheat','summary','sheet','act','cards','dict','sources']){
  await p.eval(()=>__app.key('KeyK'));const b=p.page.locator('dialog [data-open='+open+']').first()
  if(await b.count()){await hit(b,'карта → '+open);if(!await p.eval(()=>document.querySelector('dialog').innerText.length>60))bad.push('пустое окно '+open)}else console.log('в карте нет кнопки',open)
  await esc()}
 // слой «Учебник»: метка на шаге, лента страниц, шаги кнопкой, термин и значок внутри, возврат в 3D
 await p.eval(()=>__app.jump('ch5-graph'));await settle();await hit(p.page.locator('#eyebrow .page'),'метка страницы');if((await p.eval(()=>__app.book))?.key!==130)bad.push('метка ch5-graph открыла '+JSON.stringify(await p.eval(()=>__app.book)))
 await hit(p.page.locator('.rail [data-book=p2]'),'план § 2');await hit(p.page.locator('.toc [data-book="133"]'),'план → стр. 133');for(let i=0;i<3;i++)await hit(p.page.locator('.go'),'шаг '+(i+1))
 if((await p.eval(()=>__app.book))?.step!==3)bad.push('кнопка шага не считает')
 for(const s of ['.leaf .ref','.leaf .term','.leaf .probe summary']){await p.eval(()=>document.querySelector('.rail [data-book="127"]').click());const l=p.page.locator(s).first();if(!await l.count()){bad.push('на стр. 127 нет '+s);continue}await hit(l,'стр. 127 '+s);if(s.includes('probe')?!await p.eval(()=>document.querySelector('.probe').open):await p.eval(()=>document.querySelector('#tip').hidden))bad.push('стр. 127 не открылось '+s);await p.eval(()=>{document.querySelector('#tip').hidden=true})}
 await hit(p.page.locator('.show3d'),'показать в 3D');await settle();if(await where()!=='ch3-adv'||await p.eval(()=>document.querySelector('dialog').open))bad.push('показать в 3D: '+await where());await esc()
 for(let c=0;c<10;c++){await p.eval(()=>__app.key('KeyK'));await hit(p.page.locator('dialog [data-chapter="'+c+'"]').first(),'карта → глава '+c);await settle();const ch=await p.eval(()=>__app.state.ch);if(ch!==c)bad.push('карта: ждали главу '+c+', открылась '+ch);await esc()}
 for(const b of beats){
  await p.eval(id=>__app.jump(id),b.id);await settle()
  const n=await p.eval(()=>document.querySelectorAll('#controls button').length)
  for(let i=0;i<n;i++){const l=p.page.locator('#controls button').nth(i);if(!await l.count()||!await l.isVisible()||await l.isDisabled())continue
   const name=(await l.innerText()).trim();await hit(l,name);await esc();if(await where()!==b.id){await p.eval(id=>__app.jump(id),b.id);await settle()}}
  for(const s of await p.page.locator('#controls input[type=range]').all()){if(!await s.isVisible())continue;const r=await s.boundingBox();for(const k of [.1,.9]){await p.page.mouse.click(r.x+r.width*k,r.y+r.height/2);clicks++;await run(3)}}
  await p.eval(id=>__app.jump(id),b.id);await settle()
  const ref=p.page.locator('#copy .ref,#copy .term').first()
  if(await ref.count()&&await ref.isVisible()){await hit(ref,'значок');if(await p.eval(()=>document.querySelector('#tip').hidden||document.querySelector('#tip').innerText.length<4))bad.push(b.id+' подсказка пуста');await p.eval(()=>{document.querySelector('#tip').hidden=true})}
  if(b.quiz){const k=await p.page.locator('#options button').count();for(let i=0;i<k;i++){await hit(p.page.locator('#options button').nth(i),'ответ '+(i+1))}
   if(!await p.eval(()=>document.querySelector('#options .right')&&!document.querySelector('#verdict').hidden))bad.push(b.id+' верный ответ не засчитан')}
  if(p.errors.length>seen){bad.push(b.id+' ошибка: '+p.errors[seen].slice(0,200));seen=p.errors.length}
 }
 console.log('нажатий',clicks,'· шагов',beats.length,'· замечаний',bad.length);for(const x of bad)console.log(' -',x)
 if(bad.length)process.exitCode=1;else console.log('PASS clicks',html,size)
}finally{await p.close()}
