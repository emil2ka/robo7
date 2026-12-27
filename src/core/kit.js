import * as T from 'three'
import {softGround,roundPoints} from '../scenery.js'
export {softGround,roundPoints}
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
// Общие детали для сцен. Цвета: HUMAN — только решения человека, ROBOT — только данные машины. На предметах мира их быть не должно.
export const HUMAN=0xff7a1a,ROBOT=0x3ee6c8,TRUTH=0xffffff,OK=0x7bd88f,BAD=0xff4d4d
export const V=(...a)=>new T.Vector3(...a)
export const clamp=T.MathUtils.clamp,lerp=T.MathUtils.lerp,ease=u=>u<=0?0:u>=1?1:u*u*u*(u*(u*6-15)+10),smooth=(u,a,b)=>ease((u-a)/(b-a))
export const material=(color,metalness=.1,roughness=.7,o={})=>new T.MeshStandardMaterial({color,metalness,roughness,...o})
export function random(seed=1){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)}
export function add(parent,geo,mat,x=0,y=0,z=0){const m=new T.Mesh(geo,mat);m.position.set(x,y,z);parent.add(m);return m}
export const rbox=(w,h,d,r=.015,seg=1)=>new RoundedBoxGeometry(w,h,d,seg,Math.min(r,w/2.01,h/2.01,d/2.01))
export function canvasTexture(w,h,fn,srgb=true){const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);if(srgb)t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t}
// Сборщик: складывает много мелких деталей в один меш на материал. b.box(mat,x,y,z,w,h,d,r,ry) · b.cyl(mat,x,y,z,r,h) · b.geo(mat,geometry) · b.done(parent)
export function batch(){
 const map=new Map(),push=(m,g)=>{g=g.index?g.toNonIndexed():g;for(const k of Object.keys(g.attributes))if(!['position','normal','uv'].includes(k))g.deleteAttribute(k);if(!map.has(m))map.set(m,[]);map.get(m).push(g);return api}
 const api={geo:push,
  box:(m,x,y,z,w,h,d,r=.015,ry=0)=>push(m,rbox(w,h,d,r).rotateY(ry).translate(x,y,z)),
  cyl:(m,x,y,z,r,h,n=16,axis='y',r2=r)=>{const g=new T.CylinderGeometry(r2,r,h,n);if(axis==='x')g.rotateZ(Math.PI/2);if(axis==='z')g.rotateX(Math.PI/2);return push(m,g.translate(x,y,z))},
  bar:(m,a,b,r=.02,n=6)=>{const v=b.clone().sub(a);return push(m,new T.CylinderGeometry(r,r,v.length(),n).applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,1,0),v.clone().normalize())).translate(...a.clone().lerp(b,.5).toArray()))},
  done(parent,shadow=true){const out=[];for(const [m,g] of map){const o=new T.Mesh(mergeGeometries(g),m);o.castShadow=o.receiveShadow=shadow;parent.add(o);out.push(o)}map.clear();return out}}
 return api
}
export function disposeTree(root){
 const mats=new Set()
 root.traverse(o=>{o.geometry?.dispose();o.dispose?.();for(const m of [].concat(o.material||[]))mats.add(m)})
 for(const m of mats){for(const k in m)if(m[k]?.isTexture&&!m[k].userData.shared)m[k].dispose();for(const u of Object.values(m.uniforms||{}))if(u?.value?.isTexture&&!u.value.userData.shared)u.value.dispose();m.dispose()}
 if(root.environment)root.environment.dispose()
}
let blob
const soft=()=>blob??=Object.assign(canvasTexture(128,128,g=>{const r=g.createRadialGradient(64,64,0,64,64,64);r.addColorStop(0,'#fff');r.addColorStop(.35,'#fff9');r.addColorStop(1,'#fff0');g.fillStyle=r;g.fillRect(0,0,128,128)}),{userData:{shared:true}})
// Мягкая контактная тень под машиной
export function contact(parent,w,d,op=.62){const m=add(parent,new T.PlaneGeometry(w,d).rotateX(-Math.PI/2),new T.MeshBasicMaterial({map:soft(),color:0,transparent:true,opacity:op,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}),0,.012,0);m.renderOrder=1;return m}
// Свечение датчика/метки: спрайт поверх сцены
export function glow(parent,color,size=.3,op=1){const s=new T.Sprite(new T.SpriteMaterial({map:soft(),color,transparent:true,opacity:op,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false}));s.scale.setScalar(size);parent.add(s);return s}
// Частицы: пыль, дым, брызги. emit(x,y,z,{vx,vy,vz,size,life,op}); update(dt)
export function puffs(parent,n=60,{color=0xd8c3a0,grow=1.6,drag=.6,rise=.25,blending=T.NormalBlending}={}){
 const list=Array.from({length:n},()=>{const s=new T.Sprite(softGround(new T.SpriteMaterial({map:soft(),color,transparent:true,opacity:0,depthWrite:false,blending})));s.visible=false;parent.add(s);return {s,v:V(),t:1,life:1,op:0,size:1}});let i=0
 return {emit(x,y,z,o={}){const p=list[i=(i+1)%n];p.s.position.set(x,y,z);p.v.set(o.vx||0,o.vy??rise,o.vz||0);p.t=0;p.life=o.life||1.6;p.op=o.op??.3;p.size=o.size||.5;p.s.visible=true;if(o.color)p.s.material.color.set(o.color)},
  update(dt){for(const p of list)if(p.s.visible){p.t+=dt/p.life;if(p.t>=1){p.s.visible=false;continue}p.v.multiplyScalar(Math.exp(-drag*dt));p.s.position.addScaledVector(p.v,dt);p.s.scale.setScalar(p.size*(1+grow*p.t));p.s.material.opacity=p.op*Math.sin(Math.PI*Math.min(1,p.t*1.15+.08))}},
  clear(){for(const p of list)p.s.visible=false}}
}
// Линия-лента по земле: points [[x,z],…] или Vector3; kind: 'solid'|'dash'|'dashdot'|'dots'. draw(0..1) — сколько прорисовано
export function ribbon(parent,color,{width=.12,kind='solid',lift=.05,max=600,op=.95,height=null}={}){
 const pos=new Float32Array(max*6),uv=new Float32Array(max*4),idx=[];for(let i=0;i<max-1;i++){const a=i*2;idx.push(a,a+1,a+2,a+1,a+3,a+2)}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('uv',new T.BufferAttribute(uv,2));g.setIndex(idx)
 const u={color:{value:new T.Color(color)},kind:{value:{solid:0,dash:1,dashdot:2,dots:3}[kind]},op:{value:op},cut:{value:1e6},flow:{value:0}}
 const mat=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,side:T.DoubleSide,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-4,vertexShader:'varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec2 p;uniform vec3 color;uniform float kind,op,cut,flow;void main(){if(p.x>cut)discard;float s=fract(p.x-flow),a=1.;if(kind>.5&&kind<1.5)a=step(s,.58);else if(kind>1.5&&kind<2.5)a=step(s,.5)+step(.68,s)*step(s,.8);else if(kind>2.5)a=step(length((vec2(s,p.y)-.5)*vec2(2.,1.)),.42);if(a<.5)discard;gl_FragColor=vec4(color,op);\n#include <colorspace_fragment>\n}'})
 const m=new T.Mesh(g,mat);m.frustumCulled=false;m.renderOrder=3;parent.add(m);let total=0
 return {mesh:m,uniforms:u,get length(){return total},
  set(points){const n=Math.min(points.length,max);let s=0;const P=i=>{const p=points[i];return Array.isArray(p)?V(p[0],height?height(p[0],p[1]):p[2]??0,p[1]):p}
   for(let i=0;i<n;i++){const a=P(Math.max(0,i-1)),b=P(i),c=P(Math.min(n-1,i+1)),dx=c.x-a.x,dz=c.z-a.z,l=Math.hypot(dx,dz)||1,nx=-dz/l*width/2,nz=dx/l*width/2;if(i)s+=b.distanceTo(a);pos.set([b.x+nx,b.y+lift,b.z+nz,b.x-nx,b.y+lift,b.z-nz],i*6);const q=s/(width*7);uv.set([q,0,q,1],i*4)}
   total=s;g.setDrawRange(0,Math.max(0,n-1)*6);g.attributes.position.needsUpdate=g.attributes.uv.needsUpdate=true},
  draw(f){u.cut.value=f>=1?1e6:f*total/(width*7)}}
}
// Световой луч между двумя точками
export function beam(parent,color,r=.01,op=.7){const m=add(parent,new T.CylinderGeometry(r,r,1,6,1,true),new T.MeshBasicMaterial({color,transparent:true,opacity:op,depthWrite:false,toneMapped:false,blending:T.AdditiveBlending})),up=V(0,1,0),d=V();return {mesh:m,set(a,b){d.copy(b).sub(a);const l=d.length();m.position.copy(a).addScaledVector(d,.5);m.scale.y=l||1e-3;m.quaternion.setFromUnitVectors(up,d.normalize())}}}
// Кольцо-метка на земле
export function ring(parent,color,r=.6,w=.05){const m=add(parent,new T.RingGeometry(r-w,r,48).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color,transparent:true,opacity:.95,depthWrite:false,toneMapped:false,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-4}));m.renderOrder=3;return m}
// Надпись в 3D (шрифт сайта, казахские буквы работают)
export function sign(text,{h=.3,color='#e9ecef',bg='#121417',font='600 64px "Tektur Variable"',pad=26}={}){
 const c=document.createElement('canvas'),g=c.getContext('2d');g.font=font;const w=Math.ceil(g.measureText(text).width)+pad*2;c.width=w;c.height=104;g.font=font;if(bg){g.fillStyle=bg;g.fillRect(0,0,w,104)}g.fillStyle=color;g.textBaseline='middle';g.fillText(text,pad,55)
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return new T.Mesh(new T.PlaneGeometry(h*w/104,h),new T.MeshBasicMaterial({map:t,transparent:true,toneMapped:false,side:T.DoubleSide}))
}
// Масштабная линейка: метровые деления на полу
export function ruler(parent,meters=3){const g=new T.Group(),b=batch(),l=material(0xd8dad4,.1,.8),d=material(0x23272b,.1,.8);for(let i=0;i<meters*2;i++)b.box(i%2?d:l,i*.5+.25,.008,0,.5,.016,.09,.003);b.done(g,false);for(let i=0;i<=meters;i++){const s=sign(i+' м',{h:.13,bg:''});s.rotation.x=-Math.PI/2;s.position.set(i,.02,.16);g.add(s)}parent.add(g);return g}
// Пружина-сглаживание для чисел: x=damp(x,цель,λ,dt)
export const damp=(x,to,k,dt)=>x+(to-x)*(1-Math.exp(-k*dt))
export const angleTo=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
// Вызвать fn один раз, когда возраст шага прошёл порог: const once=marks(); once(age,'boom',2,()=>…); once.reset()
export function marks(){let done=new Set();const f=(age,key,at,fn)=>{if(age>=at&&!done.has(key)){done.add(key);fn()}};f.reset=()=>done=new Set();return f}
// «Рентген»: полупрозрачный корпус + одна подсвеченная система. xray(machine.systems).show('sensor'|null|'all'); .off()
export function xray(systems){
 const items=[];for(const [k,l] of Object.entries(systems))for(const m of l)items.push([m,k,m.material,m.castShadow])
 const shell=new T.MeshPhysicalMaterial({color:0x3b434a,transparent:true,opacity:.16,depthWrite:false,roughness:.4}),dim=material(0x6d757c,.2,.7),lit=new T.MeshStandardMaterial({color:ROBOT,emissive:ROBOT,emissiveIntensity:.55,roughness:.5})
 shell.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>','float e=pow(1.-abs(dot(normalize(vViewPosition),normal)),2.2);outgoingLight=mix(vec3(.10,.12,.14),vec3(.75,.82,.88),e);diffuseColor.a=.10+.6*e;\n#include <opaque_fragment>')}
 return {show(sys){for(const [m,k,o] of items){m.material=k==='body'?shell:sys==='all'||k===sys?lit:dim;m.castShadow=k!=='body';m.renderOrder=k==='body'?2:0}},off(){for(const [m,,o,c] of items){m.material=o;m.castShadow=c;m.renderOrder=0}},shell,dim,lit}
}
