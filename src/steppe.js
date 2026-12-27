import * as T from 'three'
import {expedition} from './expedition.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {V,material,add,tile,draw,sun,motes,random} from './scenery.js'
import {makeSquad,makeFieldCamp,makeFlag} from './machines/people.js'
export async function makeSteppe(renderer,env){
 const files=await env.files('steppe'),K={title:6,road:7,drive:8,inspect:9,result:10,cover:11};let id='title',snap=true
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(48,1,.035,180),rand=random(820)
 scene.add(new T.HemisphereLight(0xe6edff,0x998773,1.1))
 scene.fog=new T.FogExp2(0xc4ab90,.027)
 const dome=add(scene,new T.SphereGeometry(135,48,24),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,
 vertexShader:'varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 uniforms:{dawn:{value:1}},
 fragmentShader:`varying vec3 ray;uniform float dawn;
 float h(vec2 p){vec3 p3=fract(p.xyx*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
 float cloud(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
 void main(){vec3 r=normalize(ray);float d=distance(r,normalize(vec3(-.31,.117,-1.)));
 float k=smoothstep(-.04,.32,r.y);
 vec3 color=mix(vec3(1.08,.57,.29),vec3(.08,.16,.245),sqrt(k));
 vec2 v=vec2(r.x, r.y*6.)*5.;float n=.6*cloud(v)+.27*cloud(v*2.1)+.13*cloud(v*5.);
 color=mix(color,vec3(.16,.135,.118)+vec3(.57,.32,.13)*exp(-6.*d),smoothstep(.47,.79,n)*k);
 color+=vec3(1.,.56,.19)*(.088/(.023+d)+12.*(1.-smoothstep(.024,.026,d)));
 color=mix(vec3(.31,.25,.196),color,smoothstep(-.04,.05,r.y));
 gl_FragColor=vec4(color*dawn,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`}))
 const shadows=sun(scene,V(-8,7,-26),4.1,13)
 const rim=new T.DirectionalLight(0xffefd2,1.35);rim.position.set(6,5,2);scene.add(rim)
 const [soil,grass,stone]=await Promise.all(['soil','grass','stone'].map(n=>tile(files,n,23)))
 const terrain=new T.MeshStandardMaterial({...soil,color:0xcbb599})
 terrain.onBeforeCompile=sh=>{
  Object.assign(sh.uniforms,{gTex:{value:grass.map},sTex:{value:stone.map}})
  sh.fragmentShader='uniform sampler2D gTex,sTex;\n'+sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
   vec2 p=(vMapUv/23.-.5)*105.;float x=p.x-1.3*sin(.13*p.y);
   float n=texture2D(sTex,vMapUv*2.).r;float road=smoothstep(1.2,2.2,abs(x)+n*.5);
   diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(sTex,vMapUv*1.5).rgb,.25+.2*sin(p.y));
   diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(gTex,vMapUv).rgb*vec3(1.4,1.,.68),road*.72);
   diffuseColor.rgb*=.46+.54*smoothstep(.08,.23,abs(abs(x)-.76));
   // мелкая детализация грунта вблизи: камешки и комья из той же карты в 7 раз мельче
   float dd=texture2D(sTex,vMapUv*7.3).r,dg=texture2D(gTex,vMapUv*5.1+.37).g;
   diffuseColor.rgb*=mix(1.,.72+.56*dd,.55)*(.9+.2*dg);`)
 }
 const height=(x,z)=>.04*Math.sin(x*.3+z*.15)+.022*Math.sin(z*.48)*Math.cos(x*.28)+Math.max(0,Math.abs(x)-4)*.056*(1+Math.sin(x*.26+z*.23))
 const ground=new T.PlaneGeometry(105,105,104,104).rotateX(-Math.PI/2),pos=ground.attributes.position
 for(let i=0;i<pos.count;i++)pos.setY(i,height(pos.getX(i),pos.getZ(i)))
 ground.computeVertexNormals();add(scene,ground,terrain).receiveShadow=true
 const blades=draw(256,256,c=>{for(let i=0;i<80;i++){
  const x=128+(rand()-.5)*106,y=rand()*147,d=(rand()-.5)*129
  c.strokeStyle=i%3?'#c9b784':'#87764a';c.lineWidth=.8+rand()*1.25
  c.beginPath();c.moveTo(x,256);c.quadraticCurveTo(x+d*.1,140,x+d,y);c.stroke()
  if(y<55){c.strokeStyle='#f0dfae';c.lineWidth=3;c.beginPath();c.moveTo(x+d,y);c.lineTo(x+d*1.13,y-22);c.stroke()}
 }})
 const wind={value:0},mat=new T.MeshBasicMaterial({map:blades,alphaTest:.4,side:T.DoubleSide})
 mat.onBeforeCompile=sh=>{sh.uniforms.clock=wind;sh.vertexShader='uniform float clock;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n transformed.x+=.16*uv.y*uv.y*sin(clock*1.6+instanceMatrix[3].x*.9+instanceMatrix[3].z*.33);')}
 const patch=mat.onBeforeCompile
 mat.onBeforeCompile=sh=>{patch(sh);sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n diffuseColor.rgb*=.18+.82*smoothstep(.0,.82,vMapUv.y);')}
 const tufts=new T.InstancedMesh(new T.PlaneGeometry(1,1,1,3).translate(0,.5,0),mat,9000),o=new T.Object3D()
 for(let i=0;i<9000;i++){
  const z=rand()*43-33,x=(rand()-.5)*44
  if(Math.abs(x+1.3*Math.sin(z*.13))<1.28+rand()*.72||x>1.9&&x<5.6&&z>-8.4&&z<-3.9){i--;continue}
  o.position.set(x,height(x,z)-.03,z);o.rotation.y=rand()*Math.PI
  o.scale.setScalar(.23+rand()*.54);o.updateMatrix();tufts.setMatrixAt(i,o.matrix)
  tufts.setColorAt(i,new T.Color().setScalar(.46+rand()*.56))
 }
 scene.add(tufts)
 const steel=material(0x333532),beams=[]
 function beam(a,b,r){
  const v=b.clone().sub(a),c=a.clone().lerp(b,.5)
  beams.push(new T.CylinderGeometry(r,r,v.length(),6).applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,1,0),v.normalize())).translate(...c.toArray()))
 }
 for(let i=0;i<6;i++){
  const x=-6-i*2,z=1-i*10
  beam(V(x,-.3,z),V(x,4,z),.064);beam(V(x-.85,3.7,z),V(x+.85,3.7,z),.056)
  for(const side of [-.7,.7]){
   const a=V(x+side,3.82,z);beam(a,V(x+side,3.7,z),.045)
   const curve=new T.QuadraticBezierCurve3(a,V(x+side-1,3,z-5),V(x+side-2,3.82,z-10))
   beams.push(new T.TubeGeometry(curve,16,.012,4))
  }
 }
 add(scene,mergeGeometries(beams),steel).castShadow=true
 const dust=motes(scene,22,33)
 const route=expedition(scene,camera,height,dome)
 // Живой полигон: военнослужащие в полной полевой форме у колонны и у ангара, лагерь, вышка, флаг, разметка.
 const at=(o)=>({...o,y:height(o.x,o.z)})
 const squad=makeSquad([
  {pose:'operator',x:2.7,z:3.3,ry:Math.PI+.6},{pose:'point',x:1.85,z:5.6,ry:Math.PI*.8},{pose:'radio',x:-1.75,z:4.6,ry:2.4},
  {pose:'binoc',x:2.3,z:8.4,ry:Math.PI-.2},{pose:'kneel',x:-2.3,z:9.6,ry:2.6},{pose:'stand',x:.9,z:11.3,ry:2.9},{pose:'rest',x:-2.6,z:13.4,ry:1.9},
  {pose:'stand',x:3.4,z:-8.6,ry:-.6},{pose:'radio',x:4.1,z:-9.3,ry:-1.2},{pose:'binoc',x:-3.1,z:-6.2,ry:-.4},{pose:'rest',x:6.9,z:-8.8,ry:-1.9}
 ].map(at))
 const camp=makeFieldCamp([
  {kind:'sandbags',x:2.1,z:6.6,ry:Math.PI-.3},{kind:'tent',x:-5.6,z:10.5,ry:.35},{kind:'tent',x:-6.4,z:16.2,ry:.2},
  {kind:'net',x:4.6,z:12.8,ry:-.3},{kind:'crates',x:3.9,z:12.4,ry:.4},{kind:'flagpole',x:3.6,z:9.6},{kind:'tower',x:-6.2,z:3.2,ry:.4},
  {kind:'mast',x:-3.4,z:6.4,ry:1},{kind:'apc',x:-.9,z:17.5,ry:.05},{kind:'barrier',x:-6.3,z:-8.5,ry:.2},
  {kind:'tower',x:9.5,z:-15.5,ry:-.3},{kind:'sandbags',x:-3.3,z:-5.4,ry:-2.6},{kind:'crates',x:7.6,z:-9.6,ry:-.8},{kind:'net',x:-9,z:-15,ry:.6,k:.8},
  ...[-3,-6,-9,-12,-15].flatMap(z=>[{kind:'marker',x:-1.9+1.3*Math.sin(z*.13)-1.3*Math.sin(z*.13),z},{kind:'marker',x:3.1,z:z-1.5,ry:Math.PI}])
 ].map(at))
 const flag=makeFlag();flag.position.set(3.64,height(3.6,9.6)+6.05,9.6);flag.rotation.y=-.9
 scene.add(squad.root,camp.root,flag)
 let angle=0,tilt=0,x=0,z=5
 const reset=()=>{x=angle=tilt=0;z=5}
 return {scene,camera,route,inset:route.inset,
  enter(i,o){id=i;reset();if(i==='drive'||i==='title')route.reset();if(o.instant)snap=true},
  orbit(dx,dy){angle+=dx;tilt=T.MathUtils.clamp(tilt-dy,-.8,.8)},
  free:()=>true,goalText:()=>'Осмотри степь. WASD — идти, мышь — смотреть.',setFree:reset,
  space(i){if(i==='drive'&&!route.state.auto){route.drive();return true}},
  hint(i){if(i==='drive')return route.state.auto?'Пропустить проезд':'Автопроезд'},
  quality(q){shadows(q);tufts.count=[2200,5700,9000][q]},
  update(t,dt,c){
   dust(t,c.q);wind.value=t;flag.userData.tick(t);const d=snap?10:dt;snap=false
   if(route.update(t,d,K[id],c.q,c.free,{...c.input,arrive(){env.api.go('inspect')}})){if(id==='drive'&&(c.input.x||c.input.y))env.api.hintNow();return}
   if(c.free){const dx=c.input.x*dt*3,dz=c.input.y*dt*3
    x=T.MathUtils.clamp(x+Math.cos(angle)*dx+Math.sin(angle)*dz,-15,15);z=T.MathUtils.clamp(z+Math.sin(angle)*dx-Math.cos(angle)*dz,-24,10)}
   camera.clearViewOffset();camera.fov=48;camera.position.set(x,height(x,z)+1.26,z);camera.rotation.order='YXZ';camera.rotation.set(tilt-.087,-angle,0);camera.updateProjectionMatrix();camera.updateMatrixWorld();dome.position.copy(camera.position)
  }}
}
