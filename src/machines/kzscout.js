// Учебные реконструкции в метрах. +Z вперёд, +X слева по ходу движения.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const PI = Math.PI, TAU = PI * 2, V = (...p) => new T.Vector3(...p)
const steel = 0x77776d, iron = 0x343635, black = 0x161719, rubber = 0x252521
const olive = 0x53593b, sand = 0xaaa78b, glass = 0x131823, paint = 0x59623d
const axes = { x: [0, 0, -PI/2], y: [0, 0, 0], z: [PI/2, 0, 0] }
const kinds = {
  body: ['Корпус','Корпус','Hull'], sensor: ['Датчики','Датчиктер','Sensors'],
  actuator: ['Привод','Жетек','Drive'], comms: ['Связь','Байланыс','Communications'],
  control: ['Управление','Басқару','Control']
}

// Отдельный материал на каждый пакет позволяет менять цвет и прозрачность при просвечивании.
// В finish записаны тип поверхности и маска фаски, шум привязан к самой детали.
// Общая детализация фактуры (0 — грубо для слабых устройств, 1 — полностью)
export const DETAIL={value:1}
function finishMaterial(scale, tyreRadius, uniforms) {
  const m = new T.MeshStandardMaterial({vertexColors:true, roughness:.68})
  m.name = tyreRadius ? 'M_rubber' : 'M_paint'
  m.customProgramCacheKey = () => 'field-finish-' + !!tyreRadius
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms, {modelScale:{value:scale}, radius:{value:tyreRadius}, uDetail:DETAIL})
    sh.vertexShader = 'attribute vec2 finish; varying vec2 f; varying vec3 pt; uniform float radius;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        f=finish; pt=position;
        ${tyreRadius ? `vec3 tyre=(instanceMatrix*vec4(position,1.)).xyz;
          float squash=max(0.,-tyre.y);
          transformed+=vec3(0.,squash,0.)*mat3(instanceMatrix);` : ''}`)
    sh.fragmentShader = `
      varying vec2 f; varying vec3 pt;
      uniform float modelScale, uWear, uDirt, uDetail;
      // Рельеф без карт нормалей: высота H в метрах, нормаль считается по производным экрана
      vec3 bumpN(vec3 p, vec3 n, float dx, float dy){
        vec3 sx=dFdx(p), sy=dFdy(p), r1=cross(sy,n), r2=cross(n,sx);
        float det=dot(sx,r1);
        return normalize(abs(det)*n-sign(det)*(dx*r1+dy*r2));
      }
      float hash3(vec3 p){
        p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
      }
      float grain(vec3 p){
        vec3 a=floor(p),u=fract(p);u=u*u*(3.-2.*u);
        vec2 v=mix(vec2(hash3(a),hash3(a+vec3(0,1,0))),vec2(hash3(a+vec3(1,0,0)),hash3(a+vec3(1,1,0))),u.x);
        a.z+=1.;
        vec2 w=mix(vec2(hash3(a),hash3(a+vec3(0,1,0))),vec2(hash3(a+vec3(1,0,0)),hash3(a+vec3(1,1,0))),u.x);
        return dot(mix(v,w,u.z),vec2(1.-u.y,u.y));
      }
    ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        vec3 q=pt/modelScale;
        float fleck=grain(q*295.), streak=grain(q*vec3(26.,72.,34.));
        float wear=f.y*smoothstep(.46,.74,fleck*.65+streak*.35)*uWear;
        float metal=0., rough=.65, H=0.;
        vec3 sp=pt; float px=max(length(fwidth(pt)),1e-5);
        float fine=uDetail*clamp(1.-px*180.,0.,1.), micro=uDetail*clamp(1.-px*900.,0.,1.);
        if(f.x>5.5){
          // Снаряжение военнослужащего
          float n1=grain(sp*7.3+3.)*.62+grain(sp*19.)*.28+grain(sp*53.)*.1;
          float n2=grain(sp*11.+17.)*.65+grain(sp*31.+5.)*.35;
          float tw=sin((sp.x*.7+sp.y+sp.z*.7)*1300.), wf=sin(sp.y*2600.)*sin((sp.x+sp.z)*2600.);
          float tone=dot(diffuseColor.rgb,vec3(.3,.59,.11))/.08;
          if(f.x<6.5||f.x>8.5){
            // 6 — камуфляж ткани, 9 — чехол шлема (крупнее)
            vec3 g=f.x>8.5?sp*.7:sp;
            float a=grain(g*7.3+3.)*.62+grain(g*19.)*.28+grain(g*53.)*.1, b=grain(g*11.+17.)*.65+grain(g*31.+5.)*.35;
            vec3 c=vec3(.075,.085,.042);
            c=mix(c,vec3(.16,.14,.075),smoothstep(.52,.555,a));
            c=mix(c,vec3(.028,.038,.02),smoothstep(.555,.59,b));
            c=mix(c,vec3(.065,.04,.022),smoothstep(.6,.63,a*.5+b*.5));
            c*=1.+.08*tw*micro+.1*(grain(sp*260.)-.5)*fine;
            diffuseColor.rgb=c*tone;
            H=(.00035*tw+.00025*wf)*micro+.0025*grain(sp*38.)*fine;
            rough=.92;
          }else if(f.x<7.5){
            // 7 — кордура: стропы MOLLE через 2,5 см, строчка, ворс
            float y=fract(sp.y*40.), band=smoothstep(.58,.62,y)*(1.-smoothstep(.96,1.,y));
            float cord=grain(sp*420.)*.55+grain(sp*140.)*.45;
            float st=(1.-smoothstep(.0,.12,abs(fract(sp.x*14.+sp.z*14.)-.5)*2.))*step(.47,abs(y-.5))*micro;
            diffuseColor.rgb*=(.8+.35*cord*fine)*(1.-.4*band*fine)*(1.-.25*st);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.12,.1,.07),smoothstep(.55,.8,n1)*.25);
            H=(-.0025*band+.0006*cord+.0004*st)*fine;
            rough=.88;
          }else{
            // 8 — кожа: поры и неравномерный тон
            diffuseColor.rgb*=.93+.12*grain(sp*90.)+.04*grain(sp*400.)*fine;
            diffuseColor.r*=1.+.06*grain(sp*30.);
            H=.00015*grain(sp*700.)*micro;
            rough=.52;
          }
        }else if(f.x<1.5){
          if(f.x>.5){
            float cloud=grain(q*5.1+7.)*.72+grain(q*12.)*.21+streak*.07;
            vec3 tint=mix(vec3(.215,.246,.22),vec3(.88,.98,.77),smoothstep(.32,.47,cloud));
            diffuseColor.rgb*=mix(tint,vec3(2.52,1.78,1.05),smoothstep(.54,.65,cloud));
          }
          float dirt=smoothstep(.43,.79,streak*.48+fleck*.31+.32-clamp(q.y,0.,.29))*uDirt;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.106,.077,.047),dirt*.79);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.34,.31,.24),wear);
          metal=.14+wear*.5;
          // рельеф краски: шагрень, подтёки, сколы проваливаются
          H=(.0004*grain(q*900.)*micro+.0012*grain(q*60.)*fine)*(1.-wear)-.0012*wear*fine;
          rough=.6+.25*dirt+.12*(fleck-.5)*fine;
        }else if(f.x<2.5){
          metal=.68;rough=.39+.25*grain(pt*vec3(40.,900.,40.))*fine;
          H=.0003*grain(pt*vec3(30.,1200.,30.))*micro;
        }else if(f.x<3.5){
          rough=.86;H=.002*grain(pt*90.)*fine;
          float mud=smoothstep(.41,.77,.53*streak+.29*fleck+.18*grain(q*18.))*uDirt;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.126,.092,.054),.64*mud);
        }else if(f.x<4.5){metal=.34;rough=.105;}
        diffuseColor.rgb*=.78+.3*fleck+.14*streak;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n if(H!=0.)normal=bumpN(-vViewPosition,normal,dFdx(H),dFdy(H));')
  }
  return m
}

