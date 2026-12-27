// Robas. Координаты пути гусеницы — [z,y] в системе соответствующей тележки.
import * as T from 'three'
import {assembly,Parts,sides,tau,black,lens,steel,dark,rubber,alloy} from './slambot.js'

// Путь по касательным. Начало на верхней ветви над задней осью.
// При ходе подвески перестраиваются нижние отрезки и обе дуги охвата.
function path(back,front,r,lower,roller,metal){
  const pieces=[]
  let len=0
  function line(a,b){
    const u=b[0]-a[0],v=b[1]-a[1],l=Math.hypot(u,v)
    if(l>1e-6)pieces.push({start:len,end:len+=l,z:a[0],y:a[1],a:Math.atan2(-v,u),r:0})
  }
  const top=[back[0],back[1]+r]
  let last=top
  // Небольшой провис между поддерживающими роликами.
  if(metal)for(let j=1;j<16;j++){
    const q=[back[0]+(front[0]-back[0])*j/16,top[1]-.011*Math.sin(j*tau/8)**2]
    line(last,q);last=q
  }
  line(last,[front[0],front[1]+r])
  const circles=[[...front,r],...lower.map(([z,y])=>[z,y+roller,roller]),[...back,r]]
  let angle=0,prev
  for(let i=0;i<circles.length;i++){
    const [z,y,radius]=circles[i],next=circles[i+1]
    let end=tau
    if(next){
      const dz=next[0]-z,dy=next[1]-y
      end=Math.PI+Math.atan2(dy,-dz)+Math.asin((radius-next[2])/Math.hypot(dz,dy))
    }
    const edge=a=>[z+radius*Math.sin(a),y+radius*Math.cos(a)]
    if(end<angle){
      // У поднятого катка смежные касательные сходятся под ободом.
      const a=(angle+end)/2,h=radius/Math.cos((angle-end)/2)
      const join=[z+h*Math.sin(a),y+h*Math.cos(a)]
      line(prev,join);prev=join
    }else{
      if(prev)line(prev,edge(angle))
      if(end>angle)pieces.push({start:len,end:len+=radius*(end-angle),z,y,a:angle,r:radius})
      prev=edge(end)
    }
    angle=end
  }
  const floor=Math.min(back[1]-r,front[1]-r,...lower.map(q=>q[1]))
  return {len,floor,at(d,m){
    const s=((d%len)+len)%len
    let j=0
    while(j<pieces.length-1&&s>pieces[j].end)j++
    const p=pieces[j],u=s-p.start,a=p.r?p.a+u/p.r:p.a
    m.makeRotationX(a)
    m.setPosition(0,p.y+(p.r?p.r*Math.cos(a):-u*Math.sin(a)),p.z+(p.r?p.r*Math.sin(a):u*Math.cos(a)))
  }}
}

export function belt(kit,units,{width,depth,count,id='track',metal=false}) {
  const p=new Parts(),pitch=units[0].path.len/count
  p.box(rubber,0,-depth*.18,0,width,.64*depth,pitch*.996,0)
  p.box(metal?0x464440:0x2c2c2b,0,depth*.277,0,width*.96,depth*.446,pitch*.65,0)
  if(metal)p.cyl(steel,0,0,-pitch*.4,pitch*.098,width*1.027,'x',6)
  else p.box(dark,0,-.06*depth,-.4*pitch,width*1.012,.43*depth,pitch*.15,0)
  const links=kit.mesh(p,kit.root,'actuator',id+'_link',count*units.length)
  const m=new T.Matrix4(),base=new T.Matrix4()
  kit.refresh.push(()=>{
    units.forEach(({pivot,path,dist=0},k)=>{
      base.copy(pivot.matrix)
      for(let a=pivot.parent;a!==kit.root;a=a.parent)base.premultiply(a.matrix)
      for(let i=0;i<count;i++){
        path.at(i*path.len/count+dist,m)
        // Край повёрнутого грунтозацепа у перехода с дуги на прямую.
        const e=m.elements
        const corner=Math.abs(e[5])*depth*.5+Math.abs(e[9])*pitch*.325
        e[13]=Math.max(e[13],path.floor-depth*.5+corner)
        links.setMatrixAt(k*count+i,m.premultiply(base))
      }
    })
    links.instanceMatrix.needsUpdate=true;links.computeBoundingBox();links.boundingSphere=null
  })
}

