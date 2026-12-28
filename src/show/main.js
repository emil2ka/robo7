import * as T from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import './style.css'
import {MODELS,GROUPS} from './models.js'
import {FACTS,WEIGHT} from './facts.js'

const $=s=>document.querySelector(s),one=$('#one'),index=$('#all'),lines=$('#lines'),labelBox=$('#labels'),canvas=$('#world')
const thumbs=import.meta.glob('../../packs/thumbs/*.webp',{eager:true,query:'?url',import:'default'})
const calm=matchMedia('(prefers-reduced-motion:reduce)')

index.innerHTML='<header><div><h1>Военные роботы</h1><p>Нажмите на модель: вес, задача и разбор по деталям</p></div><aside><h2>Для чего они нужны</h2><p>Военный робот заменяет человека там, где опасно. Он ведёт разведку, ищет мины, поддерживает огнём, возит груз и раненых, осматривает дно. Человек управляет им из укрытия и остаётся жив.</p></aside></header>'+GROUPS.map((g,k)=>(k===2?'<div class="rest">':'')+'<section><h2>'+g+'</h2><div>'+MODELS.filter(m=>m.g===k).map(m=>
 '<button data-id="'+m.id+'"><img alt="" src="'+(thumbs['../../packs/thumbs/'+m.id+'.webp']||'')+'"><b>'+m.name+'</b><small>'+(FACTS[m.id][1]||FACTS[m.id][0])+'</small></button>').join('')+'</div></section>').join('')+'</div>'

// ---------- студия ----------
const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'})
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.02
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=false
const scene=new T.Scene(),camera=new T.PerspectiveCamera(26,1,.01,200),V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const room=new RoomEnvironment(),pm=new T.PMREMGenerator(renderer);scene.environment=pm.fromScene(room,.04).texture;scene.environmentIntensity=.95;room.dispose();pm.dispose()
const key=new T.DirectionalLight(0xfff3e2,3.4),rim=new T.DirectionalLight(0xdfe9ff,1.5);key.castShadow=true;key.shadow.mapSize.set(2048,2048);key.shadow.radius=5;scene.add(key,key.target,rim,rim.target)
const floor=new T.Mesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),new T.ShadowMaterial({color:0x20261f,opacity:.3}));floor.receiveShadow=true;scene.add(floor)
const disc=new T.Mesh(new T.PlaneGeometry(2,2).rotateX(-Math.PI/2),new T.MeshBasicMaterial({transparent:true,depthWrite:false,toneMapped:false,map:(()=>{
 const c=document.createElement('canvas');c.width=c.height=1024;const g=c.getContext('2d');g.translate(512,512)
 const fill=g.createRadialGradient(0,0,60,0,0,500);fill.addColorStop(0,'#ffffffb0');fill.addColorStop(1,'#ffffff38');g.fillStyle=fill;g.beginPath();g.arc(0,0,500,0,7);g.fill()
 g.strokeStyle='#26302a';g.globalAlpha=.55;g.lineWidth=3;g.beginPath();g.arc(0,0,500,0,7);g.stroke()
 for(let i=0;i<72;i++){g.fillStyle='#26302a';g.fillRect(-1.5,i%6?-488:-478,3,i%6?10:20);g.rotate(Math.PI/36)}
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;return t})()}));disc.renderOrder=-1;scene.add(disc)

