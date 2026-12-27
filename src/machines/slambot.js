// Учебное шасси. Здесь же компактный сборщик для пяти наземных машин.
// Координаты в метрах. +X — левый борт, +Z — нос.
import * as T from 'three'

export const tau = 2*Math.PI, sides = [[1,'L'],[-1,'R']]
export const rubber=0x212225, dark=0x33363a, black=0x101218, steel=0x777976, alloy=0xa4a7a5,
  lens=0x111e38, glint=0xb6ceeb, camo=0xb9a57b
const up=new T.Vector3(0,1,0), colors=new Map()
const attrs = {
  [rubber]:[.95,0,0], [dark]:[.51,.53,0], [steel]:[.43,.74,0], [alloy]:[.35,.68,0],
  [lens]:[.1,.4,0], [glint]:[.12,.2,0], [camo]:[.68,0,1]
}

// Одно покрытие с параметрами в вершинах. Текстура привязана к детали.
function finishMaterial(scale,dust) {
  const m=new T.MeshStandardMaterial({vertexColors:true})
  m.name='M_paint'
  m.onBeforeCompile=sh=>{
    sh.uniforms.unit={value:scale}
    sh.uniforms.dust={value:dust}
    const vars='varying vec3 partP, coat, faceN;\n'
    sh.vertexShader='attribute vec3 surface;\n'+vars+sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\npartP=position; coat=surface; faceN=normal;')
    sh.fragmentShader=vars+`
      uniform float unit,dust;
      float grain(vec3 x) {
        x=fract(x*.1031);
        x+=dot(x,x.yzx+33.33);
        return fract((x.x+x.y)*x.z);
      }
      float field(vec3 p) {
        vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        vec3 X=vec3(1,0,0),Y=X.zxy,Z=X.yzx;
        return mix(mix(mix(grain(i),grain(i+X),f.x),mix(grain(i+Y),grain(i+X+Y),f.x),f.y),
          mix(mix(grain(i+Z),grain(i+X+Z),f.x),mix(grain(i+Y+Z),grain(i+1.),f.x),f.y),f.z);
      }
    `+sh.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 p=partP/unit;
      float fleck=field(p*97.);
      float mottle=field(p*9.+4.);
      float wear=field(p*38.)*.65+fleck*.35;
      float chip=smoothstep(.81,.89,wear+.09*(1.-max(max(abs(faceN.x),abs(faceN.y)),abs(faceN.z))));
      if(coat.z>.5){
        vec3 q=p*vec3(2.9,4.,2.45)+5.;
        float pattern=field(q)*.64+.25*field(q*2.1)+.11*field(q*6.);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.132,.087,.053),smoothstep(.474,.49,pattern));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.061,.055,.044),smoothstep(.571,.584,pattern));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.61,.52,.34),smoothstep(.68,.7,field(q*1.4+17.)*.85+.15*mottle));
      }
      if(coat.x>.2) {
        diffuseColor.rgb*=.78+.29*mottle+.15*fleck;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.19,.172,.146),chip*.68);
        float dirt=dust*(.15+.55*smoothstep(.34,.82,mottle*.65+wear*.35))*(1.-smoothstep(.1,.66,p.y));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.105,.083,.061),dirt);
      }
    `).replace('#include <roughnessmap_fragment>','float roughnessFactor=coat.x;')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=coat.y;')
  }
  return m
}

// Выпуклое сечение [z,y], срезанные углы и фаска на обеих щеках.
function section(points,width,b) {
  const p=[],x=width/2, q=[]
  for(let i=0;i<points.length;i++) {
    const a=points[i]
    if(!b){q.push(a);continue}
    for(const j of [-1,1]){
      const v=points[(i+j+points.length)%points.length],z=v[0]-a[0],y=v[1]-a[1]
      const f=Math.min(.32,b/Math.hypot(z,y))
      q.push([a[0]+z*f,a[1]+y*f])
    }
  }
  const inner=q.map(([z,y],i)=>{
    const normal=j=>{
      const a=q[j%q.length],d=q[(j+1)%q.length],dz=d[0]-a[0],dy=d[1]-a[1],l=Math.hypot(dz,dy)
      return [-dy/l,dz/l]
    }
    const a=normal(i+q.length-1),d=normal(i),k=b/(1+a[0]*d[0]+a[1]*d[1])
    return [z+(a[0]+d[0])*k,y+(a[1]+d[1])*k]
  })
  const v=(x,[z,y])=>[x,y,z],quad=(a,b,c,d)=>p.push(...a,...b,...c,...a,...c,...d)
  for(let i=0;i<q.length;i++) {
    const j=(i+1)%q.length,a=q[i],d=q[j],l=x-b
    quad(v(-l,a),v(l,a),v(l,d),v(-l,d))
    if(b) {
      quad(v(l,a),v(x,inner[i]),v(x,inner[j]),v(l,d))
      quad(v(-x,inner[i]),v(-l,a),v(-l,d),v(-x,inner[j]))
    }
    if(i>0&&j>0) p.push(...v(x,inner[0]),...v(x,inner[j]),...v(x,inner[i]),
                         ...v(-x,inner[0]),...v(-x,inner[i]),...v(-x,inner[j]))
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.computeVertexNormals()
  return g
}

export class Parts {
  constructor(){this.pos=[];this.norm=[];this.rgb=[];this.surface=[]}
  add(g,color,x=0,y=0,z=0,rot=null) {
    if(rot)g.applyQuaternion(rot.isQuaternion?rot:new T.Quaternion().setFromEuler(new T.Euler(...rot)))
    g.translate(x,y,z)
    const {position:p,normal:n}=g.attributes,idx=g.index?.array
    if(!colors.has(color))colors.set(color,new T.Color(color))
    const c=colors.get(color),mr=attrs[color]||[.62,.08,0]
    for(let j=0;j<(idx?.length??p.count);j++){
      const i=idx?idx[j]:j
      this.pos.push(p.getX(i),p.getY(i),p.getZ(i))
      this.norm.push(n.getX(i),n.getY(i),n.getZ(i))
      this.rgb.push(c.r,c.g,c.b)
      this.surface.push(mr[0],mr[1],mr[2])
    }
    return this
  }
  hull(c,w,pts,b,x=0,y=0,z=0,rot){return this.add(section(pts,w,b),c,x,y,z,rot)}
  box(c,x,y,z,w,h,d,b=.12*Math.min(w,h,d),rot){
    return this.hull(c,w,[[-d/2,-h/2],[d/2,-h/2],[d/2,h/2],[-d/2,h/2]],b,x,y,z,rot)
  }
  cyl(c,x,y,z,r,h,axis='y',n=16,r2=r){
    return this.add(new T.CylinderGeometry(r2,r,h,n),c,x,y,z,axis==='x'?[0,0,-tau/4]:axis==='z'?[tau/4,0,0]:null)
  }
  turn(c,x,y,z,profile,n=24,axis='x'){
    return this.add(new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),n),c,x,y,z,
      axis==='x'?[0,0,-tau/4]:axis==='z'?[tau/4,0,0]:null)
  }
  bar(c,a,b,r,n=8,r2=r){
    const v=new T.Vector3(...b).sub(new T.Vector3(...a)),h=v.length()
    return this.add(new T.CylinderGeometry(r2,r,h,n),c,...a.map((x,i)=>(x+b[i])/2),
      new T.Quaternion().setFromUnitVectors(up,v.normalize()))
  }
  wire(c,pts,r,n=14){
    return this.add(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(a=>new T.Vector3(...a))),n,r,6),c)
  }
  eye(x,y,z,r,n=20) {
    this.cyl(black,x,y,z,r*1.26,r*.62,'z',n)
    this.cyl(steel,x,y,z+r*.32,r*1.1,r*.09,'z',n)
    this.cyl(dark,x,y,z+r*.39,r,r*.14,'z',n)
    this.turn(lens,x,y,z,[[r*.81,r*.45],[r*.67,r*.54],[r*.4,r*.58],[0,r*.59]],n,'z')
    this.cyl(glint,x+r*.29,y+r*.31,z+r*.58,r*.105,r*.045,'z',8)
    for(let i=0;i<8;i++)this.cyl(alloy,x+Math.cos(i*tau/8)*r*.91,y+Math.sin(i*tau/8)*r*.91,z+r*.46,r*.047,r*.035,'z',6)
  }
  geometry(){
    const g=new T.BufferGeometry()
    for(const [k,v] of Object.entries({position:this.pos,normal:this.norm,color:this.rgb,surface:this.surface}))
      g.setAttribute(k,new T.Float32BufferAttribute(v,3))
    g.computeBoundingBox();g.computeBoundingSphere()
    return g
  }
}

const names={
  body:['Корпус','Корпус','Hull'],control:['Бортовой компьютер','Борттық компьютер','Computer'],
  actuator:['Привод','Жетек','Drive'],sensor:['Датчики','Датчиктер','Sensors'],comms:['Связь','Байланыс','Radio']
}
export function assembly(code,source,scale=1,dust=.45) {
  const root=new T.Group(),nodes={},labels=[],systems={control:[],sensor:[],actuator:[],comms:[],body:[]}
  root.name=code;root.userData.source=source
  const mat=finishMaterial(scale,dust),moves=[],refresh=[]
  function node(role,parent=root,x=0,y=0,z=0,offset){
    const g=new T.Group();g.name=code+'__'+role
    parent.add(g);g.position.set(x,y,z);nodes[role]=g
    if(offset)moves.push([g,g.position.clone(),new T.Vector3(...offset)])
    return g
  }
  function mesh(parts,parent,system,role,count=0) {
    const g=parts.geometry(),obj=count?new T.InstancedMesh(g,mat,count):new T.Mesh(g,mat)
    obj.name=code+'__'+role;obj.castShadow=obj.receiveShadow=true
    const [ru,kz,en]=names[system]
    let group=parent
    while(group.parent&&group.parent!==root)group=group.parent
    const k=moves.findIndex(([groupNode])=>groupNode===group)
    obj.userData={part:{ru,kz,en},source,system,accuracy:'reconstruction',heat:system==='control'?.78:system==='actuator'?.54:.2,
      explode:moves[k]?.[2].toArray()||[0,0,0],explode_order:k+1}
    systems[system].push(obj);parent.add(obj)
    if(count){obj.instanceMatrix.setUsage(T.DynamicDrawUsage);obj.frustumCulled=false}
    return obj
  }
  // Матрицы инстансов в пространстве корня, без трансформации всей машины.
  function instances(parts,anchors,system,role){
    const obj=mesh(parts,root,system,role,anchors.length),tmp=new T.Matrix4()
    refresh.push(()=>{
      anchors.forEach((a,i)=>{
        tmp.copy(a.matrix)
        for(let p=a.parent;p!==root;p=p.parent)tmp.premultiply(p.matrix)
        obj.setMatrixAt(i,tmp)
      })
      obj.instanceMatrix.needsUpdate=true;obj.computeBoundingBox();obj.boundingSphere=null
    })
    return obj
  }
  function label(node,system,title,text,kz,en){labels.push({node,system,title,text,kz,en})}
  function finish(animate) {
    function sync(){root.updateMatrixWorld(true);for(const f of refresh)f()}
    function explode(f=0){for(const [n,base,delta] of moves)n.position.copy(base).addScaledVector(delta,f);sync()}
    function update(dist=0,t=0,o={}){animate(dist,t,o);sync()}
    update()
    const all=Object.values(systems).flat()
    const tris=all.reduce((n,v)=>n+v.geometry.attributes.position.count/3*(v.isInstancedMesh?v.count:1),0)
    const size=new T.Box3().setFromObject(root).getSize(new T.Vector3()).toArray().map(x=>+x.toFixed(4))
    return {root,update,nodes,labels,explode,systems,size,tris,draws:all.length,source,
      dispose(){all.forEach(o=>{o.geometry.dispose();if(o.isInstancedMesh)o.dispose()});mat.dispose()}}
  }
  return {node,root,nodes,mesh,instances,label,finish,refresh}
}


export function makeSlambot(opts={}) {
  const {root,nodes,node,mesh,instances,label,finish}=assembly('slambot',
    'Гл. 8. Ø 0,2 м, колея 0,5 м. Учебная компоновка, количество видимых прорезей условно.',.24,.16)
  const white=0xd9dace,blue=0x314670,slate=0x454c56,red=0x9d242d
  const body=node('body'),base=new Parts(),hw=new Parts()
  base.hull(slate,.401,[[-.282,.105],[-.245,.066],[.227,.066],[.282,.115],[.282,.174],[-.282,.174]],.009)
  base.box(black,0,.175,0,.413,.017,.57)
  base.box(white,0,.198,0,.421,.04,.576,.009)
  base.box(blue,0,.211,0,.406,.02,.555)
  base.box(black,0,.144,.281,.23,.045,.012,.003)
  for(let i=-7;i<=7;i++)base.box(slate,.014*i,.144,.288,.006,.035,.006,.001,[.18,0,0])
  for(const s of [-1,1])base.cyl(steel,s*.106,.144,.288,.005,.005,'z',6)
  const wheels=[],discs=[],casters=[],bolts=[]
  for(const [s,k] of sides){
    base.box(white,s*.201,.133,0,.018,.086,.369)
    for(const z of [-1,1]){
      for(let i=0;i<5;i++)base.box(slate,s*.21,.134,z*(.113+i*.011),.003,.036,.006,.0008,[.2,0,0])
      for(const y of [.105,.161])base.cyl(steel,s*.211,y,z*.17,.0036,.004,'x',6)
    }
    for(const a of [-1,1]){
      base.box(rubber,s*.168,.175,a*.281,.083,.06,.035,.009)
      if(a===1)base.box(alloy,s*.142,.229,0,.024,.021,.495)
      if(s===1)base.cyl(slate,0,.071,a*.214,.043,.026)
      if(s===1)hw.cyl(steel,0,.06,a*.214,.024,.023)
      hw.box(dark,s*.018,.045,a*.214,.008,.038,.053)
      for(const z of [-.249,-.15,.15,.249])if(a===1)bolts.push(node('pin_'+k+bolts.length,body,s*.188,.22,z))
    }
    base.box(dark,s*.086,.165,-.283,.039,.066,.013)
    base.cyl(steel,s*.086,.177,-.29,.007,.045,'x')
    for(const y of [.147,.19])base.cyl(alloy,s*.086,y,-.291,.004,.004,'z',6)
    const module=node('drive_'+k,root,s*.25,.1,0,[s*.18,0,0])
    const wheel=node('wheel_'+k+'1',module),encoder=node('encoder_'+k,module,.043)
    if(s===-1)module.rotation.y=Math.PI
    wheels.push(wheel);discs.push(encoder);nodes['encoder'+k]=encoder
    const read=new Parts()
    read.box(steel,0,.11,.02,.102,.01,.027)
    read.box(slate,.043,.089,.02,.013,.046,.027)
    read.box(blue,.038,.065,.02,.005,.021,.028)
    read.box(dark,.049,.058,.02,.006,.027,.023)
    read.box(red,.053,.06,.02,.003,.009,.012)
    mesh(read,module,'sensor','pickup_'+k)
    casters.push(node('caster_'+k,body,0,.03,s*.214))
    hw.cyl(dark,s*.195,.1,0,.032,.073,'x')
  }
  mesh(base,body,'body','panels');mesh(hw,body,'actuator','motors')
  instances(new Parts().cyl(steel,0,0,0,.005,.005,'y',6),bolts,'body','screws')
  instances(new Parts().cyl(rubber,0,0,0,.03,.028,'x',20).cyl(alloy,0,0,0,.012,.047,'x',12),casters,'actuator','rollers')
  const tire=new Parts(),disc=new Parts()
  tire.turn(rubber,0,0,0,[[.058,-.029],[.079,-.032],[.093,-.025],[.096,-.018],[.096,.018],[.093,.025],[.079,.032],[.058,.029]],40)
  tire.cyl(black,0,0,0,.067,.054,'x',36)
  tire.turn(alloy,0,0,0,[[.056,.026],[.061,.02],[.065,.025],[.066,.031],[.061,.034],[.058,.034],[.055,.028]],36)
  tire.cyl(blue,.027,0,0,.048,.01,'x',32)
  tire.cyl(dark,.032,0,0,.021,.022,'x',24)
  for(let j=0;j<36;j++){
    const a=tau*j/36
    for(const s of [-1,1])tire.box(0x2f3031,s*.012,.097*Math.cos(a),.097*Math.sin(a),.026,.006,.011,.001,[a,s*.32,0])
  }
  // Замкнутый внешний обод, полые окна и асимметричная метка нуля.
  disc.cyl(alloy,0,0,0,.036,.004,'x',48)
  disc.turn(alloy,0,0,0,[[.053,-.002],[.057,-.002],[.057,.002],[.053,.002],[.053,-.002]],48)
  for(let j=0;j<24;j++){
    const a=tau*j/24,y=Math.cos(a),z=Math.sin(a)
    disc.box(alloy,0,.044*y,.044*z,.0037,.02,.005,0,[a,0,0])
    if(j%4===0)disc.cyl(black,.0025,.025*y,.025*z,.0038,.002,'x',8)
  }
  disc.cyl(slate,.004,0,0,.017,.007,'x',24)
  disc.cyl(steel,.009,0,0,.01,.007,'x',6)
  disc.box(red,.0024,.031,0,.001,.007,.006)
  instances(tire,wheels,'actuator','tires');instances(disc,discs,'sensor','slots')
  const computer=node('computer',root,0,.223,-.149,[0,.09,-.23]),pc=new Parts()
  pc.box(dark,0,.018,0,.244,.042,.19,.007)
  pc.box(alloy,0,.045,0,.223,.022,.173)
  for(let i=-9;i<=9;i++)pc.box(slate,i*.011,.063,0,.006,.021,.159,.001)
  for(let i=-3;i<=3;i++){
    pc.box(black,i*.028,.019,-.095,.022,.021,.009)
    pc.box(i===3?red:alloy,i*.028,.018,-.1,.015,.01,.002)
  }
  mesh(pc,computer,'control','cpu')
  const antenna=node('antenna_1',body,.176,.215,-.212),radio=new Parts()
  radio.cyl(dark,0,.018,0,.012,.04).cyl(black,0,.076,0,.007,.107,'y',12,.004)
  mesh(radio,antenna,'comms','radio');nodes.antenna=antenna
  const mast=node('mast',root,0,.22,.016,[0,.124,0]),post=new Parts()
  post.box(slate,0,.011,0,.134,.024,.105)
  post.cyl(dark,0,.118,0,.036,.197)
  for(const s of [-1,1]) {
    post.box(alloy,s*.034,.117,0,.012,.187,.032)
    post.wire(black,[[s*.04,.01,-.036],[s*.05,.075,-.056],[s*.04,.143,-.035],[s*.024,.212,-.021]],.004)
    for(const z of [-.033,.033])post.cyl(alloy,s*.052,.025,z,.005,.005,'y',6)
  }
  post.cyl(blue,0,.216,0,.068,.019,'y',36)
  mesh(post,mast,'body','tower')
  const lidar=node('lidar',mast,0,.265,0),head=new Parts()
  head.cyl(lens,0,0,0,.061,.052,'y',48)
  for(const s of [-1,1])head.cyl(white,0,s*.031,0,.065,.016,'y',48)
  head.cyl(slate,0,.04,0,.048,.005,'y',36)
  for(let i=0;i<6;i++){
    const a=tau*i/6
    head.cyl(alloy,.04*Math.cos(a),.043,.04*Math.sin(a),.003,.003,'y',6)
    head.box(black,.061*Math.sin(a),0,.061*Math.cos(a),.006,.053,.004,.001,[0,a,0])
  }
  head.box(red,0,.032,.065,.024,.009,.002)
  mesh(head,lidar,'sensor','scanner')
  const camera=node('camera',root,0,.286,.201,[0,.055,.21]),eyes=new Parts()
  eyes.box(blue,0,-.045,0,.122,.048,.071)
  eyes.box(white,0,0,0,.35,.08,.076,.009)
  eyes.box(black,0,0,.036,.329,.067,.016,.006)
  for(const [s,k] of sides) {
    eyes.eye(s*.12,0,.048,.024)
    nodes['cam'+k]=node('cam_'+k,camera,s*.12,0,.063)
    eyes.wire(black,[[s*.098,0,-.032],[s*.092,-.009,-.075],[s*.065,-.035,-.08],[s*.043,-.064,-.018]],.004)
    eyes.box(slate,s*.09,0,-.04,.14,.04,.009)
    for(let j=0;j<8;j++)eyes.box(black,s*(.055+j*.01),0,-.045,.005,.024,.004)
  }
  eyes.cyl(glint,0,0,.045,.006,.004,'z')
  mesh(eyes,camera,'sensor','stereo')
  label(lidar,'sensor','Лидар','Измеряет расстояния вокруг','Лидар','Lidar')
  label(nodes.camL,'sensor','Стереокамера','Оценивает глубину сцены','Стереокамера','Stereo camera')
  label(nodes.encoderL,'sensor','Энкодер','Считает обороты колеса','Энкодер','Wheel encoder')
  label(computer,'control','Бортовой компьютер','Строит карту местности','Борттық компьютер','Onboard computer')
  label(wheels[1],'actuator','Ведущее колесо','Перемещает робота','Жетекші дөңгелек','Drive wheel')
  label(antenna,'comms','Антенна','Передаёт данные','Антенна','Antenna')
  return finish((d,t,o)=>{
    lidar.rotation.y=t*tau*10
    sides.forEach(([s,k],i)=>{
      discs[i].rotation.x=wheels[i].rotation.x=s*(o['dist'+k]??d)/.1
      casters[i].rotation.x=d/.03
    })
  })
}
