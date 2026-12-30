import { database } from './db.ts'
import { createApi } from './api.ts'
import { resolve } from 'node:path'

import fastifyStatic from '@fastify/static'

const port=Number(process.env.RALLY_PORT||8392)
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Puerto inválido')
const remote = process.env.RALLY_ORIGIN
const origin = remote || 'http://127.0.0.1:'+port
if (remote && (new URL(remote).origin !== remote || !remote.startsWith('https://'))) {
  throw Error('RALLY_ORIGIN debe ser un origen HTTPS')
}
const pool=database(process.env.RALLY_LAUNCH_TEST==="1")
pool.on('error',e=>console.error('PostgreSQL',e.message))
const server=await createApi(pool,origin)
if(!remote && process.env.RALLY_PERSONAL_PC==='1'){
 const {localInstall}=await import('./bootstrap.ts')
 localInstall(server,origin)
}
server.get('/healthz', async()=>{await pool.query('SELECT 1');return {ok:true}})
server.addHook('onClose',async()=>pool.end())
server.addHook('onResponse',async(req,reply)=>{
  if(req.url.startsWith('/api/'))console.info(req.method,req.routeOptions.url,reply.statusCode,Math.round(reply.elapsedTime))
})

for(const [root,prefix] of [['public','/'],['play','/play/']]){
 await server.register(fastifyStatic,{root:resolve(root),prefix,decorateReply:false,
    wildcard:false,index:['index.html'],cacheControl:false,serveDotFiles:false})
}
await server.listen({host:remote?'0.0.0.0':'127.0.0.1',port})
console.log(origin)
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,async()=>{await server.close()})
