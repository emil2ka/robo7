const tasks=[
 ['Поставь этапы работы оператора по порядку',['Поиск','Обнаружение','Распознавание','Измерение координат','Оперативный доклад'],'уч. 129'],
 ['Сопоставь функции сверху вниз — чувствовать, решать, двигаться, передавать данные',['Сенсорная система','Управляющая система','Исполнительная система','Связь'],'уч. 123'],
 ['Сопоставь описания сверху вниз — ведёт оператор, выполняется программа, решение меняется вместе с условиями',['Дистанционное управление','Автоматическое управление','Автономность'],'уч. 128, 122']
]
export function practice(host){
 let step=0,chosen=-1
 function draw(){
  const [q,items,ref]=tasks[step]
  host.innerHTML='<h2>Проверка порядка</h2><p>'+q+'. <small>'+ref+'</small></p><p>Перетащи строку или нажми две строки, чтобы поменять их местами.</p><div id="arrange"></div><p role="status"></p><button id="checkOrder">Проверить</button>'
  const list=host.querySelector('#arrange'),status=host.querySelector('[role=status]'),check=host.querySelector('#checkOrder')
  const order=items.map((_,i)=>(i+1)%items.length)
  function swap(i,j){
   ;[order[i],order[j]]=[order[j],order[i]]
   chosen=-1;status.textContent='';render()
  }
  function render(){
   list.replaceChildren()
   order.forEach((value,i)=>{
    const el=document.createElement('button')
    el.draggable=true;el.textContent=(i+1)+'  ·  '+items[value]
    el.style.cssText='width:96%;justify-content:flex-start;text-align:left;cursor:grab'
    if(i===chosen)el.className='active'
    el.onclick=()=>{if(chosen<0){chosen=i;el.className='active'}else swap(i,chosen)}
    el.ondragstart=e=>{e.dataTransfer.setData('text/plain',String(i));chosen=i}
    el.ondragover=e=>e.preventDefault()
    el.ondrop=e=>{e.preventDefault();if(chosen>=0)swap(i,chosen)}
    list.append(el)
   })
  }
  render()
  check.onclick=()=>{
   const err=order.findIndex((v,i)=>v!==i)
   if(err!==-1){status.textContent='Проверь строку '+(err+1)+'.';return}
   list.querySelectorAll('button').forEach(el=>{el.disabled=true;el.draggable=false})
   status.textContent='ПРИНЯТО · '+(step+1)+' из '+tasks.length
   check.textContent=step===tasks.length-1?'Закончить':'Следующее задание'
   check.onclick=()=>{chosen=-1;if(++step===tasks.length)host.closest('dialog').close();else draw()}
  }
 }
 draw()
}