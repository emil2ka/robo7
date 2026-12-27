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

