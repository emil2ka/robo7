import fs from 'node:fs'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

function pack(id, files) {
  const table = {}, chunks = []
  let offset = 0
  for (const file of files) {
    const b = fs.readFileSync(file)
    table[file.split('/').pop()] = [offset,b.length]
    offset += b.length
    chunks.push(b)
  }
  const data = Buffer.concat([Buffer.from(JSON.stringify(table)+'\n'),...chunks])
  return '<script type="application/octet-stream" id="pack-'+id+'">'+data.toString('base64')+'</script>'
}
function licenseText(){
 const items=[
  ['three','LICENSE'],['meshoptimizer','LICENSE.md'],['@fontsource-variable/tektur','LICENSE'],
  ['@fontsource-variable/golos-text','LICENSE'],['@fontsource/ibm-plex-mono','LICENSE'],['@dimforge/rapier3d-compat','LICENSE']
 ]
 return 'Basis Universal · Apache License 2.0\n'+items.map(([pkg,file])=>pkg+'\n'+fs.readFileSync('node_modules/'+pkg+'/'+file,'utf8')).join('\n\n')
}
function packs(){
  const groups = { base:['js','wasm'].map(ext=>'node_modules/three/examples/jsm/libs/basis/basis_transcoder.'+ext), garage:[], steppe:[] }
  groups.garage.push('packs/pkt.glb','packs/mask.webp','packs/normal.ktx2')
  for(const file of fs.readdirSync('packs/lite')) {
    if(file.endsWith('.webp'))groups[/^(soil|grass|stone)/.test(file)?'steppe':'garage'].push('packs/lite/'+file)
  }
  return '<script type="text/plain" id="notices">'+licenseText()+'</script>'+Object.entries(groups).map(([id,list])=>pack(id,list)).join('')
}
export default defineConfig(({mode,command})=>{
  const single=mode==='offline', build=command==='build'
  return {base:'./', build:{outDir:process.env.OUT||(single?'dist-offline':'dist'),assetsInlineLimit:1e8,
    modulePreload:false,target:'es2022',cssCodeSplit:false,
    rolldownOptions:{output:{format:'iife',codeSplitting:false}}},
    plugins:[
    {name:'local-basis',enforce:'pre',transform(code,id){
      if(id.endsWith('/KTX2Loader.js'))return code.replace(/new URL\( '\.\.\/libs\/basis\/([^']+)', import.meta.url \).toString\(\)/g,"'$1'")
    }},
    ...(single?[viteSingleFile()]:[]),
    {name:'robo-packs',transformIndexHtml:{order:'post',handler(html){
      return build?html:html.replace('</body>',()=>packs()+'</body>')
    }},closeBundle(){
      if(!build)return
      const path=(process.env.OUT||(single?'dist-offline':'dist'))+'/index.html'
      let html=fs.readFileSync(path,'utf8').replace(/<script type="module"[^>]*?(src="[^"]+")?[^>]*>/g,tag=>tag.replace('type="module"','defer').replace('crossorigin','')).replace(/ crossorigin/g,'')
      // Run the classic script only after all inert packages and DOM nodes exist.
      const script=html.match(/<script\b[^>]*>[\s\S]*?<\/script>/)?.[0]
      if(!script)throw Error('Missing script')
      html=html.replace(script,'').replace('</body>',()=>packs()+script+'</body>')
      fs.writeFileSync(path,html)
      if(single&&!process.env.OUT)fs.copyFileSync(path,'Робототехника-офлайн.html')
    }}]}
})