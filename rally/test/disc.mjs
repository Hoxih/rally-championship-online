import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
if (!process.argv[2]) throw Error('Pass the path to your test ISO')
const url=new URL(process.env.RALLY_QA_URL || 'http://127.0.0.1:8397/play/')
assert.equal(url.hostname,'127.0.0.1')
assert(['8397','8398'].includes(url.port))
const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome-stable',
  ignoreDefaultArgs:['--disable-gpu','--disable-dev-shm-usage'],args:['--no-first-run','--no-default-browser-check']})
try {
 const page=await browser.newPage()
 if (!process.env.RALLY_QA_URL) {
   await page.addInitScript(()=>{window.rallyRelease='qa'})
   await page.route('**/release.json',route=>route.fulfill({json:{version:'qa'}}))
 }
 const requests=[]
 page.on('response',r=>{if(r.status()>=400)console.log(new URL(r.url()).pathname,r.status())})
 page.on('request',r=>requests.push([new URL(r.url()).pathname,r.postDataBuffer()?.length??0]))
 page.on('pageerror',e=>console.log('Error',e.message.slice(0,160)))
 page.on('console',e=>{if(/error|abort|screen mode|rally2|not found|init failed/i.test(e.text()))console.log(e.text().slice(0,140))})

 await page.goto(url.href)
 await page.waitForFunction(()=>typeof document.querySelector('#go')?.onclick==='function')
 await page.waitForFunction(()=>crossOriginIsolated)
 await page.evaluate(()=>window.addEventListener('rally:boot',()=>window.booted=true))
 const choose=page.waitForEvent('filechooser',{timeout:10000})
 await page.locator('#go').click()
 await (await choose).setFiles(resolve(process.argv[2]))
 const boot=async()=>{
   await page.waitForFunction(()=>window.booted || !document.getElementById('go').disabled,null,{timeout:130000})
   assert(await page.evaluate(()=>window.booted),await page.locator('#note').textContent())
   await page.waitForFunction(()=>document.querySelector('#canvas')?.width>=640,null,{timeout:65000})
   await page.waitForFunction(()=>document.querySelector('#prestart')?.hidden,null,{timeout:40000})
   console.log('Game active',await page.evaluate(()=>[crossOriginIsolated,document.querySelector('#canvas').width]))
 }
 await boot()
 await page.waitForTimeout(3200)
 await page.evaluate(async()=>{
   const root=await navigator.storage.getDirectory()
   const file=await root.getFileHandle('qa-persistence',{create:true})
   const writer=await file.createWritable()
   await writer.write('sentinel')
   await writer.close()
 })
 await page.goto(url.href)
 await page.waitForFunction(()=>typeof document.querySelector('#go')?.onclick==='function')
 await page.evaluate(()=>window.addEventListener('rally:boot',()=>window.booted=true))
 await page.waitForFunction(()=>localStorage.getItem("driver"))
 const savedId=await page.evaluate(()=>localStorage.getItem('driver'))
 await page.evaluate(()=>{window.rallyRelease='outdated'})
 const reload=page.waitForEvent('domcontentloaded',{timeout:13000})
 await page.locator('#go').click()
 await reload
 await page.waitForFunction(()=>window.rallyRelease && window.rallyRelease!=='outdated')
 assert.equal(await page.evaluate(async()=>{
   const file=await (await navigator.storage.getDirectory()).getFileHandle('qa-persistence')
   return (await file.getFile()).text()
 }),'sentinel')
 await page.waitForFunction(()=>typeof document.querySelector('#go')?.onclick==='function')
 assert.equal(await page.evaluate(()=>localStorage.getItem('driver')),savedId)
 console.log('Previous release detected, driver and OPFS kept')
 await page.evaluate(()=>window.addEventListener('rally:boot',()=>window.booted=true))
 await page.locator('#go').click()
 await boot()
 assert(!requests.some(([path,size])=>path.startsWith('/local/')||size>4096))
 console.log('Second boot OK, no uploads or private requests')
} finally {await browser.close()}
