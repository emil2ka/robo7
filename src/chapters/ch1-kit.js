import * as T from 'three'
import {V,add,batch,material,rbox,clamp} from '../core/kit.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {makeScout} from '../scout.js'
// Детали главы 1: манипулятор, робот-сапёр, миниатюры направлений, флажок, груз, узел связи.
const pi=Math.PI
export const paints=()=>({dark:material(0x262b2f,.35,.58),steel:material(0x858b8f,.7,.36),light:material(0xc4c3b8,.12,.55),olive:material(0x59614a,.1,.66),rubber:material(0x1c1d1e,0,.9),
 wood:material(0x9a8462,0,.8),brick:material(0x84584a,0,.92),cloth:material(0x626d77,0,.95),sand:material(0xa79a7c,0,.95),concrete:material(0x8b8d88,0,.92),glass:material(0x10161d,.4,.12)})
export const still=root=>{root.traverse(o=>{if(o.isMesh)o.castShadow=false});return root}
// Мелкий крепёж тени не даёт заметной, а проходов добавляет
export const cheap=(root,n=2600)=>{root.traverse(o=>{if(o.isMesh&&o.geometry.attributes.position.count*(o.isInstancedMesh?o.count:1)<n)o.castShadow=false});return root}

// Собранная машина: внутренности и мелочь под корпусом тень наружу не дают
export const closed=root=>{root.traverse(o=>{if(o.isMesh&&/mainboard|cells|gear_motors|transceiver|bolts|folds|track_pins|idler|cleats/.test(o.name))o.castShadow=false});return root}
// Неподвижная машина: детали одного материала сливаются в одну сетку. Узлы остаются на месте, подписи держатся за них
export function fuse(root){
 root.updateMatrixWorld(true);const inv=root.matrixWorld.clone().invert(),sets=new Map()
 root.traverse(o=>{if(!o.isMesh||o.isInstancedMesh||o.isSkinnedMesh||Array.isArray(o.material)||o.material.transparent||o.renderOrder)return
  let v=o;while(v&&v!==root){if(!v.visible)return;v=v.parent}
  const key=o.material.uuid+o.castShadow+Object.keys(o.geometry.attributes).sort()+!!o.geometry.index;if(!sets.has(key))sets.set(key,[]);sets.get(key).push(o)})
 for(const l of sets.values()){if(l.length<2)continue
  const g=mergeGeometries(l.map(o=>o.geometry.clone().applyMatrix4(inv.clone().multiply(o.matrixWorld))));if(!g)continue
  const m=new T.Mesh(g,l[0].material);m.name=l[0].name;m.castShadow=l[0].castShadow;m.receiveShadow=l[0].receiveShadow;root.add(m)
  for(const o of l){if(o.children.length){const g=new T.Group();g.name=o.name;g.position.copy(o.position);g.quaternion.copy(o.quaternion);g.scale.copy(o.scale);g.add(...o.children);o.parent.add(g)}o.removeFromParent()}}
 return root
}

