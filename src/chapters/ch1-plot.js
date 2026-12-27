// 2D-схемы главы 1: связи четырёх систем и шкала «человек — машина» со своей картинкой для каждого признака.
const F=(k,w=400)=>w+' '+k+'px "IBM Plex Mono",monospace',tau=Math.PI*2
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
function text(g,s,x,y,color,size,align='left',weight=400,max){g.font=F(size,weight);if(max&&g.measureText(s).width>max){size*=max/g.measureText(s).width;g.font=F(size,weight)}g.fillStyle=color;g.textAlign=align;g.textBaseline='middle';g.fillText(s,x,y)}
function seg(g,x0,y0,x1,y1,color,width,dash=[]){g.strokeStyle=color;g.lineWidth=width;g.setLineDash(dash);g.beginPath();g.moveTo(x0,y0);g.lineTo(x1,y1);g.stroke();g.setLineDash([])}
function cross(g,x,y,r,color,w){seg(g,x-r,y-r,x+r,y+r,color,w);seg(g,x-r,y+r,x+r,y-r,color,w)}
function wire(g,a,b,color,pal,t,on){const len=Math.hypot(b[0]-a[0],b[1]-a[1]),ux=(b[0]-a[0])/len,uy=(b[1]-a[1])/len
 seg(g,a[0],a[1],b[0],b[1],on?color:pal.bad,on?1.5*pal.k:1.2*pal.k,on?[]:[4,6])
 if(on){g.fillStyle=color;for(let i=0;i<3;i++){const u=((t*.55+i/3)%1)*len;g.beginPath();g.arc(a[0]+ux*u,a[1]+uy*u,2.6*pal.k,0,tau);g.fill()}
  const r=5*pal.k;g.beginPath();g.moveTo(b[0],b[1]);g.lineTo(b[0]-ux*r*1.7-uy*r*.8,b[1]-uy*r*1.7+ux*r*.8);g.lineTo(b[0]-ux*r*1.7+uy*r*.8,b[1]-uy*r*1.7-ux*r*.8);g.fill()}
 else cross(g,(a[0]+b[0])/2,(a[1]+b[1])/2,6*pal.k,pal.bad,2*pal.k)}
// mode: ok | control | sensor | actuator | ext | int
export function drawScheme(g,w,h,t,pal,mode){
 const S=clamp(w/26,9.5,17)*(pal.k>1?1.12:1),bh=clamp(h*.17,24,46),bw=w*.29,cx=w/2,Y=[h*.12,h*.46,h*.82].map(y=>clamp(y,bh/2+2,h-bh/2-2))
 const box={human:[cx,Y[0],'ОПЕРАТОР'],comms:[cx,Y[1],'СВЯЗЬ'],sensor:[bw/2+2,Y[2],'ДАТЧИКИ'],control:[cx,Y[2],'«МОЗГ»'],actuator:[w-bw/2-2,Y[2],'МОТОРЫ']}
 const inner=mode!=='int',e=bh/2+3
 wire(g,[cx-9,Y[0]+e],[cx-9,Y[1]-e],pal.a,pal,t,mode!=='ext');if(mode!=='ext')wire(g,[cx+9,Y[1]-e],[cx+9,Y[0]+e],pal.b,pal,t,true)
 wire(g,[cx,Y[1]+e],[cx,Y[2]-e],pal.b,pal,t,inner&&mode!=='control')
 wire(g,[bw+6,Y[2]],[cx-bw/2-5,Y[2]],pal.b,pal,t,inner&&mode!=='sensor'&&mode!=='control')
 wire(g,[cx+bw/2+5,Y[2]],[w-bw-6,Y[2]],pal.b,pal,t,inner&&mode!=='control'&&mode!=='actuator')
 for(const [k,[x,y,name]] of Object.entries(box)){const off=k===mode,c=off?pal.bad:k==='human'?pal.a:pal.b
  g.fillStyle=pal.bg;g.fillRect(x-bw/2,y-bh/2,bw,bh);g.strokeStyle=c;g.lineWidth=(off?2:1.3)*pal.k;g.strokeRect(x-bw/2,y-bh/2,bw,bh)
  text(g,name,x,y,off?pal.bad:pal.fg,S,'center',600,bw-8)}
 const note={ext:'приказа нет',int:'связи внутри нет',control:'решать некому',sensor:'данных нет',actuator:'двигать нечем',ok:'все данные идут'}[mode]
 text(g,note,2,Y[1],mode==='ok'?pal.dim:pal.bad,S*.95,'left',400,w/2-bw/2-10)
}

