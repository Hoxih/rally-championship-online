import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
const url = process.argv[2] || 'http://127.0.0.1:8392/'
if (!['http://127.0.0.1:8392','http://127.0.0.1:8397'].includes(new URL(url).origin)) throw Error('Use only the pilot origin')
const port=new URL(url).port
const clean=process.argv.includes('--fresh')
if(clean && port!=='8397')throw Error('Use the test backend for clean profiles')
const profile=clean?'':resolve('runtime','qa-'+port)
const c = await chromium.launchPersistentContext(profile,{
 executablePath:'/usr/bin/google-chrome-stable',headless:true,viewport:{width:1280,height:720},
 ignoreDefaultArgs:['--disable-gpu','--disable-dev-shm-usage'],args:['--no-first-run','--no-default-browser-check']
})
try {
 const page = c.pages()[0]
 page.on('response',res=>{if(res.status()>=400 && ![403,404].includes(res.status()) && !res.url().endsWith("favicon.ico")) console.log(res.status(),new URL(res.url()).pathname)})

 page.on('pageerror',e=>console.log('ERROR',e.stack?.slice(0,700) || e.message))
 page.on('console',m=>{if (/web:|refused|abort|exception|screen mode|rally1|WebGL|emscripten/i.test(m.text())) console.log(m.text().slice(0,175))})
 await page.goto(url,{waitUntil:'domcontentloaded'})
 await page.waitForURL('**/play/')
 await page.waitForSelector('#prestart',{state:'attached'})
 assert.equal(await page.locator('#register').count(),0)
 assert(await page.evaluate(()=>crossOriginIsolated && !!navigator.storage.getDirectory))
 await page.getByRole('button',{name:'Play',exact:true}).waitFor({timeout:5000})
 assert.equal(await page.locator('input[type=file]').count(),0)
 const boundary=await page.evaluate(async()=>{
   const bad=await fetch('/local/initialize',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
   const privatePath=await fetch('/runtime/factory/var/install.cfg')
   const directory=await fetch('/local/initialize')
   return [bad.status,privatePath.status,directory.status]
 })
 assert.deepEqual(boundary,[403,404,404])
 let copies=0
 page.on('request',r=>{if(r.url().endsWith('/local/initialize'))copies++})
 await page.waitForFunction(()=>!document.getElementById('art')!.hidden,null,{timeout:5000})
 await page.screenshot({path:'runtime/portada-'+new URL(url).port+'.png'})
 const hadInstall=await page.evaluate(()=> (window as any).hasInstalledGame())
 if(clean)assert.equal(hadInstall,false)
 console.log('Datos previos:',hadInstall)
 const open=page.getByRole('button',{name:'Play',exact:true})
 assert.equal(await page.locator('#go:visible').count(),1)
 if(hadInstall)await page.keyboard.press('Enter')
 else await open.click()
 await page.waitForFunction(()=>document.body.classList.contains('playing')||!document.querySelector<HTMLButtonElement>('#go')?.disabled,null,{timeout:125000})
 assert.equal(await page.locator('body.playing').count(),1,await page.locator('#note').textContent()||'Error')
 const fullInstall=await page.evaluate(async()=>{
   let folder=await navigator.storage.getDirectory()
   for(const segment of [...(window as any).installPath,'var'])folder=await folder.getDirectoryHandle(segment)
   for await(const entry of (folder as any).keys())if(entry.toLowerCase()==='ral.zog')return true
   return false
 })
 assert.equal(fullInstall,true,'Registro necesario para el sonido tras la introducción')
 await page.waitForFunction(()=>localStorage.getItem('driver'),null,{timeout:8500})
 const before=await page.evaluate(async()=>(await (await fetch('/api/me')).json()).id)
 assert.equal(copies,hadInstall?0:1)
 console.log('Copias automáticas:',copies)
 await page.waitForFunction(()=>document.querySelector<HTMLCanvasElement>('#cover')?.width===800,null,{timeout:12000})
 console.log("Imagen local PCX cargada",await page.evaluate(()=>[document.querySelector<HTMLCanvasElement>('#cover')?.width,document.querySelector<HTMLCanvasElement>('#cover')?.height]))
 await page.screenshot({path:'runtime/cover.png'})
 console.log(await page.evaluate(()=>({isolated:crossOriginIsolated,storage:!!navigator.storage.getDirectory,gpu:!!document.createElement('canvas').getContext('webgl2')})))

 await page.waitForFunction(()=>(document.querySelector<HTMLCanvasElement>('#canvas')?.width ?? 0)>=640,null,{timeout:90000})
 await page.waitForSelector('#prestart[hidden]',{state:'attached',timeout:40000})
 await page.waitForTimeout(4000)
 for(let i=0;i<4;i++){
  await page.keyboard.press('Space')
  await page.waitForTimeout(1100)
 }
 await page.waitForTimeout(6500)
 assert.equal(await page.evaluate(async()=> (await (await fetch('/api/me')).json()).id),before)
 await page.waitForSelector('#prestart[hidden]',{state:'attached',timeout:15000})
 await page.screenshot({path:'runtime/chrome-'+new URL(url).port+'.png'})
 console.log(await page.evaluate(()=>[document.title,document.querySelector<HTMLCanvasElement>('#canvas')?.width,document.querySelector<HTMLCanvasElement>('#canvas')?.height]))
} finally {await c.close()}
