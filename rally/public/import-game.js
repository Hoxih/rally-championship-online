import { gameFiles } from './disc.js'

function choose() {
  const picker = document.createElement('input')
  picker.type = 'file'
  picker.accept = '.iso'
  return new Promise((resolve, reject) => {
    picker.onchange = () => resolve(picker.files[0])
    picker.oncancel = () => reject(Error('Select your own game ISO to play.'))
    picker.click()
  })
}

export async function importGame(installed, progress, note) {
  note.textContent = 'Choose your Rally Championship ISO. It stays on this device.'
  const disc = await choose()
  const files = await gameFiles(disc)
  const paths = new Set(files.map(entry => entry.path))
  if (!paths.has('files/g/graphics/screens/loading.pcx') ||
      !files.some(entry => entry.path.startsWith('files/levels/')) ||
      !files.some(entry => entry.path.startsWith('files/a/')) || files.length < 1000) {
    throw Error('This image is missing Rally Championship files. Choose the original disc.')
  }
  const {quota, usage} = await navigator.storage.estimate()
  if (quota - usage < files.reduce((n, entry) => n + entry.file.size, 0) * 1.05) {
    throw Error('Free up storage in Chrome and try again.')
  }
  // The worker processes the install marker last. An interrupted import is retried on Play.
  files.push({path:'var/install.cfg', file:new Blob(['status=1\r\n'])})
  const worker = new Worker('/install-worker.js?'+new URLSearchParams({home:installed[0]}) )
  try {
    await new Promise((resolve, reject) => {
      worker.onmessage = ({data}) => {
        if (data.error) reject(Error('Could not store the game in Chrome. Check available space.'))
        else if (data.done !== undefined) {
          if (data.installed && data.done === files.length) resolve()
          else reject(Error('Incomplete installation. Please try again.'))
        } else if (data.progress !== undefined) progress(data.progress)
      }
      worker.onerror = () => reject(Error('Chrome interrupted setup.'))
      worker.postMessage({folder:files})
    })
  } finally {
    worker.terminate()
  }
}
