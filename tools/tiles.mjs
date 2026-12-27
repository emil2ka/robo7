import sharp from 'sharp'
import fs from 'node:fs/promises'
await fs.mkdir('packs/lite',{recursive:true})
for(const name of ['floor','soil','grass','stone','steel','paint']){
 const kinds=['floor','soil'].includes(name)?['diff','arm','nor_gl']:['paint','steel'].includes(name)?['nor_gl']:['diff']
 for(const kind of kinds){
  const file=name+'-'+kind+'.webp'
  await sharp('packs/'+file).resize(512,512).webp({quality:kind==='diff'?82:78}).toFile('packs/lite/'+file)
 }
}