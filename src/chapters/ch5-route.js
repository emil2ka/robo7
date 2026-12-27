import * as T from 'three'
import {V,HUMAN,ROBOT,BAD,clamp,lerp,damp,angleTo,contact,puffs,ribbon,ring} from '../core/kit.js'
import {landscape} from '../core/landscape.js'
import {makeRig} from '../core/rig.js'
import {makeSlambot} from '../machines/slambot.js'
import {createPresetMap,paintCircleM} from '../algo/route.js'
import {createTerrainMap} from '../algo/terrain.js'
import Worker from './ch5-worker.js?worker&inline'
import {scheme,names} from './ch5-plot.js'
import {yard} from './ch5-yard.js'
import {pilot} from './ch5-assist.js'

const algorithms={plan:'astar',trace:'trace',bug:'bug2',graph:'astar',fog:'fog_astar',ants:'aco',groups:'astar'}
const presets={convex:'Блок',pocket:'Карман',spiral:'Спираль',ledge:'Уступ',maze:'Лабиринт',narrow:'Проход'}
const kinds={random:3,trace:1,bug2:2,astar:0,dijkstra:0,fog_astar:1,aco:3,terrain:0}
const btn=(id,label)=>({type:'button',id,label})
const choices=(id,value,labels)=>({type:'choice',id,value,options:Object.entries(labels).map(([v,label])=>({v,label}))})
const metre=v=>v.toFixed(1).replace('.',',')+' м'
const zero=()=>0

