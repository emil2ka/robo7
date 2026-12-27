import * as T from 'three'
import {V,batch,material,random,canvasTexture,rbox,add} from '../core/kit.js'

function cladding(type){
 const rand=random(152),map=canvasTexture(512,256,g=>{
  g.fillStyle=['#aca99e','#555e52','#786f5d'][type];g.fillRect(0,0,512,256)
  if(type===2){
   for(let i=0;i<1400;i++){
    const u=60+rand()*102|0
    g.fillStyle='rgb('+u+','+(u-6)+','+(u-18)+')'
    g.beginPath();g.ellipse(rand()*512,rand()*256,5+rand()*12,5+rand()*9,rand()*4,0,Math.PI*2);g.fill()
    g.strokeStyle='#201e1780';g.stroke()
   }
   g.strokeStyle='#1e2021b0';g.lineWidth=2
   for(let i=0;i<512;i+=16){g.beginPath();g.moveTo(i,0);g.lineTo(i,256);g.moveTo(0,i);g.lineTo(512,i);g.stroke()}
  }
  if(type===1){
   for(let i=12;i<500;i+=24){
    g.fillStyle='#161c2070';g.fillRect(i,7,11,242)
    g.fillStyle='#cad8b877';g.fillRect(i+11,7,3,242)
   }
   g.lineWidth=7;g.strokeStyle='#343c38';g.strokeRect(4,4,504,248)
   g.fillStyle='#d1d0b9';g.fillRect(376,26,96,34)
   g.fillStyle='#353d35';for(let i=0;i<4;i++)g.fillRect(382,32+i*6,45+rand()*31,3)
  }
  if(type===0){
   for(let i=0;i<4;i++)for(let j=0;j<2;j++){
    g.fillStyle='#333329ad';g.beginPath();g.arc(64+i*128,64+j*128,4,0,7);g.fill()
   }
   for(let i=0;i<500;i++){g.fillStyle='#3a302309';g.fillRect(rand()*512,0,rand()*8,rand()*180)}
  }
  for(let i=0;i<25000;i++){g.fillStyle=i%2?'#fff2':'#08070630';g.fillRect(rand()*512,rand()*256,rand()*3,rand()*3)}
  const grad=g.createLinearGradient(0,0,0,256)
  grad.addColorStop(0,'#fff1');grad.addColorStop(.63,'#251f1900');grad.addColorStop(1,'#17140fa8');g.fillStyle=grad;g.fillRect(0,0,512,256)
 })
 return material(0xffffff,type===1?.45:.06,.77,{map,bumpMap:map,bumpScale:type===0?.035:.18})
}

// Стены сжимаются в прямоугольники по клеткам, а инстансы разделяют геометрию и материалы.
export function yard(scene){
 const q=new T.Object3D(),rand=random(804)
 const tires=new T.TorusGeometry(.35,.125,8,22).rotateX(-Math.PI/2)
 const meshes=[cladding(0),cladding(1),cladding(2),material(0x252524,0,.89)].map((m,k)=>{
  const obj=new T.InstancedMesh(k===3?tires:rbox(1,1,1,k===0?.042:.019),m,k===0?4096:320)
  obj.castShadow=obj.receiveShadow=true;obj.frustumCulled=false;scene.add(obj);return obj
 })
 function put(k,x,y,z,w,h,d,angle=0){
  const m=meshes[k];if(m.count===m.instanceMatrix.count)return
  q.position.set(x,y,z);q.scale.set(w,h,d);q.rotation.y=angle;q.updateMatrix()
  m.setMatrixAt(m.count++,q.matrix)
 }
 const b=batch(),post=material(0x4e5048,.56,.53),chalk=material(0xc3bba8)
 for(let i=-4;i<=4;i++){
  const x=i*8
  b.bar(post,V(x,0,-24),V(x,4.5,-24),.075)
  b.box(post,x,4.43,-24,2.4,.09,.09)
  if(i<4)for(let j of [-.9,.9])b.geo(post,new T.TubeGeometry(new T.QuadraticBezierCurve3(V(x+j,4.48,-24),V(x+j+4,3.76,-24),V(x+j+8,4.48,-24)),8,.012,4))
 }
 for(let s of [-1,1])for(let i=0;i<8;i++){
  const x=i*6-21
  b.box(post,x+2,1,17*s,.075,2,.075)
  b.box(chalk,x+2,1.8,17*s,.09,.16,.09)
 }
 b.done(scene,false)
 const marks=canvasTexture(1536,1024,g=>{
  g.strokeStyle='#2a211938'
  for(let i=0;i<100;i++){
   const z=510+(rand()-.5)*108
   g.lineWidth=rand()*3;g.setLineDash([rand()*31,rand()*35])
   g.beginPath();g.moveTo(rand()*170,z);g.bezierCurveTo(390,z-35,800,z+60,1536,z);g.stroke()
  }
  g.strokeStyle='#f2ecdbac';g.lineWidth=3;g.setLineDash([32,29]);g.strokeRect(4,4,1528,1016)
 })
 add(scene,new T.PlaneGeometry(48,32).rotateX(-Math.PI/2),new T.MeshBasicMaterial({map:marks,transparent:true,depthWrite:false}),0,.008,0)
 return grid=>{
  for(const m of meshes)m.count=0
  for(let i=0;i<6;i++){
   put(1,-19+i*7,1.24,-19,6.6,2.5,2.5)
   if(i===1||i===4)put(1,-19+i*7,3.74,-19,6.6,2.5,2.5)
   for(let j=0;j<3;j++)put(3,-24.7,.115+j*.23,i*5-13,1,.94,1)
   put(2,25,.74,i*5-13,1.8,1.5,4.86)
  }
  const cells=grid.slice()
  for(let i=0;i<cells.length;i++){
   if(!cells[i])continue
   const a=i%192,c=i/192|0
   let w=1,h=1
   while(a+w<192&&cells[i+w])w++
   outer:while(c+h<128){
    for(let j=0;j<w;j++)if(!cells[i+192*h+j])break outer
    h++
   }
   for(let j=0;j<h;j++)cells.fill(0,i+192*j,i+192*j+w)
   const length=Math.max(w,h)*.25,depth=Math.min(w,h)*.25,parts=Math.ceil(length/4),step=length/parts
   for(let j=0;j<parts;j++){
    const shift=(j+.5)*step-length/2,x=(a+w*.5)*.25-24+(w>=h?shift:0),z=(c+h*.5)*.25-16+(h>w?shift:0)
    const k=depth<1?0:(j+c)%5===1?1:(j+c)%3===0?2:0
    const y=k===1?1.98:k===2?1.23:depth<1?.74:1.05
    put(k,x,y*.5,z,step-.008,y,depth-.008,h>w?Math.PI/2:0)
    if(k===0&&depth>1&&j%2===0)for(let n=0;n<2;n++)put(3,x,y+.12+n*.237,z,1,.97,1)
   }
  }
  for(const m of meshes)m.instanceMatrix.needsUpdate=true
 }
}