// Рука робота: звенья висят вдоль −Y, как рука человека. Поворот вперёд — отрицательный угол вокруг X.
export function makeArm(M,{a=.5,b=.44,r=.032,body=M.light,joint=M.dark}={}){
 const group=(p,y=0)=>{const g=new T.Group();g.position.y=y;p.add(g);return g}
 const root=new T.Group(),yaw=group(root),shoulder=group(yaw),elbow=group(shoulder,-a),wrist=group(elbow,-b),fingers=[]
 let k=batch()
 k.cyl(joint,0,0,0,r*1.75,r*3.1,20,'x').cyl(body,0,0,0,r*1.2,r*3.5,16,'x')
 for(const s of [-1,1])k.box(body,s*r*1.05,-a/2,0,r*.6,a*.88,r*1.8,r*.22)
 k.box(joint,0,-a*.46,0,r*1.5,a*.6,r*1.0,r*.2).bar(joint,V(0,-a*.12,r*1.7),V(0,-a*.8,r*1.35),r*.42,10).bar(M.steel,V(0,-a*.5,r*1.55),V(0,-a*.9,r*1.3),r*.24,8)
 k.done(shoulder);k=batch()
 k.cyl(joint,0,0,0,r*1.5,r*2.7,20,'x').cyl(body,0,0,0,r,r*3.1,16,'x').cyl(body,0,-b*.47,0,r*.8,b*.72,16,'y',r*1.15).cyl(joint,0,-b*.86,0,r*1.0,b*.07,16)
 k.done(elbow);k=batch()
 k.cyl(joint,0,0,0,r*1.05,r*2.3,16,'x').box(joint,0,-r*1.5,0,r*3.2,r*1.2,r*1.7,r*.25)
 k.done(wrist)
 for(const s of [-1,1]){const f=group(wrist,-r*2);k=batch();k.box(joint,0,-r*.8,0,r*.6,r*1.8,r*1.1,r*.15).box(joint,-s*r*.18,-r*2.2,0,r*.5,r*1.4,r*1.0,r*.12);k.done(f);f.userData.s=s;fingers.push(f)}
 const tip=group(wrist,-r*4.2)
 const arm={root,yaw,shoulder,elbow,wrist,tip,a,b,
  grip(v){for(const f of fingers)f.position.x=f.userData.s*r*(.42+1.15*v)},
  pose(up,bend,turn=0,hand=null){shoulder.rotation.x=-up;elbow.rotation.x=-bend;yaw.rotation.y=turn;wrist.rotation.x=hand??0},
  // Дотянуться концом захвата до точки: вперёд f, вверх h от плеча; захват смотрит вниз
  reach(f,h,turn=0){const y=h+r*4.2,d=clamp(Math.hypot(f,y),.12,(a+b)*.995),phi=Math.atan2(f,-y),A=Math.acos(clamp((a*a+d*d-b*b)/(2*a*d),-1,1)),B=pi-Math.acos(clamp((a*a+b*b-d*d)/(2*a*b),-1,1))
   shoulder.rotation.x=-(phi+A);elbow.rotation.x=B;wrist.rotation.x=phi+A-B;yaw.rotation.y=turn}}
 arm.grip(.4);return arm
}
// Робот-сапёр: малый гусеничный разведчик с рукой и рамкой металлоискателя (условная учебная сборка)
export function makeSapper(M){
 const base=makeScout(),root=base.root,arm=makeArm(M,{a:.5,b:.46,r:.03}),boom=new T.Group();let k=batch()
 k.box(M.dark,-.2,.365,.2,.16,.03,.18,.008).cyl(M.dark,-.2,.47,.2,.036,.2,18).cyl(M.steel,-.2,.4,.2,.055,.03,18).cyl(M.steel,-.2,.56,.2,.045,.025,18)
 for(const s of [-1,1])k.box(M.dark,s*.12,.25,.47,.04,.05,.07,.008)
 k.done(root);arm.root.position.set(-.2,.62,.2);root.add(arm.root)
 boom.position.set(0,.25,.49);root.add(boom);k=batch()
 for(const s of [-1,1])k.bar(M.steel,V(s*.12,0,0),V(s*.05,-.17,.44),.011,8)
 k.cyl(M.dark,0,-.175,.44,.02,.14,10,'x').geo(M.dark,new T.TorusGeometry(.17,.016,8,36).rotateX(pi/2).translate(0,-.185,.62)).bar(M.dark,V(-.16,-.185,.62),V(.16,-.185,.62),.009,6).box(M.dark,0,-.16,.5,.07,.05,.09,.01)
 k.done(boom);cheap(root)
 return {root,arm,boom,update:base.update}
}
export function makeFlag(M,h=.52){const g=new T.Group(),k=batch();k.cyl(M.light,0,h/2,0,.007,h,8).cyl(M.dark,0,.012,0,.03,.024,12);k.done(g)
 const s=new T.Shape();s.moveTo(0,0);s.lineTo(.2,-.065);s.lineTo(0,-.13);const cloth=add(g,new T.ShapeGeometry(s),material(0xb9342f,0,.8,{side:T.DoubleSide}),0,h-.01,0);cloth.castShadow=true
 return {root:g,cloth}}
export function makeCrate(M,w=.56,h=.46,d=.5){const g=new T.Group(),k=batch();k.box(M.wood,0,h/2,0,w*.95,h*.95,d*.95,.01)
 for(const x of [-1,1])for(const z of [-1,1])k.box(M.wood,x*w*.46,h/2,z*d*.46,w*.09,h,d*.1,.008)
 for(const y of [.05,.95])for(const z of [-1,1])k.box(M.wood,0,h*y,z*d*.475,w,h*.11,d*.06,.006)
 for(const s of [-1,1])k.box(M.dark,s*w*.485,h*.62,0,.02,.03,d*.3,.006).box(M.dark,0,h*.55,s*d*.5,.09,.07,.012,.004)
 k.done(g);return g}
