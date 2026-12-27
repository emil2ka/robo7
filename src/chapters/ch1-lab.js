import * as T from 'three'
import {hall} from '../core/hall.js'
import {makeRig} from '../core/rig.js'
import {V,batch,contact,material,ring,puffs,clamp,damp,ease,smooth,angleTo,HUMAN,ROBOT} from '../core/kit.js'
import {makeKzScout,makeTrolley} from '../machines/kzscout.js'
import {makeSoldier as makeMannequin} from '../machines/people.js'
import {makeConsole} from '../machines/gcs.js'
import {makeSunkar} from '../machines/sunkar.js'
import {makeObzor} from '../machines/obzor.js'
import {makePlatform} from '../platform.js'
import {paints,makeSapper,makeCrate,makeLink,minis,makeRover,pedestal,spotter,cheap,still,fuse} from './ch1-kit.js'
import {drawScheme} from './ch1-plot.js'
// Ангар главы 1. Зоны: main — груз, рентген, дорожка поломок; ring — круг направлений; why и line — у ворот.
const pi=Math.PI
// [наука, какие сетки, текст, узел, сдвиг, подпись]
const SCIENCE=[
 ['Механика',/folds|bolts|lid|tyres/,'*Механика* — корпус и колёса: как нести груз и ехать по неровному [уч. 122].','body',[.2,.26,.2],'Корпус, колёса'],
 ['Электротехника',/cells|gear_motors/,'*Электротехника* — аккумулятор и моторы: откуда взять энергию и как превратить её в движение [уч. 122].','battery',[0,.06,0],'Аккумулятор, моторы'],
 ['Электроника',/range_and_audio|camera_guard|dome/,'*Электроника* — камеры и датчики: они превращают свет и звук в сигнал [уч. 122].','camera',[0,.05,0],'Камеры, датчики'],
 ['Радиотехника',/transceiver|whip/,'*Радиотехника* — радиомодуль и антенна: команда и видео идут без проводов [уч. 122].','antenna',[0,.1,0],'Радиомодуль, антенна'],
 ['Информатика',/mainboard/,'*Информатика* — программа в бортовом компьютере: она связывает всё остальное [уч. 122].','computer',[0,.03,0],'Программа']
]
const DIRS=[
 ['Стройка','Строительная','*Строительная робототехника.* Робот кладёт кирпич ряд за рядом. Поворачивай круг и смотри, где ещё нужны роботы [уч. 122].','Кладёт кирпич'],
 ['Завод','Промышленная','*Промышленная робототехника.* Рука берёт детали с конвейера. Одно и то же движение, без усталости [уч. 122].','Берёт детали'],
 ['Дом','Бытовая','*Бытовая робототехника.* Пылесос сам объезжает мебель. Возможно, такой робот уже есть у тебя дома [уч. 122].','Убирает комнату'],
 ['Больница','Медицинская','*Медицинская робототехника.* Инструменты держит машина, движениями руководит врач [уч. 122].','Помогает врачу'],
 ['Авиация','Авиационная','*Авиационная робототехника.* Самолёт летит без пилота на борту. Это казахстанский «Сункар-3» [уч. 126].','«Сункар-3»'],
 ['Экстрим','Экстремальная','*Экстремальная робототехника* идёт туда, где человеку нельзя. Она делится на военную, космическую и подводную [уч. 122].','']
]
const WHY=['Причина первая: неоспоримое интеллектуально-технологическое *превосходство* [уч. 122].{{у кого умнее техника, у того преимущество.}}','Причина вторая: роботы значительно *снижают потери* личного состава [уч. 122]. Человек остаётся за бетоном, вперёд идёт машина.','Причина третья: робот выполняет боевые задачи *в труднейших условиях* [уч. 122]. Человеку в дым нельзя, а машина уже там.']
const WHERE=[
 ['Разведка','В воздухе · «Сункар-3»','*Разведка.* В воздухе — «Сункар-3»: снимает местность сверху [уч. 126].'],
 ['Огневая поддержка','На земле · «Платформа-М»','*Бой и огневая поддержка.* На земле — «Платформа-М» [уч. 124]. Огонь разрешает только человек [уч. 132].'],
 ['Разминирование','На земле · робот-сапёр','*Разминирование.* К опасному предмету идёт робот-сапёр, а не человек [уч. 124].'],
 ['Доставка и эвакуация','На земле · робот-разведчик РК','*Доставка и эвакуация раненых.* Робот-разведчик РК везёт грузы и вытаскивает раненых из-под огня [уч. 125].'],
 ['Подводный поиск','Под водой · «Обзор-600»','*Поиск под водой.* «Обзор-600» осматривает дно и находит подводные объекты [уч. 125].']
]
const SYS=[
 ['control','Управляющая','Бортовой компьютер','① *Управляющая система* — «мозг». Распознаёт ситуацию, планирует, принимает решения и управляет движением [уч. 123].','computer',[0,.03,0]],
 ['sensor','Сенсорная','Камеры, датчики','② *Информационно-измерительная (сенсорная)* — «органы чувств». Собирает сведения о среде и о самом роботе [уч. 123].','camera',[0,.05,.03]],
 ['actuator','Исполнительная','Моторы, колёса, питание','③ *Исполнительная (моторная)* — «мышцы». Воздействует на среду по сигналам сенсорной системы или оператора [уч. 124].','wheel_L1',[.05,0,0]],
 ['comms','Связь','Радиомодуль, антенна','④ *Система связи* — «язык». Соединяет части робота между собой и робота с человеком [уч. 124]. Через неё в машину входит твоё решение.','antenna',[0,.1,0]]
]
const MODES=['ok','control','sensor','actuator','ext','int']
const CUT={
 ok:['Ничего','Всё исправно: робот видит ящик, объезжает его и приходит к метке, которую поставил человек.'],
 control:['«Мозг»','*Без управляющей системы* робот стоит. Датчики видят, моторы исправны, но решать некому.'],
 sensor:['Датчики','*Без сенсорной системы* робот едет вслепую. Ящика для него нет, пока он в него не упрётся.'],
 actuator:['Моторы','*Без исполнительной системы* робот всё видит и всё понял, но сдвинуться не может.'],
 ext:['Связь с человеком','*Нет внешней связи.* Робот не слышит тебя и выполняет заложенную программу: ждёт на месте, затем возвращается [уч. 124].'],
 int:['Связь внутри','*Нет внутренней связи.* Каждая система цела, но они не слышат друг друга. Робот встал посреди пути [уч. 124].']
}
const HINTS={
 'ch1-start':['Отдать работу роботу','Дальше · пять наук'],'ch1-science':[...SCIENCE.map(s=>s[0]),'Дальше · где работают'],'ch1-ring':['Завод','Дом','Больница','Авиация','Туда, где человеку нельзя','Дальше · зачем армии'],
 'ch1-why':['Причина первая','Причина вторая','Причина третья','Дальше · машины'],'ch1-where':['Первая машина','Огневая поддержка','Разминирование','Доставка','Под водой','Дальше · четыре системы'],
 'ch1-xray':['① «Мозг»','② «Органы чувств»','③ «Мышцы»','④ «Язык»','Дальше · поломки'],'ch1-cut':['Отключить «мозг»','Отключить датчики','Отключить моторы','Оборвать связь с человеком','Оборвать связь внутри','Найти неисправность']
}
const FAULTS=['control','sensor','actuator','comms'],FNAMES=['Управляющая','Сенсорная','Исполнительная','Связь']

