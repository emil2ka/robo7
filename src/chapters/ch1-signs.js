import * as T from 'three'
import {landscape} from '../core/landscape.js'
import {makeRig} from '../core/rig.js'
import {V,add,batch,contact,material,ring,ribbon,puffs,glow,random,clamp,damp,ease,smooth,angleTo,HUMAN,ROBOT,OK} from '../core/kit.js'
import {makeKzScout} from '../machines/kzscout.js'
import {makeMannequin,makeSoldier} from '../machines/people.js'
import {makePlatform} from '../platform.js'
import {paints,makeSapper,makeFlag,makeLink,cheap,closed} from './ch1-kit.js'
import {drawSigns} from './ch1-plot.js'
// Степь главы 1, рассвет: пять признаков робота на пяти участках. Дорога z=0, полоса сапёра z=−14, платформа x=15, песок z=15.
const pi=Math.PI,LINE=-14,SAND=15,TX=15,TZ=-13
const points=[[-6.4,.1],[-2.2,-.25],[3.9,.5],[7,-.2]],stone=[1.1,-.15]
const TEXT={
 'ch1-auto':['Обрыв связи не остановил робота','*[[Автономность]]* — самостоятельное выполнение действий по программе или целеуказательной команде с учётом изменяющихся условий среды [уч. 122].{{связи нет, а робот едет дальше и сам объезжает камень.}}'],
 'ch1-universal':['Модуль сменился','*[[Универсальность]]* — самые различные действия, лёгкий переход с одного вида на другой [уч. 123]. {{машина та же, а работа новая. Был разведчик, стал сапёр с тралом.}}'],
 'ch1-cycle':['Команда человека','Ты дал команду, и робот убирает учебный предмет. Искать, помечать и докладывать он умел сам, а опасное действие ждало твоего решения.'],
 'ch1-adapt':['Робот подстроился','*[[Адаптивность]]* — целенаправленное изменение поведения при изменении внешних условий [уч. 123]. {{стало скользко — поехал медленнее и ближе к твёрдому краю.}}']
}
export async function makeSigns(env){
 const {api}=env,scene=new T.Scene(),camera=new T.PerspectiveCamera(),far=(x,z)=>Math.hypot(x-4,z)
 const height=(x,z)=>Math.max(0,far(x,z)-31)*.055*(1+Math.sin(x*.11+z*.09))+.035*Math.sin(x*.7)*Math.sin(z*.6)*smooth(Math.min(Math.abs(z),Math.abs(z-LINE),Math.abs(z-SAND)),1.9,4)
 const bare=(x,z)=>Math.abs(z)<1.5||Math.abs(z-SAND)<1.9||Math.abs(z-LINE)<1.35&&x>-6&&x<5||Math.hypot((x-TX)*.62,z-TZ)<2.9||Math.hypot(x+9.4,z-2.3)<1.9
 const land=await landscape(env,scene,{time:'dawn',size:95,segments:120,grass:7600,grassArea:33,grassScale:.78,height,clear:bare,shadow:8,
  road:'min(min(smoothstep(1.1,2.3,abs(p.y)),smoothstep(1.5,2.7,abs(p.y-15.))),min(smoothstep(1.,1.9,max(abs(p.y+14.),abs(p.x+.5)-4.6)),smoothstep(2.2,3.4,length((p-vec2(15.,-13.))*vec2(.62,1.)))))'})
 land.ground.color.setRGB(1.15,1.24,1.2)
 await env.breathe()
 const M=paints(),rig=makeRig(camera,{floor:height})
 const bot=makeKzScout({dirt:1}),B=bot.root;contact(B,1.05,1.35,.8);closed(cheap(B));scene.add(B)
 const sapper=makeSapper(M),S=sapper.root;contact(S,1.2,1.6,.8);closed(S);scene.add(S)
 const tank=makePlatform(),P=tank.root;contact(P,1.7,2.3,.85);closed(cheap(P,5000));scene.add(P)
 const op=makeSoldier({pose:'operator'}).root,man=makeMannequin().root;for(const m of [op,man]){contact(m,.85,.6,.7);cheap(m);scene.add(m)}
 await env.breathe()
 // ---------- пост оператора ----------
 {const k=batch(),x=-9.4,z=2.3;k.box(M.olive,x+.75,.74,z-.25,.85,.05,.55,.012);for(const a of [-1,1])for(const b of [-1,1])k.bar(M.steel,V(x+.75+a*.36,0,z-.25+b*.2),V(x+.75+a*.36,.72,z-.25+b*.2),.014,8)
  k.box(M.dark,x+.75,.79,z-.25,.4,.05,.32,.012).geo(M.dark,new T.BoxGeometry(.4,.28,.02).translate(0,.14,0).rotateX(0).rotateY(-pi/2).translate(x+.93,.81,z-.25)).box(M.olive,x-.7,.22,z-.6,.7,.44,.45,.03).box(M.dark,x-.7,.45,z-.6,.72,.03,.47,.01)
  k.cyl(M.steel,x-.75,1.7,z-.1,.022,3.4,10).cyl(M.dark,x-.75,.04,z-.1,.2,.08,20).cyl(M.light,x-.75,3.3,z-.1,.04,.42,14)
  for(let i=0;i<3;i++){const a=i*2*pi/3+.4;k.bar(M.dark,V(x-.75,2.6,z-.1),V(x-.75+Math.sin(a)*1.1,.02,z-.1+Math.cos(a)*1.1),.006,5)}
  k.done(scene);op.position.set(x+.12,0,z-.2);op.rotation.y=pi/2}
 const mast=V(-10.15,3.5,2.2),link=makeLink(scene,ROBOT,HUMAN,46,.03),la=V(),lb=V()
 // ---------- камень и точки маршрута ----------
 {const g=new T.IcosahedronGeometry(.6,3),p=g.attributes.position,v=V();for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const k=1+.14*Math.sin(v.x*5+v.y*4)+.1*Math.sin(v.z*8+v.x*6);p.setXYZ(i,v.x*k*1.1,v.y*k*.78,v.z*k)}g.computeVertexNormals()
  const o=add(scene,g,material(0x8b7f6d,0,.95),stone[0],.28,stone[1]);o.castShadow=o.receiveShadow=true;contact(scene,2.1,1.9,.6).position.set(stone[0],.014,stone[1])}
 const marks=points.map(p=>{const r=ring(scene,HUMAN,.42,.05);r.position.set(p[0],.03,p[1]);return r})
 const curve=new T.CatmullRomCurve3([[-7.6,.2],[-6.4,.1],[-2.2,-.25],[-.4,.35],[1.1,1.02],[2.5,.95],[3.9,.5],[7,-.2]].map(p=>V(p[0],0,p[1]))),q=V(),q2=V()
 const trace=ribbon(scene,ROBOT,{width:.07,lift:.035,op:.9});trace.set(curve.getSpacedPoints(180))
 const path=u=>{curve.getPointAt(clamp(u,0,1),q);return [q.x,q.z]}
 // ---------- платформа: модуль разведки, подъёмник, трал ----------
 const scout=new T.Group(),trawl=new T.Group(),drums=[],hook=new T.Group();P.rotation.y=pi/2;P.userData.turret.visible=false
 {const k=batch();k.cyl(M.dark,0,.03,0,.24,.06,28).box(M.olive,0,.13,0,.42,.14,.44,.02).cyl(M.steel,0,.34,-.02,.04,.3,16).box(M.olive,0,.56,0,.34,.17,.24,.02).box(M.dark,0,.66,.03,.36,.02,.28,.006)
  for(const [x,y,r] of [[-.09,.57,.052],[.07,.59,.036],[.08,.52,.026]])k.cyl(M.dark,x,y,.125,r,.04,24,'z').cyl(M.glass,x,y,.146,r*.78,.008,24,'z')
  k.box(M.light,0,.86,-.03,.4,.3,.045,.012).box(M.dark,0,.86,-.06,.34,.24,.03,.01).cyl(M.steel,0,.68,-.04,.03,.12,12);for(const s of [-1,1])k.cyl(M.steel,s*.16,.2,-.12,.012,.06,10)
  k.geo(M.steel,new T.TorusGeometry(.035,.009,8,20).translate(0,1.05,-.03));k.done(scout);scene.add(scout)}
 {const k=batch();for(const s of [-1,1])k.bar(M.olive,V(s*.42,.3,0),V(s*.42,.24,.62),.034,10).box(M.dark,s*.42,.3,-.02,.09,.12,.1,.015)
  k.bar(M.olive,V(-.62,.24,.62),V(.62,.24,.62),.04,12).bar(M.olive,V(-.42,.27,.3),V(.42,.27,.3),.024,10);for(let i=0;i<5;i++)k.box(M.dark,-.52+i*.26,.2,.62,.03,.2,.09,.008)
  k.done(trawl);const w=batch();w.cyl(M.steel,0,0,0,.17,.12,30,'x').cyl(M.dark,0,0,0,.075,.15,16,'x');for(let i=0;i<14;i++){const a=i/14*2*pi;w.geo(M.steel,new T.BoxGeometry(.12,.03,.022).rotateX(-a).translate(0,Math.cos(a)*.178,Math.sin(a)*.178))}
  const tmp=new T.Group();for(const o of w.done(tmp)){const im=new T.InstancedMesh(o.geometry,o.material,4);im.castShadow=im.receiveShadow=true;trawl.add(im);drums.push(im)}
  contact(trawl,1.5,.8,.7).position.z=.62;scene.add(trawl)}
 // Поворотный кран стоит за машиной, чтобы не закрывать её
 {const k=batch(),x=TX-.06,z=TZ-1.55,h=2.7;k.box(M.dark,x,.05,z,1.1,.1,1.0,.02).cyl(M.olive,x,1.4,z,.095,2.6,20).cyl(M.dark,x,.2,z,.16,.2,20).box(M.olive,x,h+.02,z+.72,.13,.17,2.05,.02).bar(M.olive,V(x,1.75,z+.08),V(x,h-.06,z+1.0),.045,10).box(M.dark,x,h+.02,z-.42,.4,.34,.34,.03).box(M.dark,x,h-.13,TZ,.2,.16,.24,.02)
  for(const a of [-1,1])for(const b of [-1,1])k.cyl(M.steel,x+a*.45,.11,z+b*.4,.03,.03,6);k.done(scene)
  const c=batch();c.cyl(M.dark,0,.5,0,.006,1,6);c.done(hook,false);scene.add(hook)}
 // ---------- полоса сапёра ----------
 const object=new T.Group(),flag=makeFlag(M),found=ring(scene,ROBOT,.34,.035),ask=ring(scene,HUMAN,.46,.035)
 {const k=batch();k.cyl(M.olive,0,.045,0,.15,.075,32).cyl(M.dark,0,.088,0,.07,.022,24).geo(M.dark,new T.TorusGeometry(.15,.009,8,36).rotateX(pi/2).translate(0,.05,0)).bar(M.steel,V(-.05,.1,0),V(.05,.1,0),.012,8);k.done(object)}
 scene.add(object,flag.root)
 {const k=batch(),r=random(5);for(const s of [-1,1]){for(let i=0;i<6;i++){const x=-4.9+i*1.9,z=LINE+s*1.25;k.cyl(M.light,x,.28,z,.014,.56,8);if(i<5){const pts=[];for(let j=0;j<=8;j++)pts.push(V(x+1.9*j/8,.5-.07*Math.sin(j/8*pi),z));k.geo(M.light,new T.TubeGeometry(new T.CatmullRomCurve3(pts),10,.007,4))}}}
  for(let i=0;i<26;i++){const x=-5+r()*9.5,z=LINE+(r()<.5?-1:1)*(1.5+r()*1.4),s=.03+r()*.07;k.geo(M.sand,new T.IcosahedronGeometry(s,1).scale(1.3,.7,1).translate(x,s*.4,z))}k.done(scene)}
 // ---------- песок ----------
 const sandy=add(scene,new T.PlaneGeometry(7.4,2.5,74,25).rotateX(-pi/2),new T.MeshStandardMaterial({color:0xd9bf8a,roughness:1,transparent:true,opacity:0,polygonOffset:true,polygonOffsetFactor:-2}),0,.02,SAND-.55);sandy.receiveShadow=true
 {const g=sandy.geometry,p=g.attributes.position,c=new Float32Array(p.count*4),r=random(9);for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i),e=smooth(1-Math.hypot(Math.abs(x)/3.7,z/1.25)**2+.12*Math.sin(x*5+z*3),0,.32),k=.84+.16*Math.sin(z*15+2.2*Math.sin(x*1.7))+(r()-.5)*.1;p.setY(i,e*(.045+.03*Math.sin(z*7+x*1.3)));c.set([k,k,k,e],i*4)}g.setAttribute('color',new T.BufferAttribute(c,4));sandy.material.vertexColors=true;g.computeVertexNormals()}
 const dust=puffs(scene,22,{color:0xd9c09a})
 const rut=ribbon(scene,0x4a3a26,{width:.09,lift:.016,op:.32}),rut2=ribbon(scene,0x4a3a26,{width:.09,lift:.016,op:.32});rut.set([[-20,-.26],[30,-.26]]);rut2.set([[-20,.26],[30,.26]])

 // ---------- состояние ----------
 let id='ch1-auto',page=0,age=0,pageAge=0,late=false,u=0,v=0,lost=false,mod=0,modTo=0,clock=0,cmd=-1,gesture={up:80,bend:40,grip:60,auto:true},wave=0,sand=0,scaleNow=.15,rush=false,free=false,no=0,linkOn=1.02,told='',low=false
 const state={x:0,z:0,ry:pi/2,L:0,R:0,d:0},car={x:0,z:0,ry:pi/2,d:0},look=V(),at=()=>look,joints={}
 for(const n of ['shoulder_R','elbow_R','shoulder_L','elbow_L'])joints[n]=man.getObjectByName('mannequin__'+n)
 const last={'ch1-auto':1,'ch1-universal':1,'ch1-cycle':1,'ch1-adapt':1}
 function drive(x,z,ry,jump){if(!jump){const dd=(x-state.x)*Math.sin(ry)+(z-state.z)*Math.cos(ry),da=angleTo(state.ry,ry);state.d+=dd;state.L+=dd-da*.258;state.R+=dd+da*.258}state.x=x;state.z=z;state.ry=ry;B.position.set(x,0,z);B.rotation.y=ry}
 function crawl(x,ry=pi/2,jump){if(!jump)car.d+=(x-car.x)*Math.sin(ry);car.x=x;S.position.set(x,0,LINE);S.rotation.y=ry}
 const cam=(p,instant,time=1.5)=>instant?rig.snap(p):rig.go(p,time)
 const say=()=>{const t=page&&TEXT[id];if(t){api.text(t[1]);document.querySelector('h1').innerHTML=t[0]}}
 // Цикл сапёра: 0–4 проверка, 4–5.4 находка, 5.4–6.6 отход, 6.6–9.4 флажок, 9.4–11 доклад; команда: ещё 5 с
 const OBJ=.95
 const carry={up:2.0,bend:-1.35}
 function sap(c,k){ // c — часы цикла, k — часы команды (−1, если команды нет)
  let x=-3.1+3.05*smooth(c,0,4)*1-.32*smooth(c,5.4,6.5)-.55*smooth(c,9.5,10.8)
  if(k>=0)x+=.72*smooth(k,.7,2.2)-.55*smooth(k,4.6,6)
  crawl(x);sapper.boom.rotation.y=c<4?.42*Math.sin(c*2.7)*(1-smooth(c,3.2,4)):0;sapper.boom.rotation.x=-1.25*smooth(c,5.2,6.3)
  const f=OBJ-.3-x-.2,h=-.62,down=smooth(c,6.8,8.1)*(1-smooth(c,8.7,9.6)),grab=k>=0?smooth(k,1.9,3)*(1-smooth(k,3.4,4.6)):0
  const reachTo=(depth,fw,hy)=>{sapper.arm.pose(carry.up,carry.bend);const r=sapper.arm,a=[r.shoulder.rotation.x,r.elbow.rotation.x,r.wrist.rotation.x];r.reach(fw,hy,0);r.shoulder.rotation.x=a[0]+(r.shoulder.rotation.x-a[0])*depth;r.elbow.rotation.x=a[1]+(r.elbow.rotation.x-a[1])*depth;r.wrist.rotation.x=a[2]+(r.wrist.rotation.x-a[2])*depth}
  if(grab>0||k>=0)reachTo(grab,OBJ-x-.2,h+.12);else reachTo(down,f,h+.3)
  sapper.arm.grip(k>=0?k>1&&k<3.1?1:.75:c>8.4&&c<9.6?.9:.05)
  const held=c<8.45;flag.root.visible=c>.0
  if(held){sapper.arm.tip.updateWorldMatrix(true,false);q.set(0,.02,0).applyMatrix4(sapper.arm.tip.matrixWorld);flag.root.position.set(q.x,Math.max(0,q.y-.32),q.z);flag.root.rotation.z=0}else flag.root.position.set(OBJ-.3,0,LINE+.2)
  if(k>3.15){sapper.arm.tip.updateWorldMatrix(true,false);q.set(0,-.02,0).applyMatrix4(sapper.arm.tip.matrixWorld);object.position.copy(q);object.position.y=Math.max(.0,q.y-.1)}else object.position.set(OBJ,-.03,LINE+.2)
  flag.cloth.material.color.set(k>4.2?OK:0xb9342f)
  found.visible=c>4&&k<4.2;found.position.set(OBJ,.03,LINE+.2);found.scale.setScalar(1+.12*Math.max(0,1-(c-4)*1.4)+.03*Math.sin(age*5));ask.visible=c>11&&k<0;ask.position.copy(found.position);ask.scale.setScalar(1+.06*Math.sin(age*4))
  sapper.update(car.d,age)
 }
 const stage=()=>cmd>=0?cmd>4.4?5:4:clock<4?0:clock<5.4?1:clock<9.4?2:clock<11?3:4
 // Скорость робота на твёрдом грунте и на песке (доли от обычной)
 const hard=x=>.86*smooth(x,0,.07)*(1-smooth(x,.94,1)),soft=x=>hard(x)*(1-.6*smooth(x,.24,.33)*(1-smooth(x,.68,.77)))
 const modBase=()=>TX+1.55*smooth(mod,.34,.6)+1.9*smooth(mod,.66,1)
 function platform(dt){
  const m0=mod,go=dt*.155;mod=modTo>mod?Math.min(modTo,mod+go):Math.max(modTo,mod-go)
  const x=modBase(),up=smooth(mod,0,.3),dock=TX+1.55;tankD+=x-P.position.x;P.position.set(x,0,TZ);tank.update(tankD,age)
  scout.rotation.y=pi/2;scout.position.set(TX-.06,.465+1.02*up,TZ);trawl.rotation.y=pi/2;const tx=Math.max(x,dock)+.78;trawl.position.set(tx,0,TZ)
  const roll=(tx-dock-.78)/.17;for(let i=0;i<4;i++){m4.makeRotationX(roll+i*.4).setPosition(-.45+i*.3,.18,.62);for(const d of drums)d.setMatrixAt(i,m4)}for(const d of drums)d.instanceMatrix.needsUpdate=true
  const top=2.6,y=scout.position.y+1.08;hook.position.set(TX-.03,y,TZ);hook.scale.y=Math.max(.01,top-y);hook.visible=true
  if(m0<.6&&mod>=.6||m0<.02&&mod>=.02)api.sfx('servo');if(mod>.66&&mod<.99&&modTo>mod&&Math.random()<dt*8)dust.emit(tx+.6,.06,TZ+(Math.random()-.5)*1.1,{vx:-.1,size:.4,life:1.4,op:.25})
 }
 crawl(-3.1,pi/2,true)
 let tankD=0;const m4=new T.Matrix4()
 function apply(instant,back){
  pageAge=0;const now=instant||back
  if(id==='ch1-auto'){if(now){u=back?1:.0;v=0;path(u);drive(q.x,q.z,pi/2,true)}lost=page>0;if(!now&&page){api.log('СВЯЗЬ ПОТЕРЯНА');api.sfx('lost')}
   cam(page?{at,az:-26,el:17,d:5,fov:44,x:.05,y:.11,sway:3,m:{d:8.8,x:0,y:.2}}:{at:[-6.2,.75,.6],az:26,el:11,d:7.4,fov:44,x:.03,y:.12,sway:3,m:{d:13,x:0,y:.2}},now,2.2)}
  if(id==='ch1-universal'){modTo=page;if(now)mod=modTo;cam({at:()=>look,az:-30,el:11,d:5.8,fov:42,x:-.06,y:.13,sway:2,m:{d:9.8,x:0,y:.2}},now,1.8)}
  if(id==='ch1-cycle'){if(!page){clock=back?12:0;cmd=-1;rush=false}else if(back){clock=12;cmd=9}else if(clock<11.2)rush=true;else cmd=0
   cam(page?{at:[.35,.35,LINE],az:-22,el:18,d:3.5,fov:42,x:.04,y:.12,m:{d:6.2,x:0,y:.2}}:{at,az:-20,el:19,d:4.2,fov:42,x:.03,y:.12,sway:2,m:{d:7.6,x:0,y:.2}},now,1.6)}
  if(id==='ch1-adapt'){if(now){u=back?1:0;sand=back?1:0;drive(back?-6.2:-6.2,SAND,pi/2,true)}else if(page)u=0
   cam({at,az:-10,el:19,d:5.7,fov:46,x:.0,y:.14,sway:2,m:{d:14,x:0,y:.2}},now,1.8)}
 }
 function enter(n,{instant,dir}){
  const back=dir<0;id=n;free=false;age=0;page=back?last[n]||0:0;late=back&&page>0;no=0;wave=0;lost=false;dust.clear()
  land.focus({'ch1-universal':TX+1,'ch1-stamp':2}[n]||0,{'ch1-auto':0,'ch1-universal':TZ,'ch1-adapt':SAND,'ch1-stamp':SAND}[n]??LINE)
  const strip=['ch1-cycle','ch1-hand','ch1-three'].includes(n)
  trace.mesh.visible=n==='ch1-auto';marks.forEach(m=>{m.visible=n==='ch1-auto'});found.visible=ask.visible=false
  man.visible=n==='ch1-hand'||n==='ch1-three';man.position.set(-2.25,0,LINE-.35);man.rotation.y=pi/2
  object.visible=flag.root.visible=n==='ch1-cycle';if(n!=='ch1-cycle'){sapper.boom.rotation.x=-1.25;sapper.boom.rotation.y=0}
  if(n!=='ch1-universal'){mod=modTo=n==='ch1-auto'?0:1}
  if(n==='ch1-stamp'){drive(2.5,SAND+.1,pi/2,true);crawl(.35,pi/2,true);S.position.z=SAND}else if(strip&&n!=='ch1-cycle'){if(S.position.z!==LINE||instant)crawl(-.75,pi/2,true)}
  if(n==='ch1-hand')cam({at:[-1.42,.86,LINE],az:-6,el:6,d:5.6,fov:40,x:-.05,y:.12,sway:2,m:{d:10.6,x:0,y:.2}},instant||back)
  if(n==='ch1-three')cam({at:[-1.3,.86,LINE],az:20,el:6,d:4.9,fov:40,x:.11,y:.09,sway:2,m:{d:9.8,x:0,y:.22}},instant||back)
  if(n==='ch1-stamp')cam({at:[.2,.6,SAND],az:28,el:9,d:6.6,fov:44,x:-.2,y:.17,sway:2,m:{d:13,x:0,y:-.05}},instant||back,2)
  gesture.auto=true;apply(instant,back)
 }
 function update(t,dt,c){
  age+=dt;pageAge+=dt
  if(late&&age>0){late=false;say();api.refresh()}
  land.update(t,c.q,camera);dust.update(dt)
  // Автономность: до обрыва робот ждёт у первой точки, дальше идёт сам
  if(id==='ch1-auto'){const end=page?1:.42;const to=page&&pageAge<1?0:u<end-.004?.95:0;v=damp(v,to*(1-.55*smooth(u,end-.1,end)),3,dt);u=Math.min(end,u+v*dt/curve.getLength())
   curve.getPointAt(u,q);curve.getTangentAt(u,q2);drive(q.x,q.z,Math.atan2(q2.x,q2.z));trace.draw(Math.max(.001,u));marks.forEach((m,i)=>m.material.color.set(state.x>points[i][0]-.05?OK:HUMAN));look.set(state.x+.35,.3,state.z)
   if(v>.5&&Math.random()<dt*7)dust.emit(state.x-.5,.05,state.z+(Math.random()-.5)*.5,{vx:-.15,size:.3,life:1.3,op:.22})
   if(c.id===id&&page&&u>=.996&&told!=='auto'){told='auto';api.log('ТОЧКА ДОСТИГНУТА')}if(!page)told=''
   bot.nodes.antenna.getWorldPosition(la);la.y+=.14;linkOn=damp(linkOn,lost?.16:1.02,5,dt);link.set(la,mast,t*.1,linkOn,.5)
  }else{link.mesh.visible=false;linkOn=1.02}
  if(id==='ch1-universal'||id==='ch1-stamp'||!P.userData.ready){platform(id==='ch1-universal'?dt:0);P.userData.ready=true;look.set((P.position.x+TX)*.5+.35,.72,TZ)}
  if(id==='ch1-cycle'){const w=stage();clock+=dt*(rush?4:1);if(rush&&clock>11.2){rush=false;cmd=0}if(cmd>=0)cmd+=dt
   if(!page&&!late&&stage()!==w){const s=stage();if(s===1)api.sfx('sonar');if(s===3)api.sfx('relay');if(s===4){api.log('ДОКЛАД: ПРЕДМЕТ ОБОЗНАЧЕН');api.refresh()}}
   sap(clock,cmd);look.set(car.x+.5,.35,LINE)}
  if(id==='ch1-hand'||id==='ch1-three'){
   if(car.x!==-.75||S.position.z!==LINE)crawl(Math.abs(car.x+.75)<.004?-.75:damp(car.x,-.75,2.6,dt))
   if(gesture.auto){gesture.up=78+34*Math.sin(t*.8);gesture.bend=44+34*Math.sin(t*1.15+1);gesture.grip=50+45*Math.sin(t*1.7)}
   if(id==='ch1-three'){wave=damp(wave,no?1:0,4,dt);gesture.up=no===1?128:no===2?70:78+10*Math.sin(t*.8);gesture.bend=no===1?26+24*Math.sin(age*7):40;gesture.grip=no===1?80:30}
   G.up=damp(G.up,gesture.up,9,dt);G.bend=damp(G.bend,gesture.bend,9,dt);G.grip=damp(G.grip,gesture.grip,9,dt)
   const a=G.up*pi/180,b=G.bend*pi/180;joints.shoulder_R.rotation.set(-a,0,-.05);joints.elbow_R.rotation.x=-b;sapper.arm.pose(a,b,no===2?.4*Math.sin(age*8)*Math.max(0,1-age*.0):0);sapper.arm.grip(G.grip/100);sapper.update(car.d,t)}
  if(id==='ch1-adapt'){
   sand=damp(sand,page&&pageAge>.2?1:0,2.4,dt);const f=page?soft:hard,wait=page?pageAge>2.4:age>.6
   if(page&&pageAge<2.3&&Math.random()<dt*26)dust.emit((Math.random()-.5)*6,.5+Math.random()*.4,SAND-.6+(Math.random()-.5)*1.6,{vy:-.25,size:.6,life:1.2,op:.3})
   const spin=page?smooth(pageAge,.1,1.7):0,to=page?pi/2-pi*spin:pi/2
   if(page&&pageAge<2.4)drive(state.x,state.z,to)
   else if(wait&&u<1){u=Math.min(1,u+dt*Math.max(.05,f(u))*.2)
    const X=a=>(page?1:-1)*(6.2-12.4*a),Z=a=>SAND+(page?1.02*smooth(a,.16,.34)*(1-smooth(a,.7,.9)):0),e=.01,dx=X(u+e)-X(u-e),dz=Z(u+e)-Z(u-e);drive(X(u),Z(u),Math.atan2(dx,dz))
    if(f(u)>.6&&Math.random()<dt*9)dust.emit(state.x+(page?.5:-.5),.05,state.z+(Math.random()-.5)*.5,{vx:page?.2:-.2,size:.32,life:1.3,op:.24})}
   look.set(state.x*.72,.25,SAND)}
  else sand=damp(sand,0,3,dt)
  sandy.material.opacity=sand;sandy.visible=sand>.01
  if(id==='ch1-stamp'){S.position.z=SAND;P.position.set(-2.6,0,SAND);trawl.position.set(-2.6+.78,0,SAND);tank.update(tankD,t);sapper.arm.pose(2.35,-1.7);sapper.arm.grip(.2);sapper.update(car.d,t);scout.position.y=1.485;look.set(1,.5,0)}
  // На слабой машине дальние участки не рисуются
  P.visible=trawl.visible=!low||id==='ch1-universal'||id==='ch1-stamp';scout.visible=!low||id==='ch1-universal';S.visible=!low||id!=='ch1-auto'&&id!=='ch1-adapt';op.visible=!low||id==='ch1-auto'
  bot.update(state.d,t,{distL:state.L,distR:state.R,cameraYaw:.35*Math.sin(t*.7)})
  const goal=id==='ch1-auto'?page?.82:.18:id==='ch1-cycle'?cmd>=0?.3:clock>.5?.7:.4:id==='ch1-adapt'?page?.86:.62:.2
  scaleNow=damp(scaleNow,goal,3,dt)
  rig.update(dt,t)
 }
 const G={up:78,bend:44,grip:50}
 const lab=(node,offset,title,text,o)=>({node,offset,title,text,...o})
 function labels(){
  if(id==='ch1-auto')return page?[lab(B,[0,.4,0],'Робот','Решает сам, как ехать',{c:'r'}),{pos:[stone[0],.8,stone[1]],title:'Камень',text:'В программе его не было'}]:[lab(op,[0,1.5,0],'Оператор','Видит маршрут',{c:'h'}),lab(B,[0,.4,0],'Робот','Идёт по точкам',{c:'r'}),{pos:[points[1][0],.05,points[1][1]],title:'Точка',text:'Поставил человек',c:'h',n:'●'}]
  if(id==='ch1-universal')return page?[lab(trawl,[-.5,.35,.62],'Трал','Проход в минном поле'),lab(P,[-.55,.35,.1],'Шасси','То же самое')]:[lab(scout,[0,.9,.05],'РЛС','Замечает движение'),lab(scout,[-.09,.57,.15],'Камеры, тепловизор','Видят днём и ночью'),lab(trawl,[-.3,.3,.62],'Трал','Ждёт своей очереди')]
  if(id==='ch1-cycle')return page?[lab(sapper.arm.wrist,[0,0,0],'Манипулятор','Убирает по команде',{c:'r'})]:[lab(sapper.boom,[0,-.12,.62],'Металлоискатель','Ищет сам',{c:'r'}),lab(sapper.arm.elbow,[0,0,0],'Манипулятор','Ставит флажок')]
  if(id==='ch1-hand')return [lab(joints.elbow_R,[0,0,0],'Локоть','У человека',{c:'h'}),lab(sapper.arm.elbow,[0,0,0],'Локоть','У манипулятора',{c:'r'}),lab(sapper.arm.tip,[0,0,0],'Захват','Работает как кисть',{c:'r'})]
  if(id==='ch1-adapt')return page?[lab(B,[0,.4,0],'Робот','Сам сбавил ход',{c:'r'}),{pos:[-1.2,.08,SAND-.8],title:'Песок',text:'Новые условия'}]:[lab(B,[0,.4,0],'Робот','Держит скорость',{c:'r'})]
  return []
 }
 const names={'ch1-auto':'АВТОНОМНОСТЬ','ch1-universal':'УНИВЕРСАЛЬНОСТЬ','ch1-cycle':'АВТОМАТИЧНОСТЬ','ch1-hand':'АНТРОПОМОРФИЗМ','ch1-adapt':'АДАПТИВНОСТЬ'}
 const range=(k,label,min,max)=>({type:'range',id:k,label,min,max,step:1,value:Math.round(gesture[k]),unit:k==='grip'?'%':'°'})
 return {scene,camera,exposure:scene.userData.exposure,enter,update,labels,quality:n=>{low=n===0;return land.quality(n)},orbit:(x,y)=>rig.orbit(x,y),zoom:k=>rig.zoom(k),
  space(){if(page>=(last[id]||0))return false;page++;apply(false);say();return true},
  hint(){if(page&&last[id])return {'ch1-auto':'Дальше · новая работа','ch1-universal':'Дальше · робот-сапёр','ch1-cycle':'Дальше · рука робота','ch1-adapt':'Дальше · проверка'}[id]},
  who:()=>({'ch1-auto':page?'robot':'human','ch1-universal':'human','ch1-cycle':page||clock>11?'human':'robot','ch1-hand':'human','ch1-adapt':'robot'})[id],
  controls(){if(id==='ch1-hand')return [range('up','Плечо',35,140),range('bend','Локоть',0,100),range('grip','Захват',0,100)]
   if(id==='ch1-universal')return [{type:'choice',id:'module',label:'Модуль',value:page,options:[{v:0,label:'Разведка'},{v:1,label:'Трал'}]}];return []},
  control(k,val){if(k in gesture){if(gesture.auto)Object.assign(gesture,{auto:false,up:Math.round(G.up),bend:Math.round(G.bend),grip:Math.round(G.grip)});gesture[k]=+val}
   if(k==='module'&&+val!==page){page=+val;apply(false);if(page)say();else{api.text('Снова разведка: модуль вернулся на то же шасси.');document.querySelector('h1').innerHTML='Одно шасси, два дела'}api.refresh()}},
  answer(n,i,ok){no=ok?1:2;age=0},
  plot(g,w,h,n,t,pal){if(!names[n])return
   drawSigns(g,w,h,n,pal,{value:scaleNow,name:names[n],move:!['ch1-universal','ch1-hand'].includes(n),path,points,stone,u,lost,mod,stage:stage(),up:G.up*pi/180,bend:G.bend*pi/180,sand,runs:page,hard,soft})}
 }
}