// Поток данных «робот ↔ оператор»: бирюзовые точки у машины, оранжевые у человека
export function makeLink(parent,robotColor,humanColor,n=30,size=.02){
 const mesh=new T.InstancedMesh(new T.SphereGeometry(1,10,8),new T.MeshBasicMaterial({toneMapped:false,transparent:true,opacity:.95}),n),m=new T.Matrix4(),A=new T.Color(robotColor),B=new T.Color(humanColor),q=V(),mid=V()
 for(let i=0;i<n;i++)mesh.setColorAt(i,A);mesh.frustumCulled=false;parent.add(mesh)
 return {mesh,set(a,b,t,on=1,lift=.6){mesh.visible=on>.01;if(!mesh.visible)return
  mid.copy(a).lerp(b,.5);mid.y+=lift
  for(let i=0;i<n;i++){const u=(i+(t*3)%1)/n,k=1-u;q.set(k*k*a.x+2*k*u*mid.x+u*u*b.x,k*k*a.y+2*k*u*mid.y+u*u*b.y,k*k*a.z+2*k*u*mid.z+u*u*b.z)
   const far=Math.min(u,1-u)*2,s=size*(on>=1?1:clamp((on-far)*9,0,1));m.makeScale(s,s,s).setPosition(q);mesh.setMatrixAt(i,m);mesh.setColorAt(i,u<.5?A:B)}
  mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true}}
}
// Показать одни сетки в полном цвете, остальные — графитом
export function spotter(root){
 const list=[];root.traverse(o=>{if(o.isMesh&&!o.material.isMeshBasicMaterial)list.push([o,o.material])});const dim=material(0x343b41,.25,.62)
 return {dim,only(test){for(const [o,m] of list)o.material=!test||test(o)?m:dim},list}
}

