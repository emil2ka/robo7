// Каждая глава: export const beats=[…]; export const worlds={имя: async env=>мир}
import * as c0 from './ch0.js'
import * as armory from './armory.js'
import * as c1 from './ch1.js'
import * as c2 from './ch2.js'
import * as c3 from './ch3.js'
import * as c4 from './ch4.js'
import * as c5 from './ch5.js'
import * as c6 from './ch6.js'
import * as c7 from './ch7.js'
import * as c8 from './ch8.js'
import * as c9 from './ch9.js'
import {SAY,ASK} from '../core/speech.js'
import {checkPages} from '../core/pages.js'
const list=[[c0,0],[c1,1],[c2,2],[c3,3],[c4,4],[c5,5],[c6,6],[c7,7],[c8,8],[c9,9],[armory,2]]
const ALL=list.flatMap(([m,ch])=>m.beats.map(b=>({ch,...b,say:b.say||SAY[b.id],...(ASK[b.id]&&{ask:ASK[b.id][0],answer:ASK[b.id][1]})})))
// Сжатие урока под одну пару: повторы и темы сверх учебника уходят с основного маршрута.
// Шаг остаётся доступен из «Учебника» и карты как ответвление; его отметка вопроса переходит к предыдущему шагу главы.
const SKIP=new Set(`ch1-ring ch1-where ch1-stamp ch2-kz-bin ch2-platform-bin ch2-argo-bin ch2-obzor-bin ch2-stamp
 ch3-sunkar-alt ch3-sunkar-land ch3-catapult ch3-kadex ch3-stamp ch3-dict ch4-verify ch4-resource ch4-stamp ch5-ants ch5-result
 ch6-ants ch6-team ch6-future ch6-ways ch6-words ch7-risk ch7-priority ch7-fire ch7-return ch7-stamp
 ch8-false ch8-where ch8-stamp1 ch9-error1 ch9-error2 ch9-silhouette`.split(/\s+/))
const SHORT={
 'road':['Колонна встала','Справа не видно обочину. Человека не посылаем — вызови разведчика.'],
 'drive':['Веди разведчика','*Задача:* осмотреть правую обочину. Стрелки или WASD — управление.'],
 'result':['Человек не рискует','*Вывод:* робот даёт данные, решает человек.'],
 'ch1-start':[null,'*Робот* — автоматическое устройство, выполняющее работу человека.'],
 'ch1-xray':[null,'*Четыре системы робота:* управляющая, сенсорная, исполнительная, связи. Как у человека: мозг, чувства, мышцы, речь.'],
 'ch4-search':[null,'*1. Поиск* — осмотреть район.'],
 'ch4-report':[null,'*5. Доклад:* что, где, когда.'],
 'ch5-trace':[null,'Новый завал — робот *пересчитывает путь*.'],
 'ch5-graph':[null,'*Поиск по графу:* карта есть — кратчайший путь считается до старта.'],
 'ch6-auto':[null,'*Модернизированное:* едет программа, разрешение даёт человек.'],
 'ch7-thermal':[null,'*2. Обнаружение целей* — неподвижных и движущихся. Тепловизор видит нагретые щиты.'],
 'ch8-encoder':[null,'*Одометрия* — путь по оборотам колёс.'],
 'ch8-drift':[null,'Ошибка одометрии копится — стены на карте двоятся.']
}
for(const b of ALL){const t=SHORT[b.id];if(t){if(t[0])b.title=t[0];b.text=t[1]}}
let keep=null
for(const b of ALL){
 if(SKIP.has(b.id)&&!b.branch){b.branch='x-'+b.id;b.skipped=true
  if(b.stamp&&keep&&keep.ch===b.ch)keep.stamp=[...new Set([].concat(keep.stamp||[],b.stamp))]}
 else if(!b.branch)keep=b
}
export const BEATS=ALL
export const WORLDS=Object.assign({},...list.map(([m])=>m.worlds))
for(const id in {...SAY,...ASK}){const b=BEATS.find(b=>b.id===id);if(!b)throw Error('Реплика без шага '+id)}
const ids=new Set();for(const b of BEATS){if(ids.has(b.id))throw Error('Повтор шага '+b.id);ids.add(b.id);if(!WORLDS[b.world])throw Error('Нет мира '+b.world)}
checkPages(BEATS)
