// Весь звук синтезируется. Стартует только после действия пользователя (клавиша S).
let ctx,out,noise,amb={},on=false,mood='wind'
const MOODS={wind:[['lowpass',520,.5,.10]],hangar:[['lowpass',110,.7,.16]],radio:[['bandpass',1700,3,.028],['lowpass',120,.6,.06]],water:[['lowpass',340,1.6,.14]],city:[['lowpass',240,.6,.10]],air:[['bandpass',620,.6,.10]],night:[['lowpass',190,.6,.08],['bandpass',3900,24,.012]],lab:[['lowpass',90,.6,.10]]}
function boot(){
 ctx=new AudioContext();out=ctx.createGain();out.gain.value=0;out.connect(ctx.destination)
 noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate);const d=noise.getChannelData(0)
 for(let i=0;i<d.length;i++)d[i]=2*Math.random()-1
}
function retune(){
 if(!ctx)return
 const t=ctx.currentTime
 for(const k in amb)if(k!==mood){for(const [s,g] of amb[k]){g.gain.setTargetAtTime(0,t,.5);s.stop(t+3)}delete amb[k]}
 if(!amb[mood])amb[mood]=(MOODS[mood]||MOODS.wind).map(([type,f,q,v])=>{
  const s=ctx.createBufferSource(),b=ctx.createBiquadFilter(),g=ctx.createGain(),l=ctx.createOscillator(),lg=ctx.createGain()
  s.buffer=noise;s.loop=true;b.type=type;b.frequency.value=f;b.Q.value=q;g.gain.value=0;g.gain.setTargetAtTime(v,t,.8)
  l.frequency.value=.13;lg.gain.value=f*.22;l.connect(lg).connect(b.frequency);l.start()
  s.connect(b).connect(g).connect(out);s.start(0,Math.random()*3);return [s,g]
 })
}
function tone(f0,f1,len,vol,type='sine',at=0){
 const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+at
 o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t+len)
 g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(1e-4,t+len);o.connect(g).connect(out);o.start(t);o.stop(t+len+.02)
}
function burst(f,len,vol,type='bandpass',q=1,at=0){
 const s=ctx.createBufferSource(),b=ctx.createBiquadFilter(),g=ctx.createGain(),t=ctx.currentTime+at
 s.buffer=noise;b.type=type;b.frequency.value=f;b.Q.value=q;g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(1e-4,t+len)
 s.connect(b).connect(g).connect(out);s.start(t,Math.random()*3,len+.05)
}
const SFX={
 tap(){tone(330,110,.1,.05)},relay(){burst(2600,.03,.2,'bandpass',4);tone(180,90,.05,.08,'square')},
 servo(){tone(210,420,.32,.03,'sawtooth')},track(){for(let i=0;i<6;i++)burst(320,.06,.12,'bandpass',2,i*.07)},
 lidar(){tone(2600,2900,.05,.03);tone(2900,2600,.05,.03,'sine',.09)},stamp(){burst(140,.18,.6,'lowpass',1);tone(90,50,.2,.3)},
 ok(){tone(520,520,.09,.05);tone(780,780,.16,.05,'sine',.1)},bad(){tone(190,120,.26,.07,'square')},
 lost(){burst(2300,.7,.12,'bandpass',.8);tone(900,200,.5,.03,'square')},launch(){burst(420,.9,.4,'lowpass',.8);tone(70,260,.8,.12,'sawtooth')},
 shot(){burst(900,.16,.55,'lowpass',.7);tone(120,45,.14,.35)},splash(){burst(700,.6,.3,'lowpass',.6)},
 sonar(){tone(1180,1160,.7,.07)},radio(){burst(1900,.16,.09,'bandpass',5);tone(1200,1200,.05,.03,'square',.17)},whoosh(){burst(520,.5,.16,'bandpass',.7)}
}
export const audio={
 get on(){return on},
 toggle(){on=!on;if(on&&!ctx)boot();ctx.resume?.();out.gain.setTargetAtTime(on?1:0,ctx.currentTime,.08);if(on)retune();return on},
 mood(m){if(m&&m!==mood){mood=m;if(on)retune()}},
 sfx(name){if(on&&ctx&&SFX[name])try{SFX[name]()}catch{}}
}
