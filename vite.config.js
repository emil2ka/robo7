import fs from 'node:fs'
import path from 'node:path'

const modules=process.env.ROBO_MODULES||'node_modules'
// Двоичные файлы лежат в самой странице: сайт открывается двойным щелчком и без интернета
function pack(id,files){
 const table={},chunks=[];let offset=0
 for(const file of files){const b=fs.readFileSync(file);table[path.basename(file)]=[offset,b.length];offset+=b.length;chunks.push(b)}
 return '<script type="application/octet-stream" id="pack-'+id+'">'+Buffer.concat([Buffer.from(JSON.stringify(table)+'\n'),...chunks]).toString('base64')+'</script>'
}
const packs=()=>pack('base',['js','wasm'].map(x=>modules+'/three/examples/jsm/libs/basis/basis_transcoder.'+x))+
 pack('garage',['pkt.glb','mask.webp','normal.ktx2',...['paint','steel'].map(n=>'lite/'+n+'-nor_gl.webp')].map(f=>'packs/'+f))

export default ({command})=>({
 base:'./',
 build:{outDir:'dist',emptyOutDir:true,assetsInlineLimit:1e8,modulePreload:false,target:'es2022',cssCodeSplit:false,chunkSizeWarningLimit:5000,
  rolldownOptions:{output:{format:'iife',codeSplitting:false}}},
 plugins:[
  {name:'local-basis',enforce:'pre',transform(code,id){
   if(id.endsWith('/KTX2Loader.js'))return code.replace(/new URL\( '\.\.\/libs\/basis\/([^']+)', import.meta.url \).toString\(\)/g,"'$1'")
  }},
  {name:'one-file',transformIndexHtml:{order:'post',handler:html=>command==='build'?html:html.replace('</body>',()=>packs()+'</body>')},
   closeBundle(){
    if(command!=='build')return
    const file='dist/index.html',read=u=>fs.readFileSync(path.join('dist',u),'utf8')
    let html=fs.readFileSync(file,'utf8'),js=''
    html=html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g,(_,u)=>'<style>'+read(u)+'</style>')
     .replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/,(_,u)=>{js=read(u).replace(/<\/script/g,'<\\/script');return ''})
    if(!js)throw Error('Нет скрипта')
    fs.writeFileSync(file,html.replace('</body>',()=>packs()+'<script>'+js+'</script></body>'))
    fs.rmSync('dist/assets',{recursive:true,force:true})
   }}
 ]
})