// ---------- модель ----------
const cache=new Map(),tmp=new T.Matrix4()
function points(root){
 root.updateMatrixWorld(true);const out=[]
 root.traverseVisible(o=>{
  if(!o.isMesh)return
  const p=o.geometry.attributes.position,n=o.isInstancedMesh?o.count:1,step=Math.max(1,Math.floor(p.count*n/500))
  for(let j=0;j<n;j++){if(o.isInstancedMesh){o.getMatrixAt(j,tmp);tmp.premultiply(o.matrixWorld)}else tmp.copy(o.matrixWorld)
   for(let i=j%step;i<p.count;i+=step)out.push(V().fromBufferAttribute(p,i).applyMatrix4(tmp))}
 })
 return out
}
// Точка выноски — видимое место детали. Рисуем маску: у каждой детали свой цвет, берём середину видимых пикселей
const mask=new T.WebGLRenderTarget(900,600),pixels=new Uint8Array(900*600*4),eye=new T.PerspectiveCamera(26,1.5),stage=new T.Scene(),ray=new T.Raycaster()
function locate(m,parts,view,from){
 const paint=id=>new T.MeshBasicMaterial({color:new T.Color(id*8/255,0,0),side:T.DoubleSide,toneMapped:false}),flat=[0,...parts].map((_,i)=>paint(i)),white=new T.MeshBasicMaterial({side:T.DoubleSide,toneMapped:false}),old=[],p=V()
 m.root.traverse(o=>{
  if(!o.isMesh)return
  old.push([o,o.material]);let id=0;for(let q=o;q&&!id;q=q.parent)id=parts.findIndex(l=>l[0]===q)+1
  const sided=parts.map((l,i)=>[l[0],i+1]).filter(([n])=>Array.isArray(n)&&n[0]===o)
  if(sided.length){for(let i=0;i<o.count;i++){o.getMatrixAt(i,tmp);p.setFromMatrixPosition(tmp);o.setColorAt(i,new T.Color((sided.find(([n])=>p.x*n[1]>0)?.[1]||0)*8/255,0,0))}o.material=white}
  else o.material=flat[id]
 })
 const d=view.size*2.4;eye.position.copy(forward(from.az,from.el)).multiplyScalar(d).add(view.center);eye.lookAt(view.center);eye.near=d*.05;eye.far=d*4;eye.updateProjectionMatrix();eye.updateMatrixWorld()
 stage.add(m.root);const tone=renderer.toneMapping,shade=renderer.shadowMap.needsUpdate;renderer.toneMapping=T.NoToneMapping;renderer.setRenderTarget(mask);renderer.setClearColor(0,1);renderer.clear();renderer.render(stage,eye)
 renderer.readRenderTargetPixels(mask,0,0,900,600,pixels);renderer.setRenderTarget(null);renderer.setClearColor(0,0);renderer.toneMapping=tone;renderer.shadowMap.needsUpdate=shade;m.root.removeFromParent()
 for(const [o,mat] of old){o.material=mat;if(o.isInstancedMesh&&o.instanceColor){o.instanceColor=null}}
 for(const x of [...flat,white])x.dispose()
 const seen=parts.map(()=>[]);for(let i=0;i<540000;i++){const id=Math.round(pixels[i*4]/8);if(id)seen[id-1].push(i)}
 m.root.updateMatrixWorld(true)
 const used=[]
 return parts.map(([n,title,text],k)=>{
  let x,y;const list=seen[k],o=Array.isArray(n)?n[0]:n,mid=new T.Box3().setFromObject(o),at=mid.isEmpty()?o.getWorldPosition(V()):mid.getCenter(V())
  if(list.length){
   let sx=0,sy=0;for(const i of list){sx+=i%900;sy+=Math.floor(i/900)}sx/=list.length;sy/=list.length
   let best=1e9;for(const i of list){const a=i%900,b=Math.floor(i/900),q=(a-sx)**2+(b-sy)**2+(used.some(u=>Math.hypot(u[0]-a,u[1]-b)<30)?1e6:0);if(q<best){best=q;x=a;y=b}}
   used.push([x,y]);x=(x+.5)/450-1;y=(y+.5)/300-1
  }else{p.copy(at).project(eye);x=p.x;y=p.y}
  ray.setFromCamera(new T.Vector2(x,y),eye);const hit=ray.intersectObject(m.root,true).find(h=>h.object.visible);if(hit)at.copy(hit.point)
  return {at,title,text,x,y,hidden:!list.length&&!mid.isEmpty()}
 }).filter(l=>!l.hidden).sort((a,b)=>a.x-b.x).map((l,i,all)=>({...l,side:i<Math.ceil(all.length/2)?0:1})).sort((a,b)=>a.side-b.side||b.y-a.y)
}
async function load(item){
 if(cache.has(item.id))return cache.get(item.id)
 const job=(async()=>{
  const m=await item.make(renderer)
  m.update?.(0,0)
  const views=[0,1].map(k=>{m.explode(k);const p=points(m.root),box=new T.Box3().setFromPoints(p);return {points:p,box,center:box.getCenter(V()),size:box.getSize(V()).length()}})
  m.parts=locate(m,item.parts(m.nodes),views[1],look(item));m.view=views;m.explode(0);return m
 })()
 cache.set(item.id,job);return job
}

