import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {V,material,add,draw,random,softGround} from './scenery.js'
import {makePlatform} from './platform.js'
import {makeScout,makeSentry,makeTruck} from './scout.js'

export function expedition(scene,camera,height,sky){
 const platform=makePlatform(),scout=makeScout(),sentry=makeSentry(),truck=makeTruck()
 const hangar=new T.Group(),prop=new T.Group(),fleet=new T.Group(),stage=new T.Group()
 scene.add(stage);stage.add(platform.root,scout.root,sentry,hangar,prop,fleet)
 const metal=material(0x535859,.52,.61),dark=material(0x191d1e),canvas=material(0x68654f),rim=material(0x8b8677,.49,.57)
 const box=(g,m,x,y,z,w,h,d,r=.016)=>add(g,new RoundedBoxGeometry(w,h,d,1,r),m,x,y,z)
 function merge(g){
  const groups=new Map()
  for(const ob of [...g.children]){
   if(!groups.has(ob.material))groups.set(ob.material,[])
   ob.updateMatrix();groups.get(ob.material).push(ob.geometry.applyMatrix4(ob.matrix));g.remove(ob)
  }
  for(const [mat,geos] of groups){const ob=add(g,mergeGeometries(geos),mat);ob.castShadow=ob.receiveShadow=true}
 }
 // Recessed hangar entrance and corrugated sliding doors.
 box(hangar,dark,0,1.86,0,10,4.1,4)
 for(const side of [-1,1]){
  box(hangar,metal,side*3.65,1.88,2.1,2.81,4.12,.3)
  for(let i=0;i<16;i++)box(hangar,metal,side*(2.35+i*.17),1.88,2.26,.04,4.1,.052)
  box(hangar,rim,side*2.22,1.88,2.24,.09,4.16,.2)
 }
 box(hangar,rim,0,3.92,2.19,10.27,.18,.74)
 box(hangar,metal,0,3.74,2.15,10.16,.12,.47)
 for(let i=-5;i<=5;i++)box(hangar,metal,0,3.36+i*.066,2.08,4.42,.057,.13)
 merge(hangar)
 hangar.position.set(5.6,0,-11.2);hangar.rotation.y=-.37
 sentry.position.set(3.9,height(3.9,-7.2),-7.2);sentry.rotation.y=-.9
 // An unmarked closed object on the verge, seen first at a distance.
 box(prop,canvas,0,.158,0,.54,.316,.375,.049)
 box(prop,dark,0,.254,0,.56,.034,.39)
 box(prop,canvas,0,.29,0,.558,.07,.39)
 for(const x of [-.175,.175]){
  box(prop,dark,x,.173,0,.031,.344,.398)
  box(prop,rim,x,.177,.206,.05,.044,.021)
 }
 box(prop,dark,0,.372,0,.16,.027,.033)
 for(const x of [-.068,.068])box(prop,dark,x,.345,0,.025,.064,.033)
 merge(prop);prop.position.set(1.64,height(1.64,-17.6),-17.6);prop.rotation.y=-.35
 fleet.add(truck);truck.rotation.y=0
 for(let i=1;i<=1;i++){const other=truck.clone();other.position.set(-i*.65,0,10*i);fleet.add(other)}
 fleet.position.set(-.45,0,2.5)
 const shade=draw(128,128,c=>{const g=c.createRadialGradient(64,64,8,64,64,64);g.addColorStop(0,'#000e');g.addColorStop(.62,'#0008');g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(0,0,128,128)})
 const shadow=(w,h)=>{
  const m=add(stage,new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:shade,transparent:true,depthWrite:false}))
  m.rotation.x=-Math.PI/2;return m
 }
 const sc=shadow(1.34,1.44),pc=shadow(2.56,2.95)
 const seed=random(312),particles=[]
 const cloud=draw(128,128,c=>{const g=c.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'#fbe1b8bb');g.addColorStop(.6,'#e4c7a347');g.addColorStop(1,'#e2c4a000');c.fillStyle=g;c.fillRect(0,0,128,128)})
 for(let i=0;i<23;i++){
  const p=new T.Sprite(softGround(new T.SpriteMaterial({map:cloud,transparent:true,depthWrite:false,opacity:.21})))
  stage.add(p);particles.push([p,seed(),seed()-.5])
 }
 const beam=add(stage,new T.CylinderGeometry(.003,.008,1,5),new T.MeshBasicMaterial({color:0x3ee6c8,transparent:true,opacity:.68,toneMapped:false}))
 const lens=new T.PerspectiveCamera(51,1,.034,175),up=V(0,1,0),aim=V()
 let elapsed=0,dist=0,x=0,yaw=0,auto=false,near=false,split=false,last=-1,arrived=false,rolling=0
 const clamp=T.MathUtils.clamp,ease=T.MathUtils.smootherstep
 function reset(){elapsed=dist=yaw=rolling=0;x=-.45;arrived=auto=near=false}
 function update(t,dt,k,q,free,input={}){
  const cover=k===11,title=k===6,drive=k===8,inspect=k===9||k===10
  const fresh=last!==k||dt>1
  if(fresh){if(!inspect||last!==8&&last!==9)reset();elapsed=0;last=k}
  const tick=dt>1?0:dt
  elapsed+=tick
  stage.visible=k>=6&&!free;split=drive&&stage.visible
  sky.material.uniforms.dawn.value=stage.visible&&!cover?.69:1
  if(!stage.visible)return false
  const small=camera.aspect<1
  fleet.visible=!cover&&!inspect;prop.visible=!cover;scout.root.visible=sc.visible=!inspect
  platform.root.visible=pc.visible=beam.visible=cover
  hangar.visible=sentry.visible=cover
  camera.clearViewOffset();camera.fov=small?54:45;camera.updateProjectionMatrix()
  if(cover){
   const u=1-(1-clamp(elapsed/3.2,0,1))**2
   const z=-3.4+u*3.4
   const hero=platform.root
   hero.position.set(.05+.68*(1-u),height(0,z),z);hero.rotation.y=-.59
   platform.update(u*3.48,t)
   pc.position.copy(hero.position);pc.position.y+=.018;pc.rotation.z=-.59
   scout.root.position.set(2.6,height(2.6,-5.2),-5.2);scout.root.rotation.y=-.86
   scout.update(0,t)
   const d=small?5.4:2.88
   camera.position.set(.14,.82-.22*u,d-.53*(1-u))
   aim.set(small?-.22:-.37,.65,z*.58)
   camera.setViewOffset(innerWidth,innerHeight,small?0:-innerWidth*.067,innerHeight*(small?.166:.046),innerWidth,innerHeight)
   const a=hero.position.clone().add(V(-.16,.93,.17)),b=V(-1.55+.97*Math.sin(t*1.42),.12,z+1.6),v=b.clone().sub(a)
   beam.position.lerpVectors(a,b,.5);beam.scale.y=v.length();beam.quaternion.setFromUnitVectors(up,v.normalize())
  }else{
   if(drive){
    const steering=input.x||0,power=input.y||0
    if(steering||power)auto=false
    if(auto)yaw=Math.atan2(prop.position.x-x,Math.max(.1,19.75-dist))
    else yaw=clamp(yaw+steering*tick*1.55,-1.23,1.23)
    const speed=auto?.91:power*1.06
    if(!near&&elapsed>1.95){
     dist=clamp(dist+speed*Math.cos(yaw)*tick,0,18.9)
     x=clamp(x+speed*Math.sin(yaw)*tick,-2.2,2.7)
     rolling+=speed*tick
    }
    near=Math.hypot(20.1-dist,prop.position.x-x)<1.48
    if(near&&!arrived){arrived=true;input.arrive?.()}
   }
   if(inspect&&!near){x=1.39;dist=18.74;yaw=.16}
   const r=scout.root,ramp=1.65*(1-ease(elapsed,0,1.95)),z=2.5-dist+(drive?ramp:inspect?0:1.65)
   const lift=Math.max(0,z-2.5)*.4
   r.position.set(x,height(x,z)+.018+lift,z);r.rotation.set(-.38*ease(lift,0,.16),Math.PI-yaw,0);scout.update(rolling+(drive?1.65-ramp:0),t)
   if(title||k===7){
    const pan=k===7?ease(elapsed,0,1.83):0
    const d=small?3.22:1.82
    camera.position.set(x+1.53+4.2*pan,.95+1.45*pan,z-d-pan*2.36)
    aim.set(x+(small?-.13:.04),1.016,z+.19+pan*1.52)
    camera.setViewOffset(innerWidth,innerHeight,small?0:-innerWidth*.112,innerHeight*(small?.147:.034),innerWidth,innerHeight)
   }else if(drive){
    camera.position.set(x-1.14,1.05+lift,z+2.2);aim.set(x+.03,.48+lift,z-.44)
    camera.setViewOffset(innerWidth,innerHeight,small?innerWidth*.066:innerWidth*.27,innerHeight*(small?.018:.015),innerWidth,innerHeight)
    lens.position.set(x+Math.sin(yaw)*.44,r.position.y+.57,z-Math.cos(yaw)*.44)
    lens.lookAt(x+Math.sin(yaw)*5,.14,z-Math.cos(yaw)*5);lens.aspect=small?camera.aspect/.33:camera.aspect*.46;lens.updateProjectionMatrix()
   }else{
    camera.position.set(prop.position.x-.27,.55,prop.position.z+(small?1.62:1.16));aim.copy(prop.position).add(V(0,.215,0))
    camera.setViewOffset(innerWidth,innerHeight,small?0:-innerWidth*.105,innerHeight*(small?.14:.016),innerWidth,innerHeight)
   }
  }
  sc.position.copy(scout.root.position);sc.position.y+=.012
  sc.rotation.z=scout.root.rotation.y
  particles.forEach(([p,n,w],i)=>{
   p.visible=cover&&i<(q?23:10)
   if(!p.visible)return
   const u=(n+t*.12)%1
   p.position.set(platform.root.position.x+w*2.6-.7-u*.55,.16+u*.91,platform.root.position.z-1-u*1.5)
   p.scale.setScalar(1.5+u*2.34);p.material.opacity=Math.sin(u*Math.PI)*(.42+.3*(1-ease(elapsed,1,5)))
  })
  camera.lookAt(aim);camera.updateMatrixWorld();sky.position.copy(camera.position)
  return true
 }
 function inset(renderer){
  if(!split)return
  const {width:w,height:h}=renderer.domElement,small=w<h
  const view=small?[0,Math.round(.55*h),w,Math.round(.33*h)]:[Math.round(.54*w),0,Math.round(.46*w),h]
  renderer.setScissorTest(true);renderer.setScissor(...view);renderer.setViewport(...view)
  renderer.shadowMap.autoUpdate=false
  renderer.render(scene,lens)
  renderer.shadowMap.autoUpdate=true
  renderer.setScissorTest(false);renderer.setViewport(0,0,w,h)
 }
 return {update,inset,reset,drive(){auto=true},get state(){return {auto,near,dist,x,yaw,elapsed}}}
}