// Секции идут снизу вверх, углы срезаны. Кольца могут иметь разный вылет носа и кормы.
function folded(rows) {
  const xyz=[], bevel=[]
  const rings=rows.map(([y,x,back,front,c])=>[
    [-x+c,y,front],[x-c,y,front],[x,y,front-c],[x,y,back+c],
    [x-c,y,back],[-x+c,y,back],[-x,y,back+c],[-x,y,front-c]
  ])
  const tri=(a,b,c,k=0)=>{xyz.push(...a,...b,...c);bevel.push(k,k,k)}
  for(let i=1;i<rings.length;i++){
    const lo=rings[i-1], hi=rings[i]
    for(let j=0;j<8;j++){
      const n=(j+1)%8, k=rows[i][5]??(j%2)*.35
      tri(lo[j],lo[n],hi[n],k);tri(lo[j],hi[n],hi[j],k)
    }
  }
  const a=rings[0], b=rings.at(-1)
  for(let j=1;j<7;j++){tri(a[0],a[j+1],a[j]);tri(b[0],b[j],b[j+1])}
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('bevel',new T.Float32BufferAttribute(bevel,1))
  g.computeVertexNormals()
  return g
}

class Parts {
  list=[]
  add(g, color, p=[0,0,0], rot=axes.y, type) {
    if(g.index) g=g.toNonIndexed()
    g.deleteAttribute('uv')
    if(!g.attributes.normal) g.computeVertexNormals()
    if(rot.isQuaternion) g.applyQuaternion(rot)
    else g.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rot)))
    g.translate(...p)
    type ??= color===paint?1:color===steel||color===iron?2:color===rubber?3:color===glass?4:color===black?5:0
    const c=new T.Color(color), n=g.attributes.position.count
    const colors=new Float32Array(n*3), finish=new Float32Array(n*2)
    for(let i=0;i<n;i++){
      c.toArray(colors,i*3);finish[i*2]=type;finish[i*2+1]=g.attributes.bevel?.getX(i)??0
    }
    g.deleteAttribute('bevel')
    g.setAttribute('color',new T.BufferAttribute(colors,3))
    g.setAttribute('finish',new T.BufferAttribute(finish,2))
    this.list.push(g)
    return this
  }
  box(p,d,c,ch=0,rot=axes.y) {
    const [x,y,z]=d.map(v=>v/2), b=Math.min(ch,x*.48,y*.65,z*.48)
    return this.add(b ? folded([
      [-y,x-b,-z+b,z-b,b*.5],[-y+b,x,-z,z,b,1],[y-b,x,-z,z,b],[y,x-b,-z+b,z-b,b*.5,1]
    ]) : new T.BoxGeometry(...d), c,p,rot)
  }
  cyl(p,r,h,c,axis='y',n=16,r2=r) {
    return this.add(new T.CylinderGeometry(r2,r,h,n),c,p,axes[axis]||axis)
  }
  ring(p,r,t,c,axis='y',n=24,k=5) {
    return this.add(new T.TorusGeometry(r,t,k,n),c,p,axis==='x'?[0,PI/2,0]:axis==='y'?axes.z:axes.y)
  }
  rod(a,b,r,c,n=8,r2=r) {
    const dir=V(...b).sub(V(...a))
    return this.cyl(V(...a).lerp(V(...b),.5).toArray(),r,dir.length(),c,
      new T.Quaternion().setFromUnitVectors(V(0,1,0),dir.normalize()),n,r2)
  }
  wire(points,r,c,n=points.length*3,k=6) {
    return this.add(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>V(...p))),n,r,k),c)
  }
  build(){return mergeGeometries(this.list)}
}

