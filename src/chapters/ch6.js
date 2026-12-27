import * as T from 'three'
import {V,clamp,ease,damp,angleTo,puffs,ROBOT,HUMAN,BAD,OK} from '../core/kit.js'
import {makeRig} from '../core/rig.js'
import {landscape} from '../core/landscape.js'
import {DICT,QUESTIONS} from '../core/facts.js'
import {createSwarmSim,createRuleUpdateAnim,SIMPLIFICATION} from '../algo/swarm.js'
import {createPipelineMission,createGradientMission,createLawnmowerMission,createTriangulationMission} from '../algo/missions.js'
import {fleet} from './ch6-bots.js'
import {buildField,signals,center,operator,shield,pipeZ} from './ch6-field.js'
import {naturalModel} from './ch6-nature.js'
import NatureWorker from './ch6-worker.js?worker&inline'
import {naturePlot,triples} from './ch6-plot.js'

const words=DICT.filter(x=>x[3]===2)
const human='<h3>Как управляют в бою</h3><p>Дистанционное управление опирается на камеры, аудиосвязь и сигналы. Оператор в безопасности, но может не успеть за изменением обстановки.</p><p>Модернизированное управление. Роботом управляет программа, разрешение на ведение огня даёт член команды [уч. 132]. Время задержки условное. На полигоне только учебный щит.</p>'
const network='<h3>Три способа группового управления</h3><p>Все могут быть реализованы программно [уч. 133]. Центральное устройство — машина, а не командир.</p><table><tr><th>Схема</th><th>Отказ</th><th>Смена правил</th></tr><tr><td>Централизованное</td><td>Без центра нет новых назначений</td><td>В центре</td></tr><tr><td>Децентрализованное</td><td>Соседи продолжают</td><td>У каждого</td></tr><tr><td>Комбинированное</td><td>Есть местное управление</td><td>По уровню решения</td></tr></table><h3>Связь и выбор пути в модели</h3><p>Центр назначает ближайшую свободную пару «робот — точка». Обмен идёт через него. В реальных системах возможны аварийные действия, но координация теряется.</p><p>Без центра соседи передают ставки. Цена — расстояние до точки. Ближайший получает задачу. Чем больше связей, тем больше сообщений. При разрыве возможны повторы. Комбинированная схема сочетает оба способа. Ни один из этих способов не гарантирует кратчайший общий путь.</p><p>'+SIMPLIFICATION+' Размеры машин и темп условны. Счётчики показывают результат прогона.</p>'
const group='<h3>Один робот и группа</h3><p>Одиночную машину ограничивают радиус действия, запас энергии, число операций и исполнительных устройств. Отказ ставит под угрозу всю задачу. Рассредоточение увеличивает охват. Разные устройства расширяют набор действий, а соседи могут принять чужие цели [уч. 132–133].</p><p>В этой модели заряда одного разведчика хватает на шесть осмотров. Оранжевые кольца — задания оператора, зелёные — выполненные осмотры.</p>'+network
const nature='<h3>Как действуют вместе</h3><p>Колонии муравьёв, стаи птиц и рыб, строители, футбольные команды, боевые подразделения [уч. 134].</p><p>В модели муравьи усиливают запах на пути к корму. У птиц три местных правила. Держи дистанцию, выравнивай скорость с соседями, тянись к группе. В футболе общий план задаёт тренер, игроки выбирают действия на месте. Движение показано на плоскости, без аэродинамики и физики отскока.</p>'
const pipeline='<h3>Применение групп</h3><p>'+QUESTIONS['2.4'][1]+'</p><p>Сборка конструкций на земле, в космосе и под водой, боевые и обеспечивающие операции, разминирование [уч. 132–133].</p><p>В «Полигоне» выбери поиск очага, поиск радиосигнала или съёмку карты. Движение на плоскости, мгновенный разворот. Модель очага не учитывает ветер, радиосигнал — отражения. Длина участков и скорость условны.</p>'
const future='<h3>Перспективы</h3><p>Одиночная машина → группа. Человек ведёт каждый шаг → ведёт программа, человек разрешает. Разведка → разведка, обеспечение и ударные задачи [уч. 132–134].</p><p>'+QUESTIONS['2.2'][1]+'</p>'+network
const fail='Вывести из строя центральное устройство управления',order='ОГОНЬ: ТОЛЬКО ПО КОМАНДЕ ОПЕРАТОРА'
const modeNames=['centralized','decentralized','combined']
const title23='Централизованное',title24='Децентрализованное'
const LOST='Один робот сломался, его точка осталась без хозяина. Соседи сравнили расстояния, и её забрал ближайший.',CUT='Связь оборвана. Роботы не знают, где уже были другие, и осматривают одно место дважды. Это красное кольцо. Верни связь ползунком.'
const mission='Осмотри все точки за минимум времени. Нажми на поле, чтобы перенести ближайшую точку.'
const button=(id,label,kind='')=>({type:'button',id,label,kind})
const choice=(id,value,keys,names)=>({type:'choice',id,value,options:keys.map((v,i)=>({v,label:names[i]}))})
const range=value=>({type:'range',id:'radius',label:'Радиус связи соседей',value,min:0,max:60,step:1,unit:'м'})
export const beats=[
 {id:'start',tab:'Разведка',title:'Один не успеет',text:'Колонне нужен безопасный путь вдоль трубы. Оранжевые ромбы — точки, которые надо осмотреть. Разведчик один, заряд у него тоже один. Смотри, сколько точек он успеет.',hint:'Позвать группу',passport:group,ask:'Что будет, если машина остановится?',answer:'Остальные точки останутся без осмотра. В модели заряд иссякнет после шестой точки.'},
 {id:'group',title:'Раздели участок',text:'Поле то же, но роботов восемь. Каждый едет к своей точке, поэтому осмотр идёт сразу в нескольких местах [уч. 132–133].',hint:'Взять управление',passport:group,say:'Сравните площадь осмотра и время. У группы могут быть разные устройства, а при отказе одной машины другие могут принять её задачу.'},
 {id:'remote',tab:'Оператор',title:'Дистанционное управление',who:'human',funcs:'hhhhh',credit:true,text:'Ты в укрытии и ведёшь робота по камере. Дай команду и посчитай, через сколько он тронется. Пока сигнал идёт, всё может измениться [уч. 132].',hint:'К программе',passport:human,sound:'radio',ask:'Что даёт укрытие и что мешает оператору?',answer:'Оператор в безопасности, но реагирует с задержкой.'},
 {id:'auto',title:'Модернизированное управление',funcs:'rrrhh',credit:true,text:'Теперь робот едет сам, по программе. Но огонь по учебному щиту разрешает только человек [уч. 132]. Робот встал и ждёт твоего решения.',hint:'К управлению группой',passport:human,sound:'radio',log:order,ask:'Кто разрешает открыть огонь?',answer:'Член команды. Без его команды робот остановится перед щитом.'},
 {id:'center',tab:'Связь',title:title23,tag:'Групповое управление',text:'Центральное устройство — это компьютер. Он раздаёт роботам точки, сами они ничего не решают [уч. 133]. А если он откажет?',hint:'Передать решение соседям',passport:network,say:'Разделите класс на три группы. Каждая предскажет последствия отказа при своём способе управления. Здесь машины заканчивают текущий осмотр и ждут.'},
 {id:'peer',title:title24,tag:'Групповое управление',text:'Центра нет, роботы договариваются сами [уч. 133]. Каждый сообщает соседям, далеко ли ему до точки. Едет тот, кто ближе.',hint:'Объединить способы',passport:network,ask:'Почему повторяется работа?',answer:'Разобщённые группы не знают, что уже осмотрели соседи. Сменить правило тоже сложнее, его нужно обновить у каждого [уч. 133].'},
 {id:'combo',title:'Комбинированное управление',text:'Оба способа вместе: точки раздаёт центр, а разъехаться при встрече роботы решают сами [уч. 133]. Отключи центр и проверь, встанет ли работа.',hint:'К муравьиной тропе',passport:network,ask:'Какая схема сочетает общее и местное управление?',answer:'Комбинированная. В этой модели после отказа центра включается местный аукцион.'},
 {id:'ants',tab:'Природа',title:'Дорога к корму',who:'none',plot:'full',plotTitle:'Муравьи',plotNote:'Модель следа на плоскости',text:'Командира нет, а дорога появляется. Муравей несёт корм домой и оставляет запах. Другие идут по запаху, и он становится сильнее.',hint:'Подняться к стае',passport:nature,ask:'Где хранится подсказка для других муравьёв?',answer:'На тропе. Запах постепенно слабеет, а проходящие муравьи его усиливают.'},
 {id:'birds',title:'Стая без вожака',who:'none',plot:'full',plotTitle:'Стая',plotNote:'Без аэродинамики',text:'Вожака нет. Каждая птица следит за соседями и держит три правила: *не столкнуться*, *лететь в ту же сторону*, *не отстать*. Выключи одно и посмотри.',hint:'На футбольное поле',passport:nature,say:'В модели вожака нет. Порядок возникает из местных правил. Отключите выравнивание, сравните направления полёта.'},
 {id:'team',title:'План и пас',who:'human',plot:'full',plotTitle:'Футбол',plotNote:'Условная тактика',text:'Тренер заранее задаёт план, а кому отдать пас, игроки решают сами. Общий план и решения на месте — это комбинированное управление [уч. 134].',hint:'Осмотреть трубопровод',passport:nature,ask:'Что решают сами игроки?',answer:'Кто идёт к мячу, когда и кому отдать пас. Тренер задаёт общую тактику.'},
 {id:'pipe',tab:'Применение',title:'Патруль над трубой',text:'БПЛА поделили трубу поровну, у каждого свой участок [уч. 134]. Запомни границы: сейчас один аппарат откажет.',hint:'К перспективам',passport:pipeline,sound:'air',ask:'Что изменится у соседних аппаратов?',answer:'Они расширят свои участки. Разрыва не останется, но повторный осмотр займёт больше времени.'},
 {id:'future',title:'Перспективы робототехники',plot:'right',text:'*Сколько машин.* Была одна, теперь группа [уч. 132–134]. На схеме справа две тройки, которые легко спутать: *как ехать* и *как договориться*.',hint:'Проверить себя',passport:future,ask:'Как отличить две тройки?',answer:'Линии на сетке показывают выбор пути. Узлы и связи показывают, кто распределяет работу.'},
 {id:'quiz',tab:'Итог',title:'Кто подхватит задачу?',text:'Сначала точки раздавал центр. Он отказал, и соседи стали делить точки сами. Какой это способ управления?',quiz:{options:[title23,title24,'Комбинированное'],right:2,why:'Был центр, а после отказа договорились соседи. Есть оба уровня, значит способ комбинированный.',wrong:{0:'Машины доехали и встали. Без центра здесь некому выдать следующую точку.',1:'Здесь соседи договаривались бы с самого начала. В задаче сначала работал центр.'}},hint:'Принять ответ',passport:network,ask:'Что было до отказа?',answer:'Работали оба уровня управления.'},
 {id:'ways',stamp:'2.3',title:'Как договориться',text:'Третий вопрос § 2. Найди на поле центр и связи между соседями. Линии к центру — первый способ, линии между роботами — второй, всё вместе — третий.',hint:'Где нужны группы',passport:network,ask:'Какие способы управления группой ты знаешь?',answer:QUESTIONS['2.3'][1]},
 {id:'uses',stamp:'2.4',title:'Где нужна группа',text:'Четвёртый вопрос § 2. Здесь БПЛА летят над трубой. Замени её границей, лесом или дорогой: задача останется той же.',hint:'Четыре слова',passport:pipeline,ask:'Где ещё полезна совместная работа?',answer:QUESTIONS['2.4'][1]},
 {id:'words',title:'Четыре слова',who:'human',links:[{label:'Итог § 2',book:'s2'}],text:'Участок проверен, колонна идёт к стрельбищу. Слова § 2 появятся по одному, на трёх языках [уч. 134].',hint:'К задачам роботов',passport:future,say:'Покажите укрытие оператора, траекторию, обход препятствия и группу. Пусть класс назовёт каждый объект на трёх языках.'}
].map(b=>({world:'swarm',who:'both',sound:'wind',...b,id:'ch6-'+b.id}))