// ---------- камера ----------
const W=()=>one.clientWidth||innerWidth,H=()=>one.clientHeight||innerHeight,narrow=()=>W()<=760
let now=-1,model=null,f=0,goal=0,az=35,el=16,zoom=1,anim=0,ticket=0
const pose={center:V(),d:5,x:0,y:0}
function rect(k){
 const w=W(),h=H(),m=Math.min(52,Math.max(16,w*.03)),bar=$('#one header').getBoundingClientRect().bottom,info=$('#info')
 if(narrow())return !bar?{l:w*.03,r:w*.97,t:h*.05,b:h*.93}:k?{l:.05*w,r:.95*w,t:bar+14,b:h*.5}:{l:.05*w,r:.95*w,t:h*.03,b:h-info.offsetHeight-14}
 return k?{l:m+column()+26,r:w-m-column()-26,t:bar+18,b:h-96}:{l:info.offsetWidth+36,r:w-m,t:h*.07,b:h-104}
}
const column=()=>Math.min(330,Math.max(180,W()*.215))
function forward(A=az,E=el){const a=A*Math.PI/180,b=E*Math.PI/180;return V(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b))}
const look=item=>({az:item.az??35,el:item.el??16})
// Подбираем расстояние и сдвиг кадра так, чтобы модель целиком заняла свободное место
function fit(k){
 const v=model.view[k],r=rect(k),w=W(),h=H(),z=forward(),x=V(0,1,0).cross(z).normalize(),y=z.clone().cross(x),tan=Math.tan(camera.fov*Math.PI/360)
 let d=v.size*2,cx=0,cy=0;const q=V(),list=v.points.map(p=>{q.copy(p).sub(v.center);return [q.dot(x),q.dot(y),q.dot(z)]}),at=([a,c,e])=>{const s=h/2/tan/Math.max(.01,d-e);return [a*s,c*s]}
 for(let i=0;i<14;i++){
  let l=1e9,R=-1e9,b=1e9,t=-1e9
  for(const p of list){const [X,Y]=at(p);if(X<l)l=X;if(X>R)R=X;if(Y<b)b=Y;if(Y>t)t=Y}
  cx=(l+R)/2;cy=(b+t)/2;d*=Math.max((R-l)/(r.r-r.l),(t-b)/(r.b-r.t))
 }
 return {center:v.center,d,x:(r.l+r.r)/2-w/2-cx,y:h/2-(r.t+r.b)/2-cy}
}
function aim(){
 const w=W(),h=H(),d=pose.d*zoom;camera.aspect=w/h
 camera.position.copy(forward()).multiplyScalar(d).add(pose.center);camera.lookAt(pose.center)
 camera.near=d*.05;camera.far=d*8;camera.setViewOffset(w,h,-pose.x,pose.y,w,h);camera.updateMatrixWorld()
}
function light(){
 const v=model.view[1],s=v.size,c=v.center
 key.target.position.copy(c);key.position.copy(c).add(V(.55,1.25,.75).multiplyScalar(s));rim.target.position.copy(c);rim.position.copy(c).add(V(-1,.7,-1).multiplyScalar(s))
 Object.assign(key.shadow.camera,{left:-s*.75,right:s*.75,top:s*.75,bottom:-s*.75,near:s*.2,far:s*3.2});key.shadow.camera.updateProjectionMatrix();key.shadow.normalBias=s*.0012;key.shadow.bias=-.0002
 floor.scale.setScalar(s*8);floor.position.set(c.x,0,c.z)
}
function draw(){
 if(!model)return
 const low=T.MathUtils.lerp(model.view[0].box.min.y,model.view[1].box.min.y,f),fly=MODELS[now].g===1&&!/kat|par/.test(MODELS[now].id)||MODELS[now].g===2
 floor.position.y=low-(fly?model.view[0].size*.14:.001)
 const a=model.view[0],b=model.view[1],r=v=>Math.hypot(v.box.max.x-v.box.min.x,v.box.max.z-v.box.min.z)*.5
 disc.scale.setScalar(T.MathUtils.lerp(r(a),r(b),f)*1.04);disc.position.lerpVectors(a.center,b.center,f).setY(floor.position.y-model.view[0].size*.0005)
 aim();renderer.render(scene,camera)
}

