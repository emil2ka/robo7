// Crusher, исследовательский вариант. sus = [L1,L2,L3,R1,R2,R3], от носа к корме.
import {assembly, Parts, sides, tau, black, rubber, dark, alloy, steel, lens} from './slambot.js'

const paint=0x343630,trim=0x4b4a41,boot=0x292825, rim=0x7b715f
const radius=.64, span=1.71, track=1.185
function tire(){
  const p=new Parts()
  p.turn(rubber,0,0,0,[[.313,-.19],[.44,-.245],[.52,-.237],[.59,-.189],[.601,-.14],[.601,.14],
    [.59,.189],[.52,.237],[.44,.245],[.345,.22],[.317,.193]],36)
  // Грунтозацепы ступенчатой формы на обеих плечевых дорожках.
  for(let i=0;i<26;i++)for(const s of [-1,1]){
    const a=(i+.24*s)*tau/26
    p.box(boot,s*.103,.6074*Math.cos(a),.6074*Math.sin(a),.242,.054,.085,0,[a,s*.43,0])
    p.box(boot,s*.209,.56147*Math.cos(a),.56147*Math.sin(a),.077,.108,.078,0,[a,s*.22,-s*.49])
  }
  p.cyl(dark,0,0,0,.333,.36,'x',28)
  p.turn(rim,0,0,0,[[.16,.174],[.283,.162],[.312,.213],[.337,.216],[.342,.236],
    [.311,.24],[.286,.201],[.24,.196],[.218,.21],[.16,.22]],32)
  p.cyl(trim,.192,0,0,.184,.061,'x',24).cyl(rim,.228,0,0,.106,.035,'x')
  for(let j=0;j<12;j++){
    const a=j*tau/12
    p.cyl(dark,.213,.252*Math.cos(a),.252*Math.sin(a),.025,.038,'x',6)
    if(j%2===0)p.cyl(dark,.248,.076*Math.cos(a),.076*Math.sin(a),.011,.017,'x',6)
    p.cyl(steel,.235,.252*Math.cos(a),.252*Math.sin(a),.015,.013,'x',6)
  }
  return p
}

