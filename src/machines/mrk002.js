// МРК-002-БГ-57. По фото показного образца в пустынной окраске.
// Подвижный модуль — единый внешний макет. Пивоты для показа в витрине.
import {assembly,Parts,sides,tau,black,steel,alloy,dark,rubber,camo} from './slambot.js'
import {tracked} from './robas.js'

export function station(kit,{color,trim,y,z,reach,compact=false}) {
  const {node,nodes,mesh,root}=kit
  const turret=node('turret_yaw',root,0,y,z,[0,.63,0]),housing=new Parts()
  nodes.turret=turret
  housing.cyl(dark,0,.031,0,.362,.068,'y',32)
  housing.cyl(trim,0,.086,0,.328,.058,'y',32)
  housing.cyl(color,0,.136,0,.279,.073,'y',28)
  housing.box(color,0,.221,0,.449,.162,.428,.027)
  housing.box(dark,0,.26,-.207,.352,.158,.111,.012)
  for(let i=0;i<12;i++){
    const a=i*tau/12
    housing.cyl(steel,.298*Math.cos(a),.12,.298*Math.sin(a),.012,.018,'y',6)
  }
  for(const [s] of sides){
    housing.hull(color,.084,[[-.189,.195],[.18,.195],[.173,.44],[.108,.533],[-.102,.533],[-.189,.382]],.011,s*.167)
    housing.cyl(trim,s*.224,.423,0,.087,.049,'x',20)
    housing.cyl(dark,s*.251,.423,0,.049,.02,'x',14)
    housing.cyl(steel,s*.267,.423,0,.026,.016,'x',6)
  }
  housing.box(trim,-.323,.35,-.066,.191,.318,.368,.013)
  housing.box(color,-.323,.513,-.066,.214,.044,.392)
  housing.box(dark,-.327,.358,.124,.123,.047,.029)
  for(const z of [-.193,.054])housing.box(dark,-.422,.363,z,.012,.295,.026)
  housing.wire(black,[[.157,.131,-.208],[.271,.264,-.268],[.342,.39,-.243],[.34,.458,-.152]],.014)
  mesh(housing,turret,'actuator','module')

  const camera=node('camera',turret,.34,.461,.013),eyes=new Parts()
  eyes.box(color,0,0,0,.238,.244,.372,.018)
  eyes.box(trim,0,.125,.051,.271,.026,.504,.005,[-.045,0,0])
  eyes.box(compact?black:trim,0,0,.184,.208,.173,.031,.008)
  eyes.eye(.039,.006,.21,.046,16);eyes.eye(-.056,.023,.205,.025,12)
  eyes.cyl(black,-.055,-.045,.206,.017,.035,'z',10)
  for(let j=0;j<5;j++)eyes.box(dark,.121,-.066,j*.042-.094,.012,.049,.018,0)
  mesh(eyes,camera,'sensor','optics')

  const gun=node('gun_pitch',turret,0,.431,0),model=new Parts()
  nodes.gun=gun
  model.box(black,0,.009,-.018,.123,.124,.556,.009)
  model.box(dark,0,.081,-.029,.132,.036,.522,.008)
  model.box(trim,0,-.07,.094,.187,.049,.528,.009)
  model.cyl(black,0,.017,(reach+.182)/2,.022,reach-.182,'z',16,.016)
  model.cyl(dark,0,.017,.351,.037,.232,'z',16)
  for(const z of [.261,.31,.439,reach-.118])model.cyl(steel,0,.017,z,z<.5?.04:.021,.021,'z',14)
  model.cyl(dark,0,.017,reach-.048,.024,.096,'z',14,.031)
  model.cyl(black,0,.017,reach,.021,.004,'z',12)
  model.box(dark,0,.059,reach-.182,.019,.067,.027,.003)
  model.bar(dark,[-.061,.023,-.041],[-.249,.059,-.041],.048,8)
  mesh(model,gun,'actuator','payload')
  nodes.muzzle=node('muzzle_1',gun,0,.017,reach+.002)
  nodes.eject=node('eject_1',gun,-.067,-.008,-.016)
  return (o)=>{
    turret.rotation.y=o.yaw??o.turret??0
    gun.rotation.x=-(o.pitch??.015)
  }
}

