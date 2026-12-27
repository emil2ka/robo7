import * as T from 'three'
import {tile,random,motes} from '../scenery.js'
import {V,add,canvasTexture,batch,material} from './kit.js'
// Степь для открытых сцен. await landscape(env,scene,{time,size,grass,clear,height,road,poles,seed,shadow}) →
// {height(x,z), sky, sun, focus(x,z) — переносит тень и пыль к машине, update(t,q,camera), quality(q), time(name,k)}
export const TIMES={
 dawn:{zen:[.08,.16,.245],hor:[1.08,.57,.29],cloud:[.16,.135,.118],lit:[.57,.32,.13],disk:[1,.56,.19],dir:[-.31,.12,-1],sun:0xffd2a0,int:3.6,hemi:[0xe6edff,0x998773,.9],fog:0xc4ab90,dens:.017,ground:0xcbb599,expo:1.13},
 day:{zen:[.10,.27,.52],hor:[.62,.72,.80],cloud:[.92,.93,.95],lit:[.1,.08,.05],disk:[1,.92,.75],dir:[-.55,.86,-.42],sun:0xfff3dd,int:3.5,hemi:[0xdfeaff,0xa59370,1.15],fog:0xc3cdd2,dens:.0085,ground:0xd6c5a2,expo:1.02},
 evening:{zen:[.075,.10,.19],hor:[.95,.42,.22],cloud:[.15,.095,.11],lit:[.62,.24,.12],disk:[1,.44,.16],dir:[.62,.13,-.8],sun:0xffb27a,int:3.3,hemi:[0xcbd2f2,0x826b60,.85],fog:0xa98778,dens:.017,ground:0xbda386,expo:1.15},
 night:{zen:[.008,.014,.028],hor:[.03,.04,.06],cloud:[.02,.024,.03],lit:[.01,.012,.016],disk:[.1,.12,.16],dir:[.3,.6,-.7],sun:0x9fb4dc,int:.5,hemi:[0x5b6e90,0x23262c,.5],fog:0x0c1118,dens:.026,ground:0x8a8c90,expo:1.1}
}
export async function landscape({renderer,files},scene,o={}){
 const {time='dawn',size=120,grass=6000,seed=820,road=null,poles=true,shadow=11,tint=1}=o,rand=random(seed),L=TIMES[time]
 const height=o.height||((x,z)=>.05*Math.sin(x*.3+z*.15)+.03*Math.sin(z*.48)*Math.cos(x*.28)+Math.max(0,Math.hypot(x,z)-size*.28)*.05*(1+Math.sin(x*.11+z*.09)))
 const clear=o.clear||(()=>false),bytes=await files('steppe')
 const hemi=new T.HemisphereLight(...L.hemi);scene.add(hemi);scene.fog=new T.FogExp2(L.fog,L.dens)
 const u={};for(const k of ['zen','hor','cloud','lit','disk'])u[k]={value:V(...L[k])};u.dir={value:V(...L.dir).normalize()};u.drift={value:0};u.stars={value:+(time==='night')}
 const sky=add(scene,new T.SphereGeometry(size*1.6,48,24),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,fog:false,uniforms:u,
  vertexShader:'varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`varying vec3 ray;uniform vec3 zen,hor,cloud,lit,disk,dir;uniform float drift,stars;
  float h(vec2 p){vec3 p3=fract(p.xyx*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
  float c(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
  void main(){vec3 r=normalize(ray);float d=distance(r,dir),k=smoothstep(-.04,.38,r.y);vec3 col=mix(hor,zen,sqrt(k));
  vec2 v=r.xz/(.22+max(r.y,0.))*1.1+drift;float n=.58*c(v)+.27*c(v*2.1+4.)+.15*c(v*5.1);
  col=mix(col,cloud+lit*exp(-3.*d),smoothstep(.5,.82,n)*smoothstep(.0,.2,r.y)*.85);
  col+=disk*(.07/(.03+d)*(1.-.6*stars)+9.*(1.-smoothstep(.024,.027,d))*(1.-.8*stars));
  col+=stars*step(.9975,h(floor(r.xz/(1.+r.y)*340.)))*smoothstep(.05,.4,r.y)*.7;
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`}))
 sky.renderOrder=-10
 // Отражения на металле — из этого же неба
 const pm=new T.PMREMGenerator(renderer),mini=new T.Scene(),dome=new T.Mesh(sky.geometry,sky.material.clone());dome.material.toneMapped=false;dome.material.uniforms.disk={value:V(...L.disk).multiplyScalar(.22)}
 mini.add(dome,new T.Mesh(new T.CircleGeometry(size,24).rotateX(-Math.PI/2).translate(0,-2,0),new T.MeshBasicMaterial({color:new T.Color(L.ground).multiplyScalar(.35)})))
 scene.environment=pm.fromScene(mini,.02,.1,size*3).texture;scene.environmentIntensity=time==='night'?.6:.55;pm.dispose();dome.material.dispose()
 const sun=new T.DirectionalLight(L.sun,L.int),off=V(...L.dir).normalize();off.y=Math.max(off.y,.27);off.normalize().multiplyScalar(40)
 sun.castShadow=true;Object.assign(sun.shadow.camera,{left:-shadow,right:shadow,top:shadow,bottom:-shadow,near:1,far:90});sun.shadow.normalBias=.0045*shadow/2;sun.shadow.bias=-.0002;scene.add(sun,sun.target)
 const rim=new T.DirectionalLight(0xffefd9,time==='night'?.25:.8);rim.position.set(-off.x,12,-off.z);scene.add(rim)
 const [soil,gr,stone]=await Promise.all(['soil','grass','stone'].map(n=>tile(bytes,n,size/4.6)))
 const terrain=new T.MeshStandardMaterial({...soil,color:new T.Color(L.ground).multiplyScalar(tint),roughness:1})
 const roadFn=road?`float road=${road};`:'float road=1.;'
 terrain.customProgramCacheKey=()=>roadFn
 terrain.onBeforeCompile=s=>{Object.assign(s.uniforms,{gTex:{value:gr.map},sTex:{value:stone.map}})
  s.vertexShader='varying vec3 wP;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n wP=position;')
  s.fragmentShader='varying vec3 wP;uniform sampler2D gTex,sTex;\n'+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
   vec2 p=wP.xz;float big=texture2D(sTex,p*.013).r;${roadFn}
   diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(sTex,vMapUv*1.5).rgb,.22+.25*big);
   diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(gTex,vMapUv).rgb*vec3(1.35,1.02,.7),clamp(road,0.,1.)*smoothstep(.25,.6,big+.18)*.75);
   diffuseColor.rgb*=.78+.44*texture2D(sTex,p*.031).g;`)}
 const seg=o.segments||Math.min(180,Math.round(size*1.2)),ground=new T.PlaneGeometry(size*2,size*2,seg,seg).rotateX(-Math.PI/2),P=ground.attributes.position,uv=ground.attributes.uv
 // Плотнее сетка в центре: край остаётся дешёвым
 for(let i=0;i<P.count;i++){let x=P.getX(i)/size,z=P.getZ(i)/size;x=Math.sign(x)*Math.abs(x)**1.6*size;z=Math.sign(z)*Math.abs(z)**1.6*size;P.setXYZ(i,x,height(x,z),z);uv.setXY(i,x/size/2+.5,z/size/2+.5)}
 ground.computeVertexNormals();const land=add(scene,ground,terrain);land.receiveShadow=true
 const wind={value:0};let tufts=null
 if(grass){
  const blades=canvasTexture(256,256,c=>{for(let i=0;i<80;i++){const x=128+(rand()-.5)*106,y=rand()*147,d=(rand()-.5)*129;c.strokeStyle=time==='day'?(i%3?'#c2b47e':'#8a8250'):(i%3?'#c9b784':'#87764a');c.lineWidth=.8+rand()*1.25;c.beginPath();c.moveTo(x,256);c.quadraticCurveTo(x+d*.1,140,x+d,y);c.stroke();if(y<55){c.strokeStyle='#f0dfae';c.lineWidth=3;c.beginPath();c.moveTo(x+d,y);c.lineTo(x+d*1.13,y-22);c.stroke()}}})
  const mat=new T.MeshBasicMaterial({map:blades,alphaTest:.4,side:T.DoubleSide,color:new T.Color(1,1,1).multiplyScalar({dawn:.95,day:1.05,evening:.72,night:.13}[time])})
  mat.onBeforeCompile=s=>{s.uniforms.clock=wind;s.vertexShader='uniform float clock;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n transformed.x+=.16*uv.y*uv.y*sin(clock*1.6+instanceMatrix[3].x*.9+instanceMatrix[3].z*.33);')
   s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n diffuseColor.rgb*=.18+.82*smoothstep(.0,.82,vMapUv.y);')}
  tufts=new T.InstancedMesh(new T.PlaneGeometry(1,1,1,2).translate(0,.5,0),mat,grass);const q=new T.Object3D(),tc=new T.Color(),span=o.grassArea||Math.min(size*.62,46)
  for(let i=0,guard=0;i<grass&&guard<grass*6;guard++){const x=(rand()-.5)*2*span,z=(rand()-.5)*2*span;if(clear(x,z))continue
   q.position.set(x,height(x,z)-.03,z);q.rotation.y=rand()*Math.PI;q.scale.setScalar((.22+rand()*.52)*(o.grassScale||1));q.updateMatrix();tufts.setMatrixAt(i,q.matrix);tufts.setColorAt(i,tc.setScalar(.46+rand()*.56));i++}
  tufts.frustumCulled=false;scene.add(tufts)
 }
 if(poles){const b=batch(),steel=material(0x333532);for(let i=0;i<6;i++){const x=-14-i*3,z=12-i*14,y=height(x,z);b.bar(steel,V(x,y-.4,z),V(x,y+5,z),.075);b.bar(steel,V(x-1,y+4.6,z),V(x+1,y+4.6,z),.06)
   if(i<5){const x2=x-3,z2=z-14,y2=height(x2,z2);for(const s of [-.85,.85])b.geo(steel,new T.TubeGeometry(new T.QuadraticBezierCurve3(V(x+s,y+4.7,z),V((x+x2)/2+s,(y+y2)/2+3.9,(z+z2)/2),V(x2+s,y2+4.7,z2)),14,.012,4))}}b.done(scene)}
 const dust=motes(scene,24,33),ds=scene.children.at(-1);if(time==='day'||time==='night')ds.visible=false
 const api={height,sky,sun,land,ground:terrain,
  focus(x,z){const y=height(x,z);sun.target.position.set(x,y,z);sun.position.copy(off).add(sun.target.position)},
  update(t,q,camera){dust(t,q);wind.value=t;u.drift.value=t*.006;sky.position.copy(camera.position);sky.position.y*=.2},
  quality(q){const n=[1024,1536,2048][q];if(sun.shadow.mapSize.x!==n){sun.shadow.mapSize.set(n,n);sun.shadow.map?.dispose();sun.shadow.map=null}if(tufts)tufts.count=Math.round(grass*[.35,.7,1][q])}}
 api.focus(0,0);scene.userData.exposure=L.expo
 return api
}
// Вода: френель, рябь, цвет по глубине. Отражение берётся из окружения сцены.
export function water(parent,w,d,{color=0x2c4a4a,deep=0x0c1f24,y=0}={}){
 const t={value:0},m=new T.MeshPhysicalMaterial({color,roughness:.08,metalness:0,transparent:true,opacity:.9,envMapIntensity:1.5})
 m.onBeforeCompile=s=>{s.uniforms.clock=t;s.uniforms.deep={value:new T.Color(deep)};s.vertexShader='varying vec2 wq;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n wq=(modelMatrix*vec4(position,1.)).xz;')
  s.fragmentShader='varying vec2 wq;uniform float clock;uniform vec3 deep;vec2 wave(vec2 p){vec2 g=vec2(0.);float a=1.;for(int i=0;i<4;i++){float f=float(i);vec2 k=vec2(cos(f*2.1+.4),sin(f*2.1+.4))*(1.3+f*1.9);g+=k*a*cos(dot(p,k)+clock*(1.+f*.7));a*=.5;}return g;}\n'+s.fragmentShader
   .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n vec2 g=wave(wq)*.030+wave(wq*4.3+3.)*.018;normal=normalize(normal+(viewMatrix*vec4(-g.x,0.,-g.y,0.)).xyz);')
   .replace('#include <opaque_fragment>','float fr=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),4.);outgoingLight=mix(outgoingLight*.75+deep*.25,outgoingLight,fr);diffuseColor.a=mix(.82,.98,fr);\n#include <opaque_fragment>')}
 const o=add(parent,new T.PlaneGeometry(w,d).rotateX(-Math.PI/2),m,0,y,0);o.receiveShadow=true;return {mesh:o,update(time){t.value=time}}
}