export function makeCrusher(opts={}) {
  const {node,nodes,root,mesh,instances,finish,label}=assembly('crusher',
    'Рис. 7.8 и фото NREC/CMU, 2006. Масштаб по условной длине 5 м, ход подвески и компоновка датчиков условны.',1.6,.36)
  const body=node('body'),p=new Parts(),pins=[]
  p.hull(paint,1.775,[[-2.265,.83],[-1.86,.493],[1.54,.493],[2.15,.848],[1.22,1.389],[-1.87,1.395],[-2.265,1.22]],.04)
  p.hull(dark,1.67,[[-2.06,.623],[-1.72,.433],[1.52,.433],[2.18,.827],[2.1,.86],[-2.07,.76]],.021)
  p.box(dark,0,1.39,-.31,1.748,.043,3.1)
  for(const [s,k] of sides){
    p.box(trim,.46*s,1.417,-.972,.817,.067,1.662,.019)
    p.box(dark,.46*s,1.454,-1.012,.621,.024,1.21)
    for(let j=0;j<17;j++)p.box(paint,.46*s,1.474,-1.55+j*.067,.6,.03,.038,0,[.32,0,0])
    // Щеки, закрывающие точки подвеса между колёсами.
    for(const z of [-.855,.855]){
      p.hull(paint,.322,[[-.124,.608],[.124,.608],[.138,.954],[.329,1.32],[.294,1.428],[-.294,1.428],[-.329,1.32],[-.138,.954]],.023,s*.999,0,z)
      p.hull(trim,.047,[[-.103,.693],[.103,.693],[.12,1.004],[.255,1.35],[-.255,1.35],[-.12,1.004]],.01,s*1.167,0,z)
      p.cyl(dark,s*1.211,.766,z,.098,.062,'x')
      p.cyl(steel,s*1.248,.766,z,.056,.032,'x',8)
      for(const y of [.888,1.247])for(const a of [-1,1])pins.push(node('bolt_'+pins.length,body,s*1.197,y,z+a*.078))
    }
    p.bar(trim,[s*.792,1.38,1.13],[s*.81,.899,2.422],.076,12)
    p.bar(paint,[s*.783,.672,1.71],[s*.811,.9,2.42],.082,12)
    p.bar(trim,[s*.679,1.386,1.181],[s*.19,.942,2.39],.05,10)
    p.bar(paint,[s*.839,1.168,1.701],[s*.845,1.17,1.1],.065)
    p.bar(dark,[s*.573,.818,2.07],[s*.573,1.02,2.098],.049)
    p.cyl(dark,s*.929,.874,2.429,.119,.028,'x')
    p.cyl(steel,s*.947,.874,2.429,.085,.012,'x',8)
    p.box(dark,s*.573,1.015,2.089,.268,.161,.181)
    p.cyl(alloy,s*.573,1.03,2.192,.062,.056,'z')
    p.cyl(lens,s*.573,1.03,2.222,.047,.01,'z')
    p.box(paint,s*.821,1.021,-2.222,.214,.492,.242)
    p.bar(dark,[s*.699,.69,-2.298],[s*.699,1.219,-2.297],.032)
    p.box(0x5d2023,s*.823,1.115,-2.352,.113,.073,.027)
    for(const z of [-1.66,-.28,.75]){
      p.wire(trim,[[s*.675,1.427,z-.087],[s*.675,1.503,z-.075],[s*.675,1.503,z+.075],[s*.675,1.427,z+.087]],.016,8)
    }
  }
  p.box(dark,0,1.393,1.275,.446,.124,.182)
  for(const s of [-1,1]){
    p.cyl(black,s*.111,1.386,1.37,.045,.057,'z')
    p.cyl(lens,s*.111,1.386,1.401,.031,.016,'z')
    for(const y of [.704,1.166])p.cyl(steel,s*1.203,y,.855,.022,.016,'x',6)
  }
  p.cyl(paint,0,.874,2.429,.153,1.852,'x',24)
  p.cyl(trim,0,1.35,1.318,.077,1.694,'x')
  p.box(black,0,.98,-2.269,1.304,.55,.034)
  for(let i=-11;i<=11;i++)p.box(trim,i*.053,.98,-2.301,.015,.533,.047,0)
  for(const y of [.718,1.24])p.cyl(paint,0,y,-2.314,.038,1.409,'x',10)
  mesh(p,body,'body','hull')
  instances(new Parts().cyl(steel,0,0,0,.019,.019,'x',6),pins,'body','fasteners')

  const wheels=[],arms=[],struts=[],shafts=[],pivots=[]
  const arm=new Parts(),upper=new Parts(),lower=new Parts(),sleeves=[]
  const sleeve=new Parts().cyl(steel,0,0,0,.035,.391,'y',10)
  for(const x of [-.059,.059])arm.bar(trim,[x,0,0],[x,-.16,.71],.048,8)
  arm.cyl(dark,0,0,0,.092,.267,'x',12).cyl(steel,0,-.16,.71,.087,.292,'x',12)
  upper.cyl(dark,0,-.154,0,.046,.309,'y',10).cyl(trim,0,-.279,0,.054,.047,'y',10)
  lower.cyl(alloy,0,.16,0,.027,.32,'y',10)
  for(const [s,k] of sides){
    const group=node('drive_'+k,root,s*track,0,0,[s*.93,0,0])
    for(let i=0;i<3;i++){
      const z=(1-i)*span,f=i===2?-1:1,id=k+(i+1),x=-s*.285
      const w=node('wheel_'+id,group,0,radius,z)
      if(s<0)w.rotation.set(0,Math.PI,0,'YXZ')
      const pivot=node('susp_'+id,group,x,.8,z-f*.71)
      if(f<0)pivot.rotation.set(0,Math.PI,0,'YXZ')
      const a=node('shock_'+id,group,x,1.261,z-f*.278),b=node('rod_'+id,group,x,radius,z)
      wheels.push(w);arms.push(pivot);struts.push(a);shafts.push(b)
      const mid=node('sleeve_'+id,group)
      sleeves.push(mid)
      pivots.push({w,pivot,a,b,mid,f})
    }
  }
  instances(tire(),wheels,'actuator','wheel_set')
  instances(arm,arms,'actuator','links')
  instances(upper,struts,'actuator','dampers')
  instances(sleeve,sleeves,'actuator','sleeves')
  instances(lower,shafts,'actuator','pistons')

  const pc=node('computer',root,0,1.413,.518,[0,.45,-.53]),ctrl=new Parts()
  ctrl.box(paint,0,.055,0,1.577,.14,1.186,.025)
  ctrl.box(trim,0,.136,0,1.276,.058,.962)
  for(const s of [-1,1])for(let j=0;j<3;j++)ctrl.cyl(dark,s*.684,.13,j*.392-.392,.038,.038,'y',8)
  mesh(ctrl,pc,'control','electronics')
  const mast=node('mast',root,0,1.575,.453,[0,.89,.21]),post=new Parts()
  post.cyl(trim,0,.06,0,.233,.128,'y',20)
  post.cyl(paint,0,.387,0,.121,.638)
  post.cyl(steel,0,.884,0,.084,.457)
  for(const y of [.165,.626,.709,1.077])post.cyl(dark,0,y,0,y<.75?.139:.102,.048)
  post.wire(black,[[.155,.09,0],[.185,.354,.025],[.15,.761,.009],[.146,1.128,0]],.016)
  mesh(post,mast,'body','lift')
  const cam=node('camera',mast,0,1.213,0),eyes=new Parts()
  eyes.box(trim,0,0,0,1.021,.184,.226,.023)
  eyes.box(dark,0,0,.114,1,.151,.028)
  for(const x of [-.414,-.229,0,.229,.414])eyes.eye(x,0,.143,.055,14)
  eyes.box(paint,0,.107,.045,1.094,.04,.352)
  eyes.cyl(black,0,.174,-.025,.126,.101,'y',24)
  eyes.cyl(lens,0,.25,-.025,.116,.072,'y',24)
  eyes.cyl(trim,0,.299,-.025,.125,.032,'y',24)
  mesh(eyes,cam,'sensor','array')
  const ant=node('antenna_1',root,-.786,1.44,-1.612,[-.43,.33,-.43]),comm=new Parts()
  comm.cyl(dark,0,.072,0,.046,.147).cyl(black,0,.435,0,.012,.634,'y',8,.005)
  mesh(comm,ant,'comms','whip');nodes.antenna=ant
  label(cam,'sensor','Блок камер','Наблюдает за местностью','Камералар блогы','Camera array')
  label(pc,'control','Бортовой компьютер','Обрабатывает данные датчиков','Борттық компьютер','Onboard computer')
  label(wheels[0],'actuator','Колесо','Передаёт тягу грунту','Дөңгелек','Wheel')
  label(arms[1],'actuator','Подвеска','Подстраивается под рельеф','Аспа','Suspension')
  label(ant,'comms','Антенна','Обеспечивает радиосвязь','Антенна','Radio antenna')
  const length=Math.hypot(.71,.16),rest=Math.atan2(-.16,.71)
  return finish((dist,t,o)=>{
    pivots.forEach(({w,pivot,a,b,mid,f},i)=>{
      const travel=Math.max(-.34,Math.min(.32,o.sus?.[i]??0))
      const y=radius+travel, dz=Math.sqrt(length**2-(y-.8)**2)
      w.position.set(0,y,pivot.position.z+f*dz)
      w.rotation.x=(i<3?1:-1)*dist/radius
      pivot.rotation.x=rest-Math.atan2(y-.8,dz)
      b.position.set(a.position.x,y,w.position.z)
      mid.position.lerpVectors(a.position,b.position,.5)
      mid.rotation.x=a.rotation.x=b.rotation.x=Math.atan2(a.position.z-b.position.z,a.position.y-y)
    })
    ant.rotation.x=.053*Math.sin(t*2+dist)
  })
}
