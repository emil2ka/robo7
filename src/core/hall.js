import * as T from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {tile} from '../scenery.js'
import {V,add,batch,material,canvasTexture,glow} from './kit.js'
// Ангар-гараж для глав 1, 2 и 9. await hall(env,scene,{w,d,gate,stand}) → {update(t),quality(q),stand(x,z,r),sun}
// Ворота (рассвет снаружи) в дальней стене −Z, зона показа вокруг (0,0). Пол Y=0.
export async function hall({renderer,files},scene,{w=26,d=30,gate=true,dim=1}={}){
 const bytes=await files('garage'),floor=await tile(bytes,'floor',7)
 const room=new RoomEnvironment(),pm=new T.PMREMGenerator(renderer);scene.environment=pm.fromScene(room,.04).texture;scene.environmentIntensity=.6*dim;room.dispose();pm.dispose()
 scene.background=new T.Color(0x1a1f25);scene.fog=new T.FogExp2(0x232a31,.018)
 scene.add(new T.HemisphereLight(0xcfdcec,0x4c4a46,.55*dim))
 const key=new T.DirectionalLight(0xffeed8,3*dim);key.position.set(5,9,7);key.castShadow=true;Object.assign(key.shadow.camera,{left:-7,right:7,top:7,bottom:-7,near:1,far:26});key.shadow.normalBias=.02;key.shadow.bias=-.0002;scene.add(key,key.target)
 const back=new T.DirectionalLight(0xffc793,2.4*dim);back.position.set(-3,4.5,-12);scene.add(back)
 const cool=new T.DirectionalLight(0xc9ddff,1.1*dim);cool.position.set(-8,5,4);scene.add(cool)
 const fm=new T.MeshStandardMaterial({...floor,color:0x8d9093,roughness:.82,metalness:0,envMapIntensity:.5});fm.roughnessMap=null
 add(scene,new T.PlaneGeometry(w,d).rotateX(-Math.PI/2),fm).receiveShadow=true
 const wall=material(0x4d555b,.15,.85),rib=material(0x3a4147,.3,.7),steel=material(0x626b72,.6,.5),dark=material(0x22272b,.3,.7),lamp=new T.MeshBasicMaterial({color:0xfff2dc,toneMapped:false}),paint=material(0xb9b9ae,.1,.8)
 const b=batch(),H=7.2,x0=w/2,z0=d/2
 for(const s of [-1,1]){
  b.box(wall,s*x0,H/2,0,.2,H,d);b.box(dark,s*(x0-.16),.55,0,.12,1.1,d);b.box(steel,s*(x0-.2),1.16,0,.06,.06,d)
  for(let i=0;i<Math.floor(d/3);i++){const z=-z0+1.5+i*3;b.box(rib,s*(x0-.25),H/2,z,.3,H,.28);b.box(steel,s*(x0-.42),.2,z,.42,.4,.5)}
  for(let i=0;i<Math.floor(d/.6);i++)b.box(wall,s*(x0-.12),4.1,-z0+.3+i*.6,.05,5.4,.24)
 }
 b.box(wall,0,H/2,z0,w,H,.2)
 const gw=9,gh=5.2
 if(gate){for(const s of [-1,1])b.box(wall,s*(gw/2+(x0-gw/2)/2),H/2,-z0,x0-gw/2,H,.24);b.box(wall,0,gh+(H-gh)/2,-z0,gw,H-gh,.24)
  for(const s of [-1,1]){b.box(steel,s*(gw/2+.1),gh/2,-z0+.2,.24,gh,.3);for(let i=0;i<9;i++)b.box(rib,s*(gw/2+.55+i*.42),gh/2-.1,-z0+.28,.34,gh-.3,.1)}b.box(steel,0,gh+.12,-z0+.25,gw*2+1,.26,.34)}
 else b.box(wall,0,H/2,-z0,w,H,.24)
 for(let i=0;i<Math.floor(d/5);i++){const z=-z0+2.5+i*5
  b.bar(steel,V(-x0,H,z),V(x0,H,z),.08);b.bar(steel,V(-x0,H-.8,z),V(x0,H-.8,z),.06)
  for(let k=0;k<Math.floor(w/1.6);k++){const x=-x0+k*1.6;b.bar(rib,V(x,k%2?H:H-.8,z),V(x+1.6,k%2?H-.8:H,z),.035,5)}
  for(const x of [-w*.26,w*.26]){b.box(dark,x,H-1.05,z,1.7,.12,.42);b.box(lamp,x,H-1.12,z,1.5,.03,.26)}}
 b.box(dark,0,H+.12,0,w,.1,d)
 // Верстаки, стеллажи, бочки, ящики вдоль стен
 for(const [x,z,ry] of [[-x0+1.2,-4,0],[-x0+1.2,3,0],[x0-1.2,-7,0]]){b.box(steel,x,.9,z,.9,.07,2.6);for(const a of [-1,1])for(const c of [-1,1])b.box(rib,x+a*.36,.44,z+c*1.18,.07,.88,.07);b.box(rib,x,.35,z,.8,.04,2.4);b.box(dark,x-.1,1.06,z-.5,.4,.24,.6,.03);b.box(paint,x+.1,1.0,z+.6,.34,.12,.44,.02)}
 for(const [x,z] of [[x0-1,2],[x0-1,6.2]]){for(let y=0;y<4;y++){b.box(steel,x,.3+y*.85,z,.9,.05,2.8);for(let k=0;k<3;k++)if((k+y)%4)b.box(k%2?dark:rib,x,.56+y*.85,z-.9+k*.9,.6,.42,.62,.03)}for(const a of [-1,1])for(const c of [-1,1])b.box(rib,x+a*.42,1.7,z+c*1.38,.06,3.4,.06)}
 for(const [x,z] of [[-x0+1.1,8],[-x0+1.8,8.5],[-x0+1.05,8.9],[x0-1.3,-11]]){b.cyl(rib,x,.44,z,.29,.88,20);b.cyl(steel,x,.6,z,.3,.03,20);b.cyl(steel,x,.28,z,.3,.03,20)}
 // Стены и ферма далеко от зоны показа: их тень не видна, а карта теней перерисовывала бы 30 тысяч треугольников
 for(const m of b.done(scene))m.castShadow=false
 // Рассвет за воротами
 if(gate){const dawn=add(scene,new T.PlaneGeometry(gw+8,gh+4),new T.MeshBasicMaterial({map:canvasTexture(64,256,(c,a,h)=>{const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#5a7391');g.addColorStop(.45,'#d9a878');g.addColorStop(.64,'#ffd9a2');g.addColorStop(.66,'#8d7659');g.addColorStop(1,'#5d4f3d');c.fillStyle=g;c.fillRect(0,0,a,h)}),fog:false,toneMapped:false}),0,gh/2,-z0-3);dawn.material.color.setScalar(.92)
  const shaft=add(scene,new T.PlaneGeometry(gw,15).rotateX(-Math.PI/2),new T.MeshBasicMaterial({map:canvasTexture(64,256,(c,a,h)=>{const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#ffcf96c0');g.addColorStop(1,'#ffcf9600');c.fillStyle=g;c.fillRect(0,0,a,h)}),transparent:true,depthWrite:false,blending:T.AdditiveBlending,opacity:.42}),0,.012,-z0+7.6);shaft.renderOrder=1}
 const lines=add(scene,new T.PlaneGeometry(w*.8,d*.8).rotateX(-Math.PI/2),new T.MeshBasicMaterial({map:canvasTexture(1024,1024,c=>{c.strokeStyle='#d5d3c6';c.lineWidth=5;c.setLineDash([42,26]);c.strokeRect(120,60,784,904);c.setLineDash([]);c.lineWidth=3;for(const y of [300,512,724])for(const x of [250,774]){c.strokeRect(x-80,y-80,160,160)}}),transparent:true,opacity:.24,depthWrite:false}),0,.006,0);lines.renderOrder=1
 return {sun:key,update(){},quality(q){const n=[1024,1536,2048][q];if(key.shadow.mapSize.x!==n){key.shadow.mapSize.set(n,n);key.shadow.map?.dispose();key.shadow.map=null}},
  // Поворотный стенд: верх на высоте .16
  stand(x,z,r=1.6){const g=new T.Group(),s=batch();s.cyl(dark,0,.06,0,r*1.06,.12,64);s.cyl(steel,0,.135,0,r*1.02,.03,64);s.cyl(rib,0,.15,0,r,.02,64);s.done(g);g.position.set(x,0,z);scene.add(g);return g},
  focus(x,z){key.target.position.set(x,0,z);key.position.set(x+5,9,z+7)}}
}
