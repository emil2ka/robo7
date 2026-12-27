import * as T from 'three'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {V,add,batch,material,rbox,canvasTexture} from '../core/kit.js'
import {RISK,roadX} from './ch4-field.js'
// Кунг изнутри. Экраны живые: картинка — рендер камеры БПЛА, поверх — слой оператора (холст).
export const MAIN=V(.36,1.36,-1.18),SIDE=V(-.79,1.55,-1.02),SW=1.24,SH=SW*9/16
export function makeCabin(env,feed,crop){
 const scene=new T.Scene(),room=new RoomEnvironment(),pm=new T.PMREMGenerator(env.renderer);scene.environment=pm.fromScene(room,.04).texture;scene.environmentIntensity=.3;room.dispose();pm.dispose()
 scene.background=new T.Color(0x07090b)
 const wall=material(0x434a4b,.15,.8),rib=material(0x33393b,.3,.65),steel=material(0x6e7678,.7,.42),dark=material(0x1c2022,.35,.6),desk=material(0x4a4d48,.05,.75),rub=material(0x141617,0,.85),paint=material(0x7a7c70,.1,.75),key=material(0x34393b,.05,.6),cloth=material(0x2c3130,0,1)
 const b=batch(),X=1.16,H=2.15,Z0=-1.72,Z1=3.6,L=Z1-Z0,mid=(Z0+Z1)/2
 b.box(dark,0,-.03,mid,X*2,.06,L).box(wall,0,H,mid,X*2,.06,L).box(wall,0,H/2,Z0,X*2,H,.05).box(wall,0,H/2,Z1,X*2,H,.05)
 for(const s of [-1,1]){
  b.box(wall,s*X,H/2,mid,.05,H,L)
  for(let i=0;i<9;i++)b.box(rib,s*(X-.045),H/2,Z0+.3+i*.6,.05,H,.06,.01)
  b.box(steel,s*(X-.09),H-.16,mid,.05,.09,L,.01).box(dark,s*(X-.06),.12,mid,.05,.22,L,.01)
  for(let k=0;k<4;k++)b.cyl(rub,s*(X-.09),H-.1+k*.018,mid,.009,L-.1,6,'z')
 }
 for(let i=0;i<5;i++)b.box(rib,0,H-.05,Z0+.5+i*1.1,X*2,.05,.07,.01)
 // Стойки аппаратуры по бокам от экранов
 for(let j=0;j<5;j++){b.box(paint,1.02,.95+j*.23,-1.45,.24,.2,.4,.012).box(dark,1.02,.95+j*.23,-1.245,.18,.13,.012,.004);for(const s of [-1,1])b.cyl(steel,1.02+s*.1,.95+j*.23,-1.24,.012,.03,10,'z');for(let k=0;k<5;k++)b.box(rub,1.02,.905+j*.23+k*.02,-1.237,.12,.006,.006,.001)}
 // Пульт: наклонная столешница
 b.box(desk,0,.74,-.95,2.2,.045,.72,.012).box(dark,0,.37,-1.3,2.1,.72,.04,.01).box(steel,0,.735,-.585,2.2,.05,.02,.006)
 for(const s of [-1,1])b.box(rib,s*1.02,.37,-.95,.05,.74,.64,.012)
 const slope=new T.Group();slope.position.set(0,.8,-1.02);slope.rotation.x=.2;scene.add(slope)
 const c=batch();c.box(paint,0,0,0,2.02,.05,.36,.012)
 // Клавиатура, тумблеры под крышками, ряд кнопок
 for(let r=0;r<4;r++)for(let i=0;i<13;i++)c.box(key,-.02+i*.036+(r%2)*.008,.035,-.06+r*.036,.03,.016,.03,.004)
 for(let i=0;i<8;i++){const x=-.92+i*.062;c.cyl(steel,x,.03,-.11,.013,.012,12).cyl(steel,x,.05,-.105,.0045,.04,8)}
 for(let i=0;i<4;i++){const x=-.9+i*.12;c.cyl(dark,x,.042,.03,.03,.034,20).cyl(steel,x,.06,.03,.024,.006,20).box(paint,x,.066,.018,.005,.006,.02,.001)}
 for(let i=0;i<6;i++)c.box(i%3?key:rub,.62+i*.055,.034,-.1,.044,.02,.034,.006)
 c.box(dark,-.29,.03,.02,.18,.02,.2,.01)
 c.done(slope,false)
 // Рычаг управления: гофра, рукоять, гашетка-кнопка
 const stick=new T.Group();stick.position.set(-.29,.05,.02);slope.add(stick)
 {const s=batch();for(let k=0;k<5;k++)s.cyl(rub,0,.008+k*.013,0,.05-k*.007,.012,20);s.cyl(steel,0,.09,0,.009,.07,12);const p=new T.LatheGeometry([[0,.1],[.018,.102],[.021,.13],[.017,.155],[.021,.185],[.024,.215],[.02,.235],[0,.24]].map(q=>new T.Vector2(...q)),20);s.geo(rub,p).box(key,0,.228,-.018,.02,.012,.014,.004).cyl(steel,.012,.236,.003,.006,.012,10);s.done(stick)}
 // Рычаг увеличения справа
 const zoom=new T.Group();zoom.position.set(.62,.04,.05);slope.add(zoom);{const s=batch();s.box(dark,0,0,0,.09,.02,.17,.008).box(steel,0,.05,0,.012,.09,.012,.003).box(rub,0,.1,0,.05,.03,.03,.01);s.done(zoom)}
 // Кресло на краю кадра и ящик ЗИП в глубине
 b.box(cloth,-.1,.46,.55,.5,.1,.48,.04).box(cloth,-.1,.86,.84,.48,.66,.09,.04).cyl(steel,-.1,.22,.55,.035,.44,12).box(dark,-.1,.04,.55,.5,.05,.5,.02)
 b.box(paint,-.86,.25,2.6,.5,.46,.9,.03).box(steel,-.86,.47,2.6,.52,.03,.92,.01)
 // Корпуса экранов
 const frame=(p,w,h,ry)=>{const g=new T.Group(),f=batch(),m=.032;f.box(rub,0,h/2+m/2,0,w+m*2,m,.05,.008).box(rub,0,-h/2-m/2-.006,0,w+m*2,m+.012,.05,.008).box(rub,-w/2-m/2,0,0,m,h,.05,.008).box(rub,w/2+m/2,0,0,m,h,.05,.008).box(dark,0,0,-.045,w*.9,h*.86,.06,.03).box(steel,0,0,-.13,.12,.12,.14,.01).bar(steel,V(0,0,-.16),V(0,-.5,-.2),.022);for(let i=0;i<5;i++)f.box(key,w/2-.05-i*.045,-h/2-m/2-.004,.028,.026,.012,.008,.003);f.done(g,false);g.position.copy(p);g.rotation.y=ry;scene.add(g);return g}
 const canvas=(w,h)=>{const cv=document.createElement('canvas');cv.width=w;cv.height=h;const t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;t.generateMipmaps=false;t.minFilter=T.LinearFilter;return {cv,g:cv.getContext('2d'),t}}
 const over=canvas(1024,576),list=canvas(768,480)
 const mainF=frame(MAIN,SW,SH,0),sideF=frame(SIDE,.72,.45,.3)
 const mm=new T.ShaderMaterial({toneMapped:false,uniforms:{feed:{value:feed.texture},crop:{value:crop.texture},over:{value:over.t},pip:{value:new T.Vector4(.66,.05,.31,.31)},pipOn:{value:0},t:{value:0},noise:{value:.05}},
  vertexShader:'varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`varying vec2 p;uniform sampler2D feed,crop,over;uniform vec4 pip;uniform float pipOn,t,noise;
  float h(vec2 v){return fract(sin(dot(v,vec2(12.34,76.3)))*43758.5);}
  void main(){vec2 q=(p-pip.xy)/pip.zw;bool in1=pipOn>.5&&q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.;
   vec2 u=p;float row=floor(p.y*140.);u.x+=(h(vec2(row,floor(t*19.)))-.5)*.05*smoothstep(.12,1.,noise);
   vec3 c=in1?texture2D(crop,q).rgb:texture2D(feed,u).rgb;
   c=1.-exp(-c*1.75);c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,.72);c=pow(c,vec3(1.18));
   c+=(h(floor(p*vec2(512.,288.))+fract(t)*57.)-.5)*noise;c*=.96+.04*sin(p.y*1500.);
   vec4 o=texture2D(over,p);c=mix(c,o.rgb,o.a);gl_FragColor=vec4(max(c,0.),1.);
   #include <colorspace_fragment>
  }`})
 const screen=add(mainF,new T.PlaneGeometry(SW,SH),mm,0,0,.012)
 add(sideF,new T.PlaneGeometry(.72,.45),new T.MeshBasicMaterial({map:list.t,toneMapped:false}),0,0,.012)
 // Огоньки аппаратуры: белые и зелёные (норма)
 const led=new T.InstancedMesh(new T.SphereGeometry(.0055,6,5),new T.MeshBasicMaterial({toneMapped:false}),20),o=new T.Object3D(),col=new T.Color()
 for(let i=0;i<20;i++){o.position.set(.95+(i%4)*.03,1.01+Math.floor(i/4)*.23,-1.235);o.updateMatrix();led.setMatrixAt(i,o.matrix);led.setColorAt(i,col.set(i%3?0xdfe7ea:0x7bd88f))}scene.add(led)
 // Дежурная лампа и щель дневного света от двери
 b.box(dark,.1,H-.09,-.2,.7,.05,.12,.02);add(scene,rbox(.62,.012,.07,.004),new T.MeshBasicMaterial({color:0xffdfb0,toneMapped:false}),.1,H-.12,-.2)
 const slit=add(scene,new T.PlaneGeometry(.035,1.7),new T.MeshBasicMaterial({color:0xf5f2e6,toneMapped:false}),.7,1,Z1-.04);slit.rotation.y=Math.PI
 b.done(scene,false)
 const lamp=new T.SpotLight(0xffe2b8,8,4,1,.8,1.6);lamp.position.set(.1,H-.15,-.2);lamp.target.position.set(0,.7,-1);scene.add(lamp,lamp.target)
 const s1=new T.PointLight(0xc7dcec,1.1,3.2,1.7);s1.position.set(.36,1.3,-.6);const s2=new T.PointLight(0xd5dde2,.35,2,1.8);s2.position.set(-.72,1.5,-.7);const day=new T.PointLight(0xfff3df,1.6,4,1.6);day.position.set(.7,1.2,3.2)
 scene.add(s1,s2,day,new T.HemisphereLight(0x9fb0bb,0x3a352e,.8))
 return {scene,screen,stick,zoom,over,list,mat:mm,led,
  tick(t,noise){mm.uniforms.t.value=t%97;mm.uniforms.noise.value=noise;s1.intensity=1.05+.06*Math.sin(t*9)}}
}
// Карта оператора: вид сверху. o={cx,cz,span(м по ширине),pal,uav,hdg,aim,area,risk,marks:[{x,z,n,c}],kung}
export function drawMap(g,w,h,o){
 const p=o.pal,k=w/o.span,X=x=>w/2+(x-o.cx)*k,Y=z=>h/2+(z-o.cz)*k,f=o.font||14
 g.save();g.beginPath();g.rect(0,0,w,h);g.clip();g.fillStyle=p.bg;g.fillRect(0,0,w,h)
 g.strokeStyle=p.line;g.lineWidth=1;const s=100;for(let x=Math.ceil((o.cx-o.span/2)/s)*s;X(x)<w;x+=s){g.beginPath();g.moveTo(X(x),0);g.lineTo(X(x),h);g.stroke()}const v=h/k;for(let z=Math.ceil((o.cz-v/2)/s)*s;Y(z)<h;z+=s){g.beginPath();g.moveTo(0,Y(z));g.lineTo(w,Y(z));g.stroke()}
 g.strokeStyle=p.dim;g.lineWidth=f*.28;g.beginPath();for(let z=60;z>-1300;z-=20)g.lineTo(X(roadX(z)),Y(z));g.stroke()
 g.font='600 '+f+'px "IBM Plex Mono",monospace';g.textBaseline='middle'
 if(o.area){g.setLineDash([f*.7,f*.45]);g.strokeStyle=p.a;g.lineWidth=f*.17;const a=o.area;g.strokeRect(X(a[0]),Y(a[1]),a[2]*k,a[3]*k);g.setLineDash([])}
 if(o.risk){g.strokeStyle=p.bad;g.lineWidth=f*.15;g.beginPath();g.arc(X(RISK.x),Y(RISK.z),RISK.r*k,0,7);g.stroke();g.fillStyle=p.bad;g.textAlign='center';g.fillText('РИСК',X(RISK.x),Y(RISK.z)-RISK.r*k+f)}
 g.fillStyle=p.fg;g.fillRect(X(-9)-f*.35,Y(0)-f*.35,f*.7,f*.7);g.textAlign='left';if(Y(0)<h)g.fillText('кунг',X(-9)+f*.7,Y(0))
 for(const m of o.marks||[]){g.strokeStyle=g.fillStyle=p[m.c||'a'];g.lineWidth=f*.15;g.beginPath();g.arc(X(m.x),Y(m.z),f*.62,0,7);g.stroke();if(m.n)g.fillText(m.n,X(m.x)+f,Y(m.z))}
 if(o.uav){const x=X(o.uav.x),y=Y(o.uav.z);if(o.aim){g.strokeStyle=p.b;g.lineWidth=f*.09;g.setLineDash([3,4]);g.beginPath();g.moveTo(x,y);g.lineTo(X(o.aim.x),Y(o.aim.z));g.stroke();g.setLineDash([])}
  g.save();g.translate(x,y);g.rotate(o.hdg||0);g.fillStyle=p.b;g.beginPath();g.moveTo(0,-f*.85);g.lineTo(f*.6,f*.6);g.lineTo(0,f*.25);g.lineTo(-f*.6,f*.6);g.fill();g.restore()}
 g.restore()
}