export async function makeLab(env){
 const {api}=env,scene=new T.Scene(),camera=new T.PerspectiveCamera(),rig=makeRig(camera,{floor:()=>0})
 const room=await hall(env,scene,{w:26,d:30});await env.breathe()
 const M=paints(),G={main:new T.Group(),ring:new T.Group(),why:new T.Group(),line:new T.Group()};for(const g of Object.values(G))scene.add(g)

 // ---------- робот-разведчик РК: главный герой ----------
 const bot=makeKzScout({dirt:.55}),B=bot.root;contact(B,1.05,1.3,.7);cheap(B);scene.add(B)
 const parts=spotter(B),dead=material(0x6d2426,.2,.6),shell=new T.MeshStandardMaterial({color:0x59636b,transparent:true,opacity:.16,depthWrite:false,roughness:.4})
 shell.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>','float rimE=pow(1.-abs(dot(normalize(vViewPosition),normal)),2.);outgoingLight=mix(vec3(.10,.12,.14),vec3(.72,.79,.85),rimE);diffuseColor.a=.09+.6*rimE;\n#include <opaque_fragment>')}
 const grey=material(0x7b848b,.25,.6),lit=new T.MeshStandardMaterial({color:ROBOT,emissive:ROBOT,emissiveIntensity:.5,roughness:.5})
 const sysOf=new Map();for(const [k,l] of Object.entries(bot.systems))for(const m of l)sysOf.set(m,k)
 // null — обычный вид; {on} — подсветить систему; {off} — система отключена
 function xray(view){for(const [m,own] of parts.list){const k=sysOf.get(m);if(!k)continue
  m.material=!view?own:k==='body'?shell:view.off===k?dead:view.on===k?lit:grey;m.renderOrder=view&&k==='body'?2:0}}
 const state={x:0,z:0,ry:0,L:0,R:0,d:0}
 function place(x,z,ry,jump){
  if(!jump){const dd=(x-state.x)*Math.sin(ry)+(z-state.z)*Math.cos(ry),da=angleTo(state.ry,ry);state.d+=dd;state.L+=dd-da*.258;state.R+=dd+da*.258}
  state.x=x;state.z=z;state.ry=ry;B.position.set(x,0,z);B.rotation.y=ry}
 let trip=null
 const goTo=(x,z,ry,time,delay=0,instant=false)=>{if(instant){place(x,z,ry,true);trip=null}else trip={x0:state.x,z0:state.z,r0:state.ry,x,z,ry,time,t:-delay}}

 // ---------- главный зал: груз, оператор, дорожка ----------
 const man=makeMannequin().root;contact(man,.8,.6);cheap(man);scene.add(man)
 const trolley=makeTrolley(),load=new T.Group();contact(trolley.root,1.1,3.1);cheap(trolley.root);scene.add(trolley.root);trolley.root.add(load)
 const crates=[[.5,.36,.5],[.5,.36,.5],[.42,.3,.4]].map(a=>makeCrate(M,...a));crates[0].position.set(0,.3,.42);crates[1].position.set(0,.3,-.3);crates[2].position.set(.02,.66,.36);crates[2].rotation.y=.2;load.add(...crates)
 const casualty=makeMannequin({pose:'lie'}).root;casualty.position.y=.303;fuse(still(casualty));trolley.root.add(casualty)
 const pile=new T.Group();for(const [x,y,z,r,w,h,d] of [[0,0,0,.1,.62,.5,.56],[.1,.5,.02,-.14,.5,.4,.48],[-.72,0,.12,-.2,.56,.44,.5]]){const c=makeCrate(M,w,h,d);c.position.set(x,y,z);c.rotation.y=r;pile.add(c)}
 contact(pile,2.3,1.4).position.x=-.3;pile.position.set(-1.9,0,-1.5);G.main.add(pile)
 const desk=makeConsole(),operator=makeMannequin({pose:'sit'}).root,seat=new T.Group();fuse(still(operator));cheap(desk.root);operator.position.set(.06,0,.5);operator.rotation.y=pi;seat.add(desk.root,operator);contact(seat,2.3,2.2).position.z=.2;seat.position.set(2.3,0,-1.7);seat.rotation.y=-.5;G.main.add(seat)
 const block=makeCrate(M,.6,.5,.56);contact(block,.95,.9);G.main.add(block)
 const goal=ring(G.main,HUMAN,.52,.045),goal2=ring(G.main,HUMAN,.36,.02)
 const link=makeLink(scene,ROBOT,HUMAN,34,.017),la=V(),lb=V()
 await env.breathe()

 // ---------- круг направлений ----------
 const wheel=new T.Group(),items=[],RAD=2.75;wheel.position.set(0,0,5);G.ring.add(wheel)
 ring(wheel,0xd5d3c6,RAD+.02,.02).material.opacity=.3
 for(const make of minis)items.push(make(M))
 {const g=pedestal(M,.62),s=makeSunkar();s.root.scale.setScalar(.56);s.root.rotation.set(-.06,.5,.12);cheap(s.root,4000);const k=batch();k.cyl(M.steel,0,.36,-.02,.012,.56,10);k.done(g);g.add(s.root)
  items.push({root:g,tick(t){s.update(0,t*.35);s.root.position.y=.7+.012*Math.sin(t*1.3)}})}
 const ex={root:new T.Group(),open:0}
 {const rover=makeRover(M),dive=makeObzor(),mid=pedestal(M,.6),right=pedestal(M,.56),kz=makeKzScout({dirt:.5}).root;cheap(kz,6000);kz.scale.setScalar(.8);kz.position.y=.1;kz.rotation.y=.6;fuse(kz);mid.add(kz)
  const k=batch();for(const s of [-1,1])k.box(M.steel,s*.16,.19,0,.04,.18,.34,.01);k.done(right);dive.root.scale.setScalar(.62);dive.root.position.y=.43;dive.root.rotation.y=-.5;cheap(dive.root,5000);right.add(dive.root)
  ex.root.add(rover.root,mid,right);Object.assign(ex,{left:rover.root,right,mid,tick(t){rover.tick(t);dive.update(0,t)}})}
 items.push(ex)
 items.forEach((o,i)=>{const p=new T.Group(),a=-i*pi/3;p.position.set(Math.sin(a)*RAD,0,Math.cos(a)*RAD);p.rotation.y=a;p.add(o.root);contact(p,1.7,1.7,.6);wheel.add(p);o.slot=p})
 const solids=items.map(o=>{const l=[];o.root.traverse(m=>{if(m.isMesh&&m.castShadow){l.push(m);m.castShadow=false}});return l});let shadowed=-1
 await env.breathe()

 // ---------- у ворот: платформа, укрытие, дым ----------
 const tank=makePlatform(),TP=tank.root;contact(TP,1.7,2.3,.75);cheap(TP,5000);scene.add(TP);let tankD=0,tankTrip=null
 {const k=batch(),walls=new T.Group(),profile=[[-.36,0],[.36,0],[.36,.12],[.17,.36],[.11,1],[-.11,1],[-.17,.36],[-.36,.12]].map(p=>new T.Vector2(...p))
  for(const x of [1.55,2.95]){k.geo(M.concrete,new T.ExtrudeGeometry(new T.Shape(profile),{depth:1.3,bevelEnabled:true,bevelSize:.012,bevelThickness:.012,bevelSegments:1}).rotateY(pi/2).translate(x-.65,0,0));for(const s of [-.35,.35])k.box(M.dark,x+s,.98,0,.09,.07,.24,.01)}
  k.done(walls);walls.position.set(0,0,-5.6);G.why.add(walls)}
 const smoke=puffs(scene,54,{color:0x6e7275,grow:1.5,drag:.35,rise:.16}),dust=puffs(scene,14,{color:0xc9bda8})

 // ---------- строй машин ----------
 const sapper=makeSapper(M),sun=makeSunkar(),sub=new T.Group(),sea=makeObzor()
 sapper.root.position.set(-.55,0,-10.2);sapper.root.rotation.y=.35;sapper.arm.pose(1.75,-.9,.25,.5);fuse(sapper.root);contact(sapper.root,1.2,1.5,.7);G.line.add(sapper.root)
 sun.root.position.set(.55,2.45,-10.4);sun.root.rotation.set(.12,.45,.06);cheap(sun.root,4000);G.line.add(sun.root)
 {const k=batch();for(const s of [-1,1])k.bar(M.steel,V(.55+s*.5,2.52,-10.4),V(.55+s*.5,7,-10.4),.004,5);k.done(G.line,false)}
 {const k=batch();k.box(M.steel,0,.1,0,.74,.05,.95,.015);for(const x of [-1,1])for(const z of [-1,1])k.cyl(M.rubber,x*.3,.05,z*.38,.05,.05,16,'x').box(M.dark,x*.24,.2,z*.24,.05,.18,.07,.01)
  k.done(sub);sea.root.position.y=.56;fuse(cheap(sea.root,5000));sub.add(sea.root);contact(sub,1.2,1.5,.7);sub.position.set(3.35,0,-10.1);sub.rotation.y=-.55;G.line.add(sub)}
 const lamp=new T.SpotLight(0xfff2d8,0,14,.27,.7,1.6);lamp.position.set(0,6,-6.2);scene.add(lamp,lamp.target)
 const spots=[sun.root,TP,sapper.root,B,sub],cloth=spots.map((r,i)=>i===3?null:spotter(r)),cart=spotter(trolley.root)
 const lineAt=[[.55,2.4,-10.4],[-2.5,.5,-10.3],[-.5,.5,-10.2],[1.55,.4,-10.4],[3.35,.5,-10.1]],none=()=>false,casts=spots.map(r=>{const l=[];r.traverse(m=>{if(m.isMesh&&m.castShadow)l.push(m)});return l}),solid=()=>casts.forEach(l=>l.forEach(m=>{m.castShadow=true}))
 const shadeLine=n=>{cloth.forEach((c,i)=>{c?.only(i<n?null:none);casts[i].forEach(m=>{m.castShadow=!low&&i===n-1})});cart.only(n>3?null:none);parts.only(n>3?null:none)}

 // ---------- состояние ----------
 let id='ch1-start',page=0,age=0,pageAge=0,late=false,zone='',zoneAge=9,spread=0,spreadTo=0,turn=0,free=false,emit=0,shownSpread=0,lampTo=0,linkOn=1.02,grab=null,low=false
 const run={mode:'ok',s:0,t:0,back:false,blind:false,bump:0,log:false}
 const last={'ch1-start':1,'ch1-science':5,'ch1-ring':5,'ch1-why':3,'ch1-where':5,'ch1-xray':4,'ch1-cut':5}
 const zoneOf={'ch1-ring':'ring','ch1-why':'why','ch1-where':'line'},onTrack=()=>id==='ch1-cut'||id==='ch1-fault'
 const follow=V(),look=()=>follow
 function say(){const p=page-1,t=id==='ch1-ring'?DIRS[page][2]:id==='ch1-cut'?CUT[MODES[page]][1]:p<0?'':id==='ch1-start'?'*Робот* — автоматическое устройство для производственных и других операций, обычно выполняемых человеком [уч. 222].{{машина сама делает то, что раньше делал человек.}}':id==='ch1-science'?SCIENCE[p][2]:id==='ch1-why'?WHY[p]:id==='ch1-where'?WHERE[p][2]:id==='ch1-xray'?SYS[p][3]:''
  if(t)api.text(t)}
 const cam=(p,instant,time=1.4)=>instant?rig.snap(p):rig.go(p,time)

 // Дорожка поломок: s — доля пути, blind — прямо в ящик, иначе в объезд
 const a0={x:0,z:0},a1={x:0,z:0},a2={x:0,z:0}
 function lane(s,out){const x=-1.55+3.95*s;out.x=x;out.z=.95+(run.blind?0:.84*smooth(x,-.95,.25)*(1-smooth(x,1.2,2.3)))}
 function onLane(s,jump){lane(s,a0);lane(s+.012,a1);lane(s-.012,a2);place(a0.x,a0.z,Math.atan2(a1.x-a2.x,a1.z-a2.z),jump)}
 function tint(m){xray(id==='ch1-cut'?m==='ok'||m==='ext'?{}:{off:m==='int'?'comms':m}:null)}
 function setMode(m){run.mode=m;run.t=0;run.log=false;run.back=run.s>.004;if(!run.back)run.blind=m==='sensor';tint(m)}

 function show(z,instant){if(z===zone)return;const old=zone;zone=z;zoneAge=instant?9:0;for(const k in G)G[k].visible=k===z||!instant&&k===old}
 function apply(instant,back){
  pageAge=0;const m=page,now=instant||back
  if(id==='ch1-start'){
   if(!m){goTo(3.7,.1,-pi/2,1,0,true);cam({at:[-.35,.78,-.35],az:-10,el:7,d:5.3,fov:36,x:.09,y:.05,sway:2,m:{d:12,x:.12,y:.17}},instant)}
   else{goTo(-.25,.1,-pi/2,4.2,.15,back);cam({at:[.25,.62,-.1],az:14,el:9,d:5.5,fov:36,x:.09,y:.035,sway:2,m:{d:12.4,x:-.06,y:.17}},now,3.2)}
  }
  if(id==='ch1-science'){spreadTo=m?1:0;if(now)spread=spreadTo
   parts.only(m?o=>SCIENCE[m-1][1].test(o.name):null)
   cam({at:[.35,m?.5:.34,1.25],az:[34,24,-142,58,-128,20][m],el:m?16:13,d:m?2.75:2.5,fov:30,x:.13,y:.07,sway:3,m:{d:m?5.6:4.7,y:.19}},now,m?1.5:1.8)}
  if(id==='ch1-ring'){if(now){turn=m;ex.open=m===5?1:0}
   cam({at:[0,m===5?.4:.46,5+RAD],az:0,el:13,d:m===5?4.7:3.4,fov:32,x:m===5?.09:.12,y:.09,sway:3,m:m===5?{d:6.4,fov:44,y:.2}:{d:5.6,y:.2}},now)}
  if(id==='ch1-why'){
   const to=m?-6.1:-2.6
   if(back||!m){tankTrip=null;TP.position.z=to}else if(m===1)tankTrip={a:TP.position.z,b:to,t:-.2,d:3.4}
   goTo(...[[.55,-3.9,pi,1,0,true],[.55,-4.3,pi,1.4,1,back],[.45,-7.4,pi,4,.5,back],[.3,-9.9,pi,4.5,1.1,back]][m])
   cam([{at:[.45,.75,-5.2],az:16,el:9,d:7,fov:36,x:.07,y:.07,sway:2,m:{d:14.5,x:-.1,y:.17}},{at:[-.55,.62,-5.4],az:30,el:9,d:4.7,fov:36,x:.12,y:.08,m:{d:8.2,y:.18}},{at:[1.15,.72,-5.7],az:-24,el:11,d:5.6,fov:38,x:.1,y:.07,sway:2,m:{d:13,x:.02,y:.18}},{at:look,az:-3,el:6,d:3.7,fov:42,x:.09,y:.05,sway:2,m:{d:4.2,fov:54,x:0,y:.18}}][m],now,m===3?2.4:1.8)}
  if(id==='ch1-where'){shadeLine(m);lampTo=m?150:0
   if(m){const p=lineAt[m-1];lamp.target.position.set(...p);lamp.position.set(p[0]*.7,m===1?6.4:5.2,-5.8);cam({at:[p[0]*.62,m===1?1.75:.95,-10.3],az:p[0]*-2.4,el:m===1?2:7,d:6.6,fov:38,x:.07,y:m===1?.03:.09,sway:1.5,m:{at:m===4?[2.15,.5,-10.2]:p,d:m===4?12:6.6,y:.19}},now,1.2)}
   else cam({at:[.35,1.25,-10.3],az:0,el:5,d:8.6,fov:40,x:.03,y:.07,sway:1.5,m:{d:23,y:.17}},now)}
  if(id==='ch1-xray'){xray(m?{on:SYS[m-1][0]}:{})
   cam(m===4?{at:[1.05,.62,-.35],az:-14,el:14,d:5.4,fov:36,x:.15,y:.16,sway:2,m:{d:9.4,y:.2}}:{at:[0,.27,.9],az:[38,46,20,64][m],el:[17,30,14,11][m],d:[2.3,1.95,1.9,2.1][m],fov:30,x:.13,y:.07,sway:3,m:{d:4.4,y:.2}},now)}
  if(id==='ch1-cut'){const k=MODES[m]
   if(now){Object.assign(run,{s:back?{ok:1,sensor:.38,int:.32}[k]||0:0,blind:k==='sensor',back:false,mode:k,t:back?9:0,log:back});tint(k);onLane(run.s,true)}else setMode(k)}
 }
 function enter(n,{instant,dir}){
  const was=zone,z=zoneOf[n]||'main',back=dir<0,start=n==='ch1-start'||n==='ch1-science';id=n;free=false;age=0;page=back?last[n]||0:0;late=back&&page>0
  show(z,instant||back);const cold=was!==z||instant
  spreadTo=0;if(cold)spread=0;lampTo=0;run.bump=0
  xray(null);parts.only(null);cart.only(null);if(z!=='line'){cloth[1].only(null);solid()}
  casualty.visible=z==='line';load.visible=z!=='line';man.visible=n==='ch1-start'||z==='why'
  trolley.root.visible=z==='line'||start;TP.visible=z==='why'||z==='line'
  pile.visible=start;seat.visible=!start;block.visible=goal.visible=goal2.visible=onTrack();goal.position.set(2.4,.02,.95);goal2.position.copy(goal.position)
  room.focus(0,{main:0,ring:7,why:-6,line:-10}[z])
  if(z==='main'){man.position.set(start?-1:-2.3,0,start?-1.15:-1.2);man.rotation.y=.45}
  if(z==='why'){man.position.set(2.2,0,-4.75);man.rotation.y=pi-.35;TP.position.x=-1.15;TP.rotation.y=pi}
  if(z==='line'){smoke.clear();trip=null;place(1.35,-9.7,-.62,true);TP.position.set(-2.5,0,-10.3);TP.rotation.y=.42;tankTrip=null;trail(true)}
  if(n==='ch1-science'){goTo(.35,1.25,0,2.2,.1,cold);if(cold){trolley.root.position.set(1.68,0,.1);trolley.root.rotation.y=-pi/2}}
  if(n==='ch1-xray')goTo(0,.9,0,2,0,cold)
  if(onTrack()){trip=null
   if(n==='ch1-fault'){Object.assign(run,{blind:true,s:.385,mode:'sensor',t:9,back:false,log:true,bump:1});onLane(run.s,true)}
   cam(n==='ch1-fault'?{at:look,az:-12,el:16,d:4.1,fov:36,x:.19,y:.1,sway:2,m:{d:8.2,x:0,y:.22}}:{at:look,az:-6,el:23,d:6.4,fov:38,x:.045,y:.25,sway:2,p:{d:7.6,el:27,x:.06,y:.3},m:{d:14.5,x:.02,y:.22}},instant||back)}
  apply(instant,back);if(n==='ch1-start')trail(true)
 }
 // Прицеп держится за сцепку и догоняет тягач по дуге
 let trailRy=-pi/2,trailD=0
 function trail(jump){const o=trolley.root;if(jump){trailRy=state.ry;o.position.set(state.x-Math.sin(trailRy)*1.932,0,state.z-Math.cos(trailRy)*1.932)}
  const hx=state.x-Math.sin(state.ry)*.42,hz=state.z-Math.cos(state.ry)*.42;trailRy=Math.atan2(hx-o.position.x,hz-o.position.z)
  const nx=hx-Math.sin(trailRy)*1.512,nz=hz-Math.cos(trailRy)*1.512;trailD+=(nx-o.position.x)*Math.sin(trailRy)+(nz-o.position.z)*Math.cos(trailRy);o.position.x=nx;o.position.z=nz;o.rotation.y=trailRy;trolley.update(trailD,0)}

 function runLane(dt){
  if(run.back){run.s=Math.max(0,run.s-dt*.62);run.bump=damp(run.bump,0,3,dt);onLane(run.s);if(!run.s){run.back=false;run.blind=run.mode==='sensor';run.t=0}return}
  run.t+=dt;const t=run.t,m=run.mode
  if(m==='ok'&&t>.5)run.s=Math.min(1,run.s+dt*.26*Math.min(1,(t-.5)*2)*(1-.6*smooth(run.s,.9,1)))
  if(m==='sensor'&&t>.5){const s0=run.s;run.s=Math.min(.385,run.s+dt*.2);if(run.s>=.385){if(s0<.385){api.sfx('bad');for(let i=0;i<5;i++)dust.emit(.5,.12,.95+(i-2)*.12,{vx:-.2,vz:(i-2)*.2,size:.25,life:1,op:.35})}run.bump=damp(run.bump,1,7,dt)}}
  if(m==='ext'){if(t<2.2)run.s=Math.min(.3,run.s+dt*.16);else if(t>4.8)run.s=Math.max(0,run.s-dt*.12);if(t>2.2&&!run.log){run.log=true;api.log('СВЯЗЬ ПОТЕРЯНА');api.sfx('lost')}}
  if(m==='int'){run.s=Math.min(.32,run.s+dt*.17*(run.s<.31?1:.3));if(run.s>=.32&&!run.log){run.log=true;api.sfx('lost')}}
  onLane(run.s)
 }
 // ---------- полигон «Диагност» ----------
 const F={},marksF=[[2.3,.2],[-1.4,2.2],[2.2,2.4],[-1.7,.2],[.2,2.6],[2.4,1.2]]
 const goalText=()=>F.fault?'*Что-то отказало.* Попробуй ехать и сверь приборы. Какая это система? Клавиши 1–4.':'Веди робота к *метке*: стрелки или WASD. Скоро что-то откажет. Найдено '+F.n+' из 5.'
 function mark(i){F.mark=i;goal.position.set(marksF[i][0],.02,marksF[i][1]);goal2.position.copy(goal.position)}
 function resetFree(){Object.assign(F,{x:-1.6,z:1.2,ry:pi/2,v:0,n:0,time:0,fault:null,wait:2.6,tele:0,done:false,last:-1});run.bump=0;xray(null);place(F.x,F.z,F.ry,true);mark(0)
  rig.snap({at:look,az:0,el:38,d:5.4,fov:42,x:0,y:-.02,m:{d:8.6,fov:60,y:.05}});api.goal(goalText())}
 function guess(i){if(F.done)return;if(!F.fault){api.toast('Пока всё исправно');return}
  if(FAULTS[i]===F.fault){F.n++;F.fault=null;F.wait=2+1.5*(F.n%2);api.sfx('ok');api.toast('Верно: '+FNAMES[i].toLowerCase()+'. Исправлено')
   if(F.n===5){F.done=true;const t=+F.time.toFixed(1),best=api.record('ch1.faults',t).best,ru=v=>(+v).toFixed(1).replace('.',',');api.goal('*Пять из пяти.* Время '+ru(t)+' с. Рекорд '+ru(best)+' с.')}else api.goal(goalText())
  }else{F.time+=5;api.sfx('bad');api.toast('Не она. Плюс 5 секунд')}
  api.refresh()}
 function drive(dt,inp){
  if(!F.done){F.time+=dt;if(!F.fault&&(F.wait-=dt)<0){let k;do k=Math.floor(Math.random()*4);while(k===F.last);F.last=k;F.fault=FAULTS[k];api.sfx('lost');api.goal(goalText())}}
  const f=F.fault,can=!f||f==='sensor';F.v=damp(F.v,can?inp.y*1.5:0,5,dt);if(can)F.ry-=inp.x*dt*1.9
  let x=clamp(F.x+Math.sin(F.ry)*F.v*dt,-3.1,3.1),z=clamp(F.z+Math.cos(F.ry)*F.v*dt,-.3,3)
  if(Math.hypot(x-block.position.x,z-block.position.z)<.78&&Math.hypot(x-block.position.x,z-block.position.z)<Math.hypot(F.x-block.position.x,F.z-block.position.z)){x=F.x;z=F.z;if(Math.abs(F.v)>.4)api.sfx('bad');F.v=0}
  F.x=x;F.z=z;place(x,z,F.ry)
  if(Math.hypot(x-goal.position.x,z-goal.position.z)<.4){mark((F.mark+1)%marksF.length);api.sfx('relay')}
  if((F.tele-=dt)<0){F.tele=.15;const on=Math.abs(inp.y)+Math.abs(inp.x)>.05,L=f==='comms'
   api.hud({'СВЯЗЬ':L?'нет':'есть','ВИДЕО':L||f==='sensor'?'нет':'есть','КОМАНДА':L?'—':on?f==='control'?'не обработана':'принята':'ждёт','МОТОРЫ':L?'—':!on?'ждут':f==='control'?'нет приказа':f==='actuator'?'стоят':'вращаются','НАЙДЕНО':F.n+' из 5','ВРЕМЯ':F.time.toFixed(0)+' с'})}
 }

 function update(t,dt,c){
  age+=dt;pageAge+=dt;zoneAge+=dt
  if(late&&age>0){late=false;say();api.refresh()}
  if(zoneAge>1.5&&zoneAge-dt<=1.5)for(const k in G)G[k].visible=k===zone
  if(free)drive(dt,c.input)
  else if(onTrack())runLane(dt)
  else if(trip){trip.t+=dt;const q=trip,u=ease(q.t/q.time);place(q.x0+(q.x-q.x0)*u,q.z0+(q.z-q.z0)*u,q.r0+angleTo(q.r0,q.ry)*u);if(q.t>=q.time)trip=null}
  if(id==='ch1-start')trail(false)
  spread=damp(spread,spreadTo,3.4,dt);if(Math.abs(spread-spreadTo)<.002)spread=spreadTo;if(spread!==shownSpread)bot.explode((shownSpread=spread)*.62)
  const spin=id==='ch1-science'&&page===1?age*.55:id==='ch1-xray'&&page===3?age*1.4:0,blind=onTrack()&&(run.mode==='sensor'||run.mode==='control')||free&&F.fault
  bot.update(state.d,t,{distL:state.L+spin,distR:state.R+spin,cameraYaw:blind?0:run.mode==='actuator'&&onTrack()?.75*Math.sin(t*1.6):.35*Math.sin(t*.7)})
  if(onTrack()){block.position.set((free?.5:.95)+run.bump*.05,0,free?1.3:.95);block.rotation.y=run.bump*.05}
  if(G.ring.visible){const to=id==='ch1-ring'?page:0,step=pi/3;turn+=angleTo(turn*step,to*step)/step*(1-Math.exp(-3.6*dt));wheel.rotation.y=turn*step
   ex.open=damp(ex.open,id==='ch1-ring'&&page===5&&pageAge>.7?1:0,3,dt);const s=smooth(ex.open,.02,.7)||.001
   for(const [o,k] of [[ex.left,-1],[ex.right,1]]){o.visible=ex.open>.02;o.position.set(1.22*k*ex.open,0,.1*ex.open-.01);o.scale.setScalar(s)}
   for(const o of items)o.tick(t)
   // Раскрытая тройка закрывает дальние подиумы: их можно не рисовать
   items.forEach((o,i)=>{const far=(i-page+6)%6;o.slot.visible=!(ex.open>=.6&&(low?i<5:i>0&&i<4))&&!(low&&id==='ch1-ring'&&zoneAge>1.5&&far>1&&far<5)})
   // Тень только у переднего предмета: остальные стоят на контактной
   const front=id==='ch1-ring'?page:-1;if(front!==shadowed){shadowed=front;items.forEach((o,i)=>solids[i].forEach(m=>{m.castShadow=i===front}))}}
  if(TP.visible){const q=tankTrip,head=TP.userData.turret;if(q){q.t+=dt;const z=q.a+(q.b-q.a)*ease(q.t/q.d);tankD+=Math.abs(z-TP.position.z);TP.position.z=z;if(q.t>=q.d)tankTrip=null}
   tank.update(tankD,t);head.rotation.y=damp(head.rotation.y,id==='ch1-why'&&page===1&&pageAge>2.6?.5*Math.sin((pageAge-2.6)*.8):0,3,dt)}
  follow.set(state.x,.42,state.z)
  if(onTrack())follow.set(state.x*.4+.75,.42,.6);if(free)follow.set(0,0,1.25)
  if(id==='ch1-why'&&page===3&&pageAge<40&&(emit-=dt)<0){emit=.085;const a=Math.random,near=a()<.22;smoke.emit(near?-.9+a()*2.6:-2+a()*5,.1+a()*.35,near?-9.15:-10.3-a()*1.6,{vx:.12+a()*.25,vy:.04+a()*.14,vz:(a()-.5)*.15,size:near?.3+a()*.25:.55+a()*.6,life:4.4,op:near?.34:.72,color:a()<.5?0x3f4346:0x8b8f91})}
  if(id==='ch1-where'){sun.update(0,t*.3);sapper.update(0,t);sea.update(0,t)}
  lamp.intensity=damp(lamp.intensity,lampTo,5,dt);smoke.update(dt);dust.update(dt)
  if(id==='ch1-xray'&&page===4||id==='ch1-cut'){const lost=free?F.fault==='comms':run.mode==='ext'&&run.t>2.2&&!run.back
   bot.nodes.antenna.getWorldPosition(la);la.y+=.12;lb.set(0,1.32,-.2);seat.localToWorld(lb);linkOn=damp(linkOn,lost?.35:1.02,6,dt);link.set(la,lb,t*.12,linkOn,.55)}
  else{link.mesh.visible=false;linkOn=1.02}
  rig.update(dt,t)
 }
 const lab=(node,offset,title,text,o)=>({node,offset,title,text,...o})
 function labels(){
  const p=page-1
  if(id==='ch1-start')return page?[lab(man,[0,1.45,.1],'Человек','Стоит рядом',{c:'h'}),lab(B,[0,.36,0],'Робот','Везёт груз сам',{c:'r'})]:[lab(man,[0,1.45,.1],'Человек','Обычно носит он'),lab(pile,[.1,.8,.2],'Ящики','Груз для своих')]
  if(id==='ch1-science'&&page){const s=SCIENCE[p];return [lab(bot.nodes[s[3]],s[4],s[0],s[5],{n:page})]}
  if(id==='ch1-ring')return page===5?[lab(ex.left,[.05,.62,.1],'Космическая','Планетоход'),lab(ex.mid,[0,.5,0],'Военная','Робот-разведчик РК'),lab(ex.right,[0,.66,0],'Подводная','«Обзор-600»')]:[lab(items[page].slot,[[-.34,.24,.22],[-.42,.3,.28],[-.3,.3,-.2],[-.4,.5,-.12],[-.3,.62,0]][page],DIRS[page][1],DIRS[page][3],{prefer:page===2?1:-1})]
  if(id==='ch1-why'&&page)return [[lab(TP,[0,.85,.1],'Техника','Датчики, точность, дистанция')],[lab(man,[0,1.5,0],'Человек','Остаётся в укрытии',{c:'h'}),lab(B,[0,.36,0],'Робот','Идёт вперёд',{c:'r'})],[lab(B,[0,.36,0],'Робот в дыму','Человеку сюда нельзя',{c:'r'})]][p]
  if(id==='ch1-where'&&page)return [lab(spots[p],[0,[.1,.95,.75,.4,.75][p],0],WHERE[p][0],WHERE[p][1],{n:page})]
  if(id==='ch1-xray'&&page){const s=SYS[p],l=[lab(bot.nodes[s[4]],s[5],s[1],s[2],{c:'r',n:page})];if(page===4)l.push(lab(seat,[-.1,1.3,.35],'Оператор','Его решение входит через связь',{c:'h',n:'●'}));return l}
  if(id==='ch1-cut')return [lab(goal,[0,.02,0],'Метка','Куда ехать — решает человек',{c:'h',n:'●'})]
  return []
 }
 const turnTo=(v,sfx)=>{page=v;apply(false);say();api.refresh();if(sfx)api.sfx(sfx)}
 return {scene,camera,exposure:1.05,enter,update,labels,quality:q=>{low=q===0;if(id==='ch1-where')shadeLine(page);return room.quality(q)},orbit:(x,y)=>rig.orbit(x,y),zoom:k=>rig.zoom(k),
  space(){if(page>=(last[id]||0))return false;page++;apply(false);say();api.sfx(id==='ch1-where'?'relay':'servo');return true},
  hint:()=>HINTS[id]?.[page],
  controls:()=>id==='ch1-ring'?[{type:'choice',id:'dir',label:'Повернуть круг',value:page,options:DIRS.map((d,i)=>({v:i,label:d[0]}))}]:id==='ch1-cut'?[{type:'choice',id:'mode',label:'Отключить',value:page,options:MODES.map((m,i)=>({v:i,label:CUT[m][0]}))}]:[],
  control(k,v){if(k==='dir'||k==='mode')turnTo(+v);else if(k==='again'){resetFree();api.refresh()}else if(k.startsWith('fault'))guess(+k.at(-1))},
  answer(n,i,ok){run.log=true;run.back=true;run.mode=ok?'ok':'sensor';xray({on:FAULTS[i]})},
  plot:(g,w,h,n,t,pal)=>drawScheme(g,w,h,t,pal,run.back||run.mode==='ext'&&run.t<2.2?'ok':run.mode),
  // Круг направлений поворачивается рукой
  drag(kind,ray){if(id!=='ch1-ring')return false;const x=ray.ray.direction.x;if(kind==='start')grab=x
   if(kind==='move'&&grab!=null&&Math.abs(x-grab)>.09){const to=(page+(x<grab?1:5))%6;grab=x;turnTo(to,'servo')}
   if(kind==='end')grab=null;return true},
  free:onTrack,setFree(on){free=on;if(on){man.visible=false;resetFree()}},goalText,
  freeControls:()=>F.done?[{type:'button',id:'again',label:'Ещё раз'}]:FNAMES.map((n,i)=>({type:'button',id:'fault'+i,label:(i+1)+' · '+n})),
  digit(i){if(free)guess(i)}
 }
}
