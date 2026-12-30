import {randomBytes, scrypt, timingSafeEqual} from 'node:crypto'
import type {FastifyInstance, FastifyReply} from 'fastify'
import type pg from 'pg'

type Login={alias:string,password:string}
const columns='id,alias,country,(credential IS NOT NULL) AS registered'
const fields={
  alias:{type:'string',minLength:2,maxLength:24,pattern:'^[\\p{L}\\p{N}][\\p{L}\\p{N} ._-]+$'},
  password:{type:'string',minLength:8,maxLength:128}
}
const form={type:'object',properties:fields,required:Object.keys(fields),additionalProperties:false}
const auth={config:{rateLimit:{max:12,timeWindow:60000}},schema:{body:form}}

function derive(password:string,salt:string){
  return new Promise<Buffer>((resolve,reject)=>{
    scrypt(password,salt,64,{N:131072,r:8,p:1,maxmem:160*1024*1024},(err,key)=>err?reject(err):resolve(key))
  })
}

export function accounts(app:FastifyInstance,db:pg.Pool,token:(header?:string)=>Buffer|undefined,secure=false){
  const cookie=(secure?'; Secure':'')+'; Path=/api; SameSite=Strict; HttpOnly; Max-Age='
  async function enter(id:string,reply:FastifyReply,previous?:Buffer){
    const key=randomBytes(32).toString('hex')
    const result=await db.query(`WITH retired AS (
      DELETE FROM login_session WHERE token_hash=$3 OR expires<=now()
    ) INSERT INTO login_session(driver_id,token_hash) VALUES($1,$2)
      RETURNING driver_id`,[id,token('rally='+key),previous])
    if(!result.rowCount)throw Error('Session unavailable')
    reply.header('Set-Cookie','rally='+key+cookie+'2592000')
    return (await db.query('SELECT '+columns+' FROM driver WHERE id=$1',[id])).rows[0]
  }
  app.post<{Body:Login}>('/api/register',auth,async(req,reply)=>{
    const alias=req.body.alias.trim().normalize('NFC')
    if(alias.length<2)return reply.code(400).send({error:'Choose a longer alias.'})
    const salt=randomBytes(16).toString('hex')
    const credential=salt+':'+(await derive(req.body.password,salt)).toString('hex')
    const old=token(req.headers.cookie)
    // Keep the authenticated guest's existing results when claiming an alias.
    try {
      const r=await db.query(`WITH claimed AS (
        UPDATE driver SET alias=$1, credential=$2, expires=now()
        WHERE token_hash=$3 AND expires>now() AND credential IS NULL
        RETURNING id
      ), created AS (
        INSERT INTO driver(alias,credential,token_hash,expires)
        SELECT $1,$2,$4,now() WHERE NOT EXISTS (SELECT FROM claimed)
        RETURNING id
      ) SELECT id FROM claimed UNION ALL SELECT id FROM created`,
        [alias,credential,old,randomBytes(32)])
      const account=await enter(r.rows[0].id,reply,old)
      return reply.code(201).send(account)
    } catch(error:any) {
      if(error.code==='23505')return reply.code(409).send({error:'That alias is taken.'})
      throw error
    }
  })
  app.post<{Body:Login}>('/api/login',auth,async(req,reply)=>{
    const alias=req.body.alias.trim().normalize('NFC')
    const r=await db.query('SELECT id,credential FROM driver WHERE lower(alias)=lower($1)',[alias])
    const [salt,stored]=r.rows[0]?.credential?.split(':')??['0'.repeat(32),'0'.repeat(128)]
    const key=await derive(req.body.password,salt)
    if(!timingSafeEqual(key,Buffer.from(stored,'hex'))||!r.rows[0]?.credential)
      return reply.code(401).send({error:'Incorrect alias or password.'})
    return enter(r.rows[0].id,reply,token(req.headers.cookie))
  })
  app.post('/api/logout',{config:auth.config},async(req,reply)=>{
    const key=token(req.headers.cookie)
    if(key){
      await db.query('DELETE FROM login_session WHERE token_hash=$1',[key])
      await db.query('UPDATE driver SET expires=now() WHERE token_hash=$1',[key])
    }
    reply.header('Set-Cookie','rally='+cookie+'0')
    return {id:null}
  })
}
