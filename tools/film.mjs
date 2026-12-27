import {openPage,tick} from './chrome.mjs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'
const p=await openPage('dist-offline/index.html',1280,720)
const out=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','-','-vcodec','libx264','-preset','veryfast','-crf','16','-pix_fmt','yuv420p','-movflags','+faststart','.frames/motion.mp4'],{stdio:['pipe','inherit','inherit']})
try{
 await p.ready()
 await p.eval(()=>{__app.film();__app.quality(0);__app.jump('title')})
 const clips=[['title',32],['drive',54],['inspect',32],['cover',110],['show',46],['parts',38],['detail',42],['rack',38],['rackParts',40]]
 for(const [id,n] of clips){
  if(id==='parts'||id==='detail'||id==='rackParts')await p.eval(()=>__app.space())
  else await p.eval(id=>__app.jump(id),id)
  if(id==='drive'){await p.eval(()=>__app.space());await tick(p,490)}
  for(let i=0;i<n;i++){
   if(id==='show'||id==='rack')await p.eval(()=>__app.orbit(.009,0))
   await tick(p,1)
   const jpeg=await p.page.screenshot({type:'jpeg',quality:95})
   if(!out.stdin.write(jpeg))await once(out.stdin,'drain')
  }
  console.log(id)
 }
 assert.deepEqual(p.errors,[])
}finally{out.stdin.end();await p.close()}
assert.equal((await once(out,'exit'))[0],0)