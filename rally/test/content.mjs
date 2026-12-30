// Ensayo de entrega de una ficha de tramo. No ejecuta el motor ni simula un resultado.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome-stable'})
try {
  const page=await browser.newPage({serviceWorkers:'block'})
  const base='http://127.0.0.1:8398/'
  const fixture=name=>fileURLToPath(new URL('./content/'+name,import.meta.url))
  const {size}=await stat(fixture('cerro.json'))
  const unexpected=[]
  let downloads=0
  let scenario='ok'
  page.on('filechooser',()=>unexpected.push('filechooser'))
  page.on('pageerror',err=>unexpected.push(err.message))
  await page.route('**/*',route=>{
    const req=route.request()
    if (req.method()==='GET') {
      if (req.url()===base) return route.fulfill({contentType:'text/html',body:
        '<meta charset=utf-8><button>Play</button><output></output><canvas width="200" height="130"></canvas><script src="./preview.js"></script>'})
      if (req.url()===base+'preview.js') return route.fulfill({path:fixture('preview.js')})
      if (req.url()===base+'cerro.json') {
        downloads++
        if(scenario==='broken')return route.fulfill({status:503})
        if(scenario==='tampered')return route.fulfill({body:' '.repeat(size)})
        return route.fulfill({path:fixture('cerro.json')})
      }
    }
    unexpected.push(req.method()+' '+req.url())
    return route.abort()
  })

  async function play(expected,count) {
    await page.goto(base)
    await page.getByRole('button',{name:'Play'}).click()
    await page.waitForFunction(()=>!document.querySelector('button').disabled)
    const result=await page.locator('output').textContent()
    assert.match(result,expected)
    assert.equal(downloads,count)
    assert.deepEqual(unexpected,[])
    console.log(count,'descargas acumuladas ·',result)
  }
  const name=/Cuesta del Quillay/
  await play(name,1)
  assert(await page.evaluate(()=>document.querySelector('canvas').getContext('2d').getImageData(12,113,1,1).data[3]>0))
  scenario='broken'
  await play(name,1)
  await page.evaluate(async size=>{
    const root=await navigator.storage.getDirectory()
    const dir=await root.getDirectoryHandle('rally-qa-content')
    const [handle]=await Array.fromAsync(dir.values())
    const writer=await handle.createWritable()
    await writer.write('x'.repeat(size))
    await writer.close()
  },size)
  await play(/interrumpida/,2)
  scenario='tampered'
  await play(/dañado/,3)
  scenario='ok'
  await play(name,4)
  await play(name,4)
} finally {
  await browser.close()
}
