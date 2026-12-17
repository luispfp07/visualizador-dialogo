// .zip sem compressão (os PNG já vêm comprimidos). Igual ao da demo v40.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(u) { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

// ficheiros: [{nome, bytes: Uint8Array}]
export function zipBlob(ficheiros, data = new Date()) {
  const enc = new TextEncoder(), partes = [], central = []; let off = 0;
  const dt = ((data.getHours() << 11) | (data.getMinutes() << 5) | (data.getSeconds() >> 1)) & 0xFFFF;
  const dd = (((data.getFullYear() - 1980) << 9) | ((data.getMonth() + 1) << 5) | data.getDate()) & 0xFFFF;
  const pôr = (V, lista) => lista.forEach(([o, v, b]) => b === 4 ? V.setUint32(o, v >>> 0, true) : V.setUint16(o, v, true));
  for (const f of ficheiros) {
    const nm = enc.encode(f.nome), n = f.bytes.length, crc = f.crc ?? crc32(f.bytes);
    const L = new DataView(new ArrayBuffer(30)), C = new DataView(new ArrayBuffer(46));
    pôr(L, [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, dt, 2], [12, dd, 2], [14, crc, 4], [18, n, 4], [22, n, 4], [26, nm.length, 2], [28, 0, 2]]);
    pôr(C, [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, dt, 2], [14, dd, 2], [16, crc, 4], [20, n, 4], [24, n, 4], [28, nm.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, off, 4]]);
    partes.push(L, nm, f.bytes); central.push(C, nm); off += 30 + nm.length + n;
  }
  const cs = central.reduce((a, x) => a + x.byteLength, 0), Z = new DataView(new ArrayBuffer(22));
  pôr(Z, [[0, 0x06054b50, 4], [8, ficheiros.length, 2], [10, ficheiros.length, 2], [12, cs, 4], [16, off, 4]]);
  return new Blob([...partes, ...central, Z], { type: 'application/zip' });
}
