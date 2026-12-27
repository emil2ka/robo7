import * as T from 'three'
import {V,batch,material,add,canvasTexture,ROBOT,HUMAN,BAD,OK,ring,ribbon} from '../core/kit.js'
import {instances} from './ch6-bots.js'

export const pipeZ=x=>-13+Math.sin((x/25+.5)*Math.PI*2)*1.65+Math.cos((x/25+.5)*Math.PI*3)*.44
export const operator=V(-14,3,-8.5),center=V(0,2.6,0),shield=V(0,1.32,14)
const solid=color=>new T.MeshBasicMaterial({color,toneMapped:false})
export function buildField(scene){
 const b=batch(),metal=material(0x83847a,.69,.42),iron=material(0x424743,.64,.54),concrete=material(0x827d70),paint=material(0x5a604d),black=material(0x21252a)
 const route=[]
 for(let x=-54;x<=54;x+=.5)route.push(V(x,.87,pipeZ(x)))
 b.geo(metal,new T.TubeGeometry(new T.CatmullRomCurve3(route),216,.37,16))
 for(let x=-52;x<=52;x+=4){
  const z=pipeZ(x),ang=Math.atan((pipeZ(x-.05)-pipeZ(x+.05))*10)
  b.box(concrete,x,.2,z,.63,.46,1.48,.04,ang)
  b.box(iron,x,.459,z,.44,.1,1.12,.03,ang)
  for(const d of [-.17,.17])b.geo(iron,new T.CylinderGeometry(.409,.409,.076,16).rotateZ(Math.PI/2).rotateY(ang).translate(x+d*Math.cos(ang),.87,z-d*Math.sin(ang)))
 }
 for(const x of [-12,10,27]){
  const z=pipeZ(x)
  b.cyl(iron,x,1.3,z,.16,.65,10);b.cyl(metal,x,1.53,z,.29,.095,12)
  b.cyl(black,x,1.8,z,.046,.5);b.geo(iron,new T.TorusGeometry(.34,.037,6,18).rotateX(Math.PI/2).translate(x,2.03,z))
  for(let i=0;i<3;i++)b.geo(iron,new T.CylinderGeometry(.022,.022,.68,5).rotateZ(Math.PI/2).rotateY(i*Math.PI/3).translate(x,2.03,z))
 }
 // Укрытие оператора у дальнего края участка
 b.box(concrete,-14,.16,-8.5,4.9,.34,3.35,.11)
 b.box(paint,-14,1.35,-8.5,4.25,2.22,2.72,.095)
 b.box(iron,-14,2.48,-8.5,4.54,.17,3.01,.07)
 b.box(black,-14,1.71,-7.13,3.45,.54,.06)
 for(let x=-16;x<=-12;x+=.8)b.box(metal,x,1.41,-7.091,.065,1.97,.046)
 b.cyl(iron,-14,3,-8.5,.09,1.02);b.cyl(metal,-14,3.58,-8.5,.33,.18)
 for(let i=0;i<4;i++)b.box(iron,-15.2,2.6+i*.1,-8.5,.7,.06,.83)
 // Стенд на отдельной дорожке. На щите только концентрические кольца.
 for(const x of [-.65,.65]){
  b.box(iron,x,.95,13.89,.086,1.98,.12)
  b.box(concrete,x,.09,13.93,.38,.18,1.2)
 }
 b.box(black,0,1.32,13.99,1.93,1.93,.09,.04)
 const face=canvasTexture(512,512,g=>{
  for(let i=6;i>0;i--){g.fillStyle=i%2?'#252827':'#dfded2';g.beginPath();g.arc(256,256,i===6?380:i*47,0,Math.PI*2);g.fill()}
 })
 add(scene,new T.PlaneGeometry(1.85,1.85),new T.MeshStandardMaterial({map:face}),0,1.32,14.04)
 for(let k=0;k<6;k++)for(const x of [-2.3,2.3]){
  b.cyl(concrete,x,.25,14+k*2,.09,.52);b.cyl(iron,x,.37,14+k*2,.092,.115)
 }
 b.done(scene)
 const impact=add(scene,new T.CircleGeometry(.105,20),solid(OK),0,1.32,14.052)
 const reticle=ring(scene,ROBOT,.35,.015);reticle.rotation.x=Math.PI/2;reticle.position.set(0,1.32,14.065)
 const detour=ribbon(scene,ROBOT,{width:.115,kind:'dash'})
 const curve=new T.CatmullRomCurve3([V(-5,0,21),V(-2,0,17),V(1,0,16.6),V(3.9,0,14.1),V(4,0,11),V(2,0,8)])
 detour.set(curve.getPoints(75))
 return {impact,reticle,detour,curve}
}

// Линии, импульсы и отметки всего поля — пять вызовов отрисовки.
export function signals(scene){
 const mat=solid(0xffffff),arc=new T.RingGeometry(.78,1,40).rotateX(-Math.PI/2)
 const lines=instances(scene,new T.CylinderGeometry(1,1,1,6,1,true),mat,620)
 const rings=instances(scene,arc,mat,64),dots=instances(scene,new T.SphereGeometry(1,8,5),mat,128)
 const diamonds=instances(scene,new T.OctahedronGeometry(),mat,32)
 const bases=instances(scene,new T.CircleGeometry(1,36).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:0x161b20,transparent:true,opacity:.63,depthWrite:false}),40)
 const all=[lines,rings,dots,diamonds,bases],o=new T.Object3D(),up=V(0,1,0),dir=V(),tmp=V(),color=new T.Color()
 const put=(m,c)=>{
  o.updateMatrix();if(c)m.setColorAt(m.count,color.setHex(c));m.setMatrixAt(m.count++,o.matrix)
 }
 function point(mesh,p,r,c){
  o.position.copy(p);o.quaternion.identity();o.scale.setScalar(r);put(mesh,c)
 }
 function line(a,b,c,width=.041,dash=0){
  dir.subVectors(b,a)
  const len=dir.length();if(len<.001)return
  dir.normalize();o.quaternion.setFromUnitVectors(up,dir)
  const count=dash?Math.min(28,Math.ceil(len/dash)):1
  o.scale.set(width,len/count*(dash?.57:1),width)
  for(let i=0;i<count&&lines.count<620;i++){
   o.position.copy(a).addScaledVector(dir,len*(i+.5)/count);put(lines,c)
  }
 }
 function mark(p,c,r=.56){
  tmp.set(p.x,.025,p.z);point(bases,tmp,r*1.11);tmp.y=.04;point(rings,tmp,r,c)
 }
 return {
  begin(){for(let i=0;i<all.length;i++)all[i].count=0},
  end(){for(let i=0;i<all.length;i++){const m=all[i];m.visible=!!m.count;if(m.visible){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true}}},
  line,mark,
  dot(p,r,c){point(dots,p,r,c)},
  pulse(a,b,u,c=ROBOT,r=.145){point(dots,tmp.lerpVectors(a,b,u),r,c)},
  diamond(p,r,c){point(diamonds,p,r,c)},
  hub(alive,t,showOrder){
   const c=alive?ROBOT:BAD
   point(diamonds,center,.5,c);mark(center,c,.91)
   line(tmp.set(0,.06,0),center,c,.045)
   if(showOrder){
    line(operator,center,HUMAN,.06,1);point(diamonds,operator,.36,HUMAN)
    point(dots,tmp.lerpVectors(operator,center,(t*.48)%1),.19,HUMAN)
   }
  }
 }
}
