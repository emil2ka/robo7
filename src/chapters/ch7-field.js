import * as T from 'three'
import {V,add,batch,material,canvasTexture,random,contact,glow,beam,puffs,clamp,smooth,softGround} from '../core/kit.js'
import {makeShield} from '../machines/people.js'

// Пустая площадка. Ориентир у дороги виден на пути туда и обратно.
export function field(scene,platform,argo){
 const steel=material(0x41474a,.54),paint=material(0x62634c),lime=material(0xe4dfcb),wood=material(0x77694b),stone=material(0x928c82)
 const b=batch(),rand=random(745)
 for(const x of [-10,9])for(let z=-13;z<20;z+=4){
  b.cyl(steel,x,.52,z,.065,1.04,8).cyl(lime,x,.94,z,.072,.18,8)
  if(z<16)b.bar(steel,V(x,.81,z),V(x,.81,z+4),.015)
 }
 for(let i=0;i<16;i++){
  const x=-20+i*2.8,y=rand()*1.2
  b.box(stone,x,.7,-19,2.78,1.5,1,.07)
  b.box(stone,x,1.55+y/2,-19,2.78,.25+y,.86,.06)
  for(const s of [-1,1])b.box(steel,x+s*1.25,1.35,-18.46,.09,2.7,.14)
 }
 // Контуры руин за бруствером
 for(let i=0;i<12;i++){
  const x=-28+i*5,z=-25-rand()*10,h=rand()*4+3
  for(let k=-1;k<=1;k++)b.box(stone,x+k*2.36,h*.5,z,.32,h,.42)
  for(let y=2;y<h;y+=2)b.box(stone,x,y,z,4.82,.36,1.3)
  b.box(stone,x+1,h*.25,z,2,h*.5,.3)
 }
 const tower=V(-3.6,0,4)
 for(const s of [-1,1])for(const k of [-1,1]){
  const x=tower.x+s*.69,z=4+k*.69
  b.box(steel,x,1.8,z,.09,3.6,.09)
  b.bar(steel,V(x,0,z),V(x-s*1.38,3.6,z),.03)
  b.bar(steel,V(x,0,z),V(x,3.6,z-k*1.38),.03)
  b.box(steel,x,4.22,z,.075,1.32,.075)
 }
 b.box(paint,-3.6,3.57,4,1.94,.16,1.94).box(paint,-3.6,4.93,4,2.1,.13,2.1)
 b.box(steel,-3.6,3.94,4,1.46,.76,1.46).cyl(steel,-3.6,5.64,4,.023,1.4)
 for(const x of [-1.72,1.72])for(const z of [-6,0,6,12]){
  b.cyl(steel,x,.32,z,.05,.64,8).cyl(lime,x,.5,z,.055,.18,8)
 }
 b.done(scene,false)
 const shields=[0,-3.5,3.5].map(x=>{
  const m=makeShield();scene.add(m.root);m.root.position.set(x,0,-10);contact(m.root,1.7,1)
  m.nodes.shield.traverse(o=>{if(o.isMesh)o.userData.heat=x?.57:.99})
  return m
 })
 const box=new T.Group()
 argo.add(box);box.position.set(0,1.096,-1.05)
 b.box(wood,0,.21,0,1.12,.42,.62,.03)
 for(const s of [-1,1]){
  b.box(steel,s*.38,.21,0,.05,.443,.64,.008)
  for(const z of [-.31,.31]){
   b.box(wood,0,.21+s*.16,z,1.15,.064,.058)
   b.box(steel,s*.38,.21,z*1.09,.09,.1,.02)
  }
 }
 b.done(box)
 const trawl=new T.Group(),rack=new T.Group();platform.add(trawl,rack)
 for(const s of [-1,1]){
  b.bar(steel,V(s*.37,.27,.65),V(s*.52,.25,1.44),.057)
  for(let i=0;i<5;i++)b.cyl(paint,s*(.12+i*.147),.244,1.4,.241,.1,16,'x')
 }
 b.cyl(steel,0,.244,1.4,.078,1.67,16,'x')
 // Кассеты и катки показаны порознь.
 b.done(trawl)
 for(const s of [-1,1]){
  b.box(paint,s*.34,.56,-.85,.57,.51,.48,.03)
  for(let i=0;i<3;i++)b.box(steel,s*.34,.39+i*.16,-1.095,.49,.083,.028)
 }
 b.done(rack)
 const discs=[]
 for(let i=0;i<5;i++){
  const disc=new T.Group();scene.add(disc)
  b.cyl(paint,0,.06,0,.24,.12,18).cyl(lime,0,.126,0,.21,.016,18).cyl(paint,0,.145,0,.156,.024,18)
  b.done(disc);disc.position.set(i%2?.32:-.32,0,3-i*1.28)
  discs.push(disc)
 }
 return {shields,trawl,rack,box,discs}
}

