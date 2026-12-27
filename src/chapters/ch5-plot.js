import {clamp,lerp} from '../core/kit.js'
import {TERRAIN_TYPES} from '../algo/terrain.js'

export const names={random:'Случайно',trace:'Трассировка',bug2:'Надёжная',astar:'A*',dijkstra:'Дейкстра',fog_astar:'A* в тумане',aco:'Муравьи',terrain:'Грунты'}
const ground=['#bbbab0','#747e57','#b29c78','#5d483d','#53575b']
const dash={random:[1,5],trace:[7,5],bug2:[10,5,2,5],aco:[1,6],fog_astar:[4,4]}
const num=v=>v.toFixed(1).replace('.',',')
export function scheme(a){
 const cv=document.createElement('canvas'),ctx=cv.getContext('2d')
 cv.width=192;cv.height=128
 const img=ctx.createImageData(192,128),pixels=new Uint32Array(img.data.buffer)
 const rgba=(hex,alpha=255)=>parseInt(hex.slice(1,3),16)|(parseInt(hex.slice(3,5),16)<<8)|(parseInt(hex.slice(5),16)<<16)|(alpha<<24)
 let last=null,mode='',key=-1
 function raster(p,f,index){
  const s=a.s,step=s?.seen?Math.floor(a.cursor/4)*4:0,k=step+index
  if(last===s&&mode===p.bg&&key===k&&!a.painting)return
  mode=p.bg;last=s;key=k
  const wall=rgba(p.wall),user=rgba(p.a),open=rgba(p.b,155),closed=rgba(p.b,42),edge=rgba(p.wall,98),fog=rgba(p.dim,50),soil=ground.map(c=>rgba(c)),water=rgba(p.b,0)
  for(let i=0;i<pixels.length;i++){
   const cell=i%192,x=cell>>2,y=(i/192|0)>>2
   let color=0
   if(a.algo==='terrain')color=soil[a.terrain.terrain[(cell>>1)+(i/384|0)*96]]
   else if(s?.seen&&s.seen[i]>step)color=fog
   else if(a.grid[i])color=a.drawn[i]?user:wall
   else if(s?.grid[i])color=s.seen?wall:edge
   else if(f?.field){
    if(a.algo==='aco'){
     const value=f.field[x+y*48]
     if(value>1)color=water|(Math.min(192,Math.log(value)*49)<<24)
    }else color=f.field[i]===1?open:f.field[i]?closed:0
   }
   pixels[i]=color
  }
  ctx.putImageData(img,0,0)
 }
 return function plot(g,w,h,id,t,p){
  const compact=w<460,font=Math.max(12,Math.min(compact?13:18,w/35))*Math.sqrt(p.k),line=font*1.45
  const s=a.s,algo=a.algo,summary=a.page==='groups'&&!a.free,terrain=algo==='terrain'
  const rows=summary?3:terrain?2:1,pad=Math.min(12,w*.022)
  const m=Math.max(.1,Math.min((w-pad*2)/48,(h-(rows+1)*line-14)/32)),left=(w-m*48)/2,top=(h-m*32-(rows-1)*line)/2
  a.box={w,h,m,left,top}
  const X=x=>left+x*m,Y=y=>top+y*m
  function text(str,x,y,color=p.fg,align='left',width=w-pad*2){
   g.textAlign=align;g.fillStyle=color;g.fillText(str,x,y,Math.max(1,width))
  }
  function dot(x,y,r,color){
   g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()
  }
  function path(points,kind,color,width,end=Infinity,first=0){
   if(!points?.length)return
   g.strokeStyle=color;g.lineWidth=width*p.k;g.setLineDash(dash[kind]||[]);g.beginPath()
   for(let i=first;i<points.length&&i<=end;i++)g.lineTo(X(points[i][0]),Y(points[i][1]))
   g.stroke();g.setLineDash([])
  }
  g.save();g.textBaseline='middle';g.font='500 '+font+'px "Golos Text Variable", sans-serif'
  g.fillStyle=p.bg;g.fillRect(0,0,w,h)
  const fy=Y(32)+line*.72,hy=top-line*.7
  const fr=s?.frames[a.index]
  raster(p,fr,a.index)
  g.imageSmoothingEnabled=false;g.drawImage(cv,left,top,48*m,32*m)
  g.strokeStyle=p.line;g.lineWidth=p.k*.72;g.beginPath()
  for(let x=0;x<=48;x+=4){g.moveTo(X(x),top);g.lineTo(X(x),Y(32))}
  for(let z=0;z<=32;z+=4){g.moveTo(left,Y(z));g.lineTo(X(48),Y(z))}
  g.stroke()
  if(terrain){
   path(a.demo,'',p.bg,5);path(a.demo,'',p.a,3)
  }else if(algo==='bug2')path([a.start,a.goal],'trace',p.fg,1.2)
  if(algo==='fog_astar'&&fr){
   const start=Math.max(0,fr.plan.length-1-(fr.plan.findLastIndex(v=>Math.abs(v[0]-a.x)<.22&&Math.abs(v[1]-a.z)<.22)))
   g.globalAlpha=.55;path(fr.plan,'trace',p.b,1.5,Infinity,Math.max(0,fr.plan.length-start-1));g.globalAlpha=1
   g.strokeStyle=p.b;g.lineWidth=p.k;g.beginPath();g.arc(X(a.x),Y(a.z),5*m,0,Math.PI*2);g.stroke()
  }
  if(summary){
   path(a.ref.bug2.path,'bug2',p.b,2)
   path(a.ref.aco.path,'aco',p.b,2)
  }
  if(s){
   if(algo==='aco'&&fr){
    path(fr.path,'aco',p.b,2.5)
    for(let i=0;i<30;i++){
     const pts=s.frames[Math.max(0,a.index-i%10)].path
     if(!pts.length)continue
     const at=((a.time*(.14+i%6*.014)+i*.243)%1)*(pts.length-1),j=at|0,b=pts[j+1]||pts[j]
     dot(X(lerp(pts[j][0],b[0],at-j)),Y(lerp(pts[j][1],b[1],at-j)),1.8*p.k,p.b)
    }
   }
   if(a.time>=a.delay&&algo!=='fog_astar'&&algo!=='aco'&&s.knewMap){
    g.globalAlpha=.59;path(s.path,algo,p.b,3);g.globalAlpha=1
   }
   path(s.path,algo,p.b,algo==='astar'?4:2.8,a.cursor)
   if(algo==='bug2')for(const [pts,str,offset] of [[s.hitPoints,'Встреча',-1],[s.leavePoints,'Уход',1]]){
    for(const [x,z] of pts){
     dot(X(x),Y(z),5*p.k,p.bg);dot(X(x),Y(z),3.3*p.k,p.b)
     if(!a.free)text(str,X(x)+offset*9,Y(z)-line*.72,p.fg,offset===1?'left':'right',m*8)
    }
   }
  }
  for(const [pos,label,color] of [[a.start,'Старт',p.fg],[a.goal,'Цель',p.a]]){
   const x=X(pos[0]),y=Y(pos[1])
   dot(x,y,6*p.k,p.bg);dot(x,y,4*p.k,color)
   text(label,x,y+line,color,'center',m*8)
  }
  const x=X(a.x),z=Y(a.z)
  if(a.loops){
   g.strokeStyle=p.bad;g.lineWidth=2.6*p.k;g.beginPath();g.arc(x,z,11*p.k,-1,4.8);g.stroke()
   dot(x+1,z-11*p.k,3*p.k,p.bad)
  }
  dot(x,z,Math.max(a.size*m/2,6*p.k)+2,p.bg);dot(x,z,Math.max(a.size*m/2,6*p.k),a.loops?p.bad:p.b)
  g.save();g.translate(x,z);g.rotate(a.angle);g.fillStyle=p.bg;g.beginPath();g.moveTo(4,0);g.lineTo(-2,-3);g.lineTo(-2,3);g.fill();g.restore()
  if(summary){
   text('Группа',left,hy);text('Путь · расчёт',X(48),hy,p.dim,'right')
   const entries=[['bug2','Обход без карты'],['astar','Граф по карте'],['aco','Интеллектуальные']]
   entries.forEach(([k,label],i)=>{
    const y=fy+i*line
    g.setLineDash(dash[k]||[]);g.lineWidth=k==='astar'?3.5:2.5;g.strokeStyle=p.b;g.beginPath();g.moveTo(left,y);g.lineTo(left+41,y);g.stroke();g.setLineDash([])
    text(label,left+52,y,p.fg,'left',m*48-135)
    text(num(a.ref[k].pathLengthM)+' м',X(48),y,p.b,'right')
   })
  }else if(terrain){
   text('Проведи путь по грунту',left,hy,p.a)
   TERRAIN_TYPES.forEach((v,i)=>{
    const x=X(i*9.6)
    g.fillStyle=ground[i];g.fillRect(x,fy-5,9,10);text(v.nameRu,x+12,fy,p.fg,'left',9*m-12)
    text(s?'× '+num(s.weights[i]):'—',x,fy+line,p.b)
   })
  }else{
   const status=a.painting?'Кисть':!s?'Расчёт…':a.loops?'Круги · '+a.loops:a.finished?s.reached?'Цель достигнута':'Путь не найден':a.time<a.delay?'Поиск…':'В движении'
   const label=names[algo]+(compact?'':s?.knewMap?'   /   карта известна':'   /   без карты')
   text(label,left,hy,p.fg,'left',m*27);text(status,X(48),hy,a.loops||a.finished&&!s?.reached?p.bad:a.finished?p.ok:p.b,'right',m*20)
   let metric=''
   if(s){
    metric=algo==='fog_astar'?'Планов · '+(fr?.count||0):algo==='aco'?'Итерация · '+(a.index+1):s.knewMap?'Раскрыто · '+(fr?.count||0):'Шаги · '+Math.floor(a.cursor)
    const len=algo==='aco'?fr?.metres:s.knewMap?s.pathLengthM:a.distance
    text(metric,left,fy,p.dim,'left',m*21)
    text('Расчёт · '+num(len||0)+' м',X(48),fy,p.b,'right',m*23)
   }
  }
  g.restore()
 }
}
