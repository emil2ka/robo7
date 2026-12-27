import * as T from 'three'
import {makePlatform} from '../platform.js'
import {makeArgo} from '../machines/argo.js'
import {makeRig} from '../core/rig.js'
import {landscape} from '../core/landscape.js'
import {V,HUMAN,ROBOT,TRUTH,contact,beam,ring,ribbon,puffs,smooth,clamp,lerp,damp,angleTo} from '../core/kit.js'
import {field,curtain,thermal,demonstration} from './ch7-field.js'

const why='<h3>Задачи для роботов</h3><p>Робот должен самостоятельно собирать информацию бортовыми сенсорами, обрабатывать её и принимать решения прежде, чем условия существенно изменятся [уч. 135]. Программу действий задаёт человек [уч. 139].</p>'
const functions='<h3>Основные функции</h3><p>Ведение разведки, обнаружение и поражение стационарных и подвижных целей, огневая поддержка подразделений, патрулирование и охрана важных объектов [уч. 135].</p><h3>По полезной нагрузке</h3><p>Дымовые завесы, дистанционная постановка мин, проходы в минных полях, доставка грузов и боеприпасов [уч. 135].</p><p>На полигоне показаны учебные макеты. Кассета, катки и крепление ящика условны. Порядок смены оборудования не показан.</p>'
const sensors='<h3>Наблюдение в дыму</h3><p>У «Платформы-М» есть РЛС «Фара» [уч. 124]. Дым перекрывает обзор камеры, ослабляет тепловое изображение и даёт ложные близкие отражения лидара. Радару он почти не мешает [доп. sensors]. Полезно сверять показания разных датчиков [уч. 137].</p><p>Яркость в тепловизоре и отметки радара условны. Щиты подогреты для опыта.</p>'
const link='<h3>Кто ориентируется</h3><p>Обычно это обязанность оператора. Если связь прервана, робот ориентируется по собственным программам и алгоритмам [уч. 136]. Выдержка перед возвратом задана для этого упражнения.</p><p>GPS — одна из систем [[ГНСС]]. Помехи [[РЭБ]] могут заглушить спутниковый сигнал [доп. gnss]. Без него робот оценивает путь по движению приводов и инерциальным датчикам. Ошибка копится. Узнавание места помогает поправить траекторию [доп. slam].</p>'
const order=(task,conditions)=>'<b style="color:var(--a)">ЗАДАЧА · КОМАНДИР</b><br>'+task+'<br><b>УСЛОВИЯ</b> · '+conditions
const orders=[
 {task:'Прикрыть переход дымом.',conditions:'Своей камере тоже мешает дым.',options:['Только камера','Камера и РЛС'],right:1,
  good:'Сверяю изображение с отметкой РЛС.',bad:'Пытаюсь найти щит по видео.',
  why:'Радар почти не замечает дыма [доп. sensors].',error:'Вместо щита камера видит дым [доп. sensors].'},
 {task:'Открыть проход для колонны.',conditions:'Командир обозначил полосу среди макетов.',options:['Пройти с тралом','Обойти полосу'],right:0,
  good:'Веду трал по заданной полосе.',bad:'Останавливаюсь за границей полосы.',
  why:'Место выбрал человек, машина выполнила задачу [уч. 135].',error:'Объезд оставляет макеты на пути колонны.'}
]
const payload=[
 ['Ещё четыре функции зависят от нагрузки, то есть от того, что на робота поставили. *Первая — дымовая завеса:* за ней ничего не видно [уч. 135].','Показать кассету'],
 ['*Вторая — дистанционная постановка мин* [уч. 135]. Людей рядом нет, машина едет одна. За ней остаются учебные макеты.','Пустить трал'],
 ['*Третья — проход в минном поле* [уч. 135]. Робот катит перед собой тяжёлый трал и расчищает полосу. Здесь только макеты.','Доставить ящик'],
 ['*Четвёртая — доставка грузов и боеприпасов* [уч. 135]. Ящик едет на корме «Арго».','К учебным щитам']
]
const views=[
 ['Камера','Щиты закрыл дым. *Камера* видит только его. [[Лидар]] тоже обманут: свет отражается от дыма [доп. sensors]. Проверим другие приборы.'],
 ['Тепловизор','*Тепловизор* видит тепло, а не свет. Подогретый щит ещё заметен, но уже хуже [доп. sensors].'],
 ['РЛС «Фара»','*Радар* «Фара» посылает радиоволны, и дым им почти не мешает [доп. sensors]. Вывод: один прибор может подвести, поэтому показания *сверяют* [уч. 137].']
]
export const beats=[
 {id:'start',tab:'Зачем',tag:'§ 3 · Задачи для роботов',title:'Зачем роботу думать самому',text:'«Робот должен сам собирать информацию, обрабатывать её и принимать решение раньше, чем условия изменятся» [уч. 135].{{увидел, понял, решил — и всё это быстро, пока обстановка прежняя.}}',links:[{label:'План § 3',book:'p3'}],hint:'Осмотреть рубеж',funcs:'rrrrh',passport:why,
  ask:'Что должно произойти между измерением и действием?',answer:'Робот обрабатывает данные и выбирает действие по программе.'},
 {id:'risk',title:'Кого отправить вперёд?',text:'«Снижение потерь личного состава — одна из главных задач любого командира» [уч. 135]. Ты остаёшься в укрытии.',hint:'Вызвать вторую машину',funcs:'hhrhh',passport:why,
  ask:'Чем здесь рискует оператор?',answer:'На открытый участок выезжает машина. Оператор наблюдает из укрытия.'},
 {id:'priority',title:'Роботизация войск',text:'«Роботизация войск — один из важнейших приоритетов модернизации ВС РК» [уч. 135].',hint:'Начать разведку',funcs:'hhrhh',passport:why,
  say:'Покажите гусеничную и колёсную машины. Важно и то, насколько умело ими пользуются [уч. 135].'},
 {id:'scout',tab:'Функции',title:'Разведка у вышки',text:'*Функция 1 — разведка* [уч. 135]. Ты смотришь глазами «Платформы-М»: она едет и показывает дорогу.',hint:'Включить тепловизор',funcs:'hhrrh',passport:functions,
  ask:'Что делает разведчик?',answer:'Собирает информацию об обстановке и передаёт оператору.'},
 {id:'thermal',title:'Обнаружение целей',text:'*Функция 2 — обнаружение целей*, и неподвижных, и движущихся [уч. 135]. Тепловизор видит тепло, поэтому щиты для опыта подогрели. Найди оба.',hint:'Вернуть обычный вид',funcs:'--rhh',passport:sensors,
  ask:'Разрешает ли яркая отметка открыть огонь?',answer:'Нет. Датчик даёт информацию, решение принимает человек [уч. 132].'},
 {id:'support',title:'Огневая поддержка',text:'*Функция 3 — огневая поддержка* [уч. 135]. Модуль повернулся к щиту и ждёт. Без разрешения человека он молчит [уч. 132].',hint:'Проверить периметр',funcs:'--rhh',who:'human',passport:functions,
  ask:'Что изменилось после обнаружения щита?',answer:'Модуль повернулся к щиту. Разрешения на огонь ещё нет.'},
 {id:'patrol',title:'Патрулирование и охрана',text:'*Функция 4 — патрулирование и охрана* [уч. 135]. Ты задал круг около вышки. Машина держится его сама.',hint:'Сменить нагрузку',funcs:'rrrhh',passport:functions,
  ask:'Кто выбрал, что охранять?',answer:'Человек задал объект и маршрут. Машина держится пути.'},
 {id:'load',title:'Что меняет нагрузка?',text:payload[0][0],hint:payload[0][1],funcs:'rr--h',passport:functions,
  say:'Показывайте по одной функции на пробел. Спросите, что придётся заменить на машине для следующей задачи.'},
 {id:'fire',tab:'Щиты',title:'Решение за тобой',text:'Перед тобой учебные щиты. Разрешить демонстрацию или пропустить её? [уч. 132]',hint:'Запросить разрешение',who:'human',funcs:'---hh',passport:functions+'<p>Решение о применении оружия принимает человек [уч. 132]. Демонстрация постановочная.</p>',
  ask:'Что сделает робот, если оставить запрос без ответа?',answer:'Огонь останется заблокирован. Можно отклонить запрос и продолжить урок.'},
 {id:'sensors',tab:'Дым',title:'Что видно в дыму?',text:views[0][1],hint:'Включить тепловизор',plot:'corner',plotTitle:'Кто видит сквозь дым',plotNote:'Условно',funcs:'--rhh',passport:sensors,
  ask:'Почему лучше сверить данные нескольких приборов?',answer:'Они по-разному реагируют на дым. Камера теряет видимость, тепловизор видит хуже, РЛС почти не испытывает помех.'},
 {id:'lost',tab:'Связь',log:'СВЯЗЬ ПОТЕРЯНА',title:'Команды не доходят',text:'Связь оборвалась, команды не доходят. Теперь машина действует по своей программе [уч. 136]. Здесь программа велит: сначала стой и жди.',hint:'Держать позицию',who:'robot',funcs:'rrr--',sound:'radio',passport:link,
  ask:'Может ли оператор сейчас вести машину?',answer:'Нет. В этом упражнении робот выполняет заранее заданную программу ожидания и возврата.'},
 {id:'return',title:'Возврат по следу',text:'Пока спутники видны, робот знает своё место и едет точно по следу [уч. 136]. Но сигнал могут заглушить [доп. gnss]. Что тогда?',hint:'Проверить без GPS',who:'robot',funcs:'rrrr-',passport:link,
  ask:'Почему при повторном проезде оценка пути снова совпала с дорогой?',answer:'Машина узнала вышку и уточнила своё место.',err:'Второй круг сам по себе ошибку не снижает. Её уменьшает узнавание пройденного места [уч. 138] [доп. slam].'},
 ...orders.map((o,i)=>({id:i?'lane':'cross',tab:i?undefined:'Задачи',tag:'Частная тактическая задача',title:i?'Проход для колонны':'Переход под прикрытием',text:order(o.task,o.conditions),hint:'Показать решение',funcs:'hhrr-',who:'human',passport:i?functions:sensors,ask:o.task+' '+o.conditions+' Что выберете?',answer:o.good+' '+o.why})),
 {id:'quiz',title:'Что зависит от нагрузки?',text:'Две из этих функций основные. А для одной на робота нужно поставить особое оборудование. Для какой?',hint:'Сверить с учебником',funcs:'rrrhh',who:'human',passport:functions,
  quiz:{options:['Патрулирование','Проход в минном поле','Ведение разведки'],right:1,why:'Для прохода понадобился трал [уч. 135].',wrong:{0:'Патруль обходит вышку и без трала. Это основная функция.',2:'Разведка входит в основные функции. Вспомни катки перед корпусом.'}},
  ask:'Какая из функций относится к дополнительным по нагрузке?',answer:'Создание прохода в минном поле.'},
 {id:'stamp',stamp:'3.1',title:'Рубеж пройден',text:'Колонна у руин. Связь снова пропадает. Как машине запомнить дорогу и найти себя на карте?',hint:'Войти в руины',funcs:'rrrr-',who:'robot',passport:functions,
  ask:'Что понадобится в руинах без спутниковой навигации?',answer:'Карта и оценка своего положения. Перейдите к методам SLAM.'}
].map(b=>({world:'range7',sound:'night',who:'both',credit:true,...b,id:'ch7-'+b.id}))


