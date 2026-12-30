// The owner runs this helper once per fresh local guest. Chrome imports the folder locally.
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
const pilot=process.argv[2]||'local'
if(!/^[A-Za-z0-9_-]{1,24}$/.test(pilot))throw Error('Nombre local inválido')
const profile=resolve('runtime','guest-'+pilot)
if(existsSync(profile))throw Error('El perfil ya existe')
const ctx=await chromium.launchPersistentContext(profile,{
  executablePath:'/usr/bin/google-chrome-stable',headless:true,
  ignoreDefaultArgs:['--disable-gpu','--disable-dev-shm-usage','--password-store=basic','--use-mock-keychain'],
  args:['--no-first-run','--no-default-browser-check']
})
try{
  const page=ctx.pages()[0]
  await page.goto('http://127.0.0.1:8392/play/')
  await page.getByRole('button',{name:'Play',exact:true}).click()
  await page.waitForSelector('body.playing',{timeout:135000})
  await page.waitForFunction(()=>document.querySelector<HTMLCanvasElement>('#cover')?.width===800 &&
    !!localStorage.getItem('driver') && !!document.querySelector('#prestart[hidden]'),null,{timeout:55000})
  console.log('Invitado listo: origen aislado, carpeta limpia y alias activo')
} finally {await ctx.close()}
