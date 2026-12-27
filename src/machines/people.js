// Нейтральный масштабный манекен и неживые учебные макеты. Размеры в метрах.
import * as T from 'three'
import { fieldModel } from './kzscout.js'

const sides=[-1,1], pi=Math.PI
const steel=0x77776d, iron=0x343635, rubber=0x252521, grey=0x92938f, seam=0x575a5a
const ply=0x97865f, frame=0x625942, green=0x555c40, cream=0xb4ae92
const prop=(name,size,source,opts)=>fieldModel(name,size,source,{wear:.22,dirt:.14,...opts})

export function makeMannequin(opts={}) {
  const m=prop('mannequin',[.588,1.75,.287],'Учебный манекен для масштаба, рост 1,75 м.',opts)
  const {group,nodes,root,put,Parts}=m
  const hips=nodes.hips=group(root,'hips'), frame=new Parts()
  const oval=(bag,at,r,c=grey)=>bag.add(new T.SphereGeometry(1,14,9).scale(...r),c,at,undefined,5)
  const lathe=(bag,p,d,z=0)=>bag.add(new T.LatheGeometry(p.map(([h,r])=>new T.Vector2(r,h)),16).scale(1,1,d),grey,[0,0,z],undefined,5)
  oval(frame,[0,.025,0],[.164,.132,.113])
  oval(frame,[0,.157,0],[.123,.115,.083],seam)
  lathe(frame,[[.131,0],[.131,.119],[.153,.137],[.22,.13],[.328,.165],[.4,.176],[.457,.168],[.49,.13],[.514,.073],[.514,0]],.64)
  frame.rod([0,.483,0],[0,.605,.013],.052,seam,14,.043)
  lathe(frame,[[.566,0],[.574,.041],[.596,.062],[.656,.086],[.717,.09],[.766,.08],[.805,.057],[.827,.024],[.83,0]],1.201,.015)
  put(hips,'torso','body',frame)
  nodes.head=group(hips,'head',[0,.69,.015])
  const joints=[]
  for(const s of sides){
    const side=s>0?'L':'R'
    const thigh=group(hips,'hip_'+side,[s*.091,0,0]), knee=group(thigh,'knee_'+side,[0,-.426,0])
    const upper=new Parts(),lower=new Parts()
    oval(upper,[0,-.008,0],[.078,.08,.081],seam)
    lathe(upper,[[-.407,0],[-.405,.049],[-.358,.057],[-.14,.081],[-.071,.079],[-.04,.062],[-.04,0]],1.13)
    oval(lower,[0,0,0],[.055,.056,.058],seam)
    lathe(lower,[[-.39,0],[-.38,.033],[-.322,.036],[-.142,.061],[-.094,.061],[-.042,.046],[-.037,0]],1.1,-.009)
    oval(lower,[0,-.399,0],[.043,.053,.048],seam)
    lower.box([0,-.452,.053],[.103,.084,.242],grey,.029)
    put(thigh,'thigh_'+side,'body',upper)
    put(knee,'shin_'+side,'body',lower)
    const shoulder=group(hips,'shoulder_'+side,[s*.187,.448,0]),elbow=group(shoulder,'elbow_'+side,[0,-.304,0])
    const arm=new Parts(),forearm=new Parts()
    oval(arm,[0,0,0],[.061,.063,.068])
    lathe(arm,[[-.29,0],[-.278,.036],[-.173,.049],[-.063,.055],[-.023,.052],[-.02,0]],1.05)
    oval(forearm,[0,0,0],[.04,.04,.041],seam)
    lathe(forearm,[[-.25,0],[-.25,.028],[-.185,.032],[-.081,.046],[-.047,.045],[-.021,.033],[-.021,0]],1.1)
    oval(forearm,[0,-.251,0],[.029,.028,.03],seam)
    oval(forearm,[0,-.325,.009],[.027,.084,.042])
    put(shoulder,'arm_'+side,'body',arm)
    put(elbow,'forearm_'+side,'body',forearm)
    joints.push({s,thigh,knee,shoulder,elbow})
  }
  // В позе лёжа голова обращена к +Z (к подушке носилок), лицо вверх.
  return m.finish((d=0,t=0,o={})=>{
    const pose=o.pose??opts.pose??'stand', sit=pose==='sit', lie=pose==='lie'
    hips.position.set(0,lie?.113:sit?.494:.92,lie?.045:sit?-.207:0)
    hips.rotation.set(lie?-pi/2:0,lie?pi:0,0,'YXZ')
    for(const {s,thigh,knee,shoulder,elbow} of joints){
      thigh.rotation.x=sit?-pi/2:0
      knee.rotation.x=sit?pi/2:0
      shoulder.rotation.set(sit?-.13:lie?.13:.11,0,s*(lie?.025:.086))
      elbow.rotation.x=sit?-1.34:lie?-.29:-.22
    }
  })
}

