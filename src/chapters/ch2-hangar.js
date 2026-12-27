import * as T from 'three'
import {hall} from '../core/hall.js'
import {makeRig} from '../core/rig.js'
import {V,contact,add,batch,material,canvasTexture,ring,ruler,clamp,ease,smooth,angleTo,OK,BAD,HUMAN} from '../core/kit.js'
import {makeSoldier as makeMannequin} from '../machines/people.js'
import {makeScout,makeSentry} from '../scout.js'
import {makeSunkar} from '../machines/sunkar.js'
import {makeSapsan} from '../machines/sapsan.js'
import {makePlatform} from '../platform.js'
import {makeArgo} from '../machines/argo.js'
import {makeKzScout} from '../machines/kzscout.js'
import {makeObzor} from '../machines/obzor.js'
import {comparison,compareButton,types,jobs,use,habitat,names,job} from './ch2-spec.js'

const pi=Math.PI,tau=pi*2,sector=(i,n)=>pi-tau*(i+.5)/n
const short=['Разведка|БПЛА','Ударные|БПЛА','Наземная|разведка','Роботы-|сапёры','Огневая|поддержка','Подводный|поиск']
const mediums=['Воздух','Земля','Вода']
const standRadius=[.74,1.22,2.05,1.01],heights=[.39,.65,.8,.47]
const distance=[4.62,5.8,8.2,4.85],length=[.85,1.6,3.35,1.35,1.3,.95,1,1.5]
const builds=[makeKzScout,makePlatform,makeArgo,makeObzor,()=>({root:makeSentry()}),makeScout,makeSunkar,makeSapsan]
const cutaway={at:[0,0,0],az:0,el:82,d:19.3,fov:50,x:.13,y:-.02,m:{d:34.8,y:.105}}

// Один сектор — один слой разметки на бетоне. Его геометрия совпадает с областью выбора.
function floorMap(scene,words){
 const n=words.length,group=new T.Group(),sectors=[]
 scene.add(group)
 words.forEach((word,i)=>{
  const yaw=sector(i,n),x=Math.sin(yaw),z=Math.cos(yaw)
  const plate=add(group,new T.RingGeometry(1.6,6.56,64,1,yaw-pi/n+.025,tau/n-.05).rotateZ(-pi/2).rotateX(-pi/2),
   new T.MeshBasicMaterial({color:0x334049,transparent:true,opacity:.66,depthWrite:false,toneMapped:false}),0,.023)
  const mesh=add(group,new T.RingGeometry(1.6,6.56,64,1,yaw-pi/n+.025,tau/n-.05).rotateZ(-pi/2).rotateX(-pi/2),
   new T.MeshBasicMaterial({map:canvasTexture(512,512,(g,w,h)=>{
    g.translate(w/2,h/2);g.rotate(-yaw);g.strokeStyle='#f6f1df';g.lineWidth=3
    g.beginPath();g.arc(0,0,252,-pi/n+.04,pi/n-.04);g.arc(0,0,66,pi/n-.04,-pi/n+.04,true);g.closePath();g.stroke()
    g.lineWidth=4
    for(let j=0;j<21;j++){const a=(j/10-1)*(pi/n-.08),r=j%5?240:233;g.beginPath();g.moveTo(r*Math.cos(a),r*Math.sin(a));g.lineTo(246*Math.cos(a),246*Math.sin(a));g.stroke()}
    g.lineWidth=2
    for(const r of [78,90]){g.beginPath();g.moveTo(r,-13);g.lineTo(r+10,0);g.lineTo(r,13);g.stroke()}
   }),transparent:true,toneMapped:false,depthWrite:false}),0,.032)
  const label=add(group,new T.PlaneGeometry(3.5,1.4).rotateX(-pi/2),new T.MeshBasicMaterial({
   map:canvasTexture(640,256,(g,w,h)=>{g.textAlign='center';g.textBaseline='middle';g.fillStyle='#f8f6eb';g.font='650 96px "Tektur Variable"'
    const lines=word.toUpperCase().split('|');lines.forEach((s,j)=>g.fillText(s,320,128+(j-(lines.length-1)*.5)*102,630))
   }),transparent:true,depthWrite:false,toneMapped:false}),x*4.55,.052,z*4.55)
  plate.renderOrder=2;mesh.renderOrder=3;label.renderOrder=4
  sectors.push({plate,mesh,label,x,z,yaw})
 })
 return {group,sectors,light(index,color,through=n){
  sectors.forEach(({mesh,label,plate},i)=>{
   label.visible=true;mesh.material.color.set(i===index?color:0xf4f1e4)
   plate.material.color.set(i===index?color:0x263038)
   plate.material.opacity=i===index?.25:.78
   mesh.material.opacity=label.material.opacity=i>through?.12:1
  })
 }}
}

