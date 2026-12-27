import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {draw,V,material} from './scenery.js'

// A closed display model. The three outer cases move together as major exhibits.
export function makeRack(paint,steel){
 const root=new T.Group(),frame=new T.Group(),tube=new T.Group(),lid=new T.Group()
 root.add(frame,tube,lid)
 const coating=material(0x494f30,.4,.55),black=material(0x292a26,.19,.69)
 const flecks=draw(256,256,c=>{
  c.fillStyle='#cdd1c5';c.fillRect(0,0,256,256)
  let seed=14
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  for(let i=0;i<4500;i++){c.fillStyle=rand()>.6?'#f3f1ed66':'#3a403d39';c.fillRect(rand()*256,rand()*256,1,1+rand()*6)}
 })
 flecks.wrapS=flecks.wrapT=T.RepeatWrapping;flecks.repeat.set(2,4);coating.map=flecks;coating.bumpMap=flecks;coating.bumpScale=.00018
 const stamp=draw(512,128,c=>{
  c.fillStyle='#cac8ac';c.font='bold 55px monospace';c.fillText('РПГ-26',35,78)
  for(let j=0;j<13;j++)c.fillRect(293+j*12,32,3+j%5,55)
  c.globalCompositeOperation='destination-out'
  for(let j=0;j<1700;j++)c.clearRect(j*29%512,(j*j*11)%128,2,2)
 })
 const ink=new T.MeshBasicMaterial({map:stamp,transparent:true,depthWrite:false})
 const buckets=new Map()
 function part(node,name,ru,kz,en,heat){
  node.name='rpg__'+name;node.userData={part:{ru,kz,en},heat,source:'[уч. 124] · условный облик',system:'actuator',accuracy:'reconstruction'}
  buckets.set(node,new Map())
 }
 part(frame,'rack','Рама','Жақтау','Rack',.3)
 part(tube,'tube','Трубы','Құбырлар','Tubes',.53)
 part(lid,'caps','Крышки','Қақпақтар','Covers',.16)
 function add(node,m,g){
  const group=buckets.get(node)
  if(!group.has(m))group.set(m,[])
  group.get(m).push(g.index?g.toNonIndexed():g)
 }
 const block=(n,m,x,y,z,w,h,d)=>add(n,m,new RoundedBoxGeometry(w,h,d,1,.002).translate(x,y,z))
 const disk=(n,m,x,y,z,r,l,sides=48)=>add(n,m,new T.CylinderGeometry(r,r,l,sides).rotateX(Math.PI/2).translate(x,y,z))
 const y=.858
 for(const i of [-1,0,1]){
  const x=i*.132
  disk(tube,coating,x,y,0,.049,.72)
  for(const side of [-1,1]){
   disk(tube,black,x,y,side*.34,.055,.046)
   disk(tube,steel,x,y,side*.317,.052,.007)
   disk(lid,black,x,y,side*.373,.057,.022)
   disk(lid,coating,x,y,side*.385,.049,.002)
   for(const r of [.021,.043])add(lid,black,new T.TorusGeometry(r,.0018,6,36).translate(x,y,side*.386))
   block(lid,black,x,y+.054,side*.37,.038,.013,.032)
   disk(tube,paint,x,y,side*.205,.056,.034)
   for(const offset of [-.018,.018])disk(tube,steel,x,y,side*.205+offset,.056,.004)
   block(frame,paint,x,y+.061,.205*side,.041,.012,.038)
  }
  block(tube,paint,x,y+.052,-.045,.027,.013,.19)
  for(let j=0;j<8;j++)block(tube,black,x,y+.059,-.093+j*.012,.025,.004,.003)
  add(tube,ink,new T.PlaneGeometry(.174,.043).rotateY(Math.PI/2).rotateZ(0).translate(x+.0492,y,.066))
 }
 for(const z of [-.205,.205]){
  for(const a of [-1,1]){
   block(frame,paint,0,y+a*.073,z,.452,.018,.047)
   block(frame,paint,a*.214,y,z,.02,.16,.045)
   for(const x of [-.21,-.065,.065,.21])disk(frame,steel,x,y+.072*a,z+.025,.007,.006,6)
  }
 }
 for(const a of [-1,1])block(frame,paint,a*.147,.762,0,.029,.038,.49)
 block(frame,paint,0,.723,0,.346,.042,.28)
 for(const [r,h,b,m] of [[.174,.045,.68,steel],[.15,.048,.637,paint],[.096,.59,.32,paint],[.133,.048,.068,steel],[.245,.055,.028,paint]]){
  add(frame,m,new T.CylinderGeometry(r,r,h,48).translate(0,b,0))
 }
 for(let i=0;i<12;i++)add(frame,steel,new T.CylinderGeometry(.012,.012,.015,6).translate(.201*Math.cos(i*Math.PI/6),.062,.201*Math.sin(i*Math.PI/6)))
 for(const [node,groups] of buckets)for(const [mat,gs] of groups){
  const m=new T.Mesh(mergeGeometries(gs),mat)
  m.castShadow=m.receiveShadow=true;m.userData={...node.userData};node.add(m)
 }
 return {root,items:[tube,lid,frame],pose(f){tube.position.y=.135*f;lid.position.y=.265*f;frame.position.y=-.02*f}}
}