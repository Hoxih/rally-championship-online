import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { arcadeHistory,clock,engine } from '../public/data.js'
import { database,migrate } from '../db.ts'
import { createApi } from '../api.ts'

test('centésimas y registros locales distinguen piloto, CPU y trucos',()=>{
 const b=new ArrayBuffer(0x38f28)
 const d=new DataView(b)
 assert.throws(()=>arcadeHistory(b))
 d.setUint32(0,0x52354853)
 d.setUint32(8,0x50004,true)
 for(const [i,user,cheats] of [[0,1,0],[1,0,0],[2,1,1],[3,2,0]]){
   const put=(off:number,n:number)=>d.setUint32(0xfd08+156*i+off,n,true)
   put(4,user); put(80,cheats); put(20,29936)
 }
 assert.equal(arcadeHistory(b).length,1)
 assert.equal(clock(arcadeHistory(b)[0].timeMs),'04:59.36')
 assert.equal(clock(438520),'07:18.52')
})

test('PostgreSQL local: sesiones, idempotencia, separación y consulta cruzada',async t=>{
 const db=database(true)
 assert.equal(db.options.database,'rally_test')
 const origin='http://127.0.0.1:8392'
 const app=await createApi(db,origin)
 t.after(async()=>{await app.close();await db.end()})
 await migrate(db)
 await db.query('TRUNCATE finish, login_session, driver')
 const headers={host:new URL(origin).host,origin}
 const post=(url:string,payload:object,cookie='')=>app.inject({method:'POST',url,payload,headers:{...headers,cookie}})
 async function create(alias:string,country:string) {
    const resp=await post('/api/profiles',{alias,country})
    assert.equal(resp.statusCode,201,resp.body)
    return {id:resp.json().id,cookie:resp.headers['set-cookie']!.toString().split(';')[0]}
 }
 const a=await create('Prueba Norte','CL')
 const b=await create('Prueba Sur','AR')
 assert.equal((await post('/api/profiles',{alias:'Fake',country:'QQ'})).statusCode,400)
 const f={id:randomUUID(),owner:a.id,engine,ss:1,course:30,car:1,category:1,
   timeMs:345670,direction:1,tyre:3,track:30,session:randomUUID(),drivenAt:new Date().toISOString(),
   source:'web',outcome:'finished'}
 const send=(patch:object,cookie=a.cookie)=>post('/api/results',{...f,...patch},cookie)
 assert.equal((await send({},b.cookie)).statusCode,401)
 for(const patch of [{timeMs:-10},{timeMs:333333},{engine:'x'},{status:'verified'},{outcome:'quit'},{source:'test'}])
    assert.equal((await send(patch)).statusCode,400)
 assert.equal((await send({ss:2})).statusCode,422)
 const replies=await Promise.all([send({}),send({})])
 assert.deepEqual(replies.map(x=>x.statusCode).sort(),[200,201],replies.map(x=>x.body).join())
 assert.equal((await send({timeMs:333300})).statusCode,409)
 for(const patch of [{timeMs:355000},{owner:b.id,car:2},{tyre:4},{category:3},{course:31,ss:2}]){
   const res=await send({id:randomUUID(),...patch},'owner' in patch?b.cookie:a.cookie)
   assert.equal(res.statusCode,201,res.body)
 }
 const board=async(query:string)=>{
   const res=await app.inject({method:'GET',url:'/api/board?source=web&course=30'+query,headers:{...headers,cookie:b.cookie}})
   assert.equal(res.statusCode,200,res.body)
   return res.json()
 }
 const rows=await board('')
 assert.equal(rows.length,4)
 assert(rows.every((r:any)=>r.place===1&&r.status==='pending'))
 assert.equal((await board('&country=CL&category=1&car=1')).length,2)
 assert.equal((await board('&status=verified')).length,0)
 const driver=await app.inject({url:'/api/drivers/'+a.id,headers:{...headers,cookie:b.cookie}})
 assert.equal(driver.json().finishes,5)
 assert(!driver.body.includes('token_hash'))
 assert(!driver.body.includes(f.session))
 const invalid=await app.inject({method:'POST',url:'/api/results',headers:{...headers,origin:'https://other.invalid',cookie:a.cookie},payload:f})
 assert.equal(invalid.statusCode,403)
 // Each mode and each driver's best must survive the weekly aggregation.
 const weekly=async()=> (await app.inject({url:'/api/week',headers})).json()
 let times=await weekly()
 assert.equal(times.filter((r:any)=>r.alias==='Prueba Norte').length,4)
 assert.equal(times.find((r:any)=>r.alias==='Prueba Sur').place,1)
 for(const mode of ['arcade','single','championship','trial']){
   const level=mode==='arcade'?6:1
   const row={mode,level,course:0,ss:1,track:41,id:randomUUID()}
   const result=await send(row)
   assert.equal(result.statusCode,201,result.body)
   assert.equal((await send({...row,mode:mode==='trial'?'single':'trial',level:1})).statusCode,
     409)
 }
 times=(await weekly()).filter((r:any)=>r.course===0)
 assert.equal(times.length,4)
 assert.ok(times.every((r:any)=>r.place===1))
 assert.equal((await send({id:randomUUID(),mode:'trial',level:2,course:0,ss:1})).statusCode,422)
 assert.equal((await send({id:randomUUID(),mode:'unknown',level:1})).statusCode,400)
 await db.query("UPDATE finish SET received=date_trunc('week',now(),'UTC')-interval '1 second' WHERE course=0")
 assert.ok((await weekly()).every((r:any)=>r.course!==0))

 const cookieOf=(r:any)=>String(r.headers['set-cookie']).split(';')[0]
 const guest=await post('/api/guest',{})
 const codes=await app.inject({url:'/api/countries',headers})
 assert.ok(codes.json().includes('CL'))
 assert.ok(!codes.json().includes('QQ'))
 const change=(country:unknown,cookie='')=>post('/api/me/country',{country},cookie)
 assert.equal(guest.json().country,null)
 assert.equal((await change('CL')).statusCode,401)
 assert.equal((await change('CL',cookieOf(guest))).statusCode,401)
 const login={alias:'Ruta Azul',password:randomUUID()}
 const registered=await post('/api/register',login,cookieOf(guest))
 assert.equal(registered.statusCode,201,registered.body)
 assert.equal(registered.json().id,guest.json().id)
 assert.equal(registered.json().registered,true)
 assert.equal((await post('/api/register',{...login,alias:'ruta azul'})).statusCode,409)
 assert.equal((await post('/api/login',{...login,password:randomUUID()})).statusCode,401)
 const other=await post('/api/login',{...login,alias:'RUTA AZUL'})
 assert.equal(other.json().id,registered.json().id)
 const me=async(cookie:string)=>(await app.inject({url:'/api/me',headers:{...headers,cookie}})).json()
 assert.equal((await me(cookieOf(guest))).id,null)
 assert.equal(registered.json().country,null)
 const account=cookieOf(registered)
 for(const invalid of ['QQ','cl','CHL',null]){
   assert.equal((await change(invalid,account)).statusCode,400)
 }
 assert.equal((await post('/api/me/country',{country:'CL',id:a.id},account)).statusCode,400)
 assert.deepEqual(await me(account),registered.json())
 const updated=await change('CL',account)
 assert.equal(updated.statusCode,200,updated.body)
 assert.deepEqual(updated.json(),{...registered.json(),country:'CL'})
 assert.deepEqual(await me(cookieOf(other)),updated.json())
 assert.equal((await change('PE',cookieOf(other))).statusCode,200)
 assert.equal((await me(account)).country,'PE')
 assert.equal((await me(b.cookie)).country,'AR')
 assert.equal((await post('/api/logout',{},cookieOf(other))).statusCode,200)
 assert.equal((await me(cookieOf(other))).id,null)
 assert.equal((await change('CL',cookieOf(other))).statusCode,401)
 assert.equal((await me(account)).country,'PE')
 assert.equal((await me(cookieOf(registered))).id,registered.json().id)
 assert.equal((await send({id:randomUUID()},cookieOf(registered))).statusCode,401)

})

