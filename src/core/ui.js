import {TERMS,SOURCES,CHAPTERS,PARS,DICT,ERRORS,QUESTIONS,LICENSES} from './facts.js'
export const $=s=>document.querySelector(s)
export const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c])
// Разметка текста: [уч. 124] [доп.] [доп. platm] [?] → значки источника; [[слово]] или [[слово|термин]] → подсказка; *важно* → жирный
export function rich(s=''){
 return String(s).replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g,(_,w,t)=>'<button class="term" data-term="'+esc(t||w)+'">'+w+'</button>')
  .replace(/\[уч\. ?([^\]]+)\]/g,'<button class="ref" data-src="book" data-page="$1">уч. $1</button>')
  .replace(/\[доп\.(?: ([a-z0-9-]+))?\]/g,(_,k)=>'<button class="ref" data-src="'+(k||'general')+'">доп.</button>')
  .replace(/\[\?\]/g,'<button class="ref ask" data-src="?">?</button>').replace(/\*([^*\n]+)\*/g,'<b>$1</b>').replace(/\{\{([^}]+)\}\}/g,'<span class="plain"><b>Проще:</b> $1</span>')
  // знак препинания не отрывается от значка источника, номер — от знака параграфа
  .replace(/(<button class="ref[^>]*>[^<]*<\/button>)([.,:;)»]+)/g,'<span class="nb">$1$2</span>').replace(/§ (?=\d)/g,'§\u00a0')
}
export function tip(el){
 const box=$('#tip'),t=el.dataset.term,s=el.dataset.src
 const key=t&&(TERMS[t]?t:Object.keys(TERMS).find(k=>k.toLowerCase()===t.toLowerCase()))
 box.innerHTML=t?'<b>'+esc(key||t)+'</b> '+(TERMS[key]||''):s==='?'?'<b>Спорное.</b> Источники расходятся или данные не подтверждены.':s==='book'?'<b>Учебник, стр. '+esc(el.dataset.page)+'.</b> Дословно или близко к тексту.':'<b>Дополнение.</b> '+(SOURCES[s]||SOURCES.general)
 box.hidden=false
 const r=el.getBoundingClientRect(),b=box.getBoundingClientRect()
 box.style.left=Math.max(8,Math.min(innerWidth-b.width-8,r.left+r.width/2-b.width/2))+'px'
 box.style.top=(r.top-b.height-8>64?r.top-b.height-8:Math.min(innerHeight-b.height-8,r.bottom+8))+'px'
}
const store=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage.getItem('robo7.'+k)||'null');localStorage.setItem('robo7.'+k,JSON.stringify(v))}catch{return null}}
export const save=store
export const act=store('act')||{}
export function addStamp(n){if(!act[n]){act[n]=new Date().toLocaleDateString('ru-RU');store('act',act);return true}return false}
export const stampHTML=(n,small)=>{const [q,a]=QUESTIONS[n];return '<div class="stamp'+(small?' small':'')+'"><header><span>Вопрос '+n+'</span><span>'+(act[n]||'')+'</span></header><h3>'+q+'</h3><p>'+rich(a)+'</p><strong>Принято</strong></div>'}
export const dictHTML=par=>'<table class="dict"><thead><tr><th>Русский</th><th>Қазақша</th><th>English</th></tr></thead><tbody>'+DICT.filter(d=>!par||d[3]===par).map(d=>'<tr><td>'+d[0]+'</td><td>'+d[1]+'</td><td>'+d[2]+'</td></tr>').join('')+'</tbody></table>'
export const errorsHTML=()=>'<ol class="errs">'+ERRORS.map(e=>'<li><b>Стр. '+e[0]+'.</b> '+e[1]+'<br>→ '+rich(e[2])+'</li>').join('')+'</ol>'
export const sourcesHTML=()=>'<ul class="srcs">'+Object.values(SOURCES).map(s=>'<li>'+s+'</li>').join('')+'</ul><p>'+LICENSES+'</p><p>Модели — реконструкция по открытым фото, не заводские чертежи.</p>'
export function mapHTML(now,seen,beats){
 const done=n=>seen.has(n)&&n!==now
 return '<h2>Карта полигона</h2><div class="map"><svg viewBox="0 0 100 60" preserveAspectRatio="none"><g fill="none" stroke="currentColor" vector-effect="non-scaling-stroke">'+
 [8,14,20,26].map(r=>'<ellipse cx="80" cy="14" rx="'+r+'" ry="'+r*.52+'" opacity=".2" stroke-width=".18"/><ellipse cx="22" cy="46" rx="'+r*1.1+'" ry="'+r*.4+'" opacity=".2" stroke-width=".18"/>').join('')+
 '<path d="M0 51C20 44 30 54 46 44S70 50 100 38" opacity=".45" stroke-width=".5"/><path d="M52 0C50 14 60 20 58 32S62 50 60 60" opacity=".28" stroke-width="1.6"/>'+
 '<path class="way" stroke-dasharray="1.2 1" stroke-width=".35" d="M'+CHAPTERS.map(c=>c.map[0]+' '+c.map[1]*.6).join('L')+'"/></g></svg>'+
 CHAPTERS.map(c=>'<button class="pin'+(c.n===now?' now':done(c.n)?' done':'')+'" style="left:'+c.map[0]+'%;top:'+c.map[1]+'%" data-chapter="'+c.n+'" aria-label="Глава '+c.n+'. '+c.title+'"><i>'+(done(c.n)?'✓':c.n)+'</i><span>'+c.short+'</span></button>').join('')+
 '</div><div class="pars">'+[1,2,3].map(p=>'<section><h3>'+PARS[p]+'</h3>'+CHAPTERS.filter(c=>c.par===p).map(c=>'<button data-chapter="'+c.n+'" class="'+(c.n===now?'now':'')+'">'+c.n+' · '+c.title+'</button>').join('')+'</section>').join('')+
 '</div><p class="tools"><button data-book="p1">Разбор по страницам</button><button data-open="summary">Конспект</button><button data-id="show">Оружейная</button><button data-id="ch9-start">Проверка · 12 вопросов</button><button data-id="ch9-final">Итоговое задание</button><button data-open="practice">Практикум</button><button data-open="act">Акт испытаний</button><button data-open="sheet">Рабочий лист</button><button data-open="cheat">Шпаргалка</button><button data-open="dict">Словарь</button><button data-open="sources">Источники</button></p>'
}
export function actHTML(){
 const n=Object.keys(act).length
 return '<h2>Акт испытаний</h2><p>Принято ответов: '+n+' из 12.'+(n<12?' Пройди главы, чтобы собрать все.':'')+'</p><p class="tools noprint"><button data-print="act">Печать · А4</button></p><div class="stamps">'+Object.keys(QUESTIONS).map(k=>act[k]?stampHTML(k,true):'<div class="stamp small empty"><header><span>Вопрос '+k+'</span></header><h3>'+QUESTIONS[k][0]+'</h3></div>').join('')+'</div>'
}
export function sheetHTML(){
 const line='<i class="line"></i>'
 return '<h2>Рабочий лист · Раздел 7</h2><p class="tools noprint"><button data-print="sheet">Печать · А4</button><button data-open="cards">Карточки A/B/C/D</button><button data-open="cheat">Шпаргалка</button></p><p>Имя '+line+' Класс '+line+'</p>'+
 '<h3>1. Четыре системы робота</h3><div class="sys">'+['«Мозг»','«Органы чувств»','«Мышцы»','«Язык»'].map(x=>'<div>'+x+'<br>'+line+'</div>').join('')+'</div>'+
 '<h3>2. Алгоритм оператора БПЛА — расставь по порядку</h3><p>__&nbsp;распознавание &nbsp; __ поиск &nbsp; __ оперативное доведение информации &nbsp; __ обнаружение &nbsp; __&nbsp;измерение координат</p>'+
 '<h3>3. Как роботы договариваются: дорисуй линии связи</h3><div class="nets">'+['Централизованное','Децентрализованное','Комбинированное'].map(t=>'<figure><svg viewBox="0 0 100 66">'+[[50,33],[15,12],[85,12],[12,52],[50,60],[88,52]].map(p=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="5" fill="none" stroke="currentColor"/>').join('')+'</svg><figcaption>'+t+'</figcaption></figure>').join('')+'</div>'+
 '<h3>4. Кто управляет?</h3><table><tr><th>Неуправляемый</th><th>Дистанционный</th><th>Автоматический</th></tr><tr><td>&nbsp;</td><td></td><td></td></tr></table>'+
 '<h3>5. Словарь</h3>'+dictHTML()+
 '<h3>6. Дома</h3><ol><li>§ 1. Найди две модели БПЛА казахстанских специалистов с выставки KADEX-2016: характеристики, преимущества. Где искать: forbes.kz, inbusiness.kz, kursiv.media, nur.kz.</li><li>§ 2. Нарисуй план класса на клетчатой бумаге. Проложи маршрут двумя способами: обходом и по графу.</li><li>§ 3. Придумай робота для чрезвычайной ситуации: назначение, 4 системы, полезная нагрузка.</li></ol>'
}
// Шпаргалка учителя: одна страница А4 — управление, 12 ответов, две «тройки», поправки
export function cheatHTML(){
 const keys=[['Пробел, →, PageDown','дальше'],['←, PageUp','назад'],['1–4','ответ'],['K (Л)','карта, печать'],['T (Е)','заметки учителя'],['U (Г)','учебник по страницам'],['I (Ш)','техпаспорт'],['G (П)','полигон: водить самим'],['P (З)','светлый экран для проектора'],['Q (Й)','качество'],['B, точка','чёрный экран'],['F (А)','весь экран'],['Esc','закрыть']]
 const way='<svg class="ico" viewBox="0 0 46 18"><path d="M1 1H45V17H1ZM12 1V17M23 1V17M34 1V17M1 9H45" opacity=".35"/><path d="M3 15H18V4H42" stroke-width="2"/></svg>',net='<svg class="ico" viewBox="0 0 46 18"><path d="M23 9L6 3M23 9L6 15M23 9L40 3M23 9L40 15"/>'+[[23,9],[6,3],[6,15],[40,3],[40,15]].map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="2.4" fill="currentColor"/>').join('')+'</svg>'
 return '<h2>Шпаргалка учителя · Раздел 7</h2><p class="tools noprint"><button data-print="cheat">Печать · А4</button><button data-open="sheet">Рабочий лист</button></p><div class="keys">'+keys.map(([k,t])=>'<span><b>'+k+'</b> '+t+'</span>').join('')+'</div>'+
 '<table class="answers">'+[1,2,3].map(p=>'<tr><th colspan="3">'+PARS[p]+'</th></tr>'+Object.entries(QUESTIONS).filter(([k])=>+k[0]===p).map(([k,[q,a]])=>'<tr><td>'+k+'</td><td>'+q+'</td><td>'+rich(a)+'</td></tr>').join('')).join('')+'</table>'+
 '<div class="two"><section><h3>Как ехать: линии на сетке</h3><p>'+way+' Обход препятствий · поиск по графу · интеллектуальные</p><h3>Как договориться: узлы и связи</h3><p>'+net+' Централизованное · децентрализованное · комбинированное</p><h3>Пять признаков</h3><p>'+['антропоморфизм','автономность','автоматичность','адаптивность','универсальность'].map(k=>'<b>'+k+'</b> — '+TERMS[k].replace(/\. Например.*/,'').replace(/\.$/,'').replace(/^./,c=>c.toLowerCase())).join('; ')+'.</p><h3>Главная мысль</h3><p>Человек решает, машина исполняет. Разрешение на огонь даёт человек.</p></section><section><h3>Где учебник неточен</h3><ul><li>Стр. 124: «Корнет», АГС-30 и РПГ — сменные варианты, а не один набор.</li><li>Стр. 126: двигатель Sapsan тихий, но не бесшумный.</li><li>Стр. 130: строгие алгоритмы обхода доходят всегда, но путь длиннее.</li><li>Стр. 137: для SLAM хватит и одной камеры, только без масштаба.</li><li>Стр. 138: второй круг сам ошибку не снижает, её убирает узнавание места.</li><li>Стр. 139: FabMap работает не в любых условиях, темнота мешает.</li><li>Стр. 131: Crusher — исследовательская машина без оружия.</li><li>Стр. 127: правильно «эффективная поверхность рассеяния».</li></ul></section></div>'
}
export const cardsHTML=()=>'<h2 class="noprint">Карточки для команд</h2><p class="tools noprint"><button data-print="cards">Печать · А4</button></p><div class="abcd">'+['A · 1','B · 2','C · 3','D · 4'].map(x=>'<div>'+x+'</div>').join('')+'</div>'