const PI=Math.PI,button=(id,label)=>({id,label,type:'button'})
const pos=(at,az,el,d,x=.14,y=.03,m={},fov=45)=>({at,az,el,d,x,y,fov,sway:1.8,m:{d:d*1.78,x:0,y:.16,...m}})
const lessons=Object.fromEntries(beats.map(b=>[b.id.slice(4),b]))
export const worlds={range7:async env=>{
 // В узком кадре индикаторы главы идут отдельной строкой под статусом.
 const style=document.createElement('style')
 style.textContent=`
 body[data-world=range7] #funcs{top:12.7em}
 body[data-world=range7].project #funcs{top:14.4em}
 @media(orientation:portrait){
  body[data-world=range7] #funcs{top:11em}
  body[data-world=range7].project #funcs{top:12em}
  body[data-world=range7] #stampbox{top:8.7em}
  body[data-world=range7].free #caption{width:57vw;bottom:4%}
  body[data-world=range7].free #goal{bottom:21%}
  body[data-world=range7] #plot.corner{top:8.3em}
 }
 `
 document.head.append(style)
 const {api}=env,scene=new T.Scene(),camera=new T.PerspectiveCamera()
 const height=(x,z)=>Math.max(0,Math.hypot(x,z)-22)*(.075+.06*Math.cos(.21*x+.15*z))
 const land=await landscape(env,scene,{time:'evening',tint:1.22,height,shadow:9,size:99,segments:74,grass:4500,grassArea:32,
  clear:(x,z)=>Math.abs(x)<2||Math.abs(x-4)<1.5||Math.abs(Math.hypot(x+3.6,z-4)-3.6)<1.25||Math.abs(z+10)<1,
  road:'smoothstep(.9,2.4,min(min(abs(p.x),abs(p.x-4.)),abs(length(p-vec2(-3.6,4.))-3.6)))'})
 await env.breathe()
 const vehicle=makePlatform(),argo=makeArgo(),p=vehicle.root,a=argo.root,turret=p.userData.turret
 scene.add(p,a);contact(p,2.15,2.58);contact(a,3.25,4.9)
 p.rotation.y=a.rotation.y=PI;a.position.set(4,0,14)
 await env.breathe()
 const {trawl,rack,box,shields,discs}=field(scene,p,a),target=shields[0],rig=makeRig(camera,{floor:height})
 const smoke=curtain(scene),heat=thermal(scene,land.sky),demo=demonstration(scene,p,target,rig,api)
 const dust=puffs(scene,7),puff={size:.55,life:.84,op:.34,vy:.2,vz:.46}
 const ray=beam(scene,ROBOT,.009,.8),eye=p.getObjectByName('platm__oeb'),start=V(),end=V()
 const path=ribbon(scene,ROBOT,{width:.127,kind:'dashdot'}),truth=ribbon(scene,TRUTH,{width:.075,kind:'dash'}),estimate=ribbon(scene,ROBOT,{width:.105})
 const circuit=Array.from({length:121},(_,i)=>[-3.6+3.6*Math.cos(i*PI/60),4-3.6*Math.sin(i*PI/60)])
 const back=Array.from({length:101},(_,i)=>[0,-3+i*.135])
 const drift=back.map(([x,z],i)=>[1.55*(i/100)**1.42,z])
 const goal=ring(scene,HUMAN,1.21,.11),fix=ring(scene,ROBOT,.65,.073)
 const road=ring(scene,HUMAN,.44,.056);road.position.set(0,.04,1)
 truth.set(back)
 const point=V(),focus=()=>point.copy(p.position).setY(.65),cargo=()=>point.copy(a.position).setY(1),rear=()=>point.copy(p.position).setY(.44).addScaledVector(axis,-1.2),axis=V()
 const poses={
  start:pos(focus,-142,8,3.85,.14,.005,{d:7.15,y:.115},36),risk:pos(focus,-35,8,3.3,.15,.005),
  priority:pos([2,.96,9],-163,10,7.35,.10,.01,{d:16}),
  scout:pos(focus,53,14,3.25),thermal:pos([-1.42,1.02,-10],0,4,9.7,.115,.035,{d:21.6,y:.12},36),
  support:pos(focus,141,13,2.36,.15,.025,{d:4.8},34),patrol:pos([-3.6,.6,4],-21,79,16.8,.12,-.045,{d:27,y:.12}),
  load:pos(focus,-39,15,4.4),fire:pos([0,.77,2],-12,8,5.65,.108,.06,{d:8.4,az:-7,y:.136},37),
  sensors:pos([0,1.22,-9],0,0,5.85,-.077,.11,{x:-.257,y:.13,d:7},35),
  lost:pos(focus,-51,11,3.16),return:pos([-.65,.48,3.7],30,54,16.5,.145,0,{az:7,d:21,el:52,y:.09}),
  cross:pos(focus,-33,15,4.6),lane:pos([1.1,.38,-.9],16,50,13.4,.12,-.02,{at:[.6,.38,-.4],d:19,az:7,y:.105}),
  quiz:pos(focus,-125,16,3.35),stamp:pos(cargo,-47,8,5.8,-.085,.13,{d:10.6,y:-.052})
 }
 const loads=[poses.load,pos(rear,39,25,3.85),pos(focus,51,22,4.2),pos(cargo,44,24,5.5)]
 let stage='',age=0,sub=0,polarity=1,chosen=-1,correct=false,decision=0,hold=false,count=5,jam=false,recognized=false
 let free=false,mode=0,clock=0,speed=0,smokeAge=99,smokeX=0,smokeZ=0,heading=PI,yaw=0,aimYaw=0,tele=0
 let dist=0,argoDist=0,dustAt=0,answerAge=0,quizResult=null
 let ox=0,oz=0,oa=PI,az0=14,tx=0,tz=0,ta=PI,az1=14,duration=1,partAge=0
 const task=()=>stage==='cross'?orders[0]:stage==='lane'?orders[1]:null
 function motion(z,seconds=3,angle=PI,argoZ=a.position.z,x=0){
  ox=p.position.x;oz=p.position.z;oa=p.rotation.y;az0=a.position.z
  tx=x;tz=z;ta=oa+angleTo(oa,angle);az1=argoZ;duration=seconds;partAge=0
 }
 function request(){
  if(demo.playing||(!free&&stage!=='fire')||document.querySelector('dialog').open)return
  if(free&&(mode!==2||Math.hypot(p.position.x,p.position.z+2)>1.25)){api.toast('Сначала подойди к рубежу у щитов');return}
  if(!free&&Math.abs(p.position.z-4)>.06){api.toast('Машина выходит на рубеж');return}
  api.open('html','<section data-permit7><h2 style="color:var(--a)">Разрешение на огонь даёт человек</h2><p>Подтвердить демонстрацию по учебному щиту? Без твоего разрешения выстрела не будет.</p><div style="display:flex;gap:1em"><button data-control="deny7">Отклонить</button><button style="background:var(--a);color:var(--bg)" data-control="allow7">Подтвердить</button></div><p>← / → · выбор &nbsp; Пробел · ответ &nbsp; Esc · отмена</p></section>')
  const el=document.querySelector('[data-permit7]'),buttons=el.querySelectorAll('button')
  buttons[0].focus()
  el.onkeydown=e=>{
   if(e.code==='ArrowRight'||e.code==='ArrowLeft'){e.preventDefault();buttons[+(e.code==='ArrowRight')].focus()}
   if(e.code==='PageDown'){e.preventDefault();buttons[0].click()}
  }
 }
 function resolve(approved){
  const modal=document.querySelector('dialog[open] [data-permit7]')?.closest('dialog')
  if(!modal||!free&&stage!=='fire')return
  modal.close();decision=approved?1:-1
  if(approved){
   aimYaw=Math.atan2(-p.position.x,-10-p.position.z)-p.rotation.y
   turret.rotation.y=yaw=aimYaw
   demo.start();api.log('РАЗРЕШЕНО · УЧЕБНЫЙ ЩИТ')
  }else api.log('ОТКЛОНЕНО · ОГОНЬ ЗАБЛОКИРОВАН')
  if(free)finish()
  else api.text(approved?'Ты разрешил показ по щиту. Для повтора нужно новое решение. [уч. 132]':'Ты отклонил запрос. Машина остаётся на месте, выстрела нет. [уч. 132]')
  api.refresh()
 }
 function load(i){
  sub=i;rig.go(loads[i]);api.text(payload[i][0]);api.sfx(i===3?'track':'servo')
  if(i===0)motion(4,3)
  if(i===1)motion(-4,5)
  if(i===2){if(p.position.z>-3.95)motion(-4,2);else motion(4,6,0)}
  if(i===3)motion(4,4,PI,-1)
 }
 function sensor(i){
  sub=i;api.text(views[i][1]);heat.set(i===1?polarity:0);api.sfx(i===2?'sonar':'relay')
 }
 function wait(){
  hold=true;api.log('ДЕРЖАТЬ ПОЗИЦИЮ')
  api.text('Машина ждёт, связи нет. Программу на этот случай человек написал заранее. Следующая строка в ней: вернись по своему следу.')
  api.refresh()
 }
 function replay(withoutGPS){
  jam=withoutGPS;recognized=false
  estimate.set(jam?drift:back);motion(-3,Math.max(1.25,Math.abs(p.position.z+3)/3.2))
  api.text(jam?'Спутников нет, робот считает путь сам: [[одометрия]] и датчики движения. Белый след — где он едет *на самом деле*. Бирюзовый — где *думает*, что едет. Поможет ли вышка? [доп. slam]':lessons.return.text)
  api.sfx('radio')
 }
 function choose(i){
  const o=task();if(!o)return
  chosen=i;correct=i===o.right;answerAge=0
  api.text(order(o.task,o.conditions)+'<br><b style="color:var(--b)">РЕШЕНИЕ · РОБОТ</b><br>'+(correct?o.good:o.bad))
  api.verdict(correct,'<b>ВЫВОД</b> · '+(correct?o.why:o.error))
  if(stage==='lane')motion(correct?-3.9:5.55,correct?5:2.35,PI,a.position.z,correct?0:-1.35)
  else rig.go(correct?pos(focus,-64,21,4.5):pos([0,1.12,-10],0,3,8))
  api.refresh()
 }
 function enter(id,{instant}){
  stage=id.slice(4);age=sub=decision=0;chosen=-1;correct=hold=jam=recognized=false;count=5;quizResult=null
  demo.reset();dust.clear();heat.set(stage==='thermal'?polarity:0)
  path.set(circuit);estimate.set(back)
  const z={start:13,risk:9,priority:8,scout:5,thermal:4,support:4,patrol:4,load:4,fire:4,sensors:-2.25,lost:-3,return:-3,cross:8,lane:6,quiz:-3.9,stamp:-4}[stage]
  const az=['start','risk'].includes(stage)?15:stage==='priority'?10:['scout','thermal','support','patrol','load'].includes(stage)?8:stage==='stamp'?-6:-1
  if(instant){p.position.set(0,0,z);p.rotation.y=PI;a.position.z=az;turret.rotation.y=0}
  motion(z,instant?0:stage==='lost'?.65:stage==='fire'?1.25:3,PI,az)
  if(instant)rig.snap(poses[stage]);else rig.go(poses[stage],1.48)
  if(stage==='lost'){api.sfx('lost');rig.kick(.065)}
  if(stage==='support'){yaw=1.06;api.sfx('servo')}
  if(stage==='scout'||stage==='patrol')api.sfx('track')
 }
 function controls(){
  if(stage==='thermal')return [{type:'choice',id:'heat',value:polarity,options:[{v:1,label:'Белое горячее'},{v:2,label:'Чёрное горячее'}]}]
  if(stage==='load')return [{type:'choice',id:'payload',value:sub,options:['Дым','Кассета','Трал','Ящик'].map((label,v)=>({v,label}))}]
  if(stage==='fire')return [button('ask7',decision?'Повторить запрос':'Запросить разрешение'),...(!decision?[button('skip7','Пропустить')]:[])]
  if(stage==='sensors')return [{type:'choice',id:'view',value:sub,options:views.map(([label],v)=>({v,label}))}]
  if(stage==='return')return [button('gps',jam?'Вернуть GPS':'РЭБ: заглушить GPS')]
  if(task())return task().options.map((label,i)=>button('solve'+i,label))
  return []
 }
 function control(k,v){
  if(k==='allow7'||k==='deny7')return resolve(k==='allow7')
  if(k==='ask7')return request()
  if(free){
   if(k==='smoke7')release()
   if(k==='again7')patrol()
   if(k==='skip7'&&mode===2)finish()
   return
  }
  if(k==='heat'){polarity=+v;heat.set(polarity)}
  if(k==='payload')load(+v)
  if(k==='view')sensor(+v)
  if(k==='skip7'&&stage==='fire'){decision=-1;api.text('Ты пропустил показ. Огонь заблокирован.')}
  if(k==='gps')replay(!jam)
  if(k.startsWith('solve'))choose(+k.at(-1))
  api.refresh()
 }
 function space(){
  if(stage==='load'&&sub<3){load(sub+1);return true}
  if(stage==='sensors'&&sub<2){sensor(sub+1);return true}
  if(stage==='fire'&&!decision){
   if(document.querySelector('dialog[open] [data-permit7]'))resolve(false)
   else request()
   return true
  }
  if(stage==='lost'&&!hold){wait();return true}
  if(stage==='return'&&!jam){replay(true);return true}
  if(task()&&!correct){choose(task().right);return true}
  return false
 }
 function hint(){
  if(stage==='load')return payload[sub][1]
  if(stage==='fire'&&decision)return 'Поставить завесу'
  if(stage==='sensors')return ['Включить тепловизор','Проверить РЛС','Связаться с колонной'][sub]
  if(stage==='lost'&&hold)return 'Вернуться по следу'
  if(stage==='return'&&jam)return 'Принять задачу'
  if(task()&&correct)return stage==='cross'?'Открыть проход':'Проверить себя'
 }


 const missions=['Веди патруль в кольцо. Стрелки или WASD. Тяни мышью для поворота турели.','Дойди до следующего кольца и поставь дымовую завесу.','У щитов остановись в кольце. Запроси разрешение или заверши без огня.']
 const checkpoints=[6,2,-2]
 const chase=pos(focus,0,26,5.9,0,-.07,{d:7,y:-.016},51)
 function patrol(){
  mode=0;clock=speed=tele=yaw=aimYaw=0;heading=PI;smokeAge=99
  p.position.set(0,0,12);p.rotation.y=heading;turret.rotation.y=0
  a.position.z=9;heat.set(0);demo.reset();dust.clear();rig.snap(chase)
  api.goal(missions[mode]);api.refresh()
 }
 function release(){
  smokeAge=0;smokeX=p.position.x;smokeZ=p.position.z+1;api.sfx('launch')
  if(mode===1&&Math.hypot(p.position.x,p.position.z-2)<1.25){
   mode=2;api.goal(missions[mode]);api.sfx('ok');api.refresh()
  }else if(mode===1)api.toast('Поставь завесу внутри кольца')
 }
 function finish(){
  if(mode!==2||Math.hypot(p.position.x,p.position.z+2)>1.25)return
  mode=3;speed=0
  const result=api.record('range7',+clock.toFixed(1),'min')
  api.goal('Патруль завершён. Время '+clock.toFixed(1)+' с · '+(result.win?'новый рекорд':'лучшее время')+' '+result.best+' с.')
  api.refresh()
 }
 function drive(dt,input){
  if(mode<3){
   clock+=dt;heading-=input.x*dt*1.76
   speed=damp(speed,input.y*3.1,6,dt);p.rotation.y=heading
   p.position.x=clamp(p.position.x+Math.sin(heading)*speed*dt,-1.01,1.01)
   p.position.z=clamp(p.position.z+Math.cos(heading)*speed*dt,-4.7,14.3)
   if(mode===0&&Math.hypot(p.position.x,p.position.z-6)<1.25){mode=1;api.sfx('ok');api.goal(missions[1]);api.refresh()}
   goal.position.set(0,.03,checkpoints[mode])
   if(mode===2&&Math.hypot(p.position.x,p.position.z+2)<1.25&&!input.y)speed=0
   chase.az=heading*180/PI-180
  }
  smokeAge+=dt;tele-=dt
  if(tele<=0){
   tele=.2
   api.hud({'ВРЕМЯ':clock.toFixed(1)+' с','КУРС':((540-heading*180/PI)%360+360)%360|0,'ДЫМ':smokeAge<5?'ЕСТЬ':'НЕТ','ОГОНЬ':demo.playing?'ПОКАЗ':'ЗАКРЫТ'})
  }
 }
 const plane=new T.Plane(V(0,1,0),-.63),pick=V()
 function drag(kind,r){
  if(!free||demo.playing)return false
  if(r.ray.intersectPlane(plane,pick))aimYaw=Math.atan2(pick.x-p.position.x,pick.z-p.position.z)-heading
  return true
 }
 function update(t,dt,c){
  age+=dt;partAge+=dt;answerAge+=dt
  const oldX=p.position.x,oldZ=p.position.z,oldA=a.position.z
  const placing=stage==='load'&&sub===1,clearing=stage==='load'&&sub===2
  const returning=stage==='return',scan=stage==='scout'||stage==='start'
  if(!free&&clearing&&tz===-4&&partAge>=duration)motion(4,6,0)
  const progress=smooth(partAge-duration,1,9),wheel=clearing&&tz===4?1.25:0
  if(free)drive(dt,c.input)
  else{
   const u=duration?smooth(partAge,wheel,duration):1
   p.position.set(lerp(ox,tx,u),0,lerp(oz,tz,u));p.rotation.y=lerp(oa,ta,duration?smooth(partAge,0,Math.min(duration,1.25)):1)
   a.position.z=lerp(az0,az1,u)
   if(stage==='patrol'&&age>=duration){
    const phase=smooth(age-duration,0,13)*PI*2
    p.position.set(-3.6+3.6*Math.cos(phase),0,4-3.6*Math.sin(phase));p.rotation.y=PI+phase
   }
   if(stage==='lost'&&!hold){
    const next=Math.max(0,5-Math.floor(age))
    if(next!==count){count=next;if(!count)wait();else api.refresh()}
   }
   if(returning){
    const turn=smooth(partAge-duration,0,1)
    p.rotation.y=lerp(ta,ta+PI,turn)
    if(turn>=1)p.position.z=lerp(-3,10.5,progress)
    estimate.draw(progress)
    if(jam&&progress>.52&&!recognized){
     recognized=true;api.sfx('ok');api.log('ВЫШКА УЗНАНА · ПУТЬ УТОЧНЁН')
     api.text('Робот узнал вышку и поправил свой путь. Ошибку уменьшило знакомое место. Сам по себе повторный проезд её не исправляет. [доп. slam]')
     api.refresh()
    }
    estimate.mesh.scale.x=jam?1-smooth(progress,.52,.66):1
    fix.position.set(jam?1.55*progress**1.42*estimate.mesh.scale.x:0,.048,p.position.z)
   }
   aimYaw=scan?.67*Math.sin(t*1.38):stage==='support'?.85*(1-smooth(age,0,2.4)):stage==='lost'?.38*(1-smooth(age,0,1)):0
   if(stage==='quiz'&&quizResult===false)aimYaw=.52*Math.sin(answerAge*6)*(1-smooth(answerAge,1.25,2.5))
  }
  const dx=p.position.x-oldX,dz=p.position.z-oldZ,da=oldA-a.position.z,moved=Math.hypot(dx,dz)
  axis.set(Math.sin(p.rotation.y),0,Math.cos(p.rotation.y))
  dist+=moved*Math.sign(dx*axis.x+dz*axis.z);argoDist+=da
  vehicle.update(dist,t);argo.update(argoDist,t)
  if(!demo.playing){yaw+=angleTo(yaw,aimYaw)*(1-Math.exp(-dt*7));turret.rotation.y=yaw}
  const hot=!free&&(stage==='thermal'||stage==='sensors'&&sub===1)
  if(!hot&&(moved>.001||Math.abs(da)>.001)&&t>dustAt){
   dustAt=t+.105;const car=moved>=Math.abs(da)?p:a
   dust.emit(car.position.x+Math.sin(t*28)*.44,.07,car.position.z+(car===a?1.3:.6),puff)
  }
  dust.update(dt)
  goal.visible=free&&mode<3;path.mesh.visible=!free&&stage==='patrol'
  fix.visible=truth.mesh.visible=estimate.mesh.visible=!free&&returning
  road.visible=!free&&stage==='lane'
  trawl.visible=!free&&(clearing||stage==='lane'&&correct||stage==='quiz'&&quizResult===true)
  rack.visible=!free&&placing
  for(let i=0;i<discs.length;i++){
   const m=discs[i],z=m.position.z
   m.visible=!free&&(placing&&p.position.z+1<z||clearing&&tz===4&&p.position.z+1.37<z||stage==='lane'&&(!correct||p.position.z-1.38>z))
   m.position.y=placing?.41*(1-smooth(z-p.position.z,1,1.55))**2:0
  }
  ray.mesh.visible=!free&&scan
  if(ray.mesh.visible){eye.getWorldPosition(start);end.set(start.x-Math.sin(yaw)*5,.052,start.z-Math.cos(yaw)*5);ray.set(start,end)}
  shields[1].root.position.x=-3.5+Math.sin(t*.89)*1.13
  const curtainOn=stage==='load'&&!sub||stage==='sensors'||stage==='cross'
  const density=free?1-smooth(smokeAge,3.5,6):curtainOn?smooth(age,.1,2.15)*(stage==='sensors'&&!sub?.84:1):0
  const centre=stage==='sensors'?-5.4:stage==='cross'?3:-.5
  smoke(free?smokeX:0,free?smokeZ:centre,t,density,hot)
  demo.update(dt)
  rig.update(dt,t);land.focus(rig.pose.at.x,rig.pose.at.z);land.update(t,c.q,camera)
 }
 function labels(){
  const pin=(node,title,text,c='r',offset)=>[{node,title,text,c,offset}]
  switch(stage){
   case 'start':return pin(eye,'Бортовые сенсоры','Сбор данных')
   case 'risk':return pin(p,'«Платформа-М»','Выход на открытый участок','',[0,.5,0])
   case 'priority':return pin(a,'«Арго»','Колёсная машина','',[0,1,0])
   case 'scout':return pin(eye,'Сектор обзора','Луч показан условно')
   case 'thermal':return pin(shields[1].nodes.shield,'Подвижный щит','Тепловая отметка')
   case 'support':return pin(turret,'Команда не дана','Огонь заблокирован','h',[0,.26,0])
   case 'patrol':return pin(p,'Патруль','Идёт по периметру','r',[0,.6,0])
   case 'load':return sub===1?pin(rack,'Учебная кассета','Макеты','',[0,.61,-1]):sub===2?pin(trawl,'Трал','Катки','',[0,.33,1.4]):sub===3?pin(box,'Груз','Ящик закреплён','',[0,.31,0]):[]
   case 'fire':return demo.playing?[]:pin(target.nodes.shield,'Учебный щит','Только по твоей команде','h')
   case 'sensors':return sub===2?shields.map((q,i)=>({node:q.nodes.shield,title:i?'Щит':'Щит за дымом',text:i?'':'Отметка РЛС',c:'r'})):[]
   case 'lost':return pin(p.getObjectByName('platm__antenna_1'),hold?'Ожидание':'Нет сигнала','Канал управления','r',[0,.47,0])
   case 'return':return [{pos:[-3.6,4,4],title:recognized?'Место узнано':'Вышка',text:'Ориентир на карте',c:'r'}]
   case 'lane':return pin(road,'Полоса прохода','Выбор командира','h')
   case 'cross':return correct?pin(target.nodes.shield,'Отметка РЛС','За дымом'):[]
   default:return []
  }
 }
 return {scene,camera,exposure:1.52,enter,update,controls,control,labels,hint,space,drag,plot: (g,w,h,id,t,pal)=>radar(g,w,h,t,pal,sub),
  free:()=>true,setFree(on){free=on;if(on)patrol();else demo.reset()},
  goalText:()=>missions[0],freeControls:()=>mode===3?[button('again7','Новый патруль')]:[button('smoke7','Дым'),...(mode===2?[button('ask7','Запрос огня'),button('skip7','Без огня')]:[])],
  press(k){if(k==='Space'&&mode===2)request();if(k==='KeyR'&&mode<3)release()},
  digit(i){if(!free&&task()&&i<2)choose(i)},
  who(){if(free)return 'human';if(task()&&chosen>=0)return 'robot'},
  funcs(){if(task()&&chosen>=0)return 'rrrr-'},
  nums(){if(stage==='lost'&&!hold)return [{v:String(count),u:'с',l:'до проверки команды'}]},
  answer(id,i,ok){if(free)return;quizResult=ok;answerAge=0;rig.go(ok?pos(focus,-151,24,3.9):pos(focus,-54,12,3),1.1)},
  orbit(x,y){rig.orbit(x,y)},zoom(k){rig.zoom(k)},
  quality(q){land.quality(q);for(const obj of [a,p])obj.traverse(m=>{if(m.isInstancedMesh)m.castShadow=q!==0})},
  dispose(){style.remove();heat.dispose();p.userData.dispose()}
 }
}}

