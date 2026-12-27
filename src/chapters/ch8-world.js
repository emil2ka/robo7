import * as T from 'three'
import {V,ROBOT,BAD,add,batch,material,clamp,lerp,ease,smooth,contact,glow,puffs,ribbon,beam,ring,damp,angleTo,marks} from '../core/kit.js'
import {makeRig} from '../core/rig.js'
import {landscape,TIMES} from '../core/landscape.js'
import {makeSlambot} from '../machines/slambot.js'
import {makeTruck} from '../scout.js'
import {makeRuins,makeRng,wrap} from '../algo/ruins.js'
import {createLidar,scan,ECHO,pulse} from '../algo/lidar.js'
import {wheelPath} from '../algo/odometry.js'
import {createLoop} from '../algo/loop.js'
import {createMcl} from '../algo/mcl.js'
import {createEkf} from '../algo/ekf.js'
import {createFastSlam} from '../algo/fastslam.js'
import {buildRuins,sweep3D} from './ch8-ruins.js'
import {liveSlam,ru} from './ch8-slam.js'
import {makePlots} from './ch8-plots.js'
import {beats} from './ch8-beats.js'
// Мир ruins: карта ruins.js → стены; робот, облака, пути и ошибки считают модули algo/*. Карты рисует ch8-plots.js
const DEG=180/Math.PI,LAP=11,SEED=2
const TXT={
 'ch8-start':[null,'*Построение карты*: отметить объекты и препятствия, сохранить [уч. 136]. Робот въехал в пролом, и на карте появились первые стены.','*Локализация*: где я на этой карте? Вместе две задачи и есть позиционирование [уч. 136].'],
 'ch8-slam':[null,'Первое: *измерить расстояние* до объектов. Это делают лидар или камеры [уч. 137].','Второе: *оценить своё смещение*. Датчики в колёсах считают обороты: это [[одометрия]] [уч. 137].','Третье: *свести всё вместе*. Компьютер строит карту и сразу ищет на ней себя.'],
 'ch8-lidar':[null,'Стекло: луч проходит насквозь. Лидар видит комнату, а витрину может не заметить.','Чёрная резина почти не отражает свет. Ответа нет, и на карте пустое место.','Дым возвращает луч раньше стены. На карте появляются ложные точки [доп. sensors].'],
 'ch8-night':[null,'Луч лидара невидим глазу. Здесь мы показали его бирюзовым. Он светит сам, поэтому темнота ему не мешает.','Оборот закончен: на карте стены и проход. Чёрные «тени» — места за стенами, туда луч не достал.'],
 'ch8-where':[null,'Робот сравнивает: то, что видит лидар, похоже на карту в этой точке? Непохожие догадки убирает, похожие оставляет [доп. slam].','Нашёл себя! Карта есть — нужна только локализация. Карты нет — обе задачи сразу: это SLAM [уч. 136].'],
 'ch8-encoder':[null,'Это [[одометрия]]: использование данных о движении приводов для оценки перемещения [уч. 137]. Глаза роботу для этого не нужны.'],
 'ch8-drift':[null,'Белый пунктир — настоящий путь. Робот вернулся к старту, а думает, что стоит в другом месте.'],
 'ch8-lap2':[null,'Второй круг не помог: ошибка выросла. Поправка к учебнику: сами по себе колёса точнее не станут [доп. slam].'],
 'ch8-snap':[null,'Робот узнал угол, мимо которого уже проезжал. Он связывает начало пути с концом, и поправка расходится по всей карте.','Робот понял: «Я здесь уже был!» Поправка разошлась по всему пути, и стены сошлись. Это *замыкание петли* [доп. slam].'],
 'ch8-false':[null,'Робот принял чужой угол за свой, и вся карта сломалась. Лучше пропустить знакомое место, чем узнать чужое [доп. fabmap].'],
 'ch8-three':[null,'*Фильтр частиц* [уч. 137]. Сразу сто догадок, где робот. Каждый замер отбрасывает непохожие. Остаются те, что ближе к правде.','*SLAM на графах* [уч. 137]. Точки пути связаны, как пружинками. Робот узнал знакомое место — пружинки подтянули весь путь на место.']}
const HINT={'ch8-start':['Что ему нужно?','А где он сам?','Дальше · две задачи сразу'],'ch8-slam':['Чем он меряет?','А своё движение?','Кто это сводит?','Дальше · лидар'],'ch8-lidar':['А если стекло?','А чёрная резина?','А дым?','Дальше · ночь'],'ch8-night':['Включить лидар','К концу оборота','Дальше · робот без старта'],
 'ch8-where':['Сравнить со сканом','К ответу','Дальше · счёт колёс'],'ch8-encoder':['Что это даёт?','Дальше · круг по руинам'],'ch8-drift':['Показать правду','Дальше · второй круг'],'ch8-lap2':['К концу круга','Дальше · узнать место'],'ch8-snap':['Узнать место','К результату','Дальше · а если ошибиться?'],'ch8-false':['Обознаться один раз','Дальше · три метода'],'ch8-three':['Фильтр частиц','SLAM на графах','Дальше · узнать по камере']}
const LAST={'ch8-start':2,'ch8-slam':3,'ch8-lidar':3,'ch8-night':1,'ch8-where':2,'ch8-encoder':1,'ch8-drift':1,'ch8-lap2':1,'ch8-snap':2,'ch8-false':1,'ch8-three':2}
const css=document.createElement('style');css.textContent=`body.free[data-world=ruins] #plot{left:auto;right:var(--pad);top:auto;bottom:13%;width:30vw;height:46vh}
@media(orientation:portrait){body[data-world=ruins]:not(.free) #plot.right{top:33vh}body[data-world=ruins]:not(.free) #plot.corner{top:6.6em;bottom:auto;height:25vh;left:50vw}body.free[data-world=ruins] #plot{top:9vh;bottom:auto;left:50vw;right:4vw;width:auto;height:25vh}}`;document.head.append(css)

