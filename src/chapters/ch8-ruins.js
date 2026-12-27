import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {ConvexGeometry} from 'three/addons/geometries/ConvexGeometry.js'
import {V,add,batch,material,canvasTexture} from '../core/kit.js'
import {makeRng} from '../algo/ruins.js'
// Руины из карты ruins.js. Карта (x вправо, y вверх) → сцена: X=x, Z=−y. Стены выдавлены по карте: кирпичная кладка,
// рваный верх, окна, витрины, покрышки, обломки. solid(i,u,y) — есть ли кладка на высоте y: по этой же функции считается 3D-развёртка.
export const TH=.34,BRICK_H=.08
const TILE=1.92
const hash=(x,y)=>{const s=Math.sin(x*127.1+y*311.7)*43758.5453;return s-Math.floor(s)}
const noise=(x,y)=>{const i=Math.floor(x),j=Math.floor(y),f=x-i,g=y-j,u=f*f*(3-2*f),v=g*g*(3-2*g);return (hash(i,j)*(1-u)+hash(i+1,j)*u)*(1-v)+(hash(i,j+1)*(1-u)+hash(i+1,j+1)*u)*v}

// ---------- кладка: рисунок и рельеф ----------
function brickMaps(){
 const S=1024,cols=8,rows=24,rng=makeRng(4),bump=document.createElement('canvas');bump.width=bump.height=S
 const h=bump.getContext('2d',{willReadFrequently:true});h.fillStyle='#303030';h.fillRect(0,0,S,S)
 const map=canvasTexture(S,S,g=>{
  g.fillStyle='#8d877c';g.fillRect(0,0,S,S)
  for(let i=0;i<9000;i++){g.fillStyle=i%2?'#7b756a55':'#a49d9055';g.fillRect(rng.u()*S,rng.u()*S,1+rng.u()*3,1+rng.u()*2)}
  const bw=S/cols,bh=S/rows
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
   const x=(i+(j%2)*.5)*bw,y=j*bh,lost=rng.u()<.035,l=30+rng.u()*17,hu=9+rng.u()*13,sa=18+rng.u()*17,a=2.4+rng.u()*1.6
   const c=lost?'#6b655c':'hsl('+hu+' '+sa+'% '+l+'%)',r=3+rng.u()*4,e=lost?'#454545':'rgb('+Array(3).fill(150+rng.u()*80|0)+')'
   for(const dx of [0,-S]){
    if(x+dx+bw<0)continue
    g.fillStyle=c;g.beginPath();g.roundRect(x+dx+a,y+a,bw-2*a,bh-2*a,r);g.fill()
    h.fillStyle=e;h.beginPath();h.roundRect(x+dx+a,y+a,bw-2*a,bh-2*a,r);h.fill()
    if(!lost&&rng.u()<.3){const q=rng.u()*bw*.7,s=5+rng.u()*16;g.fillStyle='#5a4a43';h.fillStyle='#6a6a6a';for(const k of [g,h]){k.beginPath();k.ellipse(x+dx+a+q,y+(rng.u()<.5?a+1:bh-a-1),s,s*.45,0,0,7);k.fill()}}
   }
  }
  for(let i=0;i<26000;i++){const v=rng.u();g.fillStyle=v<.5?'#0000001c':'#ffffff16';const x=rng.u()*S,y=rng.u()*S,s=1+rng.u()*2.4;g.fillRect(x,y,s,s);if(v<.35){h.fillStyle=v<.17?'#00000030':'#ffffff24';h.fillRect(x,y,s*1.6,s)}}
 })
 map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=8
 const src=h.getImageData(0,0,S,S).data,out=new Uint8Array(S*S*4)
 for(let y=0;y<S;y++)for(let x=0;x<S;x++){
  const p=(X,Y)=>src[((Y&1023)*S+(X&1023))*4],dx=(p(x+1,y)-p(x-1,y))/70,dy=(p(x,y+1)-p(x,y-1))/70,l=1/Math.sqrt(dx*dx+dy*dy+1),k=((S-1-y)*S+x)*4
  out[k]=127.5-127.5*dx*l;out[k+1]=127.5+127.5*dy*l;out[k+2]=127.5+127.5*l;out[k+3]=255
 }
 const normalMap=new T.DataTexture(out,S,S);normalMap.wrapS=normalMap.wrapT=T.RepeatWrapping;normalMap.magFilter=T.LinearFilter;normalMap.minFilter=T.LinearMipmapLinearFilter;normalMap.generateMipmaps=true;normalMap.anisotropy=4;normalMap.needsUpdate=true
 return {map,normalMap}
}
const GLSL=`varying vec3 wP;
 float rh(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
 float rn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 e=vec2(0,1);
  return mix(mix(mix(rh(i),rh(i+e.yxx),f.x),mix(rh(i+e.xyx),rh(i+e.yyx),f.x),f.y),mix(mix(rh(i+e.xxy),rh(i+e.yxy),f.x),mix(rh(i+e.xyy),rh(i+1.),f.x),f.y),f.z);}
`
function brickMaterial(maps){
 const m=new T.MeshStandardMaterial({...maps,color:0xffffff,roughness:.93,metalness:0,normalScale:new T.Vector2(.9,.9),envMapIntensity:.8})
 // Остатки штукатурки, копоть над окнами, пыль и сырость снизу
 m.onBeforeCompile=s=>{
  s.vertexShader='varying vec3 wP;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n wP=position;')
  s.fragmentShader=GLSL+s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
   float big=rn(wP*.42+7.)*.62+rn(wP*1.3)*.26+rn(wP*4.7)*.12,edge=rn(wP*11.)*.05;
   float plaster=smoothstep(.565,.585,big+edge),rim=smoothstep(.535,.565,big+edge)-plaster;
   vec3 pl=mix(vec3(.50,.47,.41),vec3(.36,.35,.32),rn(wP*2.6+3.))*(.86+.2*rn(wP*23.));
   diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.35*rim),pl,plaster);
   diffuseColor.rgb*=.72+.42*rn(wP*.9+11.);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.07,.062,.055),.62*smoothstep(.62,.86,rn(vec3(wP.x*.8,wP.y*.22+3.,wP.z*.8)))*smoothstep(1.4,2.7,wP.y));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.255,.20),.7*(1.-smoothstep(.0,.5,wP.y+.25*(big-.5))));`)
   .replace('#include <normal_fragment_maps>','vec3 baseN=normal;\n#include <normal_fragment_maps>\n normal=normalize(mix(normal,baseN,plaster*.85));')
 }
 return m
}

// ---------- профиль стены: в каждом столбце — отрезки сплошной кладки по высоте ----------
function profile(w,ends,{du=.24,floors=0,seed=0}={}){
 const L=Math.hypot(w.x2-w.x1,w.y2-w.y1),n=Math.max(1,Math.round(L/du)),tx=(w.x2-w.x1)/L,ty=(w.y2-w.y1)/L,cols=[],open=[]
 if(L>1.75&&w.h>=2.6)for(let k=0,m=Math.max(1,Math.floor(L/2.15));k<m;k++){
  const c=L*(k+.5)/m,r=hash(w.x1*3.1+k*7.7+seed,w.y1*1.7+w.x2),half=.46+.12*r
  for(let f=0;f<(floors||(w.h>4.4?2:1));f++)if(hash(c+f*9.1,w.y1+w.x1)<.86)open.push([c-half,c+half,.96+f*2.9,2.32+f*2.9,f])
 }
 for(let i=0;i<n;i++){
  const u=(i+.5)*L/n,x=w.x1+tx*u,y=w.y1+ty*u
  let top=w.h*(.60+.44*noise(x*.62+3,y*.62+9))+.42*(noise(x*2.3,y*2.3)-.5)+.22*(hash(Math.round(x*4),Math.round(y*4))-.5)
  for(const [free,q] of [[ends[0],u],[ends[1],L-u]])if(free)top=Math.min(top,.75+q*2.1+.5*hash(i,w.x1+w.y2))
  top=Math.max(.72,Math.round(top/(BRICK_H*2))*BRICK_H*2)
  let seg=[[0,top]]
  for(const [a,b,lo,hi] of open)if(u>a&&u<b)seg=seg.flatMap(([p,q])=>hi+.18>q&&lo<q?[[p,lo]]:lo<q?[[p,lo],[hi,q]]:[[p,q]])
  cols.push(seg)
 }
 return {L,n,tx,ty,cols,open,w}
}
const minus=(a,list)=>{let r=[a];for(const [p,q] of list)r=r.flatMap(([s,e])=>q<=s||p>=e?[[s,e]]:[[s,p],[q,e]].filter(([x,y])=>y-x>1e-4));return r}
function wallGeometry(profiles,ends){
 const P=[],N=[],U=[]
 profiles.forEach((f,k)=>{
  if(!f)return
  const {w,L,n,tx,ty,cols}=f,s=tx>1e-6||Math.abs(tx)<1e-6&&ty>0?1:-1,h=TH/2,ext=[ends[k][0]?0:h,ends[k][1]?0:h]
  // (u вдоль стены, v поперёк, y) → сцена
  const X=(u,v)=>w.x1+tx*u-ty*v,Z=(u,v)=>-(w.y1+ty*u+tx*v),along=(u,v)=>s*(tx*(w.x1+tx*u-ty*v)+ty*(w.y1+ty*u+tx*v))/TILE,across=(u,v)=>(-ty*X(u,v)-tx*Z(u,v))/TILE
  const quad=(a,b,c,d,nx,ny,nz,uv)=>{for(const p of [a,b,c,a,c,d]){P.push(X(p[0],p[1]),p[2],Z(p[0],p[1]));N.push(nx,ny,nz);U.push(...uv(p))}}
  const side=p=>[along(p[0],p[1]),p[2]/TILE],flat=p=>[X(p[0],p[1])/TILE,Z(p[0],p[1])/TILE],cap=p=>[across(p[0],p[1]),p[2]/TILE]
  for(let i=0;i<n;i++){
   const a=i?i*L/n:-ext[0],b=i<n-1?(i+1)*L/n:L+ext[1]
   for(const [lo,hi] of cols[i]){
    quad([a,-h,lo],[b,-h,lo],[b,-h,hi],[a,-h,hi],ty,0,tx,side)
    quad([b,h,lo],[a,h,lo],[a,h,hi],[b,h,hi],-ty,0,-tx,side)
    quad([a,-h,hi],[b,-h,hi],[b,h,hi],[a,h,hi],0,1,0,flat)
    if(lo>0)quad([a,h,lo],[b,h,lo],[b,-h,lo],[a,-h,lo],0,-1,0,flat)
    for(const [p,q] of minus([lo,hi],i?cols[i-1]:[]))quad([a,h,p],[a,-h,p],[a,-h,q],[a,h,q],-tx,0,ty,cap)
    for(const [p,q] of minus([lo,hi],i<n-1?cols[i+1]:[]))quad([b,-h,p],[b,h,p],[b,h,q],[b,-h,q],tx,0,-ty,cap)
   }
  }
 })
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));return g
}
const freeEnds=list=>list.map(w=>[[w.x1,w.y1],[w.x2,w.y2]].map(([x,y])=>!list.some(o=>o!==w&&(Math.hypot(o.x1-x,o.y1-y)<.02||Math.hypot(o.x2-x,o.y2-y)<.02))))
const chunk=(w,h,d,c)=>{const p=[];for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])p.push(V(x*(w/2-c),y*(h/2-c),z*d/2),V(x*(w/2-c),y*h/2,z*(d/2-c)),V(x*w/2,y*(h/2-c),z*(d/2-c)));return new ConvexGeometry(p)}

// Дальний квартал за контуром: силуэты, лидару они не видны (дальше 20 м от маршрута)
const FAR=[[-34,-24,-20,-30,9],[-20,-30,-14,-36,7],[-44,-4,-40,12,10],[-40,12,-33,16,8],[-37,24,-24,32,11],[-24,32,-15,30,8],[-6,38,8,40,10],[8,40,12,34,7],[19,36,31,29,12],[31,29,33,20,9],[36,10,41,-3,8],[41,-3,38,-9,10],[33,-20,22,-31,7]].map(([x1,y1,x2,y2,h])=>({x1,y1,x2,y2,h,mat:'brick'}))

export async function buildRuins(scene,world,breathe,groundNormal){
 const root=new T.Group(),rng=makeRng(77),walls=world.walls;scene.add(root)
 // мелкие обломки карты — замкнутые многоугольники, их строим бетонными глыбами
 const small=[];for(let i=0;i<walls.length;i++){const w=walls[i];if(w.mat==='brick'&&w.h<.95){const g=small.at(-1);if(g&&Math.hypot(g.at(-1).x2-w.x1,g.at(-1).y2-w.y1)<1e-6)g.push(w);else small.push([w])}}
 const isSmall=new Set(small.flat()),bricks=walls.map(w=>w.mat==='brick'&&!isSmall.has(w)?w:null),live=bricks.filter(Boolean),fe=freeEnds(live),ends=walls.map(w=>fe[live.indexOf(w)]||[false,false])
 const profiles=walls.map((w,i)=>bricks[i]?profile(w,ends[i]):null)
 await breathe()
 const mat=brickMaterial(brickMaps());await breathe()
 const wall=add(root,wallGeometry(profiles,ends),mat);wall.castShadow=wall.receiveShadow=true
 const farEnds=freeEnds(FAR),far=FAR.map((w,i)=>profile(w,farEnds[i],{du:.5,floors:4,seed:i})),farMesh=add(root,wallGeometry(far,farEnds),mat);farMesh.castShadow=false
 await breathe()
 const concrete=new T.MeshStandardMaterial({color:0x9a958a,roughness:.95,normalMap:groundNormal,normalScale:new T.Vector2(.5,.5)}),wood=material(0x4b4035,0,.95),steel=material(0x4d4c49,.6,.6),rust=material(0x51403a,.45,.85),b=batch()
 const at=(f,u,v)=>[f.w.x1+f.tx*u-f.ty*v,-(f.w.y1+f.ty*u+f.tx*v)]
 for(const f of [...profiles.filter(Boolean),...far]){
  const ry=Math.atan2(f.ty,f.tx),isFar=far.includes(f)
  for(const [a,c,lo,hi,fl] of f.open){
   const mid=(a+c)/2,seg=f.cols[Math.min(f.n-1,Math.floor(mid/f.L*f.n))],[x,z]=at(f,mid,0)
   if(!seg.some(([p,q])=>Math.abs(q-lo)<.01))continue
   if(!isFar)b.box(concrete,x,lo+.03,z,c-a+.26,.07,TH+.16,.014,ry)
   if(seg.some(([p])=>Math.abs(p-hi)<.01)){b.box(concrete,x,hi+.07,z,c-a+.44,.17,TH+.04,.014,ry)
    if(!isFar&&!fl){ // остатки рам
     for(const s of [-1,1]){const [X,Z]=at(f,mid+s*(c-a)/2-s*.04,0);b.box(wood,X,(lo+hi)/2+.02,Z,.06,hi-lo-.06,.09,.008,ry)}
     if(rng.u()<.7)b.box(wood,x,lo+(hi-lo)*(.55+.2*rng.u()),z,c-a-.08,.05,.06,.008,ry)
     if(rng.u()<.5)b.box(wood,x,(lo+hi)/2,z,.05,hi-lo-.08,.05,.008,ry)
    }}
  }
  // арматура и балки перекрытий, торчащие из стен
  if(!isFar&&f.w.h>4&&f.L>2.4)for(let k=0;k<f.L/.9;k++){const u=.4+k*.9,s=rng.u()<.5?-1:1,seg=f.cols[Math.min(f.n-1,Math.floor(u/f.L*f.n))];if(!seg.some(([p,q])=>p<3.05&&q>3.35))continue;const [x,z]=at(f,u,0),[x2,z2]=at(f,u,s*(.35+rng.u()*.8));b.bar(rng.u()<.5?wood:rust,V(x,3.2,z),V(x2,3.16,z2),.055,6)}
 }
 // витрины
 const glass=new T.MeshPhysicalMaterial({color:0x9fb0ae,transparent:true,opacity:.2,roughness:.06,metalness:0,envMapIntensity:2.2,side:T.DoubleSide,depthWrite:false,
  map:canvasTexture(256,512,g=>{g.fillStyle='#fff';g.fillRect(0,0,256,512);g.strokeStyle='#ffffff';g.lineWidth=2;for(let k=0;k<11;k++){g.beginPath();g.moveTo(160,300);let x=160,y=300;const a=rng.u()*7;for(let i=0;i<5;i++){x+=Math.cos(a+rng.n()*.2)*38;y+=Math.sin(a+rng.n()*.2)*46;g.lineTo(x,y)}g.stroke()}})}),panes=[]
 for(const w of walls)if(w.mat==='glass'){
  const L=Math.hypot(w.x2-w.x1,w.y2-w.y1),tx=(w.x2-w.x1)/L,ty=(w.y2-w.y1)/L,ry=Math.atan2(ty,tx),n=3,p=u=>[w.x1+tx*u,-(w.y1+ty*u)]
  const [cx,cz]=p(L/2);b.box(concrete,cx,.13,cz,L,.26,.3,.02,ry);b.box(concrete,cx,w.h+.12,cz,L+.3,.3,.4,.02,ry)
  for(let k=0;k<=n;k++){const [x,z]=p(k*L/n);b.box(steel,x,w.h/2,z,.07,w.h,.09,.01,ry)}
  b.box(steel,cx,2.12,cz,L,.05,.07,.01,ry)
  for(let k=0;k<n;k++){const [x,z]=p((k+.5)*L/n);if(!(k===2&&w.y1===w.y2))panes.push(new T.PlaneGeometry(L/n-.07,1.83).rotateY(ry).translate(x,1.18,z));panes.push(new T.PlaneGeometry(L/n-.07,.6).rotateY(ry).translate(x,2.46,z))}
 }
 if(panes.length){const m=add(root,mergeGeometries(panes),glass);m.renderOrder=2;glass.forceSinglePass=true}
 // глыбы из карты и россыпь кирпича
 for(const g of small){const pts=[],cx=g.reduce((s,w)=>s+w.x1,0)/g.length,cy=g.reduce((s,w)=>s+w.y1,0)/g.length,h=Math.max(.56,g[0].h)
  for(const w of g)for(const [k,y] of [[1.02,0],[.98,h*.7],[.74,h*(.86+.14*rng.u())]])pts.push(V(cx+(w.x1-cx)*k,y,-(cy+(w.y1-cy)*k)))
  const q=new ConvexGeometry(pts),uv=new Float32Array(q.attributes.position.count*2);for(let i=0;i<uv.length/2;i++){uv[i*2]=q.attributes.position.getX(i);uv[i*2+1]=q.attributes.position.getY(i)+q.attributes.position.getZ(i)*.6}q.setAttribute('uv',new T.BufferAttribute(uv,2));b.geo(concrete,q)
  for(let k=0;k<3;k++)b.bar(rust,V(cx+rng.n()*.08,h*.7,-cy+rng.n()*.08),V(cx+rng.n()*.3,h+.12+rng.u()*.3,-cy+rng.n()*.3),.009,5)}
 b.done(root);await breathe()
 const N=900,scatter=new T.InstancedMesh(chunk(.24,.075,.115,.011),new T.MeshStandardMaterial({color:0xffffff,roughness:.95}),N),o=new T.Object3D(),tint=new T.Color();let k=0
 for(let guard=0;k<N&&guard<N*30;guard++){
  const f=profiles[rng.int(walls.length)];if(!f)continue
  const u=rng.u()*f.L,off=(TH/2+.12+Math.abs(rng.n())*.42)*(rng.u()<.5?-1:1),[x,z]=at(f,u,off);let d=9;for(let i=0;i<world.route.length;i+=10)d=Math.min(d,Math.hypot(world.route[i].x-x,world.route[i].y+z))
  if(d<.75||world.clearance(x,-z)<TH/2+.07)continue
  const pile=Math.max(0,.24-(Math.abs(off)-TH/2)*.4)*noise(x*1.1,z*1.1),half=rng.u()<.4
  o.position.set(x,.035+pile*rng.u()*1.5,z);o.rotation.set(rng.n()*.3*(pile>.04?2:.4),rng.u()*6.3,rng.n()*.3*(pile>.04?2:.4));o.scale.set(half?.5:1,1,1);o.updateMatrix();scatter.setMatrixAt(k,o.matrix)
  const v=.8+rng.u()*.5;if(rng.u()<.22)tint.setRGB(.33*v,.31*v,.28*v);else tint.setRGB(.235*v,.145*v,.115*v);scatter.setColorAt(k++,tint)
 }
 const placed=k;scatter.count=k;scatter.castShadow=scatter.receiveShadow=true;root.add(scatter)
 // штабели покрышек
 const tire=new T.LatheGeometry([[.29,-.075],[.33,-.105],[.43,-.112],[.475,-.09],[.488,-.05],[.488,.05],[.475,.09],[.43,.112],[.33,.105],[.29,.075],[.3,0],[.29,-.075]].map(([r,y])=>new T.Vector2(r,y)),30),stack=new T.InstancedMesh(tire,new T.MeshStandardMaterial({color:0x17181a,roughness:.95,side:T.DoubleSide}),10);k=0
 for(const [x,y] of [[11.4,-8.15],[-11.75,7.7]])for(let i=0;i<5;i++){o.position.set(x+rng.n()*.02,.113+i*.222,-y+rng.n()*.02);o.rotation.set(rng.n()*.015,rng.u()*6,rng.n()*.015);o.scale.setScalar(1);o.updateMatrix();stack.setMatrixAt(k++,o.matrix)}
 stack.castShadow=stack.receiveShadow=true;root.add(stack)
 const solid=(i,u,y)=>{const f=profiles[i];if(f){const c=f.cols[Math.min(f.n-1,Math.max(0,Math.floor(u/f.L*f.n)))];for(const [p,q] of c)if(y>=p&&y<=q)return true;return false}return y<walls[i].h}
 return {root,profiles,solid,quality(q){scatter.count=Math.round(placed*[.28,.7,1][q]);farMesh.visible=q>0},far:farMesh}
}

// ---------- объёмная развёртка: лучи по азимуту и наклону, преграды — те же стены, поэтому за предметами честные тени ----------
export function sweep3D(world,solid,o,{h=.485,az=720,rings=42,lo=-24,hi=34,range=20}={}){
 const W=world.walls,pos=[],phase=[],dist=new Float32Array(az*rings),tan=Array.from({length:rings},(_,k)=>Math.tan((lo+(hi-lo)*k/(rings-1))*Math.PI/180)),rng=makeRng(9)
 for(let a=0;a<az;a++){
  const t=o.th+a/az*2*Math.PI,dx=Math.cos(t),dy=Math.sin(t),hits=[]
  for(let i=0;i<W.length;i++){
   const w=W[i],ex=w.x2-w.x1,ey=w.y2-w.y1,den=dx*ey-dy*ex;if(Math.abs(den)<1e-9)continue
   const px=w.x1-o.x,py=w.y1-o.y,d=(px*ey-py*ex)/den,u=(px*dy-py*dx)/den,L=Math.hypot(ex,ey)
   if(d>.05&&d<range+1&&u>=0&&u<=1)hits.push([d,i,u*L,Math.abs(den)/L])
  }
  hits.sort((p,q)=>p[0]-q[0])
  for(let k=0;k<rings;k++){
   const ground=tan[k]<0?-h/tan[k]:1e9;let r=0
   for(const [d,i,u,c] of hits){
    if(d>ground||d>range)break
    const mat=W[i].mat,y=h+d*tan[k];if(mat==='glass'||!solid(i,u,y))continue
    r=mat==='rubber'?-1:Math.max(.1,d-(W[i].h<.95?0:Math.min(.55,(TH/2+.015)/Math.max(c,.25))));break
   }
   if(!r&&ground<range)r=ground
   dist[a*rings+k]=r>0?r:0
   if(r>0){const q=r+rng.n()*.012;pos.push(o.x+dx*q,Math.max(.012,h+q*tan[k]),-(o.y+dy*q));phase.push(a/az)}
  }
 }
 return {pos:new Float32Array(pos),phase:new Float32Array(phase),dist,az,rings,tan,h,o}
}