// Общее для трёх колёсных моделей. Взрыв-схема меняет только смещение крупных сборок.
export function fieldModel(code,size,source,opts={}) {
  const root=new T.Group(), nodes={}, labels=[], shifts=[], systems={body:[],control:[],actuator:[],sensor:[],comms:[]}
  root.name=code
  const paintControls={uWear:{value:opts.wear??.43},uDirt:{value:opts.dirt??.8}}
  const group=(parent,role,pos=[0,0,0],offset)=>{
    const g=new T.Group();g.position.set(...pos);g.name=code+'__'+role;parent.add(g)
    if(offset) shifts.push({g,start:g.position.clone(),v:V(...offset)})
    return g
  }
  const put=(parent,role,system,parts,instances=0,r=0)=>{
    const geo=parts.build(), mat=finishMaterial(r?r*6:size[0]*1.45,r,paintControls)
    const m=instances?new T.InstancedMesh(geo,mat,instances):new T.Mesh(geo,mat)
    m.name=code+'__'+role;m.castShadow=m.receiveShadow=true
    const [ru,kz,en]=kinds[system]
    let move
    for(let a=parent;a&&!move;a=a.parent) move=shifts.find(s=>s.g===a)
    m.userData={system,part:{ru,kz,en},source,accuracy:'reconstruction',heat:{body:.18,sensor:.37,comms:.45,actuator:.76,control:.56}[system],
      explode:move?.v.toArray()??[0,0,0],explode_order:shifts.indexOf(move)+1}
    parent.add(m);systems[system].push(m)
    return m
  }
  const label=(node,system,title,text,kz,en)=>labels.push({node,system,title,text,kz,en})
  const bolts=(parent,positions,r,axis='y',system='body')=>{
    const b=new Parts()
    b.cyl([0,0,0],r*1.32,r*.32,iron,axis,10)
    b.cyl([0,0,0],r,1.45*r,steel,axis,6)
    const m=put(parent,'bolts_'+parent.name.split('__')[1]+'_'+axis,system,b,positions.length)
    positions.forEach((p,i)=>m.setMatrixAt(i,new T.Matrix4().makeTranslation(...p)))
    return m
  }
  const finish=(update,spread=()=>{})=>{
    function explode(f=0){
      f=T.MathUtils.clamp(f,0,1)
      for(const {g,start,v} of shifts)g.position.copy(start).addScaledVector(v,f)
      spread(f)
    }
    const all=Object.values(systems).flat(), draws=all.length
    const tris=all.reduce((a,m)=>a+m.geometry.attributes.position.count/3*(m.count||1),0)
    update(0,0,opts);root.updateMatrixWorld(true)
    root.userData={code,size,source,tris,draws,paint:paintControls,dispose(){
      for(const m of all){m.geometry.dispose();m.material.dispose();m.dispose?.()}
    }}
    return {root,nodes,systems,labels,update,explode,size,source,tris,draws}
  }
  return {root,nodes,group,put,bolts,label,finish,Parts,folded}
}


