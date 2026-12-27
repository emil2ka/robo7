import * as T from 'three'
import {landscape,water} from '../core/landscape.js'
import {makeRig} from '../core/rig.js'
import {V,add,batch,contact,material,puffs,ring,ROBOT,HUMAN,OK,clamp,damp,lerp,smooth,random,ribbon} from '../core/kit.js'
import {makeKzScout,makeTrolley} from '../machines/kzscout.js'
import {makeArgo} from '../machines/argo.js'
import {makePlatform} from '../platform.js'
import {makeSoldier as makeMannequin,makeShield} from '../machines/people.js'
import {comparison,compareButton,names} from './ch2-spec.js'
import {makeDive} from './ch2-dive.js'

const pi=Math.PI
const terrain=(x,z)=>.72-2.18*smooth(Math.abs(z)+Math.max(0,Math.abs(x)-14)*.43,13,2)+
 Math.max(0,Math.hypot(x,z)-23)*.065*(1+Math.sin(x*.21+z*.085))
function cityBlock(scene){
 const group=new T.Group(),b=batch(),stone=material(0x998e7a),lime=material(0xbab5a5),glass=material(0x37404a,.47,.36),asphalt=material(0x494945),points=[]
 scene.add(group)
 b.box(asphalt,0,.71,0,14,.1,78,.02)
 for(let z=-16;z<18;z+=3)b.box(lime,-1.03,.764,z,.084,.007,1.5,.002)
 for(const s of [-1,1]){
  b.box(stone,s*4,.81,0,1.9,.15,39)
  for(let n=0;n<5;n++){
   const z0=n*7-14,w=s>0?4.5:3.92,h=4.8+(n%3)*1.65
   if(n===3&&s===1)continue
   b.box(n%2?stone:lime,s*(w+1.64),.77+h/2,z0,3.28,h,6.69,.054)
   b.box(glass,s*(w+1.64),.77+h,z0,3.49,.23,6.92)
   for(let y=2.23;y<h+.3;y+=2.47)for(const z of [-2.18,0,2.18]){
    b.box(glass,s*(w-.018),y,z0+z,.073,1.27,1.39,.02)
    b.box(stone,s*(w-.125),y-.67,z0+z,.29,.107,1.48)
   }
   for(let z=-3.32;z<3.33;z+=.105)for(let y=.89;y<h+.77;y+=.136){
    if(Math.abs(z-Math.round(z/2.18)*2.18)<.71&&Math.abs(y-2.23-Math.round((y-2.23)/2.47)*2.47)<.65)continue
    points.push(w*s-.09*s,y,z0+z)
   }
  }
 }
 // Данные оператора повторяют проёмы на фасаде, контур обочины и участок завала.
 for(let z=-15;z<16;z+=.1)for(const x of [-3,-1.03,3])points.push(x,.787,z)
 const rand=random(2)
 for(let i=0;i<19;i++){
  const x=-2.48+rand()*.82,z=1+rand()*2.6,h=.19+rand()*.54
  b.box(stone,x,.76+h/2,z,.46,h,.52,.04,rand()*2)
  for(let j=0;j<32;j++)points.push(x+rand()*.42-.21,.78+h,z+rand()*.45-.23)
 }
 b.done(group,false).forEach(o=>o.receiveShadow=true)
 const mark=ring(group,ROBOT,1.65,.041);mark.position.set(-2.05,.81,2.21)
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
 const front={value:0},cloud=new T.Points(geo,new T.PointsMaterial({color:ROBOT,size:.036,opacity:.95,toneMapped:false,transparent:true,depthWrite:false}))
 cloud.material.onBeforeCompile=shader=>{
  shader.uniforms.front=front
  shader.vertexShader='uniform float front;\n'+shader.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\n if(position.z>front)gl_Position.w=-1.;')
 }
 group.add(cloud)
 const trolley=makeTrolley(),dummy=makeMannequin({pose:'lie'}).root
 trolley.root.add(dummy);dummy.position.y=.303;group.add(trolley.root);contact(trolley.root,1.24,3.55)
 dummy.traverse(o=>o.castShadow=false)
 trolley.root.traverse(o=>{if(o.isMesh&&o.geometry.attributes.position.count<3500)o.castShadow=false})
 return {group,trolley,mark,update(pos,dist,age,free){
  front.value=pos.z+2+smooth(age,0,7)*6
  mark.visible=front.value>1
  trolley.root.visible=!free
  if(!free){trolley.root.position.set(pos.x,pos.y,pos.z-1.932);trolley.update(dist,age)}
 }}
}

