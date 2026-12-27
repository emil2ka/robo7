import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
export async function loadPack(id){
  const node=document.getElementById('pack-'+id)
  const bytes=new Uint8Array(await (await fetch('data:application/octet-stream;base64,'+node.textContent)).arrayBuffer())
  node.remove()
  const end=bytes.indexOf(10)
  const table=JSON.parse(new TextDecoder().decode(bytes.subarray(0,end)))
  return name=>{
    if(!table[name])return null
    const [start,n]=table[name], i=end+1+start
    return bytes.buffer.slice(i,i+n)
  }
}
export async function bitmap(bytes,srgb=false){
  if(!bytes)return null
  const map=new T.Texture(await createImageBitmap(new Blob([bytes]),{colorSpaceConversion:'none'}))
  if(srgb)map.colorSpace=T.SRGBColorSpace
  map.flipY=false
  map.needsUpdate=true
  return map
}
export async function asset(renderer,get=loadPack){
  const [base,files]=await Promise.all(['base','garage'].map(get))
  const manager=new T.LoadingManager(), urls=[]
  manager.setURLModifier(name=>{
    const data=base(name.split('/').pop())
    if(!data)return name
    const url=URL.createObjectURL(new Blob([data]))
    urls.push(url)
    return url
  })
  const ktx=new KTX2Loader(manager).setTranscoderPath('basis/').detectSupport(renderer)
  const loader=new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx)
  const normal=files('normal.ktx2')
  const [model,mask,map]=await Promise.all([loader.parseAsync(files('pkt.glb'),''),bitmap(files('mask.webp')),
    normal?new Promise((res,rej)=>ktx.parse(normal,res,rej)):null])
  ktx.dispose()
  urls.forEach(url=>URL.revokeObjectURL(url))
  return {model:model.scene,mask,map,files}
}