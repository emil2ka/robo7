import {makePlatform} from '../platform.js'
import {makeScout,makeSentry,makeTruck} from '../scout.js'
import {makeKzScout,makeTrolley} from '../machines/kzscout.js'
import {makeArgo} from '../machines/argo.js'
import {makeWolf} from '../machines/mrk002.js'
import {makeAvant} from '../machines/avant.js'
import {makeRobas} from '../machines/robas.js'
import {makeCrusher} from '../machines/crusher.js'
import {makeSlambot} from '../machines/slambot.js'
import {makeSunkar} from '../machines/sunkar.js'
import {makeSapsan,makeCatapult,makeParachute} from '../machines/sapsan.js'
import {makeUav77,makeGcs,makeConsole} from '../machines/gcs.js'
import {makeObzor} from '../machines/obzor.js'
import {makeUran6} from '../machines/uran6.js'
import {makePkt,makeTubes} from './pkt.js'
import {node,split,shift,move,all} from './split.js'

const side=(v,x)=>[Math.sign(v.x)*x,0,0]

function platform(){
 const {root}=makePlatform(),q=n=>root.getObjectByName('platm__'+n),turret=q('turret_yaw'),body=q('body')
 const gun=node(turret,'gun'),tubes=node(turret,'tubes'),optics=node(turret,'optics')
 for(const m of [...turret.children])if(m.isMesh)split(m,(c,s)=>s.x>.3?null:c.y<.085?null:c.x<-.17?gun:c.x>.17?tubes:c.y>.12?optics:null)
 const gear=['track_link','road','sprocket','idler','roller'].map(q)
 const out=[.46,.2,.2,.2,.2],moves=gear.map((m,i)=>shift(m,v=>side(v,out[i])))
 moves.push(move(turret,0,.42,0),move(gun,-.3,.06,0),move(tubes,.3,.06,0),move(optics,0,.3,0))
 return {root,explode:all(moves),nodes:{turret,gun,tubes,optics,body,track:q('track_link'),road:q('road')}}
}
function scout(){
 const {root}=makeScout(),q=n=>root.getObjectByName('kzscoutT__'+n),body=q('body'),cam=q('cam_head'),ant=q('antenna_1'),cage=node(body,'cage')
 for(const m of [...body.children])if(m.isMesh)split(m,c=>c.y>.43&&Math.abs(c.x)<.2&&c.z>-.1?cage:null)
 const gear=['track_shoes','track_pins','road_tires','road_hubs','sprockets','idlers','return_rollers'].map(q),out=[.3,.3,.13,.13,.13,.13,.13]
 return {root,explode:all([...gear.map((m,i)=>shift(m,v=>side(v,out[i]))),move(cam,0,.36,0),move(cage,0,.13,0),move(ant,0,.16,-.1)]),
  nodes:{body,cam,ant,cage,track:q('track_shoes'),road:q('road_tires')}}
}
function sentry(){
 const root=makeSentry(),n=Object.fromEntries(['left','right','tubes','camera','antenna','smoke','table','power'].map(k=>[k,node(root,k)]))
 for(const m of [...root.children])if(m.isMesh&&!m.isInstancedMesh)split(m,(c,s)=>{
  const x=Math.abs(c.x)
  if(x>.3&&s.x<.24&&c.y<.4)return c.x>0?n.left:n.right
  if(c.x<-.2&&c.z<-.38&&c.y>.462&&s.x<.05)return n.antenna
  if(c.y>.6&&(x>.08&&x<.2||s.x>.3))return n.tubes
  if(x>.2&&c.z>.38&&c.y>.455)return n.smoke
  if(x<.06&&c.z<.02&&c.y>.6)return n.camera
  if(c.y>.46&&x<.27&&Math.abs(c.z-.03)<.28)return n.table
  if(x<.15&&c.y>.24&&c.y<.4&&c.z<.3)return n.power
 })
 const tracks=['kzat__track_plates','kzat__track_pins'].map(k=>root.getObjectByName(k))
 return {root,nodes:{...n,track:tracks[0]},explode:all([...tracks.map(m=>shift(m,v=>side(v,.4))),move(n.left,.18,0,0),move(n.right,-.18,0,0),
  move(n.power,0,.34,0),move(n.table,0,.5,0),move(n.tubes,0,.68,0),move(n.camera,0,.92,0),move(n.antenna,-.12,.2,-.12),move(n.smoke,0,.1,.28)])}
}
function truck(){
 const root=makeTruck(),n=Object.fromEntries(['ramp','tent','cab'].map(k=>[k,node(root,k)]))
 for(const m of [...root.children])if(m.isMesh&&!m.isInstancedMesh)split(m,(c,s)=>c.z<2.75?n.ramp:c.z>7.2&&c.y>.95&&s.z<3?n.cab:c.z<7.2&&c.y>1.3?n.tent:null)
 const wheels=['tires','rims'].map(k=>root.getObjectByName('truck__'+k))
 return {root,nodes:{...n,wheels:wheels[0]},explode:all([...wheels.map(m=>shift(m,v=>side(v,1.1))),move(n.ramp,0,0,-1.1),move(root.getObjectByName('truck__ramp_cleats'),0,0,-1.1),move(n.tent,0,1.5,0),move(n.cab,0,.3,1.4)])}
}

