import * as T from 'three'
import {V,ease,clamp,disposeTree} from '../core/kit.js'
import {makeRig} from '../core/rig.js'
import {createFlightSim} from '../algo/flight.js'
import {makeField,height} from './ch4-field.js'
import {makeCabin,MAIN,SIDE} from './ch4-cabin.js'
import {drawFlight,showFeed} from './ch4-display.js'

const modes='<h3>Кто исправляет отклонение?</h3><p>Неуправляемый, дистанционно управляемый и автоматический БПЛА [уч. 128]. При дистанционном управлении робот тоже может вносить небольшие поправки [уч. 131].</p><p>В модернизированном варианте движение поручено программе. Разрешение на огонь даёт член команды [уч. 132].</p><p>Автоматический исполняет заданное. Автономный сам меняет действия, когда меняются условия [уч. 122].</p><p>Здесь ветер постоянный. Полёт рассчитывается в плоскости. Скорость показа увеличена, задержка условная. В режиме «Полигон» время идёт в обычном темпе.</p>'
const tasks=['Решить, нужен ли поиск','Удерживать маршрут','Проверить достоверность данных','Обнаружить и распознать объект, измерить координаты','Использовать бортовые устройства','Следить за запасом энергии','Определить приоритет','Оперативно доложить']
const manual='<h3>Алгоритм оператора [уч. 129]</h3><p>Поиск → обнаружение → распознавание → измерение координат → оперативное доведение информации до потребителя.</p><p>Поле зрения можно сузить или перейти на другую камеру. На узком кадре видны детали, но меньше видно вокруг. Оператор оценивает достоверность информации [уч. 128–129].</p><h3>Задачи [уч. 129–130]</h3><ol>'+tasks.map(s=>'<li>'+s+'</li>').join('')+'</ol><p>На экране учебные макеты. Буквы обозначают клетки вымышленной схемы, кольцо показывает условную неопределённость. Реальные координаты здесь не измеряются.</p>'
const algorithm=['Поиск','Обнаружение','Распознавание','Измерение координат','Доклад']
const flightPlot={plot:'right',cut:true,plotTitle:'Обратная связь',plotNote:'Нажми на шкалу'}
const flight={uncontrolled:'none',remote:'human',auto:'robot'}
const steps=[
 {id:'start',tab:'Управление',title:'Что за холмом?',links:[{label:'План § 2',book:'p2'}],text:'Колонна остановилась у подъёма. С дороги не видно, что впереди. Перейди к пульту и проверь маршрут с воздуха.',hint:'Поднять БПЛА',who:'human',funcs:'hh---',credit:true,
  say:'У дороги стоит пункт управления. Отсюда оператор управляет аппаратом и камерой по радиоканалу [уч. 128].',ask:'Что нужно узнать до продолжения движения?',answer:'Что находится за холмом и можно ли доверять изображению.'},
 {id:'uncontrolled',...flightPlot,title:'Ветер сносит аппарат',text:'*Неуправляемый.* Курс задали до взлёта. Ветер сносит аппарат с линии, а поправить его некому. Усиль ветер и сравни следы.',who:'none',funcs:'-----',hint:'Передать управление',
  ask:'Кто возвращает аппарат на маршрут?',answer:'В неуправляемом режиме — никто [уч. 128].',say:'Оранжевые отметки задаёт человек. Пунктир показывает пройденный путь.'},
 {id:'remote',...flightPlot,tab:'Задержка',title:'Решение запаздывает',text:'*Дистанционный.* Аппарат ведёт человек. Но видео идёт с опозданием: на экране то, что уже прошло. Увеличь задержку — путь начнёт вилять.',who:'human',funcs:'hh---',hint:'Включить программу',
  say:'Сравните два полёта при одинаковом ветре. На длинной задержке оператор успевает поправить уже изменившийся курс.',ask:'В чём слабое место дистанционного управления?',answer:'Человек может не успеть за изменениями [уч. 132].'},
 {id:'auto',...flightPlot,title:'Программа держит путь',text:'*Автоматический.* Точки задал человек, курс держит программа [уч. 128].{{автоматический делает, что велели. Автономный ещё и сам меняет действия, если изменились условия.}}',who:'robot',funcs:'rr---',hint:'К пункту управления',
  ask:'Кто выбрал маршрут?',answer:'Человек. Программа корректирует движение по заданному пути.',say:'Сравните след с прошлым пролётом. Автоматическое выполнение программы и автономность — разные признаки.'},
 {id:'console',tab:'Пульт',cut:true,title:'Два экрана пульта',text:'Слева схема дороги: *где* искать. Справа видео с БПЛА: *что* там стоит. Оператор ведёт аппарат, управляет камерой и оценивает увиденное [уч. 128].',who:'human',funcs:'rrhh-',hint:'Начать поиск',
  say:'Этот пульт условный. Из схемы видно положение дороги, но тип предмета придётся выяснять по кадру.',ask:'Чем управляет оператор помимо самого БПЛА?',answer:'Целевой нагрузкой, в нашем примере — ТВ-камерой.'},
 {id:'search',tab:'Наблюдение',alg:0,title:'Пятно у дороги',text:'*Шаг 1 — поиск.* Оператор осматривает дорогу и ищет, что здесь лишнее. Вот тёмное пятно. Есть и второй участок.',hint:'Проверить пятно',
  say:'На широком кадре видна дорога. Тип предмета ещё неизвестен. Переключите участок, сравните отметки.',ask:'Можно ли уже доложить тип объекта?',answer:'Нет. Сейчас идёт поиск.'},
 {id:'detect',alg:1,title:'Камни или машина?',text:'*Шаг 2 — обнаружение.* Это нужный объект или часть местности? Здесь края рваные: просто камни и кусты.',hint:'Сузить поле зрения',
  ask:'Что выясняют при обнаружении?',answer:'Является ли замеченная точка интересующим объектом или это неоднородность местности [уч. 129].'},
 {id:'identify',alg:2,title:'Рассмотри силуэт',text:'*Шаг 3 — распознавание.* Объект есть, но какой? С такой высоты видна только точка. Сузь поле зрения камеры.',hint:'Сменить ракурс',
  say:'Покажите один и тот же предмет в разных масштабах. Увеличение на экране имитирует переключение оптики.',ask:'Кто называет тип?',answer:'Оператор. Здесь виден учебный макет танка.'},
 {id:'verify',alg:2,title:'Проверь догадку',text:'Рядом ещё один такой же силуэт. Сверху — вылитый танк. Можно ли докладывать или нужно посмотреть сбоку?',hint:'Вернуться к макету',
  quiz:{options:['Это такая же машина','Это плоская обманка'],right:1,why:'Сбоку видна плоская панель. Одного ракурса оказалось мало.',wrong:{0:'Посмотри на высоту предмета сбоку. От объёмной машины остался контур.'}},
  ask:'Почему понадобился второй ракурс?',answer:'Чтобы проверить достоверность информации [уч. 129–130].'},
 {id:'locate',alg:3,tab:'Доклад',title:'Чья отметка?',text:'*Шаг 4 — измерение координат.* Человек наводит перекрестие на объект и ставит отметку. Место вычислит ЭВМ [уч. 129].',hint:'Оценить запас энергии',
  ask:'Кто даёт команду на вычисление?',answer:'Оператор. Вычисление выполняет ЭВМ.',extra:'Кольцо и сектор на дисплее условные, без географической привязки.'},
 {id:'resource',title:'Заряд на исходе',text:'Энергии мало, на всё не хватит. В кадре были грузовик и антенна. Колонна спрашивала про антенну. Что проверишь первым?',who:'human',funcs:'rrhh-',hint:'Подготовить доклад',
  quiz:{options:['Грузовик','Антенну'],right:1,why:'Это запрошенные сведения. Теперь передай их, пока есть энергия.',wrong:{0:'Снимок грузовика не отвечает на вопрос колонны.'}},
  ask:'Какие задачи оператора совпали?',answer:'Контроль энергоснабжения и выбор объекта по важности [уч. 129–130].'},
 {id:'report',alg:4,title:'Передай сообщение',text:'*Шаг 5 — доклад.* Колонне нужно знать, *что* это и *где* [уч. 129]. Добавь, когда ты это видел и насколько уверен.',hint:'Проверить порядок',
  ask:'Достаточно ли сказать «вижу антенну»?',answer:'Нет. Потребителю нужно сообщить и положение объекта.'},
 {id:'quiz',tab:'Проверка',cut:true,title:'Восстанови порядок',text:'Оператор уже убедился, что пятно у дороги — объект. Какой шаг алгоритма идёт сразу после обнаружения?',who:'human',funcs:'rrhh-',hint:'Получить штамп',
  quiz:{options:['Передать доклад','Распознать тип','Начать поиск'],right:1,why:'После обнаружения выясняют тип, затем измеряют координаты и докладывают [уч. 129].',wrong:{0:'Чтобы доложить, нужно узнать тип и положение.',2:'Поиск уже завершён. Объект найден.'}},
  ask:'Как различаются поиск и распознавание?',answer:'При поиске ищут предмет, при распознавании устанавливают его тип.'},
 {id:'stamp',title:'Доклад получен',text:'Колонна получила сведения о дороге. Теперь предстоит проложить путь и удержаться на нём.',stamp:'2.1',hint:'К маршруту',who:'human',funcs:'hh---',
  say:'Восстановите алгоритм по памяти. Следующая задача — выбор пути.',ask:'Чем заканчивается работа оператора?',answer:'Оперативным доведением информации до потребителя [уч. 129].'}
]
// Что сказать в каждом состоянии пульта: одно и то же и по пробелу, и по кнопке
const says={
 search:s=>s.other?'На втором участке пятно крупнее. Что это, пока неизвестно. Сначала решим, на что смотреть ближе.':steps[5].text,
 detect:s=>s.other?'А здесь контур ровный, углы прямые. В природе так не бывает: это *нужный объект* [уч. 129].':steps[6].text,
 identify:s=>[steps[7].text,'Стало ближе: это машина. Вокруг видно меньше, зато подробнее. Но какая именно?','Башня, ствол, гусеницы — *макет танка*. Камера показала картинку, а назвал его ты [уч. 129].'][s.zoom],
 verify:s=>s.side?'Сбоку видно: это плоская панель, *обманка*. Поэтому оператор проверяет каждое сведение [уч. 129–130].':steps[8].text,
 locate:s=>!s.mark?steps[9].text:s.ranged?'Дальномер измерил расстояние, и кольцо сжалось. Чем меньше кольцо, тем точнее известно место.':'Отметка стоит. ЭВМ вычислила место, но пока грубо: кольцо широкое. Уточним дальномером.',
 report:s=>s.sent?'Доклад принят. Только теперь работа закончена: сведения у того, кто их ждал.':steps[11].text
}
export const beats=steps.map((b,i)=>({
 world:'operator',sound:i<4?'air':'radio',who:'human',funcs:'rrhh-',passport:i<4?modes:manual,
 ...(b.alg==null?{}:{tag:algorithm[b.alg]+' · оператор'}),...b,id:'ch4-'+b.id
}))
export const worlds={operator:makeOperator}