export function tracked(kit,{units,width,depth,r,count,color,roadR=0,metal=false,id='track',tires=false}){
  const wheels=[],roads=[],p=new Parts(),road=new Parts(),R=r-depth*.49
  function disc(g,a,w,big){
    if(tires)g.turn(rubber,0,0,0,[[.71*a,-.48*w],[.86*a,-.481*w],[a,-.413*w],[a,.413*w],[.86*a,.481*w],[.71*a,.48*w]],28)
    else g.cyl(rubber,0,0,0,a,w*.88,'x',big?28:16)
    g.cyl(dark,0,0,0,a*.79,w*.925,'x',big?24:16)
    const n=big?22:14
    for(const s of [-1,1]){
      const x=s*w*.475
      g.cyl(color,x,0,0,a*.66,w*.062,'x',n)
      g.cyl(tires?0x554e42:metal?0x514835:dark,x*1.079,0,0,a*.48,w*.018,'x',n)
      g.cyl(metal?0x897859:color,x*1.114,0,0,a*.308,w*.093,'x',big?16:10)
      g.cyl(tires?0x4a4740:steel,x*1.23,0,0,a*.16,w*.035,'x',8)
      if(tires)for(let i=0;i<14;i++){
        const angle=i*tau/14
        g.cyl(0x383631,x*1.023,a*.731*Math.cos(angle),a*.731*Math.sin(angle),.048*a,.029*w,'x',6)
      }
      if(metal&&!big)for(let i=0;i<6;i++){
        const angle=tau*i/6
        g.cyl(steel,x*1.08,a*.554*Math.cos(angle),a*.554*Math.sin(angle),.059*a,.036*w,'x',6)
      }
      if(big)for(let i=0;i<8;i++){
        const angle=tau*i/8,y=Math.cos(angle),z=Math.sin(angle)
        g.cyl(black,x*1.066,a*.552*y,a*.552*z,(tires?.096:.074)*a,.016*w,'x',8)
        g.cyl(alloy,x*1.21,a*.23*y,a*.23*z,.043*a,.03*w,'x',6)
      }
    }
  }
  disc(p,R,width*.914,true)
  if(roadR)disc(road,roadR,width*.833,false)
  for(const u of units){
    u.path=path(u.back,u.front,r,u.lower||[],roadR+depth/2,metal)
    const key=u.key,prefix=id==='track'?'':id+'_'
    kit.node(prefix+'trackpath_'+key,u.pivot)
    u.hubs=[u.front,u.back].map(([z,y],i)=>{
      const a=kit.node(tires?'wheel_'+key+(i?4:1):prefix+(i?'idler_':'sprocket_')+key,u.pivot,0,y,z)
      wheels.push(a)
      return a
    })
    if(tires){
      u.hubs=[u.hubs[0],...[1,2].map(j=>kit.node('wheel_'+key+(j+1),u.pivot,0,u.front[1],
        u.front[0]+(u.back[0]-u.front[0])*j/3)),u.hubs[1]]
      wheels.push(u.hubs[1],u.hubs[2])
    }
    u.roads=(u.lower||[]).map(([z,y],j)=>{
      const a=kit.node((tires?'wheel_':'road_')+key+(j+1),u.pivot,0,y+roadR+depth/2,z)
      roads.push(a)
      return a
    })
  }
  kit.instances(p,wheels,'actuator',id+'_end_wheels')
  if(roads.length)kit.instances(road,roads,'actuator',id+'_rollers')
  belt(kit,units,{width,depth,count,id,metal})
  return (d,o)=>{
    for(const u of units){
      u.dist=o['dist'+u.key]??d
      for(const a of u.hubs)a.rotation.x=u.dist/r
      const offsets=o['sus'+u.key]
      if(u.roads.length){
        const low=u.lower.map(([z,y],i)=>{
          const a=u.roads[i],dy=Math.min(.105,Math.max(-.105,typeof offsets==='number'?offsets:offsets?.[i]??0))
          a.position.y=y+roadR+depth/2+dy
          a.rotation.x=u.dist/roadR
          return [z,y+dy]
        })
        u.path=path(u.back,u.front,r,low,roadR+depth/2,metal)
      }
    }
  }
}

