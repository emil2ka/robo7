import {compose,between,wrap,makeRng} from '../algo/ruins.js'
import {scan} from '../algo/lidar.js'
import {makeDrive,wheelPath} from '../algo/odometry.js'
import {createPoseGraph,matchScans,scanSignature,compareSignatures} from '../algo/loop.js'
// Живой SLAM для «Полигона»: ученик ведёт робота куда хочет, узлы, сканы и узнавание — те же функции, что в loop.js
export const FAR=12
export function liveSlam(world,start,{seed=1,diff=.4,slip=1.5}={}){
 const cap=900,rng=makeRng(seed),eye=makeRng(seed+31),est=new Float64Array(cap*3),odom=new Float64Array(cap*3),truth=new Float64Array(cap*3),scans=[],sig=[],edges=[]
 const drive=makeDrive({diffPct:diff,slipPct:slip,rng,pose:start}),get=(a,i)=>({x:a[i*3],y:a[i*3+1],th:a[i*3+2]}),put=(a,i,p)=>{a[i*3]=p.x;a[i*3+1]=p.y;a[i*3+2]=p.th}
 let pose={...start},graph=null,left=0
 const st={n:0,est,odom,truth,scans,edges,path:0,loops:0,version:0,match:null,get pose(){return pose},
  get guess(){return st.n?compose(get(est,st.n-1),between(get(odom,st.n-1),drive.pose)):{...pose}},
  get err(){const g=st.guess;return Math.hypot(g.x-pose.x,g.y-pose.y)},get busy(){return left>0},
  move(p){
   drive.move(...wheelPath(pose,p));st.path+=Math.hypot(p.x-pose.x,p.y-pose.y);pose={...p}
   const last=get(truth,st.n-1);if(st.n<cap&&(Math.hypot(p.x-last.x,p.y-last.y)>.8||Math.abs(wrap(p.th-last.th))>.7))node()
  },
  // Сличить свежий скан со старыми. Истинная поза не используется.
  recognize(){
   if(left||st.n<FAR+2)return null
   node();const i=st.n-1;let b=null
   for(let j=0;j<=i-FAR;j++){const c=compareSignatures(sig[j],sig[i]);if(!b||c.d<b.d)b={...c,j}}
   const m=matchScans(scans[b.j],scans[i],{x:0,y:0,th:b.th}),ok=m.inliers>=.7&&Math.hypot(m.x,m.y)<1.5
   st.match={i,j:b.j,ok,inliers:m.inliers};if(!ok)return st.match
   edges.push({i:b.j,j:i,x:m.x,y:m.y,th:m.th,st:.03,sr:.01,kind:'loop'});st.loops++
   graph=createPoseGraph(est.subarray(0,3*st.n),edges);left=26;return st.match
  },
  tick(){if(!left)return false;graph.iterate(left>5?.25:1);left--;st.version++;return true},
  cloud(out,from=0){let o=0;for(let i=from;i<st.n;i++){const c=Math.cos(est[i*3+2]),s=Math.sin(est[i*3+2]),q=scans[i];for(let k=i%3;k<360&&o<out.length-1;k+=3)if(q.r[k]){out[o++]=est[i*3]+c*q.px[k]-s*q.py[k];out[o++]=est[i*3+1]+s*q.px[k]+c*q.py[k]}}return o/2}
 }
 function node(){
  const i=st.n;if(i>=cap)return
  const g=i?compose(get(est,i-1),between(get(odom,i-1),drive.pose)):pose
  if(i)edges.push({i:i-1,j:i,...between(get(odom,i-1),drive.pose),st:.03,sr:.02,kind:'odom'})
  put(est,i,g);put(odom,i,drive.pose);put(truth,i,pose);const q=scan(world,pose,eye);scans.push(q);sig.push(scanSignature(q));st.n++;st.version++
 }
 node();return st
}