export function aerials(kit,x,y,z,h){
  const {node,mesh,root,nodes}=kit
  const array=node('radio',root,0,y,z,[0,.23,-.49])
  const antennas=sides.map(([s,k],i)=>{
    const a=node('antenna_'+(i+1),array,s*x),p=new Parts()
    p.cyl(dark,0,.044,0,.035,.092,'y',10)
    for(let i=0;i<5;i++)p.cyl(steel,0,.018+i*.016,0,.038,.006,'y',10)
    p.cyl(black,0,(h+.087)/2,0,.008,h-.087,'y',8,.004)
    p.cyl(dark,0,h,0,.007,.022,'y',8)
    mesh(p,a,'comms','whip_'+k)
    return a
  })
  nodes.antenna=antennas[0]
  return (d,t)=>antennas.forEach((a,i)=>{
    a.rotation.x=.049*Math.sin(d*1.9+t*3+i)
    a.rotation.z=.032*Math.sin(d*2-t*2+i)
  })
}

export function makeWolf(opts={}){
  const kit=assembly('mrk002','Рис. 7.8, фото Волк-2 (Army Guide). Габариты 3 × 1,8 × 1,4 м, ход катков и детали корпуса условны.',1,.38)
  const {node,nodes,root,mesh,label,instances,finish}=kit
  const sand=0xb1a078,trim=0x897859,body=node('body'),p=new Parts(),pins=[],units=[]
  p.hull(camo,1.142,[[-1.434,.42],[-1.152,.237],[1.027,.237],[1.433,.494],[1.434,.643],[-1.434,.643]],.021)
  p.box(trim,0,.607,-.018,1.699,.048,2.853,.012)
  p.hull(camo,1.573,[[-1.387,.626],[1.397,.626],[1.188,.731],[-1.292,.731]],.016)
  p.box(camo,0,.735,.211,1.355,.018,1.899)
  p.box(trim,0,.73,1.177,.256,.123,.157)
  p.box(black,0,.749,1.26,.16,.063,.023)
  for(const s of [-1,1]){
    p.cyl(dark,s*.046,.748,1.274,.027,.019,'z',14)
    p.cyl(alloy,s*.046,.748,1.286,.015,.01,'z',14)
    p.wire(trim,[[s*.463,.706,1.224],[s*.463,.772,1.22],[s*.341,.772,1.22],[s*.341,.706,1.224]],.009,10)
  }
  p.box(dark,0,.52,1.432,.283,.102,.031)
  for(const s of [-1,1])for(let j=0;j<5;j++)p.cyl(steel,s*(.201+j*.078),.531,1.434,.01,.008,'z',6)
  for(let j=-3;j<=3;j++)p.box(trim,j*.035,.516,1.448,.016,.081,.019,0)
  p.box(camo,0,.777,-.93,1.345,.132,.853,.015)
  p.box(dark,0,.786,-1.361,.762,.094,.025)
  for(let j=-8;j<=8;j++)p.box(sand,j*.043,.786,-1.38,.022,.089,.023,0)
  for(const [s,k] of sides){
    const pivot=node('drive_'+k,root,s*.73,0,0,[s*.592,0,0])
    const front=[1.286,.374],back=[-1.286,.374]
    units.push({pivot,key:k,front,back,lower:Array.from({length:6},(_,i)=>[.915-i*.366,.023])})
    const frame=new Parts()
    frame.box(dark,0,.386,0,.202,.095,2.594)
    for(const z of [front[0],back[0]])frame.cyl(dark,-s*.117,.374,z,.088,.236,'x')
    for(const z of [-.67,0,.67]){
      frame.cyl(dark,0,.466,z,.069,.216,'x',14)
      frame.cyl(trim,0,.466,z,.044,.239,'x',12)
    }
    mesh(frame,pivot,'actuator','carrier_'+k)
    p.hull(camo,.213,[[-1.449,.589],[-1.317,.587],[1.389,.599],[1.431,.644],[-1.449,.644]],.009,s*.766)
    p.hull(camo,.199,[[-1.517,.362],[-1.498,.362],[-1.413,.618],[-1.449,.627]],.006,s*.766)
    p.box(trim,s*.85,.62,-.012,.045,.067,2.85)
    for(let j=0;j<11;j++)pins.push(node('pin_'+pins.length,body,s*.875,.621,-1.304+j*.258))
    for(const z of [.673,1.026]){
      p.box(sand,s*.376,.751,z,.427,.025,.292,.007)
      p.box(trim,s*.376,.764,z-.105,.184,.016,.041)
      p.cyl(steel,s*.376,.781,z-.117,.013,.188,'x',10)
      for(const x of [.208,.543])for(const dz of [-.11,.11])p.cyl(steel,s*x,.769,z+dz,.008,.009,'y',6)
    }
    p.box(camo,s*.743,.773,-.982,.115,.261,.781,.01)
    for(const z of [-1.211,-.754]){
      p.box(trim,s*.597,.85,z,.094,.024,.05)
      p.cyl(steel,s*.568,.863,z,.009,.009,'y',6)
    }
    p.box(dark,s*.802,.786,-1.009,.016,.166,.56)
    for(let j=0;j<5;j++)p.box(sand,s*.824,.719+j*.033,-1.009,.055,.017,.573,0,[0,0,-s*.41])
    p.wire(trim,[[s*.46,.657,1.372],[s*.46,.62,1.468],[s*.53,.62,1.468],[s*.53,.657,1.372]],.018,10)
    p.wire(trim,[[s*.567,.646,-1.372],[s*.567,.635,-1.461],[s*.494,.635,-1.461],[s*.494,.646,-1.372]],.017,10)
  }
  // Назначение цилиндрического элемента по фотографии не устанавливается.
  p.cyl(trim,.656,.765,.714,.11,.087,'y',24)
  p.cyl(sand,.656,1.051,.714,.087,.515,'y',24)
  p.cyl(trim,.656,1.303,.714,.09,.021,'y',24)
  p.cyl(sand,.656,1.321,.714,.081,.016,'y',24)
  p.cyl(trim,.656,.843,.714,.092,.023,'y',24)
  mesh(p,body,'body','hull')
  instances(new Parts().cyl(steel,0,0,0,.012,.014,'x',6),pins,'body','bolts')
  const move=tracked(kit,{units,width:.321,depth:.046,r:.181,count:68,metal:true,color:sand,roadR:.149})
  const arms=[],struts=new Parts()
  struts.cyl(trim,0,-.057,0,.023,.116,'y',10)
  struts.cyl(dark,0,0,0,.037,.054,'x',10)
  const rods=[]
  for(const u of units)for(const [j,w] of u.roads.entries()){
    const x=(u.key==='L'?1:-1)*.116
    const a=node('susp_'+u.key+(j+1),u.pivot,x,.377,w.position.z)
    arms.push(a)
    rods.push(node('shaft_'+u.key+(j+1),u.pivot,x,w.position.y,w.position.z))
  }
  instances(struts,arms,'actuator','suspension')
  instances(new Parts().cyl(steel,0,.096,0,.014,.201,'y',8),rods,'actuator','plungers')
  const ctrl=node('computer',root,0,.838,-.965,[0,.283,-.589]),pc=new Parts()
  pc.box(camo,0,.035,0,1.092,.086,.624)
  for(const s of [-1,1]){
    pc.box(dark,s*.254,.077,0,.435,.017,.503)
    for(let i=0;i<12;i++)pc.box(trim,s*.254,.09,i*.04-.221,.431,.019,.024,0,[.28,0,0])
  }
  mesh(pc,ctrl,'control','electronics')
  const turn=station(kit,{color:camo,trim:sand,y:.745,z:-.128,reach:1.383})
  const sway=aerials(kit,.608,.835,-1.178,.55)
  label(nodes.camera,'sensor','Оптический блок','Передаёт изображение оператору','Оптикалық блок','Optics')
  label(nodes.turret,'actuator','Поворотный модуль','Поворачивает оборудование','Айналмалы модуль','Rotating module')
  label(nodes.sprocket_L,'actuator','Ведущее колесо','Движет гусеничную ленту','Жетекші дөңгелек','Drive sprocket')
  label(ctrl,'control','Бортовой компьютер','Обрабатывает команды','Борттық компьютер','Onboard computer')
  label(nodes.antenna,'comms','Антенны','Поддерживают связь','Антенналар','Antennas')
  return finish((d,t,o)=>{
    move(d,o);turn(o);sway(d,t)
    units.forEach((u,i)=>u.roads.forEach((w,j)=>{rods[i*6+j].position.y=w.position.y}))
  })
}
