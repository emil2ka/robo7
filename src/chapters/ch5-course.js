import * as T from 'three'
import {V,clamp,ease,smooth,damp,batch,material,random,canvasTexture,contact,puffs,ring,HUMAN,TRUTH} from '../core/kit.js'
import {landscape} from '../core/landscape.js'
import {makeRig} from '../core/rig.js'
import {makeAvant} from '../machines/avant.js'
import {makeRobas} from '../machines/robas.js'
import {makeCrusher} from '../machines/crusher.js'
import {makeWolf} from '../machines/mrk002.js'

const LANE_X={avant:-24,robas:-8,crusher:8,wolf:24}
const BOTS={avant:'AvantGuard',robas:'Robas',crusher:'Crusher',wolf:'«Волк-2»'}
const LANES={avant:'Ров',robas:'Лестница',crusher:'Валуны',wolf:'Завал'}
const SPECS={
 avant:{span:1.14,halfW:.78,speed:2.7,start:-5.2,end:5.2,contact:[2.1,3.3],scale:1},
 robas:{span:.48,halfW:.34,speed:1.75,start:-3.8,end:4.4,contact:[1.05,1.45],scale:1},
 crusher:{span:1.71,halfW:1.18,speed:3.3,start:-6.2,end:6.4,contact:[2.9,5.0],scale:1},
 wolf:{span:1.28,halfW:.73,speed:2.55,start:-5.4,end:5.4,contact:[2.0,3.2],scale:1}
}

// Профили 4 препятствий: ров, лестница, валуны, каменный завал.
const BOULDERS=[
 [-1.25,-3.6,.72,.38],[1.18,-2.5,.82,.44],[-1.15,-1.1,.88,.50],[1.22,.1,.78,.46],
 [-1.18,1.35,.85,.48],[1.15,2.6,.90,.52],[-1.22,3.8,.76,.42],[1.24,4.9,.68,.35],
 [.05,-1.9,.55,.24],[-.12,.7,.62,.28],[.15,3.2,.58,.25],[-2.35,-2.2,.65,.34],
 [2.4,-1.3,.74,.40],[-2.45,2.0,.72,.38],[2.35,3.5,.68,.36]
]
const RUBBLE=[
 [-.78,-2.2,.95,.28],[.76,-1.6,.90,.32],[-.72,-.7,1.05,.46],[.80,-.1,1.00,.52],
 [-.74,.55,1.08,.56],[.72,1.25,.98,.48],[-.76,2.0,.92,.36],[.78,2.6,.85,.26],
 [0,-.3,1.2,.44],[.15,.9,1.15,.48],[-1.9,.2,.85,.42],[1.95,.5,.9,.45]
]

function stepHeight(z){
 // 8 ступеней: z = -1.6 .. +1.28 (шаг 0.36 м, подъём 0.15 м), площадка +1.28..+5.0, съезд +5.0..+8.5
 if(z<-1.6)return 0
 if(z<1.28){
  const k=(z+1.6)/.36,i=Math.floor(k),f=k-i
  return i*.15+smooth(f,.0,.22)*.15
 }
 if(z<5.0)return 1.2
 if(z<8.5)return 1.2*(1-smooth(z,5.0,8.5))
 return 0
}

function surfaceY(lane,lx,z){
 if(lane==='avant'){
  // Ров шириной 1.85 м (-0.92..+0.92) глубиной 0.85 м
  const az=Math.abs(z)
  if(az<.82)return -.85
  if(az<1.02)return -.85*(1-smooth(az,.82,1.02))
  return 0
 }
 if(lane==='robas')return stepHeight(z)
 if(lane==='crusher'){
  let h=0
  for(let i=0;i<BOULDERS.length;i++){
   const b=BOULDERS[i],dx=lx-b[0],dz=z-b[1],r=b[2],d2=(dx*dx+dz*dz)/(r*r)
   if(d2<1){const v=b[3]*Math.sqrt(1-d2);if(v>h)h=v}
  }
  return h
 }
 // wolf: гребень завала + отдельные камни
 let h=Math.exp(-(((z-.25)/2.5)**2))*.42
 for(let i=0;i<RUBBLE.length;i++){
  const r=RUBBLE[i],dx=lx-r[0],dz=z-r[1],rad=r[2],d2=(dx*dx+dz*dz)/(rad*rad)
  if(d2<1){const v=r[3]*(1-d2*.72);if(v>h)h=v}
 }
 return h
}

