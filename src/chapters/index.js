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
export const BEATS=list.flatMap(([m,ch])=>m.beats.map(b=>({ch,...b,say:b.say||SAY[b.id],...(ASK[b.id]&&{ask:ASK[b.id][0],answer:ASK[b.id][1]})})))
export const WORLDS=Object.assign({},...list.map(([m])=>m.worlds))
for(const id in {...SAY,...ASK}){const b=BEATS.find(b=>b.id===id);if(!b)throw Error('Реплика без шага '+id)}
const ids=new Set();for(const b of BEATS){if(ids.has(b.id))throw Error('Повтор шага '+b.id);ids.add(b.id);if(!WORLDS[b.world])throw Error('Нет мира '+b.world)}
checkPages(BEATS)