export async function makeRuinsWorld(env){
 const {api}=env,scene=new T.Scene(),camera=new T.PerspectiveCamera(48,1,.03,320),world=makeRuins({seed:1})
 const near=(x,z)=>{let d=99;for(let i=0;i<world.route.length;i+=8)d=Math.min(d,Math.hypot(world.route[i].x-x,world.route[i].y+z));return d}
 const flat=(x,z)=>{const r=Math.max(0,Math.hypot(x*.86,z)-17);return r*r/(r+9)*.10*(1+.7*Math.sin(x*.13+z*.09))+Math.min(1,r*.2)*(.12*Math.sin(x*.5+z*.3))}
 const land=await landscape(env,scene,{time:'evening',size:110,height:flat,shadow:19,grass:5200,grassArea:40,grassScale:.8,poles:false,road:'smoothstep(15.,21.,length(p*vec2(.86,1.)))*.8+.12',
  clear:(x,z)=>Math.abs(x)<17&&Math.abs(z)<13.5&&(near(x,z)<1.9||world.clearance(x,-z)<.3)||Math.abs(x-5.85)<1.5&&z>5&&z<19||Math.abs(x-2)<9&&z>17&&z<34})
 await env.breathe()
 const R=await buildRuins(scene,world,env.breathe,land.ground.normalMap),rig=makeRig(camera,{floor:flat})
 const sunDir=V(.62,.46,-.72).normalize().multiplyScalar(40);land.sun.position.copy(sunDir);land.sun.target.position.set(0,0,0);land.sun.intensity=3.5
 // колонна у руин
 const column0=makeTruck(),column=[0,1].map(i=>{const m=i?column0.clone():column0;m.traverse(o=>{if(o.isMesh)o.castShadow=true});m.position.set(1.2-i*4.4,flat(1.2-i*4.4,22+i*3.5),22+i*3.5);m.rotation.y=Math.PI-.12;scene.add(m);contact(m,3,8,.6);return m})
 await env.breathe()
 // робот
 const bot=makeSlambot();scene.add(bot.root);contact(bot.root,.78,.86,.7);const dust=puffs(scene,34,{color:0xb09a80})
 let P=world.poseAt(0),dl=0,dr=0,lift=0,moved=0
 const movingCasters=[]
 for(const root of [bot.root,...column])root.traverse(o=>{if(o.isMesh&&o.castShadow)movingCasters.push(o)})
 const setBot=(p,jump=false)=>{if(!jump){const [a,b]=wheelPath(P,p);if(Math.abs(a)+Math.abs(b)<2.5){dl+=a;dr+=b;moved=Math.abs(a+b)/2}}P=p;bot.root.position.set(p.x,lift,-p.y);bot.root.rotation.y=p.th+Math.PI/2}
 const botAt=()=>vb.set(P.x,.3,-P.y),vb=V(),va=V(),vc=V()
 // где робот себя считает
 const ghost=new T.Group();scene.add(ghost);{const m=new T.MeshBasicMaterial({color:ROBOT,transparent:true,opacity:.95,depthWrite:false,toneMapped:false,side:T.DoubleSide});ring(ghost,ROBOT,.72,.09)
  const s=new T.Shape();s.moveTo(0,.5);s.lineTo(.3,-.3);s.lineTo(0,-.12);s.lineTo(-.3,-.3);const a=add(ghost,new T.ShapeGeometry(s).rotateX(Math.PI/2),m,0,.05,0);a.renderOrder=4
  const p=add(ghost,new T.CylinderGeometry(.02,.02,2.6,6,1,true),new T.MeshBasicMaterial({color:ROBOT,transparent:true,opacity:.5,depthWrite:false,toneMapped:false}),0,1.3,0);p.renderOrder=4}
 const setGhost=p=>{ghost.position.set(p.x,.03,-p.y);ghost.rotation.y=p.th+Math.PI/2}
 const truthR=ribbon(scene,0xffffff,{width:.13,kind:'dash',max:260,lift:.05}),estR=ribbon(scene,ROBOT,{width:.13,max:260,lift:.07})
 // облако карты в мире: вертикальные штрихи там, где робот поставил стены
 const MAXP=22000,xy=new Float32Array(MAXP*2),ends=new Int32Array(1000),cpos=new Float32Array(MAXP*6),cg=new T.BufferGeometry();for(let i=0;i<MAXP;i++)cpos[i*6+4]=1
 cg.setAttribute('position',new T.BufferAttribute(cpos,3).setUsage(T.DynamicDrawUsage))
 const cu={c:{value:new T.Color(ROBOT)},op:{value:.5},h:{value:1.5}}
 const cloud=new T.LineSegments(cg,new T.ShaderMaterial({uniforms:cu,transparent:true,depthWrite:false,toneMapped:false,vertexShader:'varying float v;uniform float h;void main(){v=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position.x,.05+position.y*h,position.z,1.);}',
  fragmentShader:'varying float v;uniform vec3 c;uniform float op;void main(){gl_FragColor=vec4(c,op*(1.-.75*v));\n#include <colorspace_fragment>\n}'}));cloud.frustumCulled=false;cloud.renderOrder=5;scene.add(cloud)
 let cloudKey='',cloudN=0,cloudV=0
 function fillCloud(poses,n,scans,step=2){
  let o=0;for(let i=0;i<n;i++){const c=Math.cos(poses[i*3+2]),s=Math.sin(poses[i*3+2]),x=poses[i*3],y=poses[i*3+1],q=scans[i]
   for(let k=i%step;k<360&&o<MAXP;k+=step)if(q.r[k]){const X=x+c*q.px[k]-s*q.py[k],Y=y+s*q.px[k]+c*q.py[k];xy[o*2]=X;xy[o*2+1]=Y;const j=o*6;cpos[j]=cpos[j+3]=X;cpos[j+2]=cpos[j+5]=-Y;o++}ends[i]=o}
  cloudN=o;cg.attributes.position.needsUpdate=true;cloudV++;return o
 }
 const cloudUpTo=n=>{const k=n>0?ends[n-1]:0;cg.setDrawRange(0,k*2);return k}
 // узлы и связи графа
 const links=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xaab2b8,transparent:true,opacity:.85,toneMapped:false}));links.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(400*6),3));links.frustumCulled=false;links.renderOrder=4;scene.add(links)
 const loopE=Array.from({length:22},()=>{const m=add(scene,new T.BoxGeometry(1,.05,.12),new T.MeshBasicMaterial({color:ROBOT,transparent:true,opacity:.95,toneMapped:false,depthWrite:false}));m.renderOrder=6;m.visible=false;return m})
 function setLinks(run,springs){
  let n=0,k=0;const a=links.geometry.attributes.position.array,p=run.est
  for(const e of run.edges){const x1=p[e.i*3],y1=p[e.i*3+1],x2=p[e.j*3],y2=p[e.j*3+1]
   if(e.kind==='odom'){if(springs&&n<400){a.set([x1,.09,-y1,x2,.09,-y2],n*6);n++}}
   else if(k<loopE.length){const m=loopE[k++],l=Math.hypot(x2-x1,y2-y1);m.visible=l>.08||e.kind==='false';m.material.color.setHex(e.kind==='false'?BAD:ROBOT);m.position.set((x1+x2)/2,.16,-(y1+y2)/2);m.scale.set(Math.max(.1,l),1,e.kind==='false'?2:1);m.rotation.y=Math.atan2(y2-y1,x2-x1)}}
  for(;k<loopE.length;k++)loopE[k].visible=false
  links.visible=springs;links.geometry.setDrawRange(0,n*2);links.geometry.attributes.position.needsUpdate=true
 }
 const hideLinks=()=>{links.visible=false;for(const m of loopE)m.visible=false}
 // частицы-догадки
 const NP=300,arrow=(()=>{const s=new T.Shape();s.moveTo(0,.34);s.lineTo(.17,-.2);s.lineTo(0,-.08);s.lineTo(-.17,-.2);return new T.ShapeGeometry(s).rotateX(Math.PI/2)})(),parts=new T.InstancedMesh(arrow,new T.MeshBasicMaterial({color:ROBOT,side:T.DoubleSide,transparent:true,opacity:.9,depthWrite:false,toneMapped:false}),NP);parts.frustumCulled=false;parts.renderOrder=4;scene.add(parts)
 const tmp=new T.Object3D(),setParts=(f,n,size)=>{for(let i=0;i<n;i++){tmp.position.set(f.x[i],.1+.0004*i,-f.y[i]);tmp.rotation.set(0,f.th[i]+Math.PI/2,0);tmp.scale.setScalar(size(i));tmp.updateMatrix();parts.setMatrixAt(i,tmp.matrix)}parts.count=n;parts.instanceMatrix.needsUpdate=true}
 // ориентиры и овалы неуверенности
 const stakes=new T.Group();scene.add(stakes);{const b=batch(),w=material(0xd9d6cb,0,.6),d=material(0x2a2d30,0,.7);for(const l of world.landmarks){for(let i=0;i<5;i++)b.cyl(i%2?d:w,l.x,.2+i*.4,-l.y,.05,.4,12)}b.done(stakes)}
 const ovals=Array.from({length:11},()=>{const m=add(scene,new T.RingGeometry(.9,1,56).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:ROBOT,transparent:true,opacity:.95,depthWrite:false,toneMapped:false,side:T.DoubleSide}));m.renderOrder=4;const f=add(m,new T.CircleGeometry(.9,40).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:ROBOT,transparent:true,opacity:.16,depthWrite:false,toneMapped:false}));f.renderOrder=3;return m})
 // луч и импульс
 const ray1=beam(scene,ROBOT,.009,.32),spark=glow(scene,ROBOT,.5),spot=glow(scene,ROBOT,.34),smoke=puffs(scene,46,{color:0xa9a7a3,grow:.7,drag:.9,rise:.08})
 await env.breathe()
 // ---------- ночная развёртка ----------
 const nightS=11.6,NP0=world.poseAt(nightS),SW=sweep3D(world,R.solid,NP0),sg=new T.BufferGeometry();sg.setAttribute('position',new T.BufferAttribute(SW.pos,3));sg.setAttribute('phase',new T.BufferAttribute(SW.phase,1))
 const su={k:{value:0},px:{value:1},c:{value:new T.Color(ROBOT)},o:{value:V(NP0.x,.485,-NP0.y)}}
 const dots=new T.Points(sg,new T.ShaderMaterial({uniforms:su,transparent:true,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending,
  vertexShader:'attribute float phase;varying float a;uniform float k,px;uniform vec3 o;void main(){float d=k-phase;float r=distance(position,o);a=step(0.,d)*(.34+.5*exp(-r*.09)+1.5*exp(-d*26.));vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_Position.z-=.0006*gl_Position.w;gl_PointSize=px*clamp(26./-p.z,1.5,4.6)*(1.+.8*exp(-d*30.));}',
  fragmentShader:'varying float a;uniform vec3 c;void main(){if(a<.01||length(gl_PointCoord-.5)>.5)discard;gl_FragColor=vec4(mix(c,vec3(1.),clamp(a-1.,0.,.7)),min(a,1.));\n#include <colorspace_fragment>\n}'}));dots.frustumCulled=false;dots.renderOrder=6;scene.add(dots)
 const fan=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:ROBOT,transparent:true,opacity:.3,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false})),FN=5;fan.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(SW.rings*FN*6),3));fan.frustumCulled=false;fan.renderOrder=6;scene.add(fan)
 const flat2=scan(world,NP0,makeRng(3))
 function setFan(k){const a=fan.geometry.attributes.position.array;let n=0
  for(let j=0;j<FN;j++){const i=((Math.floor(k*SW.az)-j)%SW.az+SW.az)%SW.az,t=NP0.th+i/SW.az*2*Math.PI,x=Math.cos(t),y=Math.sin(t);for(let r=j%2;r<SW.rings;r+=2){const d=SW.dist[i*SW.rings+r]||8;a.set([NP0.x,.485,-NP0.y,NP0.x+x*d,.485+d*SW.tan[r],-(NP0.y+y*d)],n*6);n++}}
  fan.geometry.setDrawRange(0,n*2);fan.geometry.attributes.position.needsUpdate=true}
 // ---------- вечер ↔ ночь ----------
 const skyU=land.sky.material.uniforms,E=TIMES.evening,N=TIMES.night,hemi=scene.children.find(o=>o.isHemisphereLight),rim=scene.children.find(o=>o.isDirectionalLight&&o!==land.sun),tuft=scene.children.find(o=>o.isInstancedMesh&&o.material.isMeshBasicMaterial),grass0=tuft.material.color.clone(),motes=scene.children.filter(o=>o.isPoints&&o!==dots)
 const L0={sun:land.sun.intensity,hemi:hemi.intensity*1.25,rim:rim.intensity,env:scene.environmentIntensity*1.15},fogA=new T.Color(E.fog),fogB=new T.Color(0x04070b);let dark=0,darkTo=0
 function night(k){for(const n of ['zen','hor','cloud','lit','disk']){const a=E[n],b=N[n],u=skyU[n].value;u.set(lerp(a[0],b[0]*.6,k),lerp(a[1],b[1]*.6,k),lerp(a[2],b[2]*.6,k))}skyU.stars.value=smooth(k,.6,1)
  land.sun.intensity=lerp(L0.sun,.02,ease(Math.min(1,k*1.5)));hemi.intensity=lerp(L0.hemi,.05,k);rim.intensity=lerp(L0.rim,.02,k);scene.environmentIntensity=lerp(L0.env,.03,k);scene.fog.color.copy(fogA).lerp(fogB,k);scene.fog.density=lerp(.0125,.02,k);tuft.material.color.copy(grass0).multiplyScalar(lerp(1,.03,k));for(const m of motes)m.visible=k<.5}
 night(0)

 // ---------- данные кругов ----------
 let seed=SEED,diff=.4,slip=1.5,run,none,errs,base
 const offs=s=>s>world.routeLength?.25*Math.sin((s-world.routeLength)*.21):0,trueAt=s=>world.poseAt(s,offs(s))
 function fresh(o={}){return createLoop({world,seed,mode:'none',diffPct:diff,slipPct:slip,...o}).run()}
 function rebuild(){none=base=fresh();errs=none.errLog;run=null}
 rebuild();await env.breathe()
 const lerpPose=(a,s)=>{const i=clamp(Math.floor(s),0,none.N-2),u=clamp(s-i,0,1),t=a[i*3+2];return {x:lerp(a[i*3],a[i*3+3],u),y:lerp(a[i*3+1],a[i*3+4],u),th:t+wrap(a[i*3+5]-t)*u}}
 const recognized=()=>{const r=fresh();r.recognize();while(!r.done)r.step();return r}
 const pts=(arr,n)=>Array.from({length:n},(_,i)=>[arr[i*3],-arr[i*3+1]])
 const truthPts=Array.from({length:241},(_,i)=>{const p=trueAt(i*world.routeLength/120);return [p.x,-p.y]})
 // путь от колонны через пролом на кольцо
 const PRE=[];{const c=new T.CatmullRomCurve3([V(4.6,0,-19),V(5.5,0,-15.5),V(5.85,0,-12),V(5.85,0,-9.4),V(6.2,0,-7.6),V(7.4,0,-6.45),V(8.3,0,-6.2)]),n=170;for(let i=0;i<=n;i++){const p=c.getPointAt(i/n),t=c.getTangentAt(i/n);PRE.push({x:p.x,y:p.z,th:Math.atan2(t.z,t.x)})}PRE.len=c.getLength()}
 const S1=(()=>{let b=9,bs=0;for(let s=0;s<60;s+=.1){const p=world.poseAt(s),d=Math.hypot(p.x-8.3,p.y+6.2);if(d<b){b=d;bs=s}}return bs})()
 const introPose=d=>{if(d<PRE.len){const u=d/PRE.len*(PRE.length-1),i=Math.floor(u),k=u-i,a=PRE[i],b=PRE[Math.min(i+1,PRE.length-1)];return {x:lerp(a.x,b.x,k),y:lerp(a.y,b.y,k),th:a.th+wrap(b.th-a.th)*k}}return world.poseAt(S1+d-PRE.len)}
 let intro=null,introD=0
 function goIntro(d){if(!intro||d<introD-.01){introD=0;intro=liveSlam(world,introPose(0),{seed:3,diff:.12,slip:.8})}while(introD<d){introD=Math.min(d,introD+.12);intro.move(introPose(introD))}setBot(introPose(d))}
 goIntro(0)

 // ---------- лидар: четыре материала ----------
 const LS=[{s:12.3,a:-90,name:'кирпич',az:-100},{s:5.9,a:-90,name:'стекло',az:-96},{s:17.6,a:null,to:[11.35,-8.2],name:'чёрная резина',az:-60},{s:12.3,a:-90,name:'дым',az:-100,smoke:[{x:2.9,y:-7.75,r:.75,k:1.5}]}].map((o,i)=>{
  const p=world.poseAt(o.s),want=o.to?Math.atan2(o.to[1]-p.y,o.to[0]-p.x):o.a/DEG,k=((Math.round((want-p.th)*DEG)%360)+360)%360
  let sc=null;for(let q=1;q<40;q++){sc=createLidar({world,pose:p,seed:q,smoke:o.smoke||[]}).run();if(!o.smoke||sc.status[k]===ECHO.smoke)break}
  const a=p.th+k/DEG,wall=world.cast(p.x,p.y,a),st=sc.status[k],d=sc.r[k]||wall.d
  return {...o,p,k,sc,a,st,d,wall:wall.d,ns:pulse(d).tNs,dir:V(Math.cos(a),0,-Math.sin(a))}})

 // ---------- состояние ----------
 let id='',said=0,ph=0,pt=0,s=0,dirty=false,truth=false,cloudId='',mcl=null,mclT=0,mclFrom=null,mclSeed=1,ekf,pf,three=0,tick=0,np=100,extra=null,shown=0,free=false,play=null,flash=0,final=false,noneN=0
 const once=marks(),B=()=>beats.find(b=>b.id===id)
 function cloudFrom(key,poses,n,scans,step){if(cloudId!==key){cloudId=key;fillCloud(poses,n,scans,step)}}
 const show=o=>{ghost.visible=!!o.ghost;truthR.mesh.visible=!!o.truth;estR.mesh.visible=!!o.est;cloud.visible=!!o.cloud;parts.visible=!!o.parts;stakes.visible=!!o.stakes;for(const m of ovals)m.visible=!!o.ovals;dots.visible=fan.visible=!!o.dots;ray1.mesh.visible=spark.visible=spot.visible=!!o.beam;if(!o.links)hideLinks()}
 const step=n=>{ph=n;pt=0;dirty=true;once.reset()}
 // позы камеры. x<0 — предмет слева от карты
 const over={at:[0,0,.4],az:-14,el:58,d:47,fov:42,x:-.235,y:.13,sway:2,m:{x:0,y:.285,d:62,el:62}}
 const chase={at:()=>va.set((P.x+ghost.position.x)/2,.2,(-P.y+ghost.position.z)/2),az:-24,el:50,d:15,fov:46,x:-.235,y:.13,m:{x:0,y:.285,d:20}}
 const cams={
  'ch8-start':()=>ph?{at:()=>va.set(P.x,.4,-P.y),az:ph>1?-8:2,el:ph>1?64:60,d:ph>1?9.5:11,fov:46,x:ph>1?-.05:.02,y:ph>1?.08:.02,m:{x:0,y:.04,d:10,el:46}}:{at:[3.4,1.1,15],az:9,el:8,d:16.5,fov:44,x:-.02,y:.06,sway:1.5,m:{at:[4,1,16],d:19,y:.13}},
  'ch8-slam':()=>({at:()=>va.set(P.x,.3,-P.y),az:0,el:ph===2?9:19,d:ph===2?1.75:ph?1.95:2.5,fov:32,x:.0,y:.05,m:{x:-.035,y:.026,d:ph===2?2.72:3.3,el:ph===2?22:19}}),
  'ch8-lidar':()=>{const l=LS[ph];return {at:[l.p.x+l.dir.x*l.wall*.42,.62,-l.p.y+l.dir.z*l.wall*.42],az:l.az,el:32,d:ph===1?6.3:4.9,fov:47,x:-.088,y:.078,sway:1.5,m:{az:ph===2?-82:-164,el:65,x:-.02,y:.076,d:ph===1?8.9:7.6}}},
  'ch8-night':()=>ph?{at:[NP0.x+.4,1.1,-NP0.y-1.6],az:-34,el:30,d:15.5,fov:50,x:.0,y:.02,sway:5,m:{x:0,y:.1,d:21}}:{at:[NP0.x+4.2*Math.cos(NP0.th),.62,-NP0.y-4.2*Math.sin(NP0.th)],az:NP0.th*DEG-90,el:-3,d:4,fov:52,x:0,y:0,m:{d:4,x:0,y:.1}},
  'ch8-where':()=>({...over,az:0,el:66}),
  'ch8-encoder':()=>({at:()=>bot.nodes.encoderL.getWorldPosition(va),az:90,el:11,d:.86,fov:30,x:-.03,y:.07,m:{x:-.045,y:.02,d:1.35}}),
  'ch8-drift':()=>ph?over:chase,'ch8-lap2':()=>over,'ch8-snap':()=>({...over,az:8,el:ph?64:52,d:ph?45:40}),'ch8-false':()=>({...over,az:14}),'ch8-three':()=>({...over,az:[-14,6,20][three]}),
  'ch8-quiz':()=>({...over,az:-6}),
  'ch8-stamp1':()=>({at:()=>va.set(P.x,.5,-P.y),az:94,el:32,d:4.15,fov:45,x:-.19,y:.09,sway:2,m:{x:0,y:-.11,d:5.5,el:42}}),
  'ch8-stamp2':()=>({at:()=>va.copy(column[0].position).setY(1.6).add(vc.set(1.4,0,-1)),az:38,el:9,d:12.5,fov:44,x:-.2,y:.06,m:{x:0,y:-.06,d:17}})}
 let snapCam=true
 const move=(time=1.5)=>{const p=cams[id]();snapCam?rig.snap(p):rig.go(p,time);snapCam=false}
 function scene3(){ // что видно на этом шаге
  none=base;darkTo=id==='ch8-night'?1:0;lift=0;for(const [i,p] of column.entries()){
   p.visible=id==='ch8-start'||id==='ch8-stamp2'
   if(p.visible){const x=1.2-i*4.4,z=22+i*3.5;p.position.set(x,flat(x,z),z)}
  }
  land.sun.shadow.needsUpdate=true
  if(id==='ch8-start'){goIntro(final?PRE.len:ph?introD:0);show({ghost:ph>1,cloud:ph>0})}
  if(id==='ch8-slam'){if(!intro||introD<PRE.len-.2)goIntro(PRE.len);show({cloud:true})}
  if(id==='ch8-lidar'){show({beam:true});setBot(LS[ph].p,true)}
  if(id==='ch8-night'){show({dots:ph>0});setBot(NP0,true)}
  if(id==='ch8-where'){show({parts:true,ghost:ph>1});newMcl()}
  if(id==='ch8-encoder'){show({});s=4;dl=dr=0;setBot(world.poseAt(s),true)}
  if(id==='ch8-drift'){show({ghost:true,est:true,cloud:true,truth:ph||truth});startLap(0)}
  if(id==='ch8-lap2'){truth=!!ph||truth;show({ghost:true,est:true,cloud:true,truth});startLap(60)}
  if(id==='ch8-snap'){run=fresh();if(final){run=recognized()}showRun();show({est:true,cloud:true,truth,links:1});setBot(trueAt(120),true);if(final)setLinks(run,false)}
  if(id==='ch8-false'){if(!run||!run.edges.some(e=>e.kind==='loop')||run.edges.some(e=>e.kind==='false'))run=recognized();if(final){run.injectFalse();while(!run.done)run.step()}showRun();show({est:true,cloud:true,truth,links:1});setLinks(run,false);setBot(trueAt(120),true)}
  if(id==='ch8-three')goThree(ph)
  if(id==='ch8-quiz'){run=null;extra=null;startLap(120);show({ghost:true,est:true,cloud:true});s=120}
  if(id==='ch8-stamp1'||id==='ch8-stamp2'){run=run&&run.edges.some(e=>e.kind==='loop')&&!run.edges.some(e=>e.kind==='false')?run:recognized();showRun();show({cloud:id==='ch8-stamp1',est:id==='ch8-stamp1'});if(id==='ch8-stamp1'){s=40;setBot(world.poseAt(s),true)}else setBot({x:4.4,y:-17.3,th:-1.9},true)}
 }
 function showRun(){cloudId='run';fillCloud(run.est,run.n,run.scans);cloudUpTo(run.n);estR.set(pts(run.est,run.n));estR.draw(1)}
 function startLap(from){s=from;cloudFrom('none'+seed+'/'+diff+'/'+slip,none.est,none.n,none.scans);estR.set(pts(none.est,none.n));truthR.set(truthPts);if(final)s=from+60;s=Math.min(120,s);setBot(trueAt(s),true);drawLap()}
 function drawLap(){noneN=Math.min(none.n,Math.floor(s)+1);cloudUpTo(noneN);estR.draw(s/120);truthR.draw(s/120);setGhost(lerpPose(none.est,s))}
 function newMcl(){mcl=createMcl({world,seed:mclSeed});mclT=0;mclFrom=null;if(final){mcl.run()}setBot({...mcl.truth},true);setParts(mcl,200,()=>1);setGhost(mcl.mean)}
 function goThree(n){three=n;tick=0;show({ovals:n===0,stakes:n<2,parts:n===1,est:n!==1,cloud:n===2,links:n===2,truth:truth&&n===2})
  for(const m of ovals)m.visible=false
  if(n===0){ekf=createEkf({world,seed:1});estR.set([[0,0],[0,.01]])}
  if(n===1){pf=createFastSlam({world,seed:1,particles:np})}
  if(n===2){run=fresh();showRun();setLinks(run,true);setBot(trueAt(120),true)}
  if(final&&n===2){run=recognized();showRun();setLinks(run,true)}}
 const v2=[];function ekfStep(){ekf.step();setBot({...ekf.truth});for(let i=0;i<11;i++){const o=i*5,e=ekf.ellipses,m=ovals[i];m.visible=e[o+2]>0;if(m.visible){m.position.set(e[o],.08+i*.001,-e[o+1]);m.scale.set(Math.max(.12,e[o+2]),1,Math.max(.12,e[o+3]));m.rotation.y=e[o+4]}}
  if(ekf.k>2&&ekf.k%2===0){v2.length=0;for(let i=0;i<ekf.k;i++)v2.push([ekf.pathX[i],-ekf.pathY[i]]);estR.set(v2)}
  if(ekf.loop){flash=1;api.sfx('lidar')}}
 // анимация графа: одно совмещение или одна итерация за такт
 function runStep(dt,springs){
  if(!run||run.done)return false
  tick+=dt;let changed=false
  while(tick>0&&!run.done){const m=run.phase==='match';if(m&&run.attempts%4===0)api.sfx('lidar');run.step();tick-=m?.055:.045;if(!m)changed=true}
  if(changed)fillCloud(run.est,run.n,run.scans),cloudUpTo(run.n),estR.set(pts(run.est,run.n)),estR.draw(1)
  setLinks(run,springs);return run.done
 }

 // ---------- «Полигон» ----------
 function newPlay(){const p=world.poseAt(0);play={cam:play?.cam,slam:liveSlam(world,p,{seed:SEED+Math.floor(performance.now())%7,diff:.45,slip:1.5}),p,v:0,w:0,turn:0,ang:Math.atan2(p.y,p.x),laps:0,az:0,xs:[],v3:-1};play.az=(p.th+Math.PI/2)*DEG+180;setBot(p,true);show({cloud:truth,ghost:truth});goal()}
 function goal(){const b=play.best;api.goal('Объедь руины по кругу и вернись к старту. Там нажми *пробел*: робот узнает место и поправит карту.'+(b!=null?'<br>Рекорд — ошибка '+ru(b,2)+' м':''))}
 function recognize(){const m=play.slam.recognize();if(!m){api.toast('Рано: отъедь подальше и вернись');return}
  if(!m.ok){api.toast('Не узнал: таких мест на карте ещё нет');api.sfx('bad');return}
  api.log('МЕСТО УЗНАНО');api.sfx('ok');flash=1;play.pending=play.laps>0}
 function drive(dt,c){
  const i=c.input;play.v=damp(play.v,i.y*(i.y<0?1:2.6),4,dt);play.w=damp(play.w,-i.x*2.1,7,dt)
  let p=play.p,th=wrap(p.th+play.w*dt),x=p.x+play.v*Math.cos(th)*dt,y=p.y+play.v*Math.sin(th)*dt
  const cl=world.clearance(x,y);if(cl<.5&&cl<world.clearance(p.x,p.y)){x=p.x;y=p.y;if(Math.abs(play.v)>.8){api.sfx('relay');rig.kick(.02);for(let k=0;k<4;k++)dust.emit(p.x,.1,-p.y,{size:.5,op:.3})}play.v=0}
  if(Math.hypot(x,y)>24){x=p.x;y=p.y;play.v=0}
  const q={x,y,th};if(q.x!==p.x||q.y!==p.y||q.th!==p.th)play.slam.move(q);play.p=q;setBot(q)
  const a=Math.atan2(y,x);play.turn+=angleTo(play.ang,a);play.ang=a
  const st=world.poseAt(0),home=Math.hypot(x-st.x,y-st.y)<1.8
  if(Math.abs(play.turn)>6&&home){play.turn=0;play.laps++;const e=play.slam.err;api.toast('Круг пройден. Ошибка '+ru(e,2)+' м. Пробел — узнать место');api.sfx('ok');play.best=api.record('ch8-lap',+e.toFixed(2),'min').best;goal()}
  if(play.slam.tick()&&!play.slam.busy&&play.pending){play.pending=false;const e=play.slam.err,r=api.record('ch8-lap',+e.toFixed(2),'min');play.best=r.best;api.toast((r.win?'Рекорд! ':'')+'Ошибка в конце круга '+ru(e,2)+' м');goal()}
  setGhost(play.slam.guess)
  if(play.v3!==play.slam.version){play.v3=play.slam.version;cloudId='play';fillCloud(play.slam.est,play.slam.n,play.slam.scans,4);cloudUpTo(play.slam.n)}
  play.hud=(play.hud||0)-dt;if(play.hud<0){play.hud=.15;api.hud({СКОРОСТЬ:ru(Math.abs(play.v)*3.6)+' км/ч',КУРС:String(Math.round(((90-th*DEG)%360+360)%360)),ПУТЬ:ru(play.slam.path,0)+' м',КРУГ:Math.min(100,Math.round(Math.abs(play.turn)/6.283*100))+' %',ОШИБКА:truth?ru(play.slam.err,2)+' м':'?'})}
  // камера за роботом, не дальше ближайшей стены
  play.az+=angleTo(play.az/DEG,th+Math.PI*1.5)*DEG*(1-Math.exp(-dt*3))
  const back=play.az/DEG-Math.PI/2,hit=world.castD(x,y,back,4,2);play.d=damp(play.d||3.4,clamp((hit<0?4:hit)-.45,1.3,3.4),5,dt)
  Object.assign(play.cam,{az:play.az,d:play.d})
 }

 const P2=makePlots({xy,ends,lerpPose,trueAt,truthPts,LS,N:NP0,flat:flat2,get id(){return id},get ph(){return ph},get pt(){return pt},get intro(){return intro},get cloudV(){return cloudV},get cloudN(){return cloudN},get shown(){return shown},get sweep(){return su.k.value},
  get mcl(){return mcl},get dl(){return dl},get none(){return none},get noneN(){return noneN},get s(){return s},get truthOn(){return truthR.mesh.visible},get errs(){return errs},get extra(){return extra},get run(){return run},get truth(){return truth},get three(){return three},get ekf(){return ekf},get pf(){return pf},get flash(){return flash},get play(){return play}},world)
 const label=(o,t,x,c='r')=>({...o,title:t,text:x,c}),node=(n,t,x)=>({node:bot.nodes[n],title:t,text:x,c:'r'})
 const W=(x,y,z)=>({pos:[x,y,-z]})
 function space(){
  if(free)return false
  if(id==='ch8-where'){if(ph===0){step(1);api.sfx('lidar');return true}if(ph===1){while(!mcl.done)mcl.step();found();return true}return false}
  if(id==='ch8-snap'){if(ph===0){run.recognize();tick=0;step(1);move(2);return true}if(ph===1){while(!run.done)run.step();showRun();snapped();return true}return false}
  if(id==='ch8-false'&&ph===0){run.injectFalse();tick=-.5;step(1);api.sfx('lost');api.log('ЛОЖНОЕ УЗНАВАНИЕ');return true}
  if(id==='ch8-drift'&&ph===0){s=Math.max(s,54);step(1);truthR.mesh.visible=true;move(2);return true}
  if(id==='ch8-lap2'&&ph===0){if(s<112)s=112;step(1);truth=truthR.mesh.visible=true;api.refresh();return true}
  if(id==='ch8-night'){if(!ph){step(1);su.k.value=0;show({dots:true});move(3.2);api.log('ЛИДАР: ОБЗОР 360°');return true}if(su.k.value<1){su.k.value=Math.max(su.k.value,.93);return true}return false}
  if(ph<(LAST[id]||0)){step(ph+1)
   if(id==='ch8-lidar'){setBot(LS[ph].p,true);smoke.clear();api.sfx('lidar')}
   if(id==='ch8-start')show({ghost:ph>1,cloud:true})
   if(id==='ch8-three')goThree(ph)
   move(1.7);return true}
  return false
 }
 function found(){mcl.done=true;setBot({...mcl.truth},true);setParts(mcl,200,()=>1);setGhost(mcl.mean);ghost.visible=true;step(2);api.log('НАШЁЛ СЕБЯ · СКАНОВ: '+mcl.scans);api.sfx('ok');api.refresh()}
 function snapped(){step(2);api.log('КАРТА ВСТАЛА НА МЕСТО');api.sfx('ok');rig.kick(.05);flash=1;setGhost(lerpPose(run.est,120));ghost.visible=true;api.refresh()}

 // ---------- мир ----------
 return {scene,camera,exposure:1.12,freePlot:true,
  enter(i,o){id=i;final=o.dir<0;ph=final?LAST[i]||0:0;pt=final?99:0;tick=0;once.reset();dirty=true;flash=0;if(o.instant){snapCam=true;dark=i==='ch8-night'?1:0}smoke.clear();if(i==='ch8-start'&&!final){intro=null;goIntro(0)}
   su.k.value=final?1.4:0;scene3();if(o.instant)night(dark);move(i==='ch8-night'?1.2:2)},
  orbit(x,y){if(free&&play){play.az-=x*DEG;return}rig.orbit(x,y)},zoom(k){rig.zoom(k)},
  quality(q){land.quality(q);R.quality(q);for(const m of movingCasters)m.castShadow=q>0;land.sun.shadow.autoUpdate=q>0;land.sun.shadow.needsUpdate=true;sg.setDrawRange(0,Math.round(SW.phase.length))},
  dispose(){bot.dispose()},
  space(){return space()},hint(){return free?undefined:HINT[id]?.[id==='ch8-night'&&ph&&su.k.value>=1?2:ph]},
  freeControls:()=>[{type:'button',id:'rec',label:'Узнать место · пробел'},{type:'toggle',id:'truth',label:'Показать правду',value:truth},{type:'button',id:'again',label:'Сначала'}],
  controls(){
   const t={type:'toggle',id:'truth',label:'Показать правду',value:truth}
   if(id==='ch8-lidar')return [{type:'choice',id:'mat',value:ph,options:[{v:0,label:'Кирпич'},{v:1,label:'Стекло'},{v:2,label:'Резина'},{v:3,label:'Дым'}]}]
   if(id==='ch8-where')return ph?[{type:'button',id:'case',label:'Высадить в другом месте'}]:[]
   if(id==='ch8-drift')return [{type:'range',id:'diff',label:'Разница колёс',min:0,max:2,step:.1,value:diff,unit:'%'},{type:'range',id:'slip',label:'Проскальзывание',min:0,max:5,step:.5,value:slip,unit:'%'}]
   if(id==='ch8-lap2'||id==='ch8-snap')return [t]
   if(id==='ch8-false')return [t,...(ph?[{type:'button',id:'heal',label:'Убрать ложную связь'}]:[])]
   if(id==='ch8-three')return [{type:'choice',id:'way',value:three,options:[{v:0,label:'Калман'},{v:1,label:'Частицы'},{v:2,label:'Граф'}]},...(three===1?[{type:'range',id:'np',label:'Сколько догадок',min:20,max:300,step:20,value:np}]:[])]
   return []
  },
  control(k,v){
   if(k==='rec')return recognize()
   if(k==='again'){newPlay();rig.go(play.cam,.7);return}
   if(k==='truth'){truth=!truth;truthR.mesh.visible=truth&&!free||id==='ch8-drift'&&ph>0&&!free;if(!free&&(id==='ch8-snap'||id==='ch8-false'))truthR.draw(1);if(free){cloud.visible=ghost.visible=truth;goal()}}
   if(k==='mat'){step(+v);setBot(LS[ph].p,true);smoke.clear();move(1.6)}
   if(k==='case'){mclSeed=mclSeed%8+1;final=false;newMcl();ghost.visible=false;step(1);move(1)}
   if(k==='diff'||k==='slip'){if(k==='diff')diff=+v;else slip=+v;rebuild();const was=s;final=false;startLap(0);s=ph?60:was>=60?0:was;drawLap();return}
   if(k==='heal'){run=recognized();showRun();setLinks(run,false);step(0);api.sfx('ok')}
   if(k==='way'){final=false;step(+v);goThree(+v);move(1.6)}
   if(k==='np'){np=+v;final=false;goThree(1);return}
   api.refresh()
  },
  labels(){
   if(id==='ch8-start')return ph===1?[label(W(3.6,1.6,-9.1),'Стена','Препятствие'),label(W(5.85,.4,-9.1),'Пролом','Проход'),label(W(11.4,.9,-8.15),'Покрышки','Препятствие')]:ph===2?[{node:bot.nodes.lidar,title:'Я здесь',text:'Место на карте',c:'r'}]:[{node:bot.nodes.mast,title:'Робот',text:'Едет один',c:'r'},{pos:()=>vc.copy(column[0].position).setY(2.6),title:'Колонна',text:'Ждёт карту',c:''}]
   if(id==='ch8-slam')return ph===1?[node('lidar','Лидар','Меряет расстояния'),node('camL','Две камеры','Оценивают глубину')]:ph===2?[node('encoderL','Энкодер','Считает обороты')]:ph===3?[node('computer','Компьютер','Сводит данные')]:[]
   if(id==='ch8-lidar'){const l=LS[ph];return [node('lidar','Лидар','Посылает импульс'),{pos:()=>vc.set(l.p.x,.485,-l.p.y).addScaledVector(l.dir,ph===1?2.8:ph===3?l.d:l.wall),title:['Кирпич','Витрина','Чёрная резина','Дым'][ph],text:['Отражает','Луч прошёл насквозь','Ответа нет','Ложное эхо'][ph],c:''}]}
   if(id==='ch8-night'&&ph)return [{node:bot.nodes.lidar,title:'Луч лидара невидим глазу',text:'Здесь он нарисован',c:'r'}]
   if(id==='ch8-where'&&ph===2)return [{node:bot.nodes.lidar,title:'Робот',text:'На самом деле',c:''}]
   if(id==='ch8-encoder')return [node('encoderL','Диск энкодера','Крутится с колесом')]
   if((id==='ch8-drift'||id==='ch8-lap2')&&ph&&truthR.mesh.visible)return [{pos:()=>vc.set(P.x,.4,-P.y),title:'Робот',text:'На самом деле',c:''},{pos:()=>vc.copy(ghost.position).setY(2.3),title:'Он думает, что здесь',text:'',c:'r'}]
   if(id==='ch8-false'&&ph)return [{pos:()=>{const e=run.edges.find(e=>e.kind==='false');return e?vc.set(run.est[e.j*3],.3,-run.est[e.j*3+1]):vc.set(0,-9,0)},title:'Ложная связь',text:'Чужой угол принят за свой',c:''}]
   return []
  },
  answer(q,i,ok){if(q!=='ch8-quiz')return
   if(ok){extra=null;run=fresh();run.recognize();tick=-.4;ghost.visible=false;cloudId='run'}
   else if(i===0){run=null;const r=fresh({laps:3});extra=r.errLog[180];cloudId='x3';fillCloud(r.est,121,r.scans.slice(60,181));none={...none,est:r.est.slice(180),scans:r.scans.slice(60)};fillCloud(none.est,121,none.scans);noneN=121;cloudUpTo(121);estR.set(pts(none.est,121));estR.draw(1);setGhost(lerpPose(none.est,120));rig.kick(.06)}
   else{rig.kick(.03);flash=1}},
  free:()=>true,goalText:()=>'',
  setFree(on){free=on;if(on){truth=false;darkTo=0;dark=0;night(0);newPlay();play.cam={at:()=>va.set(P.x,.55,-P.y),az:play.az,el:25,d:3.4,fov:56,x:-.06,y:-.02,m:{x:0,y:.04,d:4.2}};rig.go(play.cam,1.2);play.best=null;goal()}else{play=null;truth=false;cloudId='';rebuild()}},
  press(k){if(free&&k==='Space')recognize()},
  plot(g,w,h,q,t,pal){
   if(free)return play&&P2.play(g,w,h,pal)
   if(q==='ch8-start'||q==='ch8-slam')P2.intro(g,w,h,pal)
   else if(q==='ch8-lidar')P2.lidar(g,w,h,pal)
   else if(q==='ch8-night')P2.night(g,w,h,pal)
   else if(q==='ch8-where')P2.where(g,w,h,pal)
   else if(q==='ch8-encoder')P2.encoder(g,w,h,pal)
   else if(q==='ch8-three')P2.three(g,w,h,pal)
   else if(q==='ch8-quiz'&&!run||q==='ch8-drift'||q==='ch8-lap2')P2.lap(g,w,h,pal)
   else if(run)P2.run(g,w,h,pal)
  },
  update(t,dt,c){
   const line=id==='ch8-night'&&ph&&su.k.value>=1?2:ph;if(line!==said){said=line;dirty=true}
   if(dirty){dirty=false;const x=id==='ch8-lap2'&&ph&&errs[120]<=errs[60]?'С этими настройками ошибка не выросла. Второй круг сам по себе не гарантирует точность [доп. slam].':TXT[id]?.[line];if(!free&&x)api.text(x);else if(!free&&ph===0&&TXT[id])api.text(B().text)}
   pt+=dt;moved=0;flash=Math.max(0,flash-dt*.7)
   if(Math.abs(dark-darkTo)>.002){dark=dt?damp(dark,darkTo,id==='ch8-night'?1.5:2.4,dt):dark;night(dark)}
   if(free&&play)drive(dt,c)
   else if(id==='ch8-start'){const end=ph?PRE.len:3.2,v=ph?1.7:.9;if(introD<end){goIntro(Math.min(end,introD+dt*v));}if(ph>1)setGhost(intro.guess)
    const k='i'+intro.version;if(cloudId!==k){cloudId=k;fillCloud(intro.est,intro.n,intro.scans,2);cloudUpTo(intro.n)}}
   else if(id==='ch8-slam'){goIntro(Math.min(PRE.len+1.75,introD+dt*.42));const g=rig.goal;g.az=(P.th+Math.PI/2)*DEG+[38,30,86,150][ph];const k='i'+intro.version;if(cloudId!==k){cloudId=k;fillCloud(intro.est,intro.n,intro.scans,2);cloudUpTo(intro.n)}}
   else if(id==='ch8-lidar'){
    const l=LS[ph],T0=1.5,q=Math.max(0,pt-.9)%(2*T0+1.6);shown=Math.min(2,q/T0);const none=l.st===ECHO.rubber,u=shown<1?shown:2-shown
    vb.set(l.p.x,.485,-l.p.y);ray1.set(vb,vc.copy(vb).addScaledVector(l.dir,l.d-.12));spark.position.copy(vb).addScaledVector(l.dir,(l.d-.12)*u);spark.visible=shown<2&&!(none&&shown>1);spark.material.opacity=shown>1?.65:1;spot.position.copy(vb).addScaledVector(l.dir,l.d-.17);spot.visible=!none&&shown>1;spot.material.opacity=clamp(1.6-(shown-1)*1.2,0,1)
    if(ph===3&&(tick-=dt)<0){tick=.07;const a=t*7.3%6.28;smoke.emit(2.9+.4*Math.cos(a),.25+.5*((t*3.1)%1),7.75+.35*Math.sin(a*1.7),{size:.75,life:3.2,op:.34,vx:.05,vy:.12})}
   }
   else if(id==='ch8-night'){if(ph){if(su.k.value<1){su.k.value=pt<1?0:Math.min(1,su.k.value+dt/7.5);setFan(su.k.value);fan.visible=pt>.8;if(((tick-=dt)<0)&&pt>1){tick=.5;api.sfx('lidar')}if(su.k.value>=1){fan.visible=false;api.log('ОБОРОТ ЗАВЕРШЁН');api.refresh()}}else su.k.value=Math.min(1.6,su.k.value+dt*.2);fan.visible=fan.visible&&su.k.value<1}su.px.value=env.renderer.domElement.height/900*(c.project?1.4:1)}
   else if(id==='ch8-where'){
    if(!final&&ph===0){lift=Math.max(0,1.1-4.9*pt*pt);setBot(P,true);if(pt>.47)once(pt,'land',.47,()=>{api.sfx('relay');for(let i=0;i<8;i++)dust.emit(P.x,.08,-P.y,{size:.7,op:.35,vx:Math.cos(i)*.5,vz:Math.sin(i)*.5})})}else lift=0
    if(ph===1){mclT-=dt
     if(mclFrom){const u=clamp(1-mclT/.4,0,1);setBot({x:lerp(mclFrom.x,mcl.truth.x,u),y:lerp(mclFrom.y,mcl.truth.y,u),th:mclFrom.th+wrap(mcl.truth.th-mclFrom.th)*u});if(u>=1)mclFrom=null}
     if(mclT<=0&&!mcl.done){const was=mcl.phase,from={...P};if(was==='move')mclFrom=from;mcl.step();const max=Math.max(...mcl.w);setParts(mcl,200,i=>mcl.phase==='resample'?.35+1.25*Math.sqrt(mcl.w[i]/max):1);mclT=was==='move'?.4:was==='scan'?(mcl.phase==='resample'?.75:.03):.6;if(was==='scan'&&mcl.phase==='resample')api.sfx('lidar')
      if(mcl.done)found()}}
   }
   else if(id==='ch8-encoder'){if(s<13.5){s+=dt*.22;setBot(world.poseAt(s))}rig.goal.az=(P.th+Math.PI/2)*DEG+72}
   else if(id==='ch8-drift'||id==='ch8-lap2'){const to=id==='ch8-drift'?60:120;if(s<to){s=Math.min(to,s+dt*(ph?6:60/LAP));setBot(trueAt(s));drawLap();if(s>=to){if(id==='ch8-lap2'&&!ph){step(1);truth=truthR.mesh.visible=true}if(id==='ch8-drift'&&!ph){rig.go(over,2.2)}api.sfx('servo');api.refresh()}}
    if(moved&&Math.random()<dt*30)dust.emit(P.x,.05,-P.y,{size:.35,op:.22,life:1.2})
    const gap=Math.hypot(ghost.position.x-P.x,ghost.position.z+P.y);if(id==='ch8-drift'&&!ph&&s<60)chase.d=damp(chase.d,12+gap*2.4,1.5,dt)}
   else if(id==='ch8-snap'&&ph===1){if(runStep(dt,false)&&run.done)snapped()}
   else if(id==='ch8-false'&&ph===1&&!run.done){if(runStep(dt,false)){api.log('КАРТА СЛОМАНА');api.sfx('bad');rig.kick(.08);api.refresh()}}
   else if(id==='ch8-three'){
    tick+=dt;if(three===0)for(;tick>0&&!ekf.done;tick-=1/16)ekfStep()
    if(three===1){let n=0;for(;tick>0&&!pf.done;tick-=1/16){pf.step();n=1}if(n){setBot({...pf.truth});setParts(pf,pf.N,()=>1.1)}}
    if(three===2){if(pt>1.6&&!run.edges.some(e=>e.kind==='loop')&&run.done){run.recognize();tick=0}if(!run.done){tick-=dt;runStep(dt,true)}}
   }
   else if(id==='ch8-quiz'){if(run&&!run.done){if(runStep(dt,false)){flash=1;rig.kick(.05)}}}
   else if(id==='ch8-stamp1'){if(s<59.5){s+=dt*.7;setBot(world.poseAt(s))}}
   else if(id==='ch8-stamp2'){if(pt>1.2&&pt<9)for(const [i,m] of column.entries()){const v=smooth(pt,1.2+i*.8,4)*(1-smooth(pt,7,9))*.55;m.position.x+=Math.sin(m.rotation.y)*v*dt;m.position.z+=Math.cos(m.rotation.y)*v*dt;m.position.y=flat(m.position.x,m.position.z);if(Math.random()<dt*16*v)for(const e of [-1,1])dust.emit(m.position.x+e,.2,m.position.z+3,{size:1.6,op:.26,life:2.4,vz:.4})}}
   cu.op.value=(id==='ch8-start'||id==='ch8-slam'?.34:.46)*(free?.6:1)*(1+flash)
   for(const m of ovals)m.material.opacity=.7+.3*flash
   bot.update((dl+dr)/2,id==='ch8-night'&&ph?t*.012:t*.1,{distL:dl,distR:dr});dust.update(dt);smoke.update(dt)
   land.update(t,c.q,camera)
   rig.update(dt,t)
  }
 }
}
