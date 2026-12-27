// node tools/glfind.mjs [шаги|chN|all] — на каком состоянии WebGL ругается: проход по пробелу с привязкой ошибок к шагу
import {openPage} from './chrome.mjs'
const ids=process.argv[2]||'all',p=await openPage('dist/index.html',800,450);let seen=0,bad=0
await p.ready();await p.eval(()=>{__app.film();__app.quality(1)})
const beats=(await p.eval(()=>__app.beats)).filter(b=>!b.branch&&(ids==='all'||ids.split(',').some(x=>x===b.id||x==='ch'+b.ch)))
const run=n=>p.eval(async n=>{for(let i=0;i<n;i++){__app.step(1/15);if(i%8===7)await new Promise(r=>setTimeout(r))}},n)
for(const b of beats){await p.eval(id=>__app.jump(id),b.id)
 for(let k=0;k<14;k++){for(let i=0;i<200&&await p.eval(()=>__app.busy);i++)await run(3)
  if(await p.eval(()=>__app.state.step)!==b.id)break
  await run(45);await p.page.waitForTimeout(40)
  if(p.errors.length>seen){bad++;console.log(b.id+'-'+k,'+'+(p.errors.length-seen),p.errors[seen].slice(0,200));seen=p.errors.length}
  await p.eval(()=>__app.space())}}
await p.close();console.log('состояний с ошибкой:',bad);process.exit(bad?1:0)