// Обод и шина — общий профиль. Грунтозацепы следуют плечу шины, обе половины
// образуют единую ёлку независимо от стороны. Левая и правая ступицы симметричны.
export function fieldWheels(model,{r,width,x,zs,rows=18,chunky=false}) {
  const {root,group,put,nodes}=model, b=new Parts(), half=width/2
  const cross=[[.49,.76],[.55,.88],[.65,.98],[.76,1],[.855,.94],[.904,.77],[.928,.48],[.938,.06]]
  const profile=[...cross.map(([y,x])=>new T.Vector2(r*y,-half*x)),...cross.slice().reverse().map(([y,x])=>new T.Vector2(r*y,half*x))]
  b.add(new T.LatheGeometry(profile,32),rubber,[0,0,0],axes.x)
  b.cyl([0,0,0],r*.53,width*.74,iron,'x',24)
  for(const s of [-1,1]){
    const rim=chunky?0x525546:0x363735
    b.cyl([s*half*.7,0,0],r*.493,half*.18,rim,'x',24)
    b.cyl([s*half*.796,0,0],r*.427,half*.025,black,'x',24)
    b.ring([s*half*.81,0,0],r*.50,r*.029,iron,'x',24,4)
    b.cyl([s*half*.82,0,0],r*.274,half*.09,rim,'x',16)
    b.cyl([s*half*.898,0,0],r*.141,half*.15,steel,'x',12,r*.124)
    for(let i=0;i<6;i++){
      const a=i*TAU/6
      b.cyl([s*half*.89,r*.207*Math.cos(a),r*.207*Math.sin(a)],r*.032,half*.071,steel,'x',6)
    }
    const xyz=[]
    for(let i=0;i<rows;i++){
      const shift=chunky?.21:.08
      const slices=[[.012,.927,1,0],[.58,.907,.99,shift*.62],[.92,.83,.92,shift],[1.014,.76,.82,shift*1.22]]
      const rings=slices.map(([w,base,top,angle])=>{
        const a=i*TAU/rows-angle, span=TAU/rows*(chunky?.164:.212)
        return [[base,-1],[top,-.79],[top,.79],[base,1]].map(([h,t])=>
          [s*w*half,Math.cos(a+span*t)*h*r,Math.sin(a+span*t)*h*r])
      })
      const quad=(a,b,c,d)=>s===1?xyz.push(...a,...b,...c,...a,...c,...d):xyz.push(...a,...c,...b,...a,...d,...c)
      quad(...rings[0].slice().reverse());quad(...rings.at(-1))
      for(let j=1;j<4;j++)for(let k=0;k<4;k++){
        const t=(k+1)%4
        quad(rings[j-1][k],rings[j-1][t],rings[j][t],rings[j][k])
      }
    }
    const tread=new T.BufferGeometry()
    tread.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    b.add(tread,0x30302c,[0,0,0],axes.y,3)
  }
  const wheels=put(root,'tyres','actuator',b,2*zs.length,r)
  wheels.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const pivots=[]
  for(const s of [1,-1]) zs.forEach((z,i)=>{
    const id='wheel_'+(s===1?'L':'R')+(i+1)
    const g=nodes[id]=group(root,id,[s*x,r*.965,z])
    pivots.push({s,g})
  })
  function apply(){
    pivots.forEach(({g},i)=>{g.updateMatrix();wheels.setMatrixAt(i,g.matrix)})
    wheels.instanceMatrix.needsUpdate=true
  }
  function spread(f){
    for(const {s,g} of pivots)g.position.x=s*(x+f*r*1.68)
    apply()
    // Габарит параллелепипеда шины не должен расти при вращении.
    const w=x+f*r*1.68+half*1.014
    wheels.boundingBox=new T.Box3(V(-w,0,Math.min(...zs)-r),V(w,r*1.965,Math.max(...zs)+r))
    wheels.boundingSphere=wheels.boundingBox.getBoundingSphere(new T.Sphere())
  }
  spread(0)
  function roll(dist,o){
    for(const {s,g} of pivots) {
      const travel=(s>0?o.distL:o.distR)??(dist*(1-s*T.MathUtils.clamp(o.steer??0,-1,1)))
      g.rotation.x=travel/(r*.965)
    }
    apply()
  }
  return {roll,spread}
}

export function fieldLens(b,p,r,thermal=false) {
  const [x,y,z]=p
  b.cyl(p,r,r*.53,iron,'z',24)
  b.ring([x,y,z+r*.27],r*.88,r*.082,steel,'z')
  b.cyl([x,y,z+r*.27],r*.78,r*.06,black,'z',24)
  b.cyl([x,y,z+r*.31],r*.565,r*.04,thermal?0x3a293b:glass,'z',24)
  b.cyl([x-r*.19,y+r*.23,z+r*.34],r*.09,r*.018,0xabb3c7,'z',10)
  for(let i=0;i<10;i++){
    const a=i*TAU/10
    b.cyl([x+r*.698*Math.cos(a),y+r*.698*Math.sin(a),z+r*.309],r*.048,r*.025,thermal?0x613d46:steel,'z',6)
  }
}

