import * as T from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
const q=new URLSearchParams(location.search),file=q.get('file'),fn=q.get('fn'),W=1600,H=1000
const r=new T.WebGLRenderer({canvas:document.querySelector('#c'),antialias:true,preserveDrawingBuffer:true});r.setSize(W,H);r.shadowMap.enabled=true;r.toneMapping=T.ACESFilmicToneMapping;r.toneMappingExposure=1.15;r.info.autoReset=false
const scene=new T.Scene();scene.background=new T.Color(0x9a9b98);const pm=new T.PMREMGenerator(r);scene.environment=pm.fromScene(new RoomEnvironment(),.04).texture;scene.environmentIntensity=.55
const sun=new T.DirectionalLight(0xfff0dd,3.2);sun.position.set(4,7,5);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.01;scene.add(sun)
const floor=new T.Mesh(new T.PlaneGeometry(200,200),new T.MeshStandardMaterial({color:0x77756f,roughness:.95}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor)
const mod=await import(/* @vite-ignore */'/'+file);const m=mod[fn](),root=m.root||m;scene.add(root)
m.update?.(+(q.get('dist')||0),1);m.explode?.(+(q.get('explode')||0));root.updateMatrixWorld(true)
const box=new T.Box3().setFromObject(root),size=box.getSize(new T.Vector3()),c=box.getCenter(new T.Vector3()),R=size.length()/2
Object.assign(sun.shadow.camera,{left:-R*1.6,right:R*1.6,top:R*1.6,bottom:-R*1.6,far:R*8+20});sun.position.copy(c).add(new T.Vector3(.5,.95,.6).multiplyScalar(R*3));sun.target.position.copy(c);scene.add(sun.target);sun.shadow.camera.updateProjectionMatrix()
floor.visible=q.get('air')!=='1';if(box.min.y<-.02&&floor.visible)console.warn('НИЖЕ ЗЕМЛИ '+box.min.y.toFixed(3))
const cam=new T.PerspectiveCamera(26,W/H,.01,400)
const views={front34:[35,18,1],side:[90,4,1],top:[90,86,1],rear34:[215,22,1],gear:[70,6,.42],detail:[25,24,.42]}
window.shot=name=>{const [az,el,k]=views[name],a=az*Math.PI/180,b=el*Math.PI/180,d=R*k/Math.tan(13*Math.PI/180)*1.02
 const t=c.clone();if(name==='gear')t.set(c.x+size.x*.4,box.min.y+size.y*.22,c.z+size.z*.24);if(name==='detail')t.y=box.min.y+size.y*.72
 cam.position.set(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)).multiplyScalar(d).add(t);cam.lookAt(t);cam.near=d*.02;cam.far=d*20;cam.updateProjectionMatrix();r.info.reset();r.render(scene,cam);return {calls:r.info.render.calls,triangles:r.info.render.triangles}}
const names=[];let anon=0;root.traverse(o=>{if(o.name)names.push(o.name);else if(o.isMesh)anon++})
window.info={size:size.toArray().map(v=>+v.toFixed(3)),min:box.min.toArray().map(v=>+v.toFixed(3)),names:[...new Set(names)],anon,labels:m.labels?.length??0,explode:!!m.explode,keys:Object.keys(m)}
window.ok=true