// Одна текстура завесы, несколько слоёв с разным сносом и вращением.
export function curtain(scene){
 const map=canvasTexture(256,256,(g,w,h)=>{
  const rng=random(419)
  for(let i=0;i<720;i++){
   const x=rng()*w,y=rng()*h,r=6+rng()*41,a=Math.max(0,1-Math.hypot(x-128,y-128)/103)
   if(!a)continue
   const n=154+Math.floor(rng()*99),grad=g.createRadialGradient(x,y,0,x,y,r)
   grad.addColorStop(0,'rgba('+n+','+n+','+n+','+a*.63+')');grad.addColorStop(1,'rgba('+n+','+n+','+n+',0)')
   g.fillStyle=grad;g.fillRect(x-r,y-r,2*r,2*r)
  }
 })
 const root=new T.Group();scene.add(root)
 const clouds=Array.from({length:11},(_,i)=>{
  const s=new T.Sprite(softGround(new T.SpriteMaterial({map,color:0xd4cec8,transparent:true,depthWrite:false,fog:false}),.22))
  s.renderOrder=5+i;root.add(s);return s
 })
 return (x,z,t,density,heat=false)=>{
  root.visible=density>.001
  if(!root.visible)return
  root.position.set(x,0,z)
  for(let i=0;i<clouds.length;i++){
   const s=clouds[i],u=(t*.117+i*.385)%1
   s.position.set((i%5-2)*1.05+u*.97,.36+u*1.94,Math.sin(i*2.4)*.86)
   s.scale.setScalar((4.1+u*3)*(.58+.42*density))
   s.material.rotation=i*3.4+t*.084*(i%2?1:-1)
   s.material.opacity=density*Math.sin(Math.PI*u)*(heat?.32:.99)
   s.material.color.set(heat?0x888888:0xd4cec8)
  }
 }
}

// Подмена материалов без второго прохода. Яркость — учебная шкала, не температура.
export function thermal(scene,sky){
 const original=[],background=scene.background,fog=scene.fog,ink=new T.Color(),cache=new Map()
 scene.traverse(o=>{
  if(!o.isMesh||o===sky||o.material.transparent)return
  const h=o.userData.heat??(o.name.includes('module')?.54:o.name.includes('track')?.69:.23)
  const key=h+'-'+o.material.side
  if(!cache.has(key)){
   const m=new T.MeshBasicMaterial({side:o.material.side,toneMapped:false})
   m.userData.heat=h
   // Сохраняем рельеф и детали обшивки в монохромной картинке.
   m.onBeforeCompile=s=>{
    s.vertexShader='varying float shade;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n shade=dot(normalize(normalMatrix*normal),normalize(vec3(.48,.75,.45)));')
    s.fragmentShader='varying float shade;\n'+s.fragmentShader.replace('#include <opaque_fragment>','outgoingLight*=.8+.2*shade;\n#include <opaque_fragment>')
   }
   cache.set(key,m)
  }
  original.push([o,o.material,cache.get(key)])
 })
 let mode=0
 function set(k){
  if(k===mode)return
  mode=k;sky.visible=!k;scene.fog=k?null:fog;scene.background=k?ink.setScalar(k===1?.012:.64):background
  for(const m of cache.values())m.color.setScalar((k===1?m.userData.heat:1-m.userData.heat)**2)
  for(const [o,c,h] of original)o.material=k?h:c
 }
 return {set,dispose(){set(0);for(const m of cache.values())m.dispose()}}
}

