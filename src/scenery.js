import * as T from 'three'
import {bitmap} from './pack.js'
export const V=(...a)=>new T.Vector3(...a)
export function add(parent,geo,mat,x=0,y=0,z=0){
 const m=new T.Mesh(geo,mat);m.position.set(x,y,z);parent.add(m);return m
}
export const material=(color,metalness=.1,roughness=.65)=>new T.MeshStandardMaterial({color,metalness,roughness})
export function random(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)}
export function draw(size,h,fn){
 const c=document.createElement('canvas');c.width=size;c.height=h;fn(c.getContext('2d'),size,h)
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;return map
}
export async function tile(files,name,n=1){
 const [map,normalMap,roughnessMap]=await Promise.all(['diff','nor_gl','arm'].map(async kind=>{
  const bytes=files(name+'-'+kind+'.webp')
  if(!bytes)return null
  const m=await bitmap(bytes,kind==='diff')
  m.wrapS=m.wrapT=T.RepeatWrapping;m.repeat.set(n,n);m.anisotropy=4;return m
 }))
 return {map,normalMap,roughnessMap}
}
// Точки — круглые и мягкие, а не квадраты
export function roundPoints(m){m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <map_particle_fragment>','#include <map_particle_fragment>\n diffuseColor.a*=smoothstep(.5,.18,length(gl_PointCoord-.5));')};return m}
// Дым, пыль и огонь тают у земли: иначе спрайт срезается о грунт прямой линией. Доля fade — от размера спрайта
export function softGround(m,fade=.3){const f=fade.toFixed(2);m.customProgramCacheKey=()=>'soft'+f
 m.onBeforeCompile=s=>{s.vertexShader='varying vec2 vGr;\n'+s.vertexShader.replace('#include <fog_vertex>','#include <fog_vertex>\n vGr=vec2((inverse(viewMatrix)*mvPosition).y,length(modelMatrix[1].xyz));')
  s.fragmentShader='varying vec2 vGr;\n'+s.fragmentShader.replace('#include <alphatest_fragment>','#include <alphatest_fragment>\n diffuseColor.a*=smoothstep(0.,vGr.y*'+f+'+.001,vGr.x);')};return m}
export function motes(scene,size,seed){
 const rand=random(seed),p=new Float32Array(15000)
 for(let i=0;i<p.length;i++)p[i]=(rand()-.5)*size
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.BufferAttribute(p,3))
 const m=new T.Points(geo,roundPoints(new T.PointsMaterial({color:0xfff6df,transparent:true,opacity:.36,depthWrite:false,size:size*.0011,blending:T.AdditiveBlending})))
 scene.add(m);m.position.y=size*.21
 return (t,q)=>{geo.setDrawRange(0,[500,2000,5000][q]);m.rotation.y=t*.012;m.position.x=.03*size*Math.sin(t*.17)}
}
export function sun(scene,position,intensity,size){
 const lamp=new T.DirectionalLight(0xffebd0,intensity)
 lamp.position.copy(position);lamp.castShadow=true
 Object.assign(lamp.shadow.camera,{left:-size,right:size,top:size,bottom:-size,near:.01,far:position.length()+size*3})
 lamp.shadow.camera.updateProjectionMatrix();lamp.shadow.normalBias=.00055*size;lamp.shadow.bias=-.00012
 scene.add(lamp)
 return q=>{
  const n=[512,1024,2048][q]
  if(lamp.shadow.mapSize.x!==n){lamp.shadow.mapSize.set(n,n);lamp.shadow.map?.dispose();lamp.shadow.map=null}
 }
}