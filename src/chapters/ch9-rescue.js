import * as T from 'three'
import {V,add,batch,contact,glow,material,puffs,random,ring,smooth,ease,clamp,damp,lerp,angleTo,canvasTexture,softGround,ROBOT} from '../core/kit.js'
import {paints,makeSapper} from './ch1-kit.js'
// Площадка МЧС: огонь за опорой, завал в проходе, бочки, закрытый ящик. Машина сама проезжает путь, инструмент работает до конца.
const START=[1,.6],AIM=[[-.95,-2.55],[-.42,-2.05],[-.75,-2.35],[-.5,-2.1]],POST=[-.06,-1.05]
const along=(a,d)=>{const x=START[0]-a[0],z=START[1]-a[1],l=Math.hypot(x,z);return [a[0]+x/l*d,a[1]+z/l*d]}
const ROUTE=[[START,[1.4,-.45],[1.25,-1.5]],[START,along(AIM[1],1.03)],[START,along(AIM[2],1.42)],[START,along(AIM[3],1.5)]]
const curve=p=>new T.CatmullRomCurve3(p.map(([x,z])=>V(x,0,z)),false,'centripetal')
export function makeRescue(scene,scout,shade,api){
 const root=new T.Group();scene.add(root)
 const steel=material(0x5e5a4f,.42,.55),light=material(0xcac4b1),dark=material(0x1c2022),cement=material(0x8a8276,0,.92),char=material(0x26211d,0,.95),M=paints(),rand=random(923)
 const G=[0,1,2,3].map(()=>{const g=new T.Group();root.add(g);return g})
 // ---------- пожар: горящая тара и навес на одной опоре ----------
 {const b=batch();for(const [x,z,s,r,y] of [[0,0,.52,.2,0],[.5,.12,.42,-.3,0],[-.46,.2,.44,.5,0],[.12,.05,.36,.7,.5]])b.box(char,x,y+s/2,z,s,s,s,.02,r).box(dark,x,y+s*.75,z,s*1.04,.05,s*1.04,.01,r)
  const g=new T.Group();b.done(g);g.position.set(AIM[0][0],0,AIM[0][1]);G[0].add(g);contact(g,1.9,1.5,.8)}
 const support=new T.Group();support.position.set(POST[0],0,POST[1]);G[0].add(support)
 {const b=batch();b.cyl(steel,0,1,0,.055,2).cyl(dark,0,.06,0,.17,.12,20).box(steel,0,1.98,0,1.5,.09,.09,.01).box(steel,0,1.98,0,.09,.09,1,.01)
  for(let i=0;i<4;i++)b.cyl(light,0,.4+i*.32,0,.058,.11);for(let i=-6;i<=6;i++)b.box(light,i*.125,2.05,0,.1,.03,1.1,.008);b.done(support)}
 const flameMap=canvasTexture(64,128,(g,w,h)=>{const r=g.createRadialGradient(32,88,2,32,80,46);r.addColorStop(0,'#fff');r.addColorStop(.4,'#fffb');r.addColorStop(1,'#fff0');g.fillStyle=r;g.beginPath();g.moveTo(32,2);g.bezierCurveTo(40,42,62,62,60,92);g.bezierCurveTo(58,120,6,120,4,92);g.bezierCurveTo(2,62,24,42,32,2);g.fill()})
 const hot=new T.Color(0xffe39a),cool=new T.Color(0xb8321c),flames=Array.from({length:26},(_,i)=>{const s=new T.Sprite(softGround(new T.SpriteMaterial({map:flameMap,transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}),.12));s.renderOrder=6;G[0].add(s);return {s,u:i/26,x:(rand()-.5)*1.15,z:(rand()-.5)*.5,k:.7+rand()*.6}})
 const halo=glow(G[0],0xffb867,3.4,.3);halo.position.set(AIM[0][0],.7,AIM[0][1]);const lamp=new T.PointLight(0xffb066,0,7,1.6);lamp.position.set(AIM[0][0]+.2,.9,AIM[0][1]+.55);scene.add(lamp)
 // ---------- завал: две груды, плита в проёме и вход за ней ----------
 const slab=new T.Group();G[1].add(slab)
 {const b=batch();for(const s of [-1,1])for(let i=0;i<22;i++){const y=Math.max(0,.62-i*.028)*rand();b.box(i%3?cement:steel,s*(.72+rand()*.75),.09+y,-.1+rand()*.62-.2,.26+rand()*.32,.13+rand()*.08,.2+rand()*.2,.02,rand()*3)}
  b.box(cement,-1.25,1.05,-.75,1.5,2.1,.2,.02).box(cement,1.25,1.05,-.75,1.5,2.1,.2,.02).box(cement,0,1.86,-.75,1.1,.5,.2,.02).box(dark,0,.8,-.9,1,1.62,.06,.01).box(light,0,1.6,-.64,1.12,.05,.05,.01)
  for(const s of [-1,1])b.box(light,s*.53,.8,-.64,.05,1.62,.05,.01).box(dark,s*1.25,1.3,-.64,.6,.6,.03,.01);const g=new T.Group();b.done(g);g.position.set(AIM[1][0],0,AIM[1][1]-.1);G[1].add(g)
  const k=batch();k.box(cement,0,.1,0,.52,.2,.3,.025).box(steel,-.3,.12,.05,.14,.018,.018,.004).box(steel,.3,.08,-.06,.12,.018,.018,.004);k.done(slab)}
 // ---------- заражение: бочки и лужа ----------
 const spill=new T.Mesh(new T.CircleGeometry(.62,40).rotateX(-Math.PI/2),new T.MeshStandardMaterial({color:0x5d6a2e,roughness:.12,metalness:.1,transparent:true,opacity:.86,polygonOffset:true,polygonOffsetFactor:-3}))
 {const g=new T.Group(),b=batch();g.position.set(AIM[2][0],0,AIM[2][1]);for(const [x,z] of [[-.5,-.22],[0,-.4],[.48,-.2]]){b.cyl(steel,x,.31,z,.2,.62,28);for(const y of [.03,.31,.6])b.cyl(dark,x,y,z,.206,.025,28);b.box(light,x,.42,z+.2,.16,.13,.012,.004)}
  b.cyl(steel,.02,.2,.2,.2,.62,28,'x');for(const x of [-.28,.02,.32])b.cyl(dark,x,.2,.2,.206,.025,28,'x');b.done(g);spill.position.set(.1,.014,.32);spill.scale.set(1.15,1,.62);g.add(spill);G[2].add(g)}
 // ---------- находка ----------
 {const g=new T.Group(),b=batch();b.box(steel,0,.18,0,.64,.36,.43,.05).box(dark,0,.29,0,.66,.025,.455);for(const x of [-.2,.2])b.box(dark,x,.18,0,.05,.4,.47);b.done(g);contact(g,1,.8,.8);g.position.set(AIM[3][0],0,AIM[3][1]);g.rotation.y=.35;G[3].add(g)}
 // ---------- машины и инструмент ----------
 const sapper=makeSapper(M);sapper.root.visible=false;scene.add(sapper.root)
 const cannon=new T.Group(),mast=new T.Group(),gun=new T.Group();scene.add(cannon,mast);cannon.add(gun)
 {const b=batch();b.box(light,0,.11,-.2,.42,.2,.36,.05).box(dark,0,.12,-.2,.43,.04,.37,.05).cyl(steel,0,.1,.08,.075,.2,20);b.done(cannon);const k=batch();k.cyl(dark,0,.03,0,.06,.12,18).bar(steel,V(0,.05,-.1),V(0,.12,.2),.036,16).bar(light,V(0,.12,.2),V(0,.165,.42),.03,16).bar(dark,V(0,.165,.42),V(0,.176,.48),.036,16);k.done(gun);gun.position.y=.2
  const m=batch();m.cyl(steel,0,.2,0,.018,.4).box(light,0,.44,0,.2,.12,.14,.02).cyl(dark,0,.44,.08,.035,.03,18,'z').cyl(dark,0,.52,0,.06,.04,20);m.done(mast)}
 // ---------- струя: летит по параболе, живёт в каплях ----------
 const end=curve(ROUTE[0]).getPointAt(1),aim=V(AIM[0][0],.42,AIM[0][1]),face=Math.atan2(aim.x-end.x,aim.z-end.z),deck=.36,nozzle=V(end.x+Math.sin(face)*.48,deck+.376,end.z+Math.cos(face)*.48)
 const arc=(u,out)=>out.set(lerp(nozzle.x,aim.x,u),lerp(nozzle.y,aim.y,u)+1.5*u*(1-u)*.62,lerp(nozzle.z,aim.z,u)),arcPts=Array.from({length:25},(_,i)=>arc(i/24,V()))
 const stream=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(arcPts),40,.022,8),new T.MeshBasicMaterial({color:0xe9f4f6,transparent:true,opacity:.62,depthWrite:false}));stream.renderOrder=5;scene.add(stream)
 const ND=110,drops=new T.InstancedMesh(new T.SphereGeometry(1,6,5),new T.MeshBasicMaterial({color:0xf2f9fa,transparent:true,opacity:.7,depthWrite:false}),ND),seed=Array.from({length:ND},()=>[rand(),rand()-.5,rand()-.5,.6+rand()]),o=new T.Object3D(),at=V();drops.frustumCulled=false;drops.renderOrder=5;scene.add(drops)
 const smoke=puffs(root,26,{color:0x3c3935,grow:2.2,rise:1,drag:.25}),steam=puffs(root,22,{color:0xe8ecec,grow:2,rise:.8}),dust=puffs(root,12,{color:0xb09a80})
 const scan=ring(root,ROBOT,1,.02)
 let was='',mode=0,time=0,burn=1,act='idle',path=curve(ROUTE[0]),len=1,car=scout,tool=-1,tick=0,fell=false,heading=0,low=false
 const p=V(),d=V(),tip=V(),axis=V(),near=.62
 const wreck=()=>{const l=Math.hypot(START[0]-POST[0],START[1]-POST[1]);return new T.LineCurve3(V(START[0],0,START[1]),V(POST[0]+(START[0]-POST[0])/l*near,0,POST[1]+(START[1]-POST[1])/l*near))}
 function hide(){root.visible=stream.visible=drops.visible=sapper.root.visible=cannon.visible=mast.visible=false;lamp.intensity=0;smoke.clear();steam.clear();dust.clear()}
 // act: 'idle' — ждёт выбора, 'go' — верный инструмент, 'wrong' — не тот, 'crash' — правило без опоры
 function play(what,useTool){act=what;tool=useTool;time=0;burn=1;fell=false;tick=0;support.quaternion.identity();smoke.clear();steam.clear();dust.clear()
  car=tool===1||tool===3?sapper:scout;sapper.root.visible=car===sapper;scout.root.visible=car===scout;sapper.boom.visible=tool===3;cannon.visible=tool===0;mast.visible=tool===2
  path=what==='crash'?wreck():curve(ROUTE[mode]);len=path.getLength()
  slab.position.set(AIM[1][0],0,AIM[1][1]);slab.rotation.set(0,.35,0);sapper.arm.pose(2.2,-1.9,0,.3);sapper.arm.grip(.4)}
 function enter(m,useTool=-1){mode=m;root.visible=true;G.forEach((g,i)=>g.visible=i===m);play('idle',useTool)}
 function update(t,dt){
  if(!root.visible)return
  time+=dt
  const T0=act==='crash'?1.9:2.7,fwd=act==='go'||act==='crash'?ease(time/T0):act==='wrong'?.42*smooth(time,0,1.3)*(1-smooth(time,2.1,3.4)):0
  path.getPointAt(fwd,p);path.getTangentAt(clamp(fwd,.001,.999),d)
  heading=Math.atan2(d.x,d.z)+(act==='wrong'?.22*Math.sin((time-1.35)*11)*smooth(time,1.3,1.4)*(1-smooth(time,1.8,2.1)):0)
  car.root.position.copy(p);car.root.rotation.y=heading;car.update(fwd*len,t);shade.position.set(p.x,shade.position.y,p.z);shade.rotation.y=heading
  const w=time-T0,ok=act==='go'
  // ствол: доворот на огонь, струя, пар
  if(cannon.visible){cannon.position.set(p.x,deck,p.z);cannon.rotation.y=heading;gun.rotation.y=ok?angleTo(heading,face)*smooth(time,T0-.9,T0+.3):0}
  const wet=ok&&mode===0?smooth(w,.35,.8):0;stream.visible=drops.visible=wet>0
  if(wet){stream.geometry.setDrawRange(0,Math.floor(40*wet)*48);for(let i=0;i<ND;i++){const [a,b,c,s]=seed[i],u=(a+t*1.9)%1,k=u*u*.2;arc(u,at);o.position.set(at.x+b*k*2,at.y+c*k*1.6,at.z+b*k);o.scale.setScalar(u<wet?.009*s+.014*u*s:0);o.updateMatrix();drops.setMatrixAt(i,o.matrix)}drops.instanceMatrix.needsUpdate=true}
  if(mode===0){
   if(wet>=1)burn=Math.max(0,burn-dt*.3)
   for(const [i,f] of flames.entries()){const lean=low&&i%2;const u=(f.u+t*.85*f.k)%1,v=Math.sin(Math.PI*u);f.s.visible=burn>.03&&!lean;f.s.position.set(AIM[0][0]+f.x*(1-.55*u)+.05*Math.sin(t*7+f.u*20),.32+u*.95*burn,AIM[0][1]+f.z+.12);f.s.scale.set((.46-.26*u)*burn,(.98-.25*u)*burn,1);f.s.material.color.copy(hot).lerp(cool,u);f.s.material.opacity=v*.55*burn}
   halo.material.opacity=burn*(.26+.06*Math.sin(t*17)+.04*Math.sin(t*29));lamp.intensity=burn*(9+1.6*Math.sin(t*19)+1.2*Math.sin(t*31))
   if((tick-=dt)<0){tick=.11;const a=rand();if(burn>.15)smoke.emit(AIM[0][0]+(a-.5)*.8,1.15,AIM[0][1],{vx:.12+a*.2,vy:.75,size:.7,life:2.6,op:.5*burn});if(wet>.9&&time<T0+7)steam.emit(AIM[0][0]+(a-.5)*.9,.5,AIM[0][1]+.2,{vx:(a-.5)*.7,vy:.7,size:.45,life:1.7,op:.34})}
  }else lamp.intensity=0
  if(act==='crash'&&w>0){const l=Math.hypot(START[0]-POST[0],START[1]-POST[1]),dx=(POST[0]-START[0])/l,dz=(POST[1]-START[1])/l,q=clamp(w/1.15,0,1),a=1.38*q*q*(1-(q>=1?.03*Math.exp(-(w-1.15)*5)*Math.abs(Math.sin((w-1.15)*13)):0));support.quaternion.setFromAxisAngle(axis.set(dz,0,-dx),a)
   if(q>=1&&!fell){fell=true;for(let i=0;i<9;i++)dust.emit(POST[0]+dx*(.6+rand()*1.4),.1,POST[1]+dz*(.6+rand()*1.4),{vx:(rand()-.5)*1.2,vy:.35,vz:(rand()-.5),size:.6,life:1.7,op:.42})}}
  // захват: дотянуться, сжать, поднять, отвести в сторону, положить
  if(mode===1&&ok&&car===sapper){const s0=smooth(w,0,.9),up=smooth(w,1.25,2),side=smooth(w,2,3.2),down=smooth(w,3.2,3.9),rel=smooth(w,4.05,4.4),turn=lerp(.245,-1.3,side),h=lerp(lerp(.1,-.4,s0),.02,up)-.42*down+.3*rel,f=lerp(.45,.8,s0)-.1*up+.12*down
   sapper.arm.reach(f,h,turn);sapper.arm.grip(1.1-.55*smooth(w,.9,1.2)+.55*rel)
   if(w>1.2&&w<4.05){sapper.root.updateMatrixWorld(true);sapper.arm.tip.getWorldPosition(tip);slab.position.set(tip.x,Math.max(0,tip.y-.2),tip.z);slab.rotation.y=.35+turn-.245}}
  // сапёр: камера и рука над ящиком, не касаясь
  if(mode===3&&ok&&car===sapper){const s=smooth(w,0,1.2);sapper.arm.reach(lerp(.35,.86,s),lerp(.1,.16,s)+.02*Math.sin(t*1.3),.12+.16*Math.sin(t*.7)*s)}
  if(mast.visible){mast.position.set(p.x,.4,p.z);mast.rotation.y=heading+(ok?.5*Math.sin(t*.9)*smooth(w,0,.6):0)}
  scan.visible=ok&&mode>1&&w>.2;if(scan.visible){const k=(w*.45)%1;scan.position.set(AIM[mode][0],.05,AIM[mode][1]);scan.scale.setScalar((mode===2?1.25:.8)*(.35+.75*k));scan.material.opacity=.95*(1-k*k)}
  smoke.update(dt);steam.update(dt);dust.update(dt)
  const sign=(burn<.1)+'/'+fell+'/'+(ok&&w>3.9);if(sign!==was){was=sign;api.refresh()}
 }
 hide()
 return {enter,play,update,hide,quality(q){low=q===0},labels(){const l=[],ok=act==='go'&&time>6.6
   if(mode===0)l.push({pos:[AIM[0][0]-.3,.62,AIM[0][1]],title:burn<.1?'Очаг потушен':'Очаг',text:burn<.1?'':'Горит тара'},act==='crash'&&fell?{pos:[POST[0]-.25,.25,POST[1]-.45],title:'Опора упала',text:'Навес обрушен'}:{pos:[POST[0],1.35,POST[1]],title:'Хрупкая опора',text:'Держит навес'})
   if(mode===1)l.push({pos:[AIM[1][0],.95,AIM[1][1]-.75],title:'Вход',text:ok?'Проход открыт':'Закрыт обломками'})
   if(mode===2)l.push({pos:[AIM[2][0],.62,AIM[2][1]-.35],title:'Бочки',text:'Что вытекло — неизвестно'})
   if(mode===3)l.push({pos:[AIM[3][0],.4,AIM[3][1]],title:'Закрытый ящик',text:'Людям подходить нельзя'})
   return l}}
}
