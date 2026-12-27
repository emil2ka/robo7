import * as T from 'three'
// Камера: поза = {at:[x,y,z]|Vector3|Object3D|()=>Vector3, az, el (градусы), d, fov, x, y (сдвиг кадра), m:{…} — поправки для телефона, p:{…} — для показа на проекторе}
const R=Math.PI/180,ease=u=>u<0?0:u>1?1:u*u*u*(u*(u*6-15)+10)
export function makeRig(camera,{floor=null,min=.02}={}){
 const cur={at:new T.Vector3(),az:0,el:12,d:4,fov:35,x:.08,y:.03},from={...cur,at:new T.Vector3()},tmp=new T.Vector3()
 let goal=null,age=0,dur=1.2,oa=0,oe=0,oz=1,arc=0,shake=0
 const point=at=>typeof at==='function'?tmp.copy(at()):at?.isObject3D?at.getWorldPosition(tmp):Array.isArray(at)?tmp.fromArray(at):tmp.copy(at)
 function read(narrow){
  const p={fov:35,az:0,el:12,x:.08,y:.03,d:4,...goal}
  if(narrow)Object.assign(p,{d:p.d*1.5,x:0,y:.15},goal.m)
  else if(goal.p&&document.body.classList.contains('project'))Object.assign(p,goal.p)
  return p
 }
 const api={
  go(p,time=1.3){Object.assign(from,cur,{at:cur.at.clone()});goal=p;age=0;dur=time;oa=oe=0;oz=1
   return api},
  snap(p){goal=p;age=dur=1;oa=oe=0;oz=1;return api},
  orbit(x,y){oa+=x/R;oe=T.MathUtils.clamp(oe+y/R,-60,60)},
  zoom(k){oz=T.MathUtils.clamp(oz*k,.45,1.9)},
  kick(v=.02){shake=Math.max(shake,v)},
  get pose(){return cur},get goal(){return goal},
  update(dt,t=0){
   if(!goal)return cur.d
   const narrow=innerWidth<innerHeight,p=read(narrow);age+=dt
   const u=dur>0?ease(age/dur):1,k=(a,b)=>a+(b-a)*u
   point(p.at);cur.at.lerpVectors(from.at,tmp,u)
   let da=((p.az-from.az+540)%360+360)%360-180
   cur.az=from.az+da*u;cur.el=k(from.el,p.el);cur.d=Math.exp(k(Math.log(from.d),Math.log(p.d)))
   cur.fov=k(from.fov,p.fov);cur.x=k(from.x,p.x);cur.y=k(from.y,p.y)
   const az=(cur.az+oa+(p.sway?p.sway*Math.sin(t*.23):0))*R,el=T.MathUtils.clamp(cur.el+oe,-12,88)*R,d=cur.d*oz
   camera.position.set(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el)).multiplyScalar(d).add(cur.at)
   if(floor){const y=floor(camera.position.x,camera.position.z)+Math.max(.12,d*.04);if(camera.position.y<y)camera.position.y=y}
   if(shake>1e-4){camera.position.x+=Math.sin(t*91)*shake;camera.position.y+=Math.sin(t*77+1)*shake;shake*=Math.exp(-dt*7)}
   camera.lookAt(cur.at);camera.fov=cur.fov;camera.aspect=innerWidth/innerHeight
   camera.near=Math.max(min,d*.02);camera.far=Math.max(220,d*40)
   camera.setViewOffset(innerWidth,innerHeight,-innerWidth*cur.x,innerHeight*cur.y,innerWidth,innerHeight)
   camera.updateProjectionMatrix();camera.updateMatrixWorld()
   return d
  }}
 return api
}