export function makeShield(opts={}) {
  const m=prop('shield',[1.2,1.99,.89],'Учебный прямоугольный щит 1,2 × 1,6 м на опорах.',opts)
  const {root,group,nodes,put,Parts}=m
  const support=new Parts(), face=new Parts()
  for(const s of sides){
    support.box([s*.445,.053,0],[.091,.106,.89],iron,.015)
    support.box([s*.445,.624,-.108],[.057,1.186,.061],frame,.009)
    support.rod([s*.445,.095,-.402],[s*.445,.562,-.108],.026,steel)
    support.cyl([s*.445,1.19,-.048],.038,.119,steel,'z',10)
  }
  put(root,'stand','body',support)
  const panel=nodes.shield=group(root,'panel',[0,1.19,0])
  face.box([0,0,0],[1.2,1.6,.046],ply,.012)
  face.box([0,0,.024],[1.169,1.569,.005],0xd6d2c1,.002)
  for(let i=0;i<5;i++){
    const w=1.037-.211*i, h=w*1.29
    for(const s of sides){
      face.box([0,s*h/2,.027],[w+.019,.019,.003],iron)
      face.box([s*w/2,0,.027],[.019,h-.019,.003],iron)
    }
  }
  face.box([0,0,.028],[.091,.126,.004],0x732e35)
  put(panel,'rectangles','body',face)
  return m.finish((d=0,t=0,o={})=>{panel.rotation.x=o.tilt??0})
}

