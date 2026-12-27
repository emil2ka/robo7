import {walk,normalStart,save} from './probe.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const results={}
assert(fs.readFileSync('dist-offline/index.html').equals(fs.readFileSync('Робототехника-офлайн.html')))
for(const path of ['dist-offline/index.html','dist/index.html']){
 await normalStart(path)
 results[path]=await walk(path,1920,1080,true)
}
await save('offline',results)