function rockGeo(rx,ry,rz,seed){
 const g=new T.IcosahedronGeometry(1,2),p=g.attributes.position
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i),z=p.getZ(i)
  const n1=Math.sin(x*3.9+z*2.7+seed)*Math.cos(y*4.3-x*2.1)
  const n2=Math.sin(z*7.1-y*5.3+seed*.7)*.12
  const k=.82+.24*Math.abs(n1)+n2
  const flat=y<0?.28:1
  p.setXYZ(i,x*rx*k,y*ry*k*flat,z*rz*k)
 }
 g.computeVertexNormals()
 return g
}

function buildObstacles(scene){
 const concreteTex=canvasTexture(512,512,g=>{
  const rand=random(407)
  g.fillStyle='#9a988e';g.fillRect(0,0,512,512)
  for(let i=0;i<9000;i++){
   const c=116+(rand()*50|0)
   g.fillStyle=`rgba(${c},${c-2},${c-8},.34)`
   g.fillRect(rand()*512,rand()*512,2+rand()*6,2+rand()*6)
  }
  g.strokeStyle='rgba(44,42,38,.28)';g.lineWidth=3
  for(let y=0;y<512;y+=128){g.beginPath();g.moveTo(0,y);g.lineTo(512,y);g.stroke()}
 })
 concreteTex.wrapS=concreteTex.wrapT=T.RepeatWrapping;concreteTex.repeat.set(2,2)
 const rockTex=canvasTexture(256,256,g=>{
  const rand=random(912)
  g.fillStyle='#787165';g.fillRect(0,0,256,256)
  for(let i=0;i<4500;i++){
   const c=84+(rand()*62|0)
   g.fillStyle=`rgba(${c},${c-4},${c-12},.38)`
   g.fillRect(rand()*256,rand()*256,2+rand()*7,2+rand()*5)
  }
  g.strokeStyle='rgba(36,33,28,.35)';g.lineWidth=1.5
  for(let i=0;i<42;i++){
   const x=rand()*256,y=rand()*256
   g.beginPath();g.moveTo(x,y);g.lineTo(x+(rand()-.5)*60,y+(rand()-.5)*40);g.stroke()
  }
 })
 rockTex.wrapS=rockTex.wrapT=T.RepeatWrapping
 const concrete=material(0xdcd8cc,.05,.86,{map:concreteTex,bumpMap:concreteTex,bumpScale:.04})
 const darkConc=material(0x9a978d,.06,.92,{map:concreteTex})
 const pitConc=material(0x636159,.06,.95,{map:concreteTex})
 const stoneA=material(0xe2d8c5,.04,.94,{map:rockTex,bumpMap:rockTex,bumpScale:.06})
 const stoneB=material(0xc2b8a6,.05,.93,{map:rockTex,bumpMap:rockTex,bumpScale:.06})
 const iron=material(0x454946,.55,.55),marker=material(0xd5d2c6,.05,.82)

 const b=batch()

 // 1. Дорожка AvantGuard: бетонный ров
 const ax=LANE_X.avant
 b.box(concrete,ax,-.06,-4.7,4.2,.14,7.4,.03)
 b.box(concrete,ax,-.06,4.7,4.2,.14,7.4,.03)
 // Стенки, дно и рёбра жёсткости рва
 b.box(pitConc,ax,-.46,-.99,4.2,.86,.16,.02)
 b.box(pitConc,ax,-.46,.99,4.2,.86,.16,.02)
 b.box(pitConc,ax,-.88,0,4.2,.12,2.0,.02)
 for(const x of [-1.4,0,1.4])b.box(darkConc,ax+x,-.80,0,.18,.16,1.88,.02)
 // Бордюры и защитные тумбы по краям рва
 for(const s of [-1,1]){
  b.box(darkConc,ax+s*2.22,.16,-4.6,.24,.36,7.4,.03)
  b.box(darkConc,ax+s*2.22,.16,4.6,.24,.36,7.4,.03)
  b.box(iron,ax+s*2.22,-.32,0,.22,1.1,2.2,.02)
 }
 // Белые реперные метки на краях рва (без оранжевого/бирюзового!)
 for(const z of [-1.06,1.06])for(let k=-2;k<=2;k++)b.box(marker,ax+k*.75,.015,z,.38,.02,.08,.005)

 // 2. Дорожка Robas: бетонная лестница
 const rx=LANE_X.robas
 b.box(concrete,rx,-.05,-4.4,3.0,.12,5.6,.025)
 for(let i=0;i<8;i++){
  const h=(i+1)*.15,z=-1.6+i*.36+.18
  b.box(i%2?concrete:darkConc,rx,h*.5,z,2.8,h,.36,.018)
  b.box(iron,rx,h-.012,z-.168,2.78,.024,.03,.004)
 }
 // Верхняя площадка и съезд
 b.box(concrete,rx,.60,3.14,2.8,1.2,3.72,.025)
 // Боковые перила-парапеты лестницы
 for(const s of [-1,1]){
  b.box(darkConc,rx+s*1.52,.18,-4.2,.2,.38,5.2,.025)
  b.box(darkConc,rx+s*1.52,.78,3.14,.2,1.56,3.72,.025)
  for(let i=0;i<8;i++){
   const h=(i+1)*.15+.28,z=-1.6+i*.36+.18
   b.box(darkConc,rx+s*1.52,h*.5,z,.2,h,.38,.02)
  }
 }
 // Пологий съезд после площадки
 for(let i=0;i<10;i++){
  const f=i/10,h=1.2*(1-f),z=5.0+i*.35+.175
  b.box(concrete,rx,h*.5,z,2.8,Math.max(.08,h),.37,.015)
 }

 // 3. Дорожка Crusher: трасса с валунами
 const cx=LANE_X.crusher
 for(const s of [-1,1])for(let z=-6;z<=6;z+=3){
  b.cyl(iron,cx+s*3.1,.32,z,.07,.65,8)
  b.box(marker,cx+s*3.1,.56,z,.12,.12,.12,.01)
 }
 BOULDERS.forEach((o,i)=>{
  const g=rockGeo(o[2],o[3]*1.02,o[2]*.92,200+i*19)
  g.translate(cx+o[0],o[3]*.06,o[1])
  b.geo(i%2?stoneA:stoneB,g)
 })

 // 4. Дорожка «Волк-2»: каменный завал и обломки бетона (без гладкого блина)
 const wx=LANE_X.wolf
 // Бетонные плиты-обломки, образующие гребень завала
 b.box(concrete,wx-.58,.18,-.72,1.65,.24,1.85,.03,.16)
 b.box(concrete,wx+.64,.22,.58,1.55,.26,1.75,.03,-.21)
 b.box(darkConc,wx+.05,.24,.08,2.1,.28,1.4,.03,.08)
 b.box(concrete,wx-.15,.16,1.45,1.8,.22,1.3,.03,-.12)
 RUBBLE.forEach((o,i)=>{
  const g=rockGeo(o[2]*.84,o[3]*.92,o[2]*.8,500+i*23)
  g.translate(wx+o[0],o[3]*.08,o[1])
  b.geo(i%3?stoneB:stoneA,g)
 })
 for(const s of [-1,1])for(let z=-5.5;z<=5.5;z+=2.75){
  b.cyl(iron,wx+s*2.75,.32,z,.065,.64,8)
  b.box(marker,wx+s*2.75,.55,z,.11,.11,.11,.01)
 }

 b.done(scene)
}