const green=0x515637,trim=0x64684a
export function makeRobas(opts={}) {
  const kit=assembly('robas','Рис. 7.8 и фотография Robas / Gate Elektronik. Мачта по заданию, размеры и угол подъёма условны.',.57,.31)
  const {root,node,nodes,mesh,label,finish}=kit
  const body=node('body'),p=new Parts(),modules=[],fronts=[]
  const y=.153,front=.29,back=-.549,x=.322
  p.hull(green,.45,[[-.681,.142],[-.58,.094],[.536,.094],[.688,.172],[.667,.259],[.42,.341],[-.633,.345]],.017)
  p.box(dark,0,.331,-.089,.446,.035,1.07)
  p.box(green,0,.352,-.089,.44,.029,1.067)
  p.box(trim,0,.225,-.652,.289,.116,.024)
  p.box(black,0,.225,-.668,.24,.079,.013)
  for(let i=-6;i<=6;i++)p.box(green,i*.018,.225,-.677,.009,.078,.012,.001)
  p.box(black,0,.213,.673,.324,.056,.022)
  p.wire(dark,[[-.151,.19,.669],[-.139,.19,.718],[.139,.19,.718],[.151,.19,.669]],.009,12)
  for(const [s,k] of sides){
    const drive=node('drive_'+k,root,x*s,0,0,[s*.255,0,0])
    modules.push({key:k,pivot:drive,front:[front,y],back:[back,y],
      lower:[.068,-.13,-.328].map(z=>[z,.0145])})
    const flip=node('flipper_'+k,root,.462*s,y,front,[s*.355,.065,.18])
    fronts.push({key:k,pivot:flip,front:[.462,0],back:[0,0]})
    const frame=new Parts(),swing=new Parts()
    frame.box(green,0,y+.035,-.133,.12,.105,.831,.016)
    for(const z of [.068,-.13,-.328]){
      frame.bar(dark,[-s*.078,y+.02,z-.044],[-s*.078,.084,z],.017)
      frame.cyl(steel,-s*.068,.084,z,.016,.05,'x',10)
    }
    frame.box(trim,s*.066,y+.029,-.13,.024,.092,.621)
    frame.box(dark,s*.081,y+.029,-.13,.012,.065,.573)
    for(let i=-2;i<=2;i++)frame.cyl(steel,s*.09,y+.029,i*.098-.13,.012,.011,'x',8)
    for(const z of [front,back]){
      frame.cyl(dark,-s*.112,y,z,.058,.114,'x',14)
      for(const a of [-1,1])p.cyl(steel,s*.196,.367,z+a*.052,.008,.008,'y',6)
    }
    frame.cyl(steel,s*.096,y,front,.059,.091,'x')
    swing.box(green,0,0,.231,.073,.106,.458,.013)
    swing.box(trim,s*.038,0,.231,.009,.069,.303)
    for(let j=0;j<3;j++)swing.cyl(dark,s*.046,0,.137+j*.094,.013,.012,'x',8)
    mesh(frame,drive,'actuator','carrier_'+k);mesh(swing,flip,'actuator','beam_'+k)
    p.box(trim,s*.201,.362,.094,.026,.013,.453)
    for(let j=0;j<3;j++)p.cyl(steel,s*.202,.371,j*.188-.094,.006,.005,'y',6)
    p.box(dark,s*.108,.316,.503,.098,.013,.086,.002,[.32,0,0])
    p.cyl(trim,s*.108,.324,.503,.012,.089,'x',12)
    p.box(green,s*.108,.331,.47,.071,.013,.052,.003,[.32,0,0])
    for(const dx of [-.023,.023])p.cyl(steel,s*.108+dx,.341,.464,.005,.007,'y',6)
    p.bar(dark,[s*.16,.177,-.66],[s*.16,.29,-.661],.012)
    p.box(dark,s*.151,.19,.675,.047,.05,.021)
    p.cyl(steel,s*.153,.24,.676,.011,.023,'z',8)
  }
  mesh(p,body,'body','shell')
  const main=tracked(kit,{units:modules,width:.163,depth:.029,r:.1385,roadR:.055,count:54,color:green})
  const arm=tracked(kit,{units:fronts,width:.101,depth:.022,r:.088,count:36,color:trim,id:'flipper'})
  const cpu=node('computer',root,0,.364,-.419,[0,.17,-.234]),box=new Parts()
  box.hull(green,.417,[[-.2,0],[.2,0],[.136,.07],[-.134,.07]],.009)
  box.box(trim,0,.071,0,.383,.012,.244)
  for(const s of [-1,1]){
    box.box(black,s*.101,.079,0,.141,.008,.194)
    for(let i=0;i<11;i++)box.box(green,s*.101,.086,i*.016-.08,.138,.009,.009,.001,[.23,0,0])
  }
  mesh(box,cpu,'control','processor')
  const ant=node('antenna_1',root,0,.365,-.148,[0,.15,-.1]),radio=new Parts()
  for(const s of [-1,1]){
    radio.cyl(dark,s*.167,.023,0,.023,.051)
    radio.cyl(black,s*.167,.173,0,.012,.263,'y',10,.008)
    radio.cyl(alloy,s*.167,.304,0,.009,.017)
  }
  mesh(radio,ant,'comms','aerials');nodes.antenna=ant
  const mast=node('mast',root,0,.354,.152,[0,.252,0]),post=new Parts()
  post.box(green,0,.031,0,.292,.071,.304,.012)
  post.cyl(dark,0,.074,0,.093,.035,'y',24)
  post.cyl(trim,0,.157,0,.048,.161,'y',16)
  post.cyl(dark,0,.236,0,.061,.026)
  post.wire(black,[[.085,.064,0],[.078,.137,-.027],[.054,.201,-.019],[.04,.249,0]],.006)
  mesh(post,mast,'body','column')
  const cam=node('camera',mast,0,.247,0),optic=new Parts()
  optic.turn(black,0,0,0,[[0,-.003],[.082,-.003],[.091,.011],[.091,.104],[.088,.129],[.075,.155],[.052,.175],[.026,.185],[0,.189]],32,'y')
  optic.cyl(trim,0,.023,0,.094,.02,'y',32)
  optic.eye(0,.102,.086,.044)
  for(const s of [-1,1])optic.cyl(dark,s*.09,.098,0,.027,.014,'x')
  mesh(optic,cam,'sensor','dome')
  const frontEye=new Parts()
  frontEye.box(trim,0,.377,.379,.151,.047,.116)
  frontEye.cyl(black,0,.419,.379,.052,.052,'y',24)
  frontEye.cyl(lens,0,.44,.379,.053,.019,'y',24)
  frontEye.cyl(dark,0,.456,.379,.059,.015,'y',24)
  mesh(frontEye,body,'sensor','forward_sensor')
  label(cam,'sensor','Купольная камера','Передаёт обзор местности','Күмбезді камера','Dome camera')
  label(fronts[0].pivot,'actuator','Флиппер','Помогает преодолевать ступени','Флиппер','Flipper')
  label(modules[1].pivot,'actuator','Гусеница','Перемещает робота','Шынжыр табан','Track')
  label(cpu,'control','Бортовой компьютер','Управляет движением','Борттық компьютер','Onboard computer')
  label(ant,'comms','Антенны','Принимают команды оператора','Антенналар','Antennas')
  return finish((d,t,o)=>{
    main(d,o);arm(d,o)
    for(const {pivot} of fronts)pivot.rotation.x=-(o.flipper??.55)
    cam.rotation.y=o.yaw??0
    ant.rotation.x=.028*Math.sin(t*2.5+d)
  })
}
