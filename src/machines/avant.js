// AvantGuard Mk 1. Показной вариант с задней панелью и решётчатыми бортами.
import {assembly,Parts,sides,steel,dark,black} from './slambot.js'
import {tracked} from './robas.js'
import {station,aerials} from './mrk002.js'

const sand=0xae9c7a,shade=0x766855,edge=0xb9a885,red=0x96232a
export function makeAvant(opts={}){
  const kit=assembly('avant','Рис. 7.8 и фото G-NIUS AvantGuard Mk 1 (Army Guide). Габариты, расположение датчиков и конструкция панели условны.',1.16,.44)
  const {node,nodes,root,mesh,label,instances,finish}=kit
  const body=node('body'),p=new Parts(),mounts=[],units=[]
  p.hull(sand,1.146,[[-1.511,.612],[-1.189,.314],[1.262,.314],[1.548,.579],[1.548,.909],[-1.511,.909]],.032)
  p.box(shade,0,.859,0,1.89,.085,3.044,.014)
  p.box(sand,0,.916,0,1.879,.066,3.049,.014)
  p.hull(sand,1.212,[[-1.466,.94],[1.475,.94],[1.125,1.166],[-1.312,1.166]],.021)
  p.box(shade,0,1.169,-.091,1.112,.042,2.294)
  p.box(sand,0,1.195,-.097,1.079,.023,2.271)
  // Носовой обтекатель и жалюзи.
  p.hull(sand,.94,[[.273,1.199],[1.159,1.141],[.999,1.357],[.502,1.357]],.018)
  p.box(dark,0,1.369,.721,.898,.045,.582,.009)
  for(let i=0;i<4;i++)p.box(shade,0,1.004+i*.039,1.396-i*.06,.985,.024,.071,.005,[.59,0,0])
  for(const [s,k] of sides){
    const drive=node('drive_'+k,root,s*.776,0,0,[s*.684,0,0])
    units.push({pivot:drive,key:k,front:[1.137,.405],back:[-1.137,.405]})
    for(let i=0;i<4;i++)p.cyl(dark,s*.592,.405,1.137-i*.758,.118,.194,'x')
    p.box(sand,s*.55,.691,1.426,.158,.334,.276)
    for(let j=0;j<3;j++)p.cyl(steel,s*.551,.59+j*.093,1.568,.014,.016,'z',6)
    for(let j=0;j<3;j++)p.box(shade,s*.307,1.222+j*.044,1.127-j*.034,.257,.018,.056,.004,[.24,0,0])
    p.box(shade,s*.494,1.232,.778,.027,.119,.333)
    for(let j=0;j<3;j++)p.box(edge,s*.514,1.191+j*.038,.778,.024,.018,.306,.003)
    // Пространственная ферма на полке. Крепёж движется вместе с ограждением.
    const guards=new Parts(),rail=node('guard_'+k,root,s*.894,.944,0,[s*.399,.384,0])
    for(const y of [.027,.223])guards.box(sand,0,y,-.009,.06,.047,2.945,.007)
    for(let j=0;j<=12;j++){
      const z=-1.449+j*.24
      guards.box(sand,0,.126,z,.051,.213,.039,.006)
      mounts.push(node('fastener_'+mounts.length,rail,s*.033,.218,z))
    }
    for(const z of [-1.393,-.664,.641,1.369]){
      guards.bar(edge,[0,.221,z],[-s*.186,.015,z+.038],.021)
      guards.box(shade,-s*.082,.015,z,.223,.036,.083)
    }
    guards.bar(sand,[0,.022,1.469],[0,.223,1.418],.03)
    mesh(guards,rail,'body','fence_'+k)
    for(const z of [-1.119,-.71,-.301,.108,.517,.926]){
      p.box(shade,s*.632,1.029,z,.045,.145,.376,.009)
      p.box(sand,s*.656,1.037,z,.025,.116,.351)
      for(const dz of [-.14,.14])p.cyl(steel,s*.671,1.039,z+dz,.01,.013,'x',6)
    }
    // Красные наружные буксирные элементы.
    for(const a of [-1,1]){
      p.box(shade,s*.389,.647,a*1.52,.117,.142,.105,.014)
      p.cyl(dark,s*.389,.644,a*1.573,.024,.171,'x',12)
      p.wire(red,[[s*.327,.644,a*1.572],[s*.313,.605,a*1.656],[s*.389,.579,a*1.686],
        [s*.465,.605,a*1.656],[s*.451,.644,a*1.572]],.022,12)
    }
    p.box(black,s*.502,.797,-1.519,.11,.073,.039)
    p.box(red,s*.503,.796,-1.543,.086,.047,.017)
    p.wire(dark,[[s*.677,.947,-1.432],[s*.656,1.211,-1.508],[s*.597,1.321,-1.527]],.022,9)
  }
  for(const s of [-1,1]){
    p.box(dark,s*.512,.793,1.564,.131,.064,.031)
    p.box(0xabc0cf,s*.512,.795,1.584,.087,.037,.018)
    p.cyl(shade,s*.494,.949,-1.157,.045,.051,'y')
  }
  p.box(shade,0,.697,1.582,.569,.175,.198,.022)
  p.box(black,0,.695,1.681,.413,.121,.027)
  for(let j=-4;j<=4;j++)p.bar(steel,[j*.039,.649,1.702],[j*.04,.739,1.702],.006,6)
  p.cyl(red,0,.573,1.671,.026,.298,'x',10)
  for(const s of [-1,1])p.box(shade,s*.129,.613,1.658,.026,.118,.064)
  mesh(p,body,'body','hull')
  instances(new Parts().cyl(steel,0,0,0,.012,.011,'x',6),mounts,'body','bolts')
  const move=tracked(kit,{units,width:.405,depth:.058,r:.376,count:58,color:0x635b4c,tires:true})

  const ctrl=node('computer',root,0,1.204,-.618,[0,.35,-.427]),pc=new Parts()
  pc.box(shade,0,.049,0,.741,.115,.791)
  pc.box(sand,0,.109,0,.689,.034,.763)
  for(const s of [-1,1]){
    pc.box(black,s*.163,.128,0,.282,.022,.608)
    for(let i=0;i<13;i++)pc.box(shade,s*.163,.147,i*.044-.264,.273,.024,.026,0,[.23,0,0])
  }
  mesh(pc,ctrl,'control','computer_case')
  // Панель показана без предположения о её назначении.
  const rear=node('rear_panel',body,0,1.363,-1.498),panel=new Parts()
  panel.box(shade,0,0,0,1.432,.37,.09,.016)
  panel.box(0x484741,0,0,-.048,1.348,.292,.022)
  for(const x of [-.666,-.333,0,.333,.666])panel.box(sand,x,0,-.064,.019,.308,.017,.003)
  for(const s of [-1,1]){
    panel.bar(shade,[s*.452,-.317,.242],[s*.452,0,0],.036)
    panel.box(sand,s*.452,0,.063,.069,.314,.042)
  }
  mesh(panel,rear,'body','panel')
  const mast=node('mast',root,.471,1.187,-.297,[.356,.471,-.071]),optic=new Parts()
  optic.cyl(shade,0,.064,0,.092,.14)
  optic.cyl(dark,0,.455,0,.059,.763,'y',20,.049)
  for(const y of [.146,.744,.817])optic.cyl(black,0,y,0,.066,.037)
  optic.cyl(black,0,.902,0,.099,.166,'y',24)
  optic.cyl(dark,0,.999,0,.107,.045,'y',24)
  optic.eye(0,.914,.094,.053)
  mesh(optic,mast,'sensor','head')
  node('cam_mast',mast,0,.914,.123)
  const eye=new Parts()
  eye.box(black,0,1.273,1.086,.24,.145,.122)
  eye.eye(0,1.272,1.136,.053)
  eye.box(shade,0,1.355,1.124,.262,.023,.17)
  mesh(eye,body,'sensor','cam_front')
  const turn=station(kit,{y:1.391,z:.717,color:sand,trim:shade,reach:1.109,compact:true})
  const sway=aerials(kit,.492,1.191,-1.128,.711)
  label(nodes.camera,'sensor','Камера модуля','Передаёт изображение оператору','Модуль камерасы','Module camera')
  label(nodes.turret,'actuator','Дистанционный модуль','Выполняет команды оператора','Қашықтан басқарылатын модуль','Remote module')
  label(nodes.wheel_L2,'actuator','Колёса с лентой','Обеспечивают движение','Шынжырлы дөңгелектер','Tracked wheels')
  label(ctrl,'control','Бортовой компьютер','Обрабатывает команды','Борттық компьютер','Onboard computer')
  label(nodes.antenna,'comms','Антенны','Принимают радиосигнал','Антенналар','Antennas')
  return finish((d,t,o)=>{move(d,o);turn(o);sway(d,t)})
}
