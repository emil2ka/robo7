// Картинки моделей для первого экрана. Сначала npm run build, потом node tools/thumbs.mjs и ещё раз npm run build
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
const {chromium}=createRequire(process.env.ROBO_PLAYWRIGHT||import.meta.url)(process.env.ROBO_PLAYWRIGHT?'playwright-core':'playwright')
const browser=await chromium.launch({channel:'chrome',args:['--use-angle=metal','--enable-gpu']}),page=await browser.newPage({viewport:{width:540,height:360}})
page.on('pageerror',e=>console.log(e.message))
await page.goto(pathToFileURL('dist/index.html').href)
await page.addStyleTag({content:'#one header,#one footer,#info{display:none!important}'})
fs.mkdirSync('packs/thumbs',{recursive:true})
for(const id of await page.evaluate(()=>__show.MODELS.map(m=>m.id))){
 const url=await page.evaluate(id=>__show.thumb(__show.MODELS.find(m=>m.id===id)),id)
 fs.writeFileSync('packs/thumbs/'+id+'.webp',Buffer.from(url.split(',')[1],'base64'))
}
await browser.close()
