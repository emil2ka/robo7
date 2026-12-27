import sharp from 'sharp'
import fs from 'node:fs/promises'
import path from 'node:path'
const dir=path.resolve('.frames').replaceAll('\\','/')
const items=[
 ['desktop','cover','Обложка · 1600 × 900'],
 ['desktop','title','Пошлите робота'],
 ['desktop','drive','Вид с камеры'],
 ['desktop','inspect','Решение оператора'],
 ['desktop','show','ПКТ'],
 ['desktop','parts','Крупные узлы'],
 ['desktop','detail','Крепление'],
 ['desktop','rack','Пакет РПГ-26'],
 ['desktop','rackParts','Разнесённый вид'],
 ['laptop','cover','1280 × 720'],
 ['mobile','cover','390 × 844'],
 ['mobile','drive','Телефон · управление'],
 ['projector','cover','Проектор · 1280 × 720']
]
const figures=[]
for(const [i,[folder,file,title]] of items.entries()){
 const url=dir+'/'+folder+'/'+file+'.png'
 const preview=dir+'/gallery-'+i+'.webp'
 await sharp(url).resize({width:1424,withoutEnlargement:true}).webp({quality:94}).toFile(preview)
 figures.push('<figure '+(i?'hidden':'')+'><img src="'+preview+'" alt="'+title+'"></figure>')
}
const oldSize=(await fs.stat('.frames/before/index.html')).size,newSize=(await fs.stat('dist-offline/index.html')).size
const bars=[['До',oldSize],['Сейчас',newSize]].map(([label,n])=>'<div class="bar"><span>'+label+'</span><i style="width:'+100*n/oldSize+'%"></i><strong>'+(n/1e6).toFixed(2).replace('.',',')+' МБ</strong></div>').join('')
const html='<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>body{margin:0;font:14px var(--font-sans);color:var(--foreground)}figure{margin:0}figure:not([hidden]){display:grid;place-items:center;height:clamp(300px,55vw,405px)}img{display:block;max-width:100%;max-height:clamp(300px,55vw,405px)}nav{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 18px}button{font:inherit;font-size:12px;color:inherit;background:transparent;border:1px solid var(--border);border-radius:6px;padding:6px 9px;cursor:pointer}button[aria-pressed=true]{color:var(--primary-foreground);background:var(--primary)}.bar{display:grid;grid-template-columns:58px 1fr 86px;gap:8px;align-items:center;margin-top:7px;font-size:13px}.bar i{height:10px;background:var(--chart-2)}.bar:last-child i{background:var(--chart-1)}strong{font-variant-numeric:tabular-nums;text-align:right}</style></head><body>'+figures.join('')+'<nav>'+items.map(([,f,n],i)=>'<button aria-pressed="'+!i+'" onclick="show('+i+')">'+n+'</button>').join('')+'</nav>Размер автономного HTML'+bars+'<script>function show(i){document.querySelectorAll("figure").forEach((e,j)=>e.hidden=i!==j);document.querySelectorAll("button").forEach((e,j)=>e.setAttribute("aria-pressed",i===j))}</script></body></html>'
await fs.writeFile(dir+'/stage1.html',html)