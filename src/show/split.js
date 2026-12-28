import * as T from 'three'
// Разбор моделей, у которых нет своего разнесённого вида: слитый меш делится на связные куски, куски раскладываются по узлам

export const node=(parent,name,x=0,y=0,z=0)=>{const g=new T.Group();g.name=name;g.position.set(x,y,z);parent.add(g);return g}

// pick(центр, размер) → узел или null (остаётся на месте). Узлы должны стоять в нуле того же родителя
export function split(mesh,pick){
 const geo=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry,pos=geo.attributes.position,n=pos.count
 const seen=new Map(),up=new Int32Array(n),find=i=>{while(up[i]!==i)i=up[i]=up[up[i]];return i}
 for(let i=0;i<n;i++){
  const key=Math.round(pos.getX(i)*2e4)+','+Math.round(pos.getY(i)*2e4)+','+Math.round(pos.getZ(i)*2e4),was=seen.get(key)
  up[i]=was===undefined?i:find(was);if(was===undefined)seen.set(key,i)
 }
 for(let i=0;i<n;i+=3){const a=find(i);up[find(i+1)]=a;up[find(i+2)]=find(a)}
 const boxes=new Map(),v=new T.Vector3()
 for(let i=0;i<n;i++){const r=find(i);if(!boxes.has(r))boxes.set(r,new T.Box3());boxes.get(r).expandByPoint(v.fromBufferAttribute(pos,i))}
 const home=new Map(),lists=new Map()
 for(const [r,b] of boxes)home.set(r,pick(b.getCenter(new T.Vector3()),b.getSize(new T.Vector3()))||mesh.parent)
 for(let i=0;i<n;i+=3){const g=home.get(find(i));if(!lists.has(g))lists.set(g,[]);lists.get(g).push(i)}
 for(const [parent,tris] of lists){
  const part=new T.BufferGeometry()
  for(const [name,a] of Object.entries(geo.attributes)){
   const k=a.itemSize,out=new a.array.constructor(tris.length*3*k)
   tris.forEach((t,j)=>{for(let q=0;q<3*k;q++)out[j*3*k+q]=a.array[t*k+q]})
   part.setAttribute(name,new T.BufferAttribute(out,k,a.normalized))
  }
  const m=new T.Mesh(part,mesh.material);m.castShadow=m.receiveShadow=true;m.name=mesh.name;parent.add(m)
 }
 mesh.removeFromParent()
}

// Сдвиг отдельных экземпляров (траки, катки): by(центр экземпляра) → [x,y,z] при полном разборе
export function shift(mesh,by){
 const base=mesh.instanceMatrix.array.slice(),m=new T.Matrix4(),d=[]
 mesh.geometry.computeBoundingBox();const c=mesh.geometry.boundingBox.getCenter(new T.Vector3())
 for(let i=0;i<mesh.count;i++)d.push(by(c.clone().applyMatrix4(m.fromArray(base,i*16))))
 return f=>{
  const a=mesh.instanceMatrix.array
  d.forEach((v,i)=>{for(let k=0;k<3;k++)a[i*16+12+k]=base[i*16+12+k]+v[k]*f})
  mesh.instanceMatrix.needsUpdate=true;mesh.boundingBox=mesh.boundingSphere=null
 }
}
export const move=(o,x,y,z)=>{const p=o.position.clone();return f=>o.position.set(p.x+x*f,p.y+y*f,p.z+z*f)}
export const all=list=>f=>list.forEach(g=>g(f))
