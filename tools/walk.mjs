// node tools/walk.mjs [html] [ШxВ] — «Полигон» в каждом мире: стрелки, джойстик, выход по Esc. Проверяет, что управление меняет сцену и нет ошибок
import {openPage} from './chrome.mjs'
const [html='dist/index.html',size='390x844']=process.argv.slice(2),[w,h]=size.split('x').map(Number),p=await openPage(html,w,h),bad=[];let seen=0,free=0
const run=(n=8)=>p.eval(async n=>{for(let i=0;i<n;i++){__app.step(1/30);if(i%8===7)await new Promise(r=>setTimeout(r))}},n)
const settle=async()=>{for(let i=0;i<200&&await p.eval(()=>__app.busy);i++)await run(4)}
// сумма положений: если управление работает, она уходит дальше, чем сцена меняется сама
const pose=()=>p.eval(()=>{const l=[];__app.world.camera.updateMatrixWorld();l.push(...__app.world.camera.matrixWorld.elements);__app.world.scene.traverse(o=>l.length<9000&&l.push(o.position.x,o.position.z,o.rotation.y));return l})
const diff=(a,b)=>a.reduce((s,x,i)=>s+Math.min(9,Math.abs(x-(b[i]??x))),0)
try{
 await p.ready();await p.eval(()=>{__app.film();__app.quality(0)})
 const beats=await p.eval(()=>__app.beats),done=new Set()
 for(const b of beats){
  if(done.has(b.world))continue
  await p.eval(id=>__app.jump(id),b.id);await settle();if(!await p.eval(()=>__app.state.hasFree))continue
  done.add(b.world);free++;await p.eval(()=>__app.key('KeyG'));await run(b.world==='lab'?12:150)// в lab через несколько секунд по игре отказывает система
  if(!await p.eval(()=>__app.state.free)){bad.push(b.world+' полигон не включился');continue}
  const a=await pose();await run(20);const idle=diff(a,await pose())
  const c=await pose();await p.page.keyboard.down('ArrowUp');await p.page.keyboard.down('ArrowRight');await run(20);await p.page.keyboard.up('ArrowUp');await p.page.keyboard.up('ArrowRight');const keys=diff(c,await pose())
  let pad=null;const s=p.page.locator('#stick')
  if(await s.isVisible()){await run(20);const r=await s.boundingBox(),d=await pose();if(r.x<0||r.y<0||r.x+r.width>w||r.y+r.height>h)bad.push(b.world+' джойстик за краем')
   await p.page.mouse.move(r.x+r.width/2,r.y+r.height/2);await p.page.mouse.down();await p.page.mouse.move(r.x+r.width*.8,r.y+r.height*.12);await run(20);await p.page.mouse.up();pad=diff(d,await pose())}
  console.log(b.world.padEnd(10),b.id.padEnd(16),'покой',idle.toFixed(2),'стрелки',keys.toFixed(2),'джойстик',pad?.toFixed(2))
  if(b.world==='route'){/* здесь не водят, а рисуют преграды */}else if(keys<=idle+.01&&(pad??0)<=idle+.01)bad.push(b.world+' управление не заметно')
  await p.page.keyboard.press('Escape');await run(4);if(await p.eval(()=>__app.state.free))bad.push(b.world+' Esc не вышел')
  if(p.errors.length>seen){bad.push(b.world+' '+p.errors[seen].slice(0,200));seen=p.errors.length}
 }
 console.log('миров с полигоном',free,'· замечаний',bad.length);for(const x of bad)console.log(' -',x);if(bad.length)process.exitCode=1;else console.log('PASS walk',html,size)
}finally{await p.close()}
