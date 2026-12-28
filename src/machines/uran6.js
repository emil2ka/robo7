// «Уран-6»: робот разминирования с бойковым тралом. Реконструкция по открытым фото, корпус 3,0 × 1,53 × 1,47 м, колея 1,23 м; детали условны.
import * as T from 'three'
import {assembly,Parts,sides,tau,black,steel,alloy,dark,rubber} from './slambot.js'
import {tracked} from './robas.js'

export function makeUran6(){
 const kit=assembly('uran6','Фото «Уран-6», АО «766 УПТК». Габариты корпуса 3,0 × 1,53 × 1,47 м, устройство узлов условно.',1.1,.42)
 const {node,mesh,instances,finish}=kit,olive=0x59653f,trim=0x444e31,light=0x6b774d,body=node('body'),p=new Parts(),units=[]

 // Бронекорпус: ванна между гусеницами и гранёный верх
 p.hull(olive,.9,[[-1.42,.42],[-1.2,.22],[1.05,.22],[1.42,.52],[1.42,.74],[-1.42,.74]],.018)
 p.hull(olive,1.5,[[-1.47,.66],[1.3,.66],[1.44,.74],[.86,1.06],[-1.47,1.06]],.022)
 p.box(dark,0,1.063,-.62,1.06,.02,1.36,.004)
 p.hull(trim,.98,[[.9,1.045],[1.4,.77],[1.42,.785],[.92,1.065]],.004)
 for(const s of [-1,1]){
  for(const z of [1.02,1.3])p.cyl(steel,s*.44,1.067-(z-.86)*.55+.03,z,.016,.03,'y',6)
  // Полки, ящики и рёбра бортов
  p.box(trim,s*.758,.86,-.32,.03,.24,.95,.006);p.box(trim,s*.758,.86,.5,.03,.24,.42,.006)
  for(const z of [-.74,-.32,.1])p.box(dark,s*.777,.94,z,.012,.035,.09,.002)
  for(let i=0;i<9;i++)p.cyl(steel,s*.753,.695,-1.3+i*.3,.012,.02,'x',6)
  p.box(trim,s*.6,.648,0,.34,.02,2.86,.004)
  p.hull(rubber,.3,[[-1.5,.4],[-1.485,.4],[-1.46,.66],[-1.475,.66]],.002,s*.6)
  // Буксирные проушины
  p.wire(steel,[[s*.3,.44,-1.41],[s*.3,.44,-1.52],[s*.4,.44,-1.52],[s*.4,.44,-1.41]],.022,12)
  // Фары в ограждении
  p.eye(s*.6,.86,1.24,.055);p.wire(trim,[[s*.52,.78,1.32],[s*.52,.95,1.31],[s*.68,.95,1.31],[s*.68,.78,1.32]],.011,12)
  p.box(trim,s*.6,.84,1.17,.17,.15,.1,.01)
 }
 // Корма: решётка радиатора
 p.box(dark,0,.88,-1.475,.98,.27,.03,.004)
 for(let i=0;i<7;i++)p.box(light,0,.775+i*.035,-1.495,.96,.012,.035,0,[-.5,0,0])
 p.box(trim,0,.5,-1.43,.62,.2,.04,.006);for(const x of [-.26,.26])for(const y of [.43,.57])p.cyl(steel,x,y,-1.455,.014,.02,'z',6)
 mesh(p,body,'body','hull')

 // Гусеницы
 for(const [s,k] of sides){
  const pivot=node('drive_'+k,kit.root,s*.615,0,0,[s*.62,0,0]),front=[1.2,.37],back=[-1.24,.37]
  units.push({pivot,key:k,front,back,lower:Array.from({length:6},(_,i)=>[.86-i*.352,.025])})
  const f=new Parts();f.box(dark,-s*.02,.4,0,.17,.12,2.44,.012)
  for(const z of [front[0],back[0]])f.cyl(dark,-s*.12,.37,z,.09,.22,'x')
  for(const z of [-.6,0,.6]){f.cyl(dark,0,.49,z,.06,.2,'x',14);f.cyl(light,0,.49,z,.036,.225,'x',12)}
  mesh(f,pivot,'actuator','carrier_'+k)
 }
 const roll=tracked(kit,{units,width:.3,depth:.05,r:.2,count:64,metal:true,color:olive,roadR:.145})

 // Двигатель стоит под капотом, виден только в разборе
 const engine=node('engine',kit.root,0,.7,-.62,[0,.72,-.1]),e=new Parts()
 e.box(0x5d6263,0,.02,0,.34,.26,.84,.02);e.box(alloy,0,.17,0,.24,.07,.8,.015);e.box(dark,0,-.13,0,.27,.09,.76,.02)
 for(let i=0;i<6;i++){e.cyl(steel,0,.21,-.32+i*.128,.034,.04,'y',12);e.wire(0x8d5a3c,[[.12,.14,-.32+i*.128],[.22,.13,-.31+i*.128],[.24,.05,-.28+i*.11]],.02,8);e.wire(alloy,[[-.12,.14,-.32+i*.128],[-.2,.15,-.32+i*.128],[-.23,.1,-.32+i*.128]],.017,8)}
 e.cyl(0x8d5a3c,.25,.03,0,.035,.72,'z',12);e.cyl(alloy,-.25,.09,0,.042,.76,'z',14)
 e.turn(alloy,.27,.08,-.42,[[0,-.06],[.05,-.06],[.095,-.03],[.095,.03],[.05,.06],[0,.06]],20,'z')
 e.cyl(dark,0,-.02,.45,.13,.06,'z',24);e.cyl(steel,0,.13,.46,.05,.05,'z',18);e.cyl(steel,-.13,.08,.46,.045,.05,'z',18)
 for(let i=0;i<6;i++)e.box(black,.1*Math.cos(i*tau/6),.0+.1*Math.sin(i*tau/6),.5,.13,.045,.012,0,[0,.3,i*tau/6])
 mesh(e,engine,'actuator','engine')

 // Капот с жалюзи и выхлопом
 const hood=node('hood',kit.root,0,1.07,-.62,[0,1.12,-.1]),h=new Parts()
 h.hull(olive,1.02,[[-.68,0],[.68,0],[.6,.13],[-.64,.13]],.014)
 for(const s of [-1,1]){
  h.box(dark,s*.25,.134,-.06,.4,.012,.86,.002)
  for(let i=0;i<13;i++)h.box(light,s*.25,.146,-.45+i*.065,.39,.01,.046,0,[.45,0,0])
  h.wire(trim,[[s*.42,.12,.4],[s*.42,.19,.4],[s*.42,.19,.54],[s*.42,.1,.55]],.011,10)
  for(const z of [-.5,0,.45])h.cyl(steel,s*.49,.07,z,.014,.03,'x',6)
 }
 h.cyl(dark,.36,.22,.5,.036,.22,'y',16);h.cyl(steel,.36,.33,.5,.041,.02,'y',16);h.cyl(black,.36,.342,.5,.028,.006,'y',14)
 mesh(h,hood,'body','hood')

 // Стойка с четырьмя камерами
 const cams=node('camera',kit.root,0,1.06,.42,[0,.62,.12]),c=new Parts()
 c.cyl(trim,0,.02,0,.13,.04,'y',24);c.cyl(dark,0,.12,0,.045,.18,'y',16);c.box(olive,0,.27,0,.3,.15,.26,.018);c.box(trim,0,.352,.02,.34,.016,.32,.004)
 c.eye(-.075,.275,.135,.042);c.eye(.075,.275,.135,.032)
 c.cyl(black,0,.27,-.14,.036,.03,'z',18);for(const s of [-1,1]){c.cyl(black,s*.155,.27,0,.036,.03,'x',18);c.bar(trim,[s*.11,.03,-.06],[s*.05,.2,0],.012)}
 c.cyl(0x8c3b22,0,.39,-.06,.036,.06,'y',16)
 mesh(c,cams,'sensor','cameras')

 // Антенны
 const radio=node('antenna',kit.root,-.6,1.06,-.02,[-.15,.45,0]),r=new Parts()
 r.box(trim,0,.03,0,.14,.06,.3,.01);for(const z of [-.08,.08]){r.cyl(dark,0,.1,z,.026,.08,'y',12);r.cyl(black,0,.45,z,.007,.64,'y',8,.004)}
 mesh(r,radio,'comms','radio')

 // Стрела с гидроцилиндрами
 const arms=node('arms',kit.root,0,0,0,[0,.02,.5]),a=new Parts()
 for(const s of [-1,1]){
  a.hull(olive,.1,[[1.3,.5],[1.36,.68],[2.02,.76],[2.2,.7],[2.2,.58],[2.0,.6]],.012,s*.36)
  a.cyl(steel,s*.36,.59,1.36,.045,.17,'x',16);a.cyl(steel,s*.36,.66,2.1,.045,.17,'x',16)
  a.bar(dark,[s*.24,.74,1.32],[s*.24,.8,1.72],.042,14);a.bar(alloy,[s*.24,.8,1.72],[s*.24,.76,2.06],.022,12)
  for(const [y,z] of [[.74,1.32],[.76,2.06]])a.cyl(steel,s*.24,y,z,.03,.11,'x',12)
  a.wire(black,[[s*.12,.76,1.3],[s*.13,.93,1.5],[s*.15,.93,1.85],[s*.16,.8,2.08]],.014,18)
  a.wire(black,[[s*.07,.76,1.3],[s*.08,.98,1.52],[s*.1,.98,1.85],[s*.11,.8,2.08]],.014,18)
 }
 a.cyl(olive,0,.66,1.72,.05,.68,'x',16);a.box(trim,0,.67,2.14,.98,.17,.07,.012)
 mesh(a,arms,'actuator','arms')

 // Кожух трала
 const cover=node('shield',kit.root,0,0,2.5,[0,.98,.62]),k=new Parts()
 const arc=[[-.36,.52],[-.3,.78],[-.1,.93],[.14,.92],[.3,.8]]
 for(let i=0;i<4;i++){const [z,y]=arc[i],[z2,y2]=arc[i+1],l=Math.hypot(z2-z,y2-y);k.box(i%2?light:olive,0,(y+y2)/2,(z+z2)/2,1.94,.028,l+.02,.004,[Math.atan2(y-y2,z2-z),0,0])}
 for(const x of [-.7,-.35,0,.35,.7])for(let i=0;i<4;i++){const [z,y]=arc[i],[z2,y2]=arc[i+1];k.bar(trim,[x,y+.024,z],[x,y2+.024,z2],.018,8)}
 for(const s of [-1,1]){k.hull(olive,.03,[[-.36,.45],[.06,.38],[.3,.56],[.31,.8],[.14,.93],[-.1,.94],[-.31,.79]],.005,s*.985);for(const [z,y] of [[-.22,.56],[.2,.62],[0,.84]])k.cyl(steel,s*1.005,y,z,.018,.02,'x',6)}
 for(let i=-9;i<=9;i++)k.box(rubber,i*.102,.43,-.365,.096,.24,.012,.001)
 mesh(k,cover,'body','shield')

 // Вал с цепями и бойками
 const flail=node('flail',kit.root,0,.6,2.5,[0,0,.98]),f=new Parts(),anchors=[]
 f.cyl(0x54585a,0,0,0,.085,1.86,'x',24);for(const s of [-1,1]){f.cyl(trim,s*.94,0,0,.14,.05,'x',24);f.cyl(steel,s*.975,0,0,.05,.05,'x',16);for(let i=0;i<6;i++)f.cyl(steel,s*.968,.1*Math.cos(i*tau/6),.1*Math.sin(i*tau/6),.014,.02,'x',6)}
 for(let i=0;i<32;i++){
  const x=-.86+i*.0555,t=((i*5)%9-4)*.13
  f.box(steel,x,-.1*Math.cos(t),.1*Math.sin(t),.018,.055,.05,.003,[-t,0,0])
  const n=node('chain_'+i,flail,x,-.115*Math.cos(t),.115*Math.sin(t));n.rotation.x=-t;anchors.push(n)
 }
 mesh(f,flail,'actuator','rotor')
 const chain=new Parts()
 for(let i=0;i<7;i++)chain.add(new T.TorusGeometry(.021,.0068,5,10).scale(.72,1.25,1),alloy,0,-.02-i*.039,0,[0,i%2?tau/4:0,0])
 chain.hull(0x3b3e40,.05,[[-.03,-.05],[.03,-.05],[.042,.035],[.014,.055],[-.014,.055],[-.042,.035]],.006,0,-.335,0)
 instances(chain,anchors,'actuator','chains')

 return finish((d,t,o)=>roll(d,o))
}
