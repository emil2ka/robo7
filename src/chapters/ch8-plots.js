import {wrap} from '../algo/ruins.js'
import {ECHO} from '../algo/lidar.js'
import {MM_PER_TICK,TICKS} from '../algo/odometry.js'
import {cloudLayer,mapView,tag,ru} from './ch8-slam.js'
// Карты и приборы главы 8. S — состояние мира (ch8-world.js), здесь только рисование.
const DEG=180/Math.PI,WIDE={x0:-17,y0:-14.5,x1:17,y1:14}
export function makePlots(S,world){
 const layer=cloudLayer(),pathBuf=new Float32Array(600)
 const points=(g,m,key,n,pal)=>m.layer(layer.draw(key+'|'+pal.b,put=>{const xy=S.xy;for(let i=0;i<n;i++)put(xy[i*2],xy[i*2+1])},pal.b))
 const trail=(m,a,n,c,lw,dash)=>m.path(i=>[a[i*3],a[i*3+1]],n,c,lw,dash)
 const big=(g,pal,x,y,label,val,color)=>{
  const width=g.canvas.width/g.getTransform().a,small=width<245
  const size=small?Math.max(12,Math.min(17,Math.floor((width-x-4)/(.61*String(val).length)))):width<355?20:24
  tag(g,pal,x,y,label,{size:12,color:pal.dim,bg:!small});tag(g,pal,x,y+(small?21:26),val,{size,bold:true,color:color||pal.fg,bg:!small})
 }
 function key(g,pal,x,y,t,c,dash){g.strokeStyle=c;g.lineWidth=2.5;g.setLineDash(dash?[6,5]:[]);g.beginPath();g.moveTo(x,y);g.lineTo(x+22,y);g.stroke();g.setLineDash([]);tag(g,pal,x+28,y,t,{size:12,color:pal.dim,bg:false})}
 const line=(g,m,x1,y1,x2,y2)=>{g.beginPath();g.moveTo(m.X(x1),m.Y(y1));g.lineTo(m.X(x2),m.Y(y2));g.stroke()}
 const api={
  intro(g,w,h,pal){
   const m=mapView(g,w,h,{top:4,bot:4,b:{x0:-16,y0:-20,x1:16,y1:12.5}}),I=S.intro
   if(S.id==='ch8-start'&&!S.ph){tag(g,pal,w/2,h*.4,'?',{size:70,bold:true,color:pal.dim,align:'center',bg:false});tag(g,pal,w/2,h*.72,'карты нет',{size:14,color:pal.dim,align:'center',bg:false});tag(g,pal,w/2,h*.72+20*pal.k,'места не знаю',{size:14,color:pal.dim,align:'center',bg:false});return}
   points(g,m,'intro'+S.cloudV,S.cloudN,pal);trail(m,I.est,I.n,pal.b,2*pal.k)
   if(S.id==='ch8-slam'||S.ph>1){const p=I.guess;m.bot(p,pal.b,9*pal.k);if(S.id==='ch8-start')tag(g,pal,m.X(p.x)+16,m.Y(p.y)+18,'я здесь',{size:14,bold:true,color:pal.b})}
  },
  lidar(g,w,h,pal){
   const l=S.LS[S.ph],m=mapView(g,w,h,{c:[l.p.x+Math.cos(l.a)*l.wall*.42,l.p.y+Math.sin(l.a)*l.wall*.42],span:l.wall*1.35+2.6,bot:66}),n=Math.min(360,Math.floor(S.pt*200)),c=Math.cos(l.p.th),q=Math.sin(l.p.th)
   for(let i=0;i<n;i++)if(l.sc.r[i]){const x=l.p.x+c*l.sc.px[i]-q*l.sc.py[i],y=l.p.y+q*l.sc.px[i]+c*l.sc.py[i];m.dot(x,y,(l.sc.status[i]===ECHO.smoke?3:1.8)*pal.k,l.sc.status[i]===ECHO.smoke?pal.warn:pal.b)}
   m.bot(l.p,pal.b,9*pal.k);const u=S.shown,x1=l.p.x+Math.cos(l.a)*l.d,y1=l.p.y+Math.sin(l.a)*l.d;g.strokeStyle=pal.b;g.lineWidth=1.6*pal.k;g.setLineDash([3,4]);line(g,m,l.p.x,l.p.y,x1,y1);g.setLineDash([])
   const f=u<1?u:2-u,none=l.st===ECHO.rubber,y=h-56;if(!(none&&u>1))m.dot(l.p.x+(x1-l.p.x)*f,l.p.y+(y1-l.p.y)*f,5*pal.k,pal.fg)
   g.fillStyle=pal.bg;g.fillRect(0,h-68,w,68);big(g,pal,8,y,w<245?'t, нс':'время, нс',ru(Math.min(2,u)*l.ns/2));big(g,pal,w*.42,y,w<245?'d = ct/2':'d = c · t / 2',none&&u>=2?'нет ответа':u>=2?ru(l.d,2)+' м':'…',none||l.st===ECHO.smoke?pal.warn:pal.b)
  },
  night(g,w,h,pal){
   const N=S.N,m=mapView(g,w,h,{c:[N.x+.5,N.y+4],span:24});if(!S.ph){m.bot(N,pal.b,9*pal.k);tag(g,pal,w/2,h*.3,'лидар выключен',{size:13,color:pal.dim,align:'center',bg:false});return}
   const n=Math.min(360,Math.floor(S.sweep*360)),c=Math.cos(N.th),q=Math.sin(N.th),f=S.flat;for(let i=0;i<n;i++)if(f.r[i])m.dot(N.x+c*f.px[i]-q*f.py[i],N.y+q*f.px[i]+c*f.py[i],1.9*pal.k,pal.b)
   if(n<360){const a=N.th+n/DEG,d=f.r[n]||20;g.strokeStyle=pal.b;g.lineWidth=1.5;line(g,m,N.x,N.y,N.x+Math.cos(a)*d,N.y+Math.sin(a)*d)}m.bot(N,pal.b,9*pal.k)
  },
  where(g,w,h,pal){
   const F=S.mcl,m=mapView(g,w,h,{top:8,bot:62,b:{x0:-15.5,y0:-12.8,x1:15.5,y1:12}});m.walls(world.walls.filter(q=>q.mat==='brick'),pal.wall,3*pal.k)
   for(let i=0;i<200;i++){g.globalAlpha=F.converged?.8:Math.min(1,.3+F.w[i]*60);m.bot({x:F.x[i],y:F.y[i],th:F.th[i]},pal.b,5*pal.k)}g.globalAlpha=1
   if(F.scan&&F.scans){const p=F.mean,c=Math.cos(p.th),q=Math.sin(p.th);for(let i=0;i<360;i+=3)if(F.scan.r[i])m.dot(p.x+c*F.scan.px[i]-q*F.scan.py[i],p.y+q*F.scan.px[i]+c*F.scan.py[i],1.8*pal.k,pal.b)}
   if(F.converged)m.dot(F.mean.x,F.mean.y,20*pal.k,pal.b,false,2.5);if(F.done)m.bot(F.truth,pal.fg,11*pal.k,false)
   const y=h-56;big(g,pal,10,y,'сканов',String(F.scans));big(g,pal,w*.26,y,'догадок вместе',Math.round(F.share*100)+' %',pal.b);if(F.done)big(g,pal,w*.64,y,'ошибка места',Math.round(F.err*100)+' см',pal.ok)
  },
  encoder(g,w,h,pal){
   const mm=Math.abs(S.dl)*1000,ticks=Math.floor(mm/MM_PER_TICK),y0=h*.16,a=h*.09,per=w/9,ph0=mm/MM_PER_TICK/14;g.strokeStyle=pal.b;g.lineWidth=2.2*pal.k;g.beginPath()
   for(let i=-1;i<11;i++){const x=(i-ph0%1)*per;g.lineTo(x,y0+a);g.lineTo(x+per*.5,y0+a);g.lineTo(x+per*.5,y0-a);g.lineTo(x+per,y0-a)}g.stroke()
   tag(g,pal,8,h*.33,w<245?'сигнал замедлен':'импульсы датчика, замедлено',{size:12,color:pal.dim,bg:false})
   big(g,pal,8,h*.48,'импульсов',ticks.toLocaleString('ru-RU'),pal.b);big(g,pal,w*.52,h*.48,'оборотов',ru(ticks/TICKS,2),pal.b)
   big(g,pal,8,h*.75,w<245?'путь':'путь по колесу',ru(ticks*MM_PER_TICK/1000,2)+' м');if(w<245)big(g,pal,w*.52,h*.75,'имп/об',String(TICKS));else tag(g,pal,w*.52,h*.75+26,TICKS+' имп/об, модель',{size:12,color:pal.dim,bg:false})
  },
  lap(g,w,h,pal){
   const m=mapView(g,w,h,{top:8,bot:62,b:WIDE}),N=S.none,lap2=S.id!=='ch8-drift',n=S.noneN,s=S.s,e=S.lerpPose(N.est,s),p=S.trueAt(s),cur=Math.hypot(e.x-p.x,e.y-p.y)
   if(S.truthOn)m.walls(world.walls,pal.dim,1.2*pal.k,[4,4])
   points(g,m,'lap'+S.cloudV+'/'+n,n?S.ends[n-1]:0,pal);trail(m,N.est,n,pal.b,2.4*pal.k)
   if(S.truthOn){m.path(i=>[S.truthPts[i][0],-S.truthPts[i][1]],Math.min(241,Math.floor(s*2)+1),pal.fg,2*pal.k,[7,6]);g.strokeStyle=pal.bad;g.lineWidth=2.5*pal.k;line(g,m,p.x,p.y,e.x,e.y);m.bot(p,pal.fg,8*pal.k,false)}
   m.dot(N.truth[0],N.truth[1],6*pal.k,pal.fg,false,2);tag(g,pal,m.X(N.truth[0])-8,m.Y(N.truth[1])+18,'старт',{size:12,color:pal.dim,align:'right'});m.bot(e,pal.b,9*pal.k)
   const y=h-56
   if(lap2){const errs=S.errs,c=w<380?['1 круг','2 круга','3 круга']:['после 1 круга','после 2 кругов','после 3 кругов'];big(g,pal,10,y,c[0],ru(errs[60])+' м');big(g,pal,w*.29,y,s>=120?c[1]:'сейчас',ru(s>=120?errs[120]:cur)+' м',cur>errs[60]?pal.bad:pal.fg);if(S.extra)big(g,pal,w*.59,y,c[2],ru(S.extra)+' м',pal.bad)}
   else if(S.truthOn)big(g,pal,10,y,'ошибка места',ru(cur)+' м',pal.bad)
   if(!S.extra&&w>430){const x=w-168*(pal.k>1?1.25:1);key(g,pal,x,h-34,'думает робот',pal.b);if(S.truthOn)key(g,pal,x,h-13,'на самом деле',pal.fg,true)}
  },
  run(g,w,h,pal){
   const r=S.run,m=mapView(g,w,h,{top:8,bot:62,b:WIDE}),id=S.id,bad=r.edges.some(e=>e.kind==='false'),loop=r.edges.some(e=>e.kind==='loop'),e=r.error('est'),y=h-56
   if(S.truth)m.walls(world.walls,pal.dim,1.2*pal.k,[4,4])
   points(g,m,'run'+S.cloudV,S.cloudN,pal);trail(m,r.est,r.n,pal.b,1.8*pal.k);if(S.truth)trail(m,r.truth,r.n,pal.fg,1.6*pal.k,[7,6])
   if(id==='ch8-three')for(let i=0;i<r.n;i++)m.dot(r.est[i*3],r.est[i*3+1],2.2*pal.k,pal.dim)
   for(const q of r.edges)if(q.kind!=='odom'){const f=q.kind==='false',c=f?pal.bad:pal.b;g.strokeStyle=c;g.lineWidth=(f?5:4)*pal.k;line(g,m,r.est[q.i*3],r.est[q.i*3+1],r.est[q.j*3],r.est[q.j*3+1]);m.dot(r.est[q.j*3],r.est[q.j*3+1],3.5*pal.k,c)}
   if(r.phase==='match'&&r.match){const q=r.match;g.strokeStyle=pal.fg;g.lineWidth=2;for(const [x,Y] of [[q.from.x,q.from.y],[r.est[q.j*3],r.est[q.j*3+1]]]){g.beginPath();g.arc(m.X(x),m.Y(Y),15*pal.k,0,7);g.stroke()}}
   const right=(t,c)=>tag(g,pal,w-10,y+26,t,{size:13,bold:true,color:c,align:'right'})
   if(id==='ch8-snap'||id==='ch8-quiz'){big(g,pal,10,y,'без узнавания',ru(S.errs[120])+' м',pal.bad);if(loop&&r.done)big(g,pal,w*.33,y,'с узнаванием',ru(e.last,2)+' м',pal.ok);else if(r.phase==='match')big(g,pal,w*.33,y,'совпало мест',String(r.edges.filter(x=>x.kind==='loop').length),pal.b);if(loop&&w>460)right('ЗАМЫКАНИЕ ПЕТЛИ',pal.b)}
   else if(id==='ch8-false'){big(g,pal,10,y,'средняя ошибка пути',ru(e.mean,2)+' м',bad?pal.bad:pal.ok);if(bad)right('ЛОЖНАЯ СВЯЗЬ',pal.bad)}
   else{const l=r.chi2Log;big(g,pal,10,y,'натяжение пружин',r.phase==='match'?'ищу связи':l.length?Math.round(l[l.length-1]).toLocaleString('ru-RU'):'—',pal.b);right(loop?'ЗАМЫКАНИЕ ПЕТЛИ':'ТОЛЬКО КОЛЁСА',loop?pal.b:pal.dim)}
  },
  three(g,w,h,pal){
   if(S.three===2)return api.run(g,w,h,pal)
   const m=mapView(g,w,h,{top:8,bot:62,b:WIDE}),y=h-56;m.walls(world.walls,pal.line,1)
   if(S.three===0){
    const E=S.ekf,e=E.ellipses;m.path(i=>[E.odomX[i],E.odomY[i]],E.k,pal.dim,1.8*pal.k,[2,6]);m.path(i=>[E.pathX[i],E.pathY[i]],E.k,pal.b,2.4*pal.k)
    for(let i=1;i<11;i++){const o=i*5;if(e[o+2]>0){m.ellipse(e[o],e[o+1],e[o+2],e[o+3],e[o+4],pal.b,1.8*pal.k,pal.b+'22');m.dot(e[o],e[o+1],2.6*pal.k,pal.b)}}
    g.globalAlpha=.55;g.strokeStyle=pal.b;g.lineWidth=1;for(const v of E.visible)line(g,m,E.pose.x,E.pose.y,e[(v+1)*5],e[(v+1)*5+1]);g.globalAlpha=1
    m.ellipse(e[0],e[1],e[2],e[3],e[4],pal.b,3*pal.k,pal.b+'33');m.bot(E.pose,pal.b,8*pal.k)
    big(g,pal,10,y,'овал робота',ru(E.areas[0],1)+' м²',S.flash>.05?pal.ok:pal.b);big(g,pal,w*.3,y,'ошибка места',ru(E.err,2)+' м');if(w>430)key(g,pal,w-150*(pal.k>1?1.25:1),h-13,'одни колёса',pal.dim,true)
   }else{
    const F=S.pf,n=Math.min(F.N,36);g.globalAlpha=.34;for(let i=0;i<n;i++){const k=F.path(Math.floor(i*F.N/n),pathBuf);m.path(j=>[pathBuf[j*2],pathBuf[j*2+1]],k,pal.b,1.2)}g.globalAlpha=1
    const k=F.path(F.best,pathBuf);m.path(j=>[pathBuf[j*2],pathBuf[j*2+1]],k,pal.b,2.6*pal.k)
    for(let j=0;j<10;j++)if(F.seen[F.best*10+j]){const l=F.landmarkEllipse(F.best,j);m.dot(l[0],l[1],4.5*pal.k,pal.b,false,2)}
    for(let i=0;i<F.N;i++)m.dot(F.x[i],F.y[i],1.8*pal.k,pal.fg)
    big(g,pal,10,y,'догадок',String(F.N),pal.b);big(g,pal,w*.2,y,'ошибка места',ru(F.err,2)+' м');if(w>430)big(g,pal,w*.48,y,'предков за 20 м осталось',String(F.alive))
   }
  },
  play(g,w,h,pal){
   const L=S.play.slam,m=mapView(g,w,h,{pad:6,b:{x0:-16.5,y0:-14,x1:16.5,y1:13.5}}),o=world.poseAt(0);if(S.truth)m.walls(world.walls,pal.dim,1.2,[4,4])
   points(g,m,'play'+S.cloudV,S.cloudN,pal);trail(m,L.est,L.n,pal.b,2)
   g.strokeStyle=pal.b;g.lineWidth=4;for(const e of L.edges)if(e.kind==='loop')line(g,m,L.est[e.i*3],L.est[e.i*3+1],L.est[e.j*3],L.est[e.j*3+1])
   m.dot(o.x,o.y,8,pal.a,false,2.5);tag(g,pal,m.X(o.x)+12,m.Y(o.y)+15,'старт',{size:12,color:pal.a,bg:false});if(S.truth){trail(m,L.truth,L.n,pal.fg,1.6,[6,5]);m.bot(L.pose,pal.fg,8,false)}m.bot(L.guess,pal.b,8);tag(g,pal,8,14,'карта робота',{size:12,color:pal.dim})
  }}
 return api
}
export {wrap}
