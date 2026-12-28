import * as T from 'three'
import {asset} from '../pack.js'
import {makeRack} from '../payload.js'
import {V,material,tile,draw,random} from '../scenery.js'

let ready
function load(renderer){return ready??=(async()=>{
 const {model,mask,map,files}=await asset(renderer)
 const [steel,paint]=await Promise.all([tile(files,'steel'),tile(files,'paint')])
 const rnd=random(77),detail=draw(512,512,(c,w,h)=>{
  const px=c.createImageData(w,h)
  for(let i=0;i<px.data.length;i+=4)px.data.set([128+(rnd()+rnd()+rnd()-1.5)*54,128+(rnd()-.5)*46,128,255],i)
  c.putImageData(px,0,0)
  for(let i=0;i<1100;i++){const x=rnd()*w,y=rnd()*h;c.strokeStyle=rnd()>.35?'#c5d0b870':'#26232178';c.lineWidth=.35+rnd();c.beginPath();c.moveTo(x,y);c.lineTo(x+rnd()**3*89,y+(rnd()-.45)*11);c.stroke()}
 })
 detail.colorSpace=T.NoColorSpace;detail.wrapS=detail.wrapT=T.RepeatWrapping
 const mats={},LOOK={M_paint:[0x5b5d42,.42,.5],M_steel_dark:[0x424953,.73,.39],M_steel_bare:[0x979189,.92,.29],M_alu:[0xb0ada2,.78,.36],M_rubber:[0x242427,.03,.73],M_plastic:[0x35342c,.16,.57],M_decal:[0xcfcabc,.24,.58]}
 function finish(name){
  if(mats[name])return mats[name]
  const mat=mats[name]=material(...(LOOK[name]||[0x525454,.6,.45]));mat.name=name
  if(map){mat.normalMap=map;mat.normalScale.set(.33,.33)}
  mat.onBeforeCompile=sh=>{
   Object.assign(sh.uniforms,{fine:{value:detail},maskTex:{value:mask},micro:{value:(name==='M_paint'?paint:steel).normalMap}})
   sh.vertexShader='varying vec3 localP;varying vec2 atlas;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n localP=position*length(modelMatrix[0].xyz);atlas=uv;')
   sh.fragmentShader='varying vec3 localP;varying vec2 atlas;uniform sampler2D maskTex,micro,fine;float h(vec2 p){return fract(sin(dot(p,vec2(27.1,93.3)))*23514.56);}float fnoise(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(h(i),h(i+vec2(1.,0.)),u.x),mix(h(i+vec2(0.,1.)),h(i+1.),u.x),u.y);}\n'+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    vec2 uvM=localP.zy+localP.x*vec2(.61,.84);
    float f=texture2D(micro,uvM*3.).r-.5,g=texture2D(micro,uvM*.44).g;
    vec4 bake=${mask?'texture2D(maskTex,atlas)':'vec4(1.,0.,0.,1.)'};
    ${name==='M_paint'?`vec2 p=uvM*11.;float wave=(fnoise(p)*.59+fnoise(p*2.1)*.27+fnoise(p*4.3)*.14-.53)*3.+f*.32;
     vec3 camo=mix(vec3(.034,.040,.027),vec3(.090,.100,.062),smoothstep(-.24,-.16,wave));
     diffuseColor.rgb=mix(camo,vec3(.15,.133,.085),smoothstep(.34,.39,wave));`:''}
    diffuseColor.rgb*=clamp(1.+f*1.7+(g-.5)*.4,.47,1.64);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.4,.39,.37),.5*bake.g*smoothstep(.24,.62,g+f));
    float grain=texture2D(fine,uvM*17.).g-.5,brush=texture2D(fine,uvM*vec2(3.,52.)).r-.5;
    diffuseColor.rgb*=.26+.74*bake.r;
    diffuseColor.rgb*=clamp(1.+grain*1.55+brush*.57,.54,1.52);`)
    .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n roughnessFactor=clamp(roughnessFactor+grain*.57+brush*.21-.08*bake.g,.19,.85);')
  }
  mat.customProgramCacheKey=()=>name==='M_paint'?'pkt-paint':'pkt-metal'
  return mat
 }
 return {model,finish}
})()}

export async function makePkt(renderer){
 const {model,finish}=await load(renderer),nodes={},moves=[]
 model.traverse(o=>{
  if(o.name)nodes[o.name]=o
  if(o.userData.explode_order>0&&!o.name.endsWith('__geo')&&!o.isInstancedMesh)moves.push([o,o.position.clone(),V(...o.userData.explode)])
  if(o.isMesh){o.castShadow=o.receiveShadow=true;o.material=finish(o.material.name)}
 })
 const root=new T.Group();root.add(model)
 return {root,nodes,explode(f){for(const [o,p,d] of moves)o.position.copy(p).addScaledVector(d,f)}}
}
export async function makeTubes(renderer){
 const {finish}=await load(renderer),rack=makeRack(finish('M_paint'),finish('M_steel_dark')),[tube,lid,frame]=rack.items
 return {root:rack.root,nodes:{tube,lid,frame},explode(f){tube.position.y=.22*f;lid.position.y=.46*f;frame.position.y=0}}
}
