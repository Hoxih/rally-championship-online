// Ficha de ensayo propia. El catálogo revisado forma parte del cliente de QA.
const stage = {
  file: 'cerro.json', author: 'Rally Online', licence: 'Prueba local',
  bytes: 176, sha256: '81dfddae37509109dbc2c76fb7c5fdd206f17d855887807648d05c6f30d35af3'
}

async function valid(blob) {
  if (blob.size!==stage.bytes) return false
  const hash = await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())
  const hex=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
  return hex===stage.sha256
}

async function loadStage() {
  const root = await navigator.storage.getDirectory()
  const cache = await root.getDirectoryHandle('rally-qa-content',{create:true})
  const key = stage.sha256+'.json'
  try {
    const cached = await (await cache.getFileHandle(key)).getFile()
    if (await valid(cached)) return cached.text()
  } catch(error) {
    if (error.name!=='NotFoundError') throw error
  }

  const response = await fetch('./'+stage.file,{mode:'same-origin',redirect:'error',signal:AbortSignal.timeout(6000)})
  if (!response.ok) throw Error('Descarga interrumpida. Pulsa Play para reintentar.')
  const blob=await response.blob()
  if (!await valid(blob)) throw Error('Paquete dañado. Pulsa Play para reintentar.')
  const handle=await cache.getFileHandle(key,{create:true})
  const writer=await handle.createWritable()
  await writer.write(blob)
  await writer.close()
  return blob.text()
}

const button=document.querySelector('button')
const note=document.querySelector('output')
button.onclick=async()=>{
  button.disabled=true
  note.textContent='Preparando tramo…'
  try {
    const data=await navigator.locks.request('rally-qa-stage',loadStage)
    const route=JSON.parse(data)
    const ctx=document.querySelector('canvas').getContext('2d')
    ctx.beginPath()
    for(const [x,y] of route.points) ctx.lineTo(x,y)
    ctx.lineWidth=5
    ctx.strokeStyle='#915635'
    ctx.stroke()
    note.textContent=[route.name,route.surface,stage.author,stage.licence].join(' · ')
  } catch(error) {
    note.textContent=error.message
  } finally {
    button.disabled=false
  }
}
