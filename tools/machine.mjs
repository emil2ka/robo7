// node tools/machine.mjs src/machines/argo.js makeArgo [explode 0..1] [air] → .frames/machines/<fn>/*.png + sheet.jpg
import {createServer} from 'vite'
import {chromium} from 'playwright'
import sharp from 'sharp'
import fs from 'node:fs'
const [file,fn,explode='0',air='']=process.argv.slice(2),dir='.frames/machines/'+fn+(+explode?'-explode':'')
fs.mkdirSync(dir,{recursive:true})
const s=await createServer({configFile:false,root:process.cwd(),logLevel:'error',cacheDir:'node_modules/.vite-machine-'+fn,server:{port:0,host:'127.0.0.1',hmr:false},resolve:{dedupe:['three']},optimizeDeps:{noDiscovery:true,include:[]}});await s.listen()
const port=s.httpServer.address().port,b=await chromium.launch({channel:'chromium',headless:true}),p=await b.newPage({viewport:{width:1600,height:1000}}),err=[]
p.on('console',m=>{if(['error','warning'].includes(m.type())&&!/favicon|404|GPU stall|GL Driver/.test(m.text()))err.push(m.text())});p.on('pageerror',e=>err.push(e.stack))
await p.goto(`http://127.0.0.1:${port}/tools/machine.html?file=${file}&fn=${fn}&explode=${explode}&air=${air?1:0}`)
await p.waitForFunction(()=>window.ok,null,{timeout:60000}).catch(()=>{})
if(await p.evaluate(()=>!!window.ok)){
 const names=['front34','side','top','rear34','gear','detail'];let st
 for(const n of names){st=await p.evaluate(n=>shot(n),n);await p.screenshot({path:dir+'/'+n+'.png'});if(n==='front34')console.log('front34',st)}
 await sharp({create:{width:1920,height:800,channels:3,background:'#000'}}).composite(await Promise.all(names.map(async(n,i)=>({input:await sharp(dir+'/'+n+'.png').resize(640,400).png().toBuffer(),left:i%3*640,top:Math.floor(i/3)*400})))).jpeg({quality:90}).toFile(dir+'/sheet.jpg')
 console.log(JSON.stringify(await p.evaluate(()=>info)));console.log('кадры:',dir+'/sheet.jpg')
}
if(err.length)console.log('ОШИБКИ',err.join('\n').slice(0,3000))
await b.close();await s.close();process.exit(err.length?1:0)