// Грубые стойки и грани фанерных панелей намеренно заметны при взгляде сверху.
function target(code,size,opts,build) {
  const m=prop(code,size,'Условный учебный макет из фанеры и металла.',opts)
  const panels=new m.Parts()
  build(panels,m)
  m.put(m.root,'panels','body',panels)
  return m.finish((d=0,t=0,o={})=>{
    if(m.nodes.dish)m.nodes.dish.rotation.y=o.yaw??0
  })
}
export function makeDummyTank(opts={}) {
  return target('dummytank',[3.272,2.266,7.588],opts,(b,{folded})=>{
    b.add(folded([[.254,1.23,-2.94,2.82,.23],[1.02,1.4,-3.13,3.04,.37],[1.31,1.28,-2.9,2.6,.32]]),green)
    for(const s of sides){
      b.box([s*1.297,.492,0],[.646,.984,5.92],rubber,.155)
      b.box([s*1.269,1.07,0],[.695,.16,6.02],frame,.043)
      for(let i=-3;i<=3;i++)b.cyl([s*1.62,.442,i*.76],.323,.032,green,'x',10)
      for(let i=-5;i<=5;i++)b.box([s*1.477,1.153,i*.541],[.269,.032,.087],ply)
    }
    b.add(folded([[1.29,1.04,-1.46,1.505,.508],[1.48,1.126,-1.6,1.62,.603],[2.118,.91,-1.28,1.31,.46]]),ply)
    b.cyl([-.38,2.192,-.47],.371,.148,green,'y',12)
    b.cyl([.387,2.169,-.374],.284,.104,frame,'y',12)
    b.box([0,1.751,1.413],[.64,.495,.71],frame,.084)
    b.cyl([0,1.799,3.032],.135,2.851,green,'z',10,.089)
    b.cyl([0,1.799,4.32],.128,.25,iron,'z',10)
    for(let i=0;i<7;i++)b.box([0,1.329,-2.671+i*.139],[1.62,.059,.071],frame)
  })
}
export function makeDummyTruck(opts={}) {
  return target('dummytruck',[2.53,3.084,6.754],opts,(b,{folded})=>{
    b.box([0,.709,0],[1.978,.406,6.49],iron,.067)
    b.box([0,1.134,-1.05],[2.445,.32,4.642],frame,.05)
    b.add(folded([[1.251,1.175,-3.319,1.206,.068],[2.745,1.175,-3.319,1.206,.068],[3.064,.879,-3.319,1.206,.068]]),green)
    b.box([0,1.863,2.363],[2.392,1.913,1.962],ply,.122)
    b.box([0,2.106,3.339],[2.154,.641,.047],iron,.019)
    b.box([0,2.113,3.363],[.087,.693,.029],ply)
    b.box([0,1.433,3.344],[1.07,.42,.041],iron)
    b.box([0,.917,3.308],[2.454,.224,.144],frame,.027)
    for(const s of sides){
      b.box([s*1.192,2.104,2.438],[.047,.596,1.202],iron,.019)
      b.cyl([s*.882,1.398,3.356],.143,.054,cream,'z',10)
      for(const z of [-2.501,-1.263,2.377]){
        b.cyl([s*1.044,.522,z],.522,.412,rubber,'x',16)
        b.cyl([s*1.237,.522,z],.263,.056,steel,'x',10)
      }
      for(let i=0;i<6;i++){
        const z=-3.207+.859*i
        b.box([s*1.175,2,z],[.041,1.496,.072],frame)
        b.rod([s*1.175,2.742,z],[s*.88,3.062,z],.032,frame)
        if(s>0)b.box([0,3.062,z],[1.76,.027,.072],frame)
      }
    }
  })
}
export function makeDummyRadar(opts={}) {
  return target('dummyradar',[4.143,4.155,3.306],opts,(b,m)=>{
    b.box([0,.526,0],[2.568,.491,2.987],green,.061)
    b.cyl([0,1.398,0],.207,1.408,steel,'y',10)
    for(const s of sides)for(const a of sides){
      b.box([s*1.103,.148,a*1.409],[.266,.296,.476],iron,.022)
      b.rod([s*1.037,.772,a*1.277],[0,1.906,0],.048,iron)
    }
    const g=m.nodes.dish=m.group(m.root,'radar',[0,2.079,0]), dish=new m.Parts()
    dish.cyl([0,0,0],.37,.179,iron)
    dish.rod([0,0,0],[0,1.217,0],.097,steel)
    for(let j=-5;j<=5;j++){
      const x=j*.374,z=x*x*.19, angle=-Math.atan(x*.38)
      dish.box([x,1.058,z],[.388/Math.cos(angle),1.996,.041],cream,.012,[0,angle,0])
      dish.box([x,1.058,z-.032],[.049,2.035,.061],frame,.012,[0,angle,0])
      for(const y of [.132,1.05,1.973])dish.box([x,y,z+.031],[.383/Math.cos(angle),.047,.035],frame,0,[0,angle,0])
    }
    for(const s of sides)for(const y of [.139,1.893])dish.rod([s*1.72,y,.562],[0,1.05,1.585],.024,iron)
    dish.box([0,1.046,1.585],[.212,.214,.149],iron,.028)
    m.put(g,'reflector','body',dish)
  })
}
export function makeCommandPost(opts={}) {
  return target('commandpost',[4.775,5.065,5.773],opts,b=>{
    b.box([0,1.037,0],[4.422,2.074,5.5],green,.042)
    for(const s of sides){
      b.box([s*1.18,2.433,0],[2.54,.129,5.773],ply,.03,[0,0,-s*.343])
      b.box([s*1.412,1.371,2.759],[.812,.567,.067],iron,.022)
      for(let j=-2;j<=2;j++){
        b.box([s*2.216,1.04,1.31*j],[.052,2.08,.074],frame)
        b.rod([s*2.35,2.092,1.31*j],[0,2.95,1.31*j],.029,frame)
      }
    }
    const ridge=new T.Shape()
    ridge.moveTo(-2.2,0);ridge.lineTo(2.2,0);ridge.lineTo(0,.817);ridge.closePath()
    b.add(new T.ExtrudeGeometry(ridge,{depth:5.5,bevelEnabled:false}),green,[0,2.07,-2.75])
    b.box([0,1.006,2.772],[1.173,2.012,.064],frame,.02)
    b.box([0,1.021,2.813],[.916,1.906,.024],ply)
    b.cyl([1.593,3.197,-1.701],.051,3.318,steel,'y',8,.022)
    for(let j=-2;j<=2;j++)b.rod([1.192,4.76+j*.136,-1.701],[1.994,4.76+j*.136,-1.701],.018,iron)
    b.rod([1.593,4.346,-1.701],[1.593,5.065,-1.701],.026,steel)
  })
}


