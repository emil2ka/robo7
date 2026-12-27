import * as T from 'three'
import {V,add,material,batch,contact,glow,random,clamp,smooth,roundPoints} from '../core/kit.js'
import {makeObzor,makeTether} from '../machines/obzor.js'

const tau=2*Math.PI
function caustics(m,time){
 const compile=m.onBeforeCompile,key=m.customProgramCacheKey()
 m.customProgramCacheKey=()=>key+'-caustic'
 m.onBeforeCompile=(shader,r)=>{
  compile.call(m,shader,r)
  shader.uniforms.seaTime=time
  shader.vertexShader='varying vec3 seaP;\n'+shader.vertexShader.replace('#include <project_vertex>','seaP=(modelMatrix*vec4(transformed,1.)).xyz;\n#include <project_vertex>')
  shader.fragmentShader='varying vec3 seaP; uniform float seaTime;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
   vec2 pSea=seaP.xz*4.7+seaP.y*.62;
   float caustic=sin(pSea.x+sin(1.5*pSea.y+seaTime*.54)+seaTime*.53)+cos(pSea.y*1.26+sin(.64*pSea.x-seaTime*.9))+sin(.76*pSea.x+.78*pSea.y+seaTime*.37);
   outgoingLight*=.84+.6*exp(-10.*abs(caustic));
   #include <opaque_fragment>`)
 }
}
export function makeDive(scene,api){
 const group=new T.Group(),model=makeObzor(),root=model.root,rand=random(46),time={value:0}
 scene.add(group);group.add(root)
 const fog=new T.FogExp2(0x123b45,.158),background=new T.Color(0x123b45)
 const hemi=new T.HemisphereLight(0xa4e4ef,0x324650,1.25),key=new T.DirectionalLight(0xc2eeff,2.1)
 key.position.set(-5,9,-4);group.add(hemi,key)
 const bed=material(0x687261,.04,.94),plane=new T.PlaneGeometry(54,54,77,77).rotateX(-Math.PI/2)
 const p=plane.attributes.position
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),z=p.getZ(i)
  p.setY(i,.048*Math.sin(3*x+Math.sin(2*z))+.027*rand()+smooth(Math.abs(x),2,10)*Math.sin(.68*z+x)*.57)
 }
 plane.computeVertexNormals();add(group,plane,bed);caustics(bed,time);caustics(model.systems.body[0].material,time)
 const rock=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),material(0x404942),370),dummy=new T.Object3D()
 for(let i=0;i<370;i++){
  const s=.035+rand()**4*.28
  dummy.position.set((rand()-.5)*23,0,(rand()-.5)*23);dummy.scale.set(1.5*s,.62*s,s);dummy.rotation.set(rand(),rand()*6,rand())
  dummy.updateMatrix();rock.setMatrixAt(i,dummy.matrix)
 }
 group.add(rock)
 const box=new T.Group(),b=batch(),wood=material(0x97704a),iron=material(0x343933,.56,.46),strap=material(0xb6ad8d,.37)
 for(let i=0;i<5;i++)b.box(wood,0,.053+.093*i,0,.91,.091,.59,.009)
 for(const x of [-.34,.34]){
  b.box(iron,x,.24,0,.068,.49,.604,.006)
  b.box(strap,x,.273,-.316,.077,.093,.03,.005)
 }
 b.box(wood,0,.486,0,.944,.058,.623,.008)
 for(const x of [-.34,.34])b.box(iron,x,.501,0,.07,.042,.635,.004)
 b.done(box,false);contact(box,2,1.6);group.add(box)
 box.position.set(0,0,2);box.rotation.y=-.28
 const shadow=contact(group,1.6,2,.53);shadow.position.y=.086
 const cable=makeTether([[0,0,0],[.04,.06,-.37],[-.12,.41,-1.24],[.21,1.75,-2.44],[-.54,4.76,-3.16],[.41,9,-4.05]])
 const anchor=model.nodes.cableStart
 anchor.add(cable)
 // Подводная часть катера и точка подвеса. Начало троса следует за аппаратом,
 // верхний конец остаётся у борта даже при повороте аппарата.
 const hull=new T.Group(),keel=material(0x33414b,.48,.54),trim=material(0x6e716b,.28,.59)
 group.add(hull);hull.position.set(-1.53,5.56,-7.15)
 const section=new T.Shape()
 section.moveTo(-1.03,.5);section.lineTo(1.03,.5);section.lineTo(.87,-.26)
 section.lineTo(0,-.59);section.lineTo(-.87,-.26);section.closePath()
 const form=new T.ExtrudeGeometry(section,{depth:6.2,bevelSegments:2,bevelThickness:.08,bevelSize:.04}).translate(0,0,-3.1)
 for(let j=0,v=form.attributes.position;j<v.count;j++){
  const z=v.getZ(j),a=smooth(z,.55,3.26)
  v.setX(j,v.getX(j)*(1-.98*a));v.setY(j,v.getY(j)+.53*a)
 }
 form.computeVertexNormals();form.rotateY(Math.PI/2);add(hull,form,keel)
 const bars=batch()
 for(const s of [-1,1]){
  bars.box(trim,-.3,.06,s*.997,5.25,.079,.074,.021)
  bars.box(keel,-.43,-.427,s*.38,4.62,.087,.057,.014)
 }
 bars.done(hull)
 const surface=material(0x498590,.01,.38);surface.side=T.DoubleSide
 caustics(surface,time);add(group,new T.PlaneGeometry(50,50).rotateX(-Math.PI/2),surface,0,5.58,0)
 const end=V(),offset={value:V()},line=cable.getObjectByName('obzor__tether_cable')
 line.frustumCulled=false
 line.material.onBeforeCompile=s=>{
  s.uniforms.cableCorrection=offset
  s.vertexShader='uniform vec3 cableCorrection;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n transformed+=cableCorrection*smoothstep(.08,1.,uv.x);')
 }
 function cableAt(t){
  hull.position.y=5.56+.055*Math.sin(t*1.27);hull.rotation.x=.025*Math.cos(t*1.21)
  end.set(1.46,.02,1.1);hull.localToWorld(end);anchor.worldToLocal(end)
  offset.value.set(end.x-.41,end.y-9,end.z+4.05)
 }
 // Световой конус у каждого окна и один объединённый источник света для дна.
 const spotlight=new T.SpotLight(0xe4f6ff,14,6,.46,.68,1.7)
 spotlight.position.set(0,.02,.48);spotlight.target.position.set(0,-.68,2.9);root.add(spotlight,spotlight.target)
 const cone=new T.CylinderGeometry(.03,1,4.1,32,1,true).translate(0,-2.05,0).rotateX(-Math.PI/2)
 const haze=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
  vertexShader:'varying float a;void main(){a=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:'varying float a;void main(){gl_FragColor=vec4(.78,.9,1.,.17*a*a);}'})
 for(const s of [-1,1]){
  const beam=add(root,cone,haze,.16*s,.014,.476);beam.rotation.set(.22,-s*.05,0)
  glow(root,0xd9f6ff,.29,.87).position.copy(beam.position)
 }
 const xyz=new Float32Array(5600*3)
 for(let j=0;j<xyz.length;j++)xyz[j]=(rand()-.5)*24
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(xyz,3))
 const flakes=new T.Points(geo,roundPoints(new T.PointsMaterial({color:0xc0e3e9,size:.024,transparent:true,opacity:.56,depthWrite:false,blending:T.AdditiveBlending})))
 group.add(flakes)
 let angle=0,echo=0,seen=false,delta=0,bearing=0
 function update(t,dt,age,dist,q){
  time.value=t
  const pos=root.position
  flakes.position.set(Math.sin(t*.41)*.63,-(t*.066)%6,0);geo.setDrawRange(0,q?5600:2500)
  shadow.position.x=pos.x;shadow.position.z=pos.z
  shadow.material.opacity=.52/Math.max(1,pos.y)
  model.update(dist,t);cableAt(t)
  delta=Math.hypot(box.position.z-pos.z,box.position.x-pos.x)
  bearing=root.rotation.y-Math.atan2(box.position.x-pos.x,box.position.z-pos.z)
  angle=(age*2.4-1.98)%tau
  if(delta<11&&Math.cos(angle-bearing)>.982){
   if(echo<.5)api.sfx('sonar')
   seen=true;echo=1
  }else echo=Math.max(0,echo-dt*.31)
 }
 function plot(g,w,h,id,t,pal){
  const k=pal.k,r=Math.min(w*.46,(h-40*k)*.46),cx=w/2,cy=h/2
  if(r<8)return
  g.save();g.translate(cx,cy)
  g.strokeStyle=pal.line;g.lineWidth=k
  for(let i=1;i<=4;i++){g.beginPath();g.arc(0,0,r*i/4,0,tau);g.stroke()}
  const spoke=(a,r0,r1)=>{g.beginPath();g.moveTo(Math.sin(a)*r0,-Math.cos(a)*r0);g.lineTo(Math.sin(a)*r1,-Math.cos(a)*r1);g.stroke()}
  for(let i=0;i<48;i++)spoke(i*tau/48,i%6?r*.96:0,r)
  g.strokeStyle=pal.b;g.lineWidth=2*k
  for(let i=0;i<48;i++){g.globalAlpha=i===0?1:.15*(1-i/48);spoke(angle-i*.016,0,r)}
  g.globalAlpha=1;g.fillStyle=pal.b
  g.beginPath();g.moveTo(0,-7);g.lineTo(4,5);g.lineTo(-4,5);g.closePath();g.fill()
  if(seen&&delta<11){
   const x=Math.sin(bearing)*r*delta/11,y=-Math.cos(bearing)*r*delta/11
   g.globalAlpha=.55+.45*echo
   g.beginPath();g.arc(x,y,4*k,0,tau);g.fill()
   g.beginPath();g.arc(x,y,7*k+(1-echo)*9,0,tau);g.stroke()
  }
  g.globalAlpha=1;g.textAlign='center';g.font='600 '+12*k+'px "IBM Plex Mono",monospace'
  g.fillStyle=pal.fg;g.fillText('ЗАПИСЬ ВИДЕО',0,-h*.5+15*k,w-4)
  g.fillStyle=pal.b;g.fillText(seen&&delta<11?'ЭХО · ОБЪЕКТ':'ПОИСК',0,h*.5-5*k,w-4)
  g.restore()
 }
 return {group,model,box,background,fog,update,plot,reset(){seen=false;echo=0}}
}