export function fieldAerial(model,parent,pos,height,index=1){
  const g=model.group(parent,'antenna_'+index,pos), b=new Parts(), r=height*.035
  b.cyl([0,r,0],r*1.82,r*2,iron,'y',12)
  b.cyl([0,r*2,0],r*.9,r*3,steel)
  for(let i=0;i<6;i++) b.cyl([0,r*(2+i*.46),0],r*1.18,r*.3,black,'y',10)
  b.cyl([0,height*.57,0],r*.54,height*.86,iron,'y',8,r*.22)
  b.cyl([0,height-r*.4,0],r*.38,r,black,'y',8)
  model.put(g,'whip_'+index,'comms',b)
  return g
}

export function makeKzScout(opts={}) {
  const model=fieldModel('kzscout',[.62,.45,.85],
    'Рис. 7.4, фото Sarbaz.kz / The Astana Times (2016). Габариты 0,85 × 0,62 × 0,45 м и расположение внутренних узлов условны.',opts)
  const {root,nodes,group,put,bolts,label,finish}=model
  const body=nodes.body=group(root,'body',[0,0,0],[0,.48,0])
  const hull=new Parts(), fasteners=[]
  hull.add(folded([
    [.061,.143,-.347,.343,.037],[.067,.152,-.353,.351,.041,1],
    [.137,.187,-.411,.421,.048],[.145,.188,-.414,.425,.048,1],
    [.22,.164,-.378,.382,.051],[.307,.092,-.26,.261,.018],
    [.311,.086,-.254,.254,.016,1]
  ]),paint)
  // Гнутые крылья из полосы со сплошной отбортовкой.
  for(const s of [-1,1]){
    hull.box([s*.226,.151,0],[.141,.141,.244],paint,.008)
    hull.box([s*.298,.154,0],[.005,.109,.216],olive,.002)
    for(const z of [-.09,.09])for(const y of [.113,.195])fasteners.push([s*.301,y,z])
    for(const z of [-.261,.261]){
      const arch=[[-.148,.122],[-.14,.197],[-.093,.257],[-.053,.267],[.053,.267],[.093,.257],[.14,.197],[.148,.122]]
      for(let j=1;j<arch.length;j++){
        const [za,ya]=arch[j-1],[zb,yb]=arch[j],length=Math.hypot(yb-ya,zb-za)
        const turn=[-Math.atan2(yb-ya,zb-za),0,0]
        hull.box([s*.214,(ya+yb)/2,z+(za+zb)/2],[.187,.007,length+.001],paint,.0014,turn)
        hull.box([s*.308,(ya+yb)/2,z+(za+zb)/2],[.004,.013,length+.0008],olive,.001,turn)
      }
      hull.box([s*.155,.213,z],[.023,.092,.18],paint,.003)
      for(const dz of [-.038,.038]) hull.cyl([s*.282,.271,z+dz],.004,.003,steel,'y',6)
    }
    hull.rod([s*.087,.312,-.244],[s*.087,.312,.244],.0024,olive)
    hull.rod([s*.073,.307,.261],[s*.112,.22,.382],.002,olive)
    hull.rod([s*.112,.22,.382],[s*.137,.148,.421],.002,olive)
    for(const a of [-1,1]){
      hull.box([s*.299,.158,a*.087],[.007,.095,.009],olive,.002)
      hull.cyl([s*.077,.312,a*.239],.004,.003,steel,'y',6)
    }
    for(const z of [-.29,.29]){
      for(const dz of [-.012,0,.012])hull.cyl([s*.187,.264,z+dz],.003,.012,iron,'y',6)
    }
  }
  hull.box([0,.17,.411],[.162,.021,.012],black,.003,[-.51,0,0])
  for(let j=0;j<3;j++) hull.box([0,.162+.006*j,.421-.003*j],[.147,.0015,.002],iron)
  hull.box([0,.157,-.411],[.202,.032,.011],iron,.003)
  for(const s of [-1,1]){
    hull.box([s*.084,.158,-.418],[.024,.015,.005],0x652934,.002)
    hull.ring([s*.08,.12,-.407],.012,.003,steel,'x',12)
  }
  for(let i=0;i<8;i++)hull.box([0,.232+i*.007,-.363+i*.0095],[.126,.005,.008],iron,.001,[-.6,0,0])
  hull.box([0,.132,-.406],[.042,.029,.036],iron,.004)
  hull.cyl([0,.145,-.42],.006,.047,steel,'y',10)
  nodes.hitch=group(body,'hitch',[0,.143,-.42])
  put(body,'folds','body',hull)
  bolts(body,fasteners,.004,'x')
  const hatch=nodes.hatch=group(body,'hatch_top',[0,.311,-.224])
  const lid=new Parts()
  lid.box([0,.002,.082],[.155,.005,.164],black,.002)
  lid.box([0,.006,.082],[.147,.006,.157],paint,.002)
  for(const s of [-1,1]){
    lid.cyl([s*.044,.008,0],.005,.045,steel,'x',10)
    for(const z of [.021,.143])lid.cyl([s*.061,.01,z],.004,.003,iron,'y',6)
  }
  lid.wire([[-.031,.008,.12],[-.03,.021,.12],[.03,.021,.12],[.031,.008,.12]],.003,iron)
  put(hatch,'lid','body',lid)

  const pod=group(root,'optics',[0,.311,.116],[.086,.655,.575])
  const hoop=new Parts()
  hoop.cyl([0,.005,0],.074,.012,black,'y',32)
  hoop.cyl([0,.014,0],.068,.009,steel,'y',32)
  hoop.wire([[-.073,.004,0],[-.075,.071,0],[-.052,.102,0],[0,.112,0],[.052,.102,0],[.075,.071,0],[.073,.004,0]],.004,iron,24,8)
  hoop.cyl([0,-.022,0],.04,.047,iron,'y',16)
  hoop.wire([[0,-.036,0],[.027,-.066,.008],[.069,-.074,-.037],[.077,-.083,-.066]],.004,black,12)
  put(pod,'camera_guard','sensor',hoop)
  const camera=nodes.camera=group(pod,'cam_top',[0,.019,0]), dome=new Parts()
  dome.add(new T.SphereGeometry(.061,32,14,0,TAU,0,PI/2),glass,[0,.012,0])
  dome.cyl([0,.006,0],.061,.012,iron,'y',32)
  dome.ring([0,.012,0],.061,.002,steel)
  fieldLens(dome,[-.016,.029,.05],.023)
  fieldLens(dome,[.026,.026,.051],.014,true)
  nodes.thermal=group(camera,'thermal',[.026,.026,.055])
  put(camera,'dome','sensor',dome)
  const sensors=group(root,'cam_front',[0,.244,.348],[-.02,.15,.335])
  const array=new Parts()
  for(const s of [-1,1]){
    const g=new Parts()
    fieldLens(g,[s*.077,0,0],.024)
    g.cyl([s*.077,0,-.026],.022,.045,black,'z')
    array.list.push(g.build().rotateX(-.935))
  }
  array.box([0,-.027,-.024],[.203,.034,.05],0x405439,.003)
  array.box([0,.002,.004],[.043,.014,.006],iron,.002,[-.935,0,0])
  for(let i=-3;i<=3;i++)array.cyl([i*.005,.005,.008],.0017,.004,black,[-.935+PI/2,0,0],6)
  nodes.mic=group(sensors,'microphone',[0,.002,.004])
  array.wire([[.044,-.034,-.025],[.065,-.047,-.085],[.055,-.033,-.15],[.055,-.029,-.22]],.004,black,12)
  put(sensors,'range_and_audio','sensor',array)
  const radio=group(root,'radio',[-.042,.22,-.177],[-.395,.144,.045]), rf=new Parts()
  rf.box([0,0,0],[.111,.048,.124],iron,.005)
  for(let i=-4;i<=4;i++)rf.box([i*.011,.029,0],[.005,.012,.11],steel,.001)
  rf.wire([[-.02,.02,-.021],[-.02,.047,-.037],[-.02,.092,-.064]],.005,black)
  for(const x of [-.03,0,.03])rf.cyl([x,0,.064],.008,.012,0xa9955d,'z',10)
  rf.wire([[.03,0,.064],[.064,.021,.084],[.106,.03,.11],[.121,.018,.168]],.0035,black,12)
  put(radio,'transceiver','comms',rf)
  const antenna=nodes.antenna=fieldAerial(model,radio,[-.02,.092,-.064],.137)
  const pc=nodes.computer=group(root,'computer',[0,.214,.039],[.325,.225,.09])
  const board=new Parts()
  board.box([0,-.007,0],[.213,.013,.207],iron,.003)
  board.box([0,.005,0],[.202,.007,.193],0x375737,.002)
  board.box([-.018,.014,0],[.088,.012,.087],black,.002)
  for(let i=-4;i<=4;i++)board.box([-.018+.009*i,.029,0],[.005,.021,.076],steel,.001)
  for(const s of [-1,1]){
    for(let i=-3;i<=3;i++)board.box([i*.023,.015,s*.069],[.016,.013,.019],black,.001)
    for(const z of [-.081,.081])board.cyl([s*.09,.012,z],.005,.015,steel,'y',6)
  }
  for(let j=-2;j<=2;j++){
    board.cyl([-.08,.019,j*.021],.007,.022,steel,'y',10)
    board.box([.078,.019,j*.022],[.042,.021,.016],sand,.002)
  }
  for(const x of [-.087,.087])for(const z of [-.08,.08])
    board.cyl([x,-.023,z],.005,.021,0x968458,'y',8)
  put(pc,'mainboard','control',board)
  const power=nodes.battery=group(root,'battery',[0,.127,0],[0,.035,-.59])
  const pack=new Parts()
  pack.box([0,0,0],[.248,.093,.293],0x3a4240,.009)
  pack.box([0,.044,0],[.252,.018,.296],iron,.004)
  for(const s of [-1,1]){
    pack.box([0,.056,s*.098],[.249,.008,.025],steel,.002)
    pack.wire([[s*.093,.064,.127],[s*.117,.082,.101],[s*.121,.099,.056],[s*.092,.101,.038]],.0035,s<0?0x712b33:black,10)
    pack.cyl([s*.093,.06,.127],.012,.018,s<0?0x883838:black,'y',10)
  }
  put(power,'cells','actuator',pack)
  const motors=new Parts()
  for(const z of [-.261,.261])for(const s of [-1,1]){
    motors.cyl([s*.064,.12,z],.046,.114,steel,'x',20)
    motors.cyl([s*.132,.12,z],.049,.042,iron,'x',16)
    motors.cyl([s*.186,.12,z],.022,.09,steel,'x',12)
    for(const x of [.02,.096,.108])motors.cyl([s*x,.12,z],.047,.007,iron,'x',16)
    motors.wire([[s*.025,.134,z],[s*.045,.158,z*.74],[s*.091,.145,z*.52]],.004,black)
  }
  put(root,'gear_motors','actuator',motors)
  const {roll,spread}=fieldWheels(model,{r:.123,width:.101,x:.258,zs:[.261,-.261],rows:21})
  label(pc,'control','Бортовой компьютер','Обрабатывает данные датчиков','Борттық компьютер','Onboard computer')
  label(camera,'sensor','Камера и тепловизор','Передают изображение оператору','Камера және жылу камерасы','Camera and thermal imager')
  label(sensors,'sensor','Датчики препятствий','Измеряют расстояние','Кедергі датчиктері','Obstacle sensors')
  label(nodes.wheel_L1,'actuator','Мотор-редукторы','Вращают колёса','Мотор-редукторлар','Gear motors')
  label(power,'actuator','Аккумулятор','Питает приводы','Аккумулятор','Battery')
  label(radio,'comms','Радиомодуль и антенна','Связывают с оператором','Радиомодуль және антенна','Radio and antenna')
  return finish((dist=0,t=0,o={})=>{
    roll(dist,o)
    antenna.rotation.x=.034*Math.sin(4*t+dist*9)
    camera.rotation.y=o.cameraYaw??0
    hatch.rotation.x=-(o.hatch??0)*1.25
  },spread)
}