// Узел: деталь [узел, название, для чего]. [меш, 1|-1] — траки и колёса с левой или правой стороны
export const GROUPS=['На земле','В воздухе','Под водой','Управление и перевозка','Вооружение']
const air={az:28,el:30}
export const MODELS=[
 {id:'razvedchik',g:0,name:'Робот-разведчик РК',use:'Осматривает опасные кварталы города раньше людей',make:makeKzScout,parts:n=>[
  [n.camera,'Камера и тепловизор','Видят днём и ночью'],[n.body,'Корпус','Защищает всё, что внутри'],[n.antenna,'Радиомодуль','Держит связь с оператором'],
  [n.computer,'Бортовой компьютер','Обрабатывает данные датчиков'],[n.battery,'Аккумулятор','Питает моторы и электронику'],[n.wheel_L1,'Колесо с мотором','Везёт робота']]},
 {id:'telezhka',g:0,name:'Тележка с лебёдкой',use:'Едет за роботом-разведчиком: вывозит раненых и груз',make:makeTrolley,parts:n=>[
  [n.drum,'Лебёдка','Подтягивает груз тросом'],[n.hook,'Крюк','Цепляется за груз'],[n.hitch,'Сцепка','Соединяет тележку с роботом'],[n.wheel_L1,'Колёса','Катят тележку']]},
 {id:'malyy',g:0,name:'Малый разведчик РК',use:'Проверяет дорогу и обочины перед колонной',make:scout,parts:n=>[
  [n.cam,'Камера и лидар','Показывают оператору, что впереди'],[n.cage,'Защитные дуги','Берегут камеру при ударе'],[n.ant,'Антенна','Держит связь с оператором'],
  [n.body,'Корпус','Прячет моторы и батарею'],[[n.track,1],'Гусеница','Везёт по грунту и камням'],[[n.road,1],'Опорные катки','Держат вес машины']]},
 {id:'platforma',g:0,name:'«Платформа-М»',use:'Огневая поддержка, разведка и охрана',make:platform,parts:n=>[
  [n.optics,'Камеры и дальномер','Находят цель и меряют расстояние'],[n.gun,'Пулемёт','Поддерживает своих огнём'],[n.tubes,'Пакет труб','Сменное вооружение'],
  [n.turret,'Поворотная башня','Поворачивает вооружение и камеры'],[n.body,'Корпус','Внутри моторы и батареи'],[[n.track,1],'Гусеница','Везёт по бездорожью']]},
 {id:'argo',g:0,name:'«Арго»',use:'Патрулирует берег: едет по суше и плавает',make:makeArgo,parts:n=>[
  [n.camera,'Блок камер','Передаёт изображение оператору'],[n.turret,'Поворотный модуль','Несёт пулемёт и трубы'],[n.antenna,'Антенна','Держит связь с оператором'],
  [n.body,'Корпус-лодка','Держит машину на воде'],[n.wheel_L1,'Широкие шины','Едут по песку и гребут в воде']]},
 {id:'tankoviy',g:0,name:'Противотанковый робот РК',use:'Прикрывает подразделение от бронетехники',make:sentry,parts:n=>[
  [n.camera,'Купольная камера','Смотрит вокруг'],[n.tubes,'Две пусковые трубы','Вооружение против бронетехники'],[n.table,'Поворотный диск','Поворачивает камеру и трубы'],
  [n.power,'Батарея и электроника','Питают робота и управляют им'],[n.smoke,'Дымовые мортирки','Закрывают робота дымом'],[[n.track,1],'Гусеница','Везёт по грунту']]},
 {id:'uran',g:0,name:'«Уран-6»',use:'Разминирует землю вместо сапёра',make:makeUran6,az:48,parts:n=>[
  [n.flail,'Бойковый трал','Цепи бьют по земле и подрывают мины'],[n.shield,'Защитный кожух','Останавливает осколки и землю'],[n.arms,'Стрела','Поднимает и опускает трал'],
  [n.camera,'Камеры','Показывают всё вокруг'],[n.engine,'Двигатель','Везёт машину и крутит трал'],[n.body,'Бронекорпус','Выдерживает взрыв мины'],[n.road_L4,'Гусеница','Везёт по рыхлой земле']]},
 {id:'volk',g:0,name:'«Волк-2»',use:'Охрана, разведка и огневая поддержка',make:makeWolf,parts:n=>[
  [n.camera,'Блок камер','Передаёт изображение оператору'],[n.turret,'Поворотный модуль','Наводит камеры и пулемёт'],[n.gun,'Пулемёт','Поддерживает своих огнём'],
  [n.computer,'Бортовой компьютер','Выполняет команды оператора'],[n.antenna,'Антенны','Держат связь с оператором'],[n.road_L4,'Гусеница с катками','Везёт по бездорожью']]},
 {id:'avantguard',g:0,name:'AvantGuard',use:'Патрулирует и переходит рвы',make:makeAvant,parts:n=>[
  [n.gun,'Поворотный модуль','Несёт пулемёт и камеру'],[n.camera,'Камера модуля','Передаёт изображение оператору'],[n.mast,'Мачта с камерой','Смотрит вокруг сверху'],
  [n.computer,'Бортовой компьютер','Выполняет команды оператора'],[n.body,'Корпус','Внутри двигатель'],[n.wheel_L3,'Колёса в ленте','Не дают застрять во рву']]},
 {id:'robas',g:0,name:'Robas',use:'Осматривает здания, поднимается по лестницам',make:makeRobas,parts:n=>[
  [n.camera,'Купольная камера','Смотрит вокруг'],[n.computer,'Бортовой компьютер','Управляет движением'],[n.antenna_1,'Антенна','Принимает команды оператора'],
  [n.body,'Корпус','Внутри моторы и батарея'],[n.flipper_L,'Передняя гусеница','Цепляется за ступени'],[n.road_L2,'Главная гусеница','Везёт робота']]},
 {id:'crusher',g:0,name:'Crusher',use:'Испытания езды без водителя по бездорожью',make:makeCrusher,parts:n=>[
  [n.camera,'Блок камер','Видит дорогу вокруг'],[n.antenna,'Антенна','Держит радиосвязь'],[n.computer,'Бортовой компьютер','Сам выбирает, как ехать'],
  [n.body,'Корпус','Выдерживает удары о камни'],[n.wheel_L1,'Колесо с подвеской','Высоко поднимается на камнях']]},
 {id:'kartograf',g:0,name:'Робот-картограф',use:'Сам строит карту там, где нет спутниковой связи',make:makeSlambot,parts:n=>[
  [n.lidar,'Лидар','Меряет расстояние лазером'],[n.camera,'Две камеры','Оценивают глубину, как глаза'],[n.computer,'Бортовой компьютер','Строит карту'],
  [n.antenna,'Антенна','Передаёт данные'],[n.encoderL,'Энкодер на колесе','Считает обороты, то есть путь']]},
 {id:'sunkar',g:1,name:'«Сункар-3»',use:'Аэросъёмка и разведка местности',make:makeSunkar,...air,parts:n=>[
  [n.camera,'Камера на подвесе','Снимает местность без тряски'],[n.body,'Фюзеляж','Внутри батарея и автопилот'],[n.hatch,'Люк парашюта','Для посадки без полосы'],
  [n.wingL,'Крыло','Держит самолёт в воздухе'],[n.prop,'Винт','Толкает самолёт вперёд'],[n.tail,'Хвост','Держит полёт ровным']]},
 {id:'sapsan',g:1,name:'Sapsan 3000',use:'Съёмка и поиск в труднодоступных районах',make:makeSapsan,...air,parts:n=>[
  [n.body,'Центральная часть','Внутри камера и автопилот'],[n.cover,'Крышка','Открывает доступ к электронике'],[n.batteryHatch,'Люк батареи','Здесь меняют аккумулятор'],
  [n.wingL,'Крыло','Держит в воздухе, хвост не нужен'],[n.prop,'Винт','Толкает самолёт вперёд']]},
 {id:'katapulta',g:1,name:'Катапульта',use:'Запускает беспилотник без взлётной полосы',make:makeCatapult,parts:n=>[
  [n.cart,'Стартовая тележка','Несёт и разгоняет беспилотник'],[n.bungeeL,'Резиновый жгут','Даёт энергию для разгона'],[n.rail,'Рельс','Направляет вверх'],
  [n.winch,'Лебёдка и педаль','Натягивают жгут и отпускают его'],[n.legs,'Опоры','Держат наклон']]},
 {id:'parashut',g:1,name:'Парашют',use:'Сажает беспилотник без посадочной полосы',make:makeParachute,parts:n=>[
  [n.canopy,'Купол','Тормозит падение'],[n.lines,'Стропы','Делят нагрузку поровну'],[n.harness,'Крепление','Держит беспилотник']]},
 {id:'bpla',g:1,name:'Беспилотник-разведчик',use:'Долго патрулирует и передаёт видео на землю',make:makeUav77,...air,parts:n=>[
  [n.camera,'Шар с камерами','Ищет и распознаёт цели'],[n.body,'Фюзеляж','Внутри электроника и связь'],[n.gear,'Шасси','Для взлёта и посадки'],
  [n.wingL,'Крыло','Держит самолёт в воздухе'],[n.prop,'Винт','Толкает самолёт вперёд'],[n.tail,'Хвост на двух балках','Держит полёт ровным']]},
 {id:'obzor',g:2,name:'«Обзор-600»',use:'Ищет и осматривает предметы на дне',make:makeObzor,parts:n=>[
  [n.sonar,'Гидролокатор','Находит предметы по звуку'],[n.float,'Поплавок','Не даёт утонуть'],[n.camera,'Подводная камера','Передаёт видео на судно'],
  [n.lights,'Прожекторы','Светят в мутной воде'],[n.cylinder,'Герметичный цилиндр','Прячет электронику от воды'],[n.thruster1,'Винты','Двигают аппарат во все стороны'],[n.body,'Рама','Держит все узлы']]},
 {id:'gruzovik',g:3,name:'Грузовик с рампой',use:'Привозит роботов к месту работы',make:truck,parts:n=>[
  [n.cab,'Кабина','Место водителя'],[n.tent,'Кузов с тентом','Укрывает робота в дороге'],[n.ramp,'Рампа','По ней робот съезжает на землю'],[[n.wheels,1],'Шесть ведущих колёс','Проходят по бездорожью']]},
 {id:'punkt',g:3,name:'Пункт управления',use:'Из этой машины расчёт управляет беспилотником',make:makeGcs,parts:n=>[
  [n.dish,'Направленная антенна','Держит связь с беспилотником'],[n.kung,'Кунг','Внутри места операторов'],[n.hvac,'Питание и климат','Дают ток и нужную температуру'],
  [n.cab,'Кабина','Место водителя'],[[n.wheels,1],'Шесть ведущих колёс','Проходят по бездорожью']]},
 {id:'pult',g:3,name:'Пульт оператора',use:'Отсюда человек ведёт беспилотник',make:makeConsole,parts:n=>[
  [n.screenL,'Экран с картой','Показывает маршрут'],[n.screenR,'Экран камеры','Показывает, что видит беспилотник'],[n.stick,'Джойстик','Поворачивает камеру'],
  [n.keyboard,'Клавиатура','Для координат и команд'],[n.desk,'Стол с аппаратурой','Обрабатывает сигнал'],[n.chair,'Кресло','Место оператора']]},
 {id:'pkt',g:4,name:'Пулемёт ПКТ на установке',use:'Вооружение «Арго». Огонь разрешает человек',make:makePkt,parts:n=>[
  [n.pkt__barrel,'Ствол','Направляет пулю'],[n.pkt__receiver,'Ствольная коробка','Корпус пулемёта'],[n.pkt__ammo_box,'Короб','Хранит ленту с патронами'],
  [n.pkt__cradle,'Люлька','Держит пулемёт'],[n.pkt__yoke,'Вилка','Наклоняет и поворачивает'],[n.pkt__base,'Тумба','Опора всей установки']]},
 {id:'truby',g:4,name:'Пакет РПГ-26',use:'Сменный модуль «Арго» против бронетехники',make:makeTubes,parts:n=>[
  [n.lid,'Крышки','Закрывают трубы от грязи и воды'],[n.tube,'Трубы','Одноразовые гранатомёты'],[n.frame,'Рама с тумбой','Держит весь пакет']]}
]
