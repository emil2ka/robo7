const tau=Math.PI*2
function dot(g,x,y,r,col,outline=false){
 g.beginPath();g.arc(x,y,r,0,tau)
 if(outline){g.strokeStyle=col;g.stroke()}else{g.fillStyle=col;g.fill()}
}
function line(g,x,y,u,v,col){
 g.strokeStyle=col;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke()
}
function label(g,text,x,y,col,f,w){
 g.font='600 '+f+'px "Golos Text Variable",sans-serif';g.fillStyle=col;g.textAlign='center';g.textBaseline='middle';g.fillText(text,x,y,w)
}
const RULES=[['separation','не столкнуться'],['alignment','лететь в ту же сторону'],['cohesion','не отстать от стаи']]
const PLAN={defense:'защита',balanced:'баланс',attack:'атака'}
// Три пояснения под картинкой: на широком экране в ряд, на телефоне столбиком
function legend(g,w,y,items,f,p,wide){
 const cw=wide?w/3:w
 items.forEach(([mark,text,c],i)=>{
  const x=wide?i*cw+f*.4:f*.4,yy=wide?y:y+i*f*1.55,r=f*.68,max=cw-f*2.6
  g.fillStyle=c;g.fillRect(x,yy-r,r*2,r*2)
  g.font='700 '+f+'px "IBM Plex Mono",monospace';g.textAlign='center';g.textBaseline='middle';g.fillStyle=p.bg;g.fillText(mark,x+r,yy+f*.05)
  g.font='500 '+f+'px "Golos Text Variable",sans-serif';g.textAlign='left';g.fillStyle=p.fg
  const lines=[''];for(const word of text.split(' ')){const n=lines.length-1,next=lines[n]?lines[n]+' '+word:word;if(wide&&lines[n]&&g.measureText(next).width>max)lines.push(word);else lines[n]=next}
  lines.forEach((q,j)=>g.fillText(q,x+r*2+f*.45,yy+j*f*1.2,wide?max:cw-f*2.6))
 })
}
export function naturePlot(g,w,h,key,t,p,s){
 if(!s)return
 const k=p.k,light=k>1,wide=w>400*k,f=Math.max((light?11.5:12.5)*k,Math.min(w/(wide?42:24),h/18,19*k)),head=key==='ants'?0:f*1.7
 const foot=wide?f*(light?4.4:3.4):f*5.1,m=Math.min((w-12)/s.widthM,(h-foot-head-f*.6)/s.heightM)
 const W=s.widthM*m,H=s.heightM*m
 g.save();g.translate((w-W)/2,head+Math.max(2,(h-foot-head-H)/2));g.lineWidth=1.5*k
 g.save();g.beginPath();g.rect(0,0,W,H);g.clip()
 if(key==='ants'){
  g.fillStyle=light?'#e9dfcd':'#2b2219';g.fillRect(0,0,W,H)
  g.fillStyle=light?'#d8cbb3':'#3a2f23';for(let i=0;i<130;i++)g.fillRect((i*.6180339%1)*W,(i*.7548776%1)*H,m*(.12+i%4*.07),m*(.1+i%3*.06))
  const cell=s.cellM*m
  for(let i=0;i<s.foodPheromone.length;i++){
   const a=s.foodPheromone[i]+s.homePheromone[i]*.08
   if(a<.01)continue
   g.globalAlpha=Math.min(light?.6:.72,Math.sqrt(a)*.3)
   dot(g,((i%s.cols)+.5)*cell,(Math.floor(i/s.cols)+.5)*cell,cell*1.05,light?'#c08a2a':'#d9a441')
  }
  g.globalAlpha=1
  dot(g,s.nest.x*m,s.nest.y*m,s.nest.radiusM*m,light?'#a98d68':'#5d4a35');dot(g,s.nest.x*m,s.nest.y*m,s.nest.radiusM*m*.42,light?'#4a3a28':'#17110b')
  for(let i=0;i<9;i++){const a=i*2.4,r=s.food.radiusM*m*Math.sqrt(i/9);dot(g,s.food.x*m+r*Math.cos(a),s.food.y*m+r*Math.sin(a),s.food.radiusM*m*.3,p.ok)}
  for(let i=0;i<s.antCount;i++){
   g.save();g.translate(s.antX[i]*m,s.antY[i]*m);g.rotate(s.antAngle[i])
   const r=Math.max(1.8,m*.15),c=light?'#1c1611':'#fff6e6'
   for(let j=-1;j<=1;j++){
    line(g,j*r,-r*1.6,-j*r,r*1.6,c)
    dot(g,j*r*1.36,0,r*(j===-1?1.25:.88),c)
   }
   if(s.antCarrying[i])dot(g,r*3.3,0,r*1.35,p.ok)
   g.restore()
  }
  for(const src of [s.nest,s.food]){
   const n=src===s.nest?'Гнездо':'Корм',y=src.y*m-src.radiusM*m-f*.9;g.font='600 '+f+'px "Golos Text Variable",sans-serif';const q=g.measureText(n).width+f*.8
   g.fillStyle=p.bg;g.globalAlpha=.85;g.fillRect(src.x*m-q/2,y-f*.75,q,f*1.5);g.globalAlpha=1;label(g,n,src.x*m,y,p.fg,f,W*.33)
  }
 }else if(key==='birds'){
  const sky=g.createLinearGradient(0,0,0,H);sky.addColorStop(0,light?'#c9dfee':'#16293a');sky.addColorStop(1,light?'#f1f6f8':'#2f5168');g.fillStyle=sky;g.fillRect(0,0,W,H)
  g.fillStyle=light?'#ffffffaa':'#ffffff10';for(let i=0;i<4;i++){const x=((i*.31+t*.006)%1.3-.15)*W,y=H*(.16+i*.21);g.beginPath();g.ellipse(x,y,W*.12,H*.035,0,0,tau);g.ellipse(x+W*.05,y-H*.025,W*.06,H*.035,0,0,tau);g.fill()}
  const size=Math.max(4.6,m*.52)
  g.lineWidth=1.4*k
  for(let i=1;i<s.count;i++){
   const dx=s.x[0]-s.x[i],dy=s.y[0]-s.y[i]
   if(dx*dx+dy*dy<25)line(g,s.x[0]*m,s.y[0]*m,s.x[i]*m,s.y[i]*m,light?'#1214172e':'#ffffff38')
  }
  g.setLineDash([5*k,4*k]);dot(g,s.x[0]*m,s.y[0]*m,5*m,p.warn,true);g.setLineDash([])
  for(let i=0;i<s.count;i++){
   g.save();g.translate(s.x[i]*m,s.y[i]*m);g.rotate(Math.atan2(s.vy[i],s.vx[i]))
   const wing=size*(1+.2*Math.sin(t*8+i*3))
   g.fillStyle=i?p.fg:p.warn;g.beginPath();g.moveTo(size,0)
   g.quadraticCurveTo(size*.16,-wing*.75,-size*.6,-wing*1.26)
   g.lineTo(0,-wing*.25);g.lineTo(-size,.01);g.lineTo(0,wing*.25);g.lineTo(-size*.6,wing*1.26)
   g.quadraticCurveTo(size*.16,wing*.75,size,0);g.fill()
   g.restore()
  }
 }else{
  for(let i=0;i<10;i++){g.fillStyle=light?(i%2?'#c3dcc3':'#d0e5cf'):i%2?'#1c3a29':'#214530';g.fillRect(W*i/10,0,W/10+1,H)}
  const ink=light?'#ffffff':'#ffffff70';g.lineWidth=2*k
  g.strokeStyle=ink;g.strokeRect(k,k,W-2*k,H-2*k);line(g,W/2,0,W/2,H,ink);dot(g,W/2,H/2,9*m,ink,true)
  for(const x of [0,W]){
   g.strokeRect(x,12*m,x?-16*m:16*m,40*m)
   g.strokeRect(x,23*m,x?-5*m:5*m,18*m)
  }
  const r=Math.max(4.5,m*1.4)
  g.lineWidth=1.8*k;for(const q of s.opponents)dot(g,q.x*m,q.y*m,r,p.fg,true)
  for(const q of s.players){
   if(q.id===s.ball.ownerId&&s.ball.ownerTeam===0){
    g.setLineDash([4*k,5*k]);for(const z of s.players)if(z!==q&&Math.hypot(z.x-q.x,z.y-q.y)<27)line(g,q.x*m,q.y*m,z.x*m,z.y*m,p.a);g.setLineDash([])
    dot(g,q.x*m,q.y*m,1.9*r,p.a,true)
   }
   dot(g,q.x*m,q.y*m,r,p.a)
  }
  dot(g,s.ball.x*m,s.ball.y*m,r*.78,light?'#121417':'#ffffff')
 }
 g.restore()
 if(head)label(g,key==='birds'?'Жёлтый круг: этих соседей видит одна птица':'Оранжевые атакуют вправо →',W/2,-f*.9,p.fg,f,w*.96)
 g.restore()
 const y=h-foot+f*.95
 legend(g,w,y,key==='ants'?[['1','Нашёл корм и взял кусочек',p.ok],['2','Несёт домой и оставляет запах',p.warn],['3','Другие идут по запаху, след растёт',p.fg]]
 :key==='birds'?RULES.map(([id,name],i)=>[s.rules[id]?String(i+1):'×',name,s.rules[id]?p.ok:p.bad])
 :[['1','Тренер: общий план — '+PLAN[s.tactic||'balanced'],p.a],['2','Игроки: кому отдать пас',p.a],['3','План + игроки = комбинированное',p.fg]],f,p,wide)
}
const routes=['Обход препятствий','Поиск по графу','Интеллектуальные']
const nets=['Централизованное','Децентрализованное','Комбинированное']
export function triples(g,w,h,t,p){
 const k=p.k,hh=h/2,f=Math.max(12*k,Math.min(h/24,w/32,19*k))
 g.save()
 for(let row=0;row<2;row++){
  const y=row*hh
  label(g,row?'КАК ДОГОВОРИТЬСЯ':'КАК ЕХАТЬ',w*.5,y+f*(row?1.25:.94),p.fg,f*1.07,w)
  const compact=w<540*k,cols=compact?1:3
  const dx=w/cols,dy=(hh-f*2.3)/(compact?3:1)
  for(let i=0;i<3;i++){
   const cx=compact?w*.18:(i+.5)*dx,cy=y+2.15*f+dy*(compact?i+.5:.4),rx=compact?w*.135:dx*.39,ry=dy*.30
   g.lineWidth=k
   if(!row){
    for(let j=-2;j<=2;j++)line(g,cx-rx,cy+ry*j/2,cx+rx,cy+ry*j/2,p.line)
    for(let j=-3;j<=3;j++)line(g,cx+rx*j/3,cy-ry,cx+rx*j/3,cy+ry,p.line)
    g.fillStyle=p.wall;g.fillRect(cx-rx*.23,cy-ry*.45,rx*.46,ry*.9)
    g.strokeStyle=p.b;g.lineWidth=2.35*k;g.setLineDash(i===0?[]:i===1?[7,4]:[2,4]);g.lineDashOffset=-t*10
    g.beginPath();g.moveTo(cx-rx,cy+ry*.6)
    if(i===0)g.bezierCurveTo(cx-rx*.29,cy+ry*.55,cx-rx*.62,cy-ry*1.62,cx+rx,cy-ry*.6)
    if(i===1){g.lineTo(cx+rx*.53,cy+ry*.6);g.lineTo(cx+rx*.53,cy-ry*.6);g.lineTo(cx+rx,cy-ry*.6)}
    if(i===2)g.bezierCurveTo(cx+rx*.48,cy+ry,cx+rx*.25,cy+ry,cx+rx,cy-ry*.6)
    g.stroke();g.setLineDash([]);dot(g,cx+rx,cy-ry*.6,3*k,p.a)
   }else{
    const r=Math.min(5*k,dy*.115)
    g.lineWidth=1.6*k
    for(let j=0;j<6;j++){
     const a=tau*j/6,x=cx+rx*.87*Math.cos(a),y=cy+ry*Math.sin(a)
     if(i!==1)line(g,cx,cy,x,y,p.b)
     if(i!==0)line(g,x,y,cx+rx*.87*Math.cos(a+tau/6),cy+ry*Math.sin(a+tau/6),p.b)
     dot(g,x,y,r,p.b)
    }
    if(i!==1){g.fillStyle=p.b;g.fillRect(cx-r*1.3,cy-r*1.3,2.6*r,2.6*r)}
   }
   label(g,(row?nets:routes)[i],compact?w*.67:cx,compact?cy:y+hh-f*.76,p.fg,f,compact?w*.64:dx*.975)
  }
 }
 g.restore()
}