export function demonstration(scene,platform,shield,rig,api){
 const muzzle=platform.getObjectByName('platm__muzzle_1'),rack=platform.getObjectByName('platm__rpg')
 const end=V(0,1.19,-9.96),from=V(),tip=V(),tail=V(),origin=V(),tubeStart=V()
 const fx=new T.Group();scene.add(fx)
 const flash=glow(fx,0xffefbc,1.25),line=beam(fx,0xffedbc,.016,1)
 const powder=puffs(fx,8,{color:0xe3d3b8,grow:2.4}),impact={life:1.2,size:.64,op:.78,vx:0,vy:1,vz:.9}
 const brass=material(0xd6b371,.7),iron=material(0x34383c,.58)
 const casings=[],links=[]
 for(let i=0;i<5;i++){
  casings.push(add(fx,new T.CylinderGeometry(.017,.021,.097,8),brass))
  links.push(add(fx,new T.TorusGeometry(.031,.009,5,8,4.5),iron))
 }
 const tube=add(fx,new T.CylinderGeometry(.055,.055,.75,14,1,true),material(0x535841,.32, .66,{side:T.DoubleSide}))
 let time=0,last=-1
 function reset(){fx.visible=false;powder.clear();shield.nodes.shield.rotation.x=0}
 reset()
 return {reset,get playing(){return fx.visible},
  start(){
   time=0;last=-1;fx.visible=true
   platform.getObjectByName('platm__turret_yaw').getWorldPosition(origin)
   muzzle.getWorldPosition(from);rack.getWorldPosition(tubeStart)
   flash.position.copy(from)
  },
  update(dt){
   if(!fx.visible)return
   time+=dt
   const i=Math.floor(time/.22),age=time-i*.22
   if(i<5&&last!==i){last=i;api.sfx('shot');rig.kick(.026)}
   flash.visible=i<5&&age<.082;flash.material.opacity=1.5-age*8
   line.mesh.visible=i<5&&age<.18
   if(line.mesh.visible){
    tip.lerpVectors(from,end,clamp(age/.14,0,1));tail.lerpVectors(from,end,clamp((age-.068)/.14,0,1));line.set(tail,tip)
   }
   for(let j=0;j<5;j++){
    const u=time-j*.22
    for(let k=0;k<2;k++){
     const m=k?links[j]:casings[j]
     m.visible=u>=0&&u<1.5
     if(!m.visible)continue
     m.position.set(origin.x-.22-u*(1.1+j*.14),Math.max(.029,.78+u*(1.6+k*.58)-4.9*u*u),origin.z+.2+u*(.34+j*.12+k*.3))
     m.rotation.set(1.55,Math.min(u,.63)*14+j,Math.min(u,.63)*10+k)
    }
   }
   const a=time-.14,j=Math.floor(a/.22),w=a-.22*Math.min(j,4)
   if(j>=0&&j<5&&w<dt){impact.vx=Math.sin(j*9);powder.emit(0,1.13,-9.81,impact)}
   if(j>=0)shield.nodes.shield.rotation.x=Math.sin(w*23)*Math.exp(-w*4)*.44
   powder.update(dt)
   const v=time-1.2
   tube.visible=v>0
   if(v>0){
    tube.position.set(tubeStart.x+Math.min(v,.69)*2.2,Math.max(.064,tubeStart.y+v*2.2-4.9*v*v),tubeStart.z+v*.22)
    tube.rotation.set(Math.PI/2,Math.min(v,.69)*9,0)
   }
   if(time>2.65)reset()
  }}
}
