import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {rbox, material, contact} from '../core/kit.js'

// Локальная ось хода −Z. В один инстанс сведены детали с общей шероховатостью.
const olive=0x63664d, sand=0xb6ae90, steel=0x646965, dark=0x282c2c, tire=0x191c1e, glass=0x152b42
function parts(){
 const pieces=[]
 function put(color,geo,x,y,z){
  const g=geo.index?geo.toNonIndexed():geo,c=new T.Color(color),n=g.attributes.position.count,attr=new T.Float32BufferAttribute(new Float32Array(n*3),3)
  for(let i=0;i<n;i++)attr.setXYZ(i,c.r,c.g,c.b)
  g.setAttribute('color',attr);pieces.push(g.translate(x,y,z))
 }
 return {
  box:(c,x,y,z,w,h,d,r=.025,rot=0)=>put(c,rbox(w,h,d,r).rotateY(rot),x,y,z),
  cyl:(c,x,y,z,r,h,n=10,axis='y',top=r)=>{
   const g=new T.CylinderGeometry(top,r,h,n)
   if(axis==='x')g.rotateZ(Math.PI/2)
   if(axis==='z')g.rotateX(Math.PI/2)
   put(c,g,x,y,z)
  },
  put,done:()=>mergeGeometries(pieces)
 }
}
function scout(){
 const p=parts()
 p.box(dark,0,.32,0,.78,.28,1.29,.08)
 p.box(olive,0,.5,0,.9,.29,1.48,.085)
 p.box(sand,0,.65,.04,.81,.08,1.23)
 p.box(olive,0,.72,.34,.66,.10,.43)
 for(let i=0;i<6;i++)p.cyl(dark,0,.775,.2+i*.056,.014,.5,5,'x')
 for(const s of [-1,1]){
  p.box(olive,s*.52,.57,0,.31,.07,1.36)
  p.cyl(dark,s*.28,.53,-.73,.073,.062,10,'z')
  p.cyl(0xe8e3cb,s*.28,.53,-.766,.053,.014,8,'z')
  p.cyl(steel,0,.27,s*.47,.079,1.13,8,'x')
 }
 p.cyl(dark,.32,.99,.55,.012,.65,6)
 p.cyl(steel,.32,.75,.55,.04,.16,8)
 p.cyl(dark,0,.745,-.23,.235,.11,14)
 p.cyl(olive,0,.82,-.23,.19,.11,14)
 p.box(sand,0,.97,-.25,.6,.32,.38,.056)
 p.box(dark,0,.97,-.443,.51,.25,.04)
 for(const s of [-1,1]){
  p.cyl(steel,s*.12,.97,-.468,.099,.046,14,'z')
  p.cyl(glass,s*.12,.97,-.495,.077,.019,14,'z')
  p.cyl(0x9ebcd7,s*.12-.019,1.0,-.506,.02,.004,6,'z')
 }
 return p.done()
}
function wheel(){
 const p=parts()
 p.cyl(tire,0,0,0,.256,.239,14,'x')
 p.cyl(steel,0,0,0,.164,.252,10,'x')

 p.cyl(dark,0,0,0,.058,.288,6,'x')
 for(let i=0;i<7;i++)p.put(0x292b2b,new T.BoxGeometry(.225,.025,.062).translate(0,.254,0).rotateX(i*Math.PI*2/7),0,0,0)
 return p.done()
}
function drone(){
 const p=parts()
 p.box(dark,0,0,0,.48,.26,.92,.09)
 p.box(sand,0,.112,0,.52,.21,1,.1)
 p.box(steel,0,-.18,-.33,.33,.24,.31,.06)
 p.cyl(glass,0,-.19,-.5,.105,.063,12,'z')
 for(const a of [-1,1]){
  p.box(dark,0,0,0,.12,.11,2.33,.035,a*Math.PI/4)
  p.cyl(dark,a*.32,-.36,0,.039,1.14,8,'z')
  for(const b of [-1,1]){
   p.cyl(steel,a*.8,.065,b*.8,.12,.23,10)
   p.cyl(dark,a*.8,.216,b*.8,.065,.10,10)
   p.put(steel,new T.CylinderGeometry(.031,.036,.39,7).rotateZ(a*.33),a*.26,-.19,b*.28)
  }
 }
 return p.done()
}
export function instances(parent,g,m,n,shadow=false){
 const o=new T.InstancedMesh(g,m,n)
 o.frustumCulled=false;o.castShadow=o.receiveShadow=shadow;o.count=0
 o.instanceMatrix.setUsage(T.DynamicDrawUsage)
 parent.add(o);return o
}
const FLEET=12
export function fleet(scene){
 const paint=material(0xffffff,.28,.59,{vertexColors:true}),rubber=material(0xffffff,.07,.82,{vertexColors:true})
 const bodies=instances(scene,scout(),paint,FLEET,true),wheels=instances(scene,wheel(),rubber,FLEET*4,true)
 const copters=instances(scene,drone(),paint,FLEET,true),props=instances(scene,rbox(.082,.026,1.13,.012),material(dark),FLEET*4)
 const discs=instances(scene,new T.CircleGeometry(.566,24).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:dark,transparent:true,opacity:.2,depthWrite:false,side:T.DoubleSide}),FLEET*4)
 const shade=contact(scene,2.55,2.95,.85),shadows=instances(scene,shade.geometry,shade.material,FLEET)
 shade.removeFromParent()
 const root=new T.Object3D(),child=new T.Object3D(),matrix=new T.Matrix4(),roll=new Float32Array(FLEET)
 function local(x,y,z,rx,ry){
  child.position.set(x,y,z);child.rotation.set(rx,ry,0);child.updateMatrix()
  return matrix.multiplyMatrices(root.matrix,child.matrix)
 }
 const list=[bodies,wheels,copters,props,discs,shadows]
 return {
  begin(){for(let i=0;i<list.length;i++)list[i].count=0},
  car(i,pos,yaw,distance,scale=1){
   root.position.copy(pos);root.rotation.set(0,yaw,0);root.scale.setScalar(scale);root.updateMatrix()
   bodies.setMatrixAt(bodies.count++,root.matrix)
   shadows.setMatrixAt(shadows.count++,local(0,.013,0,0,0))
   roll[i]-=distance/(scale*.267)
   for(let s=-1;s<=1;s+=2)for(let b=-1;b<=1;b+=2)wheels.setMatrixAt(wheels.count++,local(s*.555,.266,b*.47,roll[i],0))
  },
  air(i,pos,yaw,t,scale=1){
   root.position.copy(pos);root.rotation.set(.04*Math.cos(t*1.7+i),yaw,.06*Math.sin(t+i));root.scale.setScalar(scale);root.updateMatrix()
   copters.setMatrixAt(copters.count++,root.matrix)
   for(let s=-1;s<=1;s+=2)for(let b=-1;b<=1;b+=2){
    const mat=local(s*.8,.235,b*.8,0,i+t*81*s*b)
    props.setMatrixAt(props.count++,mat);discs.setMatrixAt(discs.count++,mat)
   }
   root.position.y=.014;root.rotation.set(0,yaw,0);root.updateMatrix();shadows.setMatrixAt(shadows.count++,root.matrix)
  },
  end(){for(let i=0;i<list.length;i++){const m=list[i];m.visible=m.count>0;if(m.visible)m.instanceMatrix.needsUpdate=true}}
 }
}
