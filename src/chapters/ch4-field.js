import * as T from 'three'
import {landscape} from '../core/landscape.js'
import {V,add,batch,material,random,contact,ring,ROBOT,HUMAN,BAD,clamp,lerp,ease} from '../core/kit.js'
import {makeSunkar} from '../machines/sunkar.js'
import {makeTruck,makeScout} from '../scout.js'
import {makeDummyTank,makeDummyTruck,makeDummyRadar,makeCommandPost} from '../machines/people.js'
// Полигон гл. 4: степь в натуральном масштабе. Метры, −Z — на север, колонна и кунг у начала координат.
export const RISK={x:-130,z:-960,r:210}
export const CENTER=V(30,0,-850)
export const roadX=z=>{const k=clamp((Math.abs(z)-30)/170,0,1);return 5+42*Math.sin(z/170)*k*k*(3-2*k)}
export const height=(x,z)=>{
 const near=Math.hypot(x,z),far=clamp((near-1050)/350,0,1)
 return 9*Math.exp(-(((z+165)/48)**2))*(.72+.28*Math.sin(x/70+1))+.12*Math.sin(x*.21)*Math.cos(z*.17)*Math.exp(-near/60)+far*(3-3*far)*9*(1+Math.sin(x/160+z/230))
}
// Места целей. slot — порядковый номер места, на «Полигоне» места тасуются.
export const SLOTS=[[62,-838,.7],[-108,-935,.4],[-34,-792,-.5],[132,-938,.25],[158,-768,1.9],[14,-985,2.4],[-60,-872,1.2]]
export const NAMES={tank:'Танк',radar:'РЛС',truck:'Грузовик',post:'Командный пункт',decoy:'Макет-обманка',rock:'Камни и кусты'}
export const SIZE={tank:'tank',radar:'radar',truck:'truck',post:'radar',decoy:'tank',rock:'tank'}

