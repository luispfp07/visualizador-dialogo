// Contentor .mp4 / .mov: junta imagens (H.264 ou ProRes) e som (AAC) já codificados num ficheiro que os editores abrem.
// O índice (moov) vai à cabeça, para o vídeo começar a tocar antes de descarregar todo.
const enc = new TextEncoder();
const juntar = ps => { const n = ps.reduce((a, p) => a + p.length, 0), r = new Uint8Array(n); let o = 0; for (const p of ps) { r.set(p, o); o += p.length; } return r; };
const u8 = (...v) => Uint8Array.from(v);
const u16 = (...v) => { const b = new DataView(new ArrayBuffer(v.length * 2)); v.forEach((x, i) => b.setUint16(i * 2, x & 0xFFFF)); return new Uint8Array(b.buffer); };
const u32 = (...v) => { const b = new DataView(new ArrayBuffer(v.length * 4)); v.forEach((x, i) => b.setUint32(i * 4, x >>> 0)); return new Uint8Array(b.buffer); };
const lista32 = a => { const b = new DataView(new ArrayBuffer(a.length * 4)); a.forEach((x, i) => b.setUint32(i * 4, x >>> 0)); return new Uint8Array(b.buffer); }; // sem o limite de argumentos
const u64 = v => u32(Math.floor(v / 4294967296), v % 4294967296);
const txt = s => enc.encode(s);
const caixa = (tipo, ...c) => { const d = juntar(c); return juntar([u32(d.length + 8), txt(tipo), d]); };
const cheia = (tipo, v, flags, ...c) => caixa(tipo, u32(v * 16777216 + flags), ...c);
const MATRIZ = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

function visual(tipo, W, H, nome, prof, ...extra) {
  const n = new Uint8Array(32), t = txt(nome).subarray(0, 31); n[0] = t.length; n.set(t, 1);
  return caixa(tipo, new Uint8Array(6), u16(1), u16(0, 0), tipo === 'ap4h' ? txt('apl0') : u32(0), u32(0, 0), u16(W, H), u32(0x480000, 0x480000, 0), u16(1), n, u16(prof, 0xFFFF), ...extra);
}
const desc = (tag, d) => juntar([u8(tag, 0x80, 0x80, 0x80, d.length), d]);
const entradas = {
  prores: (f) => visual('ap4h', f.W, f.H, 'Apple ProRes 4444', 32, caixa('colr', txt('nclc'), u16(1, 1, 1)), caixa('pasp', u32(1, 1))),
  h264: (f) => visual('avc1', f.W, f.H, 'AVC', 24, caixa('avcC', f.descricao), caixa('colr', txt('nclx'), u16(1, 1, 1), u8(0)), caixa('pasp', u32(1, 1))),
  aac: (f) => caixa('mp4a', new Uint8Array(6), u16(1), u32(0, 0), u16(f.canais, 16, 0, 0), u32(f.escala * 65536),
    cheia('esds', 0, 0, desc(3, juntar([u16(0), u8(0), desc(4, juntar([u8(0x40, 0x15, 0, 0, 0), u32(f.debito || 192000, f.debito || 192000), desc(5, f.descricao)])), desc(6, u8(2))])))),
};
const compactar = vs => { const r = []; for (const v of vs) { if (r.length && r.at(-1)[1] === v) r.at(-1)[0]++; else r.push([1, v]); } return r; };

/** faixas: [{codec:'h264'|'prores'|'aac', escala, amostras:[{dados:Uint8Array|Blob, tam, dur, chave, desvio?}], descricao, W, H, canais, saltar?, ouvir?}] → Blob
 *  dur, desvio e saltar em unidades de `escala`; saltar = amostras de arranque do codificador que não se ouvem. */