test('opcional: lectura local de tiempos humanos en la BD separada', {skip:!process.env.RALLY_HISTORY}, async t=>{
 const file=readFileSync(process.env.RALLY_HISTORY!)
 const parsed=arcadeHistory(new Uint8Array(file).buffer)
 assert.ok(parsed.length>0)
 const db=database(true)
 const origin='http://127.0.0.1:8392'
 const app=await createApi(db,origin)
 t.after(async()=>{await app.close();await db.end()})
 await migrate(db)
 const headers={host:new URL(origin).host,origin}
 const profile=async(alias:string)=>app.inject({method:'POST',url:'/api/profiles',headers,payload:{alias,country:'CL'}})
 const tag=randomUUID().slice(0,6)
 const a=await profile('Prueba-'+tag), b=await profile('Consulta-'+tag)
 for(const r of parsed){
   const resp=await app.inject({method:'POST',url:'/api/results',
    headers:{...headers,cookie:a.headers['set-cookie']!.toString().split(';')[0]},
    payload:{...r,source:'history',owner:a.json().id,id:randomUUID()}})
   assert.equal(resp.statusCode,201,resp.body)
   const get=await app.inject({url:'/api/board?source=history&course='+r.course+'&owner='+a.json().id,
    headers:{...headers,cookie:b.headers['set-cookie']!.toString().split(';')[0]}})
   assert.equal(get.statusCode,200,get.body)
   assert(get.json().some((s:any)=>s.timeMs<=r.timeMs && s.owner===a.json().id && s.status==='pending'))
   console.log('Archivo local → otro perfil',r.course,clock(r.timeMs))
 }
})
