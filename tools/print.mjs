// node tools/print.mjs <папка> — печатные формы в PDF А4 и картинки страниц для просмотра
import {openPage} from './chrome.mjs'
import fs from 'node:fs/promises'
const dir=process.argv[2]||'.frames/print';await fs.mkdir(dir,{recursive:true})
const p=await openPage(process.env.ROBO_PATH||'dist/index.html',1280,900);await p.ready()
await p.eval(()=>{window.print=()=>{};for(const b of __app.beats)if(b.stamp&&!location.hash)void 0})
for(const b of (await p.eval(()=>__app.beats)).filter(b=>b.stamp))await p.eval(id=>__app.jump(id),b.id)
await p.eval(()=>{__app.key('KeyK')})
for(const k of ['act','sheet','cheat','cards','summary']){
 await p.eval(k=>{const d=document.querySelector('dialog');if(!d.open)__app.key('KeyK');let el=d.querySelector('[data-open='+k+']');if(!el){d.querySelector('[data-open=sheet]').click();el=d.querySelector('[data-open='+k+']')}el.click();document.body.dataset.print=k},k)
 await p.page.waitForTimeout(200)
 const pdf=await p.page.pdf({path:dir+'/'+k+'.pdf',format:'A4',preferCSSPageSize:true,printBackground:false})
 console.log(k,'страниц',(pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g)||[]).length)
 await p.eval(()=>{delete document.body.dataset.print;document.querySelector('#close').click()})
}
if(p.errors.length)console.log(p.errors);await p.close()
