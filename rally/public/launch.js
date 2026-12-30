import { portal } from './portal.js'
import { showPicture } from './loading.js'

const personal = location.hostname === '127.0.0.1' && !window.rallyRelease

function local(path) {
  return fetch('/local/'+path, {
    method: 'POST', mode: 'same-origin', cache: 'no-store', credentials:'omit',
    headers: {'Content-Type':'application/json', 'X-Rally-Launch':'1'}, body:'{}'
  }).then(res=>{
    if(!res.ok) throw Error('Could not read the local game installation.')
    return res
  })
}

function unpack(data,progress,home) {
  const worker=new Worker('/install-worker.js?home='+encodeURIComponent(home))
  return new Promise((resolve,reject)=>{
    worker.onmessage=({data:m})=>{
      if(m.error) reject(Error('Chrome could not prepare the game.'))
      else if(m.done!==undefined) {
        if(m.installed && m.done) resolve()
        else reject(Error('Missing local game data.'))
      } else if(m.progress!==undefined)progress(0.4+m.progress*0.59)
    }
    worker.onerror=()=>reject(Error('Chrome interrupted setup.'))
    worker.postMessage({files:[data]})
  }).finally(()=>worker.terminate())
}

async function prepare(progress,home) {
  const response=await local('initialize')
  const size=Number(response.headers.get('x-rally-size'))
  const room=await navigator.storage.estimate()
  if(size && room.quota-room.usage<size*1.05){
    await response.body.cancel()
    throw Error('Falta espacio en Chrome para guardar el juego.')
  }
  let received=0
  const body=response.body.pipeThrough(new TransformStream({
    transform(chunk,controller){
      received+=chunk.byteLength
      if(size)progress(Math.min(0.4,0.4*received/size))
      controller.enqueue(chunk)
    }
  }))
  // Use the engine's own importer in its worker. Chrome can spool a large Blob to disk.
  const data=await new Response(body).blob()
  await unpack(data,progress,home)
}

// install.cfg satisfies the Web importer. The game's startup check also needs
// the full-install record to enable its SDL sound device after the movies.
async function ensureInstallRecord(installed) {
  let dir=await navigator.storage.getDirectory()
  for(const part of [...installed,'var'])dir=await dir.getDirectoryHandle(part)
  for await (const name of dir.keys())if(name.toLowerCase()==='ral.zog')return
  const handle=await dir.getFileHandle('ral.zog',{create:true})
  const file=await handle.createWritable()
  await file.write('cdrom=\r\ninstallation=3\r\n')
  await file.close()
}

export function launcher({installed,hasInstalledGame,start}){
  const el=id=>document.getElementById(id)
  const go=el('go'), intro=el('launch'), progress=el('progress'), note=el('note')
  const art=el('art'), illustration=el('illustration')
  let revision=0
  async function paint(){
    const request=++revision
    const path=[...installed]
    art.hidden=true
    illustration.hidden=false
    // showPicture reveals its canvas, so keep pending reads off the page.
    const picture=document.createElement('canvas')
    try {
      await showPicture(picture,path)
      if(request!==revision || path[0]!==installed[0])return
      art.width=picture.width
      art.height=picture.height
      art.getContext('2d').drawImage(picture,0,0)
      art.hidden=false
      illustration.hidden=true
    } catch {
      // The browser installation may be missing or unreadable.
    }
  }
  // Only read a driver's installation once the portal has resolved its identity.
  window.addEventListener('rally:identity',paint)
  const selectDriver=portal(installed)
  function showProgress(ratio) {
    const n=Math.round(100*ratio)
    if(progress.value!==n) {
      progress.value=n
      note.textContent='Preparing your game · '+n+' %'
    }
  }
  // SDL briefly subscribes on a worker without the browser Gamepad API.
  // Suppress its startup connect event. The port then polls from the page.
  function waitForPageInput(){
    if(!navigator.getGamepads)return
    if(Object.hasOwn(navigator,'getGamepads'))return
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[]})
    const events=['gamepadconnected','gamepaddisconnected']
    const hold=event=>event.stopImmediatePropagation()
    for(const type of events)window.addEventListener(type,hold,true)
    function restore(){
      delete navigator.getGamepads
      for(const type of events)window.removeEventListener(type,hold,true)
      window.removeEventListener('rally:firstscreen',restore)
      clearTimeout(timeout)
    }
    const timeout=setTimeout(restore,25000)
    window.addEventListener('rally:firstscreen',restore,{once:true})
  }
  async function launch(){
    if(go.disabled||document.querySelector("dialog[open]"))return
    el('launch').querySelector('nav').inert=true
    go.disabled=true
    go.blur()
    note.textContent='Loading…'
    try{
      if(!crossOriginIsolated || !navigator.storage?.getDirectory) {
        throw Error('Use a regular Chrome window with local storage enabled.')
      }
      if (window.rallyRelease) {
        const response = await fetch('/release.json', {cache:'no-store'})
        if (!response.ok) throw Error('Cannot check for updates. Try again.')
        if ((await response.json()).version !== window.rallyRelease) {
          location.reload()
          return
        }
      }
      await selectDriver()
      navigator.storage.persist?.().catch(()=>{})
      if(!await hasInstalledGame()) {
        progress.hidden=false
        note.textContent='Preparing your game…'
        await navigator.locks.request('rally-local-setup',async()=>{
          if(await hasInstalledGame())return
          if (personal) await prepare(showProgress,installed[0])
          else {
            const {importGame} = await import('./import-game.js')
            await importGame(installed,showProgress,note)
          }
          if(!await hasInstalledGame())throw Error('Setup did not finish.')
        })
        paint()
      }
      await navigator.locks.request('rally-install-record',()=>ensureInstallRecord(installed))
      waitForPageInput()
      window.installPath=installed
      window.dispatchEvent(new CustomEvent('rally:boot',{detail:installed}))
      intro.hidden=true
      start('/opfs/'+installed.join('/'),false)
    } catch(error) {
      progress.hidden=true
      el('launch').querySelector('nav').inert=false
      go.disabled=false
      note.textContent=error.name==='QuotaExceededError'?'Chrome needs more space for the game.':
        error.message==='Failed to fetch'?'Connection lost. Press Play to try again.':error.message
    }
  }
  go.onclick=launch
  window.addEventListener('keydown',e=>{
    if(e.target.closest?.('button,input,select,dialog')||intro.hidden||e.repeat||e.altKey||e.ctrlKey||e.metaKey)return
    if(e.key==='Enter'||e.key===' '){
      e.preventDefault()
      launch()
    }
  })
  // Chrome exposes a connected controller after a press. Require release before confirming.
  let released=false
  function pad(){
    if(intro.hidden)return
    if(go.disabled || document.querySelector("dialog[open]")){released=false;requestAnimationFrame(pad);return}
    const pads=Array.from(navigator.getGamepads?.()||[]).filter(Boolean)
    if(pads.length&&document.hasFocus()){
      const pressed=pads.some(p=>p.buttons[0]?.pressed||p.buttons[9]?.pressed)
      if(!pressed)released=true
      if(released&&pressed){released=false;launch()}
    }
    requestAnimationFrame(pad)
  }
  requestAnimationFrame(pad)
}
