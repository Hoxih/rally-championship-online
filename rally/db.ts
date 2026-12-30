import { Pool } from 'pg'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'

export function database(test = false) {
  if (!test && process.env.RALLY_ORIGIN) {
    return new Pool({
      host:'/var/run/postgresql',user:'rally',database:'rally',
      max:5,connectionTimeoutMillis:2500,statement_timeout:3500,
      application_name:'rally-online'
    })
  }
  return new Pool({
    host: resolve('runtime'), port:5432, user:process.getuid ? process.env.USER : undefined,
    database:test ? 'rally_test' : 'rally_local',
    max:6, connectionTimeoutMillis:2500, statement_timeout:3500,
    ssl:false, application_name:'rally-v1'
  })
}
export async function migrate(db:Pool) {
  const sql=await readFile(new URL('./001.sql',import.meta.url),'utf8')
  await db.query(sql)
}
