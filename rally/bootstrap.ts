// Installed only in the owner's private workstation service. No client paths.
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile, lstat } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { FastifyInstance } from 'fastify'

export function localInstall(app: FastifyInstance, origin: string) {
  const host = new URL(origin)
  if (host.hostname !== '127.0.0.1' || host.protocol !== 'http:') throw Error('Solo loopback')
  const root = resolve('runtime/factory')
  const cover = 'files/g/graphics/screens/loading.pcx'
  const local = {
    config: {rateLimit:{max:10,timeWindow:60000}},
    schema:{body:{type:'object',properties:{},additionalProperties:false}},
  }
  app.register(async service=>{
    service.addHook('onRequest',async (req,res)=>{
      const h=req.headers
      res.header('Cache-Control','private, no-store')
      if (req.raw.socket.remoteAddress!=='127.0.0.1' || h.host!==host.host ||
          h.origin!==origin || h['sec-fetch-site']!=='same-origin' ||
          h['sec-fetch-dest']!=='empty' || h['x-rally-launch']!=='1' ||
          h['x-forwarded-proto'] || h.forwarded || h['x-forwarded-for'] || h['x-forwarded-host'] || req.url.includes('?')) {
        return res.code(403).send({error:'Solo el lanzador local'})
      }
    })
    service.post('/local/cover',local,async(_,res)=>{
      let folder=root
      for(const part of ['.',...cover.split('/')]){
        folder=resolve(folder,part)
        if((await lstat(folder)).isSymbolicLink())return res.code(403).send()
      }
      const image=await readFile(folder)
      return res.type('application/octet-stream').send(image)
    })
    service.post('/local/initialize',local,async(_,res)=>{
      // Pipe only the fixed clean installation to this local Chrome tab.
      const {stdout}=await promisify(execFile)('/usr/bin/du',
        ['--apparent-size','--bytes','--summarize','files'],{cwd:root})
      const size=Number.parseInt(stdout,10)
      if(!Number.isSafeInteger(size)||size<1) return res.code(503).send()
      const p=spawn('/usr/bin/python3',['-I',resolve('local-files.py')],{
        cwd:root,stdio:['ignore','pipe','ignore']
      })
      p.once('error',err=>p.stdout.destroy(err))
      res.raw.once('close',()=>{if(p.exitCode===null)p.kill()})
      return res.header('X-Rally-Size', size).type('application/octet-stream').send(p.stdout)
    })
  })
}
