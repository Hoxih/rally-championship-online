// Read only FILES from the pilot's ISO 9660 image. Nothing is uploaded.
const block = 2048
const ascii = new TextDecoder('ascii')

export async function gameFiles(disc) {
  async function read(at, size) {
    if (at + size > disc.size) throw Error('Incomplete disc image.')
    return new DataView(await disc.slice(at, at + size).arrayBuffer())
  }
  const volume = await read(16 * block, block)
  if (volume.getUint8(0) !== 1 || ascii.decode(volume.buffer.slice(1, 6)) !== 'CD001' ||
      volume.getUint16(128, true) !== block) {
    throw Error('Select the original Rally Championship ISO (ISO 9660).')
  }
  const files = []
  const seen = new Set()
  async function walk(view, offset, path) {
    const sector = view.getUint32(offset + 2, true)
    const length = view.getUint32(offset + 10, true)
    if (seen.has(sector) || seen.size > 4096 || length > 4194304 || path.length > 256) {
      throw Error('Invalid disc directory.')
    }
    seen.add(sector)
    const dir = await read(sector * block, length)
    for (let at = 0; at < length;) {
      const size = dir.getUint8(at)
      if (!size) {
        at += block - at % block
        continue
      }
      const n = dir.getUint8(at + 32)
      if (size < 33 + n || at + size > length) throw Error('Invalid disc entry.')
      const start = at + 33
      const name = ascii.decode(dir.buffer.slice(start, start + n)).split(';')[0].replace(/\.$/, '').toLowerCase()
      if (name && !/[\x00-\x1f/\\]/.test(name) && name !== '..' && (path || name === 'files')) {
        const child = path ? path + '/' + name : name
        if (dir.getUint8(at + 25) & 2) {
          if (child !== 'files/extras') await walk(dir, at, child)
        } else {
          const pos = dir.getUint32(at + 2, true) * block
          const bytes = dir.getUint32(at + 10, true)
          if (pos + bytes > disc.size || files.length >= 30000) throw Error('Invalid game files.')
          files.push({path:child, file:disc.slice(pos, pos + bytes)})
        }
      }
      at += size
    }
  }
  await walk(volume, 156, '')
  return files
}
