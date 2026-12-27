import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'
// Сцена рисуется напрямую (MSAA, без потери чёткости). Поверх — лёгкое зерно, виньетка и переходы.
const KIND={dust:0,channel:1,splash:2,thermal:3}
export function filmPass(renderer){
 renderer.toneMapping=T.ACESFilmicToneMapping
 const uniforms={amount:{value:0},kind:{value:0},t:{value:0},grain:{value:1},px:{value:new T.Vector2(1,1)}}
 const overlay=new FullScreenQuad(new T.ShaderMaterial({depthWrite:false,depthTest:false,transparent:true,uniforms,toneMapped:false,
  vertexShader:'varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:`varying vec2 p;uniform float amount,kind,t,grain;uniform vec2 px;
  float h(vec2 v){return fract(sin(dot(v,vec2(12.34,76.3)))*43758.5);}
  float n2(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
  void main(){
   float g=h(floor(p*px)+fract(t)*91.)-.5;vec2 q=p-.5;
   float vig=smoothstep(.42,.86,length(q*vec2(1.,.92)))*.36*grain;
   vec4 base=vec4(vec3(g>0.?1.:0.),abs(g)*.05*grain);
   base=vec4(mix(base.rgb,vec3(0.),vig/(vig+base.a+1e-4)),1.-(1.-base.a)*(1.-vig));
   if(amount>.001){
    vec3 c;float a;
    if(kind<.5){float f=n2(p*5.+vec2(t*.7,0.))*.6+n2(p*13.-t)*.4;c=mix(vec3(.30,.235,.17),vec3(.52,.42,.31),f);a=smoothstep(.0,.8,amount*1.5-.5*f);}
    else if(kind<1.5){float row=floor(p.y*150.),l=h(vec2(row,floor(t*24.))),b=step(.5,h(vec2(floor(p.y*9.),floor(t*14.))));c=vec3(.03+.16*l*h(p*px*.5+t));c+=.05*b;a=smoothstep(.05,.6,amount+(l-.5)*.35);}
    else if(kind<2.5){float f=n2(p*vec2(9.,5.)+vec2(0.,t*3.))*.6+n2(p*31.)*.4;c=mix(vec3(.04,.13,.15),vec3(.62,.74,.76),pow(f,3.));a=smoothstep(.1,.75,amount*1.4-.4*(1.-f));}
    else{c=vec3(.92);a=amount*amount;}
    base=mix(base,vec4(c,1.),a);
   }
   gl_FragColor=base;
  }`}))
 return {render(m,{bright,amount=0,kind='channel',time=0,skip=false}){
  renderer.info.reset()
  renderer.toneMappingExposure=(m.exposure??1.13)*(bright?1.34:1)
  if(!skip){renderer.render(m.scene,m.camera);m.inset?.(renderer)}
  uniforms.amount.value=amount;uniforms.kind.value=KIND[kind]??1;uniforms.t.value=time%97;uniforms.grain.value=skip?0:1
  renderer.getSize(uniforms.px.value)
  if(!skip||amount>0){renderer.autoClear=false;overlay.render(renderer);renderer.autoClear=true}
 }}
}
