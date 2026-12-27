import {V} from '../core/kit.js'
import {SCENARIOS} from '../algo/fabmap.js'
import {makeStreet} from './ch8-street.js'
import {beats} from './ch8-beats.js'
// Два шага FabMap: «пиксели против признаков» и «сцена изменилась» + остальные случаи кнопками
const NAMES={changed:'Сцена изменилась',twins:'Двойники',indoor:'Помещение',night:'Ночь',miss:'Пропуск'}
const FIRST=['','Камера чуть повернулась, и точки сдвинулись. Снимки не совпали: робот *не узнал* улицу.','Теперь сравним *приметы*: углы окон, вывески, решётки. Они остались прежними, и робот *узнал* улицу. Так работает [[FabMap]] [доп. fabmap].']
const CASES={
 changed:['','Общих примет мало, но совпали редкие: вывески, рисунки, часы. Они весят больше одинаковых окон [доп. fabmap].'],
 twins:['Две разные улицы с одинаковыми окнами. Обманется ли робот?','Общего много, но всё это частые приметы. Редкие приметы разные: *не то же место* [доп. fabmap].'],
 indoor:['Помещение: крыша закрыла небо, спутников не видно. Узнает ли робот коридор?','Вот главное преимущество: в отличие от GPS [[FabMap]] работает и в помещениях [уч. 139].'],
 night:['Та же улица ночью. Справится ли камера?','Не узнал: в темноте примет почти нет. «В любых условиях» — преувеличение [доп. fabmap].'],
 miss:['То же место, но дождь и другой угол съёмки. Узнает ли робот?','Пропуск. FabMap настроен лучше пропустить, чем ошибиться: в статье узнано 37–48 % мест, ложных узнаваний — ноль [доп. fabmap].']}
export async function makeFab(env){
 const {api}=env,w=await makeStreet(env),{rig}=w,off=V();let id='ch8-fab',ph=0,dirty=false,snap=true,scen='pixels',p=0,heat=0
 const first=()=>id==='ch8-fab',last=()=>first()?2:1
 function apply(done){dirty=true;p=done?1:0;heat=done&&first()&&ph===1?1:0}
 const cam=()=>{const b=w.cur.f.B.place.type==='indoor';return {at:()=>w.focusBot(b?.7:1.9).add(off.set(b?-.1:-.4,0,b?3:5)),az:b?176:166,el:b?9:9,d:b?6:10.5,fov:b?56:54,x:-.24,y:.1,sway:b?1:3,m:{x:0,y:.3}}}
 return {scene:w.scene,camera:w.camera,exposure:1.12,orbit(x,y){rig.orbit(x,y)},zoom(k){rig.zoom(k)},quality(q){w.land.quality(q)},dispose(){w.dispose()},
  enter(i,o){id=i;ph=o.dir<0?last():0;const s=first()?'pixels':'changed';if(w.cur.id!==s)w.load(s);scen=s;apply(o.dir<0);if(o.instant)snap=true;if(snap)rig.snap(cam());else rig.go(cam(),1.6);snap=false},
  space(){if(ph>=last())return false;ph++;apply(false);return true},
  hint(){return first()?['Сравнить пиксели','Сравнить приметы','Дальше · сцена изменилась'][ph]:ph?'Дальше · проверь себя':'Сравнить приметы'},
  controls(){return first()?[]:[{type:'choice',id:'scen',label:'Другие случаи',value:scen,options:SCENARIOS.filter(s=>NAMES[s.id]).map(s=>({v:s.id,label:NAMES[s.id]}))}]},
  control(k,v){if(k!=='scen')return;scen=v;ph=0;w.load(v);apply(false);rig.go(cam(),.9);api.refresh()},
  plot(g,W,H,i,t,pal){w.plot(g,W,H,pal,{heat:first()&&ph===1?Math.max(.001,heat):0,p})},
  update(t,dt,c){
   if(dirty){dirty=false;api.text(first()&&ph===1&&w.cur.d.recognized?'Камера повернулась. На этом кадре изменилось меньше порога, и робот всё ещё *узнал* улицу.':(first()?FIRST:CASES[scen])[ph]||beats.find(b=>b.id===id).text)}
   if(first()&&ph===1)heat=Math.min(1,heat+dt/1.6)
   if(ph===last()&&p<1){p=Math.min(1,p+dt/3.4);if(p>=1){const f=w.cur.f;api.sfx(f.recognized?'ok':'bad');api.log(f.recognized?'МЕСТО УЗНАНО':'НЕ УЗНАЛ')}}
   w.mu.hit.value=p;w.mu.show.value=ph<last()?0:1
   w.update(t,dt,c);rig.update(dt,t)
  }}
}
