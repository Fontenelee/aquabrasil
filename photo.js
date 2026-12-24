// Módulo sob demanda. A mesma rotina funciona na thread de interface sem OffscreenCanvas.
const background=typeof document==='undefined'
export async function preparePhoto(file,kind){
 const bitmap=await createImageBitmap(file)
 const limit=kind==='contest'?1440:kind==='avatar'?1254:2560
 const factor=Math.min(1,limit/Math.max(bitmap.width,bitmap.height))
 const w=Math.max(1,Math.round(bitmap.width*factor)),h=Math.max(1,Math.round(bitmap.height*factor))
 const canvas=background?new OffscreenCanvas(w,h):Object.assign(document.createElement('canvas'),{width:w,height:h})
 try{
  const ctx=canvas.getContext('2d')
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(bitmap,0,0,w,h)
 }finally{bitmap.close()}
 const encode=(type,quality=.96)=>background?canvas.convertToBlob({type,quality}):new Promise(resolve=>canvas.toBlob(resolve,type,quality))
 try{
  if(kind==='contest'){
   for(const q of [.96,.92,.88,.84,.78,.7]){
    const jpg=await encode('image/jpeg',q)
    if(jpg?.type==='image/jpeg'&&jpg.size<1694900)return jpg
   }
   throw Error('Escolha uma foto menor para o concurso.')
  }
  let blob=await encode(file.type)
  if(blob?.size>14*1024**2)blob=await encode('image/webp')
  if(blob?.size>14*1024**2)throw Error('A foto preparada supera 14 MB. Escolha uma imagem menor.')
  if(!blob?.size)throw Error('Erro ao preparar a imagem.')
  return blob
 }finally{canvas.width=canvas.height=1}
}
if(background)self.onmessage=async({data})=>{
 try{self.postMessage(await preparePhoto(data.file,data.kind))}
 catch{self.postMessage(null)}
}