const scenario={start:'single',group:'centralized',center:'centralized',peer:'decentralized',combo:'combined',quiz:'combined',ways:'combined',future:'combined',words:'combined'}
const examples=['ants','birds','team'],extra=['patrol','fire','radio','map']
const moving=['center','peer','combo','quiz']
const base=createSwarmSim().state.points.map(p=>[p.x,p.y])
const toWorld=(out,p,y=0)=>out.set((p.x-45)*.36,y,(p.y-32)*.36)
const fixed=1/30
function makeRun(mode,points,radius){
 const sim=createSwarmSim({mode,radioRangeM:radius,dt:fixed})
 const s=sim.state
 // Один и тот же участок для одиночки, группы и повторных попыток.
 for(const p of s.points){[p.x,p.y]=points[p.id];p.status='pending';p.assignedTo=-1}
 for(const r of s.robots)r.targetId=-1
 s.pulses.length=0;s.stats.messages=0
 if(mode==='decentralized')sim.failCenter()
 for(let i=0;i<14&&!s.robots.some(r=>r.targetId>=0);i++)sim.step()
 s.stats.time=0
 return sim
}
function fleetPose(key){
 const pose={at:[0,0,-1],az:-8,el:52,d:29,fov:49,x:.135,y:.045,sway:2,m:{az:0,el:62,d:62,y:.155}}
 if(key==='group')Object.assign(pose,{az:12,el:45,d:30})
 if(key==='center')Object.assign(pose,{az:-10,d:30,el:50,at:[-1,0,-1]})
 if(key==='peer')Object.assign(pose,{az:13,el:63,d:27})
 if(key==='combo')Object.assign(pose,{az:-16,el:42,d:28})
 if(key==='quiz')Object.assign(pose,{az:9,el:42,d:23,x:.17})
 if(key==='ways')Object.assign(pose,{az:40,el:34,d:22,x:-.17,y:.105})
 if(key==='future')Object.assign(pose,{az:-34,el:17,d:16,x:-.24,y:.135})
 return pose
}
const pipePose={at:[0,1.7,-13],d:22,el:25,az:-14,x:.1,y:.052,fov:47,sway:3,m:{d:60,az:0,el:28,y:.15}}
const usePose={...pipePose,az:61,d:11,x:-.17,y:.125,el:15,m:{d:25,az:55,y:.04}}
const examPose={at:[0,1.1,18],az:32,el:19,d:7.2,x:.128,y:-.03,fov:46,m:{d:13,x:0,az:21,y:.16}}
const coords=()=>Array.from({length:8},()=>V())
const getBeat=key=>beats.find(b=>b.id==='ch6-'+key)
export const worlds={swarm:async env=>{
 const {api}=env,scene=new T.Scene(),camera=new T.PerspectiveCamera()
 const height=(x,z)=>Math.max(0,Math.hypot(x,z)-29)*.05*(1+Math.sin(x*.095+z*.115))
 const rig=makeRig(camera,{floor:height})
 const land=await landscape(env,scene,{time:'day',height,segments:100,grass:7200,shadow:16,grassArea:38,clear:(x,z)=>Math.abs(x)<16&&z>-15&&z<25,road:'smoothstep(0.1,1.5,abs(abs(p.y+10.1)-.86))'})
 await env.breathe()
 const field=buildField(scene),bots=fleet(scene),ink=signals(scene),dust=puffs(scene,12,{color:0xe5d6af})
 const swarmStyle=document.createElement('style')
 swarmStyle.textContent='body[data-world=swarm] #funcs{top:15.2em}body.project[data-world=swarm] #funcs{top:16.8em}@media(orientation:portrait){body[data-world=swarm] #funcs{top:12.6em}}'
 document.head.appendChild(swarmStyle)
 const positions=coords(),nodes=coords(),yaw=new Float32Array(8),targets=Array.from({length:16},()=>V())
 const tmp=V(),tmp2=V(),cursor=V(),lead=V(),camAim=V(),plane=new T.Plane(V(0,1,0),0),dustOpt={size:.39,life:.76,op:.36}
 let key,sim,mode,radius,missionName,free=false,started=false,points=base,elapsed=0,acc=0,stage=0,phase=0,dustTime=0,hudTime=0
 let rule,centralRule,worker=null,nat=null,natState=null,epoch=0,stepTime=0,blocked=false,failed=-1,done=false,custom=false,markIndex=0,vote=-1
 const freePose={...fleetPose('group'),az:0,el:64,d:33,x:.09,y:0,m:{d:74,az:0,el:72,y:.145}}
 function move(p,snap=false,d=1.4){if(snap)rig.snap(p);else rig.go(p,d)}
 function prepare(name,hard=false){
  mode=name;sim=makeRun(mode,points,radius);acc=0;elapsed=0;done=false;failed=-1;rule=centralRule=null
  const s=sim.state
  for(const p of s.points)toWorld(targets[p.id],p,.066)
  for(const r of s.robots)if(hard){
   toWorld(positions[r.id],r)
   const dest=targets[r.targetId]
   yaw[r.id]=dest?Math.atan2(positions[r.id].x-dest.x,positions[r.id].z-dest.z):0
  }
 }
 function enter(id,{instant}){
  const last=key;key=id.slice(4);epoch++;blocked=false;nat=natState=null;stepTime=0
  free=false;started=false;custom=false;points=base;missionName='swarm';radius=25;phase=stage=elapsed=acc=dustTime=hudTime=0;failed=vote=-1
  done=false;rule=centralRule=sim=null;dust.clear()
  let pose=fleetPose(key)
  if(scenario[key]){
   prepare(scenario[key],instant||!scenario[last]||last==='start'||last==='words')
   if(key==='words')pose=wordPose()
   if(key==='start')pose={...pose,az:4,el:60,d:29}
  }else if(key==='pipe'||key==='uses'){
   patrol();pose=key==='pipe'?pipePose:usePose
  }else if(key==='remote'||key==='auto'){
   lead.set(0,0,key==='remote'?24:21.5)
   pose=key==='auto'?examPose:{at:()=>camAim.set(0,1.14,lead.z-4),az:0,el:0,d:3.37,x:.098,y:0,fov:42,m:{d:3.37,y:.145}}
  }else if(examples.includes(key)){
   // Фиксированные кадры тестов и браузеры без Worker используют тот же алгоритм локально.
   if(!location.search.includes('manual')&&!worker){
    try{
     worker=new NatureWorker()
     worker.onmessage=e=>{if(e.data.key===epoch){natState=e.data.state;blocked=false}}
     worker.onerror=()=>{worker.terminate();worker=null;if(examples.includes(key)){nat=naturalModel(key);natState=nat.state}}
    }catch{worker=null}
   }
   if(worker){worker.postMessage({name:key,key:epoch});blocked=true}
   else {nat=naturalModel(key);natState=nat.state}
   pose=pipePose
  }
  move(pose,instant||examples.includes(last))
 }
 function patrol(){
  missionName='patrol';sim=createPipelineMission({dt:fixed,maxTimeS:900})
  failed=-1;done=false;phase=acc=0
 }
 function wordPose(){
  if(stage===0)return {at:[-14,1.5,-8.5],d:9.6,az:34,el:18,fov:46,x:.13,y:-.01,m:{d:14.5,az:34,y:.12}}
  if(stage===1)return {at:[0,0,15],d:16,az:12,el:65,fov:52,x:.12,y:.04,m:{d:28,y:.14}}
  if(stage===2)return {at:[1,1,15],d:9,az:-15,el:31,fov:50,x:.115,y:.04,m:{d:19,y:.14}}
  return {...fleetPose('group'),d:21}
 }
 function breakCenter(){
  sim.failCenter();stage=1;phase=0;api.sfx('lost')
  api.log('ЦЕНТР НЕ ОТВЕЧАЕТ')
  if(!free&&key!=='quiz')api.text(mode==='combined'?'Теперь соседи сами разыгрывают точки. Общий план недоступен, но осмотр продолжается.':'Машины закончат текущий осмотр и встанут. Новых назначений нет. В реальных системах возможны аварийные действия.')
 }
 function loseRobot(i){
  failed=i;sim.failRobot(i);api.sfx('lost');phase=0
  if(!free){stage=1;api.text(LOST)}
 }
 function loseDrone(){
  sim.failUav(2);failed=2;stage=1;phase=0;api.sfx('lost')
  if(!free)api.text('Один аппарат выбыл, и соседи поделили его участок. Пустого места нет. Но теперь каждому лететь дальше, поэтому проверка идёт дольше.')
 }
 function substep(action){
  phase=0
  if(action==='go'){stage=1;api.log('КОМАНДА ПЕРЕДАНА');api.sfx('radio')}
  if(action==='permit'&&!stage){stage=1;api.log(order);api.sfx('shot');rig.kick(.047);api.text('Готово: решил человек, выполнила машина [уч. 132]. Без твоей команды робот так и стоял бы перед щитом.')}
  if(action==='center')breakCenter()
  if(action==='robot')loseRobot(sim.state.robots.find(r=>r.alive&&r.targetId>=0)?.id??0)
  if(action==='cut'){
   radius=0;sim.setRadioRange(0);stage=2;api.sfx('lost');api.log('СЕТЬ РАЗОРВАНА')
   api.text(CUT)
  }
  if(action==='rule'){
   radius=25;prepare('decentralized');stage=3
   rule=createRuleUpdateAnim({dt:fixed});centralRule=createRuleUpdateAnim({mode:'centralized',dt:fixed})
   api.text('Минус этого способа: новое правило нужно передать каждому роботу [уч. 133]. С центром хватило бы обновить один компьютер.')
  }
  if(action==='drone')loseDrone()
  if(action==='again'){enter('ch6-'+key,{instant:true});api.text(getBeat(key).text)}
  if(action==='future'){
   stage++
   api.text(stage===1?'*Кто ведёт.* Раньше человек управлял каждым движением, теперь робот едет по программе. Огонь по-прежнему разрешает только человек [уч. 132].':'*Что поручают.* Раньше только разведку, теперь ещё обеспечение и ударные задачи [уч. 132–134].')
   move(stage===1?{...fleetPose('future'),at:()=>nodes[2],d:6,el:14}:{...fleetPose('future'),d:25,el:54})
  }
  if(action==='word'){
   stage++;move(wordPose(),false,1.65)
   api.text('*'+words[stage][0]+'* · '+words[stage][1]+' · '+words[stage][2]+' [уч. 134]'+(stage===3?' Участок проверен. Колонна идёт к стрельбищу.':''))
  }
  if(action==='separation'||action==='alignment'||action==='cohesion'){
   if(!natState)return
   const patch={[action]:!natState.rules[action]}
   if(worker){Object.assign(natState.rules,patch);worker.postMessage({key:epoch,rule:patch})}else nat.setRules(patch)
   api.text(patch[action]?getBeat(key).text:{separation:'Без первого правила птицы сбиваются в кучу: дистанцию никто не держит.',alignment:'Без второго правила каждая летит в свою сторону. Общего направления больше нет.',cohesion:'Без третьего правила стая растягивается: возвращаться к соседям незачем.'}[action])
   stage=1
  }
 }


 function nextAction(){
  if(key==='remote'&&!stage)return ['go','Дать команду']
  if(key==='auto'&&!stage)return ['permit','РАЗРЕШИТЬ']
  if((key==='center'||key==='combo')&&!stage)return ['center','Отключить центр']
  if(key==='peer')return [['robot','Отключить робота'],['cut','Оборвать связь'],['rule','Сменить правило']][stage]
  if(key==='birds'&&!stage)return ['alignment','Без выравнивания']
  if(key==='team'&&!stage)return ['attack','В атаку']
  if(key==='pipe'&&!stage)return ['drone','Потерять один БПЛА']
  if(key==='future'&&stage<2)return ['future',stage?'Что поручат группе':'Кто ведёт машину']
  if(key==='words'&&stage<3)return ['word',words[stage+1][0]]
 }
 function controls(){
  const reset=button('again','Повторить')
  if(key==='remote')return [stage?reset:button('go','Вперёд')]
  if(key==='auto')return stage?[reset]:[button('permit','<span style="background:var(--a);color:#121417;padding:.42em .8em;font-weight:700">РАЗРЕШИТЬ</span>')]
  if(key==='center'||key==='combo')return [stage?reset:button('center',fail)]
  if(key==='peer'){
   if(stage===3)return [reset]
   return [range(radius),[button('robot','Вывести из строя робота'),button('cut','Оборвать связь'),button('rule','Сменить правило взаимодействия')][stage]]
  }
  if(key==='birds')return ['separation','alignment','cohesion'].map((id,i)=>({type:'toggle',id,label:['Разделение','Выравнивание','Сплочение'][i],value:natState?.rules[id]??true}))
  if(key==='team')return [choice('tactic',natState?.tactic||'balanced',['defense','balanced','attack'],['Защита','Баланс','Атака'])]
  if(key==='pipe')return [stage?reset:button('drone','Потерять один БПЛА')]
  if(key==='group'||key==='start')return [reset]
  return []
 }
 function tactic(v){
  if(worker){if(natState)natState.tactic=v;worker.postMessage({key:epoch,tactic:v})}else nat.setTactic(v)
  stage=1;api.text({defense:'Тренер сменил план на *защиту*, и команда отошла к своим воротам.',balanced:'План — *баланс*: команда держит середину поля.',attack:'Тренер сменил план на *атаку*, и команда пошла вперёд.'}[v]+' Но кому отдать пас, игроки по-прежнему решают сами [уч. 134].')
 }
 function labels(){
  const tag=(pos,title,text='',c='r')=>({pos,title,text,c})
  if(key==='remote')return [tag(shield,'Учебный щит',!stage?'С камеры разведчика':phase<1.25?'Сигнал в пути':'Команда получена')]
  if(key==='auto')return [tag(shield,stage?'Команда выполнена':'Учебный щит',stage?'Осмотр завершён':'Ждём разрешения','h')]
  if(key==='center'||key==='combo')return stage?[tag(center,'Центр отключён',key==='combo'?'Управляют соседи':'Новых заданий нет','')]:[tag(operator,'Оператор','Задаёт осмотр','h'),tag(center,'Центральное устройство','Компьютер группы')]
  if(key==='start')return [tag(nodes[0],done?'Заряд исчерпан':'Разведчик',done?'Остались точки':'Едет к отметке')]
  if(key==='peer'){
   if(stage===3)return [tag(center,'Один центр','Общее правило'),tag(nodes[7],'Каждый робот','Местное правило')]
   if(failed>=0)return [tag(nodes[failed],'Отказ робота','Задание освобождено','')]
   return [tag(nodes[2],'Соседи','Сообщают, кто ближе')]
  }
  if(key==='pipe')return stage?[tag(nodes[1],'Участок расширен'),tag(nodes[3],'Участок расширен')]:[tag(nodes[2],'БПЛА','Свой участок трубы')]
  if(key==='words'){
   const w=words[stage]
   return [tag([operator,[1,.1,16.6],shield,center][stage],w[0],w[1]+'<br>'+w[2],stage?'r':'h')]
  }
  return []
 }
 function freeControls(){
  const list=[choice('mode',mode,modeNames,['Центр','Соседи','Вместе'])]
  if(key==='pipe'){
   const m=choice('mission',missionName,extra,['Труба','Очаг','Сигнал','Карта'])
   if(missionName==='patrol')return [m,failed<0?button('drone','Потерять БПЛА'):button('reset','Повторить')]
   return [m,button('reset','Повторить')]
  }
  if(mode!=='centralized')list.push(range(radius))
  if(!started)list.push(button('start','Запустить рой'),button('shuffle','Другой участок'))
  else{
   list.push(button('reset','Заново'))
   if(!done){
    list.push(button('robot','Отказ робота'))
    if(sim.state.center.alive)list.push(button('center',fail))
   }
  }
  return list
 }
 function exercise(name){
  missionName=name;elapsed=phase=acc=0;started=true;done=false;failed=-1
  if(name==='patrol')patrol()
  if(name==='fire')sim=createGradientMission()
  if(name==='radio')sim=createTriangulationMission()
  if(name==='map')sim=createLawnmowerMission()
  move(name==='patrol'?pipePose:freePose)
  api.goal(['Потеряй один БПЛА и проследи за соседями.','Проследи, как машины окружают очаг по показаниям датчиков.','Пеленги сходятся с погрешностью. Найди треугольник ошибок.','БПЛА делят карту на полосы и летят змейкой.'][extra.indexOf(name)])
 }
 function resetFree(){
  stage=0;started=false;cursor.set(0,.1,0);prepare(mode,true);api.goal(mission)
 }
 function startFree(){
  if(started)return
  started=true;api.goal('Проверь все точки. Нажатие на робота имитирует отказ.');api.sfx('relay');api.refresh()
 }
 function control(k,v){
  if(k==='radius'){radius=+v;sim.setRadioRange(radius);return}
  if(free){
   if(k==='mission'||(k==='reset'&&key==='pipe'))exercise(k==='mission'?v:missionName)
   else if(k==='mode'){mode=v;resetFree()}
   else if(k==='reset')resetFree()
   else if(k==='shuffle'){
    points=createSwarmSim({seed:++markIndex+42}).state.points.map(p=>[p.x,p.y]);custom=true;resetFree()
   }else if(k==='start')startFree()
   else if(k==='center'){breakCenter();api.goal(mode==='combined'?'Соседи продолжают осмотр.':'Новых назначений нет. Дождись остановки.')}
   else if(k==='robot'){const r=sim.state.robots.find(r=>r.alive);if(r)loseRobot(r.id)}
   else if(k==='drone')loseDrone()
  }else if(k==='tactic')tactic(v)
  else substep(k)
  api.refresh()
 }
 function place(pos){
  if(Math.abs(pos.x)>15.5||Math.abs(pos.z)>10.6||(pos.x<-11.3&&pos.z<-6.3)){api.toast('Выбери точку внутри участка');return}
  let closest=Infinity,index=0
  for(let i=0;i<targets.length;i++){
   const d=pos.distanceToSquared(targets[i])
   if(d<closest){closest=d;index=i}
  }
  for(let i=0;i<targets.length;i++)if(i!==index&&pos.distanceToSquared(targets[i])<3.5){api.toast('Точки слишком близко');return}
  if(!custom)points=base.map(p=>p.slice())
  custom=true;points[index]=[pos.x/.36+45,pos.z/.36+32];prepare(mode,true);api.sfx('tap')
 }
 function hit(ray){
  if(!free||key==='pipe'||!ray.ray.intersectPlane(plane,tmp))return
  if(!started){place(tmp);return}
  if(done)return
  for(const r of sim.state.robots)if(r.alive&&ray.ray.distanceSqToPoint(tmp2.copy(positions[r.id]).setY(.55))<1.3){loseRobot(r.id);api.refresh();return}
 }
 function press(code){
  if(!free||key==='pipe')return
  if(code==='Space'){if(!started)place(cursor);else if(done)control('reset')}
  if(code==='KeyR')control('reset')
  if(code==='KeyC')startFree()
 }
 function updateNature(dt){
  const period=key==='ants'?.027:key==='birds'?.05:.064
  stepTime+=dt
  if(stepTime<period||worker&&blocked)return
  const steps=Math.min(8,Math.floor(stepTime/period));stepTime-=steps*period
  if(worker){blocked=true;worker.postMessage({key:epoch,steps})}
  else for(let i=0;i<steps;i++)nat.step()
 }


 function report(s){
  const z=s.stats,score=z.completed+'/'+s.points.length
  if(free){
   api.hud({'ОСМОТРЕНО':score,'ВРЕМЯ':z.time.toFixed(1)+' с','СООБЩЕНИЯ':z.messages,'ПОВТОРЫ':z.duplicated})
   return
  }
  if(key==='quiz'||key==='ways'||key==='future'||key==='words')return
  if(rule){
   api.text('Минус этого способа: новое правило нужно передать каждому [уч. 133].<br>С центром обновлено *'+centralRule.state.updatedCount+' из 1*, без центра *'+rule.state.updatedCount+' из 8*.')
   return
  }
  let msg=getBeat(key).text
  if(key==='start'&&done)msg='Заряд кончился, а точки ещё остались. Помочь некому. Отправим на это же поле группу.'
  if(key==='group'&&done)msg='Все точки осмотрены. Роботы работали одновременно, поэтому группа справилась там, где одному не хватило заряда [уч. 132–133].'
  if(stage&&key==='center')msg=s.stalled?'Все встали: без центра некому дать новую точку [уч. 133]. Это главный минус централизованного управления.':'Центр отключён. Роботы доедут до своих точек, а дальше?'
  if(stage&&key==='combo')msg='Центра нет, но работа не встала: соседи сами делят оставшиеся точки. В этом плюс комбинированного способа.'
  if(key==='peer'&&stage===1)msg=LOST
  if(key==='peer'&&stage===2)msg=CUT
  api.text(msg+'<br><small style="font-family:var(--mono)">Модель · осмотрено '+score+' · '+z.time.toFixed(1).replace('.',',')+' с'+(mode==='single'?' · заряд '+s.robots[0].energy:'<br>Сообщений '+z.messages+' · '+(s.stalled?'осталось '+z.lost:'повторов '+z.duplicated))+'</small>')
 }
 function finish(s){
  done=true
  if(free){
   if(s.stats.completed===s.points.length){
    // Отдельный результат для каждой расстановки, чтобы не сравнивать разные задачи.
    const key=custom?'swarm-'+points.map(p=>p.map(x=>x.toFixed(2)).join('_')).join('-'):'swarm'
    const rec=api.record(key,+s.stats.time.toFixed(2),'min')
    api.goal('Все точки осмотрены. '+(rec.win?'Новый рекорд':'Лучшее время')+' на участке — '+rec.best+' с.');api.sfx('ok')
   }else api.goal('Осмотр остановлен. Остались точки без исполнителя. Измени способ управления и попробуй снова.')
   api.refresh()
  }else if(key==='start'||key==='group'||key==='center'){
   api.log(s.stalled?(key==='start'?'ЗАРЯД ИСЧЕРПАН':'НЕТ НОВЫХ НАЗНАЧЕНИЙ'):'УЧАСТОК ПРОВЕРЕН');api.sfx(s.stalled?'lost':'ok');api.refresh()
  }
  report(s)
 }
 function tickRun(dt){
  const s=sim.state
  if(done||free&&!started||key==='words'&&stage!==3)return
  let speed=free?1:key==='start'?1.45:key==='group'?.73:.56
  if(!free){
   if(moving.includes(key)&&!stage&&s.stats.time>=.8)return
   if(key==='peer'&&stage===1&&s.stats.time>=2.35)return
   if(key==='peer'&&stage===2)speed=1.24
   if(stage&&(key==='center'||key==='combo'||key==='quiz'))speed=1.12
  }
  acc+=dt*(rule?1:speed)
  while(acc>=fixed){
   acc-=fixed
   if(rule){rule.step();centralRule.step();if(rule.done){done=true;report(s);api.sfx('ok');break}}
   else{
    sim.step()
    if(sim.done||s.stats.completed===s.points.length&&!(key==='peer'&&stage===2&&!free&&s.stats.duplicated===0)||free&&!s.robots.some(r=>r.alive)){finish(s);break}
   }
  }
 }
 function showRun(dt,c){
  const s=sim.state,show=!(key==='words'&&stage<3),solid=c.project||c.narrow
  if(!show)return
  if(free&&!started){
   cursor.x=clamp(cursor.x+c.input.x*dt*9,-15,15);cursor.z=clamp(cursor.z-c.input.y*dt*9,-10,10)
   ink.mark(cursor,HUMAN,.35);ink.diamond(cursor,.18,HUMAN)
  }
  if(!rule&&key!=='words'&&key!=='future'&&key!=='ways'){
   for(let i=0;i<s.points.length;i++){
    const p=s.points[i],pos=targets[i],finished=p.status==='done'
    ink.mark(pos,p.visits>1?BAD:finished?OK:HUMAN,finished?.39:.53)
    if(!finished)ink.diamond(pos,.175,HUMAN)
   }
  }
  const drift=elapsed<1.05&&!free
  for(let i=0;i<s.robots.length;i++){
   const r=s.robots[i],p=positions[i],node=nodes[i],x=p.x,z=p.z
   toWorld(tmp,r)
   p.lerp(tmp,dt===0?1:1-Math.exp(-dt*(drift?6:18)))
   // Разошедшиеся сети могут отправить несколько машин в одну и ту же точку.
   for(let j=0;j<i;j++){
    const other=positions[j],dx=p.x-other.x,dz=p.z-other.z,d=Math.hypot(dx,dz)
    if(d<1.51){p.x+=(d>1e-4?dx/d:1)*(1.51-d);p.z+=(d>1e-4?dz/d:0)*(1.51-d)}
   }
   const dist=Math.hypot(p.x-x,p.z-z)
   if(dist>.001)yaw[i]+=angleTo(yaw[i],Math.atan2(x-p.x,z-p.z))*(1-Math.exp(-dt*13))
   bots.car(i,p,yaw[i],dist)
   node.copy(p);node.y=1.33
   if(dist>.008&&dustTime>.1&&(i+Math.floor(elapsed*10))%3===0)dust.emit(p.x+Math.sin(yaw[i])*.62,.13,p.z+Math.cos(yaw[i])*.62,dustOpt)
   if(!r.alive){ink.mark(p,BAD,1.08);ink.diamond(node,.225,BAD);continue}
   if(rule){
    const active=i===rule.state.updatingIndex
    ink.mark(p,rule.state.robotVersions[i]?OK:active?ROBOT:0xbec3bd,active?1+rule.state.nodeProgress*.55:1)
   }else if(r.targetId>=0&&!done){
    tmp.copy(p);tmp.y=.07
    ink.line(tmp,targets[r.targetId],ROBOT,solid?.059:.038,.54)
   }
  }
  if(dustTime>.1)dustTime=0
  if(rule){ink.hub(true,elapsed,false);ink.mark(center,centralRule.done?OK:ROBOT,1.24);return}
  const hub=mode==='combined'||mode==='centralized'
  if(hub)ink.hub(s.center.alive,elapsed,s.center.alive&&key!=='ways')
  if(mode==='single')return
  for(let i=0;i<s.links.length;i++){
   const l=s.links[i],a=l[0]===-1?center:nodes[l[0]],b=nodes[l[1]]
   ink.line(a,b,ROBOT,(solid?.053:.037)*(l[0]===-1?1:.72),l[0]!==-1&&hub?.73:0)
   if(!done&&(!free||started))ink.pulse(a,b,(elapsed*.91+i*.213)%1,ROBOT,solid?.183:.143)
  }
 }
 function showTraining(dt){
  const auto=key==='auto',old=lead.z
  lead.z=auto?21.5-3*ease(elapsed/2.9):24-(stage?2.5*ease((phase-1.25)/1.7):0)
  if(stage&&!auto&&phase>=1.25&&stage===1){stage=2;api.sfx('servo');api.text('Сначала ушла команда, потом сдвинулся кадр. Ты остаёшься в укрытии, но можешь не успеть за обстановкой [уч. 132].');api.refresh()}
  if(auto){
   bots.car(0,lead,0,old-lead.z)
   if(stage&&phase<.14)ink.line(tmp.set(0,.99,lead.z-.6),shield,0xfff6df,.016)
  }
  if(Math.abs(old-lead.z)>.01&&dustTime>.15){dust.emit(0,.1,lead.z+.59,dustOpt);dustTime=0}
 }
 function showWords(){
  if(!stage){ink.diamond(operator,.22,HUMAN);return}
  const u=stage===1?.02+.96*((phase/10)%1):.32+.43*((phase/6)%1)
  field.curve.getPointAt(u,lead);field.curve.getTangentAt(u,tmp)
  bots.car(0,lead,Math.atan2(-tmp.x,-tmp.z),lead.distanceTo(positions[0]))
  positions[0].copy(lead);field.detour.draw(Math.min(1,u+.12));field.detour.uniforms.flow.value=phase
  if(stage===2)ink.mark(shield,HUMAN,1.12)
 }
 function showPipe(dt){
  const s=sim.state
  acc+=dt
  while(acc>=fixed){acc-=fixed;sim.step()}
  const uavs=s.uavs
  for(let i=0;i<uavs.length;i++){
   const u=uavs[i],p=nodes[i],x=u.s*.025-12.5
   p.set(x,3.6+.13*Math.sin(elapsed*2+i)+i%2*.7,pipeZ(x))
   if(!u.alive){if(phase<1.5)ink.diamond(p,.31,BAD);continue}
   yaw[i]+=angleTo(yaw[i],-u.dir*Math.PI/2)*(1-Math.exp(-dt*6))
   bots.air(i,p,yaw[i],elapsed,.88)
   const start=u.segStart*.025-12.5,end=u.segEnd*.025-12.5
   ink.line(p,tmp.set(x,1.34,p.z),ROBOT,.032,.48)
   for(let j=0;j<12;j++){
    const a=start+.1+(end-start-.2)*j/12,b=start+.1+(end-start-.2)*(j+1)/12
    ink.line(tmp.set(a,1.38,pipeZ(a)),tmp2.set(b,1.38,pipeZ(b)),ROBOT,u.expandedByFail?.105:.059)
   }
   ink.diamond(tmp.set(start,1.38,pipeZ(start)),.174,ROBOT)
   if(i===uavs.length-1)ink.diamond(tmp.set(end,1.38,pipeZ(end)),.174,ROBOT)
  }
  if(free&&hudTime>.2){api.hud({'БПЛА':s.activeCount,'РАЗРЫВ':s.coverageGapM+' м'});hudTime=0}
 }
 function showExtra(dt){
  const s=sim.state
  if(missionName==='fire'){
   acc+=dt
   while(acc>=fixed){acc-=fixed;sim.step()}
   const mx=x=>(x-50)*.3,mz=y=>(y-50)*.22
   const sx=mx(s.source.x),sz=mz(s.source.y),ex=mx(s.estimatedSource.x),ez=mz(s.estimatedSource.y)
   ink.mark(tmp.set(sx,.04,sz),0xffffff,.62)
   ink.mark(tmp.set(ex,.04,ez),ROBOT,s.standoffM*.26)
   ink.diamond(tmp.set(ex,.8,ez),.24,ROBOT)
   for(let i=0;i<s.robots.length;i++){
    const r=s.robots[i],p=positions[i],ox=p.x,oz=p.z
    p.set(mx(r.x),0,mz(r.y))
    const d=Math.hypot(p.x-ox,p.z-oz)
    bots.car(i,p,-r.heading-Math.PI/2,d,.9)
    nodes[i].set(p.x,1.2,p.z)
    ink.line(nodes[i],tmp.set(ex,.5,ez),ROBOT,.032,.7)
   }
   if(hudTime>.2){
    api.hud({'ОХВАТ':Math.round(s.angularSpanDeg)+'°','ОШИБКА':s.estErrorM.toFixed(1).replace('.',',')+' м','РЕЖИМ':s.surrounded?'ОКРУЖЁН':'ПОИСК'})
    hudTime=0
   }
  }else if(missionName==='radio'){
   acc+=dt
   if(acc>=.45){acc=0;if(!sim.done)sim.step()}
   const mx=x=>(x-500)*.028,mz=y=>(y-500)*.02
   const sx=mx(s.source[0]),sz=mz(s.source[1])
   ink.mark(tmp.set(sx,.04,sz),0xffffff,.5)
   for(let i=0;i<s.stations.length;i++){
    const st=s.stations[i],p=positions[i]
    p.set(mx(st[0]),0,mz(st[1]))
    const ang=s.bearingsRad[i]
    bots.car(i,p,-ang-Math.PI/2,0,.95)
    nodes[i].set(p.x,.9,p.z)
    const len=22
    ink.line(nodes[i],tmp.set(p.x+Math.cos(ang)*len,.9,p.z+Math.sin(ang)*len*.72),ROBOT,.045)
    for(const edge of [s.coneMinRad[i],s.coneMaxRad[i]]){
     ink.line(nodes[i],tmp.set(p.x+Math.cos(edge)*len,.85,p.z+Math.sin(edge)*len*.72),ROBOT,.022,.75)
    }
   }
   if(s.triangle){
    for(let i=0;i<3;i++){
     const a=s.triangle[i],b=s.triangle[(i+1)%3]
     ink.line(tmp.set(mx(a[0]),.2,mz(a[1])),tmp2.set(mx(b[0]),.2,mz(b[1])),BAD,.065)
    }
   }
   if(s.estimatedPos)ink.diamond(tmp.set(mx(s.estimatedPos[0]),.7,mz(s.estimatedPos[1])),.24,ROBOT)
   if(s.averagedPos)ink.mark(tmp.set(mx(s.averagedPos[0]),.05,mz(s.averagedPos[1])),OK,.65)
   if(hudTime>.2){
    api.hud({'ЗАМЕРЫ':s.steps,'ОШИБКА':s.fixErrorM.toFixed(0)+' м','СРЕДНЯЯ':s.averagedErrorM.toFixed(0)+' м'})
    hudTime=0
   }
  }else if(missionName==='map'){
   acc+=dt*1.6
   while(acc>=fixed){acc-=fixed;sim.step()}
   const mx=x=>(x-200)*.07,mz=y=>(y-160)*.065
   for(let i=0;i<s.uavs.length;i++){
    const u=s.uavs[i],p=nodes[i]
    p.set(mx(u.x),3.1+(i%2)*.45,mz(u.y))
    bots.air(i,p,-u.heading-Math.PI/2,elapsed,.82)
    ink.line(p,tmp.set(p.x,.08,p.z),ROBOT,.03,.45)
    for(let j=1;j<u.wpIndex&&j<u.waypoints.length;j++){
     const a=u.waypoints[j-1],b=u.waypoints[j]
     ink.line(tmp.set(mx(a[0]),.08,mz(a[1])),tmp2.set(mx(b[0]),.08,mz(b[1])),ROBOT,.055)
    }
    if(u.wpIndex>0&&u.wpIndex<u.waypoints.length){
     const a=u.waypoints[u.wpIndex-1]
     ink.line(tmp.set(mx(a[0]),.08,mz(a[1])),tmp2.set(p.x,.08,p.z),ROBOT,.055)
    }
   }
   if(hudTime>.2){
    api.hud({'ПОКРЫТИЕ':Math.round(s.coveragePct)+' %','ВРЕМЯ':s.elapsedS.toFixed(0)+' с','БПЛА':s.uavCount})
    hudTime=0
   }
  }
 }
 function update(t,dt,c){
  elapsed+=dt;phase+=dt;dustTime+=dt;hudTime+=dt
  bots.begin();ink.begin()
  field.impact.visible=key==='auto'&&stage>0
  field.reticle.visible=key==='auto'&&!stage||key==='remote'
  field.detour.mesh.visible=key==='words'&&(stage===1||stage===2)
  if(examples.includes(key)){
   updateNature(dt)
  }else if(key==='remote'||key==='auto'){
   showTraining(dt)
  }else if(key==='pipe'||key==='uses'){
   if(missionName==='patrol')showPipe(dt)
   else showExtra(dt)
  }else if(key==='words'){
   showWords()
   if(stage===3&&sim){tickRun(dt);showRun(dt,c)}
  }else if(sim){
   tickRun(dt);showRun(dt,c)
   if(hudTime>.25){report(sim.state);hudTime=0}
  }
  bots.end();ink.end();dust.update(dt)
  rig.update(dt,t)
  land.focus(rig.pose.at.x,rig.pose.at.z)
  land.update(t,c.q,camera)
 }
 function space(){
  const next=nextAction()
  if(!next)return false
  if(next[0]==='attack')tactic('attack')
  else substep(next[0])
  return true
 }
 function hint(){
  const next=nextAction()
  return next?next[1]:undefined
 }
 function answer(id,i,ok){
  if(key!=='quiz')return
  vote=i
  if(i===0){prepare('centralized',true);breakCenter();stage=1}
  else if(i===1){prepare('decentralized',true);stage=1}
  else{prepare('combined',true);breakCenter();stage=1}
  if(!ok)rig.kick(.045)
  api.refresh()
 }
 function plot(g,w,h,id,t,pal){
  if(examples.includes(key))naturePlot(g,w,h,key,t,pal,natState)
  else if(key==='future')triples(g,w,h,t,pal)
 }
 function goalText(){
  return key==='pipe'?'Потеряй один БПЛА и проследи за соседями.':mission
 }
 function setFree(on){
  free=on
  if(on){
   if(key==='pipe')exercise('patrol')
   else{if(!modeNames.includes(mode))mode='combined';resetFree();move(freePose,false,1.1)}
  }
 }
 return {
  scene,camera,exposure:1.02,
  enter,update,labels,controls,freeControls,control,space,hint,answer,plot,hit,press,goalText,setFree,
  free:()=>['start','group','center','peer','combo','pipe'].includes(key),
  orbit:rig.orbit,zoom:rig.zoom,quality:land.quality,
  dispose(){worker?.terminate();worker=null;dust.clear();swarmStyle.remove()}
 }
}}