// ---------- миниатюры шести направлений ----------
const disc=(M,g,r=.62)=>{const k=batch();k.cyl(M.dark,0,.04,0,r,.08,48).cyl(M.steel,0,.085,0,r*.985,.012,48).cyl(M.concrete,0,.095,0,r*.93,.012,48);k.done(g,false).forEach(o=>o.receiveShadow=true)}
function tracks(k,M,x,y,z,w,l){for(const s of [-1,1]){k.box(M.rubber,x+s*w/2,y+.055,z,.09,.11,l,.05);for(let i=-2;i<=2;i++)k.cyl(M.dark,x+s*(w/2+.02),y+.05,z+i*l*.17,.034,.075,12,'x')}}
export const minis=[
 M=>{const g=new T.Group(),k=batch(),arm=makeArm(M,{a:.34,b:.3,r:.024});disc(M,g)
  tracks(k,M,-.24,.1,.04,.3,.42);k.box(M.olive,-.24,.25,.04,.26,.13,.36,.025).cyl(M.dark,-.24,.36,.04,.06,.12,18)
  for(let y=0;y<4;y++)for(let i=0;i<(y===3?2:4);i++)k.box(M.brick,.3,.135+y*.07,-.27+i*.175+(y%2)*.05,.09,.062,.165,.006)
  k.done(g);arm.root.position.set(-.24,.44,.04);g.add(arm.root)
  const brick=add(arm.tip,rbox(.062,.085,.15,.005),M.brick);brick.position.y=.01
  return {root:g,tick(t){const u=.5-.5*Math.cos(t*.9),lift=.16*Math.sin(pi*u);arm.reach(.32+.2*u,-.05+lift,pi*.5+(u-1)*1.1);arm.grip(.55)}}},
 M=>{const g=new T.Group(),k=batch(),arm=makeArm(M,{a:.36,b:.3,r:.032}),parts=[];disc(M,g)
  k.box(M.dark,0,.24,.27,1.02,.045,.22,.01);for(let i=-6;i<=6;i++)k.cyl(M.steel,i*.075,.27,.27,.02,.19,10,'z');for(const x of [-.42,.42])for(const z of [.19,.35])k.box(M.steel,x,.16,z,.03,.14,.03,.004)
  k.cyl(M.dark,0,.16,-.22,.13,.13,24).cyl(M.light,0,.3,-.22,.075,.16,20);k.done(g);arm.root.position.set(0,.4,-.22);g.add(arm.root)
  for(let i=0;i<3;i++){const o=add(g,rbox(.11,.09,.11,.01),i%2?M.cloth:M.wood,0,.335,.27);parts.push(o)}
  return {root:g,tick(t){const c=(t*.35)%1;parts.forEach((o,i)=>{const x=((i/3+t*.09)%1)*1.0-.5;o.position.x=x;o.visible=Math.abs(x)<.47});arm.reach(.42,-.02+.13*(.5+.5*Math.cos(c*2*pi)),.35*Math.sin(t*.8));arm.grip(.6)}}},
 M=>{const g=new T.Group(),k=batch(),v=new T.Group();disc(M,g)
  k.cyl(M.sand,0,.106,.08,.44,.01,48);k.box(M.cloth,0,.2,-.32,.72,.16,.26,.045).box(M.cloth,0,.36,-.43,.72,.26,.09,.04);for(const s of [-1,1])k.box(M.cloth,s*.38,.27,-.32,.09,.24,.28,.04).box(M.light,s*.17,.3,-.3,.31,.06,.22,.028)
  k.cyl(M.wood,.4,.26,.12,.13,.02,28).cyl(M.dark,.4,.18,.12,.014,.15,10).cyl(M.dark,.4,.115,.12,.08,.012,20);k.done(g);const b=batch()
  b.cyl(M.dark,0,.034,0,.125,.05,40).cyl(M.light,0,.065,0,.115,.014,40).cyl(M.dark,0,.08,-.03,.034,.022,24).box(M.steel,0,.035,.12,.13,.03,.02,.008);b.done(v);v.position.y=.105;g.add(v)
  return {root:g,tick(t){const a=t*.55;v.position.x=.22*Math.sin(a)-.06;v.position.z=.12+.16*Math.sin(a*2);v.rotation.y=Math.atan2(.22*Math.cos(a),.32*Math.cos(a*2))}}},
 M=>{const g=new T.Group(),k=batch(),arms=[];disc(M,g)
  k.cyl(M.steel,0,.2,.06,.05,.2,16).box(M.dark,0,.12,.06,.26,.04,.42,.015).box(M.light,0,.32,.06,.3,.05,.82,.022).box(M.cloth,0,.36,.06,.27,.05,.78,.024).box(M.light,0,.4,.36,.2,.045,.14,.02)
  k.box(M.light,-.4,.52,-.18,.12,.84,.14,.03).box(M.light,-.2,.93,-.05,.46,.08,.12,.03).cyl(M.dark,.0,.86,-.02,.035,.12,16);k.done(g)
  for(const s of [-1,1]){const a=makeArm(M,{a:.2,b:.2,r:.016});a.root.position.set(-.02+s*.13,.88,.02);g.add(a.root);arms.push(a)}
  return {root:g,tick(t){arms.forEach((a,i)=>{const s=i?1:-1;a.reach(.12+.05*Math.sin(t*.8+i*2),-.36+.03*Math.sin(t*1.7+i),.3*s*Math.sin(t*.5+i));a.grip(.3+.3*Math.sin(t*1.7+i))})}}}
]
// Планетоход — условная миниатюра космического робота
export function makeRover(M){
 const g=new T.Group(),k=batch(),wheels=[];disc(M,g,.56);k.cyl(M.sand,0,.108,0,.5,.014,40)
 for(const [x,z,s] of [[-.33,-.2,.07],[.37,.1,.05],[-.2,.38,.045],[.1,-.38,.06]])k.geo(M.sand,new T.IcosahedronGeometry(s,1).scale(1.2,.7,1).translate(x,.12,z))
 k.box(M.light,0,.34,0,.3,.12,.42,.02).box(M.glass,0,.43,-.1,.46,.012,.34,.004).bar(M.steel,V(.08,.38,.15),V(.08,.62,.15),.014,10).box(M.light,.08,.65,.16,.15,.055,.07,.012)
 for(const s of [-1,1]){k.cyl(M.glass,.08+s*.035,.65,.197,.018,.014,14,'z').bar(M.steel,V(s*.17,.32,0),V(s*.2,.2,.19),.012,8).bar(M.steel,V(s*.17,.32,0),V(s*.2,.2,-.19),.012,8);k.cyl(M.steel,-.1,.52,-.16,.006,.18,8)}
 k.cyl(M.light,-.1,.6,-.16,.07,.012,24);k.done(g)
 const wheel=batch();wheel.cyl(M.dark,0,0,0,.072,.06,20,'x').cyl(M.steel,0,0,0,.045,.066,14,'x');for(let i=0;i<14;i++){const a=i/14*2*pi;wheel.geo(M.steel,rbox(.062,.008,.014,.002).rotateX(-a).translate(0,Math.cos(a)*.073,Math.sin(a)*.073))}
 const src=new T.Group(),parts=wheel.done(src);for(const p of parts){const im=new T.InstancedMesh(p.geometry,p.material,6);g.add(im);wheels.push(im)}
 const m=new T.Matrix4();return {root:g,tick(t){let i=0;for(const s of [-1,1])for(const z of [-.19,0,.19]){m.makeRotationX(t*.8).setPosition(s*.21,.188,z);for(const w of wheels)w.setMatrixAt(i,m);i++}for(const w of wheels)w.instanceMatrix.needsUpdate=true}}
}
export function pedestal(M,r=.56){const g=new T.Group();disc(M,g,r);return g}