export function escreverContentor(faixas, { mov = false } = {}) {
  const ESC = 1000;
  // pedaços de ~0,5 s, intercalados por tempo, para o leitor não andar aos saltos no ficheiro
  const pedacos = [];
  faixas.forEach((f, fi) => {
    let t = 0, p = null;
    f.amostras.forEach((a, i) => { if (!p || t / f.escala - p.t >= 0.5) { p = { fi, t: t / f.escala, de: i, n: 0, tam: 0 }; pedacos.push(p); } p.n++; p.tam += a.tam; t += a.dur; });
    f.total = t;
  });
  pedacos.sort((a, b) => a.t - b.t || a.fi - b.fi);
  const ftyp = mov ? caixa('ftyp', txt('qt  '), u32(0x200), txt('qt  ')) : caixa('ftyp', txt('isom'), u32(0x200), txt('isomiso2avc1mp41'));
  const moov = base => {
    let o = base; for (const p of pedacos) { p.o = o; o += p.tam; }
    const durDe = f => Math.round((f.ouvir ?? f.total - (f.saltar || 0)) / f.escala * ESC), durT = Math.max(...faixas.map(durDe));
    const traks = faixas.map((f, fi) => {
      const v = f.codec !== 'aac', meus = pedacos.filter(p => p.fi === fi), am = f.amostras, stsc = [];
      meus.forEach((p, i) => { if (!i || meus[i - 1].n !== p.n) stsc.push(i + 1, p.n, 1); });
      const stts = compactar(am.map(a => a.dur)), chaves = am.flatMap((a, i) => a.chave ? [i + 1] : []);
      const stbl = [cheia('stsd', 0, 0, u32(1), entradas[f.codec](f)), cheia('stts', 0, 0, lista32([stts.length, ...stts.flat()]))];
      if (am.some(a => a.desvio)) { const c = compactar(am.map(a => a.desvio || 0)); stbl.push(cheia('ctts', 1, 0, lista32([c.length, ...c.flat()]))); }
      if (v && chaves.length < am.length) stbl.push(cheia('stss', 0, 0, lista32([chaves.length, ...chaves])));
      stbl.push(cheia('stsc', 0, 0, lista32([stsc.length / 3, ...stsc])), cheia('stsz', 0, 0, lista32([0, am.length, ...am.map(a => a.tam)])), cheia('co64', 0, 0, lista32([meus.length, ...meus.flatMap(p => [Math.floor(p.o / 4294967296), p.o % 4294967296])])));
      const hdlr = (a, b, n) => cheia('hdlr', 0, 0, mov ? txt(a) : u32(0), txt(b), u32(0, 0, 0), mov ? juntar([u8(n.length), txt(n)]) : juntar([txt(n), u8(0)]));
      return caixa('trak',
        cheia('tkhd', 0, 3, u32(0, 0, fi + 1, 0, durDe(f), 0, 0), u16(0, 0, v ? 0 : 0x100, 0), MATRIZ, u32(v ? f.W * 65536 : 0, v ? f.H * 65536 : 0)),
        caixa('edts', cheia('elst', 0, 0, u32(1, durDe(f), f.saltar || 0, 0x10000))),
        caixa('mdia', cheia('mdhd', 0, 0, u32(0, 0, f.escala, f.total), u16(0x55C4, 0)), hdlr('mhlr', v ? 'vide' : 'soun', v ? 'Imagem' : 'Som'),
          caixa('minf', v ? cheia('vmhd', 0, 1, u16(0, 0, 0, 0)) : cheia('smhd', 0, 0, u32(0)), ...(mov ? [hdlr('dhlr', 'url ', 'Dados')] : []),
            caixa('dinf', cheia('dref', 0, 0, u32(1), cheia('url ', 0, 1))), caixa('stbl', ...stbl))));
    });
    return caixa('moov', cheia('mvhd', 0, 0, u32(0, 0, ESC, durT, 0x10000), u16(0x100, 0), u32(0, 0), MATRIZ, u32(0, 0, 0, 0, 0, 0, faixas.length + 1)), ...traks);
  };
  const antes = ftyp.length + moov(0).length + 16, m = moov(antes), corpo = pedacos.reduce((a, p) => a + p.tam, 0);
  const partes = [ftyp, m, u32(1), txt('mdat'), u64(corpo + 16)];
  for (const p of pedacos) for (let i = p.de; i < p.de + p.n; i++) partes.push(faixas[p.fi].amostras[i].dados);
  return new Blob(partes, { type: mov ? 'video/quicktime' : 'video/mp4' });
}
