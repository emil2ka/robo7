import {makeRack} from './payload.js'
import * as T from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {V,material,add,tile,draw,sun,motes,random} from './scenery.js'
import {asset} from './pack.js'

export async function makeGarage(renderer,files0){
 const scene=new T.Scene(), camera=new T.PerspectiveCamera(27,1,.02,45)
 const {model,mask,map,files}=await asset(renderer,files0)
 const [floor,steel,paint]=await Promise.all([tile(files,'floor',5),tile(files,'steel'),tile(files,'paint')])
 const rnd=random(77)
 const detail=draw(512,512,(c,w,h)=>{
   const pixels=c.createImageData(w,h)
   for(let i=0;i<pixels.data.length;i+=4){
    const g=(rnd()+rnd()+rnd()-1.5)*54
    pixels.data.set([128+g,128+(rnd()-.5)*46,128,255],i)
   }
   c.putImageData(pixels,0,0)
   for(let i=0;i<1100;i++){
    const x=rnd()*w,y=rnd()*h
    c.strokeStyle=rnd()>.35?'#c5d0b870':'#26232178'
    c.lineWidth=.35+rnd()
    c.beginPath();c.moveTo(x,y);c.lineTo(x+rnd()**3*89,y+(rnd()-.45)*11);c.stroke()
   }
 })
 detail.colorSpace=T.NoColorSpace;detail.wrapS=detail.wrapT=T.RepeatWrapping
 const studio=new RoomEnvironment(),pm=new T.PMREMGenerator(renderer)
 scene.environment=pm.fromScene(studio,.035).texture;scene.environmentIntensity=.82
 studio.dispose();pm.dispose()
 scene.background=new T.Color(0x202731);scene.fog=new T.FogExp2(0x202731,.033)
 const key=sun(scene,V(2,3,2),2.6,1.64)
 const edge=new T.DirectionalLight(0xd1e4ff,4.7);edge.position.set(-3,2,-1);scene.add(edge)
 const fill=new T.DirectionalLight(0xfff5e2,1.09);fill.position.set(3,.4,-1);scene.add(fill)
 const s=new T.Group();scene.add(s);s.add(model)
 const wear={value:.58},dirt={value:.16},variant={value:0}
 const mats={},nodes=[],motions=[]
 const bounds=new T.Box3().setFromObject(model),center=bounds.getCenter(V())
 model.position.sub(V(center.x,bounds.min.y,center.z))
 
 model.traverse(o=>{
   if(o.name)nodes.push(o)
   if(o.userData.explode_order>0 && !o.name.endsWith("__geo") && !o.isInstancedMesh) motions.push([o,o.position.clone(),V(...o.userData.explode)])
   if(!o.isMesh)return
   o.castShadow=o.receiveShadow=true
   const name=o.material.name
   if(!mats[name]){
    const [col,metal,rough]=({M_paint:[0x5b5d42,.42,.5],M_steel_dark:[0x424953,.73,.39],M_steel_bare:[0x979189,.92,.29],M_alu:[0xb0ada2,.78,.36],M_rubber:[0x242427,.03,.73],M_plastic:[0x35342c,.16,.57],M_decal:[0xcfcabc,.24,.58]})[name]||[0x525454,.6,.45]
    const mat=material(col,metal,rough);mat.name=name
    if(map){mat.normalMap=map;mat.normalScale.set(.33,.33)}
    mat.onBeforeCompile=sh=>{
      Object.assign(sh.uniforms,{wear,dirt,variant,fine:{value:detail},maskTex:{value:mask},micro:{value:(name==='M_paint'?paint:steel).normalMap}})
      sh.vertexShader='varying vec3 localP;varying vec2 atlas;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n localP=position*length(modelMatrix[0].xyz);atlas=uv;')
      sh.fragmentShader='varying vec3 localP;varying vec2 atlas;uniform float wear,dirt,variant;uniform sampler2D maskTex,micro,fine;float h(vec2 p){return fract(sin(dot(p,vec2(27.1,93.3)))*23514.56);}float fnoise(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(h(i),h(i+vec2(1.,0.)),u.x),mix(h(i+vec2(0.,1.)),h(i+1.),u.x),u.y);}\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
       vec2 uvM=localP.zy+localP.x*vec2(.61,.84);
       float f=texture2D(micro,uvM*3.).r-.5;
       vec4 bake=${mask?'texture2D(maskTex,atlas)':'vec4(1.,0.,0.,1.)'};
       float g=texture2D(micro,uvM*.44).g;
       ${name==='M_paint'?`vec2 p=variant>2.5?floor(uvM*45.)/45.:uvM;
        p*=11.;float wave=(fnoise(p)*.59+fnoise(p*2.1)*.27+fnoise(p*4.3)*.14-.53)*3.+f*.32;
        vec3 camo=mix(vec3(.021,.025,.017),vec3(.064,.071,.043),smoothstep(-.24,-.16,wave));
        camo=mix(camo,vec3(.115,.101,.064),smoothstep(.34,.39,wave));
        if(variant==1.)camo*=vec3(.54,.81,.64);if(variant==2.)camo+=vec3(.32);diffuseColor.rgb=camo;`:''}
       diffuseColor.rgb*=clamp(1.+f*1.7+(g-.5)*.4,.47,1.64);
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.4,.39,.37),wear*bake.g*smoothstep(.24,.62,g+f));
       diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.151,.104),dirt*(.45*(1.-bake.b)+smoothstep(.52,.74,g)*.35+max(-localP.y,0.)));
       float grain=texture2D(fine,uvM*17.).g-.5;
       float brush=texture2D(fine,uvM*vec2(3.,52.)).r-.5;
       diffuseColor.rgb*=.26+.74*bake.r; diffuseColor.rgb+=.004;
       diffuseColor.rgb*=clamp(1.+grain*1.55+brush*.57,.54,1.52);
      `)
    }
    const shade=mat.onBeforeCompile
    mat.onBeforeCompile=sh=>{
      shade(sh)
      sh.fragmentShader=sh.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n roughnessFactor=clamp(roughnessFactor+grain*.57+brush*.21-.08*bake.g,.19,.85);')
       .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n normal=normalize(normal+vec3((texture2D(fine,uvM*14.).xy-.5)*.32,0.));')
    }
    mat.customProgramCacheKey=()=>name==='M_paint'?'paint':'metal'
    mats[name]=mat
   }
   o.material=mats[name]
 })
 const hero=nodes.find(o=>o.name==='pkt__bolt_hero')
 if(!hero)throw Error('Нет pkt__bolt_hero')
 const floorMat=new T.MeshStandardMaterial({...floor,color:0x18191d})
 floorMat.roughnessMap=null;floorMat.roughness=.97
 floorMat.envMapIntensity=.18
 const ground=add(scene,new T.PlaneGeometry(32,32),floorMat,0,-.33,0);ground.rotation.x=-Math.PI/2;ground.receiveShadow=true
 const basalt=material(0x303538,.64,.38),rail=material(0x606366,.78,.4)
 for(const [radius,h,y,mat] of [[.87,.28,-.19,basalt],[.89,.009,-.05,rail],[.895,.04,-.022,basalt],[.89,.004,-.002,material(0x434646,.3,.74)]]){
  const obj=add(scene,new T.CylinderGeometry(radius,radius,h,160),mat,0,y,0);obj.receiveShadow=true
 }
 const markings=draw(768,768,c=>{
   c.scale(.375,.375);
   c.translate(1024,1024);c.strokeStyle='#b6b6ab';c.lineWidth=1.5
   for(const r of [565,861,981]){c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.stroke()}
   for(let i=0;i<360;i++){c.fillStyle='#dedccc';c.fillRect(-1,876,i%10?2:4,i%10?13:41);c.rotate(Math.PI/180)}
 })
 const disk=add(scene,new T.PlaneGeometry(1.78,1.78),new T.MeshBasicMaterial({map:markings,transparent:true,opacity:.55,depthWrite:false}),0,.0004);disk.rotation.x=-Math.PI/2
 const shadow=draw(256,256,c=>{const g=c.createRadialGradient(128,128,6,128,128,128);g.addColorStop(0,'#000e');g.addColorStop(1,'#0000');c.fillStyle=g;c.fillRect(0,0,256,256)})
 const contact=add(scene,new T.PlaneGeometry(.63,.92),new T.MeshBasicMaterial({map:shadow,transparent:true,depthWrite:false}),0,.0009,-.17);contact.rotation.x=-Math.PI/2
 // Concrete bays, ribbed shutters, steel mullions and a clerestory.
 const batches=new Map(),white=new T.MeshBasicMaterial({color:0x393f44}),wall=material(0x0c1014),dark=material(0x171c21)
 function box(mat,x,y,z,w,h,d){
  if(!batches.has(mat))batches.set(mat,[])
  batches.get(mat).push(new RoundedBoxGeometry(w,h,d,1,.009).translate(x,y,z))
 }
 for(let j=-4;j<=4;j++){
  const z=j*2
  box(wall,-6,1.6,z,.15,3.9,1.99);box(dark,-5.75,1.5,z-1,.26,4,.095)
  for(let i=0;i<4;i++)box(white,-5.8,1.97,z+(i-1.5)*.47,.04,1.55,.44)
  box(rail,-5.71,1.71,z,.1,.04,2)
  box(dark,-5.68,.25,z,.18,1.14,1.96)
  box(rail,z,1,-6,1.98,3,.2)
  box(dark,z,1,-5.83,.13,3,.18)
  if(j%2===0)box(white,z,1.1,-5.86,1.8,.045,.1)
 }
 for(let i=-12;i<=12;i++){
  box(dark,-3.83,1.9,i*.42,.05,3.1,.05)
  if(i%4===0)box(rail,-3.75,1.9,i*.42,.12,3.35,.13)
 }
 for(let i=0;i<4;i++)box(dark,-3.72,.24+i*.34,0,.06,.04,10.6)
 for(const i of [-2.8,-1.1,.6,2.3])box(white,-3.69,1.21,i,.038,.034,1.42)
 for(const [m,geos] of batches){
  const rear=geos.map(geo=>geo.clone().rotateY(Math.PI))
  geos.push(...rear)
 }
 for(const [m,g] of batches){
  const wallMat=m.clone()
  if(wallMat.isMeshStandardMaterial){wallMat.roughness=.91;wallMat.envMapIntensity=.1;wallMat.color.multiplyScalar(.38)}
  add(scene,mergeGeometries(g),wallMat)
 }
 const dust=motes(scene,4,81)
 const rack=makeRack(mats.M_paint,mats.M_steel_dark)
 scene.add(rack.root)
 const surfaces=[]
 for(const root of [rack.root,model])root.traverse(o=>{
  if(!o.isMesh)return
  const heat=o.userData.heat??o.parent?.userData.heat??.42
  const mono=new T.ShaderMaterial({
   uniforms:{value:{value:Number(heat)},reverse:{value:0}},
   vertexShader:`varying vec3 n;void main(){
    n=normalMatrix*normal;
    vec4 p=vec4(position,1.);
    #ifdef USE_INSTANCING
     p=instanceMatrix*p;
     n=normalMatrix*mat3(instanceMatrix)*normal;
    #endif
    gl_Position=projectionMatrix*modelViewMatrix*p;}`,
   fragmentShader:`varying vec3 n;uniform float value,reverse;
    void main(){
     float grain=fract(sin(dot(gl_FragCoord.xy,vec2(1.7,68.41)))*4231.)-.5;
     float c=clamp(.035+value*1.22+.21*dot(normalize(n),vec3(.35,.67,.4))+grain*.035,.04,.96);
     gl_FragColor=vec4(vec3(mix(c,1.-c,reverse)),1.);
    }`
  })
  const glass=new T.MeshStandardMaterial({color:0x58616a,transparent:true,opacity:.38,depthWrite:false})
  glass.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <opaque_fragment>',`
    float edge=pow(1.-abs(dot(normalize(vViewPosition),normal)),2.);
    outgoingLight=vec3(.09,.12,.144)+vec3(.65,.73,.8)*edge;
    diffuseColor.a=.18+.71*edge;
    #include <opaque_fragment>`)}

  surfaces.push([o,o.material,mono,glass])
 })
 function vision(mode){
  for(const [o,regular,mono,glass] of surfaces){
   mono.uniforms.reverse.value=+(mode==='cold')
   o.material=['heat','cold'].includes(mode)?mono:mode==='xray'?glass:regular
  }
 }
 const target=V(),dir=V(),bolt=V()
 let yaw=0,el=0,zoom=1,phase=0,last=-1,elapsed=0,from
 const pose={a:.56,b:.19,r:1.67,off:.075,v:.026,focus:V()}
 function reset(){yaw=el=0;zoom=1}
 function update(t,dt,k,q,free){
  dust(t,q)
  const pack=k===4||k===5,parts=k===1||k===5,macro=k===2,narrow=camera.aspect<1
  s.visible=!pack;rack.root.visible=pack
  if(k!==last){
   from={...pose,phase,focus:pose.focus.clone()};elapsed=0;last=k
  }
  elapsed+=dt
  const u=T.MathUtils.smootherstep(elapsed,0,.94)
  const lerp=(a,b)=>a+(b-a)*u
  const prevPhase=phase
  phase=lerp(from.phase,+parts)
  for(const [o,p,d] of motions)o.position.copy(p).addScaledVector(d,phase)
  rack.pose(phase)
  s.position.y=phase*.35;s.updateMatrixWorld(true)
  if(prevPhase!==phase||dt>=1||elapsed<=dt)scene.children.forEach(o=>{if(o.shadow)o.shadow.needsUpdate=true})
  hero.getWorldPosition(bolt)
  const dest=macro?bolt:V(0,pack?(parts?.962:.847):parts?(narrow?1.4:1.155):narrow?.76:.901,parts&&!pack?(narrow?.28:.145):.025)
  const a=(macro?.48:pack?.76:parts?(narrow?.95:.43):.56)+yaw
  const b=T.MathUtils.clamp((macro?.25:pack?.27:parts?.25:.19)+el,-.12,1.25)
  const dist=(macro?.108:pack?(parts?1.96:1.48):parts?2.83:1.67)*Math.max(1,(narrow?(parts&&!pack?1.12:1.46):1.48)/camera.aspect)*zoom
  pose.r=Math.exp(lerp(Math.log(from.r),Math.log(dist)))
  const turn=macro?1-(1-u)**3:u
  pose.a=from.a+Math.atan2(Math.sin(a-from.a),Math.cos(a-from.a))*turn;pose.b=lerp(from.b,b)
  pose.off=lerp(from.off,narrow?0:macro?.10:.075)
  pose.v=lerp(from.v,narrow?.14:.026)
  pose.focus.lerpVectors(from.focus,dest,macro?1-(1-u)**3:from.r<.45?u**3:u)
  const radius=Math.min(pose.r,3.35)
  camera.fov=T.MathUtils.radToDeg(2*Math.atan(Math.tan(T.MathUtils.degToRad(13.5))*pose.r/radius))
  dir.set(Math.cos(pose.a)*Math.cos(pose.b),Math.sin(pose.b),Math.sin(pose.a)*Math.cos(pose.b)).multiplyScalar(radius)
  target.copy(pose.focus);camera.position.copy(dir).add(target);camera.lookAt(target)
  camera.near=Math.max(.012,radius*.02);camera.far=42
  camera.setViewOffset(innerWidth,innerHeight,-innerWidth*pose.off,innerHeight*pose.v,innerWidth,innerHeight)
  camera.updateMatrixWorld()
  return radius
 }
 function unobstructed(){
   const ray=new T.Raycaster(camera.position,target.clone().sub(camera.position).normalize(),.01,camera.position.distanceTo(target)-.03)
   return !ray.intersectObjects(scene.children.filter(o=>o.isMesh&&!o.material.transparent),false).length
 }
 scene.children.forEach(o=>{if(o.shadow)o.shadow.autoUpdate=false})
 return {rack,vision,scene,camera,model,hero,nodes,unobstructed,tick:update,quality:q=>{key(q);scene.children.forEach(o=>{if(o.shadow)o.shadow.needsUpdate=true})},reset,wear,dirt,variant,
   orbit:(x,y)=>{yaw+=x;el=T.MathUtils.clamp(el+y,-.29,.76)},zoom:z=>zoom=T.MathUtils.clamp(zoom*z,.57,1.55)}
}