// ---------- 2D-карта ----------
const W=704,H=561
// Облако точек лежит на своём холсте и перерисовывается, только когда изменилось
export function cloudLayer(b={x0:-16,y0:-13,x1:16,y1:12.5}){
 const cv=document.createElement('canvas');cv.width=W;cv.height=H;const g=cv.getContext('2d'),img=g.createImageData(W,H),px=img.data;let key=null
 return {cv,draw(k,fill,color){
  if(k===key)return cv
  key=k;px.fill(0);const [r,gg,bb]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16))
  fill((x,y)=>{const u=(x-b.x0)/(b.x1-b.x0)*W|0,v=(b.y1-y)/(b.y1-b.y0)*H|0;if(u<0||v<0||u>=W-1||v>=H-1)return
   for(let j=0;j<2;j++)for(let i=0;i<2;i++){const o=((v+j)*W+u+i)*4;px[o]=r;px[o+1]=gg;px[o+2]=bb;px[o+3]=Math.min(255,px[o+3]+95)}})
  g.putImageData(img,0,0);return cv}}
}
// Вид: карта целиком или кусок вокруг точки
export function mapView(g,w,h,o={}){
 const b=o.b||{x0:-16,y0:-13,x1:16,y1:12.5},pad=o.pad??8,top=o.top??0,bot=o.bot??0,s=o.span?Math.min(w,h-top-bot)/o.span:Math.min((w-2*pad)/(b.x1-b.x0),(h-top-bot-2*pad)/(b.y1-b.y0))
 const cx=o.c?o.c[0]:(b.x0+b.x1)/2,cy=o.c?o.c[1]:(b.y0+b.y1)/2,X=x=>w/2+(x-cx)*s,Y=y=>top+(h-top-bot)/2-(y-cy)*s
 return {X,Y,s,layer(cv){g.imageSmoothingEnabled=true;g.drawImage(cv,X(-16),Y(12.5),32*s,25.5*s)},
  path(get,n,color,lw=2,dash=null,from=0){if(n-from<2)return;g.strokeStyle=color;g.lineWidth=lw;g.setLineDash(dash||[]);g.beginPath();for(let i=from;i<n;i++){const p=get(i);i>from?g.lineTo(X(p[0]),Y(p[1])):g.moveTo(X(p[0]),Y(p[1]))}g.stroke();g.setLineDash([])},
  walls(list,color,lw=2,dash=null){g.strokeStyle=color;g.lineWidth=lw;g.setLineDash(dash||[]);g.beginPath();for(const q of list){g.moveTo(X(q.x1),Y(q.y1));g.lineTo(X(q.x2),Y(q.y2))}g.stroke();g.setLineDash([])},
  dot(x,y,r,color,fill=true,lw=1.5){g.beginPath();g.arc(X(x),Y(y),r,0,7);if(fill){g.fillStyle=color;g.fill()}else{g.strokeStyle=color;g.lineWidth=lw;g.stroke()}},
  bot(p,color,r=8,fill=true){g.save();g.translate(X(p.x),Y(p.y));g.rotate(-p.th);g.beginPath();g.moveTo(r*1.35,0);g.lineTo(-r*.9,r*.85);g.lineTo(-r*.5,0);g.lineTo(-r*.9,-r*.85);g.closePath();if(fill){g.fillStyle=color;g.fill()}else{g.strokeStyle=color;g.lineWidth=2;g.stroke()}g.restore()},
  ellipse(x,y,a,b,t,color,lw=1.5,fill=null){g.beginPath();g.ellipse(X(x),Y(y),Math.max(.5,a*s),Math.max(.5,b*s),-t,0,7);if(fill){g.fillStyle=fill;g.fill()}g.strokeStyle=color;g.lineWidth=lw;g.stroke()}}
}
export const ru=(v,d=1)=>v.toFixed(d).replace('.',',')
// Крупная подпись с подложкой, чтобы читалась поверх точек
export function tag(g,pal,x,y,text,{size=13,color=pal.fg,align='left',bold=false,bg=true}={}){
 const z=Math.round(size*(pal.k>1?1.24:1.12));g.font=(bold?'600 ':'')+z+'px "IBM Plex Mono",monospace';g.textAlign=align;g.textBaseline='middle'
 const w=g.measureText(text).width,x0=align==='right'?x-w:align==='center'?x-w/2:x
 if(bg){g.globalAlpha=.86;g.fillStyle=pal.bg;g.fillRect(x0-5,y-z*.72,w+10,z*1.44);g.globalAlpha=1}
 g.fillStyle=color;g.fillText(text,x,y);g.textAlign='left';g.textBaseline='alphabetic';return w
}
