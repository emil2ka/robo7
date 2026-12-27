import {makeGarage} from '../garage.js'
const b='armory'
export const beats=[
 {world:'armory',branch:b,id:'show',tab:'ПКТ',credit:true,tag:'Полезная нагрузка · по учебнику',title:'ПКТ на установке',text:'«Арго» несёт пулемёт ПКТ. Решение о применении оружия принимает человек [уч. 124, 132].',hint:'Показать узлы',ask:'Кто разрешает открыть огонь?',answer:'Член команды. Машина исполняет решение человека.',
  passport:'<h3>ПКТ / ПКТМ</h3><p>7,62 мм [уч. 124]. Танковый вариант пулемёта Калашникова: нет приклада, рукоятки и прицела, есть электроспуск [доп. pkt].</p>'},
 {world:'armory',branch:b,id:'parts',credit:true,title:'Узлы установки',tag:'Разнесённый вид',text:'Сравни расположение крупных узлов. Поверни модель, чтобы осмотреть её с другой стороны.',hint:'Приблизить крепёж',ask:'Где на модели лента?',answer:'Подача ленты справа. Поверните установку.'},
 {world:'armory',branch:b,id:'detail',credit:true,title:'Болт на люльке',tag:'Осмотр детали',text:'Модель проработана до крепежа. Поверни камеру и проследи, как меняется отражение на гранях.',hint:'Пакет РПГ-26'},
 {world:'armory',branch:b,id:'rack',tab:'РПГ-26',credit:true,tag:'Полезная нагрузка · по учебнику',title:'Пакет РПГ-26',text:'На рисунке «Арго» пакет не виден. Здесь показан условный вариант с тремя трубами [уч. 124] [?].',hint:'Разнести узлы',ask:'Можно ли восстановить весь модуль по одному рисунку?',answer:'Нет. По открытым данным состав пакета может отличаться.',
  passport:'<h3>РПГ-26 и РШГ-2</h3><p>Внешне близнецы: одноразовая нераздвижная труба. Учебник: «три РПГ-26, РШГ-2» [уч. 124]. Другие источники: пакет из трёх труб, РПГ-26 или РШГ-2 [?].</p>'},
 {world:'armory',branch:b,id:'rackParts',credit:true,tag:'Разнесённый вид · условная модель',title:'Что держит трубы?',text:'Осмотри общую раму. Поверни модель и сравни её с опорой ПКТ.',hint:'Вернуться',ask:'Какой узел общий?',answer:'Рама служит опорой для всего пакета.'}
].map(x=>({...x,sound:'hangar',ch:2}))
const K={show:0,parts:1,detail:2,rack:4,rackParts:5}
export const worlds={armory:async env=>{
 const g=await makeGarage(env.renderer,env.files);let id='show',mode='',snap=true
 const pos=[]
 const lab=(node,title,text,off=[0,0,0])=>({node,offset:off,title,text})
 return Object.assign(g,{
  enter(i,o){id=i;g.reset();if(o.instant)snap=true;if(mode&&!o.keep){mode='';g.vision('')}},
  
  update(t,dt,c){g.tick(t,snap?10:dt,K[id],c.q,c.free);snap=false},
  labels(i){
   if(i==='detail')return []
   if(K[i]>3)return [lab(g.rack.items[0],'Трубы','Общий пакет',[.13,.858,0]),lab(g.rack.items[1],'Крышки','Торцы труб',[0,.858,.38]),lab(g.rack.items[2],'Рама','Опора пакета',[0,.93,.2])]
   const n=s=>g.nodes.find(o=>o.name==='pkt__'+s);return [lab(n('barrel'),'Ствол','Передняя часть'),lab(n('receiver'),'Ствольная коробка','Корпус пулемёта'),lab(n('cradle'),'Люлька','Опора установки')].filter(l=>l.node)
  },
  controls:()=>[{type:'toggle',id:'xray',label:'Рентген',value:mode==='xray'},{type:'toggle',id:'heat',label:mode==='cold'?'Чёрное горячее':'Тепловизор',value:mode==='heat'||mode==='cold'}],
  control(k){mode=k==='xray'?(mode==='xray'?'':'xray'):mode==='heat'?'cold':mode==='cold'?'':'heat';g.vision(mode);if(mode)env.api.toast(mode==='xray'?'Полупрозрачная модель':'Условная тепловая картина');env.api.refresh()},
  passportControls(el){
   el.innerHTML='<h3>Вид модели</h3><label>Камуфляж<select>'+['Степь','Лес','Зима','Цифра'].map((s,i)=>'<option'+(i===g.variant.value?' selected':'')+'>'+s+'</option>').join('')+'</select></label>'+['wear','dirt'].map((n,i)=>'<label>'+(i?'Грязь':'Износ')+'<input type="range" data-mat="'+n+'" min="0" max="1" step=".01" value="'+g[n].value+'"></label>').join('')
   el.oninput=e=>{if(e.target.dataset.mat)g[e.target.dataset.mat].value=+e.target.value;else g.variant.value=e.target.selectedIndex}
  }
 })
}}
