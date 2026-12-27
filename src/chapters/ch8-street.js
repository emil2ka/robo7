import * as T from 'three'
import {V,ROBOT,add,batch,material,canvasTexture,clamp,smooth,contact,glow} from '../core/kit.js'
import {makeRig} from '../core/rig.js'
import {landscape} from '../core/landscape.js'
import {tile} from '../scenery.js'
import {makeSlambot} from '../machines/slambot.js'
import {makeDummyTruck,makeMannequin} from '../machines/people.js'
import {makeRng} from '../algo/ruins.js'
import {createFabmap,WORDS,pixelDiff} from '../algo/fabmap.js'
import {tag,ru} from './ch8-slam.js'
// Улица для FabMap. Точка места (x,y,z) → сцена (−x, y, z): так правая сторона снимка совпадает с правой стороной камеры.
// Каждая из 400–500 точек-признаков нарисована на фасаде своим «словом». Снимки A и B — рендер этой же сцены.
const PX=68,SW=480,SH=270
const WALLS=['#8b8375','#7d7468','#93897a','#7a6f66','#858378','#8e7f70']

function facade(place,side,rng){
 const {length:L,height:H,points:P}=place,indoor=place.type==='indoor',w=4096,k=w/L,h=Math.round(H*k),X=z=>z*k,Y=y=>h-y*k
 return canvasTexture(w,h,g=>{
  // дома разного цвета, швы, потёки
  let z=0,q=rng.int(6);while(z<L){const n=indoor?L:9+rng.u()*7;g.fillStyle=indoor?'#8f9187':WALLS[q=(q+1+rng.int(4))%6];g.fillRect(X(z),0,n*k,h);if(!indoor){g.fillStyle='#0000002e';g.fillRect(X(z),0,5,h)}z+=n}
  for(let i=0;i<5200;i++){g.fillStyle=i%2?'#0000000d':'#ffffff0d';const s=6+rng.u()*46;g.fillRect(rng.u()*w,rng.u()*h,s,s*(.2+rng.u()))}
  for(let i=0;i<130;i++){const x=rng.u()*w,y=rng.u()*h*.5,l=60+rng.u()*260,s=g.createLinearGradient(0,y,0,y+l);s.addColorStop(0,'#2a25202c');s.addColorStop(1,'#2a252000');g.fillStyle=s;g.fillRect(x,y,4+rng.u()*15,l)}
  if(indoor){g.fillStyle='#565d55';g.fillRect(0,h-1.1*k,w,1.1*k);g.fillStyle='#c4c3b6';g.fillRect(0,h-1.13*k,w,5)}
  else{g.fillStyle='#57514a';g.fillRect(0,h-.55*k,w,.55*k);for(const y of [2.72,4.97,7.22]){g.fillStyle='#ffffff16';g.fillRect(0,Y(y),w,7);g.fillStyle='#00000030';g.fillRect(0,Y(y)+7,w,5)}g.fillStyle='#4d463f';g.fillRect(0,0,w,15)}
  const list=[];for(let i=0;i<P.n;i++)if(P.x[i]*side>0)list.push(i)
  const rank={'кирпичная кладка':0,'водосток':1,'дверь':2,'угол окна':3,'подоконник':4,'решётка':5,'арка':1,'рисунок на стене':1}
  list.sort((a,b)=>(rank[WORDS[P.word[a]].kind]??6)-(rank[WORDS[P.word[b]].kind]??6))
  for(const i of list){const word=WORDS[P.word[i]];g.save();g.translate(X(P.z[i]),Y(P.y[i]));g.scale(k,k);draw(g,word.kind,+word.name.match(/\d+$/)[0]-1,rng);g.restore()}
 })
}
const box=(g,c,x,y,w,h)=>{g.fillStyle=c;g.fillRect(x,y,w,h)}
function windowAt(g,x,y,v){
 box(g,'#00000040',x-.07,y-.05,.98,1.32);box(g,['#cfc9ba','#b9b3a3','#c7c2b8','#aaa698'][v],x-.06,y-.06,.92,1.22)
 const s=g.createLinearGradient(0,y,0,y+1.1);s.addColorStop(0,'#1c232b');s.addColorStop(1,'#39424a');box(g,s,x,y,.8,1.1)
 box(g,'#d9d3c31c',x+.05,y+.06,.3,.5);box(g,'#c4beaf',x+.375,y,.05,1.1);box(g,'#c4beaf',x,y+.36,.8,.045);box(g,'#d6d0c1',x-.1,y+1.13,1,.07);box(g,'#00000050',x-.1,y+1.2,1,.05)
}
// Рисунки «слов»: начало координат — сама точка, единица — метр, y вниз
function draw(g,kind,v,rng){
 g.lineWidth=.04;g.lineCap='butt'
 if(kind==='угол окна')windowAt(g,v%2?-.8:0,v>1?-1.1:0,v)
 else if(kind==='подоконник'){box(g,'#d0cabb',-.5,-.05,1,.09);box(g,'#00000055',-.48,.04,.96,.06);if(v){box(g,'#5c4a40',-.3,-.2,.6,.16);for(let i=0;i<7;i++)box(g,'#5b6a44',-.28+i*.08,-.31-.06*(i%3),.05,.16)}}
 else if(kind==='дверь'){box(g,'#00000048',-.52,-.08,1.06,1.78);box(g,v?'#4f4438':'#4a5148',-.45,0,.9,1.7);for(const y of [.14,.9])for(const x of [-.36,.05])box(g,'#00000038',x,y,.31,.62);box(g,'#c9c0a0',.3,.86,.06,.06)}
 else if(kind==='кирпичная кладка'){g.beginPath();for(let i=0;i<11;i++){const a=i/11*6.283,r=.42+.26*rng.u();g.lineTo(Math.cos(a)*r*1.35,Math.sin(a)*r)}g.closePath();g.save();g.clip();box(g,'#7c746a',-1,-1,2,2);for(let j=0;j<16;j++)for(let i=0;i<6;i++)box(g,['#6d4c40','#7b594b','#5f463d'][rng.int(3)],-1+i*.29+(j%2)*.14,-.8+j*.1,.26,.08);g.restore()}
 else if(kind==='фонарь'){box(g,'#25282a',-.04,-.45,.08,.9);box(g,'#25282a',-.04,-.45,.6,.06);g.fillStyle=v?'#d9d2b8':'#c3c6c4';if(v){g.beginPath();g.arc(.5,-.26,.16,0,7);g.fill()}else{g.beginPath();g.moveTo(.34,-.36);g.lineTo(.66,-.36);g.lineTo(.58,0);g.lineTo(.42,0);g.fill()}box(g,'#25282a',.33,-.42,.34,.07)}
 else if(kind==='решётка'){g.strokeStyle='#26282a';g.lineWidth=.035;box(g,'#262c31',-.5,-.4,1,.8);g.strokeStyle='#8d8f8b';g.beginPath();for(let i=0;i<=6;i++){const x=-.48+i*.16;g.moveTo(x,-.4);g.lineTo(x,.4)}if(v)for(let i=0;i<4;i++){const y=-.3+i*.2;g.moveTo(-.5,y);g.lineTo(.5,y)}else for(let i=0;i<3;i++){g.moveTo(-.3+i*.32,0);g.arc(-.32+i*.32,0,.14,0,7)}g.stroke()}
 else if(kind==='водосток'){box(g,'#00000040',.06,-1,.08,2.4);box(g,'#9a9c98',-.07,-1,.14,2.4);for(const y of [-.7,.1,.9])box(g,'#5e605d',-.1,y,.2,.06);if(v){box(g,'#8c8e8a',-.16,-1.1,.32,.26)}}
 else if(kind==='балкон'){box(g,'#00000050',-.8,.42,1.6,.16);box(g,'#a7a296',-.8,.32,1.6,.12);g.strokeStyle=v?'#33373a':'#d2cdc0';g.lineWidth=.045;g.beginPath();for(let i=0;i<=12;i++){g.moveTo(-.76+i*.127,-.3);g.lineTo(-.76+i*.127,.32)}g.moveTo(-.8,-.3);g.lineTo(.8,-.3);g.stroke()}
 else if(kind==='провода'){g.strokeStyle='#17191b';g.lineWidth=.03;for(let i=0;i<3;i++){g.beginPath();g.moveTo(-1.3,-.12+i*.1);g.quadraticCurveTo(0,.16+i*.12+v*.1,1.3,-.1+i*.08);g.stroke()}box(g,'#d6d3ca',-.09,-.1,.18,.26);box(g,'#3c3f41',-.05,-.2,.1,.12)}
 else if(kind==='вывеска'){const c=['#5a2f33','#2f3b57','#3d4a34','#5d5236','#42314a','#2a2f33','#6a5a4d','#374a4c'][v];box(g,'#00000055',-.76,-.32,1.56,.74);box(g,c,-.78,-.36,1.56,.72);g.strokeStyle='#e6dfca';g.lineWidth=.035;g.strokeRect(-.72,-.3,1.44,.6);g.fillStyle='#ece4cc';g.beginPath();const r=.18
   if(v<2){g.arc(-.42,0,r,0,7);g.fill()}else if(v<4){g.moveTo(-.42,-r);g.lineTo(-.22,r);g.lineTo(-.62,r);g.fill()}else if(v<6)g.fillRect(-.58,-r,.34,.36);else{for(let i=0;i<10;i++){const a=i*.628-1.57,q=i%2?.08:.2;g.lineTo(-.42+Math.cos(a)*q,Math.sin(a)*q)}g.fill()}
   for(let i=0;i<3+v%3;i++)g.fillRect(-.12+i*.16,-.11,.1,.22)}
 else if(kind==='часы'){g.fillStyle='#24272a';g.beginPath();g.arc(0,0,.5,0,7);g.fill();g.fillStyle='#e9e4d2';g.beginPath();g.arc(0,0,.42,0,7);g.fill();g.strokeStyle='#24272a';g.lineWidth=.05;g.beginPath();for(let i=0;i<12;i++){const a=i*.5236;g.moveTo(Math.cos(a)*.34,Math.sin(a)*.34);g.lineTo(Math.cos(a)*.4,Math.sin(a)*.4)}const a=v*1.7;g.moveTo(0,0);g.lineTo(Math.cos(a)*.3,Math.sin(a)*.3);g.moveTo(0,0);g.lineTo(Math.cos(a*2.1+1)*.2,Math.sin(a*2.1+1)*.2);g.stroke()}
 else if(kind==='арка'){const s=.8+v*.08;box(g,'#a59d8d',-s-.16,-.2,s*2+.32,1.9);g.fillStyle='#1b1a19';g.beginPath();g.moveTo(-s,1.7);g.lineTo(-s,.6);g.arc(0,.6,s,Math.PI,0);g.lineTo(s,1.7);g.fill();if(v%2)box(g,'#c3bcab',-.1,-.36,.2,.32)}
 else if(kind==='рисунок на стене'){const c=['#4a5f7a','#7a4a55','#5d6e4a','#6d5a80','#80735a','#3f5a52','#74503f'][v];g.save();g.globalAlpha=.85;g.fillStyle='#cfc8b6';g.fillRect(-.9,-.8,1.8,1.6);g.fillStyle=c;for(let i=0;i<4;i++){const a=i*1.57+v;g.beginPath();if(v%3===0){g.arc(Math.cos(a)*.4,Math.sin(a)*.36,.3,0,7)}else if(v%3===1){g.moveTo(Math.cos(a)*.8,Math.sin(a)*.7);g.lineTo(Math.cos(a+1)*.3,Math.sin(a+1)*.3);g.lineTo(Math.cos(a-1)*.3,Math.sin(a-1)*.3)}else g.rect(-.8+i*.42,-.7+(i%2)*.4,.3,1);g.fill()}g.strokeStyle='#22252a';g.lineWidth=.07;g.beginPath();g.moveTo(-.8,.6);for(let i=1;i<9;i++)g.lineTo(-.8+i*.2,.45*Math.sin(i*(1+v*.4)));g.stroke();g.restore()}
 else if(kind==='табличка'){box(g,'#00000050',-.27,-.16,.58,.38);box(g,['#2d3f66','#3c4d3b','#d9d5c8','#5f2f33','#31363a'][v],-.3,-.2,.6,.38);g.fillStyle=v===2?'#25282a':'#eee9da';for(let i=0;i<=v%3;i++)g.fillRect(-.2+i*.15,-.1,.09,.18)}
 else if(kind==='башенка'){g.fillStyle='#4c4a50';g.beginPath();g.moveTo(-.55,.1);g.lineTo(0,-.75-v*.14);g.lineTo(.55,.1);g.fill();box(g,'#b2a996',-.45,.1,.9,.95);box(g,'#23272b',-.14,.3,.28,.5)}
 else if(kind==='вентиль'){box(g,'#7d7f7b',-.05,-.9,.1,1.8);g.strokeStyle=['#7d2a2e','#3a4a74','#d8d3c4'][v];g.lineWidth=.07;g.beginPath();g.arc(0,0,.25,0,7);for(let i=0;i<3;i++){const a=i*2.094;g.moveTo(0,0);g.lineTo(Math.cos(a)*.25,Math.sin(a)*.25)}g.stroke()}
}
const posterMap=()=>canvasTexture(512,320,g=>{const r=makeRng(12);g.fillStyle='#d8d2c2';g.fillRect(0,0,512,320);g.fillStyle='#39465e';g.fillRect(14,14,484,200);g.fillStyle='#cfc39d';g.beginPath();g.arc(380,95,52,0,7);g.fill();g.fillStyle='#59674f';for(let i=0;i<5;i++){g.beginPath();g.moveTo(i*120-40,214);g.lineTo(i*120+60,80+r.u()*70);g.lineTo(i*120+170,214);g.fill()}g.fillStyle='#24282c';for(let i=0;i<3;i++)g.fillRect(40,236+i*24,300-i*70,12)})