// Координата стыковки с тягачом — nodes.hitch. Поверхность носилок в сборе y=0,303 м.
export function makeTrolley(opts={}) {
  const m=fieldModel('trolley',[.815,.476,2.674],'Тележка с лебёдкой и носилками — условно, по тексту учебника (с. 125–126).',opts)
  const {root,group,put,bolts,nodes,label,finish}=m
  const frame=nodes.body=group(root,'body')
  const metal=new Parts(), canvas=new Parts()
  const bed=group(root,'stretcher',[0,0,0],[0,.41,0]), hardware=[]
  for(const s of [-1,1]){
    metal.box([s*.278,.216,0],[.043,.052,2.018],olive,.007)
    metal.rod([s*.276,.207,.738],[0,.14,1.486],.021,olive,8)
    for(const z of [-.644,.644]){
      metal.box([s*.278,.182,z],[.052,.12,.103],iron,.009)
      metal.cyl([s*.28,.135,z],.05,.078,olive,'x',12)
      hardware.push([s*.278,.247,z])
    }
    canvas.cyl([s*.276,.296,0],.017,2.122,steel,'z')
    for(const a of [-1,1]) {
      canvas.cyl([s*.276,.296,a*1.043],.021,.163,rubber,'z',12)
      canvas.wire([[s*.285,.296,a*.176],[s*.29,.396,a*.202],[s*.29,.396,a*.715],[s*.285,.296,a*.745]],.012,olive,14)
      canvas.box([s*.276,.264,a*.832],[.066,.054,.081],olive,.006)
      canvas.cyl([s*.309,.264,a*.832],.012,.008,steel,'x',6)
    }
  }
  for(const z of [-.644,.644])metal.cyl([0,.135,z],.022,.694,iron,'x')
  for(const z of [-.965,-.47,0,.47,.965])metal.box([0,.214,z],[.553,.046,.048],olive,.005)
  metal.box([0,.142,1.411],[.077,.052,.207],iron,.009)
  metal.ring([0,.143,1.512],.028,.009,steel)
  nodes.hitch=group(frame,'hitch',[0,.143,1.512])
  put(frame,'frame','body',metal)
  bolts(frame,hardware,.009)
  canvas.box([0,.291,0],[.532,.024,1.914],0x686746,.011)
  for(const s of [-1,1]){
    canvas.rod([s*.237,.302,-.952],[s*.237,.302,.952],.003,0xbcb08a)
    for(let i=-8;i<=8;i++)canvas.cyl([s*.276,.296,i*.112],.019,.069,0x6c6945,'z',10)
  }
  for(const z of [-.61,.068,.596]){
    canvas.box([0,.306,z],[.587,.008,.044],0x454732,.003)
    canvas.box([.079,.314,z],[.061,.012,.051],steel,.004)
    canvas.box([.079,.319,z],[.038,.004,.035],iron,.001)
  }
  canvas.box([0,.326,.809],[.368,.05,.227],0x9e9872,.022)
  put(bed,'canvas','body',canvas)
  const wheels=fieldWheels(m,{r:.14,width:.092,x:.361,zs:[.644,-.644],rows:18})
  const winch=group(root,'winch',[0,.351,1.178],[0,.157,.44]), mount=new Parts()
  mount.box([0,-.128,0],[.339,.045,.236],olive,.012)
  for(const s of [-1,1]){
    mount.box([s*.104,-.027,0],[.013,.182,.138],olive,.006)
    mount.box([s*.102,-.158,-.025],[.036,.068,.154],iron,.006)
    mount.rod([s*.102,-.133,-.042],[s*.144,-.165,-.067],.018,iron)
    mount.cyl([s*.114,0,0],.039,.03,iron,'x',16)
  }
  mount.cyl([-.171,0,0],.048,.118,olive,'x',18)
  mount.cyl([-.23,0,0],.039,.024,iron,'x',16)
  for(const s of [-1,1]){
    mount.rod([s*.095,-.106,-.103],[s*.095,.067,-.103],.009,iron)
    mount.rod([s*.095,.042,-.055],[s*.095,.067,-.103],.008,iron)
    mount.cyl([s*.105,.066,-.103],.013,.012,iron,'x',6)
  }
  mount.cyl([0,.066,-.103],.016,.189,steel,'x',12)
  put(winch,'mount','actuator',mount)
  const drum=nodes.drum=group(winch,'winch_drum'), spool=new Parts()
  spool.rod([.126,0,0],[.127,.108,.044],.013,steel)
  spool.cyl([.178,.108,.044],.017,.109,rubber,'x',12)
  spool.cyl([0,0,0],.046,.194,iron,'x',24)
  for(const s of [-1,1])spool.cyl([s*.087,0,0],.081,.012,steel,'x',24)
  const cable=[]
  for(let i=0;i<=16*12;i++){
    const a=i*TAU/12
    cable.push([-.077+.154*i/192,.051*Math.cos(a),.051*Math.sin(a)])
  }
  spool.wire(cable,.005,steel,192,5)
  put(drum,'spool','actuator',spool)
  nodes.cableStart=group(winch,'cable_start',[0,.083,-.103])
  const hook=nodes.hook=group(winch,'hook',[0,.04,-.207])
  const line=new Parts(), tip=new Parts()
  line.wire([[.075,.051,0],[.044,.072,-.064],[0,.084,-.103]],.005,steel)
  put(winch,'rope','actuator',line)
  const strand=new Parts()
  strand.rod([0,0,0],[0,-.044,-.104],.005,steel)
  const free=put(winch,'cable','actuator',strand)
  free.position.copy(nodes.cableStart.position)
  const freeEnd=free.geometry.attributes.position, rest=freeEnd.array.slice()
  tip.cyl([0,0,-.012],.011,.035,iron,'z',10)
  tip.wire([[0,0,-.028],[0,-.012,-.047],[0,-.033,-.048],[0,-.043,-.026],[0,-.03,-.012]],.007,steel,15,8)
  put(hook,'tow_hook','actuator',tip)
  label(drum,'actuator','Барабан лебёдки','Наматывает трос','Шығыр барабаны','Winch drum')
  label(hook,'actuator','Крюк','Удерживает груз','Ілмек','Hook')
  label(nodes.hitch,'actuator','Сцепка','Соединяет тележку с роботом','Тіркеме ілмегі','Hitch')
  label(nodes.wheel_L1,'actuator','Колёса','Обеспечивают движение тележки','Дөңгелектер','Wheels')
  let payout=0,separation=0
  return finish((dist=0,t=0,o={})=>{
    wheels.roll(dist,o)
    payout=Math.max(0,o.cable??0)
    drum.rotation.x=payout/.051
    tension()
  },f=>{
    wheels.spread(f)
    separation=f*.22
    tension()
  })
  function tension(){
    const extension=payout+separation
    hook.position.z=-.207-extension
    for(let i=0;i<freeEnd.count;i++){
      const z=rest[i*3+2]
      freeEnd.setZ(i,z<-.05?z-extension:z)
    }
    freeEnd.needsUpdate=true
    free.geometry.computeBoundingSphere()
    free.geometry.computeBoundingBox()
  }
}

