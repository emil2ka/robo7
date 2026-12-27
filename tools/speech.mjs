// node tools/speech.mjs — собирает ТЕКСТ.md: реплики из глав + подписи кнопок с готовой страницы (dist)
import {createServer} from 'vite'
import {openPage} from './chrome.mjs'
import fs from 'node:fs/promises'
// ветки урока, которые можно пропустить, если не хватает времени (содержание не теряется)
const SKIP=new Set('ch1-ring ch1-fault ch1-hand ch2-kz-bin ch2-platform-bin ch2-argo-bin ch2-obzor-bin ch2-quiz ch3-sunkar-alt ch3-sunkar-land ch3-sapsan-topo ch3-quiz ch3-dict ch4-verify ch4-resource ch4-quiz ch5-ants ch5-avant ch5-robas ch5-crusher ch5-wolf ch5-quiz ch6-birds ch6-team ch6-future ch6-quiz ch6-words ch7-thermal ch7-return ch7-cross ch7-lane ch7-quiz ch8-night ch8-false ch8-fab2 ch8-quiz ch9-rescue2 ch9-rescue3 ch9-error2 ch9-dict ch9-silhouette'.split(' '))
const s=await createServer({server:{port:5391,host:'127.0.0.1',hmr:false,watch:null},logLevel:'silent',cacheDir:process.env.VITE_CACHE||'node_modules/.vite-speech'});await s.listen()
const p=await openPage('dist/index.html',1280,720)
const run=n=>p.eval(async n=>{for(let i=0;i<n;i++){__app.step(1/15);if(i%30===29)await new Promise(r=>setTimeout(r))}},Math.round(n*15))
let D
try{
 const g=await p.page.context().browser().newPage();await g.goto('http://127.0.0.1:5391/tools/machine.html').catch(()=>{})
 D=await g.evaluate(async()=>{const [m,f]=await Promise.all([import('/src/chapters/index.js'),import('/src/core/facts.js')]);return {beats:m.BEATS.map(b=>JSON.parse(JSON.stringify(b))),CHAPTERS:f.CHAPTERS,PARS:f.PARS,ERRORS:f.ERRORS}});await g.close()
 await p.ready();await p.eval(()=>__app.quality(0))
 // идём подряд, как учитель: при прыжке на шаг часть глав показывает его сразу раскрытым
 for(const b of D.beats)b.press=[];await p.eval(id=>__app.jump(id),D.beats.find(b=>!b.branch).id)
 for(const b of D.beats){if(b.branch)continue
  for(let k=0;k<16;k++){for(let i=0;i<200&&await p.eval(()=>__app.busy);i++)await run(.3)
   if(await p.eval(()=>__app.state.step)!==b.id)break
   await run(1.2);b.press.push(await p.eval(()=>document.querySelector('#next span').textContent));await p.eval(()=>__app.space());await run(.3)}}
}finally{await p.close();await s.close()}
const plain=t=>String(t||'').replace(/\[\[([^\]|]+)(\|[^\]]+)?\]\]/g,'$1').replace(/<br\s*\/?>/g,' ').replace(/<[^>]+>/g,'').replace(/&#42;/g,'*').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim(),words=t=>plain(t).split(' ').filter(Boolean).length
// оценка: речь 110 слов/мин, 5 с на нажатие, 15 с на ответ класса
const sec=b=>(words(b.say)+words(b.ask))/110*60+b.press.length*5+(b.ask?15:0),fast=b=>SKIP.has(b.id)?b.press.length*5:sec(b),min=(l,sec_=sec)=>Math.max(1,Math.round(l.reduce((a,b)=>a+sec_(b),0)/60))
const lesson=D.beats.filter(b=>!b.branch),core=lesson;for(const id of SKIP)if(!lesson.some(b=>b.id===id))throw Error('Нет шага '+id)
const o=[];const w=(...l)=>o.push(...l)
w('# Текст выступления: раздел 7 «Основы военной робототехники»','','НВТП, 10 класс. Три параграфа за одну пару. Всё ведётся одной клавишей: **пробел** или кнопка кликера.','',
'Как читать: **Нажать** — подписи на кнопке по порядку, каждая — одно нажатие; последняя переводит к следующему шагу. **Сказать** — реплика. **Класс** — вопрос и ответ. Знак ◇ в заголовке — шаг можно пройти без остановки, если не хватает времени. Те же реплики есть на странице: клавиша **T**.','',
'## До урока','','1. Открой `Робототехника-офлайн.html` в Chrome или Edge. Интернет не нужен.','2. **F** — весь экран, **P** — светлый экран для проектора. Если картинка идёт рывками, нажимай **Q** — это качество.','3. Проверь кликер: он должен листать вперёд и назад.','4. **U** — «Учебник»: разбор по страницам 121–140. Каждая страница по шагам, пробел листает дальше. Бирюзовая метка «стр. …» на шаге открывает нужную страницу. Удобно для повторения и для тех, кто пропустил урок.','5. **K** → «Шпаргалка» → «Печать». Там же, в карте, — «Рабочий лист», а в нём кнопка карточек A/B/C/D.','6. Сядь за последнюю парту и проверь, что текст читается.','',
'Если что-то пошло не так: **B** или точка — чёрный экран, **K** — карта, с неё можно попасть в любую главу, **←** — шаг назад, **Esc** — закрыть окно.','',
'## План по времени','','Время — расчёт (110 слов в минуту, 5 секунд на нажатие, 15 секунд на ответ класса). На живом уроке оно не проверено.','','Столбец «Коротко»: все нажатия те же, но на шагах с ◇ не останавливаемся на речи и вопросе.','','| Глава | Все шаги, мин | Коротко, мин |','|---|---|---|')
for(const c of D.CHAPTERS)w(`| ${c.n}. ${c.title} | ${min(lesson.filter(b=>b.ch===c.n))} | ${min(core.filter(b=>b.ch===c.n),fast)} |`)
w(`| **Всего** | **${min(lesson)}** | **${min(core,fast)}** |`,'')
let par=0,n=0
for(const c of D.CHAPTERS){if(c.par!==par){par=c.par;w('---','','# '+D.PARS[par],'')}
 w(`## Глава ${c.n}. ${c.title}`,'')
 for(const b of lesson.filter(b=>b.ch===c.n)){n++
  w(`### ${n}. ${plain(b.title)}${SKIP.has(b.id)?' ◇':''}`,'','**Нажать:** '+b.press.map(x=>'«'+x+'»').join(' → '),'','**Сказать:** '+plain(b.say),'')
  if(b.ask)w('**Класс:** '+plain(b.ask)+(b.answer?'  \n**Ответ:** '+plain(b.answer):''),'')
  const e=[b.extra,b.err].filter(x=>x&&x!==b.answer).map(plain);if(e.length)w('**Если спросят:** '+e.join(' '),'')}}
w('---','','# Если спросят про учебник','','Поправки, которые стоит знать заранее. Знак [?] — в открытых источниках не подтверждено.','','| Стр. | В учебнике | Как точнее |','|---|---|---|')
for(const [a,b,c] of D.ERRORS)w(`| ${a} | ${plain(b)} | ${plain(c)} |`)
await fs.writeFile('ТЕКСТ.md',o.join('\n')+'\n');console.log('шагов',n,'нажатий',lesson.reduce((a,b)=>a+b.press.length,0),'минут',min(lesson),'без ◇',min(core,fast))
