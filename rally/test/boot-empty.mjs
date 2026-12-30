// QA local: perfil efímero y origen simulado. No usa la API ni los datos del piloto.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import { resolve } from 'node:path'

const origin = 'http://127.0.0.1:8398'
const headers = {
  'Cross-Origin-Opener-Policy':'same-origin',
  'Cross-Origin-Embedder-Policy':'require-corp',
  'Cross-Origin-Resource-Policy':'same-origin',
  'Cache-Control':'no-store'
}
const assets = new Map()
for (const [dir,prefix] of [['public','/'],['play','/play/']]) {
  for (const file of await readdir(dir,{withFileTypes:true})) {
    if (file.isFile() && /\.(js|wasm|html|css)$/.test(file.name)) {
      assets.set(prefix+file.name,resolve(dir,file.name))
    }
  }
}
const browser = await chromium.launch({executablePath:'/usr/bin/google-chrome-stable',headless:true,
  ignoreDefaultArgs:['--disable-gpu','--disable-dev-shm-usage']})
try {
  const page = await browser.newPage({serviceWorkers:'block'})
  const rejected = []
  const diagnostics = []
  const missingData = /0x90002103/i
  let selectors = 0
  page.on('filechooser',()=>selectors++)
  page.on('console',msg=>diagnostics.push(msg.text().slice(0,240)))
  page.on('pageerror',err=>diagnostics.push(err.message.slice(0,160)))
  await page.route('**/*',route=>{
    const req = route.request()
    const {origin:host,pathname} = new URL(req.url())
    if (host===origin && req.method()==='GET') {
      if (pathname==='/launch.js') {
        // Solo este perfil salta la portada de importación. El motor conserva sus comprobaciones.
        return route.fulfill({headers,contentType:'text/javascript',body:`
          export function launcher({installed,start}) {
            document.getElementById('go').onclick=async()=>{
              document.getElementById('launch').hidden=true
              start('/opfs/'+installed.join('/'),false)
            }
          }`})
      }
      const path=assets.get(pathname)
      if(path)return route.fulfill({headers,path})
    }
    rejected.push(pathname)
    return route.abort()
  })
  await page.goto(origin+'/play/index.html')
  await page.waitForFunction(()=>typeof document.getElementById('go')?.onclick==='function')
  assert(await page.evaluate(()=>crossOriginIsolated))
  assert(await page.evaluate(async()=> (await (await navigator.storage.getDirectory()).keys().next()).done))
  const refusal = page.waitForEvent('console', {
    predicate:msg=>missingData.test(msg.text()),timeout:30000
  })
  await page.click('#go')
  await page.waitForFunction(()=>document.body.classList.contains('playing'))
  try {
    await refusal
  } catch {
    throw Error('Revisar el nuevo punto de parada del motor:\n'+diagnostics.slice(-10).join('\n'))
  }
  assert(diagnostics.some(s=>s.includes('/opfs/') && s.includes('folder')), 'No se confirmó la carpeta del motor')
  assert(diagnostics.some(s=>s.includes('check_at_start')), 'El motor no alcanzó la comprobación de datos')
  console.log('OPFS montado. Primer bloqueo reproducido:',diagnostics.find(s=>missingData.test(s)))
  assert.equal(selectors,0)
  assert.deepEqual(rejected,[])
} finally {
  await browser.close()
}