// ---------- Военнослужащий в полной полевой форме ----------
// Учебная фигура без оружия: камуфляж, бронежилет с подсумками, разгрузочный пояс, шлем с чехлом,
// активные наушники с микрофоном, рация с антенной, наколенники, перчатки, берцы, рюкзак, шеврон с флагом.
// Поза запекается в одну геометрию: вся фигура — один вызов отрисовки, толпа — по одному InstancedMesh на позу.
const CAMO=0x4d5538, CAMO2=0x454c33, PLATE=0x4d513a, WEB=0x434634, BOOT=0x24221f, SKIN=0x9c7457, GLOVE=0x3b3a32, HELM=0x4f563a, BLK=0x1c1d1e
const CAMOS=[CAMO,CAMO2,HELM].map(c=>new T.Color(c))
// Тип поверхности для шейдера: 6 — камуфляж, 7 — кордура, 8 — кожа, 9 — чехол шлема
const GEAR=[[CAMO,6],[CAMO2,6],[HELM,9],[PLATE,7],[WEB,7],[GLOVE,7],[SKIN,8]].map(([c,t])=>[new T.Color(c),t])
const POSES={
 stand:{},
 rest:{arms:[[.32,.1,-.5],[.32,.1,-.5]]},
 operator:{arms:[[-.55,.2,-1.15],[-.55,.2,-1.15]],head:-.38,tool:'pad'},
 point:{arms:[[.05,.12,-.12],[-1.45,.2,-.05]],head:.0,yaw:-.25},
 radio:{arms:[[-.35,.95,-1.95],[.05,.12,-.15]],head:.1,yaw:.2},
 binoc:{arms:[[-1.05,.55,-1.75],[-1.05,.55,-1.75]],head:.05,tool:'binoc'},
 kneel:{hips:.52,legs:[[-1.5,1.5],[.18,1.42]],arms:[[-.45,.15,-.9],[.05,.15,-.25]],lean:.12},
 sit:{hips:.5,legs:[[-1.57,1.57],[-1.57,1.57]],arms:[[-.2,.1,-1.25],[-.2,.1,-1.25]],lean:-.04,seatZ:-.2},
 lie:{lie:true,arms:[[.13,.03,-.29],[.13,.03,-.29]]}
}
function soldierParts(Parts,pose='stand'){
 const P=POSES[pose]||POSES.stand, nodes=[]
 const node=(parent,pos=[0,0,0],rot=[0,0,0])=>{const o=new T.Object3D();o.position.set(...pos);o.rotation.set(...rot);parent?.add(o);return o}
 const bag=(o)=>{const p=new Parts();nodes.push([o,p]);return p}
 const lathe=(b,pts,c,pos=[0,0,0],d=1,n=12)=>b.add(new T.LatheGeometry(pts.map(([h,r])=>new T.Vector2(r,h)),n).scale(1,1,d),c,pos)
 const oval=(b,pos,r,c,w=12,h=8)=>b.add(new T.SphereGeometry(1,w,h).scale(...r),c,pos)
 const root=node(null)
 const hips=node(root,[0,P.lie?.13:P.hips??.95,P.lie?0:P.seatZ??0],P.lie?[-Math.PI/2,Math.PI,0]:[0,P.yaw||0,0]);if(P.lie)hips.rotation.order='YXZ'
 // таз и брюки
 const pelvis=bag(hips)
 oval(pelvis,[0,-.02,0],[.165,.12,.115],CAMO)
 pelvis.add(new T.CylinderGeometry(.168,.168,.055,14).scale(1,1,.7),WEB,[0,.06,0])
 pelvis.box([0,.06,.118],[.06,.045,.012],BLK)
 for(const s of [-1,1]){pelvis.box([s*.15,.04,.04],[.05,.09,.08],WEB,.01);pelvis.box([s*.1,.035,-.1],[.08,.07,.05],WEB,.01)}
 // корпус: куртка, бронежилет, подсумки, рация, рюкзак
 const torso=node(hips,[0,.05,0],[P.lean||0,0,0]), body=bag(torso)
 lathe(body,[[0,.15],[.1,.158],[.24,.172],[.37,.188],[.45,.182],[.51,.13],[.545,.07],[.555,0]],CAMO,[0,0,0],.64)
 body.box([0,.3,.088],[.31,.33,.05],PLATE,.02);body.box([0,.3,-.092],[.31,.35,.05],PLATE,.02)
 body.add(new T.CylinderGeometry(.182,.182,.14,14).scale(1,1,.68),PLATE,[0,.2,0])
 for(const x of [-.085,0,.085]){body.box([x,.2,.128],[.072,.125,.04],WEB,.012);body.box([x,.27,.13],[.074,.02,.042],PLATE)}
 body.box([0,.38,.118],[.19,.08,.03],WEB,.01)
 body.box([.08,.425,.116],[.064,.038,.006],0x14a3c7);oval(body,[.08,.425,.12],[.009,.009,.003],0xf0c419,8,6)
 for(const s of [-1,1])body.box([s*.095,.475,0],[.07,.03,.22],PLATE,.01)
 body.box([.175,.19,-.02],[.05,.14,.075],WEB,.01);body.rod([.18,.26,-.045],[.2,.78,-.1],.0045,BLK,5)
 if(!P.lie){body.box([0,.31,-.205],[.3,.4,.16],WEB,.045);body.box([0,.2,-.29],[.22,.16,.04],CAMO2,.015);body.cyl([0,.535,-.2],.055,.32,PLATE,'x',10)}
 body.cyl([0,.585,0],.052,.09,SKIN,'y',10);body.add(new T.TorusGeometry(.06,.018,5,12).rotateX(Math.PI/2),CAMO,[0,.55,0])
 // голова, шлем, наушники
 const head=node(torso,[0,.63,0],[P.head||0,0,0]), h=bag(head)
 oval(h,[0,.065,.01],[.083,.104,.098],SKIN)
 h.box([0,.055,.1],[.024,.035,.02],SKIN);h.box([0,.083,.093],[.155,.034,.03],0x15181a,.01);h.box([0,.083,.109],[.135,.024,.008],0x2c3a40);h.box([0,.02,.082],[.05,.008,.02],0x5e4535)
 h.add(new T.SphereGeometry(1,16,9,0,Math.PI*2,0,Math.PI*.56).scale(.128,.12,.138),HELM,[0,.088,-.004])
 h.add(new T.TorusGeometry(.13,.011,4,18).rotateX(Math.PI/2).scale(1,1,1.07),HELM,[0,.085,-.004])
 h.box([0,.17,.128],[.055,.042,.022],BLK,.006)
 for(const s of [-1,1]){h.box([s*.124,.115,-.005],[.012,.022,.13],BLK);h.cyl([s*.112,.058,-.005],.046,.036,BLK,'x',12);h.rod([s*.1,.13,-.01],[s*.112,.06,-.005],.006,BLK,4)}
 h.rod([.112,.04,.02],[.045,.0,.11],.005,BLK,4);oval(h,[.042,0,.112],[.012,.012,.012],BLK,6,4)
 h.box([0,.14,-.1],[.06,.03,.03],BLK,.006)
 if(P.tool==='binoc'){h.cyl([-.03,.075,.16],.022,.11,BLK,'z',8);h.cyl([.03,.075,.16],.022,.11,BLK,'z',8)}
 // ноги
 const legs=P.legs||[[0,0],[0,0]]
 ;[-1,1].forEach((s,i)=>{
  const [tx,kx]=legs[i], thigh=node(hips,[s*.092,0,0],[tx,0,s*.02]), t=bag(thigh)
  lathe(t,[[-.44,.058],[-.3,.074],[-.12,.086],[0,.08]],CAMO)
  t.box([s*.072,-.24,0],[.035,.13,.11],CAMO2,.012)
  const knee=node(thigh,[0,-.44,0],[kx,0,0]), k=bag(knee)
  lathe(k,[[-.40,.05],[-.24,.06],[-.05,.062],[0,.058]],CAMO)
  k.box([0,-.02,.058],[.1,.12,.045],PLATE,.02);k.box([0,-.02,.03],[.115,.025,.04],BLK)
  k.cyl([0,-.34,0],.06,.14,BOOT,'y',12);k.box([0,-.405,.035],[.112,.11,.27],BOOT,.035);k.box([0,-.455,.037],[.118,.028,.285],BLK,.01)
 })
 // руки
 const arms=P.arms||[[.05,.12,-.15],[.05,.12,-.15]]
 ;[-1,1].forEach((s,i)=>{
  const [ax,az,ex]=arms[i], sh=node(torso,[s*.205,.46,0],[ax,0,s*az]), a=bag(sh)
  oval(a,[0,0,0],[.068,.07,.072],CAMO)
  lathe(a,[[-.3,.045],[-.15,.055],[0,.06]],CAMO)
  if(s>0){a.box([.058,-.08,0],[.008,.05,.065],0x14a3c7);a.box([.059,-.08,0],[.004,.018,.018],0xf0c419)}
  const el=node(sh,[0,-.3,0],[ex,0,0]), f=bag(el)
  lathe(f,[[-.25,.038],[-.1,.046],[0,.046]],CAMO)
  f.add(new T.CylinderGeometry(.043,.043,.04,10),CAMO2,[0,-.235,0])
  oval(f,[0,-.31,.005],[.038,.07,.03],GLOVE,8,6)
 })
 if(P.tool==='pad'){const pad=node(torso,[0,.22,.33],[.55,0,0]),p=bag(pad);p.box([0,0,0],[.3,.025,.17],BLK,.008);p.box([0,.014,0],[.17,.004,.11],0x214a44);for(const s of [-1,1])p.cyl([s*.11,.02,.03],.012,.03,0x3a3d3e)}
 root.updateMatrixWorld(true)
 const all=new Parts()
 for(const [o,p] of nodes)for(const g of p.list){
  g.applyMatrix4(o.matrixWorld)
  const c=new T.Color().fromArray(g.attributes.color.array,0),f=g.attributes.finish
  const k=GEAR.find(([col])=>Math.abs(col.r-c.r)+Math.abs(col.g-c.g)+Math.abs(col.b-c.b)<.002)
  if(k)for(let i=0;i<f.count;i++)f.setX(i,k[1])
  all.list.push(g)
 }
 return all
}
export function makeSoldier(opts={}){
 const m=prop('soldier',[.62,1.8,.42],'Военнослужащий в полевой форме: учебная фигура без оружия.',{...opts,wear:.06,dirt:.2})
 const {root,put,Parts}=m
 put(root,'body','body',soldierParts(Parts,opts.pose||'stand'))
 return m.finish(()=>{})
}
// Отделение: [{pose,x,y,z,ry}] → по одному InstancedMesh на позу
export function makeSquad(list,opts={}){
 const m=prop('squad',[.62,1.8,.42],'Военнослужащие в полевой форме: учебные фигуры без оружия.',{...opts,wear:.06,dirt:.2})
 const {root,put,Parts}=m,by={},o=new T.Object3D()
 for(const s of list)(by[s.pose||'stand']??=[]).push(s)
 for(const [pose,arr] of Object.entries(by)){
  const mesh=put(root,'pose_'+pose,'body',soldierParts(Parts,pose),arr.length)
  arr.forEach((s,i)=>{o.position.set(s.x,s.y||0,s.z);o.rotation.set(0,s.ry||0,0);o.scale.setScalar(s.k||1);o.updateMatrix();mesh.setMatrixAt(i,o.matrix)})
  mesh.computeBoundingSphere?.()
 }
 return m.finish(()=>{})
}

