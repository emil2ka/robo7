import {openPage,tick} from './chrome.mjs'
import assert from 'node:assert/strict'
for(const [width,height] of [[1366,768],[390,844]]){
 const p=await openPage(process.argv[2]||'dist-offline/index.html',width,height)
 const tap=selector=>p.page.locator(selector).first().evaluate(el=>el.click())
 const state=()=>p.eval(()=>__app.state)
 const step=async expected=>assert.equal(await tick(p,32),expected)
 try{
  await p.ready();await p.eval(()=>{__app.film();__app.quality(0)})
  await step('title')
  await p.eval(()=>__app.space());await step('road')
  await p.eval(()=>__app.space());await step('drive')
  await tick(p,60)
  await p.page.keyboard.down('KeyW');await tick(p,25);await p.page.keyboard.up('KeyW')
  assert((await state()).drive.dist>.65)
  await p.eval(()=>__app.space());await tick(p,15)
  assert((await state()).drive.auto)
  await p.page.keyboard.down('ArrowLeft');await tick(p,4);await p.page.keyboard.up('ArrowLeft')
  assert(!(await state()).drive.auto)
  const stick=await p.page.locator('#stick').boundingBox()
  await p.page.mouse.move(stick.x+73,stick.y+19);await p.page.mouse.down();await tick(p,6);await p.page.mouse.up()
  assert((await state()).drive.yaw>0)
  await p.eval(()=>__app.space());await tick(p,690)
  assert.equal((await state()).step,'inspect')
  for(const choice of ['yes','no']){
   await tap('[data-answer='+choice+']');await step('result')
   assert(await p.page.locator(choice==='no'?'.ok':'.warn').isVisible())
   if(choice==='yes'){await p.eval(()=>__app.back());await step('inspect')}
  }
  await p.eval(()=>__app.space());await step('cover');await tick(p,90)
  for(let i=0;i<3;i++){await tap('[data-intro="'+i+'"]');assert(await p.page.locator('dialog').isVisible());await tap('#close')}
  await p.eval(()=>__app.space());await step('show')
  await tap('#switches [data-id=rack]');await step('rack')
  for(const mode of ['xray','heat']){
   await tap('[data-mode='+mode+']');await tick(p,10)
   assert(await p.page.locator('[data-mode='+mode+'].active').isVisible())
   await p.shot('.frames/modes/'+mode+'-'+width+'.png')
  }
  await p.eval(()=>__app.space());await step('rackParts')
  await p.eval(()=>__app.back());await step('rack')
  await tap('#switches [data-id=cover]');await step('cover')
  await p.page.keyboard.press('Home');await step('cover')
  assert.deepEqual(p.errors,[])
  console.log('PASS',width,height,'manual, auto, takeover, joystick, choices, cover, payload, home')
 }finally{await p.close()}
}