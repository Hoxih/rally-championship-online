// Run with no other automated tests. No synthetic submission touches the pilot DB.
import {chromium} from 'playwright-core'
import {database,migrate} from '../db.ts'
import {createApi} from '../api.ts'
import {resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import fastifyStatic from '@fastify/static'
const db=database(true)
await migrate(db)
const base='http://127.0.0.1:8395'
const server=await createApi(db,base)
await server.register(fastifyStatic,{root:resolve('public'),wildcard:false})
await server.listen({host:'127.0.0.1',port:8395})
const c=await chromium.launch({executablePath:'/usr/bin/google-chrome-stable',headless:true})
try {
 assert.equal(db.options.database,'rally_test')
 const tag=randomUUID().slice(0,6)
 async function signup(alias:string){
    const page=await c.newPage()
    page.on('pageerror',err=>console.error(err.message))
    await page.goto(base+'/api/me')
    await page.waitForURL(base+'/api/me')
    assert.equal(await page.locator('form,input').count(),0)
    await page.evaluate(async ({alias,tag})=>{
      const r=await fetch('/api/profiles',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({alias:alias+'-'+tag,country:'CL'})})
      if(!r.ok)throw Error('Falló el perfil de prueba')
      const p=await r.json()
      localStorage.setItem('driver',p.id)
      document.body.innerHTML='<section id="prestart" hidden><canvas id="cover"></canvas><div id="weekly"></div></section><aside id="stage-times" hidden></aside>'
    },{alias,tag})
    await page.addScriptTag({url:'/capture.js'})
    await page.addScriptTag({url:'/arrival.js',type:'module'})
    await page.waitForFunction(()=>!!(window as any).rallyLoaded)
    return page
 }
 const fresh=await c.newPage()
 await fresh.goto(base+'/api/me')
 const guest=await fresh.evaluate(async()=>{
   const open=async()=>(await fetch('/api/guest',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).json()
   const first=await open()
   return [first.id,(await open()).id,first.country,first.alias.startsWith('Piloto-')]
 })
 assert.ok(guest[0]);assert.deepEqual(guest,[guest[0],guest[0],null,true])
 await fresh.close()
 const a=await signup('Ensayo')
 const b=await signup('Lector')
 const owner=await a.evaluate(()=>localStorage.getItem('driver'))
 assert(owner)
 await a.waitForTimeout(200)
 await a.context().setOffline(true)
 await a.evaluate(()=> (window as any).rallyLine('RALLY1 1 30 1 1 325430 1 3 30'))
 await a.waitForFunction(()=>Object.keys(localStorage).some(k=>k.endsWith(JSON.parse(localStorage.getItem(k)||'{}')?.id||'!')),null,{timeout:4000})
 assert.equal((await db.query('select count(*)::int as n from finish where driver_id=$1',[owner])).rows[0].n,0)
 await a.context().setOffline(false)
 await a.evaluate(()=>window.dispatchEvent(new Event('online')))
 await a.waitForFunction(()=>!Object.keys(localStorage).some(k=>k.startsWith('rally:pending:')),null,{timeout:5000})

 await b.evaluate(()=> (window as any).rallyLoading([]))
 await b.waitForFunction(()=>!!document.getElementById('weekly')?.textContent,null,{timeout:4000})
 assert.match(await b.locator('#weekly').innerText(),/05:25.43/)
 await b.evaluate(()=> (window as any).rallyLine('RALLY2 2 1 1 30 1 1 326430 1 3 30'))
 await b.locator('#stage-times').getByText('Ensayo-'+tag,{exact:false}).waitFor({timeout:5000})
 assert.match(await b.locator('#stage-times').innerText(),/05:26.43/)
 assert.match(await b.locator('#stage-times').innerText(),/00:01.00/)
 for(const kind of [0,1,3]){
   await a.evaluate((kind:number)=> (window as any).rallyLine('RALLY2 '+kind+' 1 1 0 1 1 325430 1 3 41'),kind)
   await a.waitForFunction(()=>!Object.keys(localStorage).some(k=>k.startsWith('rally:pending:')),null,{timeout:5000})
 }
 const modes=await b.evaluate(async()=>(await (await fetch('/api/week')).json()).map((r:any)=>r.mode))
 assert.deepEqual([...new Set(modes)].sort(),['arcade','championship','single','trial'])
 console.log('Chrome aislado: evento sintético, desconexión, recuperación, semana y diferencia entre dos perfiles OK')
} finally {
 await c.close()
 await server.close()
 await db.end()
}