// ---------- Оборудование полевого лагеря и полигона ----------
// Всё собирается в одну геометрию с вершинными цветами: весь лагерь — один-два вызова отрисовки.
const SAND=0x9d8b66, WOOD=0x6e5c41, CANVAS=0x5c6043, RED=0xb3261e, WHITE=0xd9d6cc, METAL=0x5a5d5c
function flip(g){g=g.index?g.toNonIndexed():g.clone();const p=g.attributes.position.array;for(let i=0;i<p.length;i+=9)for(let k=0;k<3;k++){const t=p[i+3+k];p[i+3+k]=p[i+6+k];p[i+6+k]=t}g.deleteAttribute('normal');g.computeVertexNormals();return g}
const KIT={
 sandbags(b,rand){for(let r=0;r<3;r++)for(let i=0;i<9;i++){const a=(i-4+(r%2)*.5)*.21,x=Math.sin(a)*1.7,z=Math.cos(a)*1.7-1.7
  b.add(new T.SphereGeometry(1,8,5).scale(.27,.085,.15),[SAND,0x8f7f5c,0xa8966f][(i+r)%3],[x,.08+r*.15,z],[0,a+(rand()-.5)*.2,(rand()-.5)*.08])}},
 tent(b){const s=new T.Shape([new T.Vector2(-1.6,0),new T.Vector2(1.6,0),new T.Vector2(1.6,1.25),new T.Vector2(0,2.3),new T.Vector2(-1.6,1.25)])
  const g=new T.ExtrudeGeometry(s,{depth:4.2,bevelEnabled:false}).translate(0,0,-2.1);b.add(g,CANVAS,[0,0,0])
  b.box([0,.8,2.12],[.9,1.6,.03],0x2b2c22);b.box([0,2.32,0],[.08,.06,4.3],WOOD)
  for(const z of [-2.1,0,2.1])for(const s of [-1,1])b.rod([s*1.6,1.25,z],[s*2.3,0,z],.008,0x2c2c26,3)},
 flagpole(b){b.cyl([0,3.2,0],.035,6.4,METAL,'y',8);b.cyl([0,6.42,0],.06,.06,0xc9a227,'y',8);b.cyl([0,.1,0],.28,.2,0x7c7a72,'y',10)},
 tower(b){const H=4.2;for(const x of [-1,1])for(const z of [-1,1]){b.rod([x*1.05,0,z*1.05],[x*.75,H,z*.75],.07,WOOD,6)}
  for(const y of [1.3,2.7])for(const s of [-1,1]){b.rod([s*.95,y,-.95],[s*.85,y+1.3,.85],.035,WOOD,4);b.rod([-.95,y,s*.95],[.85,y+1.3,s*.85],.035,WOOD,4)}
  b.box([0,H,0],[1.9,.1,1.9],WOOD,.01);for(const s of [-1,1]){b.box([0,H+.5,s*.92],[1.9,.06,.06],WOOD);b.box([s*.92,H+.5,0],[.06,.06,1.9],WOOD);b.box([0,H+.25,s*.92],[1.9,.45,.03],CANVAS)}
  for(const x of [-1,1])for(const z of [-1,1])b.cyl([x*.9,H+.9,z*.9],.035,1.8,WOOD,'y',5)
  b.add(new T.ConeGeometry(1.45,.6,4).rotateY(Math.PI/4),0x4d5038,[0,H+2.05,0]);b.rod([.6,0,1.3],[.6,H,.85],.03,METAL,4);b.cyl([.9,H+1.5,.9],.05,.12,0x2a2a2a,'y',8)},
 net(b){for(const [x,z] of [[-2.2,-1.6],[2.2,-1.6],[-2.2,1.6],[2.2,1.6],[0,0]])b.cyl([x,1.25,z],.03,x||z?2.5:2.9,WOOD,'y',5)
  const g=new T.PlaneGeometry(5.6,4.4,14,10).rotateX(-Math.PI/2),p=g.attributes.position
  for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i),e=Math.max(Math.abs(x)/2.8,Math.abs(z)/2.2);p.setY(i,2.5+.4*(1-Math.max(Math.abs(x)/2.2,Math.abs(z)/1.6))-Math.max(0,e-.78)*6+.06*Math.sin(x*5+z*3))}
  g.computeVertexNormals();b.add(g.clone(),CAMO2,[0,0,0]);b.add(flip(g),CAMO2,[0,0,0])},
 crates(b){[[0,0,0,0],[.65,0,.05,.1],[.3,.42,0,-.05],[-.2,0,.75,1.5]].forEach(([x,y,z,r])=>{b.box([x,y+.2,z],[.6,.4,.42],0x55593c,.015,[0,r,0]);b.box([x,y+.4,z],[.62,.03,.44],0x3f422d,0,[0,r,0])})
  for(let i=0;i<3;i++)b.box([1.3+i*.2,.24,-.3],[.17,.48,.34],0x4b5233,.03)},
 barrier(b){for(const s of [0,4])b.box([s,.5,0],[.2,1,.2],WHITE,.02);b.box([0,1.03,0],[.3,.06,.3],METAL)
  for(let i=0;i<8;i++)b.box([.25+i*.5,.95,0],[.5,.08,.08],i%2?WHITE:RED)},
 marker(b){b.cyl([0,.6,0],.025,1.2,WHITE,'y',6);b.add(new T.BufferGeometry().setFromPoints([new T.Vector3(0,1.18,0),new T.Vector3(0,.9,0),new T.Vector3(.42,1.04,0)]),RED,[0,0,0]);b.add(flip(new T.BufferGeometry().setFromPoints([new T.Vector3(0,1.18,0),new T.Vector3(0,.9,0),new T.Vector3(.42,1.04,0)])),RED,[0,0,0])},
 mast(b){b.rod([0,0,0],[0,6,0],.03,METAL,5);for(const [x,z] of [[2,0],[-1,1.7],[-1,-1.7]])b.rod([0,5.6,0],[x,0,z],.004,0x222222,3);b.box([0,.4,.6],[.7,.8,.5],0x4b5233,.02);b.box([0,.83,.6],[.5,.05,.35],BLK)},
 apc(b){const hull=[[0,1.25,-3.4,3.3,.12],[.55,1.35,-3.6,3.8,.18],[1.25,1.35,-3.4,3.1,.22],[1.75,1.05,-3.1,2.3,.2]]
  const xyz=[];const ring=([y,x,bk,fr,c])=>[[-x+c,y,fr],[x-c,y,fr],[x,y,fr-c],[x,y,bk+c],[x-c,y,bk],[-x+c,y,bk],[-x,y,bk+c],[-x,y,fr-c]]
  const R=hull.map(ring);for(let i=1;i<R.length;i++)for(let j=0;j<8;j++){const n=(j+1)%8;xyz.push(...R[i-1][j],...R[i-1][n],...R[i][n],...R[i-1][j],...R[i][n],...R[i][j])}
  for(let j=1;j<7;j++)xyz.push(...R.at(-1)[0],...R.at(-1)[j],...R.at(-1)[j+1])
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.computeVertexNormals();b.add(g,CAMO,[0,.45,0])
  for(const z of [-2.3,-1,.8,2.1])for(const s of [-1,1]){b.cyl([s*1.25,.55,z],.55,.38,0x252521,'x',16);b.cyl([s*1.45,.55,z],.3,.04,0x3a3d33,'x',10)}
  b.cyl([0,2.35,.2],.62,.5,CAMO2,'y',12);b.cyl([0,2.35,.95],.05,1.3,METAL,'z',8);b.box([.55,2.5,-.3],[.3,.25,.3],BLK,.03)
  for(const s of [-1,1])b.box([s*.6,2.02,2.75],[.5,.08,.8],PLATE,.02);b.box([0,1.6,3.66],[1.6,.25,.05],0x1a1b1c);b.rod([-1,2.2,-2.8],[-1,4.6,-2.9],.006,BLK,3)}
}
export function makeFieldCamp(list,seed=7){
 const m=prop('camp',[6,4,6],'Полевой лагерь и разметка полигона: учебная обстановка.',{wear:.1,dirt:.35})
 const {root,put,Parts}=m,all=new Parts(),rand=(()=>{let s=seed;return ()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)})()
 const o=new T.Object3D()
 for(const it of list){const b=new Parts();KIT[it.kind](b,rand);o.position.set(it.x,it.y||0,it.z);o.rotation.set(0,it.ry||0,0);o.scale.setScalar(it.k||1);o.updateMatrix()
  for(const g of b.list){g.applyMatrix4(o.matrix)
   const c=new T.Color().fromArray(g.attributes.color.array,0),f=g.attributes.finish
   if(CAMOS.some(k=>Math.abs(k.r-c.r)+Math.abs(k.g-c.g)+Math.abs(k.b-c.b)<.002)||new T.Color(CANVAS).equals(c))for(let i=0;i<f.count;i++)f.setX(i,1)
   all.list.push(g)}}
 put(root,'camp','body',all)
 return m.finish(()=>{})
}
// Флаг на ветру: полотнище с рисунком, колышется в вершинном шейдере
export function makeFlag(w=1.8,h=.9){
 const c=document.createElement('canvas');c.width=256;c.height=128;const g=c.getContext('2d')
 g.fillStyle='#00a3c7';g.fillRect(0,0,256,128);g.fillStyle='#f2c51b'
 for(let i=0;i<8;i++){g.fillRect(8+i*0,6+i*15,10,9)}
 g.beginPath();g.arc(138,52,20,0,Math.PI*2);g.fill()
 for(let i=0;i<32;i++){const a=i/32*Math.PI*2;g.beginPath();g.moveTo(138+Math.cos(a)*24,52+Math.sin(a)*24);g.lineTo(138+Math.cos(a+.08)*34,52+Math.sin(a+.08)*34);g.lineTo(138+Math.cos(a+.16)*24,52+Math.sin(a+.16)*24);g.fill()}
 g.beginPath();g.moveTo(96,92);g.quadraticCurveTo(138,72,180,92);g.quadraticCurveTo(138,84,96,92);g.fill()
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace
 const clock={value:0},mat=new T.MeshStandardMaterial({map,side:T.DoubleSide,roughness:.85})
 mat.onBeforeCompile=sh=>{sh.uniforms.clock=clock;sh.vertexShader='uniform float clock;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n float u=uv.x;transformed.z+=u*.14*sin(u*6.-clock*4.)+u*.05*sin(uv.y*5.+clock*3.);transformed.y-=u*u*.08;')}
 const mesh=new T.Mesh(new T.PlaneGeometry(w,h,12,4).translate(w/2,0,0),mat);mesh.castShadow=true
 mesh.userData.tick=t=>clock.value=t
 return mesh
}
