import { accounts } from './accounts.ts'
import Fastify from 'fastify'
import rateLimit from '@fastify/rate-limit'
import pg from 'pg'
import countries from 'i18n-iso-countries'
import { randomBytes, createHash } from 'node:crypto'
import { engine } from './public/data.js'

const uuid = {type:'string',format:'uuid'}
const int = (minimum:number,maximum:number)=>({type:'integer',minimum,maximum})
const object = (properties:Record<string,unknown>)=>({
  type:'object', properties, required:Object.keys(properties),additionalProperties:false
})
const country={type:'string',enum:Object.keys(countries.getAlpha2Codes())}
const car=int(0,39),category=int(0,15),ss=int(1,6),course=int(0,35)
const common={id:uuid,owner:uuid,course,car,category,
  timeMs:{...int(10000,3600000),multipleOf:10}}
const modes=['single','championship','arcade','trial']
const mode={type:'string',enum:modes}
const webFields={...common,source:{const:'web'},ss,engine:{const:engine},
  direction:int(0,1),tyre:int(0,255),track:int(0,65535),
  drivenAt:{type:'string',format:'date-time'},session:uuid,outcome:{const:'finished'}}
const finish={oneOf:[
  object({...common,source:{const:'history'}}),
  object(webFields), // queued results from the original Arcade Start observer
  object({...webFields,mode,level:int(1,6)})
]}
type Finish = {
 id:string,owner:string,course:number,car:number,category:number,timeMs:number
} & ({source:'history'} | {source:'web',mode?:string,level?:number,ss:number,engine:string,direction:number,
  tyre:number,track:number,drivenAt:string,session:string,outcome:'finished'})
type Principal={id:string,alias:string,country:string|null,registered:boolean}
const digest=(s:string)=>createHash('sha256').update(s).digest()
const profileFields = 'id,alias,country,(credential IS NOT NULL) AS registered'
const select = `r.id, r.driver_id AS owner,d.alias,d.country,r.source,r.engine,
 r.mode,r.level,r.ss,r.course,r.car,r.category,r.total_ms AS "timeMs",
 r.status,r.conditions,r.penalty_ms AS "penaltyMs",r.driven_at AS "drivenAt",r.received`