// Что даёт каждый прибор в дыму: строки открываются вместе с шагами
function radar(g,w,h,t,pal,view){
 const rows=[['Камера','не видит','×',pal.bad,0],['Лидар','обманут дымом','×',pal.bad,0],['Тепловизор','видит хуже','~',pal.warn,1],['РЛС «Фара»','видит','✓',pal.ok,2]]
 const scope=view===2&&h>210,top=scope?h*.36:0,rh=(h-top)/4,f=Math.max(11,Math.min(rh*.42,w/20,19*pal.k))
 g.save();g.textBaseline='middle'
 if(scope){
  const x=w*.5,y=top*.94,r=Math.min(top*.86,w*.44);g.save();g.translate(x,y);g.lineWidth=pal.k;g.strokeStyle=pal.line
  for(let i=1;i<=3;i++){g.beginPath();g.arc(0,0,r*i/3,-PI,0);g.stroke()}
  const a=PI*(.5+.45*Math.sin(t*1.49));g.strokeStyle=pal.b;g.lineWidth=2*pal.k;g.beginPath();g.moveTo(0,0);g.lineTo(r*Math.cos(a),-r*Math.sin(a));g.stroke()
  g.fillStyle=pal.b;for(let i=-1;i<2;i++){g.beginPath();g.arc((i<0?-.34+Math.sin(t*.89)*.11:i*.34)*r,-r*.7,3.6*pal.k,0,PI*2);g.fill()}
  g.restore()
 }
 rows.forEach(([name,say,mark,c,at],i)=>{
  const y=top+rh*(i+.5),open=view>=at,now=view===at
  if(now){g.fillStyle=c;g.globalAlpha=.16;g.fillRect(2,y-rh*.46,w-4,rh*.92);g.globalAlpha=1}
  g.textAlign='center';g.font='700 '+f*1.3+'px "IBM Plex Mono",monospace';g.fillStyle=open?c:pal.dim;g.fillText(open?mark:'?',f*1.2,y)
  g.textAlign='left';g.font='600 '+f+'px "Golos Text Variable",sans-serif';g.fillStyle=open?pal.fg:pal.dim;g.fillText(name,f*2.3,y,w*.44)
  g.textAlign='right';g.font='500 '+f+'px "Golos Text Variable",sans-serif';g.fillStyle=open?c:pal.dim;g.fillText(open?say:'проверим',w-f*.5,y,w*.42)
 })
 g.restore()
}
