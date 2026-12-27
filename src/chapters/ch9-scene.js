import * as T from 'three'
import {V,batch,contact,material,random,smooth} from '../core/kit.js'
import {makeRig} from '../core/rig.js'
import {landscape} from '../core/landscape.js'
import {makeKzScout,makeTrolley} from '../machines/kzscout.js'
import {makeSunkar} from '../machines/sunkar.js'
import {makeSlambot} from '../machines/slambot.js'
import {makeCrusher} from '../machines/crusher.js'
import {makeTruck} from '../scout.js'
import {makePlatform} from '../platform.js'
import {paints,makeCrate,cheap,closed} from './ch1-kit.js'
import {makeRescue} from './ch9-rescue.js'

const branch=id=>id.replace('ch9-','')
const labels=['Рядовой оператор','Сержант','Лейтенант','Капитан-инженер']
const goals=[['Машина','Грузовая платформа','Подводный аппарат'],['Маршрут','По графу','Простой обход'],['Команда','Задать путь и наблюдать','Отправить без задания']]
export async function makeFinale(env,beats,dict,tools){
 const {api}=env,scene=new T.Scene(),camera=new T.PerspectiveCamera(),rig=makeRig(camera,{floor:()=>0})
 const land=await landscape(env,scene,{time:'evening',tint:1.22,size:85,segments:68,grass:3200,shadow:8,height:(x,z)=>Math.max(0,Math.hypot(x,z)-11)*.095*(1+Math.cos(z*.3+x*.15)),clear:(x,z)=>Math.abs(x)<5||Math.abs(z)<3,road:'smoothstep(2.,3.,abs(p.x))'})
 const sunFill=new T.DirectionalLight(0xfff1de,2.2);sunFill.position.set(3,4,5);scene.add(sunFill)
 const steel=material(0x5e5a4f,.42,.55),cement=material(0x7a7165),dark=material(0x1c2022),light=material(0xcac4b1),rand=random(923)
 const city=batch()
 for(let i=0;i<11;i++){
  const x=(i%2?1:-1)*(4.3+rand()*8),z=-6-rand()*20,h=2+rand()*5
  city.box(cement,x,h/2,z,3,h,3,.07)
  for(let j=0;j<3;j++)city.box(dark,x+j*.85-.85,h-.92,z+1.51,.61,.81,.05)
  city.box(steel,x,h,z,3.2,.2,3.2)
 }
 for(const side of [-1,1]){
  for(let j=0;j<9;j++){
   const z=2-j*1.6
   city.cyl(steel,side*3.44,.39,z,.064,.78)
   city.cyl(light,side*3.44,.65,z,.068,.12)
  }
 }
 city.done(scene)
 const truck=closed(cheap(makeTruck()));scene.add(truck);truck.rotation.y=Math.PI;truck.position.set(-2.5,0,-4.6)
 const robots=[makeKzScout(),makeSunkar(),makeSlambot(),makeCrusher(),makePlatform()]
 const shadows=[]
 for(const r of robots){
  scene.add(closed(r.root));r.root.visible=false
  const size=new T.Box3().setFromObject(r.root).getSize(V())
  r.width=Math.max(size.x,size.z);r.h=size.y
  shadows.push(contact(scene,size.x*1.5,size.z*1.5))
 }
 const silhouette=new T.MeshBasicMaterial({color:0x111416}),skins=[]
 robots[1].root.traverse(o=>{if(o.isMesh)skins.push([o,o.material])})
 const rescue=makeRescue(scene,robots[0],shadows[0],api)
 // Прицеп с ящиками для итогового задания
 const paint=paints(),trolley=makeTrolley(),cargo=new T.Group();trolley.root.position.set(0,0,-1.93);robots[0].root.add(trolley.root);contact(trolley.root,1.1,2.2);trolley.root.add(cargo)
 for(const [x,y,z,r] of [[0,.3,.42,0],[0,.3,-.3,0],[.02,.66,.06,.2]]){const c=makeCrate(paint,.5,.36,.5);c.position.set(x,y,z);c.rotation.y=r;cargo.add(c)}
 const scores=[0,0,0,0],played=new Set()
 let count=2,stage='',actor=0,quiz=-1,move=0,outcome=null,word=0,plan=[],hot=0,angle=0,mission=false,loaded=false
 function scoreboard(){
  return scores.slice(0,count).map((s,i)=>'Команда '+(i+1)+' · '+s).join('　')
 }
 function summary(){
  const m=Math.max(...scores)
  return scoreboard()+'<br>'+scores.slice(0,count).flatMap((s,i)=>s===m?[i+1]:[]).map(i=>'Команда '+i).join(', ')+' — '+labels[Math.min(3,Math.floor(m*count/4))]
 }
 function enter(id,{instant}){
  stage=branch(id);quiz=stage.startsWith('q')?+stage.slice(1):-1
  move=0;outcome=null;word=0;plan=[];hot=0
  mission=stage.startsWith('rescue')||stage==='rules'
  loaded=stage==='final'||stage==='finish';trolley.root.visible=loaded
  const mode=stage==='rules'?0:+stage.slice(-1)
  actor=stage==='silhouette'?1:stage==='error2'?3:stage.startsWith('error')||stage==='dict'?2:quiz>=0?[2,0,4,1,1,2,0,1,4,2,2,0][quiz]:0
  for(const [i,r] of robots.entries())shadows[i].visible=r.root.visible=actor===i
  for(const [o,mat] of skins)o.material=stage==='silhouette'?silhouette:mat
  const r=robots[actor],flight=actor===1
  angle=quiz>=0?(quiz%3)*.85-.85:stage==='error0'?-.75:.84
  const pose={at:[0,flight?1.35:r.h*.5,0],d:Math.max(r.width*2.05,r.h*2.75),el:flight?19:14,az:-26,x:.175,y:.032,fov:37,sway:1.4,m:{d:r.width*4.38,y:.18}}
  if(mission)Object.assign(pose,{at:[-.05,.5,-.95],az:mode===0?-2:20,el:21,d:5.9,fov:43,x:mode===0?.16:.14,y:.065,sway:1,m:{at:[0,.6,-1.1],d:9.4,x:0,y:.18}})
  truck.position.set(mission?-4.4:-2.5,0,mission?-12:-4.6)
  if(mission)rescue.enter(mode,stage==='rules'?0:-1);else rescue.hide()
  if(stage==='finish'||stage==='human'||stage==='final'||stage==='start')Object.assign(pose,{at:[-.46,.73,-.7],x:.1,d:stage==='finish'?5.5:3.96,az:stage==='finish'?18:2,el:6,m:{d:6.8,y:.18}})
  if(instant)rig.snap(pose);else rig.go(pose)
 }
 function controls(){
  if(stage==='start')return [2,3,4].map(n=>({id:'team'+n,label:n+' команды',value:n===count})).concat({id:'reset',label:'Сбросить счёт'})
  if(stage==='finish')return [{id:'scores',label:'Счёт команд'},{id:'sort',label:'Практикум'},{id:'errors',label:'Все поправки'}]
  if(stage==='final'&&plan.length<3)return goals[plan.length].slice(1).map((label,i)=>({id:'plan'+i,label}))
  if(stage==='rules')return [{id:'repeat',label:'Сравнить ещё раз'}]
  return []
 }
 function control(id){
  if(id.startsWith('team')){const n=+id.slice(-1);if(n!==count){count=n;control('reset')}}
  if(id==='reset'){scores.fill(0);played.clear();api.toast('Новая игра')}
  if(id==='scores')api.open('html','<h2>Экзамен оператора</h2><p>'+summary()+'</p>')
  if(id==='errors')api.open('corrections')
  if(id==='sort')api.open('practice')
  if(id==='repeat'){hot=0;move=0;rescue.play('idle',0);api.text('Запусти программу и проследи за опорой.')}
  if(id.startsWith('plan')){
   plan.push(+id.slice(-1))
   if(plan.length<3)api.text('Выбрано — '+plan.map((x,i)=>goals[i][x+1]).join(' · ')+'.<br>'+goals[plan.length][0]+'?')
   else solve()
  }
  api.refresh()
 }
 function solve(){
  const wrong=plan.findIndex(Boolean)
  if(wrong>=0){api.verdict(false,['Для склада нужна наземная машина.','Обход не гарантирует кратчайший путь.','Сформулируй задание для машины.'][wrong]);plan=[];return}
  plan=[0,0,0];api.verdict(true,'Грузовая платформа. Кратчайший путь по графу. Человек задаёт путь и следит за движением.');outcome=true;move=0
 }
 function space(){
  if(stage==='dict'&&word<3){word++;api.text(dict[word].slice(0,3).join(' · ')+' [уч. 140]');angle+=1.34;return true}
  if(stage==='rules'&&hot<2){hot++;move=0;rescue.play(hot===1?'crash':'go',0);api.text(hot===1?'Робот задел опору. Он выполнил правило, но в нём не было условия обойти препятствие. [уч. 139]':'Добавь условие «обходить опору». Теперь робот объезжает её.');return true}
  if(stage==='final'&&!outcome){plan=[];solve();return true}
  if(stage==='finish'){api.go('cover');return true}
  return false
 }
 function answer(id,i,ok,automatic){
  if(quiz>=0&&!played.has(quiz)){
   if(ok&&!automatic)scores[quiz%count]++
   played.add(quiz)
   api.log(scoreboard())
  }
  outcome=ok;move=0
  if(mission)rescue.play(ok?'go':'wrong',tools[+stage.slice(-1)][i])
  if(stage==='silhouette'&&ok)for(const [o,mat] of skins)o.material=mat
 }

 function update(t,dt,ctx){
  move+=dt
  if(mission){rescue.update(t,dt);rig.update(dt,t);land.focus(0,0);land.update(t,ctx.q,camera);return}
  const r=robots[actor],pos=r.root.position
  pos.set(0,actor===1?1.36+.08*Math.sin(t):0,0)
  if(stage==='finish'||stage==='final'&&outcome)pos.z=smooth(move,0,3)*1.1-1.3
  if(loaded)pos.x=.1
  const shift=stage==='finish'?smooth(move,0,4)*2.7:0
  truck.position.z=-4.6+shift
  r.root.rotation.y=(loaded?.9:angle)+.12*Math.sin(t*.48)*(loaded?.3:1)
  r.update(pos.z,t);if(loaded)trolley.update(pos.z,0)
  const shadow=shadows[actor];shadow.position.x=pos.x;shadow.position.z=pos.z
  rig.update(dt,t);land.focus(0,0);land.update(t,ctx.q,camera)
 }
 return {scene,camera,enter,update,controls,control,answer,space,quality:q=>{rescue.quality(q);return land.quality(q)},
  orbit:rig.orbit,zoom:rig.zoom,
  hint(){if(quiz>=0&&outcome!==true)return 'Команда '+(quiz%count+1)+' · Ответ'
   if(stage==='rules')return ['Проверить правило','Изменить правило','К выводу'][hot]
   if(stage==='dict'&&word<3)return dict[word+1][0]
   if(stage==='dict'&&word===3)return 'К экзамену'
   if(stage==='final')return outcome?'Подвести итог':'Показать решение'
  },
  labels(){if(mission)return rescue.labels();return stage==='finish'?[{node:truck,offset:[0,1.55,6],title:'Груз доставлен',text:'Колонна у склада'}]:[]}
 }
}