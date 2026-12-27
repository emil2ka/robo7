import {walk} from './probe.mjs'
const fails=[]
for(const [w,h] of [[1600,900],[1280,720],[390,844]])await walk("dist/index.html",w,h).catch(e=>fails.push(w+"x"+h+" "+e.message.slice(0,6000)))
if(fails.length){console.error(fails.join("\n"));process.exit(1)}