function makeCar(){
 const g=new T.Group(),b=batch(),paint=material(0x6f747a,.45,.42),dark=material(0x17191b,.1,.8),glass=material(0x1b2228,.3,.15),rim=material(0x9a9c9c,.7,.4),lamp=material(0xd9d6c8,.2,.3)
 b.box(paint,0,.62,0,1.74,.5,4.16,.14).box(paint,0,1.12,-.2,1.5,.56,2.1,.2).box(glass,0,1.14,-.2,1.53,.36,1.72,.1).box(glass,0,1.13,-.2,1.3,.38,2.13,.1).box(dark,0,.4,0,1.68,.2,4.2,.05)
 for(const s of [-1,1]){for(const z of [-1.28,1.3]){b.cyl(dark,s*.78,.32,z,.32,.2,22,'x');b.cyl(rim,s*.885,.32,z,.19,.02,14,'x')}b.box(lamp,s*.62,.68,2.06,.34,.13,.06,.02).box(material(0x6a2a2a,.1,.4),s*.62,.72,-2.06,.3,.13,.06,.02)}
 b.done(g);return g
}

export async function makeStreet(env){
 const {renderer}=env,scene=new T.Scene(),camera=new T.PerspectiveCamera(50,1,.05,300),rig=makeRig(camera),rng=makeRng(5)
 const land=await landscape(env,scene,{time:'evening',size:90,grass:900,poles:false,shadow:15,height:()=>-.02,clear:(x,z)=>Math.abs(x)<8&&z>-6&&z<66});await env.breathe()
 land.sun.position.set(-14,24,-6).add(land.sun.target.position)
 const files=await env.files('steppe'),stone=await tile(files,'stone',1),soil=await tile(files,'soil',1)
 const wallMat=new T.MeshStandardMaterial({color:0xffffff,roughness:.92,envMapIntensity:.7}),mats=[wallMat,wallMat.clone()]
 // улица
 const street=new T.Group();scene.add(street);const b=batch(),curb=material(0x8c897f,0,.95),roof=material(0x413b36,0,.9),pole=material(0x2b2f31,.5,.5),bulb=new T.MeshBasicMaterial({color:0xffe9c4})
 const planes=[-1,1].map((s,i)=>{const m=add(street,new T.PlaneGeometry(60,9).rotateY(s*-Math.PI/2),mats[i],s*6,4.5,30);m.receiveShadow=true;return m})
 for(const s of [-1,1]){b.box(curb,s*5.1,.07,30,1.8,.14,60,.03);b.box(roof,s*6.35,9.12,30,1.2,.24,60.4,.06);b.box(roof,s*8,4.5,30,3.9,9,60,.05);for(let i=0;i<9;i++)b.box(material(0x5b534c,0,.95),s*(7+rng.u()),9.6+rng.u()*.4,4+i*6.4+rng.u()*2,.8,1+rng.u(),.8,.06)}
 for(let i=0;i<4;i++){const s=i%2?1:-1,z=11+i*13;b.cyl(pole,s*4.5,2.3,z,.055,4.6,10);b.cyl(pole,s*4.5,.25,z,.1,.5,10);b.box(pole,s*4.1,4.6,z,.9,.06,.09,.02);b.box(bulb,s*3.75,4.55,z,.34,.05,.16,.01)}
 b.box(material(0x776d61,0,.95),0,4.2,64,16,8.4,4,.1);b.done(street)
 const am=soil.map.clone();am.repeat.set(5,25);am.needsUpdate=true
 const road=add(street,new T.PlaneGeometry(10,60).rotateX(-Math.PI/2),new T.MeshStandardMaterial({map:am,color:0x77756f,roughness:.96}),0,.004,30);road.receiveShadow=true
 // помещение: тот же фасад, но коридор 4 м с потолком
 const inside=new T.Group();inside.visible=false;scene.add(inside);const c=batch(),floor=stone.map.clone();floor.repeat.set(3,40);floor.needsUpdate=true
 const inner=[-1,1].map((s,i)=>add(inside,new T.PlaneGeometry(60,3).rotateY(s*-Math.PI/2),mats[i],s*2,1.5,30))
 add(inside,new T.PlaneGeometry(4,60).rotateX(-Math.PI/2),new T.MeshStandardMaterial({map:floor,color:0x9b978e,roughness:.7}),0,.01,30).receiveShadow=true
 c.box(material(0x8f8c84,0,.95),0,3.06,30,4.2,.1,60,.02);for(let i=0;i<9;i++)c.box(bulb,0,2.99,4+i*6.4,.24,.04,1.5,.01);c.box(material(0x6e6a62,0,.95),0,1.5,60,4,3,.2,.02);c.box(pole,1.7,2.75,30,.12,.12,60,.05).box(pole,1.45,2.82,30,.07,.07,60,.03);c.done(inside)
 const indoorLight=new T.PointLight(0xffe6c0,26,24,1.6);indoorLight.position.set(0,2.6,10);inside.add(indoorLight)
 await env.breathe()
 // предметы сцены
 const pool={'машина':[makeCar(),makeCar()],'грузовик':[0,1].map(()=>{const m=makeDummyTruck();return m.root||m}),'афиша':[0,1].map(()=>new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshStandardMaterial({map:posterMap(),roughness:.8}))),'прохожий':[0,1].map(()=>makeMannequin().root)}
 for(const l of Object.values(pool))for(const m of l){m.visible=false;scene.add(m);m.traverse(o=>{if(o.isMesh)o.castShadow=true})}
 function place(objects){
  const used={};for(const l of Object.values(pool))for(const m of l)m.visible=false
  for(const o of objects){const i=used[o.kind]=(used[o.kind]??-1)+1,m=pool[o.kind][i];if(!m)continue
   m.visible=true;m.position.set(-(o.x0+o.x1)/2,0,(o.z0+o.z1)/2)
   if(o.kind==='афиша'){const s=o.x0<0?1:-1;m.position.set(s*(place.half-.03),(o.y0+o.y1)/2+.5,(o.z0+o.z1)/2);m.rotation.y=-s*Math.PI/2;m.scale.set(o.z1-o.z0,o.y1-o.y0-.6,1)}
   if(o.kind==='прохожий')m.rotation.y=2.6+i}
 }
 place.half=6
 const bot=makeSlambot(),shade=contact(scene,.8,.9);scene.add(bot.root)
 // дождь
 const rainP=new Float32Array(1400*6),rain=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xaab4bb,transparent:true,opacity:.28}));rain.frustumCulled=false;rain.visible=false
 for(let i=0;i<1400;i++){const x=(rng.u()-.5)*12,y=rng.u()*9,z=rng.u()*36;rainP.set([x,y,z,x+.03,y+.42,z],i*6)}rain.geometry.setAttribute('position',new T.BufferAttribute(rainP,3));scene.add(rain)
 // признаки на стенах: кольцо — не совпал, круг — совпал
 const MAX=260,mk=new T.BufferGeometry(),mp=new Float32Array(MAX*3),mm=new Float32Array(MAX*2);mk.setAttribute('position',new T.BufferAttribute(mp,3));mk.setAttribute('mark',new T.BufferAttribute(mm,2))
 const mu={show:{value:0},hit:{value:0},px:{value:1},c:{value:new T.Color(ROBOT)}}
 const marks=new T.Points(mk,new T.ShaderMaterial({uniforms:mu,transparent:true,depthWrite:false,depthTest:false,toneMapped:false,
  vertexShader:'attribute vec2 mark;varying float on,a;uniform float show,hit,px;void main(){on=step(.5,mark.x)*step(mark.y,hit);a=step(mark.y,show);vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=px*clamp(210./-p.z,9.,26.);}',
  fragmentShader:'varying float on,a;uniform vec3 c;void main(){float r=length(gl_PointCoord-.5)*2.;if(a<.5||r>1.)discard;float ring=smoothstep(.62,.72,r)*(1.-smoothstep(.9,1.,r));if(on>.5)gl_FragColor=vec4(c,max(ring,.85*(1.-smoothstep(.5,.62,r))));else gl_FragColor=vec4(vec3(.72,.76,.79),ring*.75);\n#include <colorspace_fragment>\n}'}));marks.frustumCulled=false;marks.renderOrder=9;scene.add(marks)

 // ---------- съёмка настоящих снимков ----------
 const rt=new T.WebGLRenderTarget(SW,SH,{type:T.HalfFloatType,samples:4}),eye=new T.PerspectiveCamera(1,16/9,.1,300),buf=new Uint16Array(SW*SH*4)
 eye.fov=2*Math.atan(Math.tan(35*Math.PI/180)*9/16)*180/Math.PI
 const half=T.DataUtils.fromHalfFloat
 function shot(cam,light,rainy){
  eye.position.set(-cam.x,cam.y,cam.z);eye.rotation.order='YXZ';eye.rotation.set(0,Math.PI-cam.yaw,0);eye.setViewOffset(SW,SH,0,-.16*SH,SW,SH);eye.updateProjectionMatrix();eye.updateMatrixWorld()
  const vis=[bot.root,shade,marks,rain].map(o=>o.visible);bot.root.visible=shade.visible=marks.visible=false;rain.visible=rainy
  const tm=renderer.toneMapping;renderer.toneMapping=T.NoToneMapping;renderer.setRenderTarget(rt);renderer.clear();renderer.render(scene,eye);renderer.readRenderTargetPixels(rt,0,0,SW,SH,buf);renderer.setRenderTarget(null);renderer.toneMapping=tm
  ;[bot.root.visible,shade.visible,marks.visible,rain.visible]=vis
  const cv=document.createElement('canvas');cv.width=SW;cv.height=SH;const g=cv.getContext('2d'),im=g.createImageData(SW,SH),gray=new Float32Array(SW*SH),n=makeRng(3)
  const f=v=>{v=half(v)*light;v=v*(2.51*v+.03)/(v*(2.43*v+.59)+.14);return Math.min(1,Math.max(0,v))**(1/2.2)}
  for(let y=0;y<SH;y++)for(let x=0;x<SW;x++){const i=((SH-1-y)*SW+x)*4,o=(y*SW+x)*4,e=light<.3?(n.u()-.5)*.05:0;let l=0;for(let k=0;k<3;k++){const v=f(buf[i+k])+e;im.data[o+k]=255*v;l+=v/3}im.data[o+3]=255;gray[y*SW+x]=l}
  g.putImageData(im,0,0);return {cv,gray}
 }
 function heat(d){const cv=document.createElement('canvas');cv.width=d.w;cv.height=d.h;const g=cv.getContext('2d'),im=g.createImageData(d.w,d.h);for(let i=0;i<d.diff.length;i++){const v=Math.min(1,d.diff[i]*2.4);im.data.set([255*v,255*v,255*v,255],i*4)}g.putImageData(im,0,0);return cv}

 // ---------- сценарий ----------
 let cur=null,dark=1,lum=1
 const skyU=land.sky.material.uniforms,sky0=Object.fromEntries(['zen','hor','cloud','lit','disk'].map(k=>[k,skyU[k].value.clone()])),hemi=scene.children.find(o=>o.isHemisphereLight),rim=scene.children.find(o=>o.isDirectionalLight&&o!==land.sun),base={sun:land.sun.intensity,hemi:hemi.intensity,env:scene.environmentIntensity,rim:rim.intensity},fog0=scene.fog.color.clone(),glow1=[]
 function light(k){for(const n in sky0)skyU[n].value.copy(sky0[n]).multiplyScalar(k);land.sun.intensity=base.sun*k;hemi.intensity=base.hemi*k;rim.intensity=base.rim*k;scene.environmentIntensity=base.env*k;scene.fog.color.copy(fog0).multiplyScalar(k);scene.fog.density=.017;bulb.color.setHex(0xffe9c4).multiplyScalar(Math.max(k,.7))}
 function skin(p){place.half=p.half;for(const [i,s] of [[0,1],[1,-1]]){mats[i].map?.dispose();mats[i].map=facade(p,s,makeRng(21+s));mats[i].map.anisotropy=8;if(s>0){mats[i].map.wrapS=T.RepeatWrapping;mats[i].map.repeat.x=-1;mats[i].map.offset.x=1}mats[i].bumpMap=mats[i].map;mats[i].bumpScale=1.1;mats[i].needsUpdate=true}
  const indoor=p.type==='indoor';street.visible=land.land.visible=!indoor;inside.visible=indoor;for(const o of scene.children)if(o.isInstancedMesh)o.visible=!indoor}
 function load(id){
  const f=createFabmap({seed:id==='pixels'?15:1,scenario:id,pixels:false}).run(),night=id==='night'
  light(1);skin(f.A.place);place(f.A.objects);const a=shot(f.A.camera,1.15,false)
  if(f.B.place!==f.A.place)skin(f.B.place);place(f.B.objects);if(night)light(.06);if(id==='miss')light(.5)
  const b=shot(f.B.camera,1.15,id==='miss');light(1);dark=night?.13:id==='miss'?.5:1;lum=dark
  const d=pixelDiff(a.gray,b.gray,SW,SH)
  cur={id,f,a,b,d,heat:heat(d),flip:0}
  // метки в сцене: признаки снимка B, у которых есть точка на стене
  let n=0;const P=f.B.place.points,order=f.words.map(w=>w.word)
  for(const q of f.B.features)if(q.point>=0&&n<MAX){mp.set([-P.x[q.point]*.985,P.y[q.point],P.z[q.point]],n*3);mm.set([+q.matched,order.indexOf(q.word)/order.length],n*2);n++}
  mk.setDrawRange(0,n);mk.attributes.position.needsUpdate=mk.attributes.mark.needsUpdate=true;cur.order=order
  const c=f.B.camera;bot.root.position.set(-c.x,.0,c.z);bot.root.rotation.y=-c.yaw;shade.position.set(-c.x,.02,c.z);rain.visible=id==='miss'
 }
 load('pixels');await env.breathe()
 // ---------- 2D: снимок A, снимок B, совпадения ----------
 function plot(g,w,h,pal,st){
  const f=cur.f,k=pal.k>1?1.12:1,port=w<490||w<h*1.05,side=port?0:Math.max(170*k,w*.27),iw=Math.min(w-side-14,(h-(port?87:26))/2*16/9),ih=iw*9/16,x0=port?(w-iw)/2:6
  const img=(cv,y,title,feat,p)=>{
   g.imageSmoothingEnabled=true;g.drawImage(cv,x0,y,iw,ih);tag(g,pal,x0+10,y+14,title,{size:13,bold:true})
   if(!feat||p<=0)return
   const lim=p*cur.order.length
   for(const q of feat){const X=x0+q.u*iw,Y=y+q.v*ih,seen=cur.order.indexOf(q.word)<lim;g.beginPath();g.arc(X,Y,(q.matched&&seen?5.5:5)*k,0,7);if(q.matched&&seen){g.fillStyle=pal.b;g.fill();g.strokeStyle='#121417';g.lineWidth=1;g.stroke()}else{g.strokeStyle='#121417';g.lineWidth=3;g.stroke();g.strokeStyle='#d5dade';g.lineWidth=1.5;g.stroke()}}
  }
  const y1=4,y2=y1+ih+10
  if(st.heat>0){img(cur.a.cv,y1,'СНИМОК A');img(cur.heat,y2,'РАЗНИЦА |A − B|')}
  else{img(cur.a.cv,y1,'СНИМОК A',f.A.features,st.p);img(cur.b.cv,y2,cur.id==='night'?'СНИМОК B · НОЧЬ':'СНИМОК B',f.B.features,st.p)
   if(st.p>0){g.strokeStyle=pal.b;g.lineWidth=1;g.globalAlpha=.42;g.beginPath();for(const q of f.A.features)if(q.matched&&cur.order.indexOf(q.word)<st.p*cur.order.length){const o=f.B.features[q.pair];g.moveTo(x0+q.u*iw,y1+q.v*ih);g.lineTo(x0+o.u*iw,y2+o.v*ih)}g.stroke();g.globalAlpha=1}}
  // шкалы
  if(port){
   const heat=st.heat>0,progress=heat?st.heat:st.p,cy=y2+ih+15
   if(!progress)return
   const pct=Math.round(progress*(heat?cur.d.changedPct:f.commonPct)),ok=heat?cur.d.recognized:f.recognized
   let value=0
   if(heat)value=progress*cur.d.changedPct
   else for(let i=0;i<Math.round(progress*f.words.length);i++)if(f.words[i].common)value+=f.words[i].idf
   const limit=heat?cur.d.limit:f.threshold,scale=heat?100:Math.max(f.score,limit)*1.12
   tag(g,pal,6,cy,(heat?'Изменилось ':'Общих примет ')+pct+' %',{size:13,bold:true,bg:false})
   if(progress>=1)tag(g,pal,w-6,cy,ok?'УЗНАЛ':'НЕ УЗНАЛ',{size:14,align:'right',color:ok?pal.b:pal.warn,bold:true,bg:false})
   g.fillStyle=pal.line;g.fillRect(6,cy+14,w-12,6);g.fillStyle=pal.b;g.fillRect(6,cy+14,(w-12)*value/scale,6)
   g.fillStyle=pal.fg;g.fillRect(5+(w-12)*limit/scale,cy+10,2,14)
   tag(g,pal,6,cy+39,heat?'Порог '+limit+' %':'Счёт '+ru(value)+' · порог '+ru(limit),{size:12,color:pal.dim,bg:false})
   if(!heat&&!f.gps.visible)tag(g,pal,w-6,cy+39,'GPS 0',{size:12,align:'right',bg:false})
   return
  }
  const sx=x0+iw+16,sw=w-sx-4;let y=18
  const line=(label,v,lim,text,ok)=>{tag(g,pal,sx,y,label,{size:12,color:pal.dim,bg:false});y+=26*k;tag(g,pal,sx,y,text,{size:23,bold:true,bg:false});y+=20*k;g.fillStyle=pal.line;g.fillRect(sx,y,sw,6);g.fillStyle=ok==null?pal.b:ok?pal.b:pal.dim;g.fillRect(sx,y,sw*clamp(v,0,1),6);if(lim!=null){g.fillStyle=pal.fg;g.fillRect(sx+sw*lim-1,y-5,2,16)}y+=28*k}
  if(st.heat>0){line('Изменилось пикселей',cur.d.changedPct/100*st.heat,cur.d.limit/100,Math.round(cur.d.changedPct*st.heat)+' %');tag(g,pal,sx,y,'черта — порог '+cur.d.limit+' %',{size:12,color:pal.dim,bg:false});y+=30*k;if(st.heat>=1)tag(g,pal,sx,y,cur.d.recognized?'УЗНАЛ':'НЕ УЗНАЛ',{size:19,bold:true,color:pal.warn,bg:false})}
  else if(st.p>0){
   let s=0;const m=Math.round(st.p*f.words.length);for(let i=0;i<m;i++)if(f.words[i].common)s+=f.words[i].idf
   const top=Math.max(f.score,f.threshold)*1.12
   line('Общих примет',f.commonPct*st.p/100,null,Math.round(f.commonPct*st.p)+' %');line('Счёт редких примет',s/top,f.threshold/top,ru(s))
   tag(g,pal,sx,y-6,'черта — порог '+ru(f.threshold),{size:12,color:pal.dim,bg:false});y+=26*k
   if(st.p>=1){tag(g,pal,sx,y,f.recognized?'УЗНАЛ':'НЕ УЗНАЛ',{size:19,bold:true,color:f.recognized?pal.b:pal.warn,bg:false});y+=30*k}
   if(h-y>30){g.fillStyle=pal.b;g.beginPath();g.arc(sx+6,y,5,0,7);g.fill();tag(g,pal,sx+19,y,'совпало',{size:12,color:pal.dim,bg:false});g.strokeStyle=pal.dim;g.beginPath();const o=0,q=22*k;g.arc(sx+6+o,y+q,5,0,7);g.stroke();tag(g,pal,sx+19+o,y+q,'нет пары',{size:12,color:pal.dim,bg:false})
    if(f.gps.visible===0){tag(g,pal,sx,y+58*k,'GPS: 0 спутников',{size:13,bold:true,bg:false})}}
  }
 }
 return {scene,camera,rig,land,bot,mu,plot,load,light,get cur(){return cur},get dark(){return dark},
  focusBot(o){const c=cur.f.B.camera;return V(-c.x,o,c.z)},
  update(t,dt,c){lum+=(dark-lum)*(1-Math.exp(-dt*3));light(lum);land.update(t,c.q,camera);if(rain.visible)rain.position.y=-(t*7%4);bot.update(0,t);mu.px.value=renderer.getPixelRatio()*Math.min(1.4,innerHeight/900)*(renderer.domElement.height/innerHeight)},
  dispose(){rt.dispose();bot.dispose()}}
}