export async function makeRoute(env){
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),rig=makeRig(camera,{floor:zero}),api=env.api
 const worker=new Worker(),ref={},jobs=new Map()
 let serial=0
 function calc(params){
  const id=++serial
  return new Promise(resolve=>{jobs.set(id,resolve);worker.postMessage({serial:id,params})})
 }
 worker.onmessage=({data})=>{jobs.get(data.serial)?.(data.result);jobs.delete(data.serial)}
 worker.onerror=()=>{for(const resolve of jobs.values())resolve(null);jobs.clear()}
 const ready=Promise.all(['astar','trace','bug2','fog_astar','aco'].map(async algo=>{
  ref[algo]=await calc({algo,preset:'pocket',robotSizeM:1})
 }))
 const land=await landscape(env,scene,{time:'day',size:102,segments:78,poles:false,shadow:23,height:(x,z)=>Math.max(0,Math.hypot(x,z)-35)*.066*(1+Math.sin(x*.145+z*.122)),road:'smoothstep(0.,3.,max(abs(p.x)-24.,abs(p.y)-16.))',clear:(x,z)=>Math.abs(x)<25&&Math.abs(z)<17})
 const walls=yard(scene)
 await env.breathe()
 const bot=makeSlambot(),target=V(),start=ring(scene,0xffffff,.84,.07),goal=ring(scene,HUMAN,1.07,.13),danger=ring(scene,BAD,.8,.11)
 scene.add(bot.root);contact(bot.root,1.25,1.32,.83)
 const trail=ribbon(scene,ROBOT,{width:.22,max:10010}),future=ribbon(scene,ROBOT,{width:.15,max:10010,op:.52,kind:'dash',lift:.035})
 const dust=puffs(scene,9),cloud={size:.36,life:.9,op:.18}
 const a={ref,terrain:createTerrainMap(),drawn:new Uint8Array(192*128),size:1,seed:42,free:false,painting:false}
 const pilotMode=pilot(scene,api,rig,a)
 const hudStyle=document.createElement('style')
 hudStyle.textContent=`
 body[data-world=route] #funcs{top:15.2em}
 body.project[data-world=route] #funcs{top:16.8em}
 body[data-world=route][data-plot=right] #plot{top:max(18vh,10.4em);background-color:var(--bg)}
 body[data-world=route][data-plot=right].free :is(#course,.cross,#stick){display:none}
 body[data-world=route][data-plot=right].free #goal{right:52%;max-width:36vw;top:-9%}
 body[data-world=route][data-plot=right].free #tele{top:auto;bottom:calc(var(--cap) - 3vh);font-size:1em}
 body[data-world=route].free #controls .seg{width:100%}
 body[data-world=route].free #controls button{padding:.45em .6em;min-height:2.35em}
 body[data-world=route].free #controls{gap:.35em}
 @media(orientation:portrait){
  body[data-world=route] #funcs{top:12.6em}
  body[data-world=route][data-plot=right] #plot{top:auto;height:min(34vh,calc(100vh - var(--cap) - 11em));bottom:calc(var(--cap) + 6px)}
  body[data-world=route][data-plot=right].free #goal{top:0;bottom:auto;left:0;right:0;max-width:none;text-align:center;padding:.25em}
  body[data-world=route][data-plot=right].free #tele{display:none}
  body[data-world=route][data-plot=right].free #caption{bottom:1%;font-size:13px}
  body[data-world=route][data-plot=right].free #controls button{min-height:2.15em;font-size:.91em}
  body[data-stage=ch5-assist] #stick{bottom:calc(var(--cap) + 8px)}
  body[data-stage=ch5-assist] #nums{top:11.2em;bottom:auto}
 }`
 document.head.appendChild(hudStyle)
 await ready
 if(!ref.astar)throw Error('Не запустился расчёт маршрута')
 let current=0,yaw=0,travel=0,lastHud=0,lastDust=0,pressed=false,previous=null,fail=false
 function map(preset){
  const d=createPresetMap(preset)
  a.preset=preset;a.grid=d.grid;a.start=d.start;a.goal=d.goal;a.drawn.fill(0)
  if(a.algo==='terrain'){
   a.grid.fill(0);a.demo=[];a.start=a.terrain.defaultStart;a.goal=a.terrain.defaultGoal
  }
  walls(a.grid)
 }
 function reset(){
  current++;a.time=a.distance=a.index=a.loops=a.cursor=travel=lastDust=lastHud=0
  a.finished=a.painting=false;a.s=null;fail=false;pressed=false
  a.x=a.start[0];a.z=a.start[1];a.angle=yaw=0
  bot.root.scale.setScalar(a.size/.76)
  start.position.set(a.x-24,.035,a.z-16);goal.position.set(a.goal[0]-24,.035,a.goal[1]-16)
  trail.mesh.visible=future.mesh.visible=danger.visible=false;dust.clear()
 }
 function run(s){
  reset()
  if(!s){api.toast('Не удалось рассчитать маршрут. Измени карту.');return}
  a.s=s;a.algo=s.algo
  a.delay=s.algo==='aco'?15:s.algo==='dijkstra'?3:s.algo==='astar'?1.45:0
  const world=s.path.map(([x,z])=>V(x-24,0,z-16))
  trail.set(world);trail.draw(0);trail.mesh.visible=true;trail.uniforms.kind.value=kinds[a.algo]
  future.set(world);future.mesh.visible=false
  const d=a.lengths=new Float32Array(s.path.length)
  for(let i=1;i<d.length;i++)d[i]=d[i-1]+world[i-1].distanceTo(world[i])
  a.length=d.at(-1)||0
  a.loopAt=s.looped?s.path.length-1-s.loopCount*(s.loopPath.length-1):Infinity
  if(s.looped)danger.position.copy(world[a.loopAt]).y=.05
  a.speed=a.algo==='random'?22:clamp(a.length/8,4,8)
  if(a.page==='groups')a.delay=0
  if(a.page==='quiz')a.time=a.delay
 }
 async function compute(){
  reset()
  if(a.algo==='terrain'&&a.demo.length<2)return
  const generation=current
  const s=await calc({algo:a.algo,grid:a.grid,start:a.start,goal:a.goal,robotSizeM:a.size,seed:a.seed,demoPath:a.demo,map:a.algo==='terrain'?a.terrain:null})
  if(generation!==current)return
  run(s)
 }
 function view(instant){
  const p=a.page
  const pose={at:target,az:0,el:47,d:9,fov:45,sway:2,x:-.24,y:.14,m:{d:8,y:.265}}
  if(p==='start')Object.assign(pose,{az:48,el:13,d:2.65,x:.125,y:.03,fov:32,m:{d:4.45,y:.15}})
  if(p==='trace')Object.assign(pose,{az:-21,el:53,d:6.2})
  if(p==='bug')Object.assign(pose,{az:-29,el:61,d:12})
  if(p==='graph')Object.assign(pose,{az:14,el:56,d:13})
  if(p==='fog')Object.assign(pose,{az:-44,el:41,d:7})
  if(p==='ants')Object.assign(pose,{az:-55,el:36,d:5.6})
  if(p==='groups')Object.assign(pose,{az:8,el:60,d:14})
  if(p==='assist')Object.assign(pose,{az:0,el:68,d:15,x:.075,y:.04,sway:0,m:{d:21,y:.12}})
  if(p==='quiz')Object.assign(pose,{az:15,el:53,d:31,x:.16,y:.02,m:{d:45,y:.18}})
  if(p==='result')Object.assign(pose,{az:42,el:16,d:3,x:-.14,y:.12,fov:33,m:{d:5,y:-.04}})
  if(instant)rig.snap(pose);else rig.go(pose,1.35)
 }
 function enter(id,{instant}){
  const p=a.page=id.slice(4)
  a.free=false;a.size=1;a.seed=42;a.erase=false;a.algo=algorithms[p]||'astar'
  pilotMode.root.visible=p==='assist'
  map(p==='assist'?'convex':'pocket')
  reset()
  if(p==='assist')pilotMode.reset()
  else if(p!=='start')run(ref[a.algo])
  if(p==='result'){a.time=a.delay+5.9;a.speed=6}
  view(instant)
 }
 function tick(dt){
  const s=a.s
  if(!s||a.finished||a.page==='quiz'&&!pressed)return
  a.time+=dt
  const graph=s.knewMap&&a.algo!=='aco'
  future.mesh.visible=s.knewMap&&a.time>=a.delay
  if(s.frames.length&&s.knewMap)a.index=Math.min(s.frames.length-1,Math.floor(s.frames.length*a.time/(a.delay||.01)))
  if(a.time<a.delay)return
  const p=s.path,d=a.lengths,n=p.length-1
  if(n<1){a.finished=true;return}
  const speed=fail?13:a.speed
  const remaining=(a.time-a.delay)*speed
  if(s.looped&&remaining>d[a.loopAt]){
   const progress=(remaining-d[a.loopAt])/speed
   a.distance=Math.min(a.length,d[a.loopAt]+progress*(s.loopPath.length-1)*.25/1.3)
   const loops=Math.min(s.loopCount,Math.floor(progress/1.3))
   if(loops!==a.loops){a.loops=loops;api.sfx('relay')}
   if(!danger.visible){danger.visible=true;api.sfx('bad');api.log('РОБОТ ПОВТОРЯЕТ ХОД')}
  }else a.distance=Math.min(a.length,remaining)
  while(a.cursor<n&&d[a.cursor+1]<=a.distance)a.cursor++
  const j=Math.min(n-1,a.cursor),f=(a.distance-d[j])/(d[j+1]-d[j]||1)
  a.x=lerp(p[j][0],p[j+1][0],f);a.z=lerp(p[j][1],p[j+1][1],f)
  const b=p[Math.min(n,j+2)]
  a.angle=Math.atan2(b[1]-p[j][1],b[0]-p[j][0])
  trail.draw(a.distance/a.length)
  if(!graph&&s.seen)while(a.index<s.frames.length-1&&s.frames[a.index+1].step<=a.cursor)a.index++
  if(a.distance>=a.length){
   a.finished=true;a.loops=s.loopCount||0
   if(a.free&&s.reached)api.sfx('ok')
  }
 }
 function update(t,dt,c){
  const old=a.distance
  if(a.page==='assist')pilotMode.update(dt,c.input)
  else if(a.page==='start'){
   a.time+=dt;a.x=5+Math.min(6,a.time*.85);a.distance=a.x-5
  }else tick(dt)
  const x=a.x-24,z=a.z-16
  yaw+=angleTo(yaw,a.angle)*(1-Math.exp(-dt*15))
  bot.root.position.set(x,0,z);bot.root.rotation.y=Math.PI/2-yaw
  travel+=Math.max(0,a.distance-old)
  bot.update(travel/bot.root.scale.x,t)
  target.set(x,.28*a.size,z)
  if(a.page==='quiz')target.set(0,0,0)
  if(a.page==='assist')target.x+=1.8
  if(a.page==='trace'&&a.s)rig.goal.d=damp(rig.goal.d,a.distance>25?3.8:6.2,2,dt)
  danger.scale.setScalar(1+.09*Math.sin(t*6))
  goal.scale.setScalar(1+.07*Math.sin(t*3))
  if(a.distance-lastDust>.45){lastDust=a.distance;dust.emit(x,.09,z,cloud)}
  dust.update(dt)
  rig.update(dt,t);land.focus(x,z);land.update(t,c.q,camera)
  if(a.free&&t-lastHud>.3){
   lastHud=t
   if(a.page==='assist')pilotMode.hud()
   else api.hud({'ПУТЬ':metre(a.distance),'КАРТА':a.s?.knewMap?'известна':'нет'})
  }
 }
 function controls(){
  if(a.page==='assist')return pilotMode.controls()
  if(algorithms[a.page])return [btn('play','Повторить'),btn('edit','Нарисовать препятствие')]
  return []
 }
 function freeControls(){
  if(a.page==='assist')return pilotMode.controls()
  const out=[choices('algo',a.algo,names)]
  if(a.algo==='terrain')return [...out,btn('reset','Новый пример')]
  return [...out,choices('preset',a.preset,presets),choices('size',a.size,{'0.4':'Ø 0,4 м','1':'Ø 1 м','1.6':'Ø 1,6 м'}),
   {type:'toggle',id:'erase',label:'Ластик',value:a.erase},btn('reset','Сброс'),btn('play','Пуск'),...(a.algo==='random'||a.algo==='aco'?[btn('seed','Новый случай')]:[])]
 }
 function control(k,v){
  if(a.page==='assist')pilotMode.control(k,v)
  else if(k==='edit'){api.toast('Открой «Полигон» клавишей G или кнопкой вверху.');return}
  else if(!a.free)run(ref[a.algo])
  else if(k==='erase')a.erase=!!v
  else{
   if(k==='algo'){
    const prev=a.algo;a.algo=v
    if(v==='terrain'||prev==='terrain')map(a.preset)
   }else if(k==='preset')map(v)
   else if(k==='size')a.size=Number(v)
   else if(k==='reset')map(a.preset)
   else if(k==='seed')a.seed++
   compute()
   api.goal(goalText())
  }
  api.refresh()
 }
 function plotPointer(kind,u,v){
  if(!a.box||!a.free)return
  const {w,h,left,top,m}=a.box
  const x=clamp((u*w-left)/m,.125,47.875),z=clamp((v*h-top)/m,.125,31.875)
  const learn=a.algo==='terrain'
  if(kind==='down'){
   if(u*w<left||u*w>w-left||v*h<top||v*h>top+32*m)return
   reset();a.painting=true;previous=[x,z]
   if(learn){a.demo=[];a.start=[x,z];a.x=x;a.z=z}
  }
  if(!a.painting)return
  const n=Math.max(1,Math.ceil(Math.hypot(x-previous[0],z-previous[1])/.22))
  for(let j=1;j<=n;j++){
   const X=lerp(previous[0],x,j/n),Z=lerp(previous[1],z,j/n)
   if(learn){
    if(!a.demo.length||Math.hypot(a.demo.at(-1)[0]-X,a.demo.at(-1)[1]-Z)>.14)a.demo.push([X,Z])
   }else if(a.erase||[a.start,a.goal].every(b=>Math.hypot(X-b[0],Z-b[1])>1.8)){
    paintCircleM(a.grid,X,Z,.79,a.erase?0:1)
    paintCircleM(a.drawn,X,Z,.79,a.erase?0:1)
   }
  }
  previous=[x,z]
  if(learn){a.goal=previous;goal.position.set(x-24,.035,z-16)}
  if(kind==='up'){a.painting=false;walls(a.grid);compute()}
 }
 function goalText(){
  if(a.page==='assist')return 'Доведи машину до оранжевого кольца. Стрелки или джойстик.'
  return a.algo==='terrain'?'Нарисуй путь. Программа подберёт цену каждого грунта.':'Рисуй преграды на схеме. Найди короткий путь к цели.'
 }
 return {scene,camera,enter,update,controls,freeControls,control,plot:scheme(a),plotPointer,goalText,freePlot:true,
  quality:land.quality,orbit:rig.orbit,zoom:rig.zoom,
  free:()=>!!algorithms[a.page]||a.page==='assist',
  setFree(on){a.free=on;if(on){if(a.page==='assist')pilotMode.reset();else run(ref[a.algo])}},
  nums:()=>a.page==='assist'?pilotMode.nums():undefined,
  who:()=>a.page==='assist'?pilotMode.who():undefined,funcs:()=>a.page==='assist'?pilotMode.funcs():undefined,
  hint:()=>a.page==='assist'?pilotMode.hint():undefined,
  space:()=>a.page==='assist'&&pilotMode.space(),
  answer(id,i,ok){
   run(ref[ok?'astar':i===0?'trace':'aco']);pressed=true;fail=!ok;a.delay=0;a.speed=14
   if(!ok)rig.kick(.045)
  },
  dispose(){current++;worker.terminate();jobs.clear();hudStyle.remove()}
 }
}