// ---------- шкала самостоятельности ----------
function scale(g,w,pal,s,y,S){const x0=8,x1=w-8,x=x0+(x1-x0)*s.value
 text(g,'ЧЕЛОВЕК',x0,y-S*1.25,pal.a,S,'left',600);text(g,'МАШИНА',x1,y-S*1.25,pal.b,S,'right',600)
 seg(g,x0,y,x1,y,pal.dim,1.2*pal.k);for(let i=0;i<=10;i++){const q=x0+(x1-x0)*i/10;seg(g,q,y-(i%5?4:8),q,y+(i%5?4:8),pal.dim,pal.k)}
 g.fillStyle=pal.fg;g.beginPath();g.moveTo(x,y+4);g.lineTo(x-7*pal.k,y+16*pal.k);g.lineTo(x+7*pal.k,y+16*pal.k);g.fill();seg(g,x,y-11,x,y+6,pal.fg,2.4*pal.k)
 return y+18*pal.k}
const pic={
 // Вид сверху: точки маршрута задал человек, путь выбрала машина
 'ch1-auto'(g,x,y,w,h,pal,s){const X=v=>x+(v+8)/16*w,Z=v=>y+h/2+v*Math.min(h*.13,w/16),path=s.path
  seg(g,X(-8),Z(0),X(8),Z(0),pal.line,Z(1.2)-Z(-1.2))
  g.strokeStyle=pal.b;g.lineWidth=2.4*pal.k;g.beginPath();for(let i=0;i<=60;i++){const u=i/60;if(u>s.u)break;const p=path(u);i?g.lineTo(X(p[0]),Z(p[1])):g.moveTo(X(p[0]),Z(p[1]))}g.stroke()
  g.fillStyle=pal.wall;g.beginPath();g.arc(X(s.stone[0]),Z(s.stone[1]),Math.max(5,(X(1)-X(0))*.55),0,tau);g.fill()
  for(const p of s.points){g.strokeStyle=pal.a;g.lineWidth=1.8*pal.k;g.beginPath();g.arc(X(p[0]),Z(p[1]),6*pal.k,0,tau);g.stroke()}
  const p=path(s.u);g.fillStyle=pal.b;g.beginPath();g.arc(X(p[0]),Z(p[1]),5*pal.k,0,tau);g.fill()
  const S=s.S;text(g,s.lost?'связь: нет':'связь: есть',x,y+h-S*.6,s.lost?pal.bad:pal.b,S);if(h>90)text(g,'○ задал человек',x+w,y+h-S*.6,pal.a,S,'right')},
 'ch1-universal'(g,x,y,w,h,pal,s){const S=s.S,cw=w*.46
  for(let i=0;i<2;i++){const on=s.mod>.5===!!i,bx=x+i*(w-cw),k=Math.min(cw/120,(h-S*2)/62),c=on?pal.fg:pal.dim,cx=bx+cw/2,by=y+h-S*2.1
   g.strokeStyle=c;g.lineWidth=(on?2:1.2)*pal.k;g.strokeRect(cx-30*k,by-26*k,60*k,14*k);g.beginPath();for(let j=0;j<4;j++){g.moveTo(cx+(-20+j*14)*k,by-6*k);g.arc(cx+(-26+j*14+6-.01)*k,by-6*k,6*k,0,tau)}g.stroke()
   g.beginPath();if(i){g.moveTo(cx+30*k,by-18*k);g.lineTo(cx+46*k,by-9*k);g.moveTo(cx+56*k,by-9*k);g.arc(cx+47*k,by-9*k,9*k,0,tau)}else{g.moveTo(cx,by-26*k);g.lineTo(cx,by-46*k);g.rect(cx-9*k,by-56*k,18*k,10*k)}g.stroke()
   text(g,i?'ТРАЛ':'РАЗВЕДКА',cx,y+h-S*.6,on?pal.fg:pal.dim,S,'center',on?600:400,cw)}},
 'ch1-cycle'(g,x,y,w,h,pal,s){const S=Math.min(s.S,h/6.4),st=['проверить полосу','обнаружить','обозначить флажком','доложить','убрать предмет']
  st.forEach((n,i)=>{const yy=y+h*(i+.5)/5,done=s.stage>i,now=s.stage===i,c=i===4?pal.a:pal.b;g.strokeStyle=done||now?c:pal.dim;g.lineWidth=1.6*pal.k;g.strokeRect(x+1,yy-S*.45,S*.9,S*.9);if(done){g.fillStyle=c;g.fillRect(x+3.5,yy-S*.45+2.5,S*.9-5,S*.9-5)}
   text(g,n+(i===4&&!done?' · ждёт команды':''),x+S*1.7,yy,done||now?pal.fg:pal.dim,S,'left',now?600:400,w-S*2)})},
 // Рука и манипулятор: одинаковые углы
 'ch1-hand'(g,x,y,w,h,pal,s){const L=Math.min(h*.36,w*.17),S=s.S
  const arm=(cx,cy,c,k,name)=>{const a=s.up,b=s.up+s.bend,ex=cx+Math.sin(a)*L*k,ey=cy+Math.cos(a)*L*k,hx=ex+Math.sin(b)*L*k*.9,hy=ey+Math.cos(b)*L*k*.9
   seg(g,cx,cy,ex,ey,c,4*pal.k);seg(g,ex,ey,hx,hy,c,4*pal.k);g.fillStyle=pal.bg;g.strokeStyle=c;g.lineWidth=2*pal.k;for(const [q,r] of [[cx,cy],[ex,ey]]){g.beginPath();g.arc(q,r,5*pal.k,0,tau);g.fill();g.stroke()}
   seg(g,hx,hy,hx+Math.sin(b-.5)*10,hy+Math.cos(b-.5)*10,c,2*pal.k);seg(g,hx,hy,hx+Math.sin(b+.5)*10,hy+Math.cos(b+.5)*10,c,2*pal.k);text(g,name,cx-L*.2,y+h-S*.6,c,S,'left')}
  arm(x+w*.1,y+h*.52,pal.a,1,'рука');arm(x+w*.6,y+h*.52,pal.b,1,'манипулятор')},
 // Скорость вдоль пути, качественно
 'ch1-adapt'(g,x,y,w,h,pal,s){const S=s.S,b=y+h-S*1.7,top=y+S*1.2,X=u=>x+w*u,Y=v=>b-(b-top)*v
  if(s.sand>.02){g.globalAlpha=.3*s.sand;g.fillStyle=pal.warn;g.fillRect(X(.3),top,X(.7)-X(.3),b-top);g.globalAlpha=1;text(g,'песок',X(.5),top+S*.7,pal.warn,S,'center')}
  seg(g,x,b,x+w,b,pal.dim,pal.k);seg(g,x,top-4,x,b,pal.dim,pal.k);text(g,'скорость',x+6,y+S*.3,pal.dim,S);text(g,'путь →',x+w,b+S*.95,pal.dim,S,'right')
  const line=(f,end,dash,ww)=>{g.strokeStyle=pal.b;g.lineWidth=ww*pal.k;g.setLineDash(dash);g.beginPath();for(let i=0;i<=80;i++){const u=i/80;if(u>end)break;i?g.lineTo(X(u),Y(f(u))):g.moveTo(X(u),Y(f(u)))}g.stroke();g.setLineDash([])}
  line(s.hard,s.runs?1:s.u,[6,6],1.8);if(s.runs){line(s.soft,s.u,[],3)}
  const f=s.runs?s.soft:s.hard;g.fillStyle=pal.b;g.beginPath();g.arc(X(s.u),Y(f(s.u)),5*pal.k,0,tau);g.fill()}
}
export function drawSigns(g,w,h,id,pal,s){
 const S=clamp(w/29,9.5,15.5)*(pal.k>1?1.1:1),low=h<110,y=scale(g,w,pal,s,S*2.1,S);s.S=S
 if(low)return
 text(g,s.name,8,y+S*1.05,pal.fg,S*1.15,'left',600);text(g,s.move?'сдвигает бегунок':'бегунок на месте',w-8,y+S*1.05,pal.dim,S*.95,'right')
 const top=y+S*2.3;if(pic[id]&&h-top>60)pic[id](g,10,top,w-20,h-top-4,pal,s)
}
