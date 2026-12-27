import * as T from 'three'
import {createSharedControlSim} from '../algo/route.js'
import {V,HUMAN,ROBOT,TRUTH,add} from '../core/kit.js'

function arrow(parent,color){
 const shape=new T.Shape()
 shape.moveTo(0,-.085);shape.lineTo(.69,-.085);shape.lineTo(.69,-.29)
 shape.lineTo(1,0);shape.lineTo(.69,.29);shape.lineTo(.69,.085);shape.lineTo(0,.085)
 const mat=new T.MeshBasicMaterial({color,toneMapped:false,depthTest:false,depthWrite:false,transparent:true,side:T.DoubleSide})
 const mesh=add(parent,new T.ShapeGeometry(shape).rotateX(-Math.PI/2),mat)
 mesh.renderOrder=8
 return (x,z,vx,vz)=>{
  const length=Math.hypot(vx,vz)
  mesh.visible=length>.04;mesh.position.set(x,1,z)
  mesh.scale.x=Math.max(.72,length*.68);mesh.rotation.y=-Math.atan2(vz,vx)
 }
}

export function pilot(scene,api,rig,a){
 const root=new T.Group();scene.add(root)
 const order=arrow(root,HUMAN),correction=arrow(root,ROBOT)
 const rayGeo=new T.BufferGeometry(),points=new T.BufferAttribute(new Float32Array(90),3)
 rayGeo.setAttribute('position',points)
 const fan=new T.LineSegments(rayGeo,new T.LineBasicMaterial({color:ROBOT,toneMapped:false,transparent:true,opacity:.65}))
 fan.frustumCulled=false;root.add(fan)
 const trail=new T.BufferGeometry(),tape=new T.BufferAttribute(new Float32Array(3601*6),3),indices=[]
 for(let i=0;i<7200;i+=2)indices.push(i,i+1,i+2,i+2,i+1,i+3)
 trail.setAttribute('position',tape);trail.setIndex(indices)
 const path=add(root,trail,new T.MeshBasicMaterial({color:TRUTH,side:T.DoubleSide,toneMapped:false}))
 path.frustumCulled=false
 const command=V()
 let sim,acc=0,enabled=true,auto=false,contact=false,bumps=0,elapsed=0
 function reset(play=false){
  sim=createSharedControlSim({preset:'convex',robotSizeM:1,assistEnabled:enabled,maxSteps:3600,dt:1/30})
  const s=sim.state
  a.x=s.x;a.z=s.y;a.distance=a.angle=elapsed=bumps=acc=0
  auto=play;contact=false;fan.visible=false;trail.setDrawRange(0,0)
  order(s.x-24,s.y-16,4,0);correction(0,0,0,0)
 }
 function step(input){
  const s=sim.state
  if(s.done)return
  const n=Math.hypot(input.x,input.y)
  if(n>.1&&auto){auto=false;api.hintNow()}
  if(n<=.1&&!auto)return
  const x=s.x,z=s.y,prev=s.collisions
  // Координаты экрана соответствуют плану площадки, вверх — отрицательная ось Z.
  command.vx=input.x*4/Math.max(n,1);command.vy=-input.y*4/Math.max(n,1)
  sim.step(auto?null:command);elapsed+=1/30
  const out=s.lastAssist,hit=s.collisions!==prev
  if(hit&&!contact){
   bumps++;rig.kick(.055);api.sfx('bad')
   api.toast('Стена на пути. Измени направление или включи помощь.')
   api.refresh()
  }
  contact=hit
  const X=x-24,Z=z-16
  order(X,Z,out.command.vx,out.command.vy)
  correction(X+.68*out.command.vx,Z+.68*out.command.vy,out.correction.vx,out.correction.vy)
  fan.visible=enabled
  for(let i=0;i<15;i++){
   points.setXYZ(i*2,X,.36,Z)
   points.setXYZ(i*2+1,X+Math.cos(out.rayAngles[i])*out.rays[i],.26,Z+Math.sin(out.rayAngles[i])*out.rays[i])
  }
  points.needsUpdate=true
  a.x=s.x;a.z=s.y;a.angle=s.heading
  const dist=Math.hypot(s.x-x,s.y-z)
  if(dist>0){
   a.distance+=dist
   const j=(s.path.length-2)*2,dx=(s.y-z)/dist*.086,dz=(x-s.x)/dist*.086
   if(!j){tape.setXYZ(0,X+dx,.04,Z+dz);tape.setXYZ(1,X-dx,.04,Z-dz)}
   tape.setXYZ(j+2,s.x-24+dx,.04,s.y-16+dz);tape.setXYZ(j+3,s.x-24-dx,.04,s.y-16-dz)
   tape.needsUpdate=true;trail.setDrawRange(0,(j+2)*3)
  }
  if(s.done){
   api.sfx(s.reached?'ok':'relay')
   if(s.reached&&a.free&&!auto){
    const rec=api.record('route-drive-'+enabled,Math.round(elapsed*100)/100)
    api.goal('Финиш. Лучшее время · '+rec.best+' с')
   }else api.toast(s.reached?'Машина у цели. Белый след показывает реальный путь.':'Время заезда вышло. Начни снова.')
   api.refresh()
  }
 }
 return {root,reset,
  update(dt,input){acc+=dt;while(acc>=1/30){step(input);acc-=1/30}},
  controls:()=>[{type:'toggle',id:'help',label:'Помощь робота',value:enabled},{type:'button',id:'reset',label:'Заново'}],
  nums:()=>[{v:bumps,l:'столкновений в этом заезде'}],
  hud:()=>api.hud({'СТОЛКНОВЕНИЯ':bumps,'ВРЕМЯ':elapsed.toFixed(1)+' с'}),
  control(k,v){if(k==='help'){enabled=!!v;sim.state.assistEnabled=enabled;fan.visible=false;correction(0,0,0,0)}else reset()},
  hint:()=>auto||sim.state.done?'К вопросу':undefined,
  space(){if(auto||sim.state.done)return false;enabled=true;reset(true);return true},
  who:()=>enabled?'both':'human',funcs:()=>enabled?'bh---':'hh---'
 }
}
