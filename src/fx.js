import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'

// Native multisampling keeps geometry edges sharp. Composite only while changing cameras.
export function filmPass(renderer){
 renderer.toneMapping=T.ACESFilmicToneMapping
 const uniforms={amount:{value:0},channel:{value:0}}
 const overlay=new FullScreenQuad(new T.ShaderMaterial({
  depthWrite:false,depthTest:false,transparent:true,uniforms,
  vertexShader:'varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader:`varying vec2 p;uniform float amount,channel;
  float noise(vec2 v){return fract(sin(dot(v,vec2(12.34,76.3)))*43758.5);}
  void main(){
    vec2 v=p*7.+amount;float n=noise(floor(v));
    n=mix(n,noise(floor(v*2.)),.3);
    float f=sin(v.x*2.+sin(v.y)*2.)*.1+.1*n;
    float line=noise(vec2(floor(p.y*360.),amount));
    vec3 c=mix(vec3(.26,.208,.15)*(.64+f),vec3(.04+.12*line),channel);
    gl_FragColor=vec4(c,smoothstep(.06,.92,amount+mix(f*.58,line*.08,channel)));
    #include <colorspace_fragment>
  }`
 }))
 return {render(m,{bright,dust,channel}){
  renderer.info.reset()
  renderer.toneMappingExposure=bright?1.52:1.13
  renderer.render(m.scene,m.camera)
  m.inset?.(renderer)
  if(dust>0){
   uniforms.amount.value=dust;uniforms.channel.value=+!!channel
   renderer.autoClear=false;overlay.render(renderer);renderer.autoClear=true
  }
 }}
}