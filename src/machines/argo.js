// «Арго», рис. 7.2. Пропорции колёс и носового щита сверены с открытым фото
// https://habr.com/ru/articles/409007/ . Модуль показан только внешним макетом.
import { fieldModel, fieldAerial, fieldLens, fieldWheels } from './kzscout.js'

const green=0x394b36, khaki=0x465640, edge=0x384331, rubber=0x252521
const black=0x161719, iron=0x343635, steel=0x77776d, blue=0x131823
const sides=[-1,1], axles=[1.092,.364,-.364,-1.092]

export function makeArgo(opts={}) {
  const m=fieldModel('argo',[1.85,1.65,3.35],
    'Рис. 7.2, габариты по § 4.2 [доп.], открытое фото на Хабре (409007). ДУ-модуль и пакет трёх труб условны. Тип труб по источникам различается.',opts)
  const {root,group,put,bolts,nodes,label,finish,Parts,folded}=m
  const body=nodes.body=group(root,'body',[0,0,0],[0,.37,0])
  const tub=new Parts(), flange=[], panels=[], prow=[]
  tub.add(folded([
    [.171,.424,-1.262,1.248,.105],[.21,.491,-1.311,1.293,.104,1],
    [.536,.537,-1.492,1.495,.133],[.673,.619,-1.546,1.568,.146],
    [.704,.81,-1.577,1.596,.182],[.725,.816,-1.578,1.598,.182,1]
  ]),edge)
  tub.add(folded([
    [.718,.835,-1.59,1.607,.159],[.75,.841,-1.59,1.607,.161,1],
    [.771,.805,-1.554,1.597,.163,1],[.95,.74,-1.468,1.496,.173],
    [.991,.709,-1.43,1.451,.168,1],[1.006,.682,-1.4,1.42,.147]
  ]),green)
  tub.add(folded([[.713,.846,-1.595,1.61,.16],[.737,.846,-1.595,1.61,.16,1]]),rubber)
  // Скошенная крышка переднего отсека с двумя жалюзийными решётками.
  tub.add(folded([
    [1,.648,.618,1.423,.132],[1.058,.57,.652,1.365,.12],
    [1.087,.532,.687,1.329,.124,1]
  ]),khaki)
  tub.box([0,1.09,1],[.104,.016,.621],green,.007)
  for(const s of sides){
    tub.box([s*.324,1.09,1.052],[.311,.012,.37],edge,.005)
    tub.box([s*.324,1.096,1.052],[.28,.009,.336],black,.004)
    for(let j=0;j<11;j++) tub.box([s*.324,1.103,.904+j*.029],[.262,.014,.011],green,0,[.36,0,0])
    // Полки с наружной завальцовкой и швом у корпуса.
    tub.box([s*.792,.721,-.031],[.262,.032,2.962],green,.013)
    tub.rod([s*.918,.723,-1.501],[s*.918,.723,1.443],.009,edge)
    tub.rod([s*.829,.745,-1.4],[s*.829,.745,1.38],.007,steel)
    for(let j=0;j<10;j++)flange.push([s*.87,.74,-1.356+j*.3])
    for(let j=0;j<2;j++){
      const z=-1.026+j*.676
      tub.box([s*.789,.873,z],[.035,.249,.653],khaki,.011,[0,0,s*.265])
      for(const dz of [-.283,0,.283]) for(const dy of [-.084,.084])
        panels.push([s*(.808-.267*dy),.873+dy,z+dz])
      tub.box([s*.361,1.015,z],[.516,.025,.604],edge,.01)
      tub.box([s*.361,1.03,z],[.49,.022,.58],green,.009)
      for(const dz of [-.183,.183]) {
        tub.cyl([s*.608,1.04,z+dz],.016,.111,iron,'z',10)
        tub.box([s*.574,1.042,z+dz],[.079,.012,.082],khaki,.004)
      }
      tub.wire([[s*.204,1.04,z-.065],[s*.204,1.076,z-.061],[s*.204,1.076,z+.061],[s*.204,1.04,z+.065]],.009,iron,9)
    }
    // Фары в кожухах и ограждение бампера.
    tub.cyl([s*.591,.849,1.539],.107,.145,edge,'z',20,.091)
    tub.cyl([s*.591,.849,1.617],.088,.024,iron,'z',20)
    tub.cyl([s*.591,.849,1.632],.072,.011,0xa9aa97,'z',20,.06)
    for(const dy of [-.034,0,.034])tub.rod([s*.591-.078,.849+dy,1.642],[s*.591+.078,.849+dy,1.642],.005,black)
    tub.wire([[s*.389,.74,1.615],[s*.709,.745,1.641],[s*.726,.96,1.56],[s*.422,1.028,1.503]],.017,iron,10)
    tub.box([s*.565,.861,-1.541],[.146,.091,.069],iron,.012)
    tub.box([s*.565,.861,-1.58],[.124,.062,.021],0x662b2d,.008)
    tub.ring([s*.346,.68,-1.589],.052,.012,steel,'x',12)
    tub.box([s*.346,.704,-1.574],[.078,.061,.065],iron,.007)
  }
  tub.box([0,.856,-1.54],[.729,.191,.053],edge,.017)
  for(let j=0;j<7;j++)tub.box([0,.791+j*.023,-1.571],[.626,.014,.018],iron)
  for (const s of sides) {
    tub.wire([[s*.418,.924,1.519],[s*.412,.916,1.628],[s*.401,.86,1.646]],.017,iron,6)
    tub.rod([s*.597,.984,.732],[s*.597,1.019,.732],.017,steel)
    tub.wire([[s*.672,.993,.294],[s*.691,1.043,.301],[s*.691,1.043,.567],[s*.672,.993,.573]],.013,iron,12)
    tub.box([s*.775,.874,.573],[.027,.132,.46],edge,.01,[0,0,s*.265])
    for(let j=0;j<10;j++)tub.box([s*.791,.876,.399+j*.039],[.017,.095,.018],iron,0,[.26,0,s*.265])
  }
  put(body,'bathtub','body',tub)
  bolts(body,flange,.009)
  bolts(body,panels,.012,'x')
  const shield=group(root,'belly',[0,0,0],[0,0,.815])
  const plate=new Parts()
  plate.box([0,.163,0],[.828,.034,2.533],iron,.012)
  plate.box([0,.447,1.461],[.906,.687,.035],green,.014,[.564,0,0])
  plate.box([0,.902,1.65],[.924,.363,.044],edge,.017)
  for(const s of sides){
    for(const dy of [-.25,0,.25])
      plate.cyl([s*.405,.447+dy*.845,1.485+dy*.535],.014,.017,steel,[Math.PI/2+.564,0,0],6)
    for(const y of [.76,1.047])prow.push([s*.41,y,1.674])
    for(const z of [-1,0,1])plate.box([s*.29,.144,z],[.055,.021,.532],iron,.007)
  }
  put(shield,'skid_plate','body',plate)
  bolts(shield,prow,.011,'z')
  const ax=new Parts()
  for(const z of axles){
    ax.cyl([0,.329,z],.062,1.32,iron,'x',12)
    for(const s of sides)ax.cyl([s*.536,.329,z],.113,.115,edge,'x',12,.091)
  }
  put(root,'axles','actuator',ax)
  const {roll,spread}=fieldWheels(m,{r:.34,width:.349,x:.747,zs:axles,rows:16,chunky:true})

  const turret=nodes.turret=group(root,'turret_yaw',[0,1.006,.255],[0,.89,.135])
  const base=new Parts()
  base.cyl([0,.024,0],.404,.047,edge,'y',32)
  base.cyl([0,.06,0],.35,.036,iron,'y',32)
  base.cyl([0,.091,0],.331,.032,black,'y',32)
  base.box([0,.126,0],[.754,.047,.48],iron,.017)
  for(const s of sides){
    base.box([s*.228,.25,-.008],[.051,.241,.296],black,.019)
    base.cyl([s*.23,.368,0],.108,.073,iron,'x',16)
    base.cyl([s*.258,.368,0],.072,.037,black,'x',16)
    base.cyl([s*.275,.368,0],.036,.015,steel,'x',12)
  }
  base.wire([[-.292,.058,-.139],[-.333,.201,-.273],[-.224,.335,-.327],[-.117,.372,-.21]],.012,rubber)
  put(turret,'turntable','actuator',base)
  const gun=nodes.gun=group(turret,'gun_pitch',[0,.368,0])
  const cradle=new Parts()
  cradle.box([0,0,-.035],[.397,.275,.529],black,.023)
  cradle.box([0,.139,-.035],[.408,.028,.535],iron,.009)
  cradle.box([0,-.056,-.307],[.35,.12,.033],iron,.012)
  cradle.box([-.332,-.114,.006],[.176,.23,.31],iron,.013)
  cradle.box([-.332,.004,.006],[.184,.026,.319],black,.008)
  for(const dz of [-.097,.097])cradle.box([-.332,-.11,dz],[.185,.203,.019],black,.004)
  // Внешний силуэт ПКТ и общий блок из трёх закрытых труб.
  cradle.box([-.222,.092,0],[.089,.051,.255],iron,.009)
  cradle.box([-.302,.061,0],[.126,.104,.419],black,.011)
  cradle.box([-.298,.118,0],[.109,.023,.357],iron,.007)
  cradle.box([-.302,.044,-.231],[.088,.092,.065],iron,.009)
  cradle.cyl([-.302,.067,.497],.024,.631,iron,'z',14,.018)
  cradle.cyl([-.302,.067,.798],.022,.076,black,'z',14,.034)
  cradle.cyl([-.302,.067,.836],.023,.002,black,'z',14)
  cradle.cyl([-.302,.027,.341],.015,.304,iron,'z',12)
  cradle.box([-.302,.043,.498],[.046,.071,.037],black,.005)
  for(const z of [.256,.275,.294,.492,.73])cradle.cyl([-.302,.067,z],.027,.013,black,'z',12)
  nodes.muzzle=group(gun,'muzzle_1',[-.302,.067,.837])
  nodes.eject=group(gun,'eject_1',[-.373,.052,.047])
  for(let i=0;i<3;i++){
    const x=.334+.115*i
    cradle.cyl([x,.041,0],.05,.738,0x646942,'z',20)
    for(const s of sides){
      cradle.cyl([x,.041,s*.36],.055,.05,iron,'z',20)
      cradle.cyl([x,.041,s*.382],.045,.009,rubber,'z',20)
      cradle.cyl([x,.041,s*.285],.051,.022,edge,'z',18)
    }
    nodes['tube'+(i+1)]=group(gun,'tube_'+(i+1),[x,.041,.386])
  }
  for(const z of [-.23,.23]){
    cradle.box([.398,-.028,z],[.477,.028,.045],iron,.006)
    cradle.box([.452,.104,z],[.361,.025,.045],iron,.006)
    for(const x of [.273,.627])cradle.box([x,.038,z],[.014,.145,.043],iron,.004)
  }
  for(const z of [-.23,.23]){
    for(const x of [.28,.62])cradle.cyl([x,.124,z],.009,.017,steel,'y',6)
    cradle.box([0,.156,z-.032],[.281,.007,.012],black,.002)
  }
  for(const x of [-.167,.167])for(const z of [-.262,.186])
    cradle.cyl([x,.154,z],.009,.005,steel,'y',6)
  cradle.wire([[.158,.056,-.28],[.217,.084,-.365],[.377,.023,-.427],[.45,.041,-.388]],.008,black,14)
  put(gun,'module','actuator',cradle)
  const camera=nodes.camera=group(gun,'cam_sight',[0,.025,.232])
  const optics=new Parts()
  optics.box([0,0,0],[.354,.149,.023],iron,.01)
  optics.box([0,0,.014],[.334,.127,.009],black,.003)
  fieldLens(optics,[-.088,0,.022],.055)
  fieldLens(optics,[.033,0,.022],.044,true)
  optics.box([.12,0,.024],[.044,.079,.021],blue,.005)
  put(camera,'sight','sensor',optics)
  const computer=nodes.computer=group(body,'control',[0,.845,-.768])
  const box=new Parts()
  box.box([0,0,0],[.517,.216,.442],iron,.021)
  for(let i=-5;i<=5;i++)box.box([i*.041,.12,0],[.021,.034,.36],steel,.006)
  put(computer,'controller','control',box)
  const comms=group(root,'mast',[0,1,-1.29],[0,.49,-.71])
  const comm=new Parts()
  comm.box([0,.031,0],[.243,.068,.239],green,.012)
  comm.cyl([0,.084,0],.062,.057,iron)
  comm.cyl([0,.141,0],.049,.065,0x782333,'y',18,.041)
  comm.cyl([0,.177,0],.047,.012,iron)
  put(comms,'beacon','comms',comm)
  const antenna=nodes.antenna=fieldAerial(m,comms,[.084,.065,-.066],.581)
  const second=nodes.antenna2=fieldAerial(m,comms,[-.084,.065,-.066],.431,2)
  label(turret,'actuator','Дистанционный модуль','Поворачивает полезную нагрузку','Қашықтан басқарылатын модуль','Remote module')
  label(camera,'sensor','Оптический блок','Передаёт изображение','Оптикалық блок','Optical unit')
  label(nodes.wheel_L1,'actuator','Шины низкого давления','Обеспечивают движение вплавь','Төмен қысымды шиналар','Low-pressure tyres')
  label(computer,'control','Бортовой компьютер','Обрабатывает команды','Борттық компьютер','Onboard computer')
  label(antenna,'comms','Антенна','Поддерживает связь','Антенна','Antenna')
  return finish((dist=0,t=0,o={})=>{
    roll(dist,o)
    turret.rotation.y=o.yaw??0
    gun.rotation.x=-(o.pitch??0)
    for(const [i,a] of [antenna,second].entries()){
      a.rotation.x=.044*Math.sin(5*t+i+dist*2.7)
      a.rotation.z=.026*Math.sin(4*t+dist*1.7+i)
    }
  },spread)
}