const goals=['Проедь по улице к кольцу у завала.','Доведи платформу до кольца между щитами.','Переплыви водоём и выйди на другой берег к кольцу.','Найди ящик на дне по эху и подойди к нему.']
const driveIDs=['city','range','swim','dive']
const startZ=[-8,15,-14,-5],endZ=[2,15,14,2],finishX=[-1,-7,0,0],baseY=[.76,.72,.72,1.08],rise=[.32,.68,.85,0]
export async function makeField(env,steps){
 const {api}=env,scene=new T.Scene(),camera=new T.PerspectiveCamera()
 const land=await landscape(env,scene,{time:'dawn',size:95,segments:126,grass:4800,grassArea:34,height:terrain,shadow:8,
  road:'min(smoothstep(1.8,3.4,abs(p.y-15.)),smoothstep(2.,3.7,abs(p.x)))',
  clear:(x,z)=>terrain(x,z)<.36||Math.abs(x)<2.25||Math.abs(z-15)<2.1})
 land.ground.customProgramCacheKey=()=> 'ch2-road'
 const skyFog=scene.fog,area=new T.Group(),grass=scene.children.find(o=>o.isInstancedMesh)
 area.add(...scene.children.slice());scene.add(area)
 await env.breathe()
 const fill=new T.DirectionalLight(0xfff6e4,1.15);fill.position.set(2.8,4,-2.8);area.add(fill)
 const town=cityBlock(scene),range=new T.Group(),lake=water(area,88,28)
 scene.add(range)
 for(const z of [12.65,17.35]){
  const shield=makeShield().root;shield.position.set(-7,.72,z);shield.rotation.y=pi*.5;range.add(shield);contact(shield,2,1.25)
 }
 for(const s of [-1,1]){
  const rut=ribbon(range,0x392a1c,{width:.31,op:.35,height:terrain,lift:.01})
  rut.set([[-21,15+s*.48],[21,15+s*.48]])
  const shore=ribbon(area,0x3a2a1c,{width:.34,op:.34,height:terrain,lift:.034})
  shore.set(Array.from({length:150},(_,j)=>[s*.76,-20+40*j/149]))
 }
 const dust=puffs(scene,16),spray=puffs(scene,18,{color:0xe1ecea,drag:1.1,grow:1.3,rise:.16})
 const dest=ring(scene,HUMAN,1.12,.094)
 const models=[],look=V(),shadow=[],rig=makeRig(camera,{floor:(x,z)=>i===3?0:Math.max(terrain(x,z),0)})
 let dive,i=0,model,pos,yaw,velocity,dist,timer,tele,won,free,wet=false,emitAt=0
 let angle=0,left=0,right=0
 const wheels={distL:0,distR:0},puff={size:.46,life:1.4,op:.24},splash={size:.28,life:.7,op:.61},autoPose={},manualPose={}
 function choose(index){
  i=index
  if(!models[i]){
   if(i===3){dive=makeDive(scene,api);models[i]=dive.model}
   else{
    const m=[makeKzScout,makePlatform,makeArgo][i]()
    models[i]=m;scene.add(m.root)
    shadow[i]=contact(m.root,[1.1,2.24,3.4][i],[1.41,2.97,5][i],.83)
    m.root.traverse(o=>{if(o.isMesh&&o.geometry.attributes.position.count<2800)o.castShadow=false})
   }
  }
  models.forEach((m,j)=>m.root.visible=i===j)
  area.visible=i!==3;range.visible=i===1;town.group.visible=i===0
  if(dive){dive.group.visible=i===3;dive.reset()}
  scene.fog=i===3?dive.fog:skyFog;scene.background=i===3?dive.background:null
  scene.environmentIntensity=i===3?.19:.55
  land.land.visible=i!==0;lake.mesh.visible=i===2
  if(grass)grass.visible=i!==0
  model=models[i];pos=model.root.position
 }
 function reset(on){
  free=on;dist=velocity=timer=tele=emitAt=left=right=0;won=wet=false
  dust.clear();spray.clear();dive?.reset()
  pos.set(i===1?8:0,baseY[i],startZ[i])
  yaw=i===1?-pi/2:0;angle=yaw*180/pi+180
  model.root.rotation.set(0,yaw,0,'YXZ')
  dest.position.set(finishX[i],baseY[i]+.041,endZ[i]);dest.visible=on&&i!==3;dest.material.color.setHex(HUMAN)
  Object.assign(autoPose,{at:look,az:[63,-38,54,117][i],el:[17,11,12,11][i],d:[3.66,2.85,5,2.54][i],fov:46,x:i===3?.005:.126,y:.065,sway:3,
   m:{d:[4.08,5.85,10.4,6.35][i],fov:i===0?65:46,x:i===3?-.245:0,y:.16}})
  Object.assign(manualPose,{at:look,az:angle,el:i===3?9:19,d:[2.36,3.85,6.35,2.9][i],fov:51,x:i===3?-.09:0,y:-.035,
   m:{x:i===3?-.25:0,y:.08,d:[3.32,5.2,7.8,4.28][i]}})
  rig.snap(on?manualPose:autoPose)
  if(on)api.goal('*'+names[i]+'* · '+goals[i]+' Стрелки или WASD.')
 }
 function drive(dt,input){
  const v=[2.65,3.3,wet?1.39:5.55,1.42][i]
  velocity=damp(velocity,won?0:input.y*v,wet?2.1:5.3,dt)
  const da=won?0:-input.x*dt*(wet?1:1.54)
  yaw+=da
  const x=pos.x,z=pos.z
  pos.x=clamp(x+Math.sin(yaw)*velocity*dt,i===0?-1.06:-11,i===0?2.3:11)
  pos.z=clamp(z+Math.cos(yaw)*velocity*dt,i===1?13.7:i===3?-8:-17,i===1?16.3:i===3?8:17)
  const dd=Math.hypot(pos.x-x,pos.z-z)*Math.sign(velocity)
  left+=dd-da*(i===2?.761:.258);right+=dd+da*(i===2?.761:.258);dist+=dd
  const remaining=Math.hypot(pos.x-finishX[i],pos.z-endZ[i])
  if(!won&&remaining<(i===3?1.75:1.05)){
   won=true;dest.material.color.setHex(OK);api.sfx('ok')
   const best=api.record('garage.'+driveIDs[i],+timer.toFixed(1)).best
   api.goal('*Принято.* '+(i===3?'Ящик найден. ':'Маршрут пройден. ')+'Время '+timer.toFixed(1)+' с. Рекорд '+best+' с.')
  }
  if((tele-=dt)<=0){
   tele=.15
   api.hud({'СКОРОСТЬ':(Math.abs(velocity)*3.6).toFixed(1)+' км/ч','ДО ЦЕЛИ':remaining.toFixed(1)+' м','ВРЕМЯ':timer.toFixed(1)+' с'})
  }
  angle=damp(angle,yaw*180/pi+180,6,dt);manualPose.az=angle
 }
 function auto(age,dt){
  const old=dist
  if(i===0){
   dist=15*smooth(age,0,15);pos.z=-8+dist
   autoPose.az=48+37*smooth(age,1.5,9)
   autoPose.m.az=29+9*smooth(age,.5,11)
  }else if(i===1){
   dist=16*smooth(age,0,12);pos.x=8-dist
   autoPose.az=-51+24*smooth(age,0,10)
  }else if(i===2){
   // Сопряжение равномерного плавания с разгоном на берегу.
   dist=age<4?5*smooth(age,0,4)+1.39*age:10.56+1.39*Math.min(age-4,5)+11.49*smooth(age,8,13)
   pos.z=-14+dist;autoPose.az=43+61*smooth(age,1,12)
  }else{
   dist=5.26*smooth(age,1.2,9);pos.z=-5+dist
   pos.y=1.02+3.3*(1-smooth(age,0,4.3))+.053*Math.sin(age*1.86)
   autoPose.az=58+65*smooth(age,.6,8)
   autoPose.el=-5+19*smooth(age,.8,4.6);autoPose.d=3.44-.9*smooth(age,1.5,4.6)
  }
  velocity=dt?(dist-old)/dt:0;left=right=dist
 }
 const trawl=new T.Group(),rack=batch(),steel=material(0x54584d,.59,.57),rubber=material(0x292b29)
 for(const s of [-1,1]){
  rack.bar(steel,V(.36*s,.21,.49),V(.61*s,.2,1.31),.049)
  for(let j=0;j<5;j++)rack.cyl(rubber,s*(.23+j*.095),.205,1.31,.2,.081,22,'x')
  rack.cyl(steel,s*.407,.205,1.31,.067,.58,12,'x')
 }
 rack.done(trawl)
 let tool=false,thermal=false
 const heat=new T.ShaderMaterial({
  vertexShader:`varying vec3 n;
   void main(){
    vec4 p=vec4(position,1.);n=normal;
    #ifdef USE_INSTANCING
     p=instanceMatrix*p;n=mat3(instanceMatrix)*n;
    #endif
    n=normalMatrix*n;gl_Position=projectionMatrix*modelViewMatrix*p;
   }`,
  fragmentShader:`varying vec3 n;void main(){float g=dot(normalize(n),vec3(.36,.44,.68));
  gl_FragColor=vec4(vec3(.54+.43*g),1.);}`
 })
 const originals=new Map()
 function appearance(){
  if(!models[1])return
  const hero=models[1].root
  if(!trawl.parent)hero.add(trawl)
  trawl.visible=tool
  hero.getObjectByName('platm__turret_yaw').visible=!tool
  if(thermal){
   hero.traverse(o=>{if(o.isMesh&&!o.material.transparent&&!originals.has(o)){
    originals.set(o,o.material);o.material=heat
   }})
  }else{
   for(const [o,m] of originals)o.material=m
   originals.clear()
  }
 }
 function labels(){
  if(i===1){
   const lab=(name,title,text)=>({node:model.root.getObjectByName('platm__'+name),title,text})
   return [lab('oeb','Оптика','Наблюдение'),lab('rpg','Пакет труб','Штатный модуль'),lab('muzzle_1','ПКТМ','Штатный модуль')]
  }
  if(i===0)return [{node:town.trolley.root,offset:[0,.27,0],title:'Тележка с лебёдкой',text:'Условная модель'}]
  if(i===2)return [{node:model.nodes.wheel_L1,title:'Колёса',text:'Движение вплавь'}]
  return []
 }
 function enter(id,{dir}){
  choose(steps[id].machine)
  tool=thermal=false;appearance();reset(false)
  if(dir<0)timer=16
 }
 function update(t,dt,c){
  timer+=dt
  if(free)drive(dt,c.input)
  else auto(timer,dt)
  const root=model.root
  root.rotation.y=yaw
  if(i===3){
   if(free){pos.y=1.03+.044*Math.sin(t*1.4);manualPose.el=damp(manualPose.el,won?28:10,2.2,dt)}
   dive.update(t,dt,timer,dist,c.q)
  }else{
   if(i===0)town.update(pos,dist,timer,free)
   if(i===2){
    lake.update(t)
    const y=terrain(pos.x,pos.z),u=smooth(y,-.26,-.66)
    wet=y<-.31
    pos.y=Math.max(y,-.44)+u*(.04*Math.sin(t*2)+.015*Math.sin(t*3.7))
    const dz=1.16*Math.cos(yaw)
    const slope=Math.atan2(terrain(pos.x,pos.z-dz)-terrain(pos.x,pos.z+dz),2.32)
    root.rotation.x=slope*(1-u)+u*.025*Math.sin(t*1.91)
    root.rotation.z=u*.031*Math.sin(t*1.17)
    shadow[i].visible=!wet
   }
   wheels.distL=left;wheels.distR=right
   model.update(dist,t,wheels)
   if(Math.abs(velocity)>.18&&timer>emitAt){
    emitAt=timer+(c.q?.09:.18)
    const s=Math.sin(yaw),co=Math.cos(yaw),width=i===0?.26:i===1?.49:.8
    for(let a=-1;a<=1;a+=2){
     const x=pos.x+a*width*co-width*s,z=pos.z-a*width*s-width*co
     if(wet)spray.emit(x,.035,z,splash)
     else if(i!==0)dust.emit(x,pos.y+.03,z,puff)
    }
   }
   dust.update(dt);spray.update(dt);land.focus(pos.x,pos.z)
  }
  look.copy(pos);look.y+=rise[i]
  if(!free&&i===0)look.z-=.77
  if(!free&&i===3)look.z+=.86*smooth(timer,4,9)
  rig.update(dt,t)
  if(i===0&&(camera.position.x< -3.54||camera.position.x>4.14)){
   camera.position.x=clamp(camera.position.x,-3.54,4.14);camera.lookAt(look);camera.updateMatrixWorld()
  }
  if(i!==3)land.update(t,c.q,camera)
 }
 const restart={id:'restart',type:'button',label:'Сначала'}
 return {scene,camera,enter,update,labels,freePlot:true,free:()=>true,
  setFree(on){tool=thermal=false;appearance();reset(on)},
  controls(){return [{...restart,label:'Повторить'},{id:'drive',type:'button',label:i===3?'Найти ящик':'Управлять'}]},
  freeControls(){
   const list=[restart,compareButton]
   if(i===1)list.push({type:'toggle',id:'tool',label:tool?'Штатный модуль':'Трал',value:tool},{type:'toggle',id:'thermal',label:'Тепловизор',value:thermal})
   return list
  },
  control(k){
   if(k==='restart')reset(free)
   if(k==='compare')api.open('html',comparison)
   if(k==='tool'||k==='thermal'){
    if(k==='tool')tool=!tool
    else thermal=!thermal
    appearance();api.refresh()
    api.toast(k==='tool'?(tool?'Трал · условная модель':'Штатный модуль'):(thermal?'Условная тепловая картина':'Вид в цвете'))
   }
   if(k==='drive')document.querySelector('[data-key="KeyG"]').click()
  },
  quality(q){land.quality(q)},
  orbit(dx,dy){rig.orbit(dx,dy)},zoom(k){rig.zoom(k)},
  plot(g,w,h,id,t,pal){if(i===3)dive.plot(g,w,h,id,t,pal)},
  dispose(){thermal=false;appearance();heat.dispose()}
 }
}
