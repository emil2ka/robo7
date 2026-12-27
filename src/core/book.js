// Слой «Учебник»: разбор по страницам и планы параграфов. Пробел ведёт по шагам, потом на следующую страницу.
import {PARS,TERMS,QUESTIONS,ERRORS} from './facts.js'
import {rich,dictHTML} from './ui.js'
import {PAGES,OVER,pageOf} from './pages.js'
// ---------- рисунки: оранжевое — человек, бирюзовое — машина ----------
const box=(x,y,w,h,c='')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" class="'+c+'"/>'
const t=(x,y,s,c='',a='middle')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+a+'" class="'+c+'">'+s+'</text>'
const l=(d,c='')=>'<path d="'+d+'" class="'+c+'"/>'
const dot=(x,y,r=5,c='')=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" class="'+c+'"/>'
const svg=(h,s,label)=>'<svg class="pic" viewBox="0 0 320 '+h+'" role="img" aria-label="'+label+'">'+s+'</svg>'
const ship=(x,y,c='b')=>l('M'+x+' '+(y-8)+'l6 15-6-4-6 4z','fill-'+c)
const arr=(x,y,u,v,c)=>{const a=Math.atan2(v-y,u-x),q=k=>(u-8*Math.cos(a+k)).toFixed(1)+' '+(v-8*Math.sin(a+k)).toFixed(1);return l('M'+x+' '+y+'L'+u+' '+v+'M'+q(.45)+'L'+u+' '+v+'L'+q(-.45),c)}
const grid=(x,w,y,h)=>Array.from({length:4},(_,i)=>l('M'+(x+w*i/3)+' '+y+'v'+h+'M'+x+' '+(y+h*i/3)+'h'+w,'thin')).join('')
const net=(cx,hub,ring)=>{const p=Array.from({length:5},(_,i)=>[cx+38*Math.cos(i*1.2566-1.57),58+34*Math.sin(i*1.2566-1.57)]);return (hub?p.map(q=>l('M'+cx+' 58L'+q[0].toFixed(1)+' '+q[1].toFixed(1),'b')).join(''):'')+(ring?l('M'+p.map(q=>q.map(v=>v.toFixed(1)).join(' ')).join('L')+'Z','b dash'):'')+p.map(q=>dot(q[0].toFixed(1),q[1].toFixed(1),6,'fill-b')).join('')+(hub?box(cx-8,50,16,16,'fill-b'):'')}
const PICS={
 systems:()=>svg(196,box(115,8,90,42,'b')+t(160,27,'«мозг»','big')+t(160,42,'управляющая')+box(4,82,104,42,'b')+t(56,101,'«чувства»','big')+t(56,116,'сенсорная')+box(212,82,104,42,'b')+t(264,101,'«мышцы»','big')+t(264,116,'исполнительная')+arr(78,82,114,52,'b')+arr(206,52,242,80,'b')+box(115,146,90,42,'b')+t(160,165,'«язык»','big')+t(160,180,'связь')+l('M160 50V146','b dash')+arr(262,167,208,167,'a')+t(268,171,'человек','a','start'),'Четыре системы робота'),
 modes:()=>svg(176,['Неуправляемый','Дистанционный','Автоматический'].map((n,i)=>{const y=8+i*56;return l('M8 '+(y+30)+'H176','a dash')+l(i===0?'M8 '+(y+30)+'C62 '+(y+28)+' 106 '+(y+16)+' 172 '+(y+2):i===1?'M8 '+(y+30)+'C44 '+(y+12)+' 70 '+(y+48)+' 106 '+(y+22)+'S150 '+(y+38)+' 172 '+(y+28):'M8 '+(y+30)+'C52 '+(y+25)+' 80 '+(y+33)+' 172 '+(y+30),'fg')+t(190,y+22,n,'big','start')+t(190,y+38,['поправок нет','правит человек','правит программа'][i],['','a','b'][i],'start')}).join(''),'Кто исправляет курс: никто, человек или программа'),
 chain:()=>svg(84,['Поиск','Обнару-жение','Распо-знавание','Коорди-наты','Доклад'].map((n,i)=>{const x=32+i*64,p=n.split('-');return (i?arr(x-46,22,x-18,22,'a'):'')+dot(x,22,15,'a')+t(x,27,i+1,'big')+t(x,54,p[0]+(p[1]?'-':''))+(p[1]?t(x,68,p[1]):'')}).join(''),'Пять шагов оператора'),
 routes:()=>svg(142,[['Обход','препятствий'],['Поиск','по графу'],['Интеллек-','туальные']].map((n,i)=>{const x=6+i*108;return grid(x,92,8,84)+box(x+32,30,28,38,'wall')+l(i===0?'M'+x+' 80H'+(x+26)+'V24H'+(x+66)+'V20H'+(x+92):i===1?'M'+x+' 80L'+(x+30)+' 74H'+(x+62)+'L'+(x+92)+' 20':'M'+x+' 80C'+(x+40)+' 92 '+(x+70)+' 84 '+(x+92)+' 20','b'+['',' dash',' dots'][i])+dot(x+92,20,4,'fill-a')+t(x+46,112,n[0],'big')+t(x+46,128,n[1],'big')}).join(''),'Три группы алгоритмов пути'),
 nets:()=>svg(140,[[55,1,0,'Централи-','зованное'],[160,0,1,'Децентрали-','зованное'],[265,1,1,'Комбини-','рованное']].map(([x,h,r,n,m])=>net(x,h,r)+t(x,116,n,'big')+t(x,132,m,'big')).join(''),'Три способа группового управления'),
 pos:()=>svg(118,l('M8 90V20H52V48H86V20H92V90H8','fg')+t(50,110,'карта','big')+t(116,60,'+','plus')+ship(172,54)+l('M172 24v8M172 78v-8M150 54h8M194 54h-8','b')+t(172,110,'где я','big')+t(222,60,'=','plus')+l('M242 90V20H278V48H304V20H312V90Z','fg')+ship(262,68)+t(277,110,'SLAM','big'),'Карта и своё место на ней вместе дают SLAM'),
 loop:()=>svg(150,l('M40 116V28H138V116H46','fg dash')+l('M40 116L36 26 136 18 148 112 66 128','b')+dot(40,116,5,'fill-a')+dot(66,128,5,'fill-b')+t(89,146,'без узнавания: мимо','bad')+arr(154,70,180,70,'fg')+l('M196 116V28H296V116H196','fg dash')+l('M198 114V30H294V114H198','b')+dot(197,115,5,'fill-a')+t(246,146,'узнал место: сошлось','ok'),'Пунктир — настоящий путь, линия — путь по расчёту робота')
}
const parOf=k=>typeof k==='string'?+k[1]:pageOf(k).par
export const BOOK=[1,2,3].flatMap(p=>['p'+p,...PAGES.filter(x=>x.par===p).map(x=>x.n),'s'+p])
const name=k=>typeof k==='string'?(k[0]==='p'?'План':'Итог')+' § '+k[1]:'стр. '+k
const quiz=(q,a)=>'<details class="probe"><summary>'+q+'</summary><p>'+rich(a)+'</p></details>'
const checkOf=p=>p.check.length===1?QUESTIONS[p.check[0]]:p.check
const fixes=p=>(p.fix||[]).map(i=>rich(ERRORS[i][1]+' → '+ERRORS[i][2]))
function pageHTML(p){
 const [q,a]=checkOf(p),fix=fixes(p)
 return '<p class="where">'+PARS[p.par]+' · стр. '+(p.range||p.n)+'</p><h2>'+p.title+'</h2><p class="idea">'+rich(p.idea)+'</p>'+
 '<div class="sheet'+(p.pic?' has-pic':'')+'"><ol class="steps">'+p.steps.map(s=>'<li>'+rich(s)+'</li>').join('')+'</ol>'+(p.pic?PICS[p.pic]():'')+'</div>'+
 '<p class="simple"><b>Проще говоря</b> '+rich(p.simple)+'</p>'+
 (p.note?'<p class="note">'+rich(p.note)+'</p>':'')+(fix.length?'<p class="fix"><b>Учебник неточен</b> '+fix.join('<br>')+'</p>':'')+
 (p.terms?'<p class="words">'+p.terms.map(w=>rich('[['+w+']]')).join(' ')+'</p>':'')+(p.dict?dictHTML(p.dict):'')+
 '<h3>Проверь себя'+(p.check.length===1?' · вопрос учебника '+p.check[0]:'')+'</h3>'+quiz(q,a)
}
function overHTML(k){
 const p=+k[1],o=OVER[p],list=PAGES.filter(x=>x.par===p)
 return k[0]==='p'?'<p class="where">Стр. '+o.pages.join('–')+'</p><h2>'+PARS[p]+'</h2><h3>Что узнаешь</h3><ol class="steps">'+o.goals.map(g=>'<li>'+g+'</li>').join('')+'</ol><h3>По страницам</h3><div class="toc">'+list.map(x=>'<button data-book="'+x.n+'"><b>'+x.n+'</b><span>'+x.title+'</span></button>').join('')+'</div>'
 :'<p class="where">Итог · стр. '+o.pages.join('–')+'</p><h2>'+PARS[p]+'</h2><h3>Пять главных мыслей</h3><ol class="steps">'+o.sum.map(g=>'<li>'+g+'</li>').join('')+'</ol><h3>Вопросы учебника</h3>'+Object.keys(QUESTIONS).filter(q=>+q[0]===p).map(q=>quiz(q+'. '+QUESTIONS[q][0],QUESTIONS[q][1])).join('')
}
let key=122,step=0
export const bookState=()=>({key,step})
export function openBook(host,k){key=BOOK.includes(k)?k:BOOK.includes(+k)?+k:122;step=0;draw(host)}
function draw(host){
 const i=BOOK.indexOf(key),p=parOf(key),page=typeof key==='number'&&pageOf(key)
 host.innerHTML='<div class="book"><nav class="rail" aria-label="Страницы">'+[1,2,3].map(n=>'<div class="'+(n===p?'on':'')+'"><button data-book="p'+n+'" class="'+(key==='p'+n?'active':'')+'">§ '+n+'</button>'+PAGES.filter(x=>x.par===n).map(x=>'<button data-book="'+x.n+'" class="'+(x.n===key?'active':'')+'">'+x.n+'</button>').join('')+'<button data-book="s'+n+'" class="'+(key==='s'+n?'active':'')+'">Итог</button></div>').join('')+'</nav>'+
 '<section class="leaf" tabindex="-1">'+(page?pageHTML(page):overHTML(key))+'</section>'+
 '<div class="turn">'+(i?'<button data-book="'+BOOK[i-1]+'">← '+name(BOOK[i-1])+'</button>':'<i></i>')+(page?'<button data-id="'+page.beat+'" class="show3d">Показать в 3D</button>':'<button data-open="summary">Конспект для печати</button>')+'<button class="go" data-step="1"></button></div></div>'
 light(host);host.closest('dialog').scrollTop=0
}
function light(host,scroll){
 const li=[...host.querySelectorAll('.steps li')],i=BOOK.indexOf(key),go=host.querySelector('.go'),end=step>=li.length
 li.forEach((el,j)=>{el.classList.toggle('done',j<step);el.classList.toggle('now',j===step-1)})
 host.querySelector('.leaf').classList.toggle('end',end)
 go.textContent=end&&host.querySelector('.probe:not([open])')&&typeof key==='number'?'Проверь себя →':!end?(step?'Шаг '+(step+1)+' из '+li.length:'По шагам')+' →':i<BOOK.length-1?name(BOOK[i+1]).replace(/^с/,'С')+' →':'Закрыть'
 if(scroll)(end&&host.querySelector('.simple')||li[step-1])?.scrollIntoView({block:'nearest'})
}
// true — слой остался открыт; false — книга дочитана
export function turnBook(host,d){
 const n=host.querySelectorAll('.steps li').length,i=BOOK.indexOf(key),ask=typeof key==='number'&&host.querySelector('.probe')
 if(d>0&&step<n){step++;light(host,true);return true}
 // шаги пройдены: сначала ответ на вопрос страницы, потом следующая
 if(d>0&&ask&&!ask.open){ask.open=true;light(host);ask.scrollIntoView({block:'nearest'});return true}
 if(d<0&&step>0){step--;light(host,true);return true}
 if(!BOOK[i+d])return d<0
 openBook(host,BOOK[i+d]);return true
}
export const summaryHTML=()=>'<h2>Конспект · Раздел 7 по страницам</h2><p class="tools noprint"><button data-print="summary">Печать · А4</button><button data-book="p1">К разбору</button></p>'+[1,2,3].map(p=>'<h3 class="par">'+PARS[p]+'</h3>'+PAGES.filter(x=>x.par===p).map(x=>'<section class="brief"><h4>Стр. '+(x.range||x.n)+'. '+x.title+'</h4><p>'+rich(x.idea)+'</p><ol>'+x.steps.map(s=>'<li>'+rich(s)+'</li>').join('')+'</ol><p class="simple"><b>Проще</b> '+rich(x.simple)+'</p>'+(x.dict?dictHTML(x.dict):'')+'</section>').join('')).join('')
