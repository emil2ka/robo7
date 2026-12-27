import {chromium} from 'playwright'
import {pathToFileURL} from 'node:url'
import fs from 'node:fs/promises'
export async function openPage(path='dist/index.html',w=1600,h=900,manual=true){
 const browser=await chromium.launch({channel:'chromium',headless:true})
 const page=await browser.newPage({viewport:{width:w,height:h},deviceScaleFactor:1})
 const errors=[],log=[]
 page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text());else if(msg.type()==='warning')(/GL_INVALID|Context Lost|THREE\./.test(msg.text())?errors:log).push(msg.text())})
 page.on('pageerror',e=>errors.push(e.stack||e.message))
 page.on('requestfailed',r=>errors.push('Запрос: '+r.url().slice(0,100)))
 page.on('request',r=>{if(/^https?:/.test(r.url())&&path.startsWith('dist'))errors.push('Сеть: '+r.url())})
 const url=path.startsWith('http')?new URL(path):pathToFileURL(path)
 if(manual)url.searchParams.set('manual','')
 await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:60000})
 const ready=async(ms=60000)=>{
  await page.waitForFunction(()=>document.querySelector('#loading').hidden||document.querySelector('#loading span').textContent.includes('Ошибка'),null,{timeout:ms}).catch(()=>errors.push('Не загрузилось'))
  if(errors.length){await browser.close();throw Error(errors.join('\n').slice(0,3200))}
 }
 return {browser,page,errors,log,ready,eval:page.evaluate.bind(page),close:()=>browser.close(),shot:async file=>{
  await fs.mkdir(file.slice(0,file.lastIndexOf('/')),{recursive:true})
  return page.screenshot({path:file,timeout:30000})
 }}
}
export async function tick(p,frames=36){
 return p.eval(n=>{for(let i=0;i<n;i++)window.__app.step(1/30);return window.__app.state.step},frames)
}