async function makeOperator(env){
 const {api,renderer}=env,field=await makeField(env)
 await env.breathe()
 const camera=new T.PerspectiveCamera(),rig=makeRig(camera),feed=new T.WebGLRenderTarget(512,288),cabin=makeCabin(env,feed,feed)
 const s={delay:.5,wind:6,manual:false,flight:null,step:'',clock:0},queue=new Float32Array(31)
 let inside=false,active=false,elapsed=0,acc=0,frame=0,cursor=0,flash=0,bank=0,free=false,finished=false,ui=0
 const {plane,land}=field,roll={roll:0},pos=V()
 const tag=id=>id.slice(4),fly=()=>!!flight[s.step]
 const button=(id,label)=>({type:'button',id,label})
 const pose=()=>{
  if(free)return {at:plane,az:0,el:25,d:12,fov:50,x:0,y:.01,m:{d:14,y:.09}}
  if(fly())return {at:plane,az:({uncontrolled:138,remote:-72,auto:34})[s.step],el:s.step==='auto'?33:14,d:4.8,fov:48,x:-.24,y:s.step==='remote'?.22:.14,m:{d:10,y:.22}}
  if(s.step==='start')return {at:[-6,2,-3],az:63,el:16,d:17,fov:48,x:.08,m:{at:[-9,3,-2],d:23,y:.14}}
  if(s.step==='quiz')return {at:[5,2,15],az:-147,el:21,d:17,fov:48,x:.11,m:{d:26,y:.14}}
  if(s.step==='stamp')return {at:()=>pos.set(5,1.6,15-field.colD),az:-24,el:23,d:25,fov:48,x:.09,m:{d:27,y:.15}}
  if(s.step==='console')return {at:[.03,1.18,-1.1],az:-10,el:5,d:2.05,fov:54,x:.09,y:.04,m:{d:3.21,y:.13,fov:75,az:0,at:[-.04,1.3,-1.1]}}
  const i=steps.findIndex(b=>b.id===s.step)
  return {at:[.04,1.38,-1.14],az:[-7,-3,2,5,-2,-8,-4][i-5],el:i%2?5:-2,d:1.86,fov:46,x:.03,y:.035,m:{at:MAIN,x:0,d:2.54,y:.128,fov:62,az:0}}
 }
 function restart(){
  s.scale=null;finished=false;acc=elapsed=cursor=bank=0;queue.fill(0)
  const mode=free?'remote':s.step
  s.flight=createFlightSim({mode,windSpeedMps:s.wind,delayS:s.delay,autoOperator:!free})
  const st=s.flight.state
  field.route.clear();field.route.mesh.visible=true
  st.route.forEach(([x,y],i)=>{
   field.route.push(y,31,-x)
   if(i){const ring=field.hoops[i-1];ring.visible=true;ring.position.set(y,32,-x)}
  })
  for(const [id,trail] of Object.entries(field.trails)){trail.clear();trail.mesh.visible=id===mode}
  field.trails[mode].push(0,32,0)
  plane.position.set(0,32,0);plane.rotation.set(0,Math.PI,0)
 }
 function enter(id,{instant}){
  s.scale=null;s.step=tag(id);s.clock=elapsed=flash=frame=0;s.other=false;s.zoom=0;s.side=false;s.ranged=false;s.sent=false;s.mark=false;s.choice=-1;s.bad=false
  inside=steps.findIndex(b=>b.id===s.step)>=4&&!['quiz','stamp'].includes(s.step)
  active=fly()
  field.sector.visible=s.step==='start';field.stand.visible=plane.visible=s.step==='start'
  field.route.mesh.visible=active
  for(const trail of Object.values(field.trails))trail.mesh.visible=false
  for(const hoop of field.hoops)hoop.visible=false
  field.gust.visible=active
  if(active){plane.visible=true;restart()}
  else {plane.position.set(-1,1.13+height(-1,-14),-14);plane.rotation.set(0,0,0);field.convoy(0)}
  land.focus(-4,0)
  // При переключении между полем и пультом камера меняется под телевизионной помехой.
  if(instant||active||s.step==='console'||s.step==='quiz')rig.snap(pose());else rig.go(pose(),1.25)
 }
 function turn(dt,c){
  const sim=s.flight,st=sim.state
  elapsed+=dt;acc+=dt*(free?1:2.4)
  const trail=field.trails[st.mode],len=Math.round(s.delay/.05)
  while(acc>=.05&&!sim.done){
   acc-=.05
   const command=queue[cursor];queue[cursor]=c.input.x;cursor=(cursor+1)%len
   sim.step(free?command:null)
   if(st.steps%2===0)trail.push(st.y,32,-st.x)
  }
  if(sim.done&&!finished){
   finished=true
   if(free){
    const points=Math.round(1000/(1+st.meanDeviationM*.075))
    const record=api.record('operator-route-'+s.delay+'-'+s.wind,points,'max')
    api.goal('Заезд завершён. Очки за точность — '+points+'. Рекорд — '+record.best+'. Пробел — повтор.')
   }
  }
  bank+=((st.turnRate||0)*.6-bank)*(1-Math.exp(-dt*6))
  plane.position.set(st.y,32+Math.sin(elapsed*2)*.065,-st.x);plane.rotation.set(0,Math.PI-st.heading,bank)
  field.blow(elapsed,s.wind,plane.position);roll.roll=bank;field.uav.update(st.x,elapsed,roll)
  if(free&&(ui+=dt)>.15){ui=0;api.hud({'ВРЕМЯ':Math.round(st.time)+' с','СНОС':Math.round(st.deviationM)+' м','КУРС':Math.round(st.heading*180/Math.PI)+'°'})}
 }
 function update(t,dt,c){
  s.clock+=dt;flash=Math.max(0,flash-dt)
  if(inside){
   cabin.tick(t,flash>0?.42:s.step==='search'?.12:.018)
   if(frame++%(c.q?2:3)===0)showFeed(s,cabin,field,feed,renderer,t,dt,c.q)
  }else{
   if(active)turn(dt,c)
   if(s.step==='stamp'||s.step==='quiz')field.convoy(s.step==='stamp'?ease(c.age/8)*26:flash>0?-.8*Math.sin(flash*3):0)
  }
  rig.update(dt,t)
  if(!inside){
   camera.far=3500;camera.updateProjectionMatrix();field.tick(t,dt,c.q,camera)
  }
 }
 function controls(){
  if(active){
   const items=[{type:'choice',id:'wind',label:'Ветер',value:s.wind,options:[{v:0,label:'Штиль'},{v:6,label:'Средний'},{v:10,label:'Сильный'}]}]
   if(s.step==='remote'||free)items.push({type:'choice',id:'delay',label:'Задержка',value:s.delay,options:[{v:.1,label:'Малая'},{v:.5,label:'Средняя'},{v:1.5,label:'Долгая'}]})
   items.push(button('again','Повторить'))
   return items
  }
  switch(s.step){
   case 'search':case 'detect':return [button('other',s.other?'Первый участок':'Другой участок')]
   case 'identify':return [button('zoom',['Приблизить','Сузить ещё','Вернуть обзор'][s.zoom])]
   case 'verify':return [button('side',s.side?'Сверху':'Сбоку')]
   case 'locate':return [button('mark',s.mark?'Снять отметку':'Отметить макет'),...(s.mark?[button('ranged',s.ranged?'Без дальномера':'Дальномер')]:[])]
   case 'report':return [button('send',s.sent?'Передано':'Отправить доклад')]
   default:return []
  }
 }
 function control(id,val){
  if(id==='wind'||id==='delay'){s[id]=+val;restart()}
  if(id==='again')restart()
  if(id==='zoom')s.zoom=(s.zoom+1)%3
  if(id==='mark'){s.mark=!s.mark;s.ranged=false}
  if(id==='ranged'||id==='side'||id==='other')s[id]=!s[id]
  if(id==='send'&&!s.sent){s.sent=true;api.log('ДОКЛАД ПРИНЯТ');api.sfx('radio')}
  frame=0;if(says[s.step]&&id!=='wind'&&id!=='delay')api.text(says[s.step](s));api.refresh()
 }
 function advance(){
  if(s.step==='detect'&&!s.other){control('other');return true}
  if(s.step==='identify'&&s.zoom<2){control('zoom');return true}
  if(s.step==='locate'&&!s.ranged){control(s.mark?'ranged':'mark');return true}
  if(s.step==='report'&&!s.sent){control('send');return true}
  return false
 }
 function hint(){
  if(s.step==='detect'&&!s.other)return 'Сравнить участки'
  if(s.step==='identify'&&s.zoom<2)return s.zoom?'Уточнить силуэт':'Приблизить'
  if(s.step==='locate'&&!s.ranged)return s.mark?'Включить дальномер':'Поставить отметку'
  if(s.step==='report'&&!s.sent)return 'Передать доклад'
 }
 return {get scene(){return inside?cabin.scene:field.scene},camera,enter,update,controls,control,space:advance,hint,
  plot(g,w,h,id,t,p){drawFlight(g,w,h,s,p)},freePlot:false,
  plotPointer(kind,u,v){if(active&&kind==='down'&&v>.66)s.scale=clamp(Math.round(u*5),0,5)},
  free:()=>active,goalText:()=>'Проведи БПЛА по линии. A / D или джойстик — поворот. Пробел — повтор.',
  setFree(on){free=on;if(on){restart();rig.snap(pose())}},press(code){if(code==='Space')restart()},freeControls:()=>[button('again','Ещё раз')],
  answer(id,i,ok){s.choice=i;s.bad=!ok;if(!ok){flash=2.2;rig.kick(.02)}if(s.step==='verify'){s.side=true;api.text(says.verify(s))}frame=0},
  labels(){if(s.step==='start')return [{node:field.gcs,offset:[0,3,0],title:'Пункт управления',text:'Оператор у пульта'},{node:field.col[0],offset:[0,2,4],title:'Колонна',text:'Ожидает сообщения'}]
   if(s.step==='console'&&!api.narrow)return [{pos:SIDE.toArray(),title:'Схема',text:'Дорога и зона риска',c:'r'},{pos:MAIN.toArray(),title:'Камера',text:'Передача видео',c:'r'}];return []},
  who:()=>free?'human':undefined,orbit(dx,dy){if(!inside)rig.orbit(dx,dy)},zoom(k){if(!inside)rig.zoom(k)},quality(q){land.quality(q)},
  dispose(){feed.dispose();disposeTree(inside?field.scene:cabin.scene)}
 }
}