export async function makeHangar(env,steps){
 const {api}=env,scene=new T.Scene(),camera=new T.PerspectiveCamera(),rig=makeRig(camera,{floor:()=>0})
 const room=await hall(env,scene,{w:29,d:32,dim:.92})
 await env.breathe()
 const bays=floorMap(scene,short),zones=floorMap(scene,mediums),man=makeMannequin().root,measure=new T.Group()
 scene.add(measure);measure.add(man);contact(man,.86,.6)
 const scale=ruler(measure,3),stage=room.stand(0,0,1),marks=ring(stage,0xdad8ce,.967,.009)
 marks.position.y=.162
 const ticks=add(stage,new T.PlaneGeometry(2,2).rotateX(-pi/2),new T.MeshBasicMaterial({map:canvasTexture(512,512,g=>{
  g.translate(256,256);g.fillStyle='#c9c7bc';for(let i=0;i<96;i++){g.rotate(tau/96);g.fillRect(-1.4,222,2.8,i%8?8:18)}
 }),transparent:true,depthWrite:false}),0,.164)
 ticks.renderOrder=2
 const lamp=new T.SpotLight(0xfff4d9,53,11,.49,.73,2);lamp.position.set(-1.2,5.7,1.7);scene.add(lamp,lamp.target)
 const models=[]
 function select(i){
  if(!models[i]){
   const m=builds[i](),root=m.root
   m.shade=contact(root,length[i]*1.65,length[i]*1.85)
   if(i===3){
    const b=batch(),steel=material(0x535e64,.58,.38),tire=material(0x191d21)
    b.box(steel,0,-.03,0,.91,.06,1.3)
    for(const x of [-.33,.33])for(const z of [-.48,.48])b.cyl(tire,x,-.092,z,.078,.07,16,'x')
    const h=-new T.Box3().setFromObject(root).min.y
    const frame=new T.Group();frame.add(root);root.position.y=h;b.done(frame);frame.add(m.shade);m.shade.position.y=-.155;m.root=frame
   }
   // В тени стенда оставляем крупные формы, мелкий крепёж не требует отдельного прохода.
   root.traverse(o=>{if(o.isMesh&&o.geometry.attributes.position.count<2900)o.castShadow=false})
   scene.add(m.root);models[i]=m
  }
  models.forEach((m,k)=>m.root.visible=k===i)
  return models[i]
 }
 let stageName,index,model,age=0,page=0,free=false,outcome=0,react=0,oldYaw=0
 const pos=V(),look=V(),start=V(),to=V(),hit=V(),ground=new T.Plane(V(0,1,0),0)
 const active=ring(scene,HUMAN,.9,.037)
 const homeY=i=>i===3?.17:i>5?.58:0
 function place(i){
  index=i;model=select(i);pos.copy(model.root.position.set(0,homeY(i),0));model.root.rotation.set(0,0,0)
  model.update?.(0,0)
 }
 function pose(p,instant){if(instant)rig.snap(p);else rig.go(p,1.35)}
 function view(id,{instant,dir}){
  const b=steps[id],i=b.machine
  stageName=b.stage;age=dir<0?12:0;page=outcome=react=0;free=false
  place(i)
  active.visible=false;stage.visible=measure.visible=stageName==='stand'
  zones.group.visible=false;bays.group.visible=['types','park'].includes(stageName)
  const bay=bays.sectors[use[i]]
  bays.light(stageName==='park'?use[i]:-1,OK,stageName==='types'?0:6)
  lamp.intensity=stage.visible?53:12;room.focus(0,0)
  switch(stageName){
   case 'stand':{
    const r=standRadius[i],d=distance[i]
    stage.scale.set(r,1,r);model.root.position.y+=.16;man.position.set(r+.36,0,-.78);man.rotation.y=-.52
    scale.scale.setScalar(1);scale.position.set(-1.5,0,r+.19)
    pose({at:[.14,heights[i]+.22,0],az:5,el:i===0?8:10,d,fov:i===0||i===3?35:31,x:.134,y:i===0?-.024:.031,sway:2,m:{at:[.27,heights[i]+.22,0],az:0,el:14,fov:46,d:[5.65,7.6,12.23,6.94][i],y:.15}},instant)
    break
   }
   case 'intro':
    man.position.set(.94,0,-1.5);man.rotation.y=-.55;measure.visible=true;scale.position.set(-1.6,0,1.1)
    pose({at:[.12,.63,0],az:14,el:7,d:3.16,fov:46,x:.09,y:-.01,sway:2,m:{at:[.27,.51,0],az:2,d:4.53,y:.135}},instant);break
   case 'types':
    bays.light(0,0xf8f6eb,0)
    pose(cutaway,instant);break
   case 'park':
    model.root.rotation.y=bay.yaw;room.focus(bay.x*3,bay.z*3)
    pose({at:look,az:0,el:45,d:i===2?6.2:4.9,fov:46,x:.135,y:.025,m:{d:i===2?11.7:10.2,y:.14}},true)
    break
   case 'quiz':case 'stamp':
    pose({at:look,az:stageName==='quiz'?38:151,el:stageName==='quiz'?12:18,d:stageName==='quiz'?1.98:2.85,fov:43,x:stageName==='quiz'?.17:-.115,y:.06,sway:2,m:{d:3.55,y:stageName==='quiz'?.22:.01}},instant)
    break
  }
 }
 function labels(){
  if(stageName==='stand'){
   if(index===1)return [{node:model.root,offset:[.52,.16,.41],title:'Гусеницы',text:'Движение по грунту'},{node:model.root.getObjectByName('platm__cam_top'),title:'Камера',text:'Обзор местности'}]
   const l=model.labels
   return index===0?[l[1],l[2],l[5]]:index===2?[l[2],l[1],{node:model.root,offset:[0,.23,1.3],title:'Защищённое днище'}]:l.slice(0,3)
  }
  if(stageName==='intro'&&page)return [{node:man,offset:[0,1.33,0],title:'Человек',text:'Остаётся в укрытии',c:'h'},{node:model.nodes.camera,title:'Машина',text:'Осматривает путь',c:'r'}]
  return []
 }
 function space(){
  if(stageName==='intro'&&page===0){
   page++
   api.text('*Боевой робот* — устройство автоматики. Он заменяет человека в боевой ситуации, чтобы сохранить жизнь или выполнить задачу там, где человек не может работать [уч. 124].')
   rig.go({at:[.45,.68,-.69],az:-9,el:8,d:3.18,fov:42,x:.12,y:.03,m:{d:5.4,y:.125}})
   api.sfx('servo');return true
  }
  if(stageName==='types'&&page<5){
   page++;api.text('*'+types[page]+'* [уч. 124]. '+jobs[page]);bays.light(page,0xf8f6eb,page)
   api.sfx('relay');return true
  }
  return false
 }

 // Два круга классификации. Одни и те же зоны работают для касания, перетаскивания и джойстика.
 let round=0,trial=0,points=0,clock=0,done=false,dragging=false,target=-1,mode,tele=0,driven=0
 function nextCar(){
  mode=round===0?bays:zones
  bays.group.visible=!round;zones.group.visible=!!round
  place(trial);mode.light(-1,HUMAN)
  active.visible=true;active.scale.setScalar(Math.max(.78,length[index]*.66))
  react=outcome=driven=0;dragging=false;target=-1
  api.goal('*'+names[index]+'* · '+job[index]+'. '+(round?'Выбери среду.':'Выбери назначение.')+' Перетащи машину или нажми на сектор.')
  api.refresh()
 }
 function reset(){
  free=true;done=false;trial=round=points=clock=tele=0
  stage.visible=measure.visible=false
  rig.snap({...cutaway,x:0,y:.025,d:18.9,m:{d:34.8,y:.05}})
  nextCar()
 }
 function pick(x,z){
  if(Math.hypot(x,z)<1.55)return -1
  const n=mode.sectors.length
  return Math.floor((pi-Math.atan2(x,z))*n/tau)%n
 }
 function test(i){
  if(react||done||i<0)return
  const correct=round?habitat[index]:use[index]
  const secondary=!round&&index===0&&i===4
  const bay=mode.sectors[i]
  target=i;start.copy(model.root.position);to.set(bay.x*3.1,homeY(index),bay.z*3.1)
  oldYaw=model.root.rotation.y;react=.001;outcome=+(i===correct||secondary)||-1
  if(outcome>0)points++
  mode.light(i,outcome>0?OK:BAD)
  api.sfx(outcome>0?'ok':'bad')
  api.goal(secondary?'*Тоже верно.* Возможна огневая поддержка. Основная задача этой машины — разведка [уч. 125–126].':outcome>0?'*Принято.* '+(round?mediums[i]:types[i])+'.':'*Проверь ещё раз.* '+(round?'Где идёт работа?':job[index]+'. Смотри на задачу машины.'))
 }
 function play(dt,input){
  if(done)return
  clock+=dt;tele-=dt
  const p=model.root.position
  pos.copy(p)
  if(react>0){
   react+=dt
   const bay=mode.sectors[target]
   model.root.rotation.y=oldYaw+angleTo(oldYaw,bay.yaw)*ease(react*3)
   p.lerpVectors(start,to,ease(react/.83))
   if(outcome<0){const k=smooth(react,.95,2.08);p.x*=1-k;p.z*=1-k}
   if(react>(outcome<0?2.15:1.55)){
    if(outcome>0&&++trial>=names.length){trial=0;round++}
    if(round===2){
     done=true;active.visible=false
     const time=+clock.toFixed(1),best=api.record('garage.sort',time).best
     api.goal('*Оба круга пройдены.* '+points+' верных ответов. Время '+time+' с. Рекорд '+best+' с.')
     api.refresh()
    }else nextCar()
    return
   }
  }else if(!dragging&&(input.x||input.y)){
   p.x+=input.x*dt*3;p.z-=input.y*dt*3
   model.root.rotation.y=Math.atan2(input.x,-input.y)
   const i=pick(p.x,p.z)
   mode.light(i,HUMAN)
   if(Math.hypot(p.x,p.z)>3.3)test(i)
  }
  active.position.set(p.x,.06,p.z)
  driven+=p.distanceTo(pos);model.update?.(driven,clock)
  if(tele<=0){tele=.2;api.hud({'ОЧКИ':points,'ВРЕМЯ':clock.toFixed(1)+' с'})}
 }
 function point(ray){return ray.ray.intersectPlane(ground,hit)}
 function drag(kind,ray){
  if(!free||done||react||!point(ray))return false
  if(kind==='start')dragging=Math.hypot(hit.x,hit.z)<2
  if(!dragging)return false
  const i=pick(hit.x,hit.z)
  if(kind==='move'){
   const p=model.root.position
   const k=Math.min(1,5/(Math.hypot(hit.x,hit.z)||1))
   driven+=Math.hypot(hit.x*k-p.x,hit.z*k-p.z)
   p.set(hit.x*k,homeY(index),hit.z*k);model.root.rotation.y=Math.atan2(hit.x,hit.z)
   mode.light(i,HUMAN)
  }
  if(kind==='end'){dragging=false;if(i>=0)test(i);else model.root.position.set(0,homeY(index),0)}
  return true
 }
 function update(t,dt,c){
  const root=model.root,p=root.position
  age+=dt
  if(free)play(dt,c.input)
  else{
   let path=0
   if(stageName==='stand'){
    root.rotation.y=stage.rotation.y=-.53-.48*Math.sin(age*.23)
   }else if(stageName==='park'){
    const bay=bays.sectors[use[index]]
    path=(index===2?3.56:3.17)*smooth(age,.22,2.68)
    if(age-dt<.4&&age>=.4)api.sfx('track')
    p.set(bay.x*path,homeY(index),bay.z*path)
    look.copy(p);look.y+=.26;look.z+=.19
    bay.label.material.opacity=1-smooth(path,1.88,2.54)
   }else if(stageName==='intro'){
    path=1.65*ease(age/3.6);p.z=path-1.65
   }else if(stageName==='quiz'||stageName==='stamp'){
    const back=stageName==='stamp'
    if(react)react+=dt
    path=back?2.7*ease(age/5.1):outcome>0?1.25*ease(react/2.2):outcome<0?.55*Math.sin(pi*clamp(react/2.3,0,1)):0
    p.z=path;look.copy(p);look.y+=index===0?.33:heights[index]
    root.rotation.y=outcome<0?-.37*Math.sin(pi*clamp(react/2.3,0,1)):0
   }
   model.update?.(path,t)
  }
  room.update(t);rig.update(dt,t)
  // На плане сверху срез проходит под фермами кровли.
  if(camera.position.y>5.6){
   camera.near=Math.max(camera.near,(camera.position.y-5.6)/Math.max(.25,Math.sin(rig.pose.el*pi/180)))
   camera.updateProjectionMatrix()
  }
 }
 return {scene,camera,enter:view,update,space,labels,exposure:1.05,quality:q=>room.quality(q),
  orbit(dx,dy){if(!free)rig.orbit(dx,dy)},zoom(k){if(!free)rig.zoom(k)},
  hint(){if(stageName==='intro'&&page)return 'Показать типы';if(stageName==='types'&&page<5)return ['','Ударные БПЛА','Наземные разведчики','Роботы-сапёры','Огневая поддержка','Подводный поиск'][page+1]},
  answer(id,i,ok){place([2,0,3][i]);outcome=ok?1:-1;react=.001
   rig.go({at:look,az:ok?29:-32,el:17,d:distance[index]*.58,fov:45,x:.15,y:.06,m:{fov:46,d:distance[index]*1.29,y:.21}},.64)
   api.sfx(ok?'track':'servo')
  },
  free:()=>true,setFree(on){if(on)reset();else free=false},
  nums(id){const n=steps[id]?.nums
   if(!n||api.narrow||innerWidth>1430)return n
   return index===2?n.slice(-2):[n[0],n.at(-1)]
  },
  controls:()=>stageName==='stand'?[{id:'detail',type:'button',label:'Крупный план'}]:[],
  freeControls:()=>[compareButton,{id:'reset',type:'button',label:done?'Ещё раз':'Сначала'}],
  control(k){if(k==='compare')api.open('html',comparison);if(k==='reset')reset()
   if(k==='detail')rig.go({at:[0,heights[index]+.12,0],az:8,el:17,d:distance[index]*(index===0?.48:.68),fov:29,x:.13,y:.03,m:{fov:40,d:distance[index]*1.02,y:.14}})
  },
  drag,hit(ray){if(free&&!react&&!done&&point(ray))test(pick(hit.x,hit.z))}
 }
}