export async function createApi(db:pg.Pool,origin:string){
 const secure=origin.startsWith('https:')
 const app=Fastify({bodyLimit:4096,ajv:{customOptions:{removeAdditional:false,coerceTypes:false}}})
 await app.register(rateLimit,{global:false,keyGenerator:req=>{
   const client=req.headers['cf-connecting-ip']
   return secure && typeof client==='string' ? client : req.ip
 }})
 app.addHook('onRequest',async (req,reply)=>{
   reply.header('Cross-Origin-Opener-Policy','same-origin')
     .header('Cross-Origin-Embedder-Policy','require-corp')
     .header('Cross-Origin-Resource-Policy','same-origin')
     .header('X-Content-Type-Options','nosniff')
     .header('Cache-Control','no-store')
   if(secure) {
     reply.header('Strict-Transport-Security','max-age=15552000')
       .header('Referrer-Policy','same-origin')
       .header('X-Frame-Options','DENY')
   }
   if(req.headers.host!==new URL(origin).host ||
      (!['GET','HEAD'].includes(req.method) && req.headers.origin!==origin)){
     return reply.code(403).send({error:'Origen inválido'})
   }
 })
 app.setErrorHandler((err:any,req,reply)=>{
   const code=err.statusCode || 500
   if(code>=500) console.error(req.id,err.code||'error')
   reply.code(code).send({error:code>=500?'Servicio temporalmente ocupado':'Petición inválida'})
 })

 const limited={config:{rateLimit:{max:120,timeWindow:60000}}}
 const token=(cookie?:string)=>{
   const key=cookie?.match(/(?:^|; *)rally=([a-f0-9]{64})(?:;|$)/)?.[1]
   return key?digest(key):undefined
 }
 accounts(app,db,token,secure)
 const drivers=async (cookie?:string):Promise<Principal|undefined>=>{
   const hash=token(cookie)
   if (!hash) return
   const r=await db.query(`SELECT ${profileFields} FROM driver WHERE
     (token_hash=$1 AND expires>now()) OR id=(
      SELECT driver_id FROM login_session WHERE token_hash=$1 AND expires>now())`,[hash])
   return r.rows[0]
 }

 app.get('/api/me',limited,async(req,reply)=>reply.header('Cache-Control','no-store').send( (await drivers(req.headers.cookie))??{id:null}))
 app.get('/api/countries',limited,async()=>country.enum)
 app.post<{Body:{country:string}}>('/api/me/country',{
   ...limited,schema:{body:object({country})}
 },async(req,reply)=>{
   const hash=token(req.headers.cookie)
   if(!hash)return reply.code(401).send({error:'Inicia sesión'})
   const updated=await db.query(`UPDATE driver SET country=$1 WHERE id=(
     SELECT driver_id FROM login_session WHERE token_hash=$2 AND expires>now())
     RETURNING ${profileFields}`,[req.body.country,hash])
   if(!updated.rowCount)return reply.code(401).send({error:'Sesión inválida o vencida'})
   return updated.rows[0]
 })

 async function openProfile(alias:string,country:string|null,reply:import('fastify').FastifyReply){
   const secret=randomBytes(32).toString('hex')
   const insert=await db.query(`INSERT INTO driver(alias,country,token_hash) VALUES($1,$2,$3)
     ON CONFLICT DO NOTHING RETURNING ${profileFields}`,[alias,country,digest(secret)])
   if(!insert.rowCount)return reply.code(409).send({error:'Nombre ocupado'})
   reply.header('Set-Cookie', 'rally='+secret+'; Path=/api; SameSite=Strict; HttpOnly; Max-Age=2592000'+(secure?'; Secure':''))
   return reply.code(201).send(insert.rows[0])
 }
 app.post('/api/guest',{...limited,schema:{body:object({})}},async(req,reply)=>{
   const active=await drivers(req.headers.cookie)
   if(active)return active
   return openProfile('Piloto-'+randomBytes(5).toString('hex').toUpperCase(),null,reply)
 })
 app.post<{Body:{alias:string,country:string}}>('/api/profiles',{
   ...limited,schema:{body:object({alias:{type:'string',minLength:2,maxLength:24,pattern:"^[\\p{L}\\p{N}][\\p{L}\\p{N} ._-]+$"},country})}
 },async(req,reply)=>{
   if(await drivers(req.headers.cookie))return reply.code(409).send({error:'Ya tienes perfil en este navegador'})
   const {alias,country}=req.body
   if(alias.trim().length<2)return reply.code(400).send({error:'Alias demasiado corto'})
   return openProfile(alias.trim(),country,reply)
 })

 app.post<{Body:Finish}>('/api/results',{...limited,schema:{body:finish}},async(req,reply)=>{
   const d=await drivers(req.headers.cookie)
   if(!d || d.id!==req.body.owner)return reply.code(401).send({error:'Perfil distinto o vencido'})
   const f=req.body
   const web=f.source==='web'?f:null
   // Arcade runs the six course groups in reverse order.
   const level=web?.level??1
   const modeName=web?.mode??'arcade'
   const firstCourse=6*(modeName==='arcade'?6-level:level-1)
   if(web && (web.course!==firstCourse+web.ss-1 || Date.parse(web.drivenAt)>Date.now()+300000)){
     return reply.code(422).send({error:'Tramo o fecha inconsistente'})
   }
   const conditions=web?{direction:web.direction,tyre:web.tyre,track:web.track}:{}
   const record=[f.id,d.id,f.source,web?.engine??'unknown',web?level:null,
     web?.ss??null,f.course,f.car,f.category,f.timeMs,web?.drivenAt??null,
     conditions,web?{session:web.session,outcome:web.outcome}:{},modeName]
   const sql=`INSERT INTO finish AS r
     (id,driver_id,source,engine,level,ss,course,car,category,total_ms,driven_at,conditions,evidence,mode)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     ON CONFLICT(id) DO NOTHING RETURNING id,status`
   const saved=await db.query(sql,record)
   if(saved.rowCount) return reply.code(201).send(saved.rows[0])
   const prev=await db.query(`SELECT id,status FROM finish WHERE
     (id,driver_id,source,engine,level,ss,course,car,category,total_ms,driven_at,conditions,evidence,mode)
     IS NOT DISTINCT FROM ($1::uuid,$2::uuid,$3::text,$4::text,$5::smallint,$6::smallint,$7::smallint,
       $8::smallint,$9::smallint,$10::int,$11::timestamptz,$12::jsonb,$13::jsonb,$14::text)`,record)
   if(!prev.rowCount)return reply.code(409).send({error:'ID reutilizado con otro contenido'})
   return prev.rows[0]
 })

 // ISO week, Monday at 00:00 in UTC, using the server receipt date.
 app.get('/api/week',limited,async()=>{
   const best=await db.query(`WITH attempts AS (
      SELECT r.id,mode,level,ss,course,category,conditions,d.alias,total_ms AS "timeMs",received,
        row_number() OVER (PARTITION BY mode,course,category,conditions,driver_id
          ORDER BY total_ms,received,r.id) AS attempt
      FROM finish r JOIN driver d ON d.id=r.driver_id
      WHERE source='web' AND status IN ('pending','verified') AND engine=$1
        AND received >= date_trunc('week',now(),'UTC')
    ) SELECT mode,level,ss,course,category,conditions,alias,"timeMs",
        rank() OVER (PARTITION BY mode,course,category,conditions ORDER BY "timeMs")::int AS place
      FROM attempts WHERE attempt=1
      ORDER BY mode,course,category,conditions,place,alias`,[engine])
   return best.rows
 })
 app.get<{Querystring:Record<string,string>}>('/api/board',{
   ...limited,schema:{querystring:{...object({
     mode,source:{enum:['web','history']},course:{type:'string',pattern:'^([0-9]|[12][0-9]|3[0-5])$'},
     car:{type:'string',pattern:'^([0-9]|[1-3][0-9])$'},country,category:{type:'string',pattern:'^([0-9]|1[0-5])$'},
     status:{enum:['verified','pending']},owner:uuid
   }),required:['source','course']}}
 },async req=>{
   const q=req.query
   const params:unknown[]=[]
   function filter(k:string,v:string){params.push(v);return k+'=$'+params.length}
   const where=[filter('r.source',q.source),filter('r.course',q.course),filter('r.status',q.status||'pending')]
   for(const [key,column] of Object.entries({mode:'r.mode',country:'d.country',category:'r.category',car:'r.car',owner:'r.driver_id'})){
     if(q[key])where.push(filter(column,q[key]))
   }
   // A personal best in each comparable group. Ties share a place.
   const group='source,engine,mode,level,ss,course,category,conditions,status'
   const ranked=await db.query(`WITH stages AS (
    SELECT ${select} FROM finish r JOIN driver d ON r.driver_id=d.id WHERE ${where.join(' AND ')}
   ), best AS (
    SELECT DISTINCT ON (${group},owner) * FROM stages
    ORDER BY ${group},owner,"timeMs",received,id
   ) SELECT *,rank() OVER (PARTITION BY ${group} ORDER BY "timeMs")::int AS place
     FROM best ORDER BY ${group},place,alias LIMIT 200`,params)
   return ranked.rows
 })
 app.get<{Params:{id:string}}>('/api/drivers/:id',{...limited,schema:{params:object({id:uuid})}},async(req,reply)=>{
   const d=await db.query(`SELECT d.id,d.alias,d.country,count(r.id)::int AS finishes
      FROM driver d LEFT JOIN finish r ON d.id=r.driver_id AND r.status<>'rejected'
      WHERE d.id=$1 GROUP BY d.id`,[req.params.id])
   if(!d.rowCount)return reply.code(404).send({error:'Piloto desconocido'})
   const history=await db.query(`SELECT ${select} FROM finish r JOIN driver d ON d.id=r.driver_id
    WHERE r.driver_id=$1 AND r.status<>'rejected' ORDER BY r.received DESC LIMIT 100`,[req.params.id])
   return {...d.rows[0],history:history.rows}
 })
 return app
}
