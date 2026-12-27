import {drawMap} from './ch4-cabin.js'

const labels=['Неуправляемый','Дистанционный','С поправками робота','Модернизированный','Автоматический','Автономность']
const index={uncontrolled:0,remote:1,auto:4}
const colors={bg:'#12181b',fg:'#e9ecef',line:'#ffffff31',dim:'#a9b5bb',b:'#3ee6c8',a:'#ff7a1a',bad:'#ff4d4d',ok:'#7bd88f'}
const tasks=['Решение о поиске','Управление движением','Проверка сведений','Распознавание и положение','Работа с камерой','Контроль энергии','Выбор приоритета','Доклад']
const chain=['Поиск','Обнаружение','Распознавание','Измерение координат','Доклад']
const line=(g,ax,ay,bx,by,c,width=1)=>{g.strokeStyle=c;g.lineWidth=width;g.beginPath();g.moveTo(ax,ay);g.lineTo(bx,by);g.stroke()}
function text(g,label,x,y,size,color,align='left',mono=false){
 g.font='500 '+size+'px "'+(mono?'IBM Plex Mono':'Golos Text Variable')+'",sans-serif'
 g.textAlign=align;g.textBaseline='middle';g.fillStyle=color;g.fillText(label,x,y)
}
export function drawFlight(g,w,h,s,p){
 const st=s.flight.state,mode=st.mode,m=s.scale??index[mode],small=w<430,fs=(small?13.5:17)*(p.k>1?1.12:1)
 const route=st.route,trail=st.trail
 g.save();g.fillStyle=p.bg;g.fillRect(0,0,w,h)
 const top=fs*2.9,bottom=h-6.8*fs
 const X=x=>.06*w+x*w/900,Y=y=>top+(bottom-top)*(.21+y/344)
 for(let x=0;x<860;x+=100)line(g,X(x),top,X(x),bottom,p.line)
 for(let y=0;y<240;y+=50)line(g,0,Y(y),w,Y(y),p.line)
 text(g,'Ветер',12,fs*1.3,fs,p.dim)
 for(let i=0;i<s.wind;i+=2){
  const x=fs*5+i*fs*.46
  line(g,x,8,x,2*fs,p.fg,p.k)
  line(g,x,2*fs,x-3,2*fs-5,p.fg,p.k);line(g,x,2*fs,x+3,2*fs-5,p.fg,p.k)
 }
 text(g,'Снос  '+Math.round(st.deviationM)+' м',w-12,fs*1.3,fs,p.b,'right',true)
 g.save();g.beginPath();g.rect(0,top,w,bottom-top);g.clip()
 const poly=(points,c,dash,width)=>{g.strokeStyle=c;g.lineWidth=width;g.setLineDash(dash);g.beginPath();for(const a of points)g.lineTo(X(a[0]),Y(a[1]));g.stroke();g.setLineDash([])}
 poly(route,p.a,[9,6],p.k*1.8)
 for(const pt of st.waypoints){g.beginPath();g.arc(X(pt[0]),Y(pt[1]),fs*.37,0,7);g.fillStyle=p.a;g.fill()}
 poly(trail,p.fg,[4,4],p.k*2.2)
 const x=X(st.x),y=Y(st.y)
 if(mode==='auto'){
  g.strokeStyle=p.b;g.lineWidth=1.5;g.beginPath();g.arc(x,y,fs*1.26,0,7);g.stroke()
 }
 g.translate(x,y);g.rotate(st.heading);g.fillStyle=p.b;g.beginPath()
 g.moveTo(fs,0);g.lineTo(-fs*.75,-fs*.56);g.lineTo(-fs*.42,0);g.lineTo(-fs*.75,fs*.56);g.fill();g.restore()
 text(g,'—  задание',10,bottom+fs,fs,p.a);text(g,'···  след',w-10,bottom+fs,fs,p.fg,'right')
 const y0=bottom+fs*2.5
 line(g,12,y0,w-12,y0,p.line,p.k)
 for(let j=0;j<labels.length;j++){
  const x=12+j*(w-24)/5
  line(g,x,y0-5,x,y0+5,j===m?m===4?p.b:m===1?p.a:p.fg:p.dim,j===m?5:1.5)
 }
 text(g,'Человек',10,y0+fs*1.1,fs,p.a);text(g,'Машина',w-10,y0+fs*1.1,fs,p.b,'right')
 text(g,labels[m],w/2,y0+fs*2,fs+1,p.fg,'center')
 text(g,['Правок нет','Правки — оператор','Небольшие поправки робота','Движение — программа, огонь — человек','Правки — программа','Сам меняет действия'][m],w/2,y0+fs*3.4,fs,p.dim,'center')
 g.restore()
}
function map(s,side,field){
 const g=side.g,step=s.step
 if(step==='console'){
  drawMap(g,768,480,{pal:colors,span:2150,cx:0,cz:-500,font:30,risk:true,area:[-160,-1020,364,305],uav:{x:20,z:-620},aim:field.targets[0].pos})
  text(g,'ДОРОГА',24,34,32,colors.fg,'left',true)
 }else{
  g.fillStyle=colors.bg;g.fillRect(0,0,768,480)
  // Порядок действий оператора; на шаге с зарядом — восемь его задач
  const all=step==='resource',list=all?tasks:chain,now=all?6:{search:0,detect:1,identify:2,verify:2,locate:3,report:s.sent?5:4}[step],gap=all?51:56,f=all?36:43,y0=all?98:102
  text(g,all?'ВОСЕМЬ ЗАДАЧ ОПЕРАТОРА':'ПЯТЬ ШАГОВ ОПЕРАТОРА',30,42,38,colors.fg,'left',true)
  list.forEach((name,i)=>{
   const y=y0+i*gap,done=i<now,on=i===now
   if(on){g.fillStyle=colors.a;g.fillRect(16,y-gap*.46,736,gap*.92)}
   text(g,done?'✓':String(i+1),36,y,f,on?'#121417':done?colors.ok:colors.dim,'left',true)
   text(g,name,100,y,f,on?'#121417':done?colors.fg:colors.dim)
  })
 }
 side.t.needsUpdate=true
}
function overlay(s,over){
 const {g}=over,step=s.step,c=colors
 const captions={console:'ОБЗОР',search:'ПОИСК',detect:'ОБНАРУЖЕНИЕ',identify:'РАСПОЗНАВАНИЕ',verify:'ПРОВЕРКА',locate:'ПОЛОЖЕНИЕ',resource:'ЗАПАС ЭНЕРГИИ',report:'ДОКЛАД'}
 g.clearRect(0,0,1024,576)
 g.fillStyle='#101417dc';g.fillRect(0,0,1024,70);g.fillRect(0,500,1024,76)
 text(g,captions[step],28,36,33,c.a,'left',true)
 const low=step==='resource'||step==='report'
 text(g,low?'МАЛО ЭНЕРГИИ':'КАМЕРА',890,36,27,low?c.bad:c.b,'right',true)
 g.strokeStyle=c.fg;g.lineWidth=3;g.strokeRect(912,22,73,26);g.fillStyle=low?c.bad:c.ok;g.fillRect(917,27,low?13:56,16);g.fillRect(986,29,5,12)
 let left='',right=''
 if(step==='console'){left='Учебный полигон';right='Связь есть'}
 if(step==='search'||step==='detect'){
  left=s.other?'Участок Б':'Участок А';right=step==='search'?'Обзор':'Сравни контуры'
 }
 if(step==='identify'){left=['Точка','Машина','Какой макет?'][s.zoom];right=['Обзор','Ближе','Узкое поле'][s.zoom]}
 if(step==='verify'){left=s.side?'Вид сбоку':'Вид сверху';right='Проверь высоту'}
 if(step==='locate'){
  if(s.mark){
   const x=512,y=288,r=s.ranged?42:119
   g.beginPath();g.strokeStyle=c.b;g.lineWidth=4;g.arc(x,y,r,0,7);g.stroke()
   for(const a of [-1,1]){line(g,x+8*a,y,x+43*a,y,c.a,5);line(g,x,y+8*a,x,y+43*a,c.a,5)}
  }
  left=s.mark?'Отметка оператора':'Кадр макета';right=s.mark?(s.ranged?'ЭВМ · клетка Б':'ЭВМ · область Б'):'Нужна отметка'
 }
 if(step==='resource'){left=s.choice===0?'Грузовик':s.choice===1?'Антенна':'Что запросили?';right='Сравни снимки'}
 if(step==='report'){left='Макет РЛС · клетка В';right=s.sent?'Принято':'Днём · подтверждено'}
 text(g,left,26,538,32,c.fg);text(g,right,994,538,31,s.sent?c.ok:c.b,'right')
 if(step==='report'&&s.sent){
  g.fillStyle='#121417dc';g.fillRect(225,224,574,106)
  text(g,'ДОКЛАД ПРИНЯТ',512,278,46,c.ok,'center',true)
 }
 over.t.needsUpdate=true
}
// Сцена учебных предметов. Набор фиксированных музейных ракурсов, без привязки к местности.
const views={
 console:['truck',20,14], search:['rock',60,52],detect:['rock',14,13],verify:['decoy',.2,18],
 locate:['tank',14,10],resource:['radar',24,13],report:['radar',12,7]
}
export function showFeed(s,cabin,f,feed,renderer,t,dt,q){
 const {step}=s
 let [name,z,y]=views[step]||['tank',0,0]
 if(step==='identify'){z=[280,33,11][s.zoom];y=[245,40,9][s.zoom]}
 if(step==='verify'&&s.side){z=13;y=1.8}
 if(step==='resource'&&(s.choice===0||s.choice===-1&&Math.floor(s.clock/2)%2===0))name='truck'
 if(s.other)name='tank'
 const subject=f.targets.find(o=>o.kind===name)
 const v=f.cam
 const dx=step==='search'?Math.sin(s.clock*.65)*4:0
 v.position.set(subject.pos.x+z*.26+dx,subject.pos.y+y,subject.pos.z+z)
 v.lookAt(subject.pos.x+dx,subject.pos.y+(name==='radar'?2.3:1.1),subject.pos.z);v.fov=step==='identify'?39:36
 v.near=.1;v.far=3000;v.updateProjectionMatrix()
 f.land.focus(subject.pos.x,subject.pos.z);f.tick(t,dt,q,v)
 const old=renderer.getRenderTarget()
 renderer.setRenderTarget(feed)
 try{renderer.render(f.scene,v)}finally{renderer.setRenderTarget(old)}
 map(s,cabin.list,f);overlay(s,cabin.over)
 cabin.zoom.rotation.x=s.zoom*.24
 cabin.stick.rotation.z=step==='search'?Math.sin(s.clock*.65)*.26:0
}