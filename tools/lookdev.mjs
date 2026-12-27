import {openPage,tick} from './chrome.mjs'
import assert from 'node:assert/strict'
const p=await openPage('dist/index.html',1440,810)
try{
 await p.ready()
 await p.eval(()=>{__app.film();__app.jump('show');__app.quality(2);document.querySelectorAll('header,footer,body>div,section').forEach(e=>e.hidden=true)})
 for(const [name,az] of [['studio',0],['belt',2.13],['profile',-3.3]]){
  await p.eval(az=>__app.orbit(az,0),az);await tick(p,32)
  await p.shot('.frames/lookdev/'+name+'.png')
 }
 const pivot=await p.eval(()=>{
  const lid=__app.nodes.find(o=>o.name==='pkt__lid_cover')
  const v=lid.position.clone()
  const pos=lid.getWorldPosition(v)
  lid.rotation.x+=.24
  lid.updateMatrixWorld()
  return {error:pos.distanceTo(lid.getWorldPosition(v.clone())),axis:lid.userData.hinge_axis}
 })
 assert.equal(pivot.error,0);assert.equal(pivot.axis,'X')
 assert.deepEqual(p.errors,[])
 console.log('PASS',pivot)
}finally{await p.close()}