export async function makeField(env){
 const scene=new T.Scene()
 const clear=(x,z)=>Math.abs(x-roadX(z))<3.4||x>-15&&x<-2&&z>-9&&z<6||Math.hypot(x+1,z+14)<2
 const land=await landscape(env,scene,{time:'day',size:1400,grass:5000,seed:414,height,clear,segments:134,shadow:15,grassScale:1.05})
 scene.fog.density=.00036
 // Рисунок степи, видимый с километра: дорога, тропы, саи, солончаки, выгоревшие пятна
 land.ground.customProgramCacheKey=()=>'operator-ground'
 const base=land.ground.onBeforeCompile
 land.ground.onBeforeCompile=s=>{base(s);s.fragmentShader=s.fragmentShader.replace('varying vec3 wP;',`varying vec3 wP;
  float h4(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float n4(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h4(i),h4(i+vec2(1,0)),f.x),mix(h4(i+vec2(0,1)),h4(i+1.),f.x),f.y);}
  float f4(vec2 v){return .5*n4(v)+.27*n4(v*2.13+7.)+.15*n4(v*4.7+3.)+.08*n4(v*10.3);}
  float roadX(float z){float k=clamp((abs(z)-30.)/170.,0.,1.);return 5.+42.*sin(z/170.)*k*k*(3.-2.*k);}`)
  .replace('diffuseColor.rgb*=.78+',`float a4=f4(p*.0052),b4=f4(p*.021+11.),d4=n4(p*.33)*.6+n4(p*.9)*.4;
   vec3 dry=vec3(.60,.50,.33),green=vec3(.27,.30,.17),salt=vec3(.80,.77,.68);
   float far=smoothstep(25.,190.,length(p));
   diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*mix(vec3(.80,.86,.70),vec3(1.32,1.18,.94),a4*1.5-.2),far);
   diffuseColor.rgb=mix(diffuseColor.rgb,green*(.6+.7*d4),far*.8*smoothstep(.56,.70,b4));
   diffuseColor.rgb=mix(diffuseColor.rgb,dry*(.75+.5*d4),far*.35*smoothstep(.45,.3,b4));
   float gul=abs(p.x*.35+p.y*.12+130.+60.*sin(p.y*.011)+34.*sin(p.x*.017)+18.*n4(p*.02));
   diffuseColor.rgb=mix(diffuseColor.rgb,green*.75*(.6+.7*d4),far*.9*smoothstep(9.,2.,gul+4.*d4));
   diffuseColor.rgb=mix(diffuseColor.rgb,salt*(.8+.3*d4),far*smoothstep(.70,.76,a4+.06*d4));
   float rx=p.x-roadX(p.y),rw=smoothstep(3.1,2.1,abs(rx)+d4*.7);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.64,.55,.41)*(.75+.4*d4),rw*.85);
   diffuseColor.rgb*=1.-.35*rw*smoothstep(.42,.12,abs(abs(rx)-1.05));
   float tr=min(abs(p.x+.55*p.y+420.+22.*sin(p.y*.02)),abs(p.x-.8*p.y-560.+30.*sin(p.x*.013)));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.66,.57,.43)*(.8+.3*d4),far*.7*smoothstep(1.9,.9,tr));
   diffuseColor.rgb*=.78+`)}
 // Земля до горизонта: дешёвая плоскость под основной сеткой
 const far=new T.Mesh(new T.PlaneGeometry(26000,26000,1,1).rotateX(-Math.PI/2),land.ground);far.position.y=-1.5
 {const p=far.geometry.attributes.position,u=far.geometry.attributes.uv;for(let i=0;i<p.count;i++)u.setXY(i,p.getX(i)/2800+.5,p.getZ(i)/2800+.5)}scene.add(far)
 await env.breathe()
 const rand=random(77),tmp=new T.Object3D(),steel=material(0x4a4f50,.5,.55),dark=material(0x24282a,.3,.7),olive=material(0x5d624a,.1,.78),sand=material(0x9c8d6c,.05,.9),glass=material(0x1b2328,.6,.12),stoneM=material(0x8d8576,0,.95),bushM=material(0x565b35,0,1)
 // Кусты и камни: та самая «неоднородность местности»
 const lump=(r,j,seed)=>{const g=new T.IcosahedronGeometry(r,1),p=g.attributes.position,v=V();for(let i=0;i<p.count;i++){v.fromBufferAttribute(p,i);const k=1+j*(Math.sin(v.x*7+seed)*Math.sin(v.z*9+seed*2)*Math.cos(v.y*6));p.setXYZ(i,v.x*k,v.y*k*.8,v.z*k)}g.computeVertexNormals();return g}
 const spread=(geo,mat,n,put)=>{const m=new T.InstancedMesh(geo,mat,n);for(let i=0;i<n;i++){put(i);tmp.updateMatrix();m.setMatrixAt(i,tmp.matrix)}m.castShadow=m.receiveShadow=true;m.frustumCulled=false;scene.add(m);return m}
 const free=(x,z)=>SLOTS.every(s=>Math.hypot(x-s[0],z-s[1])>16)&&Math.abs(x-roadX(z))>5
 const place=(s)=>{let x,z;do{const near=rand()<.35;x=(rand()-.5)*(near?90:760);z=near?-20-rand()*120:-480-rand()*760}while(!free(x,z));tmp.position.set(x,height(x,z)+.1*s,z);tmp.rotation.set(0,rand()*6,0);tmp.scale.set(s*(.8+rand()*.6),s*(.6+rand()*.4),s*(.8+rand()*.6))}
 const bushes=spread(lump(.9,.5,2),bushM,210,()=>place(.7+rand()*1.3)),rocks=spread(lump(.8,.35,5),stoneM,90,()=>place(.4+rand()*.9))
 // ---- цели: учебные макеты из фанеры ----
 const targets=[],make={tank:makeDummyTank,radar:makeDummyRadar,truck:makeDummyTruck,post:makeCommandPost}
 const target=(kind,root,extra={})=>{const g=new T.Group();g.add(root);scene.add(g);contact(g,kind==='tank'?5:6,kind==='tank'?9:7,.5);const t={kind,g,pos:g.position,...extra};targets.push(t);return t}
 let radar
 for(const k of ['tank','radar','truck','post']){const m=make[k]();if(k==='radar')radar=m;target(k,m.root)}
 {const b=batch(),ply=material(0x555c40,.02,.9),p2=material(0x97865f,.02,.9),p3=material(0x252521,.02,.9),g=new T.Group() // плоская обманка: сверху — танк, высоты нет
  b.box(ply,0,.34,0,2.7,.04,6,.01).box(p3,-1.42,.34,0,.62,.04,5.9,.01).box(p3,1.42,.34,0,.62,.04,5.9,.01).box(p2,0,.385,.05,2.1,.03,2.8,.01).box(p2,0,.385,3,.2,.03,3,.01)
  for(const x of [-1.5,1.5])for(const z of [-2.7,0,2.7])b.box(p2,x,.16,z,.09,.32,.09,.005)
  b.done(g);target('decoy',g)}
 {const b=batch(),g=new T.Group();for(const [x,y,z,r,m] of [[0,.5,0,1.5,stoneM],[1.7,.4,1,1,stoneM],[-1.3,.3,-1.4,.9,stoneM],[.7,.4,-2.1,1.1,bushM],[-1.2,.5,1.7,1.4,bushM],[1.9,.3,-1,.8,bushM],[.4,.4,2.9,1,bushM]])b.geo(m,lump(r,.4,x+3).translate(x,y,z));b.done(g);target('rock',g)}
 const arrange=order=>targets.forEach((t,i)=>{const [x,z,ry]=SLOTS[order[i]];t.g.position.set(x,height(x,z),z);t.g.rotation.y=ry})
 const HOME=[0,1,2,3,4,6];arrange(HOME)
 await env.breathe()
 // ---- пункт управления и колонна ----
 const gcs=kung({steel,dark,olive,sand,glass});gcs.position.set(-9,height(-9,-2),-2);gcs.rotation.y=.12;scene.add(gcs);contact(gcs,3.6,7.4)
 const truck=makeTruck(),col=[truck,truck.clone()],scout=makeScout()
 col.forEach(o=>{scene.add(o);contact(o,3.4,10.4);o.children.at(-1).position.z=4.8});scene.add(scout.root);contact(scout.root,1.1,1.5)
 let colD=0
 const convoy=d=>{colD=d;col.forEach((o,i)=>{const z=20+i*15-d;o.position.set(roadX(z),height(roadX(z),z),z);o.rotation.y=Math.atan2(roadX(z-1)-roadX(z+1),-2)})
  const z=-9-d;scout.root.position.set(roadX(z),height(roadX(z),z),z);scout.root.rotation.y=Math.PI;scout.update(d,d,{})}
 convoy(0)
 // Что видит робот с дороги: сектор до ближнего склона
 const N=28,M=9,sp=[],ix=[];for(let j=0;j<=M;j++)for(let i=0;i<=N;i++){const a=(i/N-.5)*1.25,r=1.4+j/M*62,x=Math.sin(a)*r+roadX(-9),z=-9-Math.cos(a)*r;sp.push(x,height(x,z)+.16+r*.004,z);if(i<N&&j<M){const k=j*(N+1)+i;ix.push(k,k+1,k+N+1,k+1,k+N+2,k+N+1)}}
 const sg=new T.BufferGeometry();sg.setAttribute('position',new T.Float32BufferAttribute(sp,3));sg.setIndex(ix)
 const sector=add(scene,sg,new T.MeshBasicMaterial({color:ROBOT,transparent:true,opacity:.17,depthWrite:false,toneMapped:false,side:T.DoubleSide}));sector.renderOrder=2
 // ---- БПЛА ----
 const uav=makeSunkar(),plane=new T.Group();plane.rotation.order='YXZ';plane.add(uav.root);scene.add(plane);uav.root.scale.setScalar(1.6)
 const stand=new T.Group();{const b=batch();b.bar(steel,V(-.5,0,.7),V(0,.95,.1),.03).bar(steel,V(.5,0,.7),V(0,.95,.1),.03).bar(steel,V(0,0,-.8),V(0,.95,-.1),.03).box(dark,0,.98,0,.16,.07,1.1,.02).box(olive,1.35,.22,.3,.9,.44,.5,.04).box(steel,1.35,.3,.3,.92,.03,.52,.01);b.done(stand)}
 stand.position.set(-1,height(-1,-14),-14);scene.add(stand)
 // ---- линии: маршрут и следы. Метка = носитель смысла ----
 const route=band(scene,HUMAN,.062,8,1),trails={uncontrolled:band(scene,0xffffff,.045,500,2),remote:band(scene,HUMAN,.045,500,0),auto:band(scene,ROBOT,.045,500,0)}
 const hoops=[0,1,2].map(()=>{const m=add(scene,new T.TorusGeometry(4,.075,8,40),new T.MeshBasicMaterial({color:HUMAN,toneMapped:false}));m.visible=false;return m})
 // Поле зрения камеры на земле
 const vg=new T.BufferGeometry(),vp=new Float32Array(48);vg.setAttribute('position',new T.BufferAttribute(vp,3));const view=new T.LineSegments(vg,new T.LineBasicMaterial({color:ROBOT,transparent:true,opacity:.9,toneMapped:false}));view.frustumCulled=false;view.visible=false;scene.add(view)
 const risk=ring(scene,BAD,1,.012);risk.scale.setScalar(RISK.r);risk.position.set(RISK.x,1.2,RISK.z);risk.visible=false;risk.material.depthTest=false
 const err=[ring(scene,ROBOT,1,.07),ring(scene,ROBOT,1,.16)];err.forEach(r=>{r.visible=false;r.material.depthTest=false})
 // Ветер: летящие штрихи
 const W=70,wp=new Float32Array(W*6),ws=Array.from({length:W},()=>[rand(),rand(),rand()]),wg=new T.BufferGeometry();wg.setAttribute('position',new T.BufferAttribute(wp,3));const gust=new T.LineSegments(wg,new T.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.34}));gust.frustumCulled=false;gust.visible=false;scene.add(gust)
 // ---- камера на подвесе ----
 const cam=new T.PerspectiveCamera(34,16/9,2,16000),aim=V(),up=V(0,1,0),c4=[[-1,-1],[1,-1],[1,1],[-1,1]],q=V()
 const vfov=h=>2*Math.atan(Math.tan(h*Math.PI/360)*9/16)*180/Math.PI
 return {scene,land,targets,arrange,HOME,plane,uav,stand,gcs,col,scout,sector,route,trails,hoops,view,risk,err,gust,cam,aim,convoy,vfov,get colD(){return colD},
  tick(t,dt,qual,camera){land.update(t,qual,camera);land.sky.position.copy(camera.position);radar.nodes.dish.rotation.y=t*.8;bushes.count=[110,170,210][qual];rocks.count=[40,70,90][qual]},
  // Подвес: смотрит из точки БПЛА в точку на земле
  look(hfov){cam.position.copy(plane.position);cam.position.y-=.5;cam.up.copy(up);cam.lookAt(aim);cam.fov=vfov(hfov);cam.updateProjectionMatrix();cam.updateMatrixWorld()},
  drawView(){for(let i=0;i<4;i++){const c=c4[i];q.set(c[0],c[1],.5).unproject(cam).sub(cam.position);const k=Math.min(q.y<-1e-4?-cam.position.y/q.y:9e3,9e3),d=c4[(i+1)%4];vp.set([cam.position.x,cam.position.y,cam.position.z,cam.position.x+q.x*k,1,cam.position.z+q.z*k],i*6);const X=cam.position.x+q.x*k,Z=cam.position.z+q.z*k
    q.set(d[0],d[1],.5).unproject(cam).sub(cam.position);const n=Math.min(q.y<-1e-4?-cam.position.y/q.y:9e3,9e3);vp.set([X,1,Z,cam.position.x+q.x*n,1,cam.position.z+q.z*n],24+i*6)}vg.attributes.position.needsUpdate=true},
  blow(t,speed,at){for(let i=0;i<W;i++){const s=ws[i],x=((s[0]*90+t*speed*1.4)%90)-45,k=.25*speed;const X=at.x+x,Y=at.y+(s[1]-.5)*26,Z=at.z+(s[2]-.5)*60;wp[i*6]=X;wp[i*6+1]=Y;wp[i*6+2]=Z;wp[i*6+3]=X+k;wp[i*6+4]=Y;wp[i*6+5]=Z}wg.attributes.position.needsUpdate=true}
 }
}
// Лента в воздухе: точки добавляются по одной, без аллокаций. kind 0 сплошная, 1 штрих, 2 точки
function band(scene,color,width,max,kind){
 const pos=new Float32Array(max*6),len=new Float32Array(max*2),idx=[];for(let i=0;i<max-1;i++){const a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2)}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('len',new T.BufferAttribute(len,1));g.setIndex(idx)
 const m=new T.Mesh(g,new T.ShaderMaterial({uniforms:{color:{value:new T.Color(color)},kind:{value:kind}},transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,vertexShader:'attribute float len;varying float s;void main(){s=len;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying float s;uniform vec3 color;uniform float kind;void main(){if(kind>.5&&kind<1.5&&fract(s/9.)>.6)discard;if(kind>1.5&&fract(s/3.4)>.42)discard;gl_FragColor=vec4(color,.95);\n#include <colorspace_fragment>\n}'}))
 m.frustumCulled=false;m.renderOrder=4;m.visible=false;scene.add(m);let n=0,px=0,py=0,pz=0,l=0
 return {mesh:m,clear(){n=0;l=0;g.setDrawRange(0,0)},get n(){return n},
  push(x,y,z){if(n>=max)return;let nx=1,nz=0;if(n){const dx=x-px,dz=z-pz,d=Math.hypot(dx,dz)||1;nx=-dz/d;nz=dx/d;l+=d;if(n===1)w(0,px,py,pz,nx,nz,0)}w(n,x,y,z,nx,nz,l);px=x;py=y;pz=z;n++;g.setDrawRange(0,Math.max(0,n-1)*6);g.attributes.position.needsUpdate=g.attributes.len.needsUpdate=true}}
 function w(i,x,y,z,nx,nz,s){const k=width/2;pos[i*6]=x+nx*k;pos[i*6+1]=y;pos[i*6+2]=z+nz*k;pos[i*6+3]=x-nx*k;pos[i*6+4]=y;pos[i*6+5]=z-nz*k;len[i*2]=len[i*2+1]=s}
}
// Кунг оператора: кузов на двухосном прицепе, мачта с антеннами
function kung({steel,dark,olive,sand,glass}){
 const g=new T.Group(),b=batch(),rub=material(0x26282a,0,.95)
 b.box(dark,0,.78,0,1.9,.2,5.6,.03).box(olive,0,2.02,0,2.36,2.2,5.5,.09).box(olive,0,3.16,0,2.2,.1,5.3,.04)
 for(let i=0;i<9;i++)for(const s of [-1,1])b.box(olive,s*1.185,2,-2.4+i*.6,.05,2.02,.07,.015)
 for(const s of [-1,1]){b.box(steel,s*1.2,.96,0,.06,.07,5.5,.01).box(steel,s*1.2,3.08,0,.06,.07,5.5,.01)
  for(const z of [-1.2,1.35]){b.box(dark,s*1.2,2.42,z,.06,.5,.86,.02).box(glass,s*1.215,2.42,z,.05,.38,.72,.01);for(let k=-2;k<=2;k++)b.box(steel,s*1.25,2.42,z+k*.14,.015,.42,.015,.003)}
  for(const z of [-.85,.45]){b.cyl(rub,s*.98,.5,z,.5,.3,24,'x').cyl(steel,s*1.14,.5,z,.25,.03,16,'x');for(let k=0;k<6;k++)b.cyl(dark,s*1.165,.5+Math.sin(k*1.047)*.16,z+Math.cos(k*1.047)*.16,.022,.03,6,'x')}
  b.box(dark,s*.98,1.02,-.2,.36,.05,2.3,.01)}
 b.box(sand,0,1.98,2.77,.86,1.86,.05,.02).box(steel,.32,1.98,2.81,.05,.16,.04,.01).box(dark,0,2.95,2.86,1.1,.04,.3,.01)
 for(let i=0;i<4;i++)b.box(steel,0,.2+i*.22,3.55-i*.2,.8,.035,.24,.008)
 for(const s of [-1,1])b.bar(steel,V(s*.4,.05,3.7),V(s*.4,1,2.85),.022)
 b.bar(dark,V(-.5,.75,-2.8),V(0,.55,-4),.05).bar(dark,V(.5,.75,-2.8),V(0,.55,-4),.05).cyl(steel,0,.28,-3.9,.04,.56,10).cyl(rub,0,.12,-3.9,.12,.08,14,'x')
 b.cyl(steel,-.95,3.7,-2.45,.07,4.6,14).cyl(steel,-.95,6.9,-2.45,.045,2.2,12).box(dark,-.95,1.4,-2.72,.24,.3,.2,.02)
 for(const [x,z] of [[-3,-4.6],[1.4,-4.8],[-1.2,.6]])b.bar(dark,V(-.95,6.6,-2.45),V(x,z>0?3.2:.05,z),.009,4)
 b.box(steel,-.95,7.9,-2.45,1.3,.05,.05,.01);for(const s of [-1,1])b.cyl(dark,-.95+s*.6,8.35,-2.45,.014,.9,8)
 const dish=new T.LatheGeometry([[0,0],[.12,.012],[.26,.055],[.38,.12],[.4,.135],[.4,.15],[.37,.14]].map(p=>new T.Vector2(...p)),28).rotateX(-Math.PI/2).translate(-.95,7.3,-2.62);b.geo(sand,dish).bar(steel,V(-.95,7.3,-2.62),V(-.95,7.3,-3),.015)
 b.box(olive,2.6,.42,-1.6,.8,.7,1.2,.04).box(dark,2.6,.8,-1.6,.6,.08,.9,.02).cyl(steel,2.85,1,-1.3,.03,.34,8);b.bar(dark,V(2.3,.1,-1.6),V(1.1,.9,-1.8),.025)
 b.done(g);return g
}