// ---------- подписи ----------
function layout(){
 if(!model||goal!==1||f<1){labelBox.replaceChildren();lines.replaceChildren();return}
 const w=W(),h=H(),list=model.parts
 if(labelBox.children.length!==list.length)labelBox.replaceChildren(...list.map((l,i)=>{const e=document.createElement('div'),b=document.createElement('b'),s=document.createElement('span');b.textContent=l.title;b.dataset.n=i+1;s.textContent=l.text;e.append(b,s);return e}))
 const items=list.map((l,i)=>{const p=l.at.clone().project(camera);return {e:labelBox.children[i],n:i+1,x:(p.x+1)*w/2,y:(1-p.y)*h/2}}),svg=[]
 if(narrow())for(const i of items){i.e.className='';i.e.style.cssText='';svg.push('<circle cx="'+i.x+'" cy="'+i.y+'" r="11"/><text x="'+i.x+'" y="'+i.y+'">'+i.n+'</text>')}
 else{
  const r=rect(1),col=column(),m=r.l-col-26,byX=[...items].sort((a,b)=>a.x-b.x),half=Math.ceil(items.length/2)
  labelBox.style.setProperty('--w',col+'px')
  ;[byX.slice(0,half),byX.slice(half)].forEach((side,k)=>{
   side.sort((a,b)=>a.y-b.y);let y=r.t
   for(const i of side){i.e.className=k?'r':'l';i.e.style.left=(k?w-m-col:m)+'px';i.h=i.e.offsetHeight+12;i.ty=Math.max(i.y,y+i.h/2);y=i.ty+i.h/2}
   y=r.b+8;for(const i of [...side].reverse()){i.ty=Math.min(i.ty,y-i.h/2);y=i.ty-i.h/2}
   for(const i of side){i.e.style.top=i.ty+'px';const x=k?w-m-col:m+col,x2=k?x-18:x+18
    svg.push('<polyline points="'+x+','+i.ty+' '+x2+','+i.ty+' '+i.x+','+i.y+'"/><circle cx="'+i.x+'" cy="'+i.y+'" r="12"/><text x="'+i.x+'" y="'+i.y+'">'+i.n+'</text>')}
  })
 }
 lines.innerHTML=svg.join('')
}

// ---------- показ ----------
function paint(){draw();layout()}
function go(to,instant){
 goal=to;one.classList.toggle('open',!!to);$('#split').textContent=narrow()?(to?'Собрать':'Разобрать'):to?'Собрать обратно':'Разобрать на детали';cancelAnimationFrame(anim)
 const from={center:pose.center.clone(),d:pose.d*zoom,x:pose.x,y:pose.y,f},end=fit(to),t0=performance.now();zoom=1
 const step=t=>{
  const u=instant||calm.matches?1:Math.min(1,(t-t0)/1100),e=u*u*u*(u*(u*6-15)+10)
  f=from.f+(to-from.f)*e;model.explode(f);model.root.updateMatrixWorld(true)
  pose.center.lerpVectors(from.center,end.center,e);pose.d=Math.exp(Math.log(from.d)+(Math.log(end.d)-Math.log(from.d))*e);pose.x=from.x+(end.x-from.x)*e;pose.y=from.y+(end.y-from.y)*e
  renderer.shadowMap.needsUpdate=true
  if(u<1){one.classList.add('moving');draw();anim=requestAnimationFrame(step)}else{f=to;paint();one.classList.remove('moving')}
 }
 step(t0)
}
function card(item){
 const [from,weight,task,...rest]=FACTS[item.id],kind=WEIGHT[item.id]||(weight?.startsWith('≈')?'Вес (оценка)':'Вес'),row=([v,l],c='')=>'<div class="'+c+'"><dt>'+l+'</dt><dd>'+v+'</dd></div>'
 $('#info small').textContent=from;$('#info h1').textContent=item.name;$('#info p').textContent=task
 $('#info dl').innerHTML=row([weight||'нет точных данных',kind],weight?'big':'none')+rest.map(r=>row(r)).join('')
 $('#one header b').textContent=item.name;$('#one header span').textContent=weight?kind+' '+weight:item.use
}
async function open(i,to=0){
 const item=MODELS[i],id=++ticket;now=i
 index.hidden=true;one.hidden=false;one.classList.add('moving')
 card(item);$('#count').textContent=(i+1)+' из '+MODELS.length
 document.title=item.name;await new Promise(r=>setTimeout(r,20))
 const m=await load(item);if(id!==ticket)return
 if(model)scene.remove(model.root);model=m;scene.add(m.root)
 f=to;m.explode(to);({az,el}=look(item));zoom=1;labelBox.replaceChildren();resize();light();go(to,true)
 setTimeout(()=>{if(id===ticket)load(MODELS[(i+1)%MODELS.length])},500)
}
function home(){ticket++;cancelAnimationFrame(anim);one.hidden=true;index.hidden=false;document.title='Военные роботы: устройство'
 if(now>=0)index.querySelector('[data-id="'+MODELS[now].id+'"]')?.focus({preventScroll:false})}