function choice(id,value,map){
 return {type:'choice',id,value,options:Object.entries(map).map(([v,label])=>({v,label}))}
}

export async function makeCourse(env){
 const {api}=env,scene=new T.Scene(),camera=new T.PerspectiveCamera()
 const height=(x,z)=>{
  // Выемка под ров на дорожке AvantGuard, чтобы земля не перекрывала дно рва
  const ax=Math.abs(x-LANE_X.avant)
  if(ax<2.15&&Math.abs(z)<1.05){
   const fx=1-smooth(ax,1.8,2.15),fz=1-smooth(Math.abs(z),.8,1.05)
   return -.92*fx*fz
  }
  return Math.max(0,Math.hypot(x*.55,z)-22)*.055*(1+Math.sin(x*.09+z*.12))
 }
 const rig=makeRig(camera,{floor:height})
 const land=await landscape(env,scene,{
  time:'day',size:96,segments:120,grass:5200,shadow:15,grassArea:42,poles:false,
  height,
  clear:(x,z)=>Math.abs(z)<11&&Math.abs(x)<31,
  road:'smoothstep(1.5,3.2,min(min(abs(p.x+24.),abs(p.x+8.)),min(abs(p.x-8.),abs(p.x-24.))))'
 })
 await env.breathe()
 buildObstacles(scene)
 await env.breathe()

 const machines={}
 machines.avant=makeAvant();await env.breathe()
 machines.robas=makeRobas();await env.breathe()
 machines.crusher=makeCrusher();await env.breathe()
 machines.wolf=makeWolf();await env.breathe()

 const shadows={}
 for(const [k,m] of Object.entries(machines)){
  scene.add(m.root)
  shadows[k]=contact(m.root,SPECS[k].contact[0],SPECS[k].contact[1],.72)
  m.root.visible=false
 }

 const dust=puffs(scene,18,{color:0xd8c8a2}),dustOpt={size:.42,life:.85,op:.28}
 const startRing=ring(scene,TRUTH,1.15,.08),finishRing=ring(scene,HUMAN,1.35,.12)
 startRing.visible=finishRing.visible=false

 const aim=V(),sus6=new Array(6).fill(0),susL=new Array(6).fill(0),susR=new Array(6).fill(0)
 let page='avant',botKey='avant',laneKey='avant',free=false
 let zPos=0,xOff=0,dist=0,vel=0,raceTime=0,raceStarted=false,raceDone=false,lastDust=0,hudTime=0,elapsed=0

 function poseFor(k){
  if(k==='avant')return {at:aim,az:54,el:18,d:6.2,fov:36,x:.135,y:.02,sway:1.6,m:{az:46,el:22,d:8.6,x:0,y:.15}}
  if(k==='robas')return {at:aim,az:58,el:20,d:3.45,fov:35,x:.135,y:.02,sway:1.4,m:{az:50,el:24,d:4.8,x:0,y:.15}}
  if(k==='crusher')return {at:aim,az:52,el:19,d:9.5,fov:36,x:.135,y:-.03,sway:1.6,m:{az:46,el:22,d:12.6,x:0,y:.15}}
  return {at:aim,az:54,el:18,d:6.2,fov:36,x:.135,y:.02,sway:1.6,m:{az:48,el:22,d:8.6,x:0,y:.15}}
 }

 function updatePose(t,dt){
  const spec=SPECS[botKey],m=machines[botKey],lx=xOff,wx=LANE_X[laneKey]+lx
  let y=0,pitch=0,roll=0
  const o={}

  if(laneKey==='avant'){
   // Пересечение рва: если центр над рвом, машина опирается на передний и задний край
   const fz=zPos+spec.span,bz=zPos-spec.span
   const hf=surfaceY('avant',lx,fz),hb=surfaceY('avant',lx,bz)
   const fSupport=Math.abs(fz)<.92?surfaceY('avant',lx,zPos+spec.span*.55):hf
   const bSupport=Math.abs(bz)<.92?surfaceY('avant',lx,zPos-spec.span*.55):hb
   // Реальное мостование: гусеницы длиной > 2.2 м удерживают корпус, просадка минимальна
   const dip=Math.max(0,1-Math.abs(zPos)/1.4)
   const noseDip=Math.exp(-(((zPos+.65)/.55)**2))*.075-Math.exp(-(((zPos-.65)/.55)**2))*.065
   y=botKey==='robas'?Math.max(-.42,(hf+hb)*.5):-.05*dip
   pitch=botKey==='robas'?clamp(Math.atan2(hb-hf,spec.span*2),-.45,.45):noseDip
   if(botKey==='robas')o.flipper=.25+.35*dip
  }else if(laneKey==='robas'){
   // Лестница: корпус идёт по линии касательной, флипперы цепляются за ступени
   const fz=zPos+spec.span*.92,bz=zPos-spec.span*.95
   const hf=surfaceY('robas',lx,fz),hb=surfaceY('robas',lx,bz),hc=surfaceY('robas',lx,zPos)
   y=Math.max((hf+hb)*.5,hc)+.035
   pitch=Math.atan2(hb-hf,spec.span*1.87)
   if(botKey==='robas'){
    const climbing=zPos>-2.1&&zPos<1.35
    const crest=zPos>=1.25&&zPos<2.1
    o.flipper=crest?-.14:climbing?.22+.18*Math.sin(zPos*16):.48
   }
  }else if(laneKey==='crusher'){
   // Валуны: длинноходная подвеска отрабатывает неровности, корпус почти ровный
   const wZ=[1.71,0,-1.71],hw=spec.halfW
   const fl=surfaceY('crusher',lx+hw,zPos+spec.span),fr=surfaceY('crusher',lx-hw,zPos+spec.span)
   const bl=surfaceY('crusher',lx+hw,zPos-spec.span),br=surfaceY('crusher',lx-hw,zPos-spec.span)
   const avg=(fl+fr+bl+br)*.25,maxC=Math.max(fl,fr,bl,br)
   const damper=botKey==='crusher'?.24:.58
   y=Math.max(avg*.88,maxC-.24)+.04
   pitch=Math.atan2((bl+br)-(fl+fr),spec.span*4)*damper
   roll=Math.atan2((fl+bl)-(fr+br),hw*4)*damper
   if(botKey==='crusher'){
    for(let side=0;side<2;side++){
     const sx=side===0?hw:-hw
     for(let i=0;i<3;i++){
      const wz=wZ[i],gz=surfaceY('crusher',lx+sx,zPos+wz)
      const hullAtWheel=y-wz*Math.sin(pitch)+sx*Math.sin(roll)
      sus6[side*3+i]=clamp(gz-hullAtWheel,-.32,.30)
     }
    }
    o.sus=sus6
   }
  }else{
   // Завал из камней: гусеница и 6 катков облегают рельеф
   const hw=spec.halfW
   const fl=surfaceY('wolf',lx+hw,zPos+spec.span),fr=surfaceY('wolf',lx-hw,zPos+spec.span)
   const bl=surfaceY('wolf',lx+hw,zPos-spec.span),br=surfaceY('wolf',lx-hw,zPos-spec.span)
   const cl=surfaceY('wolf',lx+hw,zPos),cr=surfaceY('wolf',lx-hw,zPos)
   y=Math.max((fl+fr+bl+br)*.25,(cl+cr)*.5)+.04
   pitch=Math.atan2((bl+br)-(fl+fr),spec.span*4)*.78
   roll=Math.atan2((fl+bl)-(fr+br),hw*4)*.55
   if(botKey==='wolf'){
    for(let i=0;i<6;i++){
     const wz=.915-i*.366
     const hl=y-wz*Math.sin(pitch)+hw*Math.sin(roll),hr=y-wz*Math.sin(pitch)-hw*Math.sin(roll)
     susL[i]=clamp(surfaceY('wolf',lx+hw,zPos+wz)-hl,-.1,.1)
     susR[i]=clamp(surfaceY('wolf',lx-hw,zPos+wz)-hr,-.1,.1)
    }
    o.susL=susL;o.susR=susR
   }
  }

  // Если на валунах или завале выбрана другая машина в «Полигоне» — её подвеска тоже работает
  if(botKey==='crusher'&&laneKey!=='crusher'){
   const wZ=[1.71,0,-1.71],hw=spec.halfW
   for(let side=0;side<2;side++){
    const sx=side===0?hw:-hw
    for(let i=0;i<3;i++){
     const wz=wZ[i],gz=surfaceY(laneKey,lx+sx,zPos+wz)
     const hullAtWheel=y-wz*Math.sin(pitch)+sx*Math.sin(roll)
     sus6[side*3+i]=clamp(gz-hullAtWheel,-.32,.30)
    }
   }
   o.sus=sus6
  }
  if(botKey==='wolf'&&laneKey!=='wolf'){
   const hw=spec.halfW
   for(let i=0;i<6;i++){
    const wz=.915-i*.366
    const hl=y-wz*Math.sin(pitch)+hw*Math.sin(roll),hr=y-wz*Math.sin(pitch)-hw*Math.sin(roll)
    susL[i]=clamp(surfaceY(laneKey,lx+hw,zPos+wz)-hl,-.1,.1)
    susR[i]=clamp(surfaceY(laneKey,lx-hw,zPos+wz)-hr,-.1,.1)
   }
   o.susL=susL;o.susR=susR
  }
  if(botKey==='avant'||botKey==='wolf')o.yaw=.18*Math.sin(t*.7)
  if(botKey==='robas'&&laneKey!=='robas')o.flipper=.45

  m.root.position.set(wx,y,zPos)
  m.root.rotation.set(pitch,0,roll,'YXZ')
  m.update(dist,t,o)

  const focusY=botKey==='robas'?.45:botKey==='crusher'?1.35:.85
  aim.set(wx,y+focusY,zPos+.25)
  shadows[botKey].visible=laneKey!=='avant'||Math.abs(zPos)>1.1
 }

 function showActive(){
  for(const [k,m] of Object.entries(machines))m.root.visible=k===botKey
  const lx=LANE_X[laneKey],sp=SPECS[laneKey]
  startRing.visible=finishRing.visible=free
  startRing.position.set(lx,.04,sp.start)
  finishRing.position.set(lx,surfaceY(laneKey,0,sp.end)+.04,sp.end)
 }

 function resetRun(snap=false){
  const sp=SPECS[laneKey]
  zPos=free?sp.start:sp.start*.72
  xOff=0;dist=0;vel=0;raceTime=0;raceStarted=false;raceDone=false;lastDust=0;elapsed=0
  dust.clear()
  showActive()
  updatePose(0,0)
  const pose=poseFor(botKey)
  if(snap)rig.snap(pose);else rig.go(pose,1.1)
 }

 function enter(id,{instant}){
  page=id.slice(4)
  botKey=page;laneKey=page;free=false
  resetRun(instant)
 }

 function passability(){
  // Соответствие машины препятствию влияет на максимальную скорость в «Полигоне»
  if(botKey===laneKey)return 1
  if(laneKey==='robas')return botKey==='wolf'?.62:botKey==='avant'?.55:.50
  if(laneKey==='avant')return botKey==='robas'?.52:.84
  if(laneKey==='crusher')return botKey==='wolf'?.76:.64
  return botKey==='crusher'?.88:.72
 }

 function update(t,dt,c){
  const sp=SPECS[laneKey],ms=SPECS[botKey]
  elapsed+=dt;hudTime+=dt
  if(free){
   const throttle=c.input.y,steer=-c.input.x
   if(Math.abs(throttle)>.08&&!raceStarted&&!raceDone){raceStarted=true;api.sfx('track')}
   if(raceStarted&&!raceDone)raceTime+=dt
   const maxV=ms.speed*passability()*(laneKey==='robas'&&zPos>-1.6&&zPos<1.3?.75:1)
   vel=damp(vel,throttle*maxV,5.5,dt)
   const prevZ=zPos,prevX=xOff
   zPos=clamp(zPos+vel*dt,sp.start-.6,sp.end+.9)
   xOff=clamp(xOff+steer*1.6*dt,-.85,.85)
   dist+=Math.hypot(zPos-prevZ,xOff-prevX)*(vel>=0?1:-1)
   if(raceStarted&&!raceDone&&zPos>=sp.end){
    raceDone=true
    const val=+raceTime.toFixed(2)
    const rec=api.record('course-'+botKey+'-'+laneKey,val,'min')
    api.sfx('ok')
    api.goal('Финиш! Время: '+val.toFixed(2).replace('.',',')+' с · '+(rec.win?'новый рекорд!':'лучшее '+rec.best+' с'))
   }
   if(hudTime>.18){
    hudTime=0
    api.hud({
     'МАШИНА':BOTS[botKey],
     'УЧАСТОК':LANES[laneKey],
     'СКОРОСТЬ':(Math.abs(vel)*3.6).toFixed(1).replace('.',',')+' км/ч',
     'ВРЕМЯ':raceTime.toFixed(1).replace('.',',')+' с'
    })
   }
  }else{
   // Постановочный цикл: плавный проезд с паузой и повтором
   const span=sp.end-sp.start*.72,dur=span/(ms.speed*.46),pause=2.2,cycle=dur+pause
   const u=elapsed%cycle,f=clamp(u/dur,0,1)
   const nextZ=sp.start*.72+span*ease(f)
   if(u<dt*1.5&&elapsed>1)dist=0
   dist+=Math.max(0,nextZ-zPos)
   zPos=nextZ
  }

  updatePose(t,dt)
  const wx=LANE_X[laneKey]+xOff
  if(Math.abs(dist-lastDust)>.55&&laneKey!=='robas'){
   lastDust=dist
   dust.emit(wx+(Math.sin(t*7)*.5)*ms.halfW,machines[botKey].root.position.y+.12,zPos-ms.span*.7,dustOpt)
  }
  dust.update(dt)
  rig.update(dt,t)
  land.focus(wx,zPos)
  land.update(t,c.q,camera)
 }

 function labels(){
  const m=machines[botKey]
  if(!m?.labels)return []
  // До 3 ключевых выносок в кадре — разнесены по разным частям машины
  return m.labels.slice(0,3).map(l=>{
   let node=l.node,offset
   if(botKey==='robas'&&l.title==='Флиппер'){node=m.nodes.flipper_R||l.node;offset=[0,.04,.42]}
   if(botKey==='robas'&&l.title==='Гусеница'){node=m.nodes.drive_L||l.node;offset=[0,.14,-.46]}
   return {node,offset,title:l.title,text:l.text,c:l.system==='sensor'?'r':''}
  })
 }

 function controls(){
  return [{type:'button',id:'replay',label:'Повторить проезд'}]
 }

 function freeControls(){
  return [choice('bot',botKey,BOTS),choice('lane',laneKey,LANES),{type:'button',id:'restart',label:'Заново'}]
 }

 function control(k,v){
  if(k==='replay'||k==='restart'){resetRun(false);api.sfx('tap')}
  else if(k==='bot'){botKey=v;resetRun(false);api.goal(goalText());api.sfx('relay')}
  else if(k==='lane'){laneKey=v;resetRun(true);api.goal(goalText());api.sfx('relay')}
  api.refresh()
 }

 function goalText(){
  return 'Проведи '+BOTS[botKey]+' через «'+LANES[laneKey]+'» до оранжевого кольца. Стрелки или WASD.'
 }

 return {
  scene,camera,exposure:1.02,
  enter,update,labels,controls,freeControls,control,goalText,
  free:()=>true,
  setFree(on){free=on;if(on){botKey=page;laneKey=page;resetRun(true);api.goal(goalText())}},
  orbit:rig.orbit,zoom:rig.zoom,quality:land.quality,
  dispose(){dust.clear()}
 }
}
