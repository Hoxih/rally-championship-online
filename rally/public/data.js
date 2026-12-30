export const engine = "9019bda63-web-1";
export function clock(ms) {
  const seconds = String(Math.trunc(ms / 1000) % 60).padStart(2, '0');
  const ticks = String(Math.trunc(ms % 1000 / 10)).padStart(2, '0');
  return String(Math.trunc(ms / 60000)).padStart(2, '0') + ':' + seconds + '.' + ticks;
}

// Best-times.md: 36 lists, ten entries each. Only explicit player entries.
// The pilot name, raw file, save codes and other tables never leave the device.
export function arcadeHistory(buffer) {
  const v = new DataView(buffer);
  if (v.byteLength !== 0x38f28 || v.getUint32(0) !== 0x52354853 ||
      v.getUint32(8, true) !== 0x50004) throw Error('Formato de historial incompatible');
  const rows = [];
  for (let i = 0; i < 360; i++) {
    const word = off => v.getUint32(0xfd08 + 156 * i + off, true);
    const player = word(4), timeMs = word(20) * 10;
    if (player !== 1 || word(80) !== 0 || timeMs < 10000 || timeMs > 3600000) continue;
    rows.push({course: Math.floor(i/10), car: word(16), category: word(28), timeMs});
  }
  return rows;
}