function resize(){renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(W(),H(),false)}
function route(){const i=MODELS.findIndex(m=>m.id===location.hash.slice(1));if(i<0)home();else open(i,wanted);wanted=0}
let wanted=0
const jump=(d,to=0)=>{const i=now+d;if(one.hidden){location.hash=MODELS[0].id;return}if(i<0||i>=MODELS.length){location.hash='';return}wanted=to;location.hash=MODELS[i].id}
const step=d=>{if(one.hidden)return d>0&&jump(1);if(d>0)goal?jump(1):go(1);else goal?go(0):jump(-1,1)}

addEventListener('hashchange',route)
addEventListener('resize',()=>{if(one.hidden||!model)return;resize();go(goal,true)})
index.onclick=e=>{const b=e.target.closest('button');if(b)location.hash=b.dataset.id}
$('#home').onclick=()=>location.hash='';$('#split').onclick=()=>model&&go(+!goal);$('#prev').onclick=()=>jump(-1);$('#next').onclick=()=>jump(1)
addEventListener('keydown',e=>{
 if(e.ctrlKey||e.metaKey||e.altKey)return
 const k=e.code,run=fn=>{e.preventDefault();fn()}
 if(k==='KeyF')run(()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen())
 else if(k==='PageDown')run(()=>step(1));else if(k==='PageUp')run(()=>step(-1))   // кликер
 else if(one.hidden)return
 else if(k==='Space')run(()=>e.repeat||model&&go(+!goal))
 else if(k==='ArrowRight')run(()=>jump(1));else if(k==='ArrowLeft')run(()=>jump(-1));else if(k==='Escape')run(()=>location.hash='')
})
const fingers=new Map();let pinch=0
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);fingers.set(e.pointerId,e)}
canvas.onpointerup=canvas.onpointercancel=e=>{fingers.delete(e.pointerId);pinch=0}
canvas.onpointermove=e=>{
 const p=fingers.get(e.pointerId);if(!p||!model)return
 if(fingers.size===2){fingers.set(e.pointerId,e);const [a,b]=[...fingers.values()],d=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);if(pinch)zoom=T.MathUtils.clamp(zoom*pinch/d,.35,1.6);pinch=d}
 else{az-=(e.clientX-p.clientX)*.35;el=T.MathUtils.clamp(el+(e.clientY-p.clientY)*.3,-8,85);fingers.set(e.pointerId,e)}
 paint()
}
canvas.addEventListener('wheel',e=>{e.preventDefault();if(!model)return;zoom=T.MathUtils.clamp(zoom*Math.exp(e.deltaY*.0012),.35,1.6);paint()},{passive:false})
// Картинки первого экрана: tools/thumbs.mjs
async function thumb(item){
 const m=await load(item);model=m;now=MODELS.indexOf(item);scene.add(m.root);disc.visible=false;f=0;({az,el}=look(item));zoom=1;light();const w=W(),h=H()
 one.hidden=false;renderer.setPixelRatio(1);renderer.setSize(W(),H(),false);const p=fit(0);p.d*=1.02;Object.assign(pose,p);renderer.shadowMap.needsUpdate=true;draw()
 const url=canvas.toDataURL('image/webp',.86);scene.remove(m.root);disc.visible=true;model=null;return url
}
window.__show={thumb,MODELS,open,go,load,get model(){return model},get info(){return renderer.info.render},scene,renderer,camera}
document.fonts.ready.then(()=>{if(!one.hidden&&model)go(